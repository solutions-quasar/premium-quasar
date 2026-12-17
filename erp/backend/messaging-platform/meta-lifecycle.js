/**
 * Messaging Platform (clients) — what Meta tells us about the accounts clients connected.
 *
 *  - Deauthorize callback     a person removed our app from their Facebook account: the Page / Instagram
 *                             channels they connected lose their access → flagged "reconnect needed".
 *  - Data deletion callback   a person asked Meta to delete their data: we remove the access tokens and the
 *                             link to their Facebook account, and return a status URL + confirmation code.
 *  - WhatsApp account events  (webhook fields account_update, message_template_status_update,
 *                             phone_number_quality_update): client removed our access, account banned or
 *                             restricted, template approved / rejected, sending limit changed.
 *
 * Both callbacks receive a signed_request signed with the client app secret (MP_META_APP_SECRET).
 */
const crypto = require('crypto');
const { db } = require('../firebase-admin');
const events = require('../portal-events');

const nowIso = () => new Date().toISOString();
const channels = () => db.collection('mp_channels');

// ---------- signed_request ----------

const fromB64url = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/** Verifies Meta's signed_request ("<sig>.<payload>", HMAC-SHA256 of the payload). Returns the payload or null. */
function parseSignedRequest(signedRequest, secrets = appSecrets()) {
    const [sigPart, payloadPart] = String(signedRequest || '').split('.');
    if (!sigPart || !payloadPart || !secrets.length) return null;
    let payload;
    try { payload = JSON.parse(fromB64url(payloadPart).toString('utf8')); } catch (_) { return null; }
    if (String(payload.algorithm || '').toUpperCase() !== 'HMAC-SHA256') return null;
    const got = fromB64url(sigPart);
    const ok = secrets.some(secret => {
        const expected = crypto.createHmac('sha256', secret).update(payloadPart).digest();
        return expected.length === got.length && crypto.timingSafeEqual(expected, got);
    });
    return ok && payload.user_id ? payload : null;
}

function appSecrets() {
    return String(process.env.MP_META_APP_SECRET || '').split(',').map(s => s.trim()).filter(Boolean);
}

// ---------- Facebook / Instagram: deauthorize + data deletion ----------

/** Active Page / Instagram channels connected by this Facebook user (app-scoped id). */
async function channelsOfMetaUser(userId) {
    const snap = await channels().where('metaUserId', '==', String(userId)).get();
    return snap.docs.filter(d => ['facebook', 'instagram'].includes(d.data().type));
}

/** Flags a channel whose access is gone, and tells the client + the team once. */
async function markAccessLost(doc, reason, { clearToken = false, sticky = false } = {}) {
    const ch = doc.data();
    const wasBroken = !!ch.health?.broken;
    const update = {
        // sticky: the daily health check must not clear it (a suspended WhatsApp account still answers API reads)
        health: { broken: true, checkedAt: nowIso(), error: reason, ...(sticky ? { sticky: true } : {}) },
        lastError: reason,
        updatedAt: nowIso()
    };
    if (clearToken) update.accessToken = null;
    await doc.ref.set(update, { merge: true });
    if (!wasBroken && ch.projectId) {
        await events.channelError(ch.projectId, { type: ch.type, label: ch.label || ch.externalId, error: reason }).catch(() => { });
    }
}

async function handleDeauthorize(userId) {
    const docs = await channelsOfMetaUser(userId);
    for (const doc of docs) {
        await markAccessLost(doc, 'Accès retiré : l\'application a été supprimée du compte Facebook qui avait connecté ce canal.', { clearToken: true });
    }
    console.log(`[MP Meta] Deauthorize for user ${userId}: ${docs.length} channel(s) flagged.`);
    return { channels: docs.length };
}

async function handleDataDeletion(userId) {
    const code = crypto.randomBytes(10).toString('hex');
    const docs = await channelsOfMetaUser(userId);
    for (const doc of docs) {
        await markAccessLost(doc, 'Accès retiré : la personne qui avait connecté ce canal a demandé la suppression de ses données Facebook.', { clearToken: true });
        await doc.ref.update({ metaUserId: null });
    }
    // No personal data is kept in this record: only the outcome
    await db.collection('mp_data_deletions').doc(code).set({
        status: 'completed', channels: docs.length, requestedAt: nowIso(), completedAt: nowIso()
    });
    console.log(`[MP Meta] Data deletion ${code}: ${docs.length} channel(s) cleared.`);
    return { code, channels: docs.length };
}

async function deletionStatus(code) {
    if (!/^[a-f0-9]{20}$/.test(String(code || ''))) return null;
    const snap = await db.collection('mp_data_deletions').doc(code).get();
    return snap.exists ? snap.data() : null;
}

// ---------- WhatsApp account events ----------

const WA_FIELDS = ['account_update', 'message_template_status_update', 'phone_number_quality_update'];

/** Channels of a WhatsApp Business Account (one per number). */
async function channelsOfWaba(wabaId) {
    const snap = await channels().where('wabaId', '==', String(wabaId)).get();
    return snap.docs.filter(d => d.data().type === 'whatsapp');
}

/** One portal event per project of the WABA (a WABA normally belongs to a single project). */
async function emitForWaba(docs, build) {
    const projects = new Set(docs.map(d => d.data().projectId).filter(Boolean));
    for (const projectId of projects) await events.emit(projectId, build(docs.find(d => d.data().projectId === projectId).data())).catch(() => { });
}

const TEMPLATE_STATUS = {
    APPROVED: { level: 'success', fr: 'approuvé', en: 'approved' },
    REJECTED: { level: 'warning', fr: 'refusé', en: 'rejected' },
    PAUSED: { level: 'warning', fr: 'mis en pause', en: 'paused' },
    DISABLED: { level: 'error', fr: 'désactivé', en: 'disabled' },
    FLAGGED: { level: 'warning', fr: 'signalé (qualité faible)', en: 'flagged (low quality)' },
    REINSTATED: { level: 'success', fr: 'réactivé', en: 'reinstated' }
};

/**
 * @param {string} wabaId  entry.id of the webhook
 * @param {object} change  { field, value }
 */
async function handleWhatsAppAccountEvent(wabaId, change) {
    const { field, value = {} } = change || {};
    if (!WA_FIELDS.includes(field)) return { ignored: true };
    const docs = await channelsOfWaba(wabaId);
    if (!docs.length) {
        console.warn(`[MP Meta] ${field} for unknown WABA ${wabaId}`);
        return { ignored: true };
    }

    if (field === 'message_template_status_update') {
        const st = TEMPLATE_STATUS[value.event];
        if (!st) return { ignored: true };
        const name = value.message_template_name || '';
        const reason = value.reason && value.reason !== 'NONE' ? String(value.reason) : '';
        await emitForWaba(docs, () => ({
            type: 'template_status', level: st.level, tab: 'messages', emailClient: value.event !== 'APPROVED', emailTeam: value.event !== 'APPROVED',
            title: { fr: `Modèle WhatsApp ${st.fr} : ${name}`, en: `WhatsApp template ${st.en}: ${name}` },
            body: value.event === 'APPROVED'
                ? { fr: `Meta a approuvé le modèle « ${name} » : vous pouvez maintenant l'envoyer.`, en: `Meta approved the template "${name}": you can now send it.` }
                : { fr: `Meta a ${st.fr} le modèle « ${name} ».${reason ? ` Raison : ${reason}.` : ''} Modifiez-le ou créez-en un autre.`, en: `Meta ${st.en} the template "${name}".${reason ? ` Reason: ${reason}.` : ''} Edit it or create another one.` },
            details: [{ label: { fr: 'Modèle', en: 'Template' }, value: `${name} (${value.message_template_language || '—'})` }, ...(reason ? [{ label: { fr: 'Raison', en: 'Reason' }, value: reason }] : [])]
        }));
        return { handled: 'template', event: value.event };
    }

    if (field === 'phone_number_quality_update') {
        const ev = String(value.event || '');
        if (!['FLAGGED', 'DOWNGRADE', 'UNFLAGGED', 'UPGRADE'].includes(ev)) return { ignored: true };
        const bad = ev === 'FLAGGED' || ev === 'DOWNGRADE';
        await emitForWaba(docs, () => ({
            type: 'whatsapp_quality', level: bad ? 'warning' : 'success', tab: 'connect', emailClient: bad, emailTeam: bad,
            title: bad
                ? { fr: 'Qualité WhatsApp en baisse', en: 'WhatsApp quality dropped' }
                : { fr: 'Qualité WhatsApp rétablie', en: 'WhatsApp quality restored' },
            body: bad
                ? { fr: `Meta signale des clients qui bloquent ou signalent vos messages sur ${value.display_phone_number || 'votre numéro'}. Envoyez moins de messages non sollicités pour éviter une limite.`, en: `Meta reports customers blocking or reporting your messages on ${value.display_phone_number || 'your number'}. Send fewer unsolicited messages to avoid a limit.` }
                : { fr: `La qualité de ${value.display_phone_number || 'votre numéro'} est de nouveau bonne.`, en: `The quality of ${value.display_phone_number || 'your number'} is good again.` },
            details: value.current_limit ? [{ label: { fr: 'Limite actuelle', en: 'Current limit' }, value: String(value.current_limit) }] : []
        }));
        return { handled: 'quality', event: ev };
    }

    // account_update
    const ev = String(value.event || '');
    if (ev === 'PARTNER_REMOVED') {
        for (const doc of docs) await markAccessLost(doc, 'Accès retiré : le compte WhatsApp Business a retiré Quasar de ses partenaires. Reconnectez WhatsApp pour recevoir les messages.', { clearToken: true });
        return { handled: 'partner_removed', channels: docs.length };
    }
    if (ev === 'DISABLED_UPDATE') {
        const state = String(value.ban_info?.waba_ban_state || '');
        if (state === 'REINSTATE') {
            for (const doc of docs) {
                const ch = doc.data();
                if (!ch.health?.broken || !ch.accessToken) continue;
                await doc.ref.set({ health: { broken: false, sticky: false, error: null, checkedAt: nowIso() }, lastError: null }, { merge: true });
                await events.channelRestored(ch.projectId, { type: 'whatsapp', label: ch.label || ch.externalId }).catch(() => { });
            }
            return { handled: 'reinstated' };
        }
        if (state === 'DISABLE') {
            for (const doc of docs) await markAccessLost(doc, 'Compte WhatsApp Business suspendu par Meta : les messages ne passent plus. Faites appel dans WhatsApp Manager.', { sticky: true });
            return { handled: 'disabled' };
        }
        if (state === 'SCHEDULE_FOR_DISABLE') {
            const when = value.ban_info?.waba_ban_date ? ` le ${value.ban_info.waba_ban_date}` : '';
            await emitForWaba(docs, () => ({
                type: 'whatsapp_account', level: 'warning', tab: 'connect', emailClient: true, emailTeam: true,
                title: { fr: 'Compte WhatsApp bientôt suspendu', en: 'WhatsApp account about to be suspended' },
                body: { fr: `Meta prévoit de suspendre votre compte WhatsApp Business${when}. Ouvrez WhatsApp Manager pour voir la raison et faire appel.`, en: `Meta plans to suspend your WhatsApp Business account${when ? ` on ${value.ban_info.waba_ban_date}` : ''}. Open WhatsApp Manager to see why and appeal.` }
            }));
            return { handled: 'scheduled_disable' };
        }
        return { ignored: true };
    }
    if (ev === 'ACCOUNT_RESTRICTION' || ev === 'ACCOUNT_VIOLATION') {
        const detail = ev === 'ACCOUNT_VIOLATION'
            ? String(value.violation_info?.violation_type || '')
            : (value.restriction_info || []).map(r => `${r.restriction_type}${r.expiration ? ` (jusqu'au ${r.expiration})` : ''}`).join(', ');
        await emitForWaba(docs, () => ({
            type: 'whatsapp_account', level: 'warning', tab: 'connect', emailClient: true, emailTeam: true,
            title: ev === 'ACCOUNT_VIOLATION'
                ? { fr: 'Avertissement de Meta sur votre compte WhatsApp', en: 'Meta warning on your WhatsApp account' }
                : { fr: 'Compte WhatsApp limité par Meta', en: 'WhatsApp account limited by Meta' },
            body: {
                fr: 'Meta a signalé un problème avec votre compte WhatsApp Business. Ouvrez WhatsApp Manager pour voir le détail.',
                en: 'Meta flagged an issue with your WhatsApp Business account. Open WhatsApp Manager for the details.'
            },
            details: detail ? [{ label: { fr: 'Détail', en: 'Detail' }, value: detail }] : []
        }));
        return { handled: ev.toLowerCase() };
    }
    return { ignored: true };
}

module.exports = {
    parseSignedRequest, handleDeauthorize, handleDataDeletion, deletionStatus,
    handleWhatsAppAccountEvent, WA_FIELDS
};
