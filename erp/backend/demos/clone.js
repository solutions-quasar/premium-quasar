/**
 * Demo copied from an industry master (no AI, no Google: ~0 $ and a few seconds).
 * Only the business changes: name, phone, email, address, city, language, logo and main colour. Everything else
 * (pages, sections, texts, services, sample reviews marked "Simulated review", design) comes from the master.
 * The business's home page is read once (no inner pages) for what the spreadsheet does not give.
 * Masters: 'funeral' = /demo/verticals/funeral-preset.js, 'plumber' = /demo/verticals/plumber-preset.js (same files as
 * the ERP and the demo site). The plumber master also carries the ERP demo data (demo.erp), so no AI step at all.
 */
const MASTERS = {
    // Same words as FUNERAL_RX in /demo/verticals/funeral-preset.js (which the AI path applies anyway)
    funeral: { label: 'Résidence funéraire', match: (x) => /fun[ée]r|funeral|mortuar|crémat|cremat|thanato|embaum|embalm|cemet|cimeti|obituar|nécrolog|necrolog|funeraria|memorial home/i.test(x) },
    // Same words as PLUMBER_RX in /demo/verticals/plumber-preset.js
    plumber: { label: 'Plombier', match: (x) => /plomb|plumb|plomer|fontaner|d[ée]bouch|drain cleaning|water heater|chauffe-eau/i.test(x) }
};

/**
 * The name shown on the demo: registry lists give "RÉSIDENCE FUNÉRAIRE JEAN FLEURY & FILS LTÉE", the site must say
 * "Résidence funéraire Jean Fleury & Fils". All-caps names are put in title case; legal suffixes (Ltée, Inc., LLC…)
 * are dropped. Names already written in mixed case keep their case.
 */
const LEGAL = /[\s,]+(lt[ée]e|limit[ée]e|ltd\.?|limited|inc\.?|incorporated|incorpor[ée]e|llc|l\.l\.c\.|corp\.?|corporation|enr\.?|s\.?e\.?n\.?c\.?(r\.?l\.?)?)$/i;
const SMALL = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'à', 'au', 'aux', 'en', 'sur', 'of', 'and', 'the', 'y', 'del', 'los', 'las']);
function displayName(raw) {
    let n = String(raw || '').replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 2 && LEGAL.test(n) && n.replace(LEGAL, '').trim().length >= 3; i++) n = n.replace(LEGAL, '').replace(/[\s,]+$/, '').trim();
    const letters = n.replace(/[^\p{L}]/gu, '');
    if (letters.length < 4 || letters !== letters.toUpperCase()) return n;
    const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
    return n.toLowerCase().split(' ').map((w, i) => {
        if (/^(\p{L}\.)+\p{L}?\.?$/u.test(w)) return w.toUpperCase();                  // J.B. / A.L.
        if (i && SMALL.has(w)) return w;
        if (i && /^fun[ée]raires?$/.test(w)) return w;                                  // Résidence funéraire …
        return w.split('-').map(p => p.replace(/^([dl]['’])?(\p{L})/u, (m, a, b) => (a ? (i ? a : cap(a)) : '') + b.toUpperCase())).join('-');
    }).join(' ');
}

/** The master for a lead, from its industry / category / name; null = none (AI generation). */
function masterFor(lead) {
    const text = [lead.category, lead.industry, lead.business_name, lead.company].filter(Boolean).join(' ');
    return Object.keys(MASTERS).find(k => MASTERS[k].match(text)) || null;
}

// ---------- branding from the home page ----------
const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
function hsl(h) {
    const [r, g, b] = rgb(h), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    const s = mx === mn ? 0 : (l > .5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn));
    return { s, l };
}
const HEX = /^#[0-9a-f]{6}$/i;
const norm = (c) => { c = String(c || '').trim().toLowerCase(); if (/^#[0-9a-f]{3}$/.test(c)) c = '#' + c.slice(1).split('').map(x => x + x).join(''); return HEX.test(c) ? c : ''; };
/** Brand colour: the theme colour, else the most used colour of the page that is a real colour (not grey, not near white / black). */
// Greys of website frameworks (Tailwind slate / gray…): never a brand colour
// …and default colours of site builders (WordPress palette, Tailwind, Bootstrap, Wix, funeral-home platforms seen on
// unrelated businesses' sites): taking one would give the demo the platform's colour, not the brand's
const PLATFORM = new Set(['#0f172a', '#1e293b', '#334155', '#475569', '#64748b', '#111827', '#1f2937', '#374151', '#4b5563', '#6b7280', '#212529', '#343a40', '#495057', '#6c757d',
    '#00d084', '#0693e3', '#8ed1fc', '#abb8c3', '#cf2e2e', '#ff6900', '#fcb900', '#7bdcb5', '#9b51e0', '#f78da7', '#32373c', '#7dd3fc', '#0ea5e9', '#3b82f6', '#2563eb',
    '#0d6efd', '#007bff', '#337ab7', '#23527c', '#116dff', '#116600', '#3b8cc4', '#003399', '#224411', '#0073aa', '#21759b']);
function brandColor(themeColor, counts) {
    const ok = (c) => { const { s, l } = hsl(c); return !PLATFORM.has(c) && s > .22 && l > .12 && l < .78; };
    const t = norm(themeColor);
    if (t && ok(t)) return t.toUpperCase();
    // A colour used only once or twice is a detail, not the brand: then the master's colour stays
    const best = Object.entries(counts || {}).map(([c, n]) => [norm(c), n]).filter(([c, n]) => c && n >= 3 && ok(c)).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0].toUpperCase() : '';
}
const prettyPhone = (p) => { const d = String(p || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : String(p || '').trim(); };
/** The logo: an image marked "logo" (svg/png first), else the apple-touch-icon (square, usually the brand mark). */
function brandLogo(x) {
    const logos = (x.logos || []).filter(u => !/sprite|placeholder|loading/i.test(u));
    const best = logos.find(u => /\.(svg|png|webp)(\?|$)/i.test(u)) || logos[0];
    if (best) return best;
    if (x.headerLogo) return x.headerLogo;
    return (x.icons || []).find(u => /apple-touch/i.test(u)) || '';
}
/** An <img> inside an element whose class / id says "logo" or "brand", else the first image of the <header>. */
function headerLogo(html, base) {
    const src = (tag) => { const m = tag.match(/\s(?:src|data-src)\s*=\s*["']([^"']+)["']/i); try { return m ? new URL(m[1], base).toString() : ''; } catch (_) { return ''; } };
    const box = html.match(/<(?:a|div|span|figure|h1)\b[^>]*(?:class|id)\s*=\s*["'][^"']*(?:logo|brand)[^"']*["'][^>]*>(?:\s|<(?!img\b)[^>]*>){0,6}\s*(<img\b[^>]*>)/i);
    if (box) return src(box[1]);
    const header = (html.match(/<header\b[\s\S]*?<\/header>/i) || [])[0] || '';
    const img = header.match(/<img\b[^>]*>/i);
    return img ? src(img[0]) : '';
}
/** Phone numbers written as text (many sites have no tel: link). */
function textPhone(text) {
    const m = String(text || '').match(/(?:\+?1[\s.-]?)?\(?\b([2-9]\d{2})\)?[\s.-]?(\d{3})[\s.-](\d{4})\b/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}
function addressFromJsonLd(blocks) {
    for (const b of blocks || []) {
        try {
            const stack = [JSON.parse(b)];
            while (stack.length) {
                const o = stack.pop();
                if (!o || typeof o !== 'object') continue;
                if (Array.isArray(o)) { stack.push(...o); continue; }
                const a = o.address;
                if (a && typeof a === 'object' && (a.streetAddress || a.addressLocality)) return [a.streetAddress, a.addressLocality, [a.addressRegion, a.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
                Object.values(o).forEach(v => v && typeof v === 'object' && stack.push(v));
            }
        } catch (_) { }
    }
    return '';
}
const FR_NAME = /\b(maison|salon|résidence|residence funéraire|coopérative|cooperative funéraire|funéraire|et fils|frères)\b/i;

async function readHome(url) {
    const { _fetchPage: fetchPage, _extract: extract } = require('./index');
    let page;
    try { page = await fetchPage(url, { timeoutMs: 8000, maxBytes: 900_000 }); }
    catch (e) {
        // A site that only answers with (or without) "www."
        const u = new URL(url);
        u.hostname = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`;
        try { page = await fetchPage(u.toString(), { timeoutMs: 8000, maxBytes: 900_000 }); } catch (_) { throw e; }
    }
    const x = extract(page.html, page.url);
    x.headerLogo = headerLogo(page.html, page.url);
    x.textPhone = textPhone(x.text);
    x.htmlLang = ((page.html.match(/<html\b[^>]*\blang\s*=\s*["']?([a-z]{2})/i) || [])[1] || '').toLowerCase();
    x.url = page.url;
    return x;
}

/** The demo of a lead copied from a master. Returns { demo, notes }. Nothing saved here. */
async function cloneFromMaster(lead, master = 'funeral') {
    if (!MASTERS[master]) throw new Error(`Modèle inconnu : ${master}`);
    const { resolveLeadCountry } = require('../sms-sequence-service');
    const notes = [`Copie du modèle « ${MASTERS[master].label} » (sans IA) : textes, services, avis simulés et prix d’exemple à ajuster.`];
    const name = displayName(lead.business_name || lead.company || lead.name || '');
    const cities = String(lead.city || '').split(/\s*[\/;|]\s*/).map(s => s.trim()).filter(Boolean);
    if (cities.length > 1) notes.push(`Plusieurs villes : ${cities.join(', ')}. La démo affiche ${cities[0]}.`);
    const region = String(lead.state || lead.province || '').trim();
    let us = resolveLeadCountry(lead) === 'US';

    let site = null;
    if (lead.website) {
        try { site = await readHome(/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`); }
        catch (e) { notes.push(`Site non lu (${e.message}) : couleurs et logo du modèle.`); }
    } else notes.push('Pas de site web : couleurs du modèle, nom en texte à la place du logo.');

    const phone = prettyPhone(String(lead.phone || lead.phone_number || '').trim() || site?.phones?.[0] || site?.textPhone || '');
    const email = String(lead.email || lead.public_email || '').trim() || (site?.emails || []).find(e => !/example|sentry|wix|wordpress/i.test(e)) || '';
    const street = String(lead.street_address || '').trim();
    const address = String(lead.address || '').trim() && !/\//.test(lead.address) ? lead.address
        : addressFromJsonLd(site?.jsonLd) || [street, cities[0], [region, lead.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    // A Canadian address (province + postal code) read on the business's own site wins over a guess from the phone
    if (us && /\b(QC|ON|NB|NS|PE|NL|MB|SK|AB|BC|YT|NT|NU)\b\s+[A-Z]\d[A-Z]\s?\d[A-Z]\d/i.test(address)) {
        us = false;
        notes.push('Adresse canadienne trouvée sur le site : démo en version canadienne (CAD, français).');
    }
    const color = site ? brandColor(site.themeColor, site.colors) : '';
    // Social networks linked from the home page (footer icons)
    const social = {};
    for (const [k, rx] of [['facebook', /facebook\.com\/(?!sharer|share|dialog|plugins|tr\b)[\w.-]+/i], ['instagram', /instagram\.com\/(?!p\/|explore)[\w.-]+/i], ['linkedin', /linkedin\.com\/(company|in)\/[\w.-]+/i], ['youtube', /youtube\.com\/(@|channel\/|c\/|user\/)[\w.-]+/i], ['tiktok', /tiktok\.com\/@[\w.-]+/i]]) {
        const u = (site?.links || []).find(l => rx.test(l) && /^https:\/\//.test(l));
        if (u) social[k] = u.split('?')[0];
    }
    const logo = site ? brandLogo(site) : '';
    if (site && !logo) notes.push('Logo introuvable sur le site : nom en texte, à ajouter à la main.');
    if (!phone) notes.push('Téléphone introuvable : à ajouter.');
    // Opens in French when the business is francophone (its site, or its name)
    const fr = !us && (site?.htmlLang === 'fr' || FR_NAME.test(name) || /^(qc|québec|quebec)$/i.test(region));

    const { _uniqueSlug: uniqueSlug } = require('./index');
    const base = {
        clinicName: name || site?.title || 'Démo', lang: fr ? 'fr' : 'en', lang2: us ? 'es' : 'fr',
        websiteUrl: site?.url || lead.website || '', phone, email, address,
        ...(logo ? { logoUrl: logo } : {}), ...(color ? { primaryColor: color } : {}), ...(Object.keys(social).length ? { social } : {}),
        slug: await uniqueSlug(name || 'demo'), masterKey: master
    };
    let demo;
    if (master === 'funeral') {
        const { applyVertical } = require('./verticals');
        demo = await applyVertical({ ...base, industry: us ? 'funeral home' : 'résidence funéraire' });
    } else if (master === 'plumber') {
        const { applyPlumber } = require('./verticals');
        demo = await applyPlumber({ ...base, industry: fr ? 'plombier' : 'plumber' });
    }
    return { demo, notes };
}

module.exports = { cloneFromMaster, masterFor, displayName, MASTERS, _brandColor: brandColor, _brandLogo: brandLogo, _addressFromJsonLd: addressFromJsonLd };
