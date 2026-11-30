/**
 * Real cost of building one demo or one video: every OpenAI call, Google lookup, text-to-speech character and
 * second on the render server (videos) made inside track() is counted.
 *   const { result, cost } = await track(() => buildDraftDemo(lead));   cost = { usd, openai: {...}, google: {...} }
 * Prices in USD (Nov 2026, standard tier): override with DEMO_PRICE_IN / DEMO_PRICE_OUT / DEMO_PRICE_CACHED (per 1M tokens).
 */
const { AsyncLocalStorage } = require('async_hooks');
const als = new AsyncLocalStorage();

const num = (v, fb) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : fb);
const PRICE = {
    // gpt-5.5: $5 in, $0.50 cached in, $30 out per 1M tokens (reasoning tokens are billed as output)
    in: num(process.env.DEMO_PRICE_IN, 5) / 1e6,
    cached: num(process.env.DEMO_PRICE_CACHED, 0.5) / 1e6,
    out: num(process.env.DEMO_PRICE_OUT, 30) / 1e6,
    webSearch: 10 / 1000,          // per web search call (search content tokens are in the input tokens)
    placesSearch: 35 / 1000,       // Places Text Search Enterprise (rating fields)
    placesDetails: 25 / 1000,      // Place Details Enterprise + Atmosphere (reviews)
    // Videos: Telnyx text-to-speech, Ultra voices ($0.032 per 1,000 characters on telnyx.com/pricing/text-to-speech)
    ttsChar: num(process.env.DEMO_PRICE_TTS_PER_1K, 0.032) / 1000,
    // Videos: the render server (Cloud Functions 2nd gen = Cloud Run, Montréal = tier 1, request-based billing)
    vcpuSecond: num(process.env.DEMO_PRICE_VCPU_SECOND, 0.000024),
    gibSecond: num(process.env.DEMO_PRICE_GIB_SECOND, 0.0000025)
};

function empty() { return { calls: 0, input: 0, cached: 0, output: 0, webSearch: 0, placesSearch: 0, placesDetails: 0, ttsChars: 0, serverSeconds: 0, vcpu: 0, gib: 0 }; }

/** Runs fn and returns { result, cost }; on error the error carries .cost too. */
async function track(fn) {
    const acc = empty();
    try {
        const result = await als.run(acc, fn);
        return { result, cost: summary(acc) };
    } catch (e) { e.cost = summary(acc); throw e; }
}

/** After a Responses API call: adds its tokens (and web searches) to the demo being built. */
function addResponse(r) {
    const acc = als.getStore();
    if (!acc || !r) return r;
    const u = r.usage || {};
    acc.calls++;
    acc.input += u.input_tokens || 0;
    acc.cached += u.input_tokens_details?.cached_tokens || 0;
    acc.output += u.output_tokens || 0;
    acc.webSearch += (r.output || []).filter(x => x?.type === 'web_search_call').length;
    return r;
}
function addGoogle(kind) { const acc = als.getStore(); if (acc && kind in acc) acc[kind]++; }
/** Text sent to the text-to-speech (videos), in characters. */
function addTts(chars) { const acc = als.getStore(); if (acc) acc.ttsChars += Math.max(0, Number(chars) || 0); }
/** Time on the render server (videos): seconds on a machine of vcpu CPUs and gib GiB of memory. */
function addServer(seconds, vcpu, gib) { const acc = als.getStore(); if (acc) { acc.serverSeconds += Math.max(0, seconds); acc.vcpu = vcpu; acc.gib = gib; } }

function summary(a) {
    const openai = (a.input - a.cached) * PRICE.in + a.cached * PRICE.cached + a.output * PRICE.out + a.webSearch * PRICE.webSearch;
    const google = a.placesSearch * PRICE.placesSearch + a.placesDetails * PRICE.placesDetails;
    const tts = a.ttsChars * PRICE.ttsChar;
    const server = a.serverSeconds * (a.vcpu * PRICE.vcpuSecond + a.gib * PRICE.gibSecond);
    const r4 = (x) => Math.round(x * 10000) / 10000;
    return { usd: r4(openai + google + tts + server), openaiUsd: r4(openai), googleUsd: r4(google), ttsUsd: r4(tts), serverUsd: r4(server), ...a };
}

module.exports = { track, addResponse, addGoogle, addTts, addServer, PRICE };
