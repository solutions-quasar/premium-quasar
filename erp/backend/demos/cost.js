/**
 * Real cost of building one demo: every OpenAI call and Google lookup made inside track() is counted.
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
    placesDetails: 25 / 1000       // Place Details Enterprise + Atmosphere (reviews)
};

function empty() { return { calls: 0, input: 0, cached: 0, output: 0, webSearch: 0, placesSearch: 0, placesDetails: 0 }; }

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

function summary(a) {
    const openai = (a.input - a.cached) * PRICE.in + a.cached * PRICE.cached + a.output * PRICE.out + a.webSearch * PRICE.webSearch;
    const google = a.placesSearch * PRICE.placesSearch + a.placesDetails * PRICE.placesDetails;
    return { usd: Math.round((openai + google) * 10000) / 10000, openaiUsd: Math.round(openai * 10000) / 10000, googleUsd: Math.round(google * 10000) / 10000, ...a };
}

module.exports = { track, addResponse, addGoogle, PRICE };
