/**
 * Extra context from Perplexity (never a number, never a score). Every item needs a source URL; our code opens that page
 * and keeps the item only when the page carries the proof AND belongs to the right business. Anything else is dropped.
 */
const axios = require('axios');
const { norm, phone10, hostOf, sameSite, hostStatus, str } = require('./util');
const svc = require('../perplexity-agent-service');

const S = { type: 'string' };
const obj = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const SCHEMA = obj({
    decisionMaker: obj({ name: S, role: S, url: S }),
    facts: { type: 'array', items: obj({ text: S, quote: S, url: S }) },
    profiles: { type: 'array', items: obj({ name: S, url: S }) }
});
const toText = (html) => String(html || '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;|&#8217;/g, "'");
async function readPage(url) {
    let u = url;
    for (let i = 0; i < 4; i++) { // redirects followed by hand: each hop must be public
        if (await hostStatus(u) !== 'ok') return '';
        const r = await axios.get(u, { timeout: 10000, maxRedirects: 0, maxContentLength: 3e6, responseType: 'text', validateStatus: s => s < 400, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36' } });
        if (r.status >= 300 && r.headers.location) { u = new URL(r.headers.location, u).href; continue; }
        return toText(r.data);
    }
    return '';
}
/** The page is about this business: its own site, or its phone, or its name with its city. */
function aboutBusiness(url, text, lead, siteUrl) {
    if (siteUrl && sameSite(url, siteUrl)) return true;
    const p = phone10(lead.phone);
    if (p && (text.match(/\(?\d{3}\)?[\s.\-]{0,2}\d{3}[\s.\-]?\d{4}/g) || []).some(x => phone10(x) === p)) return true;
    const t = ` ${norm(text)} `, name = norm(lead.business_name), city = norm(String(lead.city || '').split(',')[0]);
    return !!name && !!city && t.includes(` ${name} `) && t.includes(` ${city} `);
}
/** Keeps only what the pages prove. page(url) → text of the page. */
async function verify(o, lead, siteUrl, page) {
    const cache = {};
    const read = (u) => cache[u] ||= Promise.resolve(page(u)).catch(() => '');
    const proof = async (url, needle) => {
        if (!/^https?:\/\//.test(url || '')) return false;
        const t = await read(url);
        return !!t && aboutBusiness(url, t, lead, siteUrl) && (!needle || ` ${norm(t)} `.includes(` ${norm(needle)} `));
    };
    const rawF = (o.facts || []).slice(0, 5), rawP = (o.profiles || []).slice(0, 6);
    const facts = (await Promise.all(rawF.map(async f => norm(f.quote).length > 8 && await proof(f.url, f.quote) ? { text: str(f.text, 240), quote: str(f.quote, 240), url: f.url } : null))).filter(Boolean);
    const profiles = (await Promise.all(rawP.map(async p => !(siteUrl && sameSite(p.url, siteUrl)) && await proof(p.url) ? { name: str(p.name, 60) || hostOf(p.url), url: p.url } : null))).filter(Boolean);
    const dm = o.decisionMaker || {};
    const decisionMaker = norm(dm.name).split(' ').length >= 2 && await proof(dm.url, dm.name) ? { name: str(dm.name, 80), role: str(dm.role, 80), url: dm.url, confirmed: false } : null;
    return { facts, profiles, decisionMaker, rejected: rawF.length + rawP.length + (dm.name ? 1 : 0) - facts.length - profiles.length - (decisionMaker ? 1 : 0) };
}
async function webContext(lead, { siteUrl, lang }) {
    // Off until the account has paid credits (AUDIT_PERPLEXITY=1 turns it on)
    if (process.env.AUDIT_PERPLEXITY !== '1' || !svc.isConfigured()) return { off: true, facts: [], profiles: [], decisionMaker: null };
    let o, timer;
    try {
        const r = await Promise.race([svc.runAgent({
            preset: 'low', tools: [{ type: 'web_search' }],
            instructions: `Research one local business. Reply only with the JSON. Every item needs the exact URL of the page that says it and, for facts, a short exact quote copied from that page. Leave empty when not found; never guess. No ratings, rankings, traffic, revenue or other statistics. facts: services, years in business, areas served, news, team (max 5, text in ${lang === 'fr' ? 'French' : 'English'}). profiles: directory or social pages of this business (max 6). decisionMaker: owner, founder or manager.`,
            input: `Business: ${lead.business_name}\nCity: ${lead.city || ''} ${lead.state || ''}\nAddress: ${lead.address || ''}\nPhone: ${lead.phone || ''}\nWebsite: ${siteUrl || 'none'}`,
            response_format: { type: 'json_schema', json_schema: { name: 'context', schema: SCHEMA } }
        }), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), 75000); })]);
        o = JSON.parse(String(r.output_text).replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
    } catch (e) { return { error: str(e.message, 200), facts: [], profiles: [], decisionMaker: null }; }
    finally { clearTimeout(timer); }
    return verify(o, lead, siteUrl, readPage);
}
module.exports = { webContext, verify, aboutBusiness, readPage };
