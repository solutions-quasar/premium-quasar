/**
 * Classifies a prospect's reply to Quasar's outreach (SMS or email) so that a reply alone
 * no longer moves a lead to INTERESTED.
 *
 *   INTERESTED     → clear buying signal (asks price, demo, times, gives an email, says yes to the demo)
 *   QUESTION       → asks who we are / what it is, without a clear signal yet
 *   NEUTRAL        → answers without interest ("yes we're open", opening hours, thinks we are a customer)
 *   NOT_INTERESTED → no, not interested, already equipped, stop writing
 *   AUTO_REPLY     → automatic message, out-of-office, iMessage reaction ("Loved …", 👍)
 *
 * Pipeline status: INTERESTED → INTERESTED, QUESTION / NEUTRAL → REPLIED ("Répondu · à qualifier"),
 * NOT_INTERESTED → REJECTED, AUTO_REPLY → unchanged. A status is never lowered automatically.
 */
const OpenAI = require('openai');

const INTENTS = ['INTERESTED', 'QUESTION', 'NEUTRAL', 'NOT_INTERESTED', 'AUTO_REPLY'];
// Measured on the 29 audited conversations (2026-11-28): gpt-4o-mini 28/29 and invents quotes,
// gpt-4o 29/29, gpt-4.1 29/29 with the clearest reasons. About 0.3 ¢ per classification.
const DEFAULT_MODEL = process.env.REPLY_INTENT_MODEL || 'gpt-4.1';
const MIN_CONFIDENCE = 0.6;

// iMessage / Android reactions to one of our messages: Loved “…”, 👍 to “…”, Reacted ❤️ to "…"
const REACTION_RE = /^\s*(?:loved|liked|disliked|laughed at|emphasi[sz]ed|questioned|reacted\s+\S+\s+to|\S{1,4}\s+to)\s*[“"«]/i;
const AUTO_REPLY_RE = /\[auto[ -]?reply\]|\bauto[ -]?reply\b|automated (?:message|response|reply)|we have received your (?:message|text)|thank(?:s| you) for (?:contacting|texting|your (?:message|text))|(?:will|shall) (?:get back to you|contact you|respond|reply)[^.]{0,30}(?:shortly|soon|as soon)|out of (?:the )?office|réponse automatique|nous avons bien reçu votre (?:message|courriel)|merci (?:de|pour) votre message[^.]{0,40}(?:sous peu|rapidement|dès que)/i;

const isReaction = (t) => REACTION_RE.test(String(t || ''));
const isAutoReply = (t) => AUTO_REPLY_RE.test(String(t || ''));

const roleOf = (m) => {
    const r = String(m?.role || m?.author || '').toLowerCase();
    return r === 'user' || r === 'prospect' || r === 'customer' ? 'prospect' : 'quasar';
};
const textOf = (m) => String(m?.content ?? m?.text ?? '').replace(/\[STOP\]/g, '').trim();

/** Deterministic pre-check: every prospect message is an auto-reply or a reaction → AUTO_REPLY, no API call. */
function quickIntent(messages) {
    const fromProspect = (messages || []).filter(m => roleOf(m) === 'prospect').map(textOf).filter(Boolean);
    if (!fromProspect.length) return null;
    if (fromProspect.every(t => isReaction(t) || isAutoReply(t))) {
        return { intent: 'AUTO_REPLY', confidence: 0.95, reason: 'Réponse automatique ou simple réaction, aucun message écrit par une personne.', source: 'rules' };
    }
    return null;
}

/**
 * "Yes" to OUR demo offer, decided without the AI: the prospect's last message is a short yes / show me / send it,
 * and the Quasar message just before it offered the demo (send, show, check it out, a call to show it).
 * A "yes" to "are you still open?" or to anything else is left to the AI.
 */
const DEMO_YES_RE = /^(?:(?:yes|yeah|yea|yep|yup|ya|sure|ok|okay|k|of course|absolutely|definitely|why not|sounds good|go ahead|please do|please|yes please|yes you can|sure you can|you can|show me|send it|send it over|send me|send me the (?:demo|link)|let'?s see|let me see|i'?d like to see|i want to see|interested|s[ií]|claro|dale|por supuesto|me interesa|m[uú]estrame|mu[eé]strame|env[ií]ame|env[ií]alo|oui|ouais|d'?accord|bien s[uû]r|avec plaisir|montrez[- ]moi|montre[- ]moi|envoyez|envoyez[- ]la|envoie|envoie[- ]la|int[ée]ress[ée]e?)[\s,.!]*)+(?:thanks?|thank you|thx|ty|merci|gracias|please|svp|stp)?[\s.!🙂😊👍🙏]*$/iu;
const DEMO_OFFER_RE = /\b(?:demo|d[ée]mo|demostraci[oó]n|show you|show it|i show you|check it out|take a look|send (?:it|you|the)|can i send|want me to send|te (?:lo )?muestro|te (?:lo )?env[ií]o|le (?:muestro|env[ií]o)|vous (?:la |le )?montre|vous (?:la |l')?envoie|vous montrer|voir (?:la|une) (?:d[ée]mo|simulation)|simulation)\b/iu;
const OPENER_RE = /still open|open for business|taking new clients|encore ouverts?|toujours ouverts?|siguen abiertos|est[aá]n abiertos/i;

function isDemoYes(messages) {
    const msgs = (messages || []).filter(m => textOf(m));
    let i = msgs.length - 1;
    if (i < 0 || roleOf(msgs[i]) !== 'prospect') return false;
    const reply = textOf(msgs[i]);
    if (reply.length > 60 || !DEMO_YES_RE.test(reply.trim())) return false;
    while (i >= 0 && roleOf(msgs[i]) === 'prospect') i--; // the Quasar message the prospect answered
    if (i < 0) return false;
    const ours = textOf(msgs[i]);
    return DEMO_OFFER_RE.test(ours) && !OPENER_RE.test(ours);
}

const SYSTEM_PROMPT = `You classify SMS / email conversations between Solutions Quasar (a web agency selling demo websites, AI assistants and booking software to small businesses) and a prospect business.
Judge the prospect's CURRENT stance toward Quasar's offer, using the whole conversation (later messages weigh more).

Intents:
- INTERESTED: a clear buying signal toward Quasar's offer: asks the price, asks for or accepts a demo / call / meeting, gives an email to receive the demo, asks concrete questions about how the product works for them, says yes to seeing it, gives times.
- QUESTION: asks who we are, what this is, how we got their number, whether it is free, without a clear signal yet.
- NEUTRAL: replies without interest in the offer: "yes we are open", opening hours, "hi", "ok", closed for holidays, or thinks Quasar is a customer (offers an appointment, a service, their address). Polite small talk.
- NOT_INTERESTED: refuses: no, not interested, I'm OK for now, already have one, don't want AI, stop writing, wrong number.
- AUTO_REPLY: only automatic messages, out-of-office notices or emoji / "Loved …" reactions.

Rules: politeness is not interest. A prospect who believes we are a customer is NEUTRAL. A refusal after earlier interest is NOT_INTERESTED. A price question about Quasar's offer is INTERESTED only if they also engage; a bare "how much?" is INTERESTED with confidence about 0.6.
Read a short answer ("yes", "ok", "sure", "sí", "oui") against Quasar's LAST question: yes to "can I show / send you the demo?" is INTERESTED; yes to "are you still open?" is NEUTRAL.
"acceptsDemo" is true only when the prospect's latest messages say yes to seeing or receiving the demo Quasar offered, or ask to see / receive it ("show me", "send it", "send me the link", gives an email for it, "sí, envíamelo", "oui montrez-moi"). False for questions only (who is this, price), small talk, a customer request, or any refusal.
Answer in JSON. "reason" is one short sentence in French quoting what the prospect said.`;

const SCHEMA = {
    name: 'reply_intent',
    strict: true,
    schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
            intent: { type: 'string', enum: INTENTS },
            confidence: { type: 'number' },
            reason: { type: 'string' },
            acceptsDemo: { type: 'boolean' }
        },
        required: ['intent', 'confidence', 'reason', 'acceptsDemo']
    }
};

function transcript(messages, max = 16) {
    return (messages || []).slice(-max)
        .map(m => ({ who: roleOf(m) === 'prospect' ? 'PROSPECT' : 'QUASAR', text: textOf(m).slice(0, 500) }))
        .filter(x => x.text)
        .map(x => `${x.who}: ${x.text}`).join('\n');
}

/**
 * @param {object} p
 * @param {Array<{role?:string,author?:string,content?:string,text?:string}>} p.messages conversation, oldest first, including the new reply
 * @param {string} [p.companyName]
 * @param {object} [p.client] OpenAI-compatible client (tests)
 * @param {string} [p.model]
 * @returns {Promise<{intent:string, confidence:number, reason:string, source:string, model?:string}>}
 */
async function classifyReply({ messages, companyName = '', client = null, model = DEFAULT_MODEL } = {}) {
    const quick = quickIntent(messages);
    if (quick) return quick;
    if (isDemoYes(messages)) {
        const last = textOf([...messages].reverse().find(m => roleOf(m) === 'prospect' && textOf(m)));
        return { intent: 'INTERESTED', confidence: 0.9, acceptsDemo: true, reason: `Dit oui à la démo proposée : « ${last.slice(0, 80)} ».`, source: 'rules' };
    }

    const openai = client || (process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null);
    if (!openai) return { intent: 'NEUTRAL', confidence: 0, reason: 'Classification IA indisponible : réponse à qualifier.', source: 'fallback' };

    try {
        const res = await openai.chat.completions.create({
            model,
            temperature: 0,
            max_tokens: 150,
            response_format: { type: 'json_schema', json_schema: SCHEMA },
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: `Prospect business: ${companyName || 'unknown'}\n\nConversation:\n${transcript(messages)}` }
            ]
        }, { timeout: 8000, maxRetries: 1 }); // runs inside the SMS webhook: never hold it long
        const out = JSON.parse(res.choices?.[0]?.message?.content || '{}');
        const intent = INTENTS.includes(out.intent) ? out.intent : 'NEUTRAL';
        const confidence = Math.max(0, Math.min(1, Number(out.confidence) || 0));
        return { intent, confidence, acceptsDemo: out.acceptsDemo === true && intent === 'INTERESTED', reason: String(out.reason || '').slice(0, 300), source: 'ai', model };
    } catch (e) {
        console.warn('[ReplyIntent] Classification failed:', e.message);
        return { intent: 'NEUTRAL', confidence: 0, reason: 'Classification IA en erreur : réponse à qualifier.', source: 'fallback' };
    }
}

const RANK = { NEW: 0, AUDITED: 0, APPROVED: 1, CONTACTED: 2, COLD_NURTURE: 2, REPLIED: 3, INTERESTED: 4, MEETING_SCHEDULED: 5, 'MEETING SCHEDULED': 5, CLIENT: 6 };

/**
 * Pipeline status for a classified reply, or null to leave the status as it is.
 * Never lowers a lead (INTERESTED stays INTERESTED on a neutral follow-up); a refusal from
 * INTERESTED is left to a human. Low-confidence INTERESTED / NOT_INTERESTED fall back to REPLIED.
 */
function statusForIntent(result, currentStatus) {
    const cur = String(currentStatus || '').toUpperCase().trim();
    const curRank = RANK[cur] ?? 0;
    let intent = result?.intent;
    if ((intent === 'INTERESTED' || intent === 'NOT_INTERESTED') && Number(result?.confidence) < MIN_CONFIDENCE) intent = 'QUESTION';

    if (intent === 'AUTO_REPLY') return null;
    if (intent === 'NOT_INTERESTED') return curRank >= RANK.INTERESTED ? null : 'REJECTED';
    const target = intent === 'INTERESTED' ? 'INTERESTED' : 'REPLIED';
    if (['REJECTED', 'ARCHIVED'].includes(cur) && target === 'REPLIED') return 'REPLIED'; // they wrote back: re-qualify
    return RANK[target] > curRank ? target : null;
}

/** Lead fields recording the classification (shown on the lead card). */
function intentFields(result, nowIso = new Date().toISOString()) {
    return {
        replyIntent: result.intent,
        replyIntentConfidence: result.confidence,
        replyIntentReason: result.reason || '',
        replyIntentSource: result.source || 'ai',
        replyIntentAt: nowIso
    };
}

/**
 * Does this reply deserve an alert to Ben (SMS / email / ERP pop-up)? Only clear dead ends are muted:
 * auto-replies / reactions, and a refusal the AI is certain about (≥ 0.98). Everything else alerts,
 * including questions, neutral answers, low-confidence calls and an unclassified reply: better a
 * useless alert than a missed interested lead. (STOP / plain-words opt-outs never reach this: no alert.)
 */
const MUTE_REFUSAL_CONFIDENCE = 0.98; // 0.9-0.95 = soft no ("redesign planned in January", "too expensive"): still alerted
function shouldAlertOnReply(result) {
    if (!result || !result.intent) return true;
    if (result.intent === 'AUTO_REPLY') return false;
    if (result.intent === 'NOT_INTERESTED' && Number(result.confidence) >= MUTE_REFUSAL_CONFIDENCE) return false;
    return true;
}

/**
 * Start the draft demo now? Yes when the prospect accepted the demo (rule or AI), so it is being built while
 * we ask for their email. Never on a reply alone: the reply must be INTERESTED and accept the demo itself.
 */
function shouldStartDraftDemo(result) {
    return !!result && result.acceptsDemo === true && result.intent === 'INTERESTED' && Number(result.confidence) >= MIN_CONFIDENCE;
}

module.exports = { shouldStartDraftDemo, isDemoYes, shouldAlertOnReply, MUTE_REFUSAL_CONFIDENCE, classifyReply, statusForIntent, intentFields, quickIntent, isReaction, isAutoReply, INTENTS, DEFAULT_MODEL, MIN_CONFIDENCE };
