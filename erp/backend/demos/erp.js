/**
 * Demo ERP generator — the AI adapts a sandbox ERP to a prospect's business.
 * The AI writes CONFIG + FICTIONAL DATA only (never code), stored on demos/{id}.erp.
 *
 * Two steps, each < 60 s (Hosting → function proxy limit), called one after the other by the ERP:
 *   part "core"     → vocabulary, pipeline stages, team, contacts
 *   part "activity" → calendar events and inbox conversations for those contacts
 * Dates are relative (days ago / day offset) so a demo always looks current.
 */
const OpenAI = require('openai');
const { db } = require('../firebase-admin');

const MODEL = process.env.DEMO_AI_MODEL || process.env.QUOTE_AI_MODEL || 'gpt-5.5';
const S = { type: 'string' };
const I = { type: 'integer' };
const B = { type: 'boolean' };
const obj = (props, extra = {}) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props, ...extra });
const arr = (items) => ({ type: 'array', items });

const SOURCES = ['website', 'facebook', 'instagram', 'whatsapp', 'google', 'referral', 'phone', 'walk-in'];
const CHANNELS = ['messenger', 'instagram', 'whatsapp', 'email', 'sms', 'webchat'];
const EVENT_TYPES = ['appointment', 'call', 'visit', 'meeting', 'task'];

const CORE_SCHEMA = obj({
    lang: { type: 'string', enum: ['fr', 'en'] },
    terms: obj({ contact: S, contact_fr: S, contacts: S, contacts_fr: S, deal: S, deal_fr: S, pipeline: S, pipeline_fr: S, appointment: S, appointment_fr: S, appointments: S, appointments_fr: S }),
    stages: arr(obj({ key: S, label: S, label_fr: S })),
    team: arr(obj({ name: S, role: S, role_fr: S })),
    contacts: arr(obj({
        name: S, company: S, email: S, phone: S, city: S,
        source: { type: 'string', enum: SOURCES }, stage: S, value: I, service: S,
        tags: arr(S), notes: S, createdDaysAgo: I, owner: I
    })),
    agentName: S
});

const ACTIVITY_SCHEMA = obj({
    events: arr(obj({ title: S, contact: I, dayOffset: I, start: S, duration: I, type: { type: 'string', enum: EVENT_TYPES }, owner: I })),
    conversations: arr(obj({
        contact: I, channel: { type: 'string', enum: CHANNELS }, unread: B,
        messages: arr(obj({ from: { type: 'string', enum: ['client', 'ai', 'team'] }, text: S, minutesAgo: I }))
    }))
});

const brief = (demo) => JSON.stringify({
    business: demo.clinicName, industry: demo.industry, website: demo.websiteUrl, address: demo.address,
    pitch: demo.heroSubhead_fr || demo.heroSubhead, about: String(demo.aboutText_fr || demo.aboutText || '').slice(0, 1200),
    services: (demo.services || []).map(s => ({ name: s.title_fr || s.title, name_en: s.title, price: s.price || '' }))
});

const CORE_RULES = `You configure a DEMO of the Solutions Quasar ERP for a local business, to show its owner what the software would look like for THEIR daily work. You write configuration and FICTIONAL sample data only.

- lang: "fr" ONLY if the business is clearly francophone (French website, located in Quebec or a francophone community); otherwise "en" (English is the default). Contacts' notes are written in that language.
- terms: the business's own vocabulary, EN + natural Quebec French (_fr). contact/contacts = what they call their customers (client, patient, owner, guest…); deal = an opportunity (project, contract, booking…); pipeline = name of the sales board; appointment(s) = their typical meeting (appointment, visit, inspection, reservation…).
- stages: 5 or 6 pipeline stages matching how THIS business wins customers, from first contact to won. Short labels (1–3 words). keys: lowercase ascii, no spaces. The LAST stage must be the won stage with key "won".
- team: 3 fictional team members with realistic roles for this business (owner/manager first). Common first + last names fitting the region.
- contacts: EXACTLY 18 fictional customers spread over all stages (more in early stages), realistic for the business and region. Names must be invented (never real people). email MUST use the domain example.com; phone MUST use the fictional 555-01xx format with a real local area code (ex. "(418) 555-0142"). company "" for individuals. stage = one of the stage keys. value = realistic deal value in dollars (integer) for that service. service = one of the business's services (its name in the business language). tags: 1–2 short tags. notes: one concrete sentence about the need. createdDaysAgo 0–60 (several within the last 7 days). owner = team index (0–2).
- agentName: a friendly first name for the business's AI assistant.`;

const ACTIVITY_RULES = `You continue a DEMO of the Solutions Quasar ERP for a local business. Using the provided fictional contacts (referenced by their index), create realistic activity. Write all titles and messages in the business's language (field "lang").

- events: EXACTLY 14 calendar entries spread from dayOffset -3 to +10 (0 = today), mostly on weekdays during business hours, "start" as "HH:MM" (24 h, on :00 or :30), duration in minutes (15–180). Title = short and concrete, ex. "Inspection – Tremblay" or "Appel de suivi". contact = contact index. type fits the event. owner = team index (0–2). At least 3 events today or tomorrow.
- conversations: EXACTLY 7 conversations over different channels (messenger, instagram, whatsapp, email, sms, webchat), each 3–6 messages, newest last, minutesAgo decreasing toward 0 (between 5 minutes and 3 days ago). Customers ask real questions for this business (price, availability, booking, follow-up). The business's AI assistant ("ai") answers most first messages instantly and well (shows the value of the AI agent: answers questions, proposes times, books); "team" messages come from staff for follow-ups. 3 conversations unread (last message from client). Messages short, natural, like real chat.`;

async function ask(instructions, input, schema, name) {
    if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY manquant sur le serveur.');
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 50000, maxRetries: 0 });
    const r = await openai.responses.create({
        model: MODEL, instructions, input, reasoning: { effort: 'low' },
        text: { format: { type: 'json_schema', name, schema, strict: true } }
    });
    try { return JSON.parse(r.output_text || '{}'); } catch (_) { throw new Error('Réponse de l\'IA illisible, réessayez.'); }
}

const t = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const int = (v, min, max, fb = 0) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb; };

function cleanCore(c) {
    const stages = (c.stages || []).slice(0, 7).map(s => ({ key: t(s.key, 30).toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'stage', label: t(s.label, 40), label_fr: t(s.label_fr, 40) }));
    if (!stages.length || stages[stages.length - 1].key !== 'won') stages.push({ key: 'won', label: 'Won', label_fr: 'Gagné' });
    const keys = new Set(stages.map(s => s.key));
    const team = (c.team || []).slice(0, 4).map(m => ({ name: t(m.name, 60), role: t(m.role, 60), role_fr: t(m.role_fr, 60) })).filter(m => m.name);
    if (!team.length) team.push({ name: 'Équipe', role: 'Team', role_fr: 'Équipe' });
    const terms = Object.fromEntries(Object.entries(c.terms || {}).map(([k, v]) => [k, t(v, 40)]));
    return {
        lang: c.lang === 'en' ? 'en' : 'fr', terms, stages, team, agentName: t(c.agentName, 30) || 'Alex',
        contacts: (c.contacts || []).slice(0, 30).map(x => ({
            name: t(x.name, 80), company: t(x.company, 80),
            email: /@example\.com$/i.test(x.email || '') ? t(x.email, 120) : '',
            phone: /555-01\d\d/.test(x.phone || '') ? t(x.phone, 30) : '',
            city: t(x.city, 60), source: SOURCES.includes(x.source) ? x.source : 'website',
            stage: keys.has(x.stage) ? x.stage : stages[0].key, value: int(x.value, 0, 10_000_000), service: t(x.service, 100),
            tags: (x.tags || []).slice(0, 3).map(s => t(s, 30)).filter(Boolean), notes: t(x.notes, 400),
            createdDaysAgo: int(x.createdDaysAgo, 0, 120), owner: int(x.owner, 0, team.length - 1)
        })).filter(x => x.name)
    };
}

function cleanActivity(a, nContacts, nTeam) {
    const okContact = (i) => int(i, 0, Math.max(0, nContacts - 1));
    return {
        events: (a.events || []).slice(0, 30).map(e => ({
            title: t(e.title, 100), contact: okContact(e.contact), dayOffset: int(e.dayOffset, -14, 30),
            start: /^([01]\d|2[0-3]):[0-5]\d$/.test(e.start || '') ? e.start : '09:00', duration: int(e.duration, 15, 480, 60),
            type: EVENT_TYPES.includes(e.type) ? e.type : 'appointment', owner: int(e.owner, 0, Math.max(0, nTeam - 1))
        })).filter(e => e.title),
        conversations: (a.conversations || []).slice(0, 12).map(c => ({
            contact: okContact(c.contact), channel: CHANNELS.includes(c.channel) ? c.channel : 'messenger', unread: !!c.unread,
            messages: (c.messages || []).slice(0, 10).map(m => ({ from: ['client', 'ai', 'team'].includes(m.from) ? m.from : 'client', text: t(m.text, 800), minutesAgo: int(m.minutesAgo, 0, 60 * 24 * 30) })).filter(m => m.text)
        })).filter(c => c.messages.length)
    };
}

async function generateErp(demoId, part = 'core') {
    const ref = db.collection('demos').doc(String(demoId));
    const snap = await ref.get();
    if (!snap.exists) { const e = new Error('Démo introuvable.'); e.status = 404; throw e; }
    const demo = snap.data();

    if (part === 'activity') {
        const core = demo.erp;
        if (!core?.contacts?.length) throw new Error('Générez d\'abord la base de l\'ERP.');
        const input = JSON.stringify({ business: JSON.parse(brief(demo)), lang: core.lang, team: core.team.map((m, i) => ({ index: i, name: m.name, role: m.role_fr || m.role })), contacts: core.contacts.map((c, i) => ({ index: i, name: c.name, stage: c.stage, service: c.service, notes: c.notes })), agentName: core.agentName });
        const activity = cleanActivity(await ask(ACTIVITY_RULES, input, ACTIVITY_SCHEMA, 'erp_activity'), core.contacts.length, core.team.length);
        await ref.update({ 'erp.events': activity.events, 'erp.conversations': activity.conversations, 'erp.updatedAt': new Date().toISOString() });
        return { events: activity.events.length, conversations: activity.conversations.length };
    }

    const core = cleanCore(await ask(CORE_RULES, brief(demo), CORE_SCHEMA, 'erp_core'));
    if (demo.lang === 'fr' || demo.lang === 'en') core.lang = demo.lang;   // the demo's language wins
    await ref.update({ erp: { ...core, events: [], conversations: [], version: 1, generatedAt: new Date().toISOString() } });
    return { contacts: core.contacts.length, stages: core.stages.length };
}

module.exports = { generateErp, _cleanCore: cleanCore, _cleanActivity: cleanActivity };
