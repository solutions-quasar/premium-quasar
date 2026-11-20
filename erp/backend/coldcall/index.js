/**
 * Cold calling with the ERP: the call goes through Twilio so it can be transcribed live, recorded and analyzed.
 *
 *   POST /api/coldcall/calls (staff) { leadId, myPhone, lang }
 *     Twilio rings the caller's own phone (myPhone); when they answer, it dials the prospect from the Quasar
 *     number. Live transcription (Twilio Real-Time Transcription, both sides) + dual-channel recording.
 *   Twilio webhooks (no login, a per-call key in the URL): /twiml, /status, /prospect, /dial-done, /transcript, /recording
 *   POST /api/coldcall/calls/:id/hangup (staff)
 *   GET / PUT /api/coldcall/qualification (staff): the qualification questions (general + per lead category)
 *
 * Firestore: cc_calls/{id} { leadId, business, to, myPhone, lang, status, startedAt, connectedAt, endedAt, duration,
 *   live { me, prospect }, qa { <questionId>: { answer, done } }, coach { objection, reply, next, tip },
 *   recordingUrl, summary, outcome, nextAction, followup { subject, email, sms }, fit }
 *   cc_calls/{id}/segments/{seq} { who: 'me' | 'prospect', text, at }
 * The ERP listens to these documents (live display) — see erp/js/modules/coldcall_live.js.
 */
const crypto = require('crypto');
const express = require('express');
const axios = require('axios');
const OpenAI = require('openai');
const { admin, db } = require('../firebase-admin');

// Twilio posts straight to the function (not through the site's proxy)
const BASE = process.env.COLDCALL_WEBHOOK_BASE || 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api';
const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
const LIVE_MODEL = process.env.COLDCALL_LIVE_MODEL || 'gpt-4.1-mini';
const FINAL_MODEL = process.env.COLDCALL_FINAL_MODEL || 'gpt-5.5';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const nowIso = () => new Date().toISOString();
const xml = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const calls = () => db.collection('cc_calls');

// ---------- qualification questions ----------
const q = (id, fr, en) => ({ id, fr, en });
const DEFAULT_QUESTIONS = {
    general: [
        q('decision', 'Parle-t-on au décideur ? (sinon : qui et quand le joindre)', 'Are we talking to the decision maker? (if not: who, and when to reach them)'),
        q('clients', 'D’où viennent leurs clients aujourd’hui ?', 'Where do their customers come from today?'),
        q('pain', 'Leur plus grande difficulté pour attirer ou servir des clients', 'Their biggest difficulty to attract or serve customers'),
        q('missed', 'Appels ou demandes manqués (soirs, fins de semaine, pendant le travail)', 'Missed calls or requests (evenings, weekends, while working)'),
        q('tools', 'Outils actuels : site, réservation, logiciel de gestion', 'Current tools: website, booking, management software'),
        q('ai', 'Intérêt pour un assistant IA qui répond 24/7', 'Interest in an AI assistant answering 24/7'),
        q('budget', 'Budget ou investissement envisagé', 'Budget or investment considered'),
        q('timing', 'Délai, urgence', 'Timing, urgency'),
        q('next', 'Prochaine étape acceptée (démo, appel, envoi d’infos)', 'Next step agreed (demo, call, info sent)')
    ],
    byCategory: {
        NO_WEBSITE: [q('why_no_site', 'Pourquoi pas de site jusqu’ici ?', 'Why no website so far?')],
        DATED_DESIGN: [q('site_view', 'Ce qu’il pense de son site actuel, qui l’a fait', 'What they think of their current site, who built it')],
        BAD_RANKING: [q('google', 'Le trouve-t-on sur Google pour son service et sa ville ?', 'Do people find them on Google for their service and city?')]
    }
};
async function questionsConfig() {
    const s = await db.collection('settings').doc('coldcall_qualification').get();
    const v = s.exists ? s.data() : {};
    return { general: Array.isArray(v.general) && v.general.length ? v.general : DEFAULT_QUESTIONS.general, byCategory: v.byCategory && typeof v.byCategory === 'object' ? v.byCategory : DEFAULT_QUESTIONS.byCategory };
}
async function questionsFor(lead) {
    const c = await questionsConfig();
    return [...c.general, ...((c.byCategory || {})[lead?.lead_quality_category] || [])].filter(x => x && x.id).slice(0, 20);
}
const cleanQuestions = (list) => (Array.isArray(list) ? list : []).slice(0, 20).map((x, i) => ({
    id: String(x?.id || `q${i + 1}`).replace(/[^\w-]/g, '').slice(0, 40) || `q${i + 1}`,
    fr: String(x?.fr || '').trim().slice(0, 200), en: String(x?.en || x?.fr || '').trim().slice(0, 200)
})).filter(x => x.fr);

// ---------- starting and ending a call ----------
async function startCall(user, { leadId, myPhone, lang } = {}) {
    const { twilioClient, fromPhoneNumber, normalizePhone } = require('../twilio-service');
    if (!twilioClient) throw err('Twilio n’est pas configuré sur le serveur.', 500);
    const lead = (await db.collection('leads').doc(String(leadId || '')).get()).data();
    if (!lead) throw err('Lead introuvable.', 404);
    const to = normalizePhone(lead.dm_phone || lead.phone);
    const me = normalizePhone(myPhone);
    if (!to || to.length < 11) throw err('Ce lead n’a pas de numéro valide.');
    if (!me || me.length < 11) throw err('Indiquez votre numéro de cellulaire.');
    lang = lang === 'fr' ? 'fr' : 'en';
    const key = crypto.randomBytes(18).toString('hex');
    const ref = calls().doc();
    const qs = await questionsFor(lead);
    await ref.set({
        leadId: String(leadId), business: lead.business_name || '', to, myPhone: me, lang, key, by: user?.email || null,
        status: 'ringing-me', createdAt: nowIso(), questions: qs, live: { me: '', prospect: '' }, qa: {}, coach: {}, seq: 0
    });
    const hook = (p) => `${BASE}/api/coldcall/${p}/${ref.id}?k=${key}`;
    try {
        const c = await twilioClient.calls.create({
            to: me, from: fromPhoneNumber, url: hook('twiml'), method: 'POST', timeout: 25,
            statusCallback: hook('status'), statusCallbackMethod: 'POST', statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed']
        });
        await ref.set({ agentCallSid: c.sid }, { merge: true });
    } catch (e) {
        await ref.set({ status: 'failed', error: String(e.message).slice(0, 300), endedAt: nowIso() }, { merge: true });
        throw err(`Appel impossible : ${e.message}`);
    }
    return { callId: ref.id };
}

async function hangup(id) {
    const { twilioClient } = require('../twilio-service');
    const c = (await calls().doc(String(id)).get()).data();
    if (!c) throw err('Appel introuvable.', 404);
    if (c.agentCallSid && twilioClient) await twilioClient.calls(c.agentCallSid).update({ status: 'completed' }).catch(() => { });
    return { ok: true };
}

// ---------- AI: live coaching and the summary after the call ----------
function transcriptText(segs, max = 14000) {
    const t = segs.map(s => `${s.who === 'me' ? 'CALLER (Quasar)' : 'PROSPECT'}: ${s.text}`).join('\n');
    return t.length > max ? t.slice(-max) : t;
}
async function segmentsOf(ref) {
    const s = await ref.collection('segments').orderBy('seq').get();
    return s.docs.map(d => d.data());
}
const QA_SCHEMA = { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'answer', 'done'], properties: { id: { type: 'string' }, answer: { type: 'string' }, done: { type: 'boolean' } } } };

async function liveCoach(ref, call) {
    if (!process.env.OPENAI_API_KEY) return;
    const segs = await segmentsOf(ref);
    if (!segs.length) return;
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 9000, maxRetries: 0 });
    const r = await openai.responses.create({
        model: LIVE_MODEL,
        instructions: `You assist a Solutions Quasar salesperson (web agency: modern websites, 24/7 AI assistant that answers chats and calls, simple business software for small businesses) DURING a cold call. From the live transcript:
- answers: for each qualification question (by id) what the prospect said so far, in French, short (≤ 15 words); done = true when clearly answered. Only questions with something said.
- objection: the latest objection or hesitation of the prospect not yet handled ("" if none), in French, ≤ 10 words.
- reply: a natural answer the caller can say to it, in the CALL language (${call.lang === 'fr' ? 'French' : 'English'}), ≤ 30 words, honest, no invented facts or prices.
- next: the id of the best question to ask next ("" if the call should move to booking a demo).
- tip: one short coaching tip in French (≤ 14 words), or "".`,
        input: `QUALIFICATION QUESTIONS:\n${(call.questions || []).map(x => `${x.id}: ${x.en}`).join('\n')}\n\nBUSINESS: ${call.business}\n\nTRANSCRIPT SO FAR:\n${transcriptText(segs, 8000)}`,
        text: { format: { type: 'json_schema', name: 'coach', strict: true, schema: { type: 'object', additionalProperties: false, required: ['answers', 'objection', 'reply', 'next', 'tip'], properties: { answers: QA_SCHEMA, objection: { type: 'string' }, reply: { type: 'string' }, next: { type: 'string' }, tip: { type: 'string' } } } } }
    });
    const o = JSON.parse(r.output_text || '{}');
    const ids = new Set((call.qa && Object.keys(call.qa)) || []);
    const qa = { ...(call.qa || {}) };
    for (const a of o.answers || []) if ((call.questions || []).some(x => x.id === a.id) && a.answer) { qa[a.id] = { answer: String(a.answer).slice(0, 200), done: !!a.done }; ids.add(a.id); }
    await ref.set({ qa, coach: { objection: String(o.objection || '').slice(0, 120), reply: String(o.reply || '').slice(0, 300), next: String(o.next || ''), tip: String(o.tip || '').slice(0, 140), at: nowIso() }, coachAt: nowIso() }, { merge: true });
}

async function finalAnalysis(ref) {
    const call = (await ref.get()).data();
    if (!call || call.summaryAt || !process.env.OPENAI_API_KEY) return;
    await ref.set({ summaryAt: nowIso(), summaryStatus: 'running' }, { merge: true });
    const segs = await segmentsOf(ref);
    if (!segs.length) { await ref.set({ summaryStatus: 'empty', outcome: call.prospectAnswered ? 'CALLBACK' : 'NO_ANSWER' }, { merge: true }); return; }
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45000, maxRetries: 0 });
    const r = await openai.responses.create({
        model: FINAL_MODEL, reasoning: { effort: 'low' },
        instructions: `You review a finished cold call of a Solutions Quasar salesperson (web agency: modern websites, 24/7 AI assistant for chats and calls, simple business software). Write in French for the team, except the follow-up messages which are in the CALL language (${call.lang === 'fr' ? 'French' : 'English'}).
- summary: 3–6 short bullet lines (start each with "• "): who they talked to, situation, needs, objections, what was agreed.
- outcome: INTERESTED (wants a demo / next step), CALLBACK (asked to call back or decision maker absent), NOT_INTERESTED, VOICEMAIL, WRONG_NUMBER, NO_ANSWER.
- answers: each qualification question (by id) answered in the call, in French, short; done = clearly answered.
- nextAction: type "demo" | "callback" | "send_info" | "none"; when = date/time asked by the prospect as ISO 8601 with offset (Eastern time, resolve relative days like "next Thursday" from the CALL DATE) if a day was said, else ""; note = what to do, in French.
- followupSubject / followupEmail / followupSms: a short personal follow-up the salesperson can send now (email ≤ 110 words, SMS ≤ 300 characters), referring to what was said; no invented facts or prices; sign "The Solutions Quasar team" or "L’équipe Solutions Quasar". Empty strings when not appropriate (wrong number, refusal).
- fit: 0–100, how well this prospect fits Quasar's ideal client given what was said.`,
        input: `QUALIFICATION QUESTIONS:\n${(call.questions || []).map(x => `${x.id}: ${x.en}`).join('\n')}\n\nBUSINESS: ${call.business}\nCALL DATE (Eastern time): ${new Date(call.connectedAt || call.createdAt || Date.now()).toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}\n\nTRANSCRIPT:\n${transcriptText(segs)}`,
        text: { format: { type: 'json_schema', name: 'review', strict: true, schema: { type: 'object', additionalProperties: false, required: ['summary', 'outcome', 'answers', 'nextAction', 'followupSubject', 'followupEmail', 'followupSms', 'fit'], properties: { summary: { type: 'string' }, outcome: { type: 'string', enum: ['INTERESTED', 'CALLBACK', 'NOT_INTERESTED', 'VOICEMAIL', 'WRONG_NUMBER', 'NO_ANSWER'] }, answers: QA_SCHEMA, nextAction: { type: 'object', additionalProperties: false, required: ['type', 'when', 'note'], properties: { type: { type: 'string', enum: ['demo', 'callback', 'send_info', 'none'] }, when: { type: 'string' }, note: { type: 'string' } } }, followupSubject: { type: 'string' }, followupEmail: { type: 'string' }, followupSms: { type: 'string' }, fit: { type: 'integer' } } } } }
    });
    const o = JSON.parse(r.output_text || '{}');
    const qa = { ...(call.qa || {}) };
    for (const a of o.answers || []) if ((call.questions || []).some(x => x.id === a.id) && a.answer) qa[a.id] = { answer: String(a.answer).slice(0, 240), done: !!a.done };
    const out = {
        summary: String(o.summary || '').slice(0, 2000), outcome: o.outcome || 'CALLBACK', qa,
        nextAction: { type: o.nextAction?.type || 'none', when: /^\d{4}-\d{2}-\d{2}/.test(o.nextAction?.when || '') ? o.nextAction.when : '', note: String(o.nextAction?.note || '').slice(0, 300) },
        followup: { subject: String(o.followupSubject || '').slice(0, 160), email: String(o.followupEmail || '').slice(0, 2000), sms: String(o.followupSms || '').slice(0, 320) },
        fit: Math.max(0, Math.min(100, Math.round(Number(o.fit) || 0))), summaryStatus: 'done'
    };
    await ref.set(out, { merge: true });
    // On the lead: the latest call, its summary and the qualification answers (kept across calls)
    const lead = db.collection('leads').doc(call.leadId);
    const cur = (await lead.get()).data() || {};
    await lead.set({
        last_call_at: call.endedAt || nowIso(), last_call_id: ref.id, last_call_summary: out.summary, last_call_outcome: out.outcome, call_count: admin.firestore.FieldValue.increment(1),
        qualification: { ...(cur.qualification || {}), ...Object.fromEntries(Object.entries(qa).map(([k, v]) => [k, { ...v, at: nowIso() }])) }, icp_fit: out.fit
    }, { merge: true });
}

// ---------- Twilio webhooks ----------
async function hookCall(req) {
    const ref = calls().doc(String(req.params.id));
    const call = (await ref.get()).data();
    if (!call || !req.query.k || req.query.k !== call.key) throw err('forbidden', 403);
    return { ref, call };
}
function twiml(call, id) {
    const hook = (p) => xml(`${BASE}/api/coldcall/${p}/${id}?k=${call.key}`);
    const { fromPhoneNumber } = require('../twilio-service');
    const lang = call.lang === 'fr' ? 'fr-CA' : 'en-US';
    return `<?xml version="1.0" encoding="UTF-8"?><Response>
<Say language="fr-CA">Appel de ${xml(call.business || 'votre prospect')}.</Say>
<Start><Transcription statusCallbackUrl="${hook('transcript')}" track="both_tracks" languageCode="${lang}" partialResults="true" inboundTrackLabel="me" outboundTrackLabel="prospect"/></Start>
<Dial callerId="${xml(fromPhoneNumber)}" timeout="30" answerOnBridge="true" record="record-from-answer-dual" recordingStatusCallback="${hook('recording')}" recordingStatusCallbackEvent="completed" action="${hook('dial-done')}"><Number statusCallback="${hook('prospect')}" statusCallbackEvent="answered completed">${xml(call.to)}</Number></Dial>
</Response>`;
}

function mountColdCall(app, { verifyToken }) {
    const router = express.Router();
    router.use(express.json({ limit: '200kb' }));
    router.use(express.urlencoded({ extended: false }));
    const staff = (req, res, next) => (req.user && req.user.role !== 'client') ? next() : res.status(403).json({ success: false, error: 'Réservé à l\'équipe.' });
    const handle = (fn) => async (req, res) => {
        try { res.json({ success: true, ...(await fn(req)) }); }
        catch (e) { if (e.status !== 403) console.error('[Cold call]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    };
    // Twilio webhooks answer fast; failures are logged, never shown to Twilio as errors (no retries storm)
    const hook = (fn) => async (req, res) => {
        try { const out = await fn(req); if (typeof out === 'string') res.type('text/xml').send(out); else res.sendStatus(204); }
        catch (e) { if (e.status === 403) return res.sendStatus(403); console.error('[Cold call hook]', e.message); res.sendStatus(204); }
    };

    router.post('/calls', verifyToken, staff, handle(async (req) => startCall(req.user, req.body || {})));
    router.post('/calls/:id/hangup', verifyToken, staff, handle(async (req) => hangup(req.params.id)));
    router.get('/qualification', verifyToken, staff, handle(async () => ({ config: await questionsConfig(), defaults: DEFAULT_QUESTIONS })));
    router.put('/qualification', verifyToken, staff, handle(async (req) => {
        const b = req.body || {};
        const byCategory = Object.fromEntries(Object.entries(b.byCategory || {}).slice(0, 20).map(([k, v]) => [String(k).replace(/[^\w-]/g, '').slice(0, 40), cleanQuestions(v)]));
        const config = { general: cleanQuestions(b.general), byCategory, updatedAt: nowIso() };
        await db.collection('settings').doc('coldcall_qualification').set(config);
        return { config };
    }));

    // The caller answered their phone: transcription starts, then the prospect is dialled
    router.post('/twiml/:id', hook(async (req) => {
        const { ref, call } = await hookCall(req);
        await ref.set({ status: 'dialing', startedAt: nowIso() }, { merge: true });
        return twiml(call, ref.id);
    }));
    // The caller's own leg
    router.post('/status/:id', hook(async (req) => {
        const { ref, call } = await hookCall(req);
        const st = String(req.body.CallStatus || '');
        if (st === 'completed' || ['busy', 'no-answer', 'failed', 'canceled'].includes(st)) {
            await ref.set({ status: call.prospectAnswered ? 'ended' : (st === 'completed' ? 'ended' : `me-${st}`), endedAt: nowIso(), duration: Number(req.body.CallDuration) || 0 }, { merge: true });
            // No recording when the prospect did not answer: review now
            if (!call.prospectAnswered) await finalAnalysis(ref).catch(e => console.error('[Cold call review]', e.message));
        } else if (st) await ref.set({ status: st === 'in-progress' ? 'dialing' : `me-${st}` }, { merge: true });
    }));
    // The prospect's leg
    router.post('/prospect/:id', hook(async (req) => {
        const { ref } = await hookCall(req);
        const st = String(req.body.CallStatus || '');
        if (st === 'in-progress' || req.body.CallbackSource === 'call-progress-events' && req.body.CallStatus === 'answered') await ref.set({ status: 'connected', prospectAnswered: true, connectedAt: nowIso() }, { merge: true });
        if (st === 'completed') await ref.set({ prospectDuration: Number(req.body.CallDuration) || 0 }, { merge: true });
    }));
    router.post('/dial-done/:id', hook(async (req) => {
        const { ref } = await hookCall(req);
        await ref.set({ dialStatus: String(req.body.DialCallStatus || ''), status: 'ended', endedAt: nowIso() }, { merge: true });
        return '<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>';
    }));
    // Live transcription: partial lines replace "live", final lines become segments; the AI coach runs every ~12 s
    router.post('/transcript/:id', hook(async (req) => {
        const { ref, call } = await hookCall(req);
        const ev = String(req.body.TranscriptionEvent || '');
        if (ev !== 'transcription-content') return;
        let data = {}; try { data = JSON.parse(req.body.TranscriptionData || '{}'); } catch (_) { }
        const text = String(data.transcript || '').trim();
        if (!text) return;
        const track = String(req.body.Track || '');
        const who = /inbound|^me$/.test(track) ? 'me' : 'prospect';
        if (String(req.body.Final) !== 'true') { await ref.update({ [`live.${who}`]: text.slice(-400) }); return; }
        const seq = Number(req.body.SequenceId) || Date.now();
        await ref.collection('segments').doc(String(seq).padStart(10, '0')).set({ seq, who, text: text.slice(0, 2000), at: nowIso() });
        await ref.update({ [`live.${who}`]: '', lastSegmentAt: nowIso() });
        const last = Date.parse(call.coachAt || 0) || 0;
        if (Date.now() - last > 12000) await liveCoach(ref, call).catch(e => console.warn('[Cold call coach]', e.message));
    }));
    // Recording ready: a copy in Storage (the team plays it from the ERP), then the summary
    router.post('/recording/:id', hook(async (req) => {
        const { ref } = await hookCall(req);
        const url = String(req.body.RecordingUrl || '');
        if (url) {
            try {
                const auth = { username: process.env.TWILIO_API_KEY_SID, password: process.env.TWILIO_API_KEY_SECRET };
                const r = await axios.get(`${url}.mp3`, { responseType: 'arraybuffer', auth, timeout: 30000 });
                const token = crypto.randomUUID();
                const dest = `coldcalls/${ref.id}.mp3`;
                await admin.storage().bucket(BUCKET).file(dest).save(Buffer.from(r.data), { resumable: false, metadata: { contentType: 'audio/mpeg', metadata: { firebaseStorageDownloadTokens: token } } });
                await ref.set({ recordingUrl: `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`, recordingSeconds: Number(req.body.RecordingDuration) || 0, recordingSid: String(req.body.RecordingSid || '') }, { merge: true });
            } catch (e) { console.error('[Cold call recording]', e.message); await ref.set({ recordingError: e.message.slice(0, 200) }, { merge: true }); }
        }
        await finalAnalysis(ref).catch(e => { console.error('[Cold call review]', e.message); return ref.set({ summaryStatus: 'error', summaryError: e.message.slice(0, 200) }, { merge: true }); });
    }));

    app.use('/api/coldcall', router);
}

module.exports = { mountColdCall, DEFAULT_QUESTIONS, _twiml: twiml };
