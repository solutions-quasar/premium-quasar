/**
 * The business's public email, found in Google results (Serper): its official Facebook page, its own website,
 * directories. Only an address actually visible in a result's title or snippet is kept, never one built or
 * guessed by an AI, and each comes with the page it was seen on.
 *
 * Canadian law (CASL) allows prospecting an address the business published itself (website or official page)
 * without a "no solicitation" notice; a directory listing does not count. Hence source_type.
 */
const axios = require('axios');

const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9.-]+\.[a-z]{2,}/gi;
const JUNK = /(example|exemple|domain|email|sentry|wixpress|godaddy|yourcompany|yoursite|test)\.|\.(png|jpe?g|gif|webp|svg)$|^(noreply|no-reply|donotreply|privacy|abuse|webmaster|propriete\.intellectuelle)@|^(jane|john)\.?doe@|^(your|votre)\.?(name|nom|email|courriel)@/i;
// Public bodies' addresses are never the business's own (unless it is the business's own domain)
const PUBLIC_BODY = /\.(gouv\.qc\.ca|gc\.ca|gov|gov\.[a-z]{2}|gouv\.fr)$|@(canada|quebec|ontario)\.ca$/i;
const NO_SOLICIT = /no solicit|do not solicit|unsolicited|aucune sollicitation|pas de sollicitation|ne pas solliciter/i;

const hostOf = (u) => { try { return new URL(/^https?:\/\//.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase(); } catch (_) { return ''; } };
const words = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !['inc', 'llc', 'ltd', 'the', 'and', 'les', 'des'].includes(w));

/** Does this result look like the business itself (most of its name in the title)? */
function aboutBusiness(title, businessName) {
    const want = words(businessName);
    if (!want.length) return false;
    const have = new Set(words(title));
    return want.filter(w => have.has(w)).length / want.length >= 0.6;
}

function classify(url, siteHost, title, businessName) {
    const h = hostOf(url);
    if (siteHost && (h === siteHost || h.endsWith(`.${siteHost}`))) return 'website';
    if (/(^|\.)facebook\.com$/.test(h)) return aboutBusiness(title, businessName) ? 'facebook' : 'other';
    return 'directory';
}

const RANK = { website: 0, facebook: 1, directory: 2, other: 3 };

/** Picks the best address among Google results (pure: exported for tests). */
function pickEmail(results, { businessName, websiteUrl }) {
    const siteHost = hostOf(websiteUrl || '');
    const found = [];
    for (const r of results) {
        const text = `${r.title || ''} ${r.snippet || ''}`;
        const emails = (text.match(EMAIL_RE) || []).map(e => e.toLowerCase().replace(/\.$/, '')).filter(e => !JUNK.test(e));
        for (const email of new Set(emails)) {
            const type = classify(r.link || '', siteHost, r.title, businessName);
            const sameDomain = Boolean(siteHost) && (email.endsWith(`@${siteHost}`) || email.split('@')[1].endsWith(`.${siteHost}`));
            // a directory entry must still be about this business (its name in the title, or its own domain)
            if (type !== 'website' && type !== 'facebook' && !sameDomain && !aboutBusiness(r.title, businessName)) continue;
            if (!sameDomain && PUBLIC_BODY.test(email)) continue;
            found.push({ email, source_type: type, source_url: r.link || null, sameDomain, no_solicitation_notice: NO_SOLICIT.test(text) });
        }
    }
    if (!found.length) return null;
    found.sort((a, b) => (RANK[a.source_type] - RANK[b.source_type]) || (b.sameDomain - a.sameDomain));
    const best = found[0];
    // the same address published by the business itself elsewhere in the results wins its source
    const own = found.find(f => f.email === best.email && (f.source_type === 'website' || f.source_type === 'facebook'));
    return { ...(own || best), alternatives: [...new Set(found.map(f => f.email))].filter(e => e !== best.email).slice(0, 3) };
}

async function search(q, gl) {
    const { data } = await axios.post('https://google.serper.dev/search', { q, gl, num: 10 }, {
        headers: { 'X-API-KEY': process.env.SERPER_API_KEY, 'Content-Type': 'application/json' }, timeout: 20000
    });
    const kg = data.knowledgeGraph;
    const kgRow = kg ? [{ title: kg.title || '', snippet: JSON.stringify(kg.attributes || {}) + ' ' + (kg.description || ''), link: kg.website || '' }] : [];
    return [...kgRow, ...(data.organic || [])];
}

async function findPublicEmail({ businessName, city = '', provinceState = '', websiteUrl = '', facebookUrl = '', country = 'US' }) {
    if (!String(businessName || '').trim()) return { success: false, reason: 'NO_BUSINESS_NAME' };
    if (!process.env.SERPER_API_KEY) return { success: false, reason: 'SERPER_API_KEY manquant' };
    const name = String(businessName).trim().replace(/"/g, '');
    const where = [city, provinceState].filter(Boolean).join(' ');
    const gl = /^ca/i.test(country) ? 'ca' : 'us';
    const siteHost = hostOf(websiteUrl || '');

    // Google does not index the contact section of Facebook pages: this search finds the official page
    // (to check by hand) and sometimes an address in a post.
    const queries = [
        `site:facebook.com "${name}" ${where}`,
        `"${name}" ${where} email`,
        ...(siteHost ? [`"@${siteHost}"`] : [])
    ];
    const results = [];
    for (const q of queries) {
        try { results.push(...await search(q, gl)); } catch (e) { console.warn('[PublicEmail] search failed:', e.response?.status || e.message); }
        const hit = pickEmail(results, { businessName: name, websiteUrl });
        if (hit && (hit.source_type === 'website' || hit.source_type === 'facebook')) break; // good enough, save searches
    }
    const fbPage = facebookUrl || facebookPageOf(results, name);
    const best = pickEmail(results, { businessName: name, websiteUrl });
    if (!best) return { success: true, found: false, facebookUrl: fbPage, searched: queries.length };
    return { success: true, found: true, verified: true, confidence: best.sameDomain ? 'high' : 'medium', facebookUrl: fbPage, ...best };
}

/** The business's own Facebook page (root URL) among the results, if any. */
function facebookPageOf(results, businessName) {
    for (const r of results) {
        const m = String(r.link || '').match(/^https?:\/\/(?:www\.|m\.)?facebook\.com\/([A-Za-z0-9.\-]+)\/?/);
        if (m && !['pages', 'groups', 'events', 'people', 'watch', 'profile.php', 'share', 'p'].includes(m[1]) && aboutBusiness(r.title, businessName)) {
            return `https://www.facebook.com/${m[1]}/`;
        }
    }
    return null;
}

module.exports = { findPublicEmail, pickEmail, facebookPageOf };
