/**
 * Messaging Platform (clients) — HTTP routes, mounted under /api/mp.
 *
 * Separate from the private Quasar inbox (/api/webhook/meta, /api/sms/*):
 *   GET/POST /api/mp/webhook/meta              Meta webhook of the CLIENT Meta app
 *   POST     /api/mp/sms/twilio/:webhookKey    Twilio inbound SMS for a client number
 *   /api/mp/projects/:projectId/...            Inbox + channel management (auth)
 *
 * Env:
 *   MP_META_VERIFY_TOKEN      verify token for the client Meta app webhook
 *   MP_META_APP_SECRET        app secret(s) of the client Meta app (comma separated)
 *   MP_META_ALLOW_UNSIGNED    "true" to accept unsigned webhooks (local tests only)
 *   MP_PUBLIC_BASE_URL        public base URL used for Twilio signature checks
 */
const crypto = require('crypto');
const express = require('express');
const twilio = require('twilio');
const core = require('./core');
const promptLayers = require('./prompt');
const { db } = require('../firebase-admin');
const gmail = require('./gmail');
const connect = require('./connect');
const lifecycle = require('./meta-lifecycle');
const embed = require('./embed');
const events = require('../portal-events');
const webPush = require('../web-push');

// Local dev uses http://localhost:<port>; production uses the public hosting URL
function serverUrlFor(req) {
    const host = req.get('host') || '';
    if (/localhost|127\.0\.0\.1/.test(host)) return `http://${host}`;
    return process.env.MP_PUBLIC_BASE_URL || process.env.SERVER_URL || 'https://quasar-erp-b26d5.web.app';
}

const DEFAULT_BASE_URL = 'https://quasar-erp-b26d5.web.app';

// Pages Google may send the user back to after a Gmail connection (no open redirect)
const RETURN_HOSTS = ['solutionsquasar.ca', 'www.solutionsquasar.ca', 'quasar-erp-b26d5.web.app', 'quasar-erp-b26d5.firebaseapp.com'];
function safeReturnTo(url) {
    try {
        const u = new URL(String(url || ''));
        if (u.protocol === 'https:' && RETURN_HOSTS.includes(u.hostname)) return u.toString();
        if (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return u.toString();
    } catch (_) { /* invalid URL */ }
    return null;
}

// ---------- Security helpers ----------

function verifyMetaSignature(req) {
    const secrets = (process.env.MP_META_APP_SECRET || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!secrets.length) {
        if (process.env.MP_META_ALLOW_UNSIGNED === 'true') return true;
        console.error('[MP Meta] MP_META_APP_SECRET manquant : webhook refusé.');
        return false;
    }
    const signature = req.get('x-hub-signature-256') || '';
    if (!signature.startsWith('sha256=') || !req.rawBody) return false;
    const received = Buffer.from(signature.slice(7), 'hex');
    return secrets.some(secret => {
        const expected = crypto.createHmac('sha256', secret).update(req.rawBody).digest();
        return expected.length === received.length && crypto.timingSafeEqual(expected, received);
    });
}

/** ERP staff can access every project; portal clients only their own. */
function canAccessProject(user, projectId) {
    if (!user) return false;
    if (user.role === 'client') return user.projectId === projectId;
    return true;
}

function requireProjectAccess(req, res, next) {
    if (!canAccessProject(req.user, req.params.projectId)) {
        return res.status(403).json({ success: false, error: 'Accès refusé à ce projet.' });
    }
    next();
}

function requireStaff(req, res, next) {
    if (req.user?.role === 'client') {
        return res.status(403).json({ success: false, error: 'Réservé à l\'administrateur.' });
    }
    next();
}

// ---------- Meta parsing (copied from Quasar, kept independent) ----------

function describeWhatsAppMessage(m) {
    const cap = (o) => o?.caption ? ` ${o.caption}` : '';
    switch (m.type) {
        case 'text': return { text: m.text?.body || '', isRealText: true };
        case 'button': return { text: m.button?.text || '', isRealText: true };
        case 'interactive': return { text: m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '', isRealText: true };
        case 'image': return { text: `[📷 Photo]${cap(m.image)}`, isRealText: !!m.image?.caption };
        case 'video': return { text: `[🎬 Vidéo]${cap(m.video)}`, isRealText: !!m.video?.caption };
        case 'document': return { text: `[📄 Document${m.document?.filename ? ' : ' + m.document.filename : ''}]${cap(m.document)}`, isRealText: !!m.document?.caption };
        case 'audio': return { text: m.audio?.voice ? '[🎤 Message vocal]' : '[🎵 Audio]', isRealText: false };
        case 'sticker': return { text: '[Autocollant]', isRealText: false };
        case 'location': return { text: `[📍 Position] https://maps.google.com/?q=${m.location?.latitude},${m.location?.longitude}`, isRealText: false };
        case 'contacts': return { text: `[👤 Contact partagé : ${m.contacts?.[0]?.name?.formatted_name || ''}]`, isRealText: false };
        case 'reaction': return { text: '', isRealText: false };
        default: return { text: '[Message non pris en charge — voir WhatsApp]', isRealText: false };
    }
}

function describeMetaMessage(msg) {
    if (!msg || msg.is_deleted) return { text: '', isRealText: false };
    const parts = [];
    if (msg.reply_to?.story) parts.push('[↩️ Réponse à votre story]');
    for (const a of msg.attachments || []) {
        const url = a.payload?.url ? ` ${a.payload.url}` : '';
        const map = { image: '[📷 Photo]', video: '[🎬 Vidéo]', file: '[📄 Fichier]', story_mention: '[📣 Mention dans une story]', share: '[🔗 Publication partagée]', ig_reel: '[🔗 Reel partagé]', reel: '[🔗 Reel partagé]' };
        if (a.type === 'audio') parts.push('[🎤 Message vocal]');
        else if (a.type === 'location') parts.push('[📍 Position]');
        else parts.push(`${map[a.type] || `[Pièce jointe : ${a.type}]`}${url}`);
    }
    if (msg.is_unsupported) parts.push('[Message non pris en charge — voir l\'application]');
    if (msg.text) parts.push(msg.text);
    return { text: parts.join('\n').trim(), isRealText: !!msg.text };
}

async function processMetaPayload(body) {
    const jobs = [];

    if (body.object === 'whatsapp_business_account') {
        for (const entry of body.entry || []) {
            for (const change of entry.changes || []) {
                const value = change.value || {};
                // Account events: access removed, ban, template approved/rejected, quality (Meta retries: handled once)
                if (lifecycle.WA_FIELDS.includes(change.field)) {
                    if (connect.isBlockedMetaId(entry.id)) continue;
                    const key = 'wa_' + crypto.createHash('sha256').update(`${entry.id}|${change.field}|${JSON.stringify(value)}`).digest('hex').slice(0, 40);
                    jobs.push(core.claimEvent(key).then(first => first ? lifecycle.handleWhatsAppAccountEvent(entry.id, change) : null));
                    continue;
                }
                // Delivery statuses of what we sent (sent / delivered / read / failed + reason)
                if (value.statuses?.length && !connect.isBlockedMetaId(entry.id)) {
                    const stChannel = await core.getChannel('whatsapp', value.metadata?.phone_number_id);
                    if (stChannel) for (const st of value.statuses) jobs.push(core.recordDeliveryStatus({ channel: stChannel, status: st }));
                }
                if (!value.messages?.length) continue;
                // Shared test account (also on the private Quasar inbox): never answer from the client platform
                if (connect.isBlockedMetaId(entry.id)) continue;
                const channel = await core.getChannel('whatsapp', value.metadata?.phone_number_id);
                if (!channel) {
                    console.warn(`[MP Meta] No client channel for WhatsApp phone_number_id ${value.metadata?.phone_number_id}`);
                    continue;
                }
                const contactName = value.contacts?.[0]?.profile?.name || null;
                for (const m of value.messages) {
                    const { text, isRealText } = describeWhatsAppMessage(m);
                    if (!text) continue;
                    jobs.push(core.handleInbound({
                        channel, contactId: m.from, text, isRealText, messageId: m.id, contactName,
                        timestamp: m.timestamp ? new Date(Number(m.timestamp) * 1000).toISOString() : null
                    }));
                }
            }
        }
    } else if (body.object === 'page' || body.object === 'instagram') {
        const type = body.object === 'instagram' ? 'instagram' : 'facebook';
        for (const entry of body.entry || []) {
            const channel = await core.getChannel(type, entry.id);
            if (!channel) {
                console.warn(`[MP Meta] No client channel for ${type} ${entry.id}`);
                continue;
            }
            for (const ev of entry.messaging || []) {
                const msg = ev.message;
                if (!msg) continue; // reads, reactions, postbacks
                const { text, isRealText } = describeMetaMessage(msg);
                if (!text) continue;
                if (msg.is_echo) {
                    jobs.push(core.handleEcho({ channel, contactId: String(ev.recipient?.id), text, messageId: msg.mid }));
                } else {
                    jobs.push(core.handleInbound({
                        channel, contactId: String(ev.sender?.id), text, isRealText, messageId: msg.mid,
                        timestamp: ev.timestamp ? new Date(Number(ev.timestamp)).toISOString() : null
                    }));
                }
            }
        }
    }

    const results = await Promise.allSettled(jobs);
    results.filter(r => r.status === 'rejected').forEach(r => console.error('[MP Meta] Job failed:', r.reason?.message || r.reason));
}

// ---------- Router ----------

function createRouter({ verifyToken }) {
    const router = express.Router();

    // Meta webhook verification (client Meta app)
    router.get('/webhook/meta', (req, res) => {
        const expected = (process.env.MP_META_VERIFY_TOKEN || '').trim();
        if (expected && req.query['hub.mode'] === 'subscribe' && (req.query['hub.verify_token'] || '').trim() === expected) {
            return res.status(200).send(req.query['hub.challenge']);
        }
        res.sendStatus(403);
    });

    router.post('/webhook/meta', async (req, res) => {
        if (!verifyMetaSignature(req)) {
            console.warn('[MP Meta] Invalid signature — rejected.');
            return res.sendStatus(403);
        }
        try {
            await processMetaPayload(req.body || {});
        } catch (e) {
            console.error('[MP Meta] Processing error:', e.message);
        }
        res.sendStatus(200);
    });

    // Meta callbacks of the client app (set in the app dashboard: Facebook Login for Business › Settings).
    // Body: signed_request (form-encoded), signed with the app secret.
    router.post('/meta/deauthorize', async (req, res) => {
        const payload = lifecycle.parseSignedRequest(req.body?.signed_request);
        if (!payload) return res.sendStatus(400);
        try { await lifecycle.handleDeauthorize(payload.user_id); }
        catch (e) { console.error('[MP Meta] Deauthorize failed:', e.message); }
        res.sendStatus(200);
    });

    router.post('/meta/data-deletion', async (req, res) => {
        const payload = lifecycle.parseSignedRequest(req.body?.signed_request);
        if (!payload) return res.status(400).json({ error: 'invalid signed_request' });
        try {
            const { code } = await lifecycle.handleDataDeletion(payload.user_id);
            res.json({ url: `${serverUrlFor(req)}/api/mp/meta/data-deletion/status?code=${code}`, confirmation_code: code });
        } catch (e) {
            console.error('[MP Meta] Data deletion failed:', e.message);
            res.status(500).json({ error: 'deletion failed' });
        }
    });

    // Public page Meta links the person to, to follow their deletion request
    router.get('/meta/data-deletion/status', async (req, res) => {
        const st = await lifecycle.deletionStatus(req.query.code).catch(() => null);
        const page = (title, text) => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>`
            + `<body style="font-family:system-ui,sans-serif;max-width:560px;margin:60px auto;padding:0 20px;color:#1f2937;line-height:1.5"><h1 style="font-size:1.4rem">${title}</h1>${text}</body></html>`;
        if (!st) return res.status(404).send(page('Demande introuvable / Request not found', '<p>Ce code de confirmation est inconnu.</p><p>This confirmation code is unknown.</p>'));
        const when = new Date(st.completedAt || st.requestedAt).toISOString().slice(0, 10);
        res.send(page('Suppression des données / Data deletion',
            `<p><strong>Terminée le ${when}.</strong> Solutions Quasar a supprimé les accès à vos Pages Facebook et comptes Instagram ainsi que le lien avec votre compte Facebook.</p>`
            + `<p><strong>Completed on ${when}.</strong> Solutions Quasar deleted the access to your Facebook Pages and Instagram accounts and the link to your Facebook account.</p>`
            + `<p style="color:#6b7280;font-size:.9rem">Code : ${req.query.code}</p>`));
    });

    // Twilio inbound SMS. The webhook key in the URL identifies the channel;
    // the Twilio signature is also checked when the channel has its own auth token.
    router.post('/sms/twilio/:webhookKey', async (req, res) => {
        const channel = await core.getChannelByWebhookKey(req.params.webhookKey).catch(() => null);
        if (!channel || channel.type !== 'sms') return res.sendStatus(404);

        const authToken = channel.twilioAuthToken || process.env.TWILIO_AUTH_TOKEN;
        if (authToken) {
            const url = `${process.env.MP_PUBLIC_BASE_URL || DEFAULT_BASE_URL}/api/mp/sms/twilio/${req.params.webhookKey}`;
            if (!twilio.validateRequest(authToken, req.get('x-twilio-signature') || '', url, req.body || {})) {
                console.warn(`[MP SMS] Invalid Twilio signature for channel ${channel.id}`);
                return res.sendStatus(403);
            }
        }

        const { From, Body, MessageSid, NumMedia } = req.body || {};
        if (From) {
            const media = Number(NumMedia || 0) > 0 ? '[📷 Pièce jointe MMS]' : '';
            const text = [media, Body].filter(Boolean).join('\n').trim();
            if (text) {
                await core.handleInbound({ channel, contactId: From, text, isRealText: !!Body, messageId: MessageSid })
                    .catch(e => console.error('[MP SMS] Inbound failed:', e.message));
            }
        }
        res.type('text/xml').send('<Response></Response>');
    });

    // ----- Authenticated inbox API -----
    const auth = [verifyToken, requireProjectAccess];

    // Inbox routes also accept an embed session token (Bearer emb_…) from the widget in another app.
    const verifyTokenOrEmbed = async (req, res, next) => {
        const bearer = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
        if (!bearer.startsWith('emb_')) return verifyToken(req, res, next);
        const s = await embed.verifySession(bearer).catch(() => null);
        if (!s) return res.status(401).json({ success: false, error: 'Session expirée : rechargez la page.', code: 'embed_expired' });
        req.user = { role: 'client', projectId: s.projectId, email: s.userName, embed: true };
        next();
    };
    const inboxAuth = [verifyTokenOrEmbed, requireProjectAccess];

    // ----- Embeddable inbox: session tokens and integration keys -----
    // Called by the other app's BACKEND with its integration key (never from a browser).
    router.post('/embed/session', async (req, res) => {
        try {
            const raw = (req.get('authorization') || '').replace(/^Bearer\s+/i, '') || req.body?.key;
            const { projectId, keyId } = await embed.checkKey(raw);
            res.json({ success: true, ...(await embed.createSession({ projectId, keyId, userName: req.body?.userName, ttl: req.body?.ttl })) });
        } catch (e) {
            res.status(401).json({ success: false, error: e.message });
        }
    });

    // Effective AI state of a conversation: its channel must have an agent and AI replies on.
    // The project's channels plus its subscription state (a stopped subscription pauses the AI everywhere)
    const channelsById = async (projectId) => {
        const [list, service] = await Promise.all([core.listChannels(projectId), require('../billing').serviceStatus(projectId).catch(() => ({ allowed: true }))]);
        const map = new Map(list.map(c => [c.id, c]));
        map.service = service;
        return map;
    };
    const aiState = (conv, channels) => {
        if (channels.service && !channels.service.allowed) return { channel: false, reason: 'subscription_inactive' };
        const ch = channels.get(conv.channelId) || [...channels.values()].find(c => c.type === conv.channel);
        if (!ch) return { channel: false, reason: 'no_channel' };
        if (!ch.agentId) return { channel: false, reason: 'no_agent', channelId: ch.id };
        if (ch.aiEnabled === false) return { channel: false, reason: 'channel_off', channelId: ch.id };
        return { channel: true, channelId: ch.id };
    };

    router.get('/projects/:projectId/conversations', inboxAuth, async (req, res) => {
        try {
            const [snap, channels] = await Promise.all([
                core.conversationsRef(req.params.projectId).orderBy('lastMessageAt', 'desc').limit(200).get(),
                channelsById(req.params.projectId)
            ]);
            const conversations = snap.docs.map(d => {
                const { messages, ...rest } = d.data();
                return { id: d.id, ...rest, ai: aiState(rest, channels), messageCount: (messages || []).length };
            });
            res.json({ success: true, conversations });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    router.get('/projects/:projectId/conversations/:convId', inboxAuth, async (req, res) => {
        try {
            const ref = core.conversationsRef(req.params.projectId).doc(req.params.convId);
            const snap = await ref.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Conversation introuvable.' });
            if (snap.data().unread) await ref.set({ unread: false }, { merge: true });
            const channels = await channelsById(req.params.projectId);
            res.json({ success: true, conversation: { id: snap.id, ...snap.data(), ai: aiState(snap.data(), channels), unread: false } });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    router.post('/projects/:projectId/conversations/:convId/reply', inboxAuth, async (req, res) => {
        const text = String(req.body?.text || '').trim();
        if (!text) return res.status(400).json({ success: false, error: 'Message vide.' });
        try {
            const messageId = await core.sendManualReply({ projectId: req.params.projectId, convId: req.params.convId, text, user: req.user });
            res.json({ success: true, messageId });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.patch('/projects/:projectId/conversations/:convId', inboxAuth, async (req, res) => {
        try {
            const update = {};
            if (typeof req.body?.aiEnabled === 'boolean') update.aiEnabled = req.body.aiEnabled;
            if (typeof req.body?.unread === 'boolean') update.unread = req.body.unread;
            if (typeof req.body?.contactName === 'string') update.contactName = req.body.contactName.trim().slice(0, 120);
            // Archived: hidden from the inbox until the contact writes again (handleInbound clears it)
            if (typeof req.body?.archived === 'boolean') Object.assign(update, { archived: req.body.archived, archivedAt: req.body.archived ? new Date().toISOString() : null, ...(req.body.archived ? { unread: false } : {}) });
            if (!Object.keys(update).length) return res.status(400).json({ success: false, error: 'Rien à modifier.' });
            const ref = core.conversationsRef(req.params.projectId).doc(req.params.convId);
            if (!(await ref.get()).exists) return res.status(404).json({ success: false, error: 'Conversation introuvable.' });
            await ref.set(update, { merge: true });
            res.json({ success: true });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // Permanently delete a conversation from the inbox (the contact keeps their own copy)
    router.delete('/projects/:projectId/conversations/:convId', inboxAuth, async (req, res) => {
        try {
            const ref = core.conversationsRef(req.params.projectId).doc(req.params.convId);
            if (!(await ref.get()).exists) return res.status(404).json({ success: false, error: 'Conversation introuvable.' });
            await db.recursiveDelete(ref);
            console.log(`[MP] Conversation ${req.params.convId} deleted in ${req.params.projectId} by ${req.user?.email || req.user?.uid || 'widget'}`);
            res.json({ success: true });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // ----- Channel management (ERP staff only: holds provider tokens) -----
    const staff = [verifyToken, requireStaff];

    router.get('/projects/:projectId/embed/keys', staff, async (req, res) => {
        try { res.json({ success: true, keys: await embed.listKeys(req.params.projectId) }); }
        catch (e) { res.status(500).json({ success: false, error: e.message }); }
    });
    router.post('/projects/:projectId/embed/keys', staff, async (req, res) => {
        try { res.json({ success: true, ...(await embed.createKey(req.params.projectId, { label: req.body?.label, user: req.user })) }); }
        catch (e) { res.status(400).json({ success: false, error: e.message }); }
    });
    router.delete('/projects/:projectId/embed/keys/:keyId', staff, async (req, res) => {
        try { await embed.revokeKey(req.params.projectId, req.params.keyId); res.json({ success: true }); }
        catch (e) { res.status(400).json({ success: false, error: e.message }); }
    });
    // Staff preview of the widget, without a key
    router.post('/projects/:projectId/embed/preview-session', staff, async (req, res) => {
        try { res.json({ success: true, ...(await embed.createSession({ projectId: req.params.projectId, userName: req.user?.email, ttl: 3600 })) }); }
        catch (e) { res.status(400).json({ success: false, error: e.message }); }
    });

    router.get('/projects/:projectId/channels', staff, async (req, res) => {
        try {
            const channels = await core.listChannels(req.params.projectId);
            // SMS: does Twilio send this number's messages to this channel? (check only, never slower than 5 s)
            const smsCheck = (c) => Promise.race([require('./providers').syncSmsWebhook(c), new Promise(r => setTimeout(() => r({ status: 'error', message: 'Twilio ne répond pas.' }), 5000))]);
            const webhook = await Promise.all(channels.map(c => (c.type === 'sms' && c.active !== false ? smsCheck(c) : null)));
            res.json({ success: true, channels: channels.map((c, i) => ({ ...core.publicChannel(c, { withWebhookKey: true }), ...(webhook[i] ? { webhook: webhook[i] } : {}) })) });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    router.post('/projects/:projectId/channels', staff, async (req, res) => {
        try {
            const ch = await core.saveChannel(req.params.projectId, req.body || {});
            // SMS: point the Twilio number to this channel right away (a recreated channel has a new address)
            const webhook = ch.type === 'sms' ? await require('./providers').syncSmsWebhook(ch, { base: process.env.MP_PUBLIC_BASE_URL || DEFAULT_BASE_URL, fix: true }) : null;
            res.json({ success: true, channel: { ...core.publicChannel(ch, { withWebhookKey: true }), ...(webhook ? { webhook } : {}) } });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.delete('/projects/:projectId/channels/:channelId', staff, async (req, res) => {
        try {
            const gone = await core.getChannelById(req.params.channelId);
            await core.deleteChannel(req.params.projectId, req.params.channelId);
            if (gone) events.channelDisconnected(req.params.projectId, { type: gone.type, label: gone.label || gone.externalId }).catch(() => { });
            res.json({ success: true });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    // Test a channel's token against the Graph API
    router.post('/projects/:projectId/channels/:channelId/test', staff, async (req, res) => {
        try {
            const ch = await core.getChannelById(req.params.channelId);
            if (!ch || ch.projectId !== req.params.projectId) return res.status(404).json({ success: false, error: 'Canal introuvable.' });
            if (ch.type === 'sms') {
                const w = await require('./providers').syncSmsWebhook(ch, { base: process.env.MP_PUBLIC_BASE_URL || DEFAULT_BASE_URL, fix: true });
                if (w.status === 'ok') return res.json({ success: true, info: 'Twilio est bien relié à ce canal. Envoyez un SMS au numéro pour tester.' });
                if (w.status === 'fixed') return res.json({ success: true, info: 'Adresse corrigée dans Twilio : les SMS arrivent maintenant ici. Envoyez un SMS pour tester.' });
                return res.status(400).json({ success: false, error: w.message || 'Vérification Twilio impossible.' });
            }
            if (ch.type === 'email') {
                // "Test" on a Gmail channel = sync now
                const { imported } = await core.syncEmailChannel(ch);
                return res.json({ success: true, info: `Gmail synchronisé : ${imported} nouveau(x) courriel(s).` });
            }
            const me = await require('./providers').inspectMetaToken(ch.accessToken);
            res.json({ success: true, account: me });
        } catch (e) {
            res.status(400).json({ success: false, error: e.response?.data?.error?.message || e.message });
        }
    });

    // ----- Outbound + WhatsApp templates (staff, and portal clients on their own project) -----
    router.post('/projects/:projectId/messages', auth, async (req, res) => {
        try {
            const { channelId, to, text, template } = req.body || {};
            const r = await core.startOutbound({ projectId: req.params.projectId, channelId, to, text, template, user: req.user });
            res.json({ success: true, ...r });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.get('/projects/:projectId/channels/:channelId/templates', auth, async (req, res) => {
        try {
            res.json({ success: true, templates: await core.listWhatsAppTemplates(req.params.projectId, req.params.channelId) });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.post('/projects/:projectId/channels/:channelId/templates', auth, async (req, res) => {
        try {
            const created = await core.createWhatsAppTemplate(req.params.projectId, req.params.channelId, req.body || {});
            res.json({ success: true, template: created });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    // ----- Gmail per project -----
    // Returns the Google sign-in URL; the signed state carries the project, agent and return page.
    router.get('/projects/:projectId/gmail/auth-url', staff, (req, res) => {
        try {
            const url = gmail.getAuthUrl({
                projectId: req.params.projectId,
                agentId: req.query.agentId || null,
                aiEnabled: req.query.aiEnabled === 'true',
                label: req.query.label || null,
                returnTo: safeReturnTo(req.query.returnTo),
                serverUrl: serverUrlFor(req)
            });
            res.json({ success: true, url });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // ----- Self-service connection (client portal; staff can use it too) -----
    router.get('/projects/:projectId/connect', auth, async (req, res) => {
        try {
            const channels = await core.listChannels(req.params.projectId);
            res.json({ success: true, config: connect.publicConfig(), channels: channels.map(c => core.publicChannel(c)) });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // Pages + Instagram accounts the person granted in Facebook Login for Business (no tokens returned)
    router.post('/projects/:projectId/connect/meta/assets', auth, async (req, res) => {
        try {
            res.json({ success: true, pages: await connect.listMetaAssets(req.body?.userToken) });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.post('/projects/:projectId/connect/meta', auth, async (req, res) => {
        try {
            const { userToken, pageIds, instagramIds } = req.body || {};
            const results = await connect.connectMetaAssets({
                projectId: req.params.projectId, userToken,
                pageIds: Array.isArray(pageIds) ? pageIds.map(String) : [],
                instagramIds: Array.isArray(instagramIds) ? instagramIds.map(String) : []
            });
            for (const r of results.filter(x => x.ok)) events.channelConnected(req.params.projectId, { type: r.type, label: r.name }).catch(() => { });
            res.json({ success: true, results });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.post('/projects/:projectId/connect/whatsapp', auth, async (req, res) => {
        try {
            const { code, wabaId, phoneNumberId } = req.body || {};
            const result = await connect.connectWhatsApp({ projectId: req.params.projectId, code, wabaId, phoneNumberId });
            events.channelConnected(req.params.projectId, { type: 'whatsapp', label: result.channel?.label || null }).catch(() => { });
            res.json({ success: true, ...result });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.get('/projects/:projectId/connect/gmail/auth-url', auth, (req, res) => {
        try {
            const url = gmail.getAuthUrl({
                projectId: req.params.projectId,
                agentId: null,
                aiEnabled: false, // AI replies on email stay off until the team turns them on
                label: null,
                returnTo: safeReturnTo(req.query.returnTo),
                serverUrl: serverUrlFor(req)
            });
            res.json({ success: true, url });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // AI replies on/off for a whole channel (client can do it once an agent is assigned)
    router.patch('/projects/:projectId/connect/channels/:channelId', auth, async (req, res) => {
        try {
            const ch = await core.getChannelById(req.params.channelId);
            if (!ch || ch.projectId !== req.params.projectId) return res.status(404).json({ success: false, error: 'Canal introuvable.' });
            const aiEnabled = req.body?.aiEnabled === true;
            if (aiEnabled && !ch.agentId) return res.status(400).json({ success: false, error: 'Aucun assistant IA n\'est encore assigné à ce canal : contactez l\'équipe Quasar.' });
            await db.collection('mp_channels').doc(ch.id).set({ aiEnabled, updatedAt: new Date().toISOString() }, { merge: true });
            res.json({ success: true, aiEnabled });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.delete('/projects/:projectId/connect/channels/:channelId', auth, async (req, res) => {
        try {
            const gone = await core.getChannelById(req.params.channelId);
            await core.deleteChannel(req.params.projectId, req.params.channelId);
            if (gone) events.channelDisconnected(req.params.projectId, { type: gone.type, label: gone.label || gone.externalId }).catch(() => { });
            res.json({ success: true });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    // Google redirects here (no ERP session): the state signature identifies the project.
    router.get('/gmail/callback', async (req, res) => {
        const back = (returnTo, params) => {
            const target = safeReturnTo(returnTo) || `${DEFAULT_BASE_URL}/erp/index.html#ai-agents`;
            const sep = target.includes('?') ? '&' : (target.includes('#') ? '?' : '?');
            return `${target}${sep}${params}`;
        };
        let returnTo = null;
        try {
            if (req.query.error) throw new Error(`Google : ${req.query.error}`);
            const r = await gmail.handleCallback({ code: req.query.code, state: req.query.state, serverUrl: serverUrlFor(req) });
            returnTo = r.returnTo;
            await events.channelConnected(r.projectId, { type: 'email', label: r.email }).catch(() => { });
            res.redirect(back(returnTo, `gmail=connected&email=${encodeURIComponent(r.email)}`));
        } catch (e) {
            console.error('[MP Gmail] Callback error:', e.message);
            res.redirect(back(returnTo, `gmail=error&message=${encodeURIComponent(e.message)}`));
        }
    });

    // ----- Appointment reminders (settings, recent sends, test) -----
    const reminders = require('../reminders');
    router.get('/projects/:projectId/reminders', auth, async (req, res) => {
        try {
            const [settings, log, pending] = await Promise.all([reminders.getSettings(req.params.projectId), reminders.recentLog(req.params.projectId), reminders.pending(req.params.projectId)]);
            res.json({ success: true, settings, log, pending });
        } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    });
    router.put('/projects/:projectId/reminders', auth, async (req, res) => {
        try { res.json({ success: true, settings: await reminders.saveSettings(req.params.projectId, req.body || {}) }); }
        catch (e) { res.status(400).json({ success: false, error: e.message }); }
    });
    router.post('/projects/:projectId/reminders/test', auth, async (req, res) => {
        try {
            const { phone, email } = req.body || {};
            if (!phone && !email) return res.status(400).json({ success: false, error: 'Numéro ou courriel requis pour le test.' });
            res.json({ success: true, ...(await reminders.sendTest(req.params.projectId, { phone, email })) });
        } catch (e) { res.status(400).json({ success: false, error: e.message }); }
    });

    // ----- Portal: browser notifications and preferences -----
    router.get('/push-key', (req, res) => res.json({ success: true, publicKey: webPush.publicKey() }));
    router.post('/projects/:projectId/push', auth, async (req, res) => {
        try { await webPush.subscribe(req.params.projectId, req.body?.subscription, req.user); res.json({ success: true }); }
        catch (e) { res.status(400).json({ success: false, error: e.message }); }
    });
    router.delete('/projects/:projectId/push', auth, async (req, res) => {
        await webPush.unsubscribe(req.params.projectId, req.body?.endpoint);
        res.json({ success: true });
    });
    // Language of the client's emails and notifications (the portal sends the one it displays)
    router.post('/projects/:projectId/portal/prefs', auth, async (req, res) => {
        try {
            const lang = req.body?.lang === 'en' ? 'en' : 'fr';
            await db.collection('ai_projects').doc(req.params.projectId).set({ portalLang: lang }, { merge: true });
            res.json({ success: true, lang });
        } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    });

    // ----- Platform rules (layer 1, shared by all client agents) -----
    router.get('/platform/prompt', staff, async (req, res) => {
        try {
            res.json({ success: true, ...(await promptLayers.getPlatformRules()) });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    router.put('/platform/prompt', staff, async (req, res) => {
        try {
            const { rules, reset } = req.body || {};
            if (!reset && (!rules || String(rules).trim().length < 20)) {
                return res.status(400).json({ success: false, error: 'Les règles sont vides ou trop courtes.' });
            }
            if (rules && String(rules).length > 20000) return res.status(400).json({ success: false, error: 'Règles trop longues (20 000 caractères max).' });
            await promptLayers.setPlatformRules(reset ? null : rules, req.user);
            res.json({ success: true, ...(await promptLayers.getPlatformRules()) });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // Final prompt an agent receives on a channel (all layers assembled)
    router.get('/projects/:projectId/agents/:agentId/prompt-preview', staff, async (req, res) => {
        try {
            const preview = await core.previewPrompt({
                projectId: req.params.projectId,
                agentId: req.params.agentId,
                channelType: core.CHANNEL_TYPES.includes(req.query.channel) ? req.query.channel : 'sms'
            });
            res.json({ success: true, ...preview });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    // Generate an agent's own instructions (layer 2) from a business brief.
    // The brief is saved on the agent (promptBrief) so it can be edited and regenerated later;
    // the generated text is only returned: the user reviews it and saves the agent from the ERP.
    // Setup wizard: pre-fill the business sheet from Google Maps, the website, the Facebook Page and a web search
    router.post('/projects/:projectId/prefill', staff, async (req, res) => {
        try {
            const result = await require('./prefill').prefillBusiness(req.params.projectId, req.body || {});
            res.json({ success: true, ...result });
        } catch (e) {
            console.error('[Prefill]', e.message);
            res.status(400).json({ success: false, error: e.message });
        }
    });

    router.post('/projects/:projectId/generate-prompt', staff, async (req, res) => {
        try {
            const { brief, agentId } = req.body || {};
            const { projectId } = req.params;
            let agent = null;
            if (agentId) {
                const snap = await db.collection('ai_agents').doc(agentId).get();
                if (!snap.exists) return res.status(404).json({ success: false, error: 'Agent introuvable.' });
                agent = snap.data();
                const agentProject = agent.knowledgeBase?.projectId || agent.projectId;
                if (agentProject && agentProject !== projectId) return res.status(403).json({ success: false, error: 'Agent rattaché à un autre projet.' });
            }
            const projectSnap = await db.collection('ai_projects').doc(projectId).get();
            const fullAgent = !!projectSnap.data()?.serviceAccountKey;
            const tools = Object.entries(agent?.tools || {}).filter(([, on]) => on === true).map(([n]) => n);
            const result = await promptLayers.generateAgentPrompt({ brief, fullAgent, tools });
            if (agentId) {
                await db.collection('ai_agents').doc(agentId).set({ promptBrief: result.brief, promptBriefUpdatedAt: new Date().toISOString() }, { merge: true });
            }
            res.json({ success: true, prompt: result.prompt, brief: result.brief, mode: fullAgent ? 'full' : 'prompt' });
        } catch (e) {
            res.status(400).json({ success: false, error: e.message });
        }
    });

    // Simulate an inbound message (records the AI reply without sending it)
    router.post('/projects/:projectId/simulate', staff, async (req, res) => {
        try {
            const { channelId, text, contactId } = req.body || {};
            const ch = await core.getChannelById(channelId);
            if (!ch || ch.projectId !== req.params.projectId) return res.status(404).json({ success: false, error: 'Canal introuvable.' });
            if (!text) return res.status(400).json({ success: false, error: 'Texte requis.' });
            const result = await core.handleInbound({
                channel: ch,
                contactId: contactId || 'simulation',
                contactName: 'Simulation',
                text: String(text),
                messageId: `sim_${Date.now()}`,
                dryRun: true
            });
            res.json({ success: true, ...result });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    return router;
}

/** Mounts the client messaging platform on the Express app. */
function mountMessagingPlatform(app, { verifyToken, processAiChat }) {
    core.setDeps({ processAiChat });
    app.use('/api/mp', createRouter({ verifyToken }));
    console.log('[Messaging Platform] Routes mounted on /api/mp');
}

module.exports = { mountMessagingPlatform, syncAllEmailChannels: core.syncAllEmailChannels };
