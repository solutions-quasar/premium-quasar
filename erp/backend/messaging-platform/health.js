/**
 * Daily health check of client channels (Messenger, Instagram, WhatsApp, Gmail; SMS: Twilio inbound address).
 * A channel whose access stopped working (expired token, access removed by the client, password change…)
 * is flagged (lastError) and the client + the team are told once; when it works again, they are told too.
 * Network hiccups and provider outages are ignored: only clear "access refused" answers count.
 */
const axios = require('axios');
const { db } = require('../firebase-admin');
const providers = require('./providers');
const gmail = require('./gmail');
const events = require('../portal-events');

const GRAPH = 'https://graph.facebook.com/v21.0';

/** true when the error means the stored access no longer works (not a temporary problem). */
function isAccessError(err) {
    const status = err.response?.status;
    const meta = err.response?.data?.error || err.metaError || {};
    if (meta.code === 190 || meta.type === 'OAuthException' || [10, 102, 200].includes(meta.code)) return true;
    if (/invalid_grant|unauthorized_client|Token has been expired or revoked/i.test(err.message || '') || err.response?.data?.error === 'invalid_grant') return true;
    if (/Jeton invalide ou expiré|Session has expired/i.test(err.message || '')) return true;
    return status === 401;
}

async function probe(ch) {
    switch (ch.type) {
        case 'facebook':
        case 'instagram':
            await providers.inspectMetaToken(ch.accessToken);
            return;
        case 'whatsapp':
            await axios.get(`${GRAPH}/${ch.externalId}`, { params: { fields: 'id,status' }, headers: { Authorization: `Bearer ${ch.accessToken}` } });
            return;
        case 'email':
            await gmail.checkAccess({ id: ch.id, ...ch });
            return;
        default:
            return; // SMS: nothing to check
    }
}

async function checkAllChannels() {
    const snap = await db.collection('mp_channels').get();
    const summary = { checked: 0, broken: 0, restored: 0 };
    for (const doc of snap.docs) {
        const ch = { id: doc.id, ...doc.data() };
        if (ch.active === false || !ch.projectId) continue;
        if (ch.type === 'sms') {
            // The Twilio number must send to this channel: fixed silently when it drifted (recreated channel…)
            const w = await providers.syncSmsWebhook(ch, { base: process.env.MP_PUBLIC_BASE_URL || 'https://quasar-erp-b26d5.web.app', fix: true });
            if (w.status === 'fixed') summary.smsFixed = (summary.smsFixed || 0) + 1;
            if (w.status === 'not_found' || w.status === 'error') console.warn(`[MP health] ${ch.id}: ${w.message}`);
            continue;
        }
        summary.checked++;
        const wasBroken = !!ch.health?.broken;
        // Set from a Meta event (WhatsApp account suspended): only Meta's "reinstated" event clears it
        if (ch.health?.sticky) continue;
        const label = ch.label || ch.externalId;
        try {
            await probe(ch);
            await doc.ref.set({ health: { broken: false, checkedAt: new Date().toISOString() }, ...(wasBroken ? { lastError: null } : {}) }, { merge: true });
            if (wasBroken) { summary.restored++; await events.channelRestored(ch.projectId, { type: ch.type, label }); }
        } catch (err) {
            if (!isAccessError(err)) { console.warn(`[MP health] ${ch.id}: temporary error ignored:`, err.message); continue; }
            const message = err.response?.data?.error?.message || err.message;
            await doc.ref.set({ health: { broken: true, checkedAt: new Date().toISOString(), error: String(message).slice(0, 300) }, lastError: String(message).slice(0, 300) }, { merge: true });
            if (!wasBroken) { summary.broken++; await events.channelError(ch.projectId, { type: ch.type, label, error: message }); }
        }
    }
    console.log('[MP health]', JSON.stringify(summary));
    return summary;
}

module.exports = { checkAllChannels, isAccessError };
