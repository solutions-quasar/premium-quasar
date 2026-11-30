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
const sessions = () => db.collection('cc_sessions');

// ---------- qualification questions ----------
const q = (id, fr, en) => ({ id, fr, en });
const DEFAULT_QUESTIONS = {
    general: [
        q('decision', 'Bonjour, est-ce que c\'est bien vous qui gérez la direction ou le développement de l\'entreprise ?', 'Hi, are you the owner or the person in charge of business decisions here?'),
        q('clients', 'Vos nouveaux clients aujourd\'hui, ils arrivent surtout par le bouche-à-oreille ou directement sur Google ?', 'How do most of your new customers find you today—mostly word of mouth or through Google search?'),
        q('pain', 'Qu\'est-ce qui vous freine le plus en ce moment pour grossir : le manque de demandes entrantes, ou le manque de temps pour répondre à tout le monde ?', 'What costs you the most jobs or time right now: not getting enough requests, or not having time to answer them fast enough?'),
        q('missed', 'Quand vous êtes sur un chantier, en déplacement ou après vos heures d\'ouverture, qu\'est-ce qui arrive avec les clients qui essaient de vous joindre en urgence ?', 'When you\'re out in the field, busy with a client, or closed for the day, what happens when an urgent customer calls or leaves a message?'),
        q('tools', 'Votre site web actuel, est-ce qu\'il vous génère des soumissions régulières, ou vous trouvez qu\'il ne reflète pas vraiment la qualité de votre travail ?', 'Your current website—is it consistently bringing in qualified leads, or do you feel it doesn\'t represent the quality of your work?'),
        q('ai', 'Si un assistant intelligent répondait à vos appels 24/7, qualifiait l\'urgence et prenait le rendez-vous direct dans votre agenda, est-ce que ça vous ferait gagner du temps ?', 'If an AI assistant answered your phone 24/7, filtered emergencies, and booked appointments directly into your calendar, would that help take work off your plate?'),
        q('budget', 'Si un système comme ça vous permet de signer 2 à 3 contrats payants de plus chaque mois, est-ce que vous avez un budget mensuel pour automatiser ça ?', 'If a system like this lands you 2 to 3 extra jobs a month, do you have a modest monthly budget to put toward that?'),
        q('timing', 'Si ce qu\'on vous montre vous plaît, vous aimeriez avoir ça en place pour le mois prochain, ou vous regardez plutôt pour plus tard ?', 'Is this something you\'d want up and running within the next few weeks, or are you looking further down the road?'),
        q('next', 'On a préparé une courte démo visuelle personnalisée pour votre entreprise : est-ce que 10 minutes demain matin conviendraient pour qu\'on regarde ça ensemble sur écran ?', 'We put together a quick visual demo tailored to your company: would 10 minutes tomorrow morning work for a quick screen share so I can show it to you?')
    ],
    byCategory: {
        NO_WEBSITE: [q('why_no_site', 'Qu\'est-ce qui a fait que vous n\'avez pas encore mis de site web en ligne jusqu\'à maintenant ?', 'What\'s the main reason you haven\'t put a website online up until now?')],
        DATED_DESIGN: [q('site_view', 'Votre site date un peu : c\'est vous qui l\'aviez fait à l\'époque, ou une agence qui ne s\'en occupe plus ?', 'Your site looks a bit dated: did you build it yourself back then, or did an agency make it that you no longer work with?')],
        BAD_RANKING: [q('google', 'Avez-vous remarqué que vos concurrents locaux sortent avant vous sur Google Maps quand on cherche dans votre ville ?', 'Have you noticed that your local competitors rank above you on Google Maps when people search in your area?')]
    }
};

const isOldIndicationFormat = (list) => {
    if (!Array.isArray(list) || !list.length) return true;
    const txt = JSON.stringify(list).toLowerCase();
    const markers = [
        'leur plus grande',
        'sinon : qui et quand',
        'appels ou demandes manqu',
        'parle-t-on au d',
        'd\'où viennent leurs',
        'outils actuels',
        'intérêt pour un assistant',
        'budget ou investissement',
        'délai, urgence',
        'prochaine étape acceptée',
        'are we talking to the decision maker',
        'where do their customers come from',
        'their biggest difficulty',
        'missed calls or requests',
        'current tools:',
        'interest in an ai',
        'budget or investment'
    ];
    return markers.some(m => txt.includes(m));
};

async function questionsConfig() {
    const s = await db.collection('settings').doc('coldcall_qualification').get();
    const v = s.exists ? s.data() : {};
    if (!v.general || isOldIndicationFormat(v.general)) {
        db.collection('settings').doc('coldcall_qualification').set(DEFAULT_QUESTIONS).catch(e => console.warn('[Migration save error]', e.message));
        return DEFAULT_QUESTIONS;
    }
    return { general: Array.isArray(v.general) && v.general.length ? v.general : DEFAULT_QUESTIONS.general, byCategory: v.byCategory && typeof v.byCategory === 'object' ? v.byCategory : DEFAULT_QUESTIONS.byCategory };
}
async function questionsFor(lead) {
    const c = await questionsConfig();
    // The questions of the lead's audit come right after the first one (decision maker)
    const own = Array.isArray(lead?.audit_questions) ? lead.audit_questions.map(({ id, fr, en }) => ({ id, fr, en })) : [];
    // Category questions say something about the prospect ("your site is dated"): only the sure one is asked, and never over an audit
    const extra = !lead?.full_audit?.doneId && !lead?.website ? (c.byCategory || {}).NO_WEBSITE || [] : [];
    return [...c.general.slice(0, 1), ...own, ...c.general.slice(1), ...extra].filter(x => x && x.id).slice(0, 25);
}
const cleanQuestions = (list) => (Array.isArray(list) ? list : []).slice(0, 20).map((x, i) => ({
    id: String(x?.id || `q${i + 1}`).replace(/[^\w-]/g, '').slice(0, 40) || `q${i + 1}`,
    fr: String(x?.fr || '').trim().slice(0, 200), en: String(x?.en || x?.fr || '').trim().slice(0, 200)
})).filter(x => x.fr);

// ---------- starting and ending a call ----------
async function startCall(user, { leadId, myPhone, lang, mode = 'webrtc' } = {}) {
    const { twilioClient, fromPhoneNumber, normalizePhone } = require('../twilio-service');
    if (!twilioClient) throw err('Twilio n’est pas configuré sur le serveur.', 500);
    const lead = (await db.collection('leads').doc(String(leadId || '')).get()).data();
    if (!lead) throw err('Lead introuvable.', 404);
    const to = normalizePhone(lead.dm_phone || lead.phone);
    if (!to || to.length < 11) throw err('Ce lead n’a pas de numéro valide.');

    const isWebRTC = mode === 'webrtc';
    const agentIdentity = user?.uid ? `agent_${user.uid}` : (user?.email ? `agent_${user.email.replace(/[^a-zA-Z0-9_]/g, '_')}` : 'quasar_agent');
    const me = isWebRTC ? `client:${agentIdentity}` : normalizePhone(myPhone);
    if (!isWebRTC && (!me || me.length < 11)) throw err('Indiquez votre numéro de cellulaire ou utilisez le mode casque WebRTC.');

    lang = lang === 'fr' ? 'fr' : 'en';
    const key = crypto.randomBytes(18).toString('hex');
    const ref = calls().doc();
    const qs = await questionsFor(lead);
    await ref.set({
        leadId: String(leadId), business: lead.business_name || '', to, myPhone: me, lang, key, by: user?.email || null,
        mode: isWebRTC ? 'webrtc' : 'phone',
        status: isWebRTC ? 'dialing-webrtc' : 'ringing-me', createdAt: nowIso(), questions: qs, auditFacts: lead.full_audit?.brief || [], live: { me: '', prospect: '' }, qa: {}, coach: {}, seq: 0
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

// ---------- Power Dialer (Parallel calling 1 to 10 lines) ----------
async function startSession(user, { leadIds = [], parallelLines = 3, lang = 'fr', mode = 'webrtc', myPhone } = {}) {
    const { twilioClient, fromPhoneNumber, normalizePhone } = require('../twilio-service');
    if (!twilioClient) throw err('Twilio n’est pas configuré sur le serveur.', 500);

    const cleanLeadIds = Array.isArray(leadIds) ? leadIds.filter(Boolean) : [];
    if (!cleanLeadIds.length) throw err('Aucun lead sélectionné pour la session.');

    const lines = Math.max(1, Math.min(10, parseInt(parallelLines, 10) || 3));
    const isWebRTC = mode === 'webrtc';
    const agentIdentity = user?.uid ? `agent_${user.uid}` : (user?.email ? `agent_${user.email.replace(/[^a-zA-Z0-9_]/g, '_')}` : 'quasar_agent');
    const me = isWebRTC ? `client:${agentIdentity}` : normalizePhone(myPhone);
    if (!isWebRTC && (!me || me.length < 11)) throw err('Indiquez votre numéro de cellulaire ou utilisez le mode casque WebRTC.');

    const sessionRef = sessions().doc();
    const sessionKey = crypto.randomBytes(18).toString('hex');
    const confName = `cc_conf_${sessionRef.id}`;

    await sessionRef.set({
        id: sessionRef.id,
        key: sessionKey,
        confName,
        agentEmail: user?.email || null,
        agentIdentity,
        mode: isWebRTC ? 'webrtc' : 'phone',
        me,
        lang: lang === 'fr' ? 'fr' : 'en',
        parallelLines: lines,
        queueLeadIds: cleanLeadIds,
        currentBatch: [],
        completedLeadIds: [],
        activeLeadId: null,
        activeCallId: null,
        status: 'dialing-agent',
        createdAt: nowIso(),
        updatedAt: nowIso()
    });

    const agentHook = (p) => `${BASE}/api/coldcall/sessions/${sessionRef.id}/${p}?k=${sessionKey}`;
    try {
        const agentCall = await twilioClient.calls.create({
            to: me,
            from: fromPhoneNumber,
            url: agentHook('agent-twiml'),
            method: 'POST',
            timeout: 25,
            statusCallback: agentHook('agent-status'),
            statusCallbackMethod: 'POST',
            statusCallbackEvent: ['answered', 'completed']
        });
        await sessionRef.set({ agentCallSid: agentCall.sid }, { merge: true });
    } catch (e) {
        await sessionRef.set({ status: 'failed', error: e.message, endedAt: nowIso() }, { merge: true });
        throw err(`Impossible de connecter l'agent : ${e.message}`);
    }

    return { sessionId: sessionRef.id, confName };
}

async function dialNextBatch(sessionId, sessionKey) {
    const { twilioClient, fromPhoneNumber, normalizePhone } = require('../twilio-service');
    const ref = sessions().doc(String(sessionId));
    const session = (await ref.get()).data();
    if (!session) throw err('Session introuvable.', 404);
    if (sessionKey && session.key !== sessionKey) throw err('forbidden', 403);

    const remaining = [...(session.queueLeadIds || [])];
    if (!remaining.length) {
        await ref.update({ status: 'completed', endedAt: nowIso() });
        return { ok: true, completed: true };
    }

    const batchLeadIds = remaining.splice(0, session.parallelLines || 3);
    const leadsSnap = await db.collection('leads').where(admin.firestore.FieldPath.documentId(), 'in', batchLeadIds).get();
    const leadsMap = {};
    leadsSnap.forEach(d => { leadsMap[d.id] = { id: d.id, ...d.data() }; });

    const currentBatch = [];
    for (const lid of batchLeadIds) {
        const lead = leadsMap[lid];
        if (!lead) continue;
        const phone = normalizePhone(lead.dm_phone || lead.phone);
        if (!phone || phone.length < 11) {
            await ref.update({ completedLeadIds: admin.firestore.FieldValue.arrayUnion(lid) });
            continue;
        }

        const leadHook = (p) => `${BASE}/api/coldcall/sessions/${sessionId}/${p}?k=${session.key}&leadId=${lid}`;
        try {
            const call = await twilioClient.calls.create({
                to: phone,
                from: fromPhoneNumber,
                url: leadHook('lead-twiml'),
                method: 'POST',
                timeout: 25,
                statusCallback: leadHook('lead-status'),
                statusCallbackMethod: 'POST',
                statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed']
            });
            currentBatch.push({
                leadId: lid,
                business: lead.business_name || '',
                phone,
                sid: call.sid,
                status: 'dialing'
            });
        } catch (e) {
            console.warn(`[Parallel dialer] Lead ${lid} call failed:`, e.message);
        }
    }

    await ref.update({
        queueLeadIds: remaining,
        currentBatch,
        activeLeadId: null,
        activeCallId: null,
        status: currentBatch.length ? 'dialing-batch' : 'batch-empty',
        updatedAt: nowIso()
    });

    return { ok: true, batchCount: currentBatch.length };
}

async function stopSession(sessionId) {
    const { twilioClient } = require('../twilio-service');
    const ref = sessions().doc(String(sessionId));
    const session = (await ref.get()).data();
    if (!session) throw err('Session introuvable.', 404);

    for (const b of (session.currentBatch || [])) {
        if (b.sid && twilioClient) {
            twilioClient.calls(b.sid).update({ status: 'canceled' }).catch(() => { });
        }
    }
    if (session.agentCallSid && twilioClient) {
        twilioClient.calls(session.agentCallSid).update({ status: 'completed' }).catch(() => { });
    }

    await ref.update({ status: 'ended', endedAt: nowIso() });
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

// What was really measured on this prospect (audit): the only facts about their website the AI may use
const auditLines = (call) => (call.auditFacts?.length ? `\n\nVERIFIED AUDIT FACTS (the only claims allowed about their online presence):\n${call.auditFacts.map(x => `- ${x}`).join('\n')}` : '');

async function liveCoach(ref, call) {
    if (!process.env.OPENAI_API_KEY) return;
    const segs = await segmentsOf(ref);
    if (!segs.length) return;
    const isEn = call.lang === 'en';
    const langName = isEn ? 'English' : 'French';
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 9000, maxRetries: 0 });
    const r = await openai.responses.create({
        model: LIVE_MODEL,
        instructions: `You assist a Solutions Quasar salesperson (web agency: modern websites, 24/7 AI assistant that answers chats and calls, simple business software for small businesses) DURING a cold call. Write answers, objections and tips in ${langName}. From the live transcript:
- answers: for each qualification question (by id) what the prospect said so far, in ${langName}, short (≤ 15 words); done = true when clearly answered. Only questions with something said.
- objection: the latest objection or hesitation of the prospect not yet handled ("" if none), in ${langName}, ≤ 10 words.
- reply: a natural answer the caller can say to it, in ${langName}, ≤ 30 words, honest, no invented facts or prices.
- next: the id of the best question to ask next ("" if the call should move to booking a demo).
- tip: one short coaching tip in ${langName} (≤ 14 words), or "".`,
        input: `QUALIFICATION QUESTIONS:\n${(call.questions || []).map(x => `${x.id}: ${isEn ? (x.en || x.fr) : (x.fr || x.en)}`).join('\n')}\n\nBUSINESS: ${call.business}${auditLines(call)}\n\nTRANSCRIPT SO FAR:\n${transcriptText(segs, 8000)}`,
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
    const isEn = call.lang === 'en';
    const langName = isEn ? 'English' : 'French';
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45000, maxRetries: 0 });
    const r = await openai.responses.create({
        model: FINAL_MODEL, reasoning: { effort: 'low' },
        instructions: `You review a finished cold call of a Solutions Quasar salesperson (web agency: modern websites, 24/7 AI assistant for chats and calls, simple business software). Write ALL output in ${langName} (summary, answers, nextAction note, follow-up messages).
- summary: 3–6 short bullet lines (start each with "• "): who they talked to, situation, needs, objections, what was agreed.
- outcome: INTERESTED (wants a demo / next step), CALLBACK (asked to call back or decision maker absent), NOT_INTERESTED, VOICEMAIL, WRONG_NUMBER, NO_ANSWER.
- answers: each qualification question (by id) answered in the call, in ${langName}, short; done = clearly answered.
- nextAction: type "demo" | "callback" | "send_info" | "none"; when = date/time asked by the prospect as ISO 8601 with offset (Eastern time, resolve relative days like "next Thursday" from the CALL DATE) if a day was said, else ""; note = what to do, in ${langName}.
- followupSubject / followupEmail / followupSms: a short personal follow-up the salesperson can send now (email ≤ 110 words, SMS ≤ 300 characters), referring to what was said; no invented facts or prices; sign "${isEn ? 'The Solutions Quasar team' : 'L’équipe Solutions Quasar'}". Empty strings when not appropriate (wrong number, refusal).
- fit: 0–100, how well this prospect fits Quasar's ideal client given what was said.`,
        input: `QUALIFICATION QUESTIONS:\n${(call.questions || []).map(x => `${x.id}: ${isEn ? (x.en || x.fr) : (x.fr || x.en)}`).join('\n')}\n\nBUSINESS: ${call.business}${auditLines(call)}\nCALL DATE (Eastern time): ${new Date(call.connectedAt || call.createdAt || Date.now()).toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}\n\nTRANSCRIPT:\n${transcriptText(segs)}`,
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
async function hookSession(req) {
    const ref = sessions().doc(String(req.params.id));
    const session = (await ref.get()).data();
    if (!session || !req.query.k || req.query.k !== session.key) throw err('forbidden', 403);
    return { ref, session };
}
function twiml(call, id) {
    const hook = (p) => xml(`${BASE}/api/coldcall/${p}/${id}?k=${call.key}`);
    const { fromPhoneNumber } = require('../twilio-service');
    const isEn = call.lang === 'en';
    const lang = isEn ? 'en-US' : 'fr-CA';
    const greeting = isEn
        ? `<Say language="en-US">Calling ${xml(call.business || 'your prospect')}.</Say>`
        : `<Say language="fr-CA">Appel de ${xml(call.business || 'votre prospect')}.</Say>`;
    return `<?xml version="1.0" encoding="UTF-8"?><Response>
${greeting}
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

    // AI Cold Call Roleplay Simulator (Training Arena)
    const { mountSimulator } = require('./simulator');
    mountSimulator(router, { verifyToken, staff, handle });

    // Complete audit of a lead (real measures): queued, read by the cold call workspace
    require('../audit').mountAudits(router, { verifyToken, staff, handle });

    // Twilio WebRTC AccessToken for browser headset & mic
    router.get('/webrtc/token', verifyToken, staff, handle(async (req) => {
        const { AccessToken } = require('twilio').jwt;
        const { VoiceGrant } = AccessToken;
        const accountSid = process.env.TWILIO_ACCOUNT_SID;
        const apiKeySid = process.env.TWILIO_API_KEY_SID;
        const apiKeySecret = process.env.TWILIO_API_KEY_SECRET;
        const { fromPhoneNumber } = require('../twilio-service');
        if (!accountSid || !apiKeySid || !apiKeySecret) throw err('Twilio n’est pas configuré sur le serveur.', 500);

        const agentIdentity = req.user?.uid ? `agent_${req.user.uid}` : (req.user?.email ? `agent_${req.user.email.replace(/[^a-zA-Z0-9_]/g, '_')}` : 'quasar_agent');
        const token = new AccessToken(accountSid, apiKeySid, apiKeySecret, { identity: agentIdentity, ttl: 3600 * 8 });
        token.addGrant(new VoiceGrant({ incomingAllow: true }));

        return {
            token: token.toJwt(),
            identity: agentIdentity,
            fromPhoneNumber
        };
    }));

    // Parallel Dialer Sessions (1 to 10 lines)
    router.post('/sessions', verifyToken, staff, handle(async (req) => startSession(req.user, req.body || {})));
    router.post('/sessions/:id/next-batch', verifyToken, staff, handle(async (req) => dialNextBatch(req.params.id)));
    router.post('/sessions/:id/stop', verifyToken, staff, handle(async (req) => stopSession(req.params.id)));

    // Session webhooks
    router.post('/sessions/:id/agent-twiml', hook(async (req) => {
        const { session } = await hookSession(req);
        return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial><Conference beep="false" startConferenceOnEnter="true" endConferenceOnExit="true">${xml(session.confName)}</Conference></Dial></Response>`;
    }));

    router.post('/sessions/:id/agent-status', hook(async (req) => {
        const { ref, session } = await hookSession(req);
        const st = String(req.body.CallStatus || '');
        if (st === 'in-progress' || st === 'answered') {
            await ref.update({ status: 'agent-connected', updatedAt: nowIso() });
            await dialNextBatch(ref.id, session.key).catch(e => console.error('[Dial next batch]', e.message));
        } else if (['completed', 'busy', 'no-answer', 'failed', 'canceled'].includes(st)) {
            await stopSession(ref.id).catch(() => { });
        }
    }));

    router.post('/sessions/:id/lead-status', hook(async (req) => {
        const { ref, session } = await hookSession(req);
        const leadId = String(req.query.leadId || '');
        const st = String(req.body.CallStatus || '');

        const cur = (await ref.get()).data() || {};
        const batch = (cur.currentBatch || []).map(b => b.leadId === leadId ? { ...b, status: st } : b);
        await ref.update({ currentBatch: batch, updatedAt: nowIso() });

        if (st === 'in-progress' || (req.body.CallbackSource === 'call-progress-events' && req.body.CallStatus === 'answered')) {
            if (!cur.activeLeadId && leadId) {
                const leadSnap = await db.collection('leads').doc(leadId).get();
                const lead = leadSnap.data() || {};
                const callRef = calls().doc();
                const callKey = crypto.randomBytes(18).toString('hex');
                const qs = await questionsFor(lead);

                await callRef.set({
                    sessionId: session.id,
                    leadId,
                    business: lead.business_name || '',
                    to: req.body.To || lead.phone || '',
                    myPhone: session.me || 'webrtc',
                    lang: session.lang || 'en',
                    key: callKey,
                    by: session.agentEmail || null,
                    mode: session.mode || 'webrtc',
                    status: 'connected',
                    createdAt: nowIso(),
                    connectedAt: nowIso(),
                    prospectAnswered: true,
                    questions: qs,
                    auditFacts: lead.full_audit?.brief || [],
                    live: { me: '', prospect: '' },
                    qa: {},
                    coach: {},
                    seq: 0
                });

                await ref.update({
                    activeLeadId: leadId,
                    activeCallId: callRef.id,
                    activeCallKey: callKey,
                    status: 'in-call',
                    connectedAt: nowIso(),
                    updatedAt: nowIso()
                });

                const { twilioClient } = require('../twilio-service');
                if (twilioClient) {
                    for (const item of cur.currentBatch || []) {
                        if (item.leadId !== leadId && item.sid && item.status !== 'completed') {
                            twilioClient.calls(item.sid).update({ status: 'canceled' }).catch(() => { });
                        }
                    }
                }
            }
        }
    }));

    router.post('/sessions/:id/lead-twiml', hook(async (req) => {
        const { session } = await hookSession(req);
        const leadId = String(req.query.leadId || '');
        const cur = (await sessions().doc(String(req.params.id)).get()).data() || {};
        if (cur.activeLeadId && cur.activeLeadId !== leadId) {
            return '<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>';
        }

        const callId = cur.activeCallId || '';
        const callKey = cur.activeCallKey || session.key;
        const hookUrl = (p) => xml(`${BASE}/api/coldcall/${p}/${callId}?k=${callKey}`);
        const isEn = (cur.lang || session.lang) === 'en';
        const langCode = isEn ? 'en-US' : 'fr-CA';

        return `<?xml version="1.0" encoding="UTF-8"?><Response>
<Start><Transcription statusCallbackUrl="${hookUrl('transcript')}" track="both_tracks" languageCode="${langCode}" partialResults="true" inboundTrackLabel="prospect" outboundTrackLabel="me"/></Start>
<Dial record="record-from-answer-dual" recordingStatusCallback="${hookUrl('recording')}" recordingStatusCallbackEvent="completed">
    <Conference beep="false">${xml(session.confName)}</Conference>
</Dial>
</Response>`;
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
