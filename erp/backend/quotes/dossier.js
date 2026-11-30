/**
 * Client dossier of a quote: the quote told as a plan ("you want these results, here is how we get there")
 * instead of a list of technical lines.
 *
 * Stored on the quote (`quotes/{id}.dossier`), edited in the ERP quote editor, shown by quote.html:
 *   dossier {
 *     headline, situation, challenges[str], goals[{icon, title, text}], phases[{title, outcome, duration}],
 *     images { cover, phase0, phase1, phase2 },          AI images (Firebase Storage URLs)
 *     demo { id, slug, name, url, erpUrl, image, presence { score, lcp, rating, reviews, chat, booking } }   optional
 *   }
 *   items[i].benefit  one sentence: what this line changes for the client
 *   items[i].phase    index of the phase it belongs to (moves with the line when lines are reordered)
 *
 * Staff routes (mounted by quotes/index.js):
 *   POST /api/quotes/dossier/write   { quote }            → { dossier, items[{benefit, phase}] }   (one AI call)
 *   POST /api/quotes/:id/dossier/image { slot }           → { slot, url }   (one image per call: 60 s proxy limit)
 *
 * Strict: no invented numbers, results or guarantees. Measured facts only come from the linked demo's presence audit.
 */
const OpenAI = require('openai');
const { db } = require('../firebase-admin');

const MODEL = process.env.QUOTE_DOSSIER_MODEL || process.env.QUOTE_AI_MODEL || 'gpt-5.5';
const ICONS = ['phone_in_talk', 'event_available', 'trending_up', 'language', 'speed', 'forum', 'hub', 'devices', 'shield', 'star', 'groups', 'schedule', 'search', 'payments', 'auto_awesome', 'support_agent', 'storefront', 'rocket_launch', 'visibility', 'handshake', 'insights', 'notifications_active'];
const S = { type: 'string' };
const str = (v, max = 2000) => String(v ?? '').trim().slice(0, max);
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

const SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['headline', 'situation', 'challenges', 'goals', 'phases', 'items'],
    properties: {
        headline: S, situation: S,
        challenges: { type: 'array', items: S },
        goals: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['icon', 'title', 'text'], properties: { icon: { type: 'string', enum: ICONS }, title: S, text: S } } },
        phases: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'outcome', 'duration'], properties: { title: S, outcome: S, duration: S } } },
        items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['index', 'benefit', 'phase'], properties: { index: { type: 'integer' }, benefit: S, phase: { type: 'integer' } } } }
    }
};

const INSTRUCTIONS = (lang) => `You turn a quote from Solutions Quasar (custom websites, business software, AI receptionists for chat and phone, automations, SEO) into a client dossier: a short, persuasive plan written for a business owner who is not technical. It answers "You want these results; here is how we get there", not "here is a list of technical items".

Solutions Quasar builds 100% custom digital systems: it adapts to how each business works, does not sell premade software full of useless features, delivers exactly what the client needs, and the system belongs to the client.

Write in ${lang === 'en' ? 'English (Canada)' : 'French (Quebec), formal "vous"'}. Warm, confident, plain words, short sentences. No jargon (no "API", "CRM", "LCP", "SEO on-page", "webhook"…: say what it does for them). No hype words, no exclamation marks, no emojis, no markdown.

- headline (≤ 10 words): the plan, framed as the result they want. E.g. "Votre plan pour ne plus perdre un seul client" / "Your plan to never miss a customer again".
- situation (2–3 sentences): where they are today and what they want, from the quote's intro, scope and the facts given. Speak to them ("vous").
- challenges (2–4 items, ≤ 14 words each): what holds them back today, concrete, from the facts and the quote. Respectful, never "bad" or "outdated".
- goals (3–4): the results they want. title ≤ 6 words, text ≤ 22 words: the result and how the system delivers it. Pick a fitting icon.
- phases (2–3): the strategy, in order (e.g. foundations → launch → growth, or what makes sense for this quote). title ≤ 5 words, outcome (1–2 sentences): what this phase changes for them. duration: from the quote's timeline if given (e.g. "Semaines 1 à 3"), else "".
- items: one entry per quote line (same index as given): benefit = ONE sentence (≤ 20 words) on what this line changes for them, in their words (not a description of the deliverable). phase = index of the phase it belongs to, counted from 0 (0 = first phase). Spread the lines over the phases in the order the work happens (discovery and design first, build and launch next, then optional extras, monthly services and growth). Monthly services and options go in the phase where they start to matter.

Strict: use only the facts given. Never invent numbers, percentages, revenue, rankings, awards or guaranteed results. Measured facts (speed score, reviews…) only if they are in FACTS.`;

function factsFor(q) {
    const p = q.dossier?.demo?.presence;
    const f = {};
    if (p) {
        if (p.score != null) f.currentSiteMobileSpeedScore = `${p.score}/100`;
        if (p.lcp) f.secondsUntilCurrentSiteShowsOnMobile = p.lcp;
        if (p.rating) f.googleRating = p.rating;
        if (p.reviews != null) f.googleReviewCount = p.reviews;
        if (p.chat === false) f.liveChatOnCurrentSite = false;
        if (p.booking === false) f.onlineBookingOnCurrentSite = false;
    }
    if (q.dossier?.demo?.url) f.aDemoOfTheirNewSiteAndSoftwareWasBuilt = true;
    return f;
}

async function writeDossier(q = {}) {
    if (!process.env.OPENAI_API_KEY) throw err('OPENAI_API_KEY manquant sur le serveur.', 500);
    const items = (q.items || []).map((it, index) => {
        const [title, ...rest] = String(it.desc || '').split('\n');
        return { index, title, details: rest.join('\n').slice(0, 600), monthly: !!it.monthly, yearly: !!it.yearly, optional: !!it.optional };
    }).filter(i => i.title.trim());
    if (!items.length) throw err('Ajoutez d\'abord les lignes de la soumission.');
    const lang = q.clientLanguage === 'en' ? 'en' : 'fr';
    const input = `QUOTE (JSON):\n${JSON.stringify({
        client: { name: q.clientName, company: q.clientCompany, city: q.clientCity },
        intro: q.intro, scope: q.scope, timeline: q.timeline, items, commitmentMonths: q.commitmentMonths || 0
    })}\n\nFACTS (JSON, measured):\n${JSON.stringify(factsFor(q))}`;
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 55000, maxRetries: 0 });
    const r = await openai.responses.create({
        model: MODEL, instructions: INSTRUCTIONS(lang), input, reasoning: { effort: 'low' },
        text: { format: { type: 'json_schema', name: 'client_dossier', schema: SCHEMA, strict: true } }
    });
    const o = JSON.parse(r.output_text || '{}');
    const phases = (o.phases || []).slice(0, 3).map(p => ({ title: str(p.title, 80), outcome: str(p.outcome, 400), duration: str(p.duration, 60) }));
    const byIndex = new Map((o.items || []).map(x => [x.index, x]));
    // Models sometimes count phases from 1: shift back when no line uses 0 and one uses phases.length
    const used = (o.items || []).map(x => Number(x.phase)).filter(Number.isInteger);
    const shift = used.length && !used.includes(0) && used.includes(phases.length) ? 1 : 0;
    return {
        dossier: {
            headline: str(o.headline, 120), situation: str(o.situation, 800),
            challenges: (o.challenges || []).slice(0, 4).map(c => str(c, 160)).filter(Boolean),
            goals: (o.goals || []).slice(0, 4).map(g => ({ icon: ICONS.includes(g.icon) ? g.icon : 'auto_awesome', title: str(g.title, 80), text: str(g.text, 240) })),
            phases
        },
        items: (q.items || []).map((_, i) => {
            const x = byIndex.get(i);
            return { benefit: str(x?.benefit, 240), phase: Math.min(Math.max(0, phases.length - 1), Math.max(0, (Number(x?.phase) || 0) - shift)) };
        })
    };
}

// ---------- Images ----------

function imagePrompt(q, slot) {
    const biz = str(q.clientCompany || q.clientName, 120);
    const where = str(q.clientCity, 60);
    const context = [str(q.dossier?.situation, 400), str(q.intro, 400)].filter(Boolean).join(' ');
    let subject;
    if (slot === 'cover') subject = `Cover image for a business proposal prepared for ${biz || 'a local business'}${where ? ` in ${where}` : ''}. Show the world of this business at its best: its setting, its craft or its place, inviting and premium, with a subtle feeling of a fresh start. Context: ${context}`;
    else {
        const i = Number(slot.replace('phase', ''));
        const p = q.dossier?.phases?.[i];
        if (!p) throw err('Phase introuvable.', 404);
        subject = `Illustration for the step "${str(p.title, 80)}" of a digital plan for ${biz || 'a local business'}: ${str(p.outcome, 300)}. Show it through a calm, concrete scene of this business's world (its place, its tools, a phone or laptop on a desk in that setting), symbolic rather than literal. Business context: ${context}`;
    }
    return `${subject}

Style: high-end editorial photography, photorealistic, natural soft light, shallow depth of field, clean composition with negative space, warm and slightly dark tones that sit well on a black and gold page. Wide landscape framing.
Strict rules: no visible faces or identifiable people (only hands or a figure from behind, out of focus); no text, letters, numbers, screens with readable content, signs, logos or watermarks; nothing that pretends to be the real staff, customers or premises of this business.`;
}

async function dossierImage(quoteId, { slot } = {}) {
    if (!process.env.OPENAI_API_KEY) throw err('OPENAI_API_KEY manquant sur le serveur.', 500);
    slot = String(slot || '');
    if (!/^(cover|phase[0-2])$/.test(slot)) throw err('Emplacement invalide.');
    const ref = db.collection('quotes').doc(String(quoteId));
    const snap = await ref.get();
    if (!snap.exists) throw err('Soumission introuvable.', 404);
    const { generate, storeAt } = require('../demos/images');
    // Cover is shown large (medium), phase images are small cards (low): ≈ 0.04 $ + 3 × 0.005 $
    const buf = await generate(imagePrompt(snap.data(), slot), slot === 'cover' ? 'medium' : 'low');
    const url = await storeAt(`quotes/ai/${ref.id}/${slot}-${Date.now()}.webp`, buf);
    await db.runTransaction(async (tx) => {
        const cur = (await tx.get(ref)).data() || {};
        const dossier = cur.dossier || {};
        tx.update(ref, { dossier: { ...dossier, images: { ...(dossier.images || {}), [slot]: url } } });
    });
    return { slot, url };
}

/** What the client page shows of the dossier (only known keys, trimmed). */
function publicDossier(d) {
    if (!d || !(d.headline || (d.goals || []).length || (d.phases || []).length)) return null;
    // Only https addresses reach the client page (a demo may be hosted outside Quasar: external)
    const https = (u, max) => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? str(u, max) : '');
    const demo = https(d.demo?.url, 300) ? {
        name: str(d.demo.name, 120), url: https(d.demo.url, 300), erpUrl: https(d.demo.erpUrl, 300), image: https(d.demo.image, 600),
        presence: d.demo.presence || null, external: !!d.demo.external
    } : null;
    return {
        headline: str(d.headline, 120), situation: str(d.situation, 800),
        challenges: (d.challenges || []).map(c => str(c, 160)).filter(Boolean),
        goals: (d.goals || []).map(g => ({ icon: ICONS.includes(g.icon) ? g.icon : 'auto_awesome', title: str(g.title, 80), text: str(g.text, 240) })).filter(g => g.title),
        phases: (d.phases || []).map(p => ({ title: str(p.title, 80), outcome: str(p.outcome, 400), duration: str(p.duration, 60) })).filter(p => p.title),
        images: Object.fromEntries(Object.entries(d.images || {}).filter(([k, v]) => /^(cover|phase[0-2])$/.test(k) && /^https:\/\//.test(String(v)))),
        demo
    };
}

module.exports = { writeDossier, dossierImage, publicDossier, ICONS };
