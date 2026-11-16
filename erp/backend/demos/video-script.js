/**
 * Script of a demo presentation video (English first), one block of narration per scene.
 * Facts about "today" come ONLY from the measured presence (presence.js): the model may not invent numbers.
 *
 * Scenes: intro → today (their current site) → site (the demo website) → erp (the demo ERP) → compare (today vs with Quasar) → cta
 */
const OpenAI = require('openai');

const MODEL = process.env.DEMO_VIDEO_MODEL || process.env.DEMO_AI_MODEL || process.env.QUOTE_AI_MODEL || 'gpt-5.5';
const S = { type: 'string' };
const SCENE_IDS = ['intro', 'today', 'site', 'agent', 'call', 'erp', 'benefits', 'cta'];
const SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['title', 'scenes', 'todayFacts', 'compare', 'chatQuestion', 'callQuestion'],
    properties: {
        title: S,
        scenes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'text'], properties: { id: { type: 'string', enum: SCENE_IDS }, text: S } } },
        todayFacts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['fact', 'impact'], properties: { fact: S, impact: S } } },
        chatQuestion: S,
        callQuestion: S,
        compare: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['topic', 'today', 'withQuasar'], properties: { topic: S, today: S, withQuasar: S } } }
    }
};

const INSTRUCTIONS = `You write the narration of a short screen-share video (200–230 words in total, hard limit 240; an example phone call is also heard) that Solutions Quasar sends to a local business owner who showed interest. The video shows: their current website, then the new website demo Quasar built for them, then their AI receptionist answering a visitor live in the website chat, then the same AI receptionist answering a phone call (an example call plays out loud), then the demo of their business software (ERP with CRM pipeline, calendar, inbox, AI receptionist that answers chat and phone 24/7), then what changes for them (benefits).

ABOUT SOLUTIONS QUASAR (the core message): Quasar builds 100% custom digital systems. It adapts to how each business works; it does not sell premade software full of useless features. The client gets exactly what they need, nothing less, nothing extra, and the system belongs to them.

Voice and tone: warm, confident, consultative, plain spoken English, like a friendly agency founder talking to the owner. Address the owner as "you". Short sentences that sound natural out loud. No hype words (revolutionary, game-changer), no exclamation marks, no emojis, no markdown, numbers written as they are spoken.

Scenes (one entry each, in this order, word budget in brackets):
- intro [12–16]: who it's for and why we made this, by business name.
- today [30–38]: their online presence today, from FACTS ONLY. Start by acknowledging what is good (rating, reviews, booking, mobile…), then 2–3 concrete gaps with the measured numbers (e.g. mobile speed score, seconds until the page shows, no chat, no online booking, few reviews), EACH followed by one short plain sentence on what it costs the business (e.g. "A slow page on a phone means many visitors leave before it even loads." / "Without online booking, someone looking at night calls a competitor in the morning." / "With only one review, new customers have little to go on."). General truths only, no invented statistics. Respectful: never "bad", "outdated", "terrible".
- site [24–30]: the new website: benefits for their customers and for them (fast on mobile, clear services, one clear way to book). Mention what the viewer sees on screen.
- agent [22–28]: introduce the AI receptionist by name (demoHas.aiReceptionistName) while a visitor asks it a question in the chat on screen and it answers live: it knows the business, answers 24/7 by chat and phone, and books appointments. Don't quote its answer (it is live).
- call [8–12]: one sentence leading into the example call that follows (the call itself is heard after your sentence), e.g. "And when someone prefers to call, Harper picks up, day or night. Listen." Use the receptionist's name.
- erp [28–34]: what happens behind the scenes: every request lands in one pipeline, the AI receptionist books into the calendar, conversations in one inbox, less admin and no missed calls.
- benefits [40–50]: what changes for them, while 8 benefit tiles appear on screen (no more missed calls, every request captured and followed up, everything in one place, on every device, data secured, they own it, built 100% for them, bilingual). Say the 3–4 strongest for THIS business in your own words, then the custom-built message: built around how they work, nothing they don't need, and it's theirs. Any extra need (reminders, review requests, quotes…) can be built in — say it as an offer, never as an existing feature.
- cta [14–18]: invite them to a short call to go over it, and that the demo link is theirs to explore.

todayFacts: the same 3 gaps for the screen: fact (≤ 6 words, FACTS ONLY, e.g. "Mobile speed score: 33/100") + impact (≤ 7 words, what it costs, e.g. "Visitors leave before it loads").
compare: 4 rows (topic ≤ 3 words, today ≤ 6 words from FACTS ONLY or "Not available", withQuasar ≤ 6 words).
chatQuestion: a realistic question a customer of THIS business would type in the chat (≤ 12 words, natural, about a real service from demoHas.services, ideally ending with wanting to book or get a quote), e.g. "Do you offer weekly home checks while I'm away? How do I book?".
callQuestion: what a customer says first when calling THIS business (≤ 20 words, spoken style, different from chatQuestion, about a real service, asking for availability), e.g. "Hi, I'm away for the winter. Could someone check on my house every week?".
title: "A new online presence for <business>" or similar, ≤ 8 words.

Google reviews: present the rating as a strength only with 10+ reviews; with fewer, the small number of reviews is a gentle gap ("only 1 review on Google so far"), never "a 5 star rating". Don't list every service in the site scene: name at most 2.
Strict: use only the facts given. If a fact is missing, don't mention it. Never invent numbers, awards, revenue, or results. Never promise rankings or guaranteed results.`;

function factsOf(d, p) {
    const w = p?.website, g = p?.google, ps = p?.pagespeed;
    const f = { business: d.clinicName, industry: d.industry, city: String(d.address || g?.address || '').split(',').slice(-3, -1).join(',').trim() };
    if (w) Object.assign(f, {
        currentWebsite: w.url, websiteReachable: w.reachable, mobileFriendlyLayout: w.mobileFriendly, https: w.https,
        copyrightYear: w.copyrightYear, liveChatOnSite: w.chat, onlineBookingOnSite: w.onlineBooking, usesThirdPartyDirectoryInsteadOfOwnSite: w.directoryPlatform || false,
        socialProfiles: Object.entries(w.socials || {}).filter(([, v]) => v).map(([k]) => k)
    });
    else f.currentWebsite = 'none found';
    if (ps) Object.assign(f, { googleMobileSpeedScore: `${ps.score}/100`, secondsUntilMainContentShowsOnMobile: ps.lcp });
    if (g) Object.assign(f, { googleRating: g.rating, googleReviewCount: g.reviews, googleListingLinksToWebsite: g.hasWebsite });
    f.demoHas = { services: (d.services || []).map(s => s.title).filter(Boolean).slice(0, 6), reviewsShown: (d.reviews || []).length, aiReceptionistName: d.erp?.agentName || 'the AI receptionist' };
    return f;
}

async function writeScript(d, presence) {
    if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY manquant sur le serveur.');
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 50000, maxRetries: 0 });
    const ask = async (input) => JSON.parse((await openai.responses.create({
        model: MODEL, instructions: INSTRUCTIONS, reasoning: { effort: 'low' }, input,
        text: { format: { type: 'json_schema', name: 'video_script', schema: SCHEMA, strict: true } }
    })).output_text || '{}');
    const facts = `FACTS (JSON):\n${JSON.stringify(factsOf(d, presence))}`;
    let s = await ask(facts);
    // Models tend to overshoot: one tightening pass keeps the video around 80 s
    const words = (x) => (x.scenes || []).reduce((n, sc) => n + String(sc.text || '').split(/\s+/).filter(Boolean).length, 0);
    if (words(s) > 245) s = await ask(`${facts}\n\nDRAFT TO SHORTEN (${words(s)} words; rewrite it at 205–225 words, same facts, same scenes, keep the best lines):\n${JSON.stringify(s)}`);
    const byId = Object.fromEntries((s.scenes || []).map(x => [x.id, String(x.text || '').trim()]));
    return {
        title: String(s.title || '').slice(0, 80),
        scenes: SCENE_IDS.map(id => ({ id, text: byId[id] || '' })).filter(x => x.text),
        todayFacts: (s.todayFacts || []).slice(0, 3).map(x => (typeof x === 'string' ? { fact: x.slice(0, 60), impact: '' } : { fact: String(x.fact || '').slice(0, 60), impact: String(x.impact || '').slice(0, 60) })),
        chatQuestion: String(s.chatQuestion || '').slice(0, 120),
        callQuestion: String(s.callQuestion || '').slice(0, 160),
        compare: (s.compare || []).slice(0, 4).map(c => ({ topic: String(c.topic).slice(0, 30), today: String(c.today).slice(0, 50), withQuasar: String(c.withQuasar).slice(0, 50) })),
        facts: factsOf(d, presence)
    };
}

module.exports = { writeScript, SCENE_IDS };
