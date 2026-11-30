/**
 * Qualification of a prospect for a client campaign: visits its website (home + careers/about/contact),
 * finds a public email, looks for the campaign's buying signals, then gives a 0–100 fit score.
 * Generic: each campaign brings its own keywords (HR, accounting, IT services…).
 */
const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SUBPAGES = /(careers?|jobs?|join|hiring|employment|team|about|contact)/i;
const BAD_EMAIL_DOMAINS = ['sentry.io', 'wixpress.com', 'wixsite.com', 'example.com', 'domain.com', 'email.com', 'yourdomain.com', 'w3.org', 'schema.org', 'googleapis.com', 'godaddy.com', 'squarespace.com', 'wordpress.com', 'mysite.com'];
const ROLE_PREFIX = /^(info|contact|hello|office|admin|team|support|sales|inquiries|enquiries|service|mail|frontdesk|reception|hr|jobs|careers)@/;
const NOREPLY = /^(no-?reply|donotreply|privacy|abuse|webmaster|postmaster|billing|accounts?|ar|ap)@/;

async function fetchPage(url, timeout = 8000) {
    const r = await axios.get(url, {
        timeout, maxRedirects: 4, maxContentLength: 1.5 * 1024 * 1024, responseType: 'text',
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' },
        validateStatus: s => s >= 200 && s < 400
    });
    return { html: typeof r.data === 'string' ? r.data : '', finalUrl: r.request?.res?.responseUrl || url };
}

function visibleText(html) {
    return String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'")
        .replace(/\s+/g, ' ').trim();
}

function extractEmails(html, siteHost) {
    const mailto = [...String(html).matchAll(/href=["']mailto:([^"'?\s]+)/gi)].map(m => decodeURIComponent(m[1]));
    const raw = String(html).match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g) || [];
    const all = [...new Set([...mailto, ...raw].map(e => e.toLowerCase().trim()))].filter(e => {
        const domain = e.split('@')[1] || '';
        if (/\.(png|jpe?g|gif|svg|webp|css|js)$/.test(e)) return false;
        if (/^[a-f0-9]{16,}@/.test(e) || e.startsWith('example@') || e.startsWith('test@')) return false;
        if (NOREPLY.test(e)) return false;
        return domain && !BAD_EMAIL_DOMAINS.some(d => domain === d || domain.endsWith('.' + d));
    });
    const host = String(siteHost || '').replace(/^www\./, '');
    // Prefer: a person at the company's own domain > a role inbox at its domain > anything else
    const rank = (e) => {
        const d = e.split('@')[1];
        const own = host && (d === host || host.endsWith('.' + d) || d.endsWith('.' + host));
        return (own ? 0 : 2) + (ROLE_PREFIX.test(e) ? 1 : 0);
    };
    return all.sort((a, b) => rank(a) - rank(b));
}

/** First name guessed from a personal address (john@, john.smith@) — only when it looks like a real name. */
function firstNameFromEmail(email) {
    const local = String(email || '').split('@')[0];
    if (ROLE_PREFIX.test(email) || !local) return '';
    const first = local.split(/[._-]/)[0];
    if (!/^[a-z]{3,12}$/i.test(first)) return '';
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

function findSubpages(html, base) {
    const out = [];
    const re = /href=["']([^"'#]+)["'][^>]*>([\s\S]{0,80}?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) && out.length < 12) {
        const href = m[1], label = visibleText(m[2]);
        if (!SUBPAGES.test(href) && !SUBPAGES.test(label)) continue;
        try {
            const u = new URL(href, base);
            if (u.origin === new URL(base).origin && !out.includes(u.href)) out.push(u.href);
        } catch (_) { }
    }
    // careers/jobs first: they carry the strongest signal
    return out.sort((a, b) => (/(career|job|hiring|employ|join)/i.test(b) ? 1 : 0) - (/(career|job|hiring|employ|join)/i.test(a) ? 1 : 0)).slice(0, 3);
}

/**
 * @param {object} p           prospect (website, reviews, rating…)
 * @param {object} rules       campaign.qualification
 * @param {object} targeting   campaign.targeting
 * @returns {{ score, signals[], emails[], email, firstName, siteText, state, reason }}
 */
async function qualify(p, rules = {}, targeting = {}, { fetcher = fetchPage } = {}) {
    const signals = [];
    let score = 35;
    let html = '', siteText = '', emails = [];

    const reviews = Number(p.reviews || 0);
    if (targeting.minReviews && reviews < targeting.minReviews) return { score: 0, signals: ['too_small'], emails: [], email: '', firstName: '', siteText: '', state: 'disqualified', reason: `Moins de ${targeting.minReviews} avis Google` };
    if (targeting.maxReviews && reviews > targeting.maxReviews) return { score: 0, signals: ['too_big'], emails: [], email: '', firstName: '', siteText: '', state: 'disqualified', reason: 'Trop grande (chaîne / grande entreprise)' };

    if (p.website) {
        score += 10; signals.push('website');
        try {
            let url = /^https?:\/\//i.test(p.website) ? p.website : `https://${p.website}`;
            const home = await fetcher(url);
            html = home.html; url = home.finalUrl || url;
            const host = (() => { try { return new URL(url).hostname; } catch (_) { return ''; } })();
            const subs = findSubpages(html, url);
            const pages = await Promise.all(subs.map(s => fetcher(s, 6000).then(r => r.html).catch(() => '')));
            html += '\n' + pages.join('\n');
            emails = extractEmails(html, host);
            siteText = visibleText(html).slice(0, 4000);
            if (subs.some(s => /(career|job|hiring|employ|join)/i.test(s))) { score += 12; signals.push('careers_page'); }
        } catch (e) {
            signals.push('site_unreachable');
            score -= 10;
        }
    } else if (targeting.requireWebsite) {
        return { score: 0, signals: ['no_website'], emails: [], email: '', firstName: '', siteText: '', state: 'disqualified', reason: 'Pas de site web' };
    }

    const lower = (siteText + ' ' + html.slice(0, 200000)).toLowerCase();
    const pos = (rules.positiveKeywords || []).filter(k => k && lower.includes(k.toLowerCase()));
    const neg = (rules.negativeKeywords || []).filter(k => k && lower.includes(k.toLowerCase()));
    if (pos.length) { score += Math.min(25, pos.length * 6); signals.push(...pos.slice(0, 6).map(k => `+${k}`)); }
    if (neg.length) { score -= Math.min(40, neg.length * 20); signals.push(...neg.slice(0, 4).map(k => `-${k}`)); }

    if (reviews >= 40) { score += 8; signals.push('established'); }
    else if (reviews >= 15) { score += 4; }
    if (Number(p.rating || 0) >= 4.5) { score += 3; }

    const email = emails[0] || '';
    if (email) { score += ROLE_PREFIX.test(email) ? 8 : 15; signals.push(ROLE_PREFIX.test(email) ? 'role_email' : 'personal_email'); }
    score = Math.max(0, Math.min(100, Math.round(score)));

    let state = 'qualified', reason = '';
    if (!email && rules.requireEmail !== false) { state = 'no_email'; reason = 'Aucun courriel public trouvé (à appeler)'; }
    else if (score < (rules.minScore ?? 55)) { state = 'disqualified'; reason = `Score ${score} < ${rules.minScore ?? 55}`; }
    return { score, signals, emails: emails.slice(0, 5), email, firstName: firstNameFromEmail(email), siteText: siteText.slice(0, 1500), state, reason };
}

module.exports = { qualify, extractEmails, firstNameFromEmail, findSubpages, visibleText, fetchPage };
