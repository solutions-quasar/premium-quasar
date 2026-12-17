/**
 * Calls to the Telnyx SMS numbers (the pool of local US numbers that send the sequences).
 * A prospect who calls back the number that texted them is forwarded to Ben's phone, through the ERP:
 *
 *   POST /api/sms-line/voice        Telnyx TeXML application "Quasar SMS line" (voice_url), when a call comes in:
 *     finds the lead, texts an alert to Ben, stops the lead's sequence, logs the call in the SMS thread,
 *     then <Dial>s Ben's phone (settings sms_sequence_config.inboundCallForwardTo, else adminAlertPhone).
 *   POST /api/sms-line/dial-done    no answer / busy → voicemail (English, the numbers are American)
 *   POST /api/sms-line/recording    voicemail ready → copy in Storage, transcription (OpenAI), note in the thread + alert
 *
 * Telnyx posts straight to the function, with a key derived from TELNYX_API_KEY in the URL (?k=...).
 * Firestore: sms_line_calls/{CallSid} { from, to, leadId, company, forwardTo, status, dialStatus, voicemail{ url, text } }
 */
const crypto = require('crypto');
const express = require('express');
const axios = require('axios');
const OpenAI = require('openai');
const { admin, db } = require('./firebase-admin');

const BASE = process.env.SMS_LINE_WEBHOOK_BASE || process.env.COLDCALL_WEBHOOK_BASE || 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api';
const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
const VOICE = process.env.SMS_LINE_VOICE || 'Polly.Joanna';
const nowIso = () => new Date().toISOString();
const xml = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const calls = () => db.collection('sms_line_calls');
const TEXML = (body) => `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;

/** Key in the webhook URLs (Telnyx cannot sign TeXML requests the way we check SMS webhooks). */
const hookKey = () => crypto.createHmac('sha256', String(process.env.TELNYX_API_KEY || 'quasar')).update('sms-line-voice').digest('base64url').slice(0, 32);
const hookUrl = (path, params = {}) => `${BASE}/api/sms-line/${path}?${new URLSearchParams({ ...params, k: hookKey() })}`;

const twilio = () => require('./twilio-service');
const sequences = () => require('./sms-sequence-service');

async function settings() {
    const s = await db.collection('settings').doc('sms_sequence_config').get();
    return s.exists ? s.data() : {};
}

async function findLead(phone) {
    const variants = twilio().getPhoneVariations(phone).slice(0, 10);
    if (!variants.length) return null;
    const snap = await db.collection('leads').where('phone', 'in', variants).limit(5).get();
    if (snap.empty) return null;
    // The lead with a sequence first (the one we texted)
    const docs = snap.docs.sort((a, b) => Number(Boolean(b.data().activeSequenceId || b.data().sequenceStatus)) - Number(Boolean(a.data().activeSequenceId || a.data().sequenceStatus)));
    return { id: docs[0].id, ...docs[0].data() };
}

/** Adds a line to the prospect's SMS thread (the team sees the call in Messages). */
async function logInThread(phone, content, extra = {}) {
    const normalized = twilio().normalizePhone(phone);
    const ref = db.collection('conversations').doc(`sms_${normalized.replace('+', '')}`);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const history = snap.exists ? (snap.data().messages || []) : [];
        history.push({ role: 'user', author: 'call', content, timestamp: nowIso() });
        tx.set(ref, { sessionId: ref.id, channel: 'sms', phoneNumber: normalized, ...extra, updatedAt: nowIso(), messages: history.slice(-50) }, { merge: true });
    });
}

async function alertBen(text) {
    const s = await settings();
    if (s.adminAlertsEnabled === false || !s.adminAlertPhone) return;
    await twilio().sendSms({ to: s.adminAlertPhone, message: text, dncExempt: 'staff' }).catch(e => console.warn('[SMS line] Alert SMS failed:', e.message));
}

const leadLabel = (lead, phone) => lead
    ? `${lead.business_name || lead.name || 'Prospect'}${lead.city ? ` (${lead.city}${lead.state ? `, ${lead.state}` : ''})` : ''}`
    : `numero inconnu ${phone}`;

async function resolveAssignedSeller(lead) {
    if (!lead?.assignedSellerId) return null;
    try {
        const snap = await db.collection('team').doc(String(lead.assignedSellerId)).get();
        if (!snap.exists) return null;
        const m = snap.data();
        if (m.sellerActive === false) return null;
        const phone = twilio().normalizePhone(m.voicePhone || m.phone || '');
        if (!phone) return null;
        return { id: snap.id, name: m.name || m.email || 'Vendeur', phone };
    } catch (_) { return null; }
}

/** Incoming call: alert, stop the sequence, log, then forward to assigned seller GSM (or Ben). Returns TeXML. */
async function handleIncoming(body) {
    const from = twilio().normalizePhone(body.From || body.from || '');
    const to = twilio().normalizePhone(body.To || body.to || '');
    const sid = String(body.CallSid || body.call_sid || `call_${Date.now()}`);
    const s = await settings();
    const defaultForward = twilio().normalizePhone(s.inboundCallForwardTo || s.adminAlertPhone || '');
    const lead = from ? await findLead(from).catch(() => null) : null;
    const seller = await resolveAssignedSeller(lead);
    const forwardTo = seller ? seller.phone : defaultForward;

    await calls().doc(sid).set({
        from, to, leadId: lead?.id || null, company: lead?.business_name || lead?.name || null,
        assignedSellerId: seller?.id || null, assignedSellerPhone: seller?.phone || null,
        forwardTo, status: 'ringing', createdAt: nowIso()
    }, { merge: true });

    const thread = `https://solutionsquasar.ca/erp/#sms?phone=${from.replace(/\D/g, '')}`;
    const sellerCardUrl = lead?.id ? `https://solutionsquasar.ca/erp/#seller?lead=${encodeURIComponent(lead.id)}` : 'https://solutionsquasar.ca/erp/#seller';
    const alerts = [];
    if (seller) {
        alerts.push(
            twilio().sendSms({ to: seller.phone, dncExempt: 'staff', message: `📞 Appel entrant Quasar : ${leadLabel(lead, from)} (${from}). Ouvrir la fiche : ${sellerCardUrl}` })
                .catch(e => console.warn('[SMS line] Seller alert SMS failed:', e.message))
        );
    } else {
        alerts.push(alertBen(`📞 Appel entrant : ${leadLabel(lead, from)} au ${from}, sur la ligne SMS ${to}. Transfert vers vous. ${thread}`));
    }

    await Promise.all([
        ...alerts,
        from ? logInThread(from, `📞 Appel entrant sur ${to}${seller ? ` (transféré à ${seller.name})` : ''}`, lead ? { leadId: lead.id, companyName: lead.business_name || null, clientName: lead.name || lead.business_name || null } : {}).catch(e => console.warn('[SMS line] Thread log failed:', e.message)) : null,
        // A prospect who calls back: the sequence stops and the lead goes to "Répondu · à qualifier"
        from ? sequences().cancelSequenceOnReply({ leadId: lead?.id, phone: from, reason: 'STOPPED_REPLIED' }).catch(e => console.warn('[SMS line] Sequence stop failed:', e.message)) : null
    ]);

    if (!forwardTo) return voicemailTexml(sid);
    const whisperAttr = seller
        ? ` url="${xml(hookUrl('whisper', { company: String(lead?.business_name || lead?.name || 'Prospect').slice(0, 60) }))}"`
        : '';
    // Caller ID: the Quasar number they called (a number we own); the instant SMS banner gives the prospect's name & number
    return TEXML(`<Dial callerId="${xml(to || forwardTo)}" timeout="25" action="${xml(hookUrl('dial-done', { sid }))}"><Number${whisperAttr}>${xml(forwardTo)}</Number></Dial>`);
}

function voicemailTexml(sid) {
    const cb = xml(hookUrl('recording', { sid }));
    return TEXML(`<Say voice="${xml(VOICE)}" language="en-US">Hi, you've reached Ben from Solutions Quasar. I can't take your call right now. Please leave your name and a short message after the tone, and I'll call you back shortly.</Say>`
        + `<Record maxLength="120" timeout="5" playBeep="true" recordingStatusCallback="${cb}" recordingStatusCallbackMethod="POST"/>`
        + `<Say voice="${xml(VOICE)}" language="en-US">Thank you, goodbye.</Say><Hangup/>`);
}

/** End of the forward: answered → done; otherwise voicemail + missed-call SMS to assigned seller. */
async function handleDialDone(sid, body) {
    const dialStatus = String(body.DialCallStatus || body.dial_call_status || '').toLowerCase();
    const answered = dialStatus === 'completed' || dialStatus === 'answered';
    const ref = calls().doc(sid);
    await ref.set({ dialStatus, status: answered ? 'answered' : 'missed', endedAt: answered ? nowIso() : null }, { merge: true });
    if (!answered) {
        const call = (await ref.get()).data() || {};
        if (call.assignedSellerPhone) {
            const cardUrl = call.leadId ? `https://solutionsquasar.ca/erp/#seller?lead=${encodeURIComponent(call.leadId)}` : 'https://solutionsquasar.ca/erp/#seller';
            twilio().sendSms({
                to: call.assignedSellerPhone,
                dncExempt: 'staff',
                message: `📞 Appel manqué Quasar : ${call.company || call.from || 'Prospect'} (${call.from || ''}) vient de rappeler. Fiche : ${cardUrl}`
            }).catch(() => {});
        }
    }
    return answered ? TEXML('<Hangup/>') : voicemailTexml(sid);
}

/** Voicemail ready: Storage copy, transcription, note in the thread, alert. */
async function handleRecording(sid, body) {
    const url = String(body.RecordingUrl || body.recording_url || '');
    if (!url) return;
    const ref = calls().doc(sid);
    const call = (await ref.get()).data() || {};
    let storedUrl = null;
    let text = '';
    try {
        const r = await axios.get(url, { responseType: 'arraybuffer', timeout: 30000 });
        const buf = Buffer.from(r.data);
        const type = String(r.headers['content-type'] || 'audio/mpeg');
        const ext = type.includes('wav') ? 'wav' : 'mp3';
        const token = crypto.randomUUID();
        const dest = `sms-line-voicemails/${sid}.${ext}`;
        await admin.storage().bucket(BUCKET).file(dest).save(buf, { resumable: false, metadata: { contentType: type, metadata: { firebaseStorageDownloadTokens: token } } });
        storedUrl = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;
        if (process.env.OPENAI_API_KEY) {
            const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
            const file = await OpenAI.toFile(buf, `voicemail.${ext}`, { type });
            const tr = await openai.audio.transcriptions.create({ model: 'whisper-1', file });
            text = String(tr.text || '').trim();
        }
    } catch (e) {
        console.error('[SMS line] Voicemail processing failed:', e.message);
    }
    const seconds = Number(body.RecordingDuration || body.recording_duration) || 0;
    await ref.set({ status: 'voicemail', voicemail: { url: storedUrl || url, text, seconds, at: nowIso() } }, { merge: true });
    const label = call.company || call.from || 'Prospect';
    if (call.from) {
        await logInThread(call.from, `📞 Message vocal (${seconds} s)${text ? ` : « ${text} »` : ''}${storedUrl ? `\n🎧 ${storedUrl}` : ''}`).catch(() => {});
    }
    await alertBen(`📞 Message vocal de ${label} (${call.from || ''}) : ${text ? `« ${text.slice(0, 220)} »` : '(pas de transcription)'}${storedUrl ? ` 🎧 ${storedUrl}` : ''}`);
}

function mountSmsLineCalls(app) {
    const router = express.Router();
    const guard = (fn) => async (req, res) => {
        if (String(req.query.k || '') !== hookKey()) return res.status(403).send('Forbidden');
        try {
            const out = await fn(req);
            if (typeof out === 'string') return res.type('application/xml').send(out);
            res.json({ ok: true });
        } catch (e) {
            console.error('[SMS line]', e.message);
            // Never leave the caller in silence: on an error, straight to voicemail
            if (req.path.startsWith('/voice') || req.path.startsWith('/dial-done')) return res.type('application/xml').send(voicemailTexml(String(req.query.sid || req.body?.CallSid || 'unknown')));
            res.status(200).json({ ok: false });
        }
    };
    router.post('/voice', guard((req) => handleIncoming(req.body || {})));
    router.post('/whisper', guard((req) => TEXML(`<Say language="fr-CA">Appel prospect Quasar : ${xml(String(req.query.company || 'Prospect').slice(0, 60))}.</Say>`)));
    router.post('/dial-done', guard((req) => handleDialDone(String(req.query.sid || req.body?.CallSid || ''), req.body || {})));
    router.post('/recording', guard((req) => handleRecording(String(req.query.sid || req.body?.CallSid || ''), req.body || {})));
    app.use('/api/sms-line', router);
}

module.exports = { mountSmsLineCalls, hookUrl, _handleIncoming: handleIncoming, _handleDialDone: handleDialDone, _voicemailTexml: voicemailTexml };
