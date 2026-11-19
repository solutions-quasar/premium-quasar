// Demo website template — renders a `demos` record (ERP › Démos Web)
// URLs: /d/<slug>  or  /demo/?id=<id>   (+ ?lang=fr|en)
import { db } from '../erp/js/firebase-config.js';
import { mountAgent } from '/demo/agent-chat.js?v=4';
import { mountVoice } from '/demo/voice-call.js?v=7';
import { mountQuasarCta } from '/demo/quasar-cta.js?v=2';
import { doc, getDoc, collection, addDoc, serverTimestamp, query, where, limit, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const params = new URLSearchParams(location.search);
// Exported site (ERP › Exporter): the client's own website. Data from /site.json, one design, no demo tools
// (no design switcher, no Quasar invitation, no demo AI agent, no visit tracking); the form opens an email.
const EXPORT = window.QUASAR_SITE || null;
// Language: ?lang=…, else the business's language (English unless clearly francophone)
const URL_LANG = ['fr', 'en'].includes(params.get('lang')) ? params.get('lang') : null;
let LANG = URL_LANG || 'en';
const demoLang = (d) => (d.lang === 'fr' || d.lang === 'en' ? d.lang : (d.erp?.lang === 'fr' || /(QC|Québec|Quebec)/i.test(d.address || '') ? 'fr' : 'en'));

const TT = {
    fr: {
        services: 'Services', about: 'À propos', gallery: 'Galerie', reviews: 'Avis', contact: 'Contact',
        call: 'Appeler', write: 'Écrire', seeServices: 'Voir nos services', request: 'Faire une demande', menu: 'Menu',
        svcEyebrow: 'Nos services', svcTitle: 'Ce que nous faisons pour vous', svcSub: 'Un service attentionné, du premier appel jusqu\'au résultat.', more: 'En savoir plus',
        aboutEyebrow: 'À propos', aboutTitle: (n) => `Pourquoi choisir ${n}`,
        galEyebrow: 'Galerie', galTitle: 'En images',
        revEyebrow: 'Témoignages', revTitle: 'Ce que disent nos clients', reviewsN: (n) => `${n} avis`,
        ctaTitle: 'Prêt à passer à l\'action ?', ctaText: 'Écrivez-nous ou appelez-nous : nous vous répondons rapidement.',
        ctEyebrow: 'Contact', ctTitle: 'Parlons de votre projet', ctSub: 'Une question, une soumission, un rendez-vous ? Nous sommes là.',
        phone: 'Téléphone', email: 'Courriel', address: 'Adresse', directions: 'Itinéraire',
        formTitle: 'Envoyez-nous une demande', formSub: 'Réponse rapide, sans engagement.',
        fname: 'Prénom', lname: 'Nom', fphone: 'Téléphone', femail: 'Courriel', fservice: 'Service', fchoose: 'Choisir un service…', fother: 'Autre / je ne sais pas', fmsg: 'Message', fmsgPh: 'Décrivez brièvement votre besoin',
        send: 'Envoyer la demande', sending: 'Envoi…', note: 'Vos informations restent confidentielles.',
        okTitle: 'Demande envoyée !', okText: 'Merci, nous vous répondons très bientôt.', erpPrompt: 'Curieux de voir où arrive cette demande ?', erpBtn: 'La voir dans le tableau de bord',
        error: 'Une erreur est survenue. Veuillez réessayer.',
        rights: 'Tous droits réservés.', credit: 'Site de démonstration conçu par Solutions Quasar',
        pickDesign: 'Choisissez votre design', recommended: 'Recommandé', notFound: 'Démo introuvable', notFoundText: 'Ce lien de démo a expiré ou n\'existe pas.',
        emailSubject: (n) => `Confirmation de votre demande – ${n}`, hello: 'Bonjour', emailBody: (s, n) => `Nous avons bien reçu votre demande${s ? ` pour <strong>${s}</strong>` : ''} chez ${n}.`, emailNext: 'Notre équipe vous contactera sous peu.', details: 'Détails', back: 'Retour au site'
    },
    en: {
        services: 'Services', about: 'About', gallery: 'Gallery', reviews: 'Reviews', contact: 'Contact',
        call: 'Call', write: 'Message', seeServices: 'See our services', request: 'Make a request', menu: 'Menu',
        svcEyebrow: 'Our services', svcTitle: 'What we do for you', svcSub: 'Attentive service, from the first call to the final result.', more: 'Learn more',
        aboutEyebrow: 'About us', aboutTitle: (n) => `Why choose ${n}`,
        galEyebrow: 'Gallery', galTitle: 'In pictures',
        revEyebrow: 'Testimonials', revTitle: 'What our clients say', reviewsN: (n) => `${n} review${n > 1 ? 's' : ''}`,
        ctaTitle: 'Ready to get started?', ctaText: 'Message or call us — we get back to you quickly.',
        ctEyebrow: 'Contact', ctTitle: 'Let\'s talk about your project', ctSub: 'A question, a quote, an appointment? We\'re here.',
        phone: 'Phone', email: 'Email', address: 'Address', directions: 'Get directions',
        formTitle: 'Send us a request', formSub: 'Quick answer, no commitment.',
        fname: 'First name', lname: 'Last name', fphone: 'Phone', femail: 'Email', fservice: 'Service', fchoose: 'Choose a service…', fother: 'Other / not sure', fmsg: 'Message', fmsgPh: 'Briefly describe what you need',
        send: 'Send request', sending: 'Sending…', note: 'Your information stays confidential.',
        okTitle: 'Request sent!', okText: 'Thank you, we\'ll get back to you shortly.', erpPrompt: 'Curious where this request went?', erpBtn: 'See it in the business dashboard',
        error: 'Something went wrong. Please try again.',
        rights: 'All rights reserved.', credit: 'Demo website designed by Solutions Quasar',
        pickDesign: 'Pick your design', recommended: 'Recommended', notFound: 'Demo not found', notFoundText: 'This demo link has expired or never existed.',
        emailSubject: (n) => `Your request – ${n}`, hello: 'Hello', emailBody: (s, n) => `We have received your request${s ? ` for <strong>${s}</strong>` : ''} at ${n}.`, emailNext: 'Our team will contact you shortly.', details: 'Details', back: 'Back to the website'
    }
};
let T = TT[LANG];

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = (d, key) => (LANG === 'fr' ? (d[`${key}_fr`] || d[key]) : (d[key] || d[`${key}_fr`])) || '';
const icon = (n) => `<span class="material-icons-round" aria-hidden="true">${n}</span>`;
// Web images, or the exported site's own images (/assets/...)
const safeUrl = (u) => (/^https?:\/\/|^\/assets\/[\w./-]+$/i.test(u || '') ? u : '');
const img = (u, alt = '', attrs = '') => (safeUrl(u) ? `<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy" ${attrs} onerror="this.remove()">` : '');
const telOf = (p) => String(p || '').replace(/[^0-9+]/g, '');
const paragraphs = (t) => String(t || '').split(/\n+/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');

function hexToRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function lum(rgb) { const c = rgb.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); }
function mix(rgb, target, t) { return rgb.map((v, i) => Math.round(v + (target[i] - v) * t)); }
const sat = (rgb) => (Math.max(...rgb) - Math.min(...rgb)) / 255;
const toHex = (rgb) => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');

// Section copy written by the AI for this business (FR/EN), else the generic text
let COPY = {};
const C = (key, ...a) => pick(COPY, key) || (typeof T[key] === 'function' ? T[key](...a) : T[key]);

// Curated, modern type pairings (the AI picks a key; old demos had "serif"/"sans")
const FONTS = {
    geist: { head: "'Geist'", body: "'Geist'", w: 600, ls: '-0.045em', q: 'family=Geist:wght@400;500;600;700' },
    intertight: { head: "'Inter Tight'", body: "'Inter'", w: 600, ls: '-0.04em', q: 'family=Inter+Tight:wght@500;600;700&family=Inter:wght@400;500;600' },
    manrope: { head: "'Manrope'", body: "'Manrope'", w: 700, ls: '-0.04em', q: 'family=Manrope:wght@400;500;600;700;800' },
    instrument: { head: "'Instrument Serif'", body: "'Inter'", w: 400, ls: '-0.01em', scale: 1.14, q: 'family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600' },
    newsreader: { head: "'Newsreader'", body: "'Inter'", w: 500, ls: '-0.025em', scale: 1.05, q: 'family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&family=Inter:wght@400;500;600' },
    bricolage: { head: "'Bricolage Grotesque'", body: "'Inter'", w: 700, ls: '-0.045em', q: 'family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&family=Inter:wght@400;500;600' },
    outfit: { head: "'Outfit'", body: "'Outfit'", w: 600, ls: '-0.035em', q: 'family=Outfit:wght@400;500;600;700' },
    spacegrotesk: { head: "'Space Grotesk'", body: "'Inter'", w: 600, ls: '-0.045em', q: 'family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600' }
};
const fontKey = (k, style) => (FONTS[k] ? k : k === 'serif' ? 'newsreader' : k === 'sans' ? 'intertight' : style === 'immersive' ? 'geist' : 'intertight');
const loadedFonts = new Set();
function loadFont(key) {
    if (loadedFonts.has(key)) return;
    loadedFonts.add(key);
    document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${FONTS[key].q}&display=swap">`);
}

// Designs of a demo. Chosen by the team (raw.designs: hero sections of /demo/heroes/catalog.js with their settings,
// in the order shown, #1 recommended) or, by default, two classic ones: #1 = top-level fields, #2 = d.altDesign
let D = {};
let CATALOG = null, HERO = null;     // hero catalogue (loaded when the demo has designs) · the hero module shown
function designsOf(raw) {
    const classic = classicDesigns(raw);
    const chosen = CATALOG && Array.isArray(raw.designs) ? CATALOG.designsOf(raw) : [];
    if (!chosen.length) return classic;
    return chosen.map((x, i) => {
        const H = CATALOG.heroOf(x.hero);
        const name = LANG === 'fr' ? H.fr : H.en;
        if (H.classic) return { ...(classic.find(c => c.style === H.classic) || { ...classic[0], style: H.classic }), hero: x.hero, params: x.params, name, ...(i ? { why: '', why_fr: '' } : {}) };
        return { ...classic[0], ...(i ? { why: '', why_fr: '' } : {}), style: CATALOG.darkOf(x) ? 'immersive' : 'editorial', hero: x.hero, params: x.params, module: true, name };
    });
}
function classicDesigns(raw) {
    const style1 = raw.style || (raw.theme === 'full' ? 'immersive' : 'editorial');
    const d1 = { style: style1, primaryColor: raw.primaryColor, secondaryColor: raw.secondaryColor, bgColor: raw.bgColor, btnRadius: raw.btnRadius, cardRadius: raw.cardRadius, imgRadius: raw.imgRadius, headingFont: raw.headingFont, why: raw.designWhy, why_fr: raw.designWhy_fr };
    const alt = raw.altDesign || {};
    const other = style1 === 'immersive' ? 'editorial' : 'immersive';
    const d2 = { ...d1, why: '', why_fr: '', ...alt, style: alt.style && alt.style !== style1 ? alt.style : other };
    if (!alt.headingFont) d2.headingFont = d1.headingFont === 'instrument' || d1.headingFont === 'newsreader' || d1.headingFont === 'serif' ? 'geist' : 'instrument';
    return [d1, d2].map(x => ({ ...x, headingFont: fontKey(x.headingFont, x.style) }));
}

// Color system: white page, near-black text, ONE action color (the brand color that reads well with white text),
// the other brand color only as decoration, and a very dark brand tint for the closing section.
function applyBrand(d) {
    const r = document.documentElement.style;
    const W = [255, 255, 255];
    const P = hexToRgb(d.primaryColor) || [31, 79, 92];
    const S = hexToRgb(d.secondaryColor) || [20, 24, 28];
    let accent = [P, S].find(c => contrast(c, W) >= 3.2 && sat(c) > .12);
    if (!accent) { accent = P; let i = 0; while (contrast(accent, W) < 4.5 && i++ < 14) accent = mix(accent, [0, 0, 0], .12); }
    const deco = accent === P ? S : P;
    let ink = mix(accent, [0, 0, 0], .2), j = 0;
    while (contrast(ink, W) < 4.6 && j++ < 10) ink = mix(ink, [0, 0, 0], .2);
    let dark = sat(S) > .08 && lum(S) < .2 ? S : accent, k = 0;
    while (lum(dark) > .018 && k++ < 14) dark = mix(dark, [6, 8, 10], .22);
    const text = mix(dark, [0, 0, 0], .35);
    r.setProperty('--accent', toHex(accent));
    r.setProperty('--primary', toHex(accent));   // chat + call widgets
    r.setProperty('--on-primary', contrast(accent, W) >= 3 ? '#ffffff' : '#111111');
    r.setProperty('--on-accent', contrast(accent, W) >= 3 ? '#ffffff' : '#111111');
    r.setProperty('--accent-ink', toHex(ink));
    r.setProperty('--accent-soft', `rgba(${accent.join(',')}, .1)`);
    r.setProperty('--deco', toHex(sat(deco) > .1 ? deco : accent));
    r.setProperty('--dark', toHex(dark));
    r.setProperty('--ink', toHex(text));
    r.setProperty('--muted', toHex(mix(text, W, .4)));
    r.setProperty('--line', `rgba(${text.join(',')}, .09)`);
    r.setProperty('--bg', '#ffffff');
    r.setProperty('--tint', toHex(mix(mix(W, accent, .035), [246, 246, 245], .5)));
    const rad = (v, fb) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Math.max(0, Math.min(40, Number(v))) : fb);
    const btn = rad(d.btnRadius, 999), card = rad(d.cardRadius, 20), image = rad(d.imgRadius, 18);
    r.setProperty('--r-btn', `${btn >= 20 ? 999 : Math.max(btn, 8)}px`);
    r.setProperty('--r-card', `${Math.max(card, 10)}px`);
    r.setProperty('--r-img', `${Math.max(image, 8)}px`);
    const F = FONTS[d.headingFont] || FONTS.intertight;
    loadFont(d.headingFont);
    r.setProperty('--font-head', `${F.head}, system-ui, sans-serif`);
    r.setProperty('--font-body', `${F.body}, system-ui, -apple-system, Segoe UI, sans-serif`);
    r.setProperty('--head-weight', String(F.w));
    r.setProperty('--head-spacing', F.ls);
    r.setProperty('--head-scale', String(F.scale || 1));
    document.querySelector('meta[name=theme-color]')?.remove();
    document.head.insertAdjacentHTML('beforeend', `<meta name="theme-color" content="#ffffff">`);
}

// Each photo appears once on the page (the same portrait in the hero and in 3 services looks cheap)
function dedupeImages(d) {
    const used = new Set();
    const take = (u) => { if (!safeUrl(u) || used.has(u)) return ''; used.add(u); return u; };
    d.heroImage = take(d.heroImage);
    d.services = d.services.map(s => ({ ...s, image: take(s.image) }));
    d.aboutImage = take(d.aboutImage);
    d.gallery = d.gallery.map(take).filter(Boolean);
}

// ---------- sections ----------
const cta = (d) => pick(d, 'heroCta') || T.request;

// Logo settings (ERP › Marque › Logo): background chip, colour, size (computer / phone), version for dark backgrounds,
// name beside it. Applied with classes on <html> and CSS variables (site.css › "Logo").
const LOGO_DEFAULTS = { bg: 'auto', shape: 'rounded', pad: 6, color: 'original', h: 40, hm: 34, darkUrl: '', show: 'logo' };
let LOGO = { ...LOGO_DEFAULTS };
function applyLogo(raw) {
    LOGO = { ...LOGO_DEFAULTS, ...(raw.logo || {}) };
    const html = document.documentElement;
    [...html.classList].filter(c => /^lg-/.test(c)).forEach(c => html.classList.remove(c));
    html.classList.add(`lg-bg-${LOGO.bg}`, `lg-col-${LOGO.color}`, `lg-sh-${LOGO.shape}`);
    const n = (v, a, b, d) => Math.max(a, Math.min(b, Number(v) || d));
    html.style.setProperty('--logo-h', `${n(LOGO.h, 20, 96, 40)}px`);
    html.style.setProperty('--logo-hm', `${n(LOGO.hm, 18, 72, 34)}px`);
    html.style.setProperty('--logo-pad', `${n(LOGO.pad, 0, 24, 6)}px`);
}
function logoHtml(d, name, extra = '') {
    const ok = safeUrl(d.logoUrl) && LOGO.show !== 'name';
    const fallback = esc(JSON.stringify(name));
    if (!ok) return `<span>${esc(name)}</span>`;
    const alt = safeUrl(LOGO.darkUrl);
    return `<span class="lg ${alt ? 'lg-has-alt' : ''} ${extra}"><img class="lg-main" src="${esc(d.logoUrl)}" alt="${esc(name)}" onerror="this.closest('.lg').replaceWith(Object.assign(document.createElement('span'),{textContent:${fallback}}))">${alt ? `<img class="lg-alt" src="${esc(alt)}" alt="">` : ''}</span>${LOGO.show === 'logo-name' && !extra ? `<span class="lg-name">${esc(name)}</span>` : ''}`;
}

function header(d, name) {
    const logo = logoHtml(d, name);
    const links = [d.services.length && ['#services', T.services], d._about && ['#about', T.about], d._reviews && ['#reviews', T.reviews], ['#contact', T.contact]].filter(Boolean);
    const lang = `<div class="lang" role="group" aria-label="Langue"><button data-lang="fr" class="${LANG === 'fr' ? 'on' : ''}">FR</button><button data-lang="en" class="${LANG === 'en' ? 'on' : ''}">EN</button></div>`;
    return `
    <header class="site-header" id="hdr">
        <div class="wrap">
            <a href="#top" class="brand" aria-label="${esc(name)}">${logo}</a>
            <nav class="nav" aria-label="Menu">
                ${links.map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}
                ${lang}
                <a href="#contact" class="btn btn-primary btn-sm">${esc(cta(d))}</a>
            </nav>
            <button class="burger" id="burger" aria-label="${T.menu}">${icon('menu')}</button>
        </div>
    </header>
    <div class="drawer" id="drawer" aria-hidden="true">
        <div class="drawer-top"><span class="brand">${esc(name)}</span><button id="drawer-x" aria-label="Fermer">${icon('close')}</button></div>
        <nav>${links.map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}</nav>
        <div class="drawer-foot">${lang}<a href="#contact" class="btn btn-primary">${esc(cta(d))}</a></div>
    </div>`;
}

/**
 * Where the business is, as people say it: "Cerritos, CA", "Port St. Lucie, FL", "Laval, QC".
 * From a full address ("13800 Main St Suite 600 Cerritos, CA 90703, USA"): the state or province is the key part,
 * then the city; the postal code when no city can be found ("FL 34986").
 */
const REGIONS = /^(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|PR|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]|AB|BC|MB|N[BLST]|NU|ON|PE|QC|SK|YT)$/;
function placeOf(address) {
    const parts = String(address || '').split(',').map(x => x.trim()).filter(Boolean)
        .filter(x => !/^(usa|us|u\.s\.a?\.?|united states( of america)?|canada|ca)$/i.test(x));
    if (!parts.length) return '';
    // The part holding the state / province (often with the postal code): "CA 90703", "QC H2X 1Y4", "Florida 34986"
    let ri = -1, region = '', postal = '';
    for (let i = parts.length - 1; i >= 0; i--) {
        const m = /^([A-Za-z]{2}|[A-Za-zÀ-ÿ .'-]{4,})\s*(\d{5}(?:-\d{4})?|[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d)?$/.exec(parts[i]);
        if (m && (REGIONS.test(m[1].toUpperCase()) || (m[2] && m[1].length > 3))) { ri = i; region = m[1].trim().length === 2 ? m[1].trim().toUpperCase() : m[1].trim(); postal = (m[2] || '').toUpperCase(); break; }
        // "Cerritos CA 90703" in a single part
        const m2 = /^(.*?)[\s]+([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?|[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d)$/.exec(parts[i]);
        if (m2 && REGIONS.test(m2[2].toUpperCase())) { parts.splice(i, 1, m2[1], `${m2[2]} ${m2[3]}`); ri = i + 1; region = m2[2].toUpperCase(); postal = m2[3].toUpperCase(); break; }
    }
    if (ri < 0) return parts.length > 1 ? parts[parts.length - 1] : '';
    // The city is the part just before; drop a street number or "Suite 600" stuck in front of it
    let city = ri > 0 ? parts[ri - 1] : '';
    city = city.replace(/^.*\b(suite|ste\.?|unit|bureau|apt\.?|app\.?|#)\s*[\w-]+\s+/i, '').replace(/^\d[\w-]*\s+.*\s+(?=[A-ZÀ-Ý][a-zà-ÿ]+(\s[A-ZÀ-Ý.][\w.'-]*)*$)/, '').trim();
    if (/^\d/.test(city) || /\b(st|street|ave|avenue|rd|road|blvd|dr|drive|rue|chemin|boul|pl|way|hwy|highway)\b\.?$/i.test(city)) city = '';
    return city ? `${city}, ${region}` : `${region}${postal ? ` ${postal}` : ''}`;
}

function badge(d) {
    // Always where the business is (city, state / province), then its real Google rating when it is a strength
    const place = placeOf(d.address);
    const out = [];
    if (place) out.push(`<span class="badge">${icon('place')} ${esc(place)}</span>`);
    const g = d.google;
    if (g && Number(g.rating) >= 4 && Number(g.count) >= 5) {
        const txt = `<span class="stars">★★★★★</span> ${Number(g.rating).toFixed(1)} · ${esc(T.reviewsN(Number(g.count)))} Google`;
        out.push(/^https:\/\//.test(g.url || '') ? `<a class="badge" href="${esc(g.url)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">${txt}</a>` : `<span class="badge">${txt}</span>`);
    } else if (d._reviews) {
        const avg = d.reviews.reduce((n, r) => n + (Number(r.rating) || 5), 0) / d.reviews.length;
        out.push(`<span class="badge"><span class="stars">★★★★★</span> ${avg.toFixed(1)} · ${esc(T.reviewsN(d.reviews.length))}</span>`);
    }
    return out.length > 1 ? `<div class="badges" style="display:flex;flex-wrap:wrap;gap:8px;">${out.join('')}</div>` : out.join('');
}

function hero(d, name) {
    // A hero section of the catalogue: drawn by its module once the page is in place (mountHero)
    if (D.module) return `<section class="xhero" id="top" aria-label="${esc(pick(d, 'heroHeadline') || name)}"></section>`;
    const headline = pick(d, 'heroHeadline') || name;
    const sub = pick(d, 'heroSubhead');
    // One primary action + one quiet link (calls and chat live in the corner button / mobile bar)
    const actions = `<div class="hero-actions">
        <a href="#contact" class="btn btn-primary">${esc(cta(d))} ${icon('arrow_forward')}</a>
        ${d.services.length ? `<a href="#services" class="link-arrow">${esc(T.seeServices)} ${icon('arrow_downward')}</a>` : ''}
    </div>`;
    const text = `${badge(d)}<h1>${esc(headline)}</h1>${sub ? `<p class="hero-sub">${esc(sub)}</p>` : ''}${actions}`;
    if (D.style === 'immersive' && d.heroImage) {
        return `<section class="hero hero-full-wrap" id="top"><div class="bg">${img(d.heroImage, name, 'fetchpriority="high" loading="eager"')}</div><div class="wrap reveal">${text}</div></section>`;
    }
    return `<section class="hero hero-split" id="top"><div class="wrap">
        <div class="reveal">${text}</div>
        <div class="hero-photo reveal ${d.heroImage ? '' : 'empty'}">${img(d.heroImage, name, 'fetchpriority="high" loading="eager"')}</div>
    </div></section>`;
}

function proof(d) {
    const hl = pick(COPY, 'highlights');
    const items = (Array.isArray(hl) ? hl : []).filter(Boolean).slice(0, 4);
    if (items.length < 2) return '';
    return `<div class="proof"><div class="wrap"><ul style="--n:${items.length}">${items.map(h => `<li>${icon('check_circle')}<span>${esc(h)}</span></li>`).join('')}</ul></div></div>`;
}

function services(d) {
    const n = d.services.length;
    if (!n) return '';
    const base = '';   // the detail page still has the old design: cards are not links for now
    const grid = n === 2 ? 'n2' : n === 4 ? 'n4' : '';
    return `<section class="section" id="services"><div class="wrap">
        <div class="sec-head reveal"><div><span class="eyebrow">${esc(C('svcEyebrow'))}</span><h2>${esc(C('svcTitle'))}</h2></div><p>${esc(C('svcSub'))}</p></div>
        <div class="services-grid ${grid}">
        ${d.services.map((s, i) => {
            const feature = i === 0 && n === 5 && s.image;
            const tag = base ? 'a' : 'article';
            return `<${tag} class="svc reveal ${feature ? 'feature' : ''}" ${base ? `href="${base}&serviceIndex=${i}"` : ''} style="transition-delay:${(i % 3) * 70}ms">
                ${s.image ? `<div class="svc-img">${img(s.image, pick(s, 'title'))}</div>` : ''}
                <div class="svc-body">
                    ${s.image ? '' : `<div class="svc-num">${String(i + 1).padStart(2, '0')}</div>`}
                    <h3>${esc(pick(s, 'title'))}</h3>
                    ${pick(s, 'description') ? `<p>${esc(pick(s, 'description'))}</p>` : ''}
                    <div class="svc-foot">${s.price ? `<span class="svc-price">${esc(s.price)}</span>` : ''}${base ? `<span class="svc-go">${icon('arrow_forward')}</span>` : ''}</div>
                </div>
            </${tag}>`;
        }).join('')}
        </div>
    </div></section>`;
}

function about(d, name, proofShown) {
    const text = pick(d, 'aboutText');
    if (!text) return '';
    const hl = pick(COPY, 'highlights');
    const checks = proofShown ? [] : (Array.isArray(hl) ? hl : []).filter(Boolean).slice(0, 4);
    return `<section class="section about tinted" id="about"><div class="wrap">
        ${d.aboutImage ? `<div class="about-photo reveal">${img(d.aboutImage, name)}</div>` : ''}
        <div class="reveal" ${d.aboutImage ? '' : 'style="grid-column:1/-1; max-width:780px;"'}>
            <span class="eyebrow">${esc(C('aboutEyebrow'))}</span>
            <h2>${esc(C('aboutTitle', name))}</h2>
            <div class="about-text">${paragraphs(text)}</div>
            ${checks.length > 1 ? `<ul class="checks">${checks.map(c => `<li>${icon('check_circle')}<span>${esc(c)}</span></li>`).join('')}</ul>` : ''}
        </div>
    </div></section>`;
}

function gallery(d) {
    if (d.gallery.length < 3) return '';
    const items = d.gallery.slice(0, 7);
    return `<section class="section" id="gallery"><div class="wrap">
        <div class="sec-head reveal"><div><span class="eyebrow">${esc(C('galEyebrow'))}</span><h2>${esc(C('galTitle'))}</h2></div></div>
        <div class="gallery-grid">${items.map((u, i) => `<button type="button" class="g-item reveal" data-full="${esc(u)}" style="transition-delay:${(i % 4) * 60}ms" aria-label="Image ${i + 1}">${img(u, `${d.clinicName} ${i + 1}`)}</button>`).join('')}</div>
    </div></section>`;
}

function reviews(d) {
    if (!d._reviews) return '';
    return `<section class="section ${d._about ? '' : 'tinted'}" id="reviews"><div class="wrap">
        <div class="sec-head center reveal"><span class="eyebrow">${esc(C('revEyebrow'))}</span><h2>${esc(C('revTitle'))}</h2></div>
        <div class="reviews-grid">${d.reviews.map((r, i) => {
            const n = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5)));
            const role = pick(r, 'role');
            return `<figure class="review reveal" style="transition-delay:${(i % 3) * 70}ms">
                <div class="stars" aria-label="${n}/5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</div>
                <blockquote>${esc(pick(r, 'quote'))}</blockquote>
                <figcaption class="who"><div class="av">${esc((r.author || '?').charAt(0).toUpperCase())}</div><div><b>${esc(r.author)}</b>${role ? `<small>${esc(role)}</small>` : ''}</div></figcaption>
            </figure>`;
        }).join('')}</div>
    </div></section>`;
}

const prettyPhone = (p) => {
    const n = String(p || '').replace(/\D/g, '');
    const m = /^1?(\d{3})(\d{3})(\d{4})$/.exec(n);
    return m ? `${m[1]} ${m[2]}-${m[3]}` : String(p || '');
};

function contact(d) {
    const items = [
        d.phone && `<li><a href="tel:${esc(telOf(d.phone))}"><span class="ic">${icon('call')}</span><span><small>${esc(T.phone)}</small><b>${esc(prettyPhone(d.phone))}</b></span></a></li>`,
        d.email && `<li><a href="mailto:${esc(d.email)}"><span class="ic">${icon('mail')}</span><span><small>${esc(T.email)}</small><b>${esc(d.email)}</b></span></a></li>`,
        d.address && `<li><a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}" target="_blank" rel="noopener"><span class="ic">${icon('place')}</span><span><small>${esc(T.address)} · ${esc(T.directions)}</small><b>${esc(d.address)}</b></span></a></li>`
    ].filter(Boolean).join('');
    const map = d.address ? `<div class="map"><iframe loading="lazy" title="Map" src="https://maps.google.com/maps?hl=${LANG}&q=${encodeURIComponent(d.address)}&z=14&output=embed"></iframe></div>` : '';
    const options = d.services.map(s => `<option value="${esc(s.title || pick(s, 'title'))}">${esc(pick(s, 'title'))}</option>`).join('');
    return `<section class="section contact" id="contact"><div class="wrap">
        <div class="reveal">
            <span class="eyebrow">${esc(C('ctEyebrow'))}</span>
            <h2>${esc(C('ctTitle'))}</h2>
            <p class="lead">${esc(C('ctSub'))}</p>
            ${items ? `<ul class="info-list">${items}</ul>` : ''}
            ${map}
        </div>
        <div class="form-card reveal" id="form-card">
            <h3>${esc(C('formTitle'))}</h3><p>${esc(C('formSub'))}</p>
            <form id="lead-form" class="form-grid" novalidate>
                <div class="field"><label for="f-fn">${esc(T.fname)}</label><input id="f-fn" name="firstName" required autocomplete="given-name"></div>
                <div class="field"><label for="f-ln">${esc(T.lname)}</label><input id="f-ln" name="lastName" required autocomplete="family-name"></div>
                <div class="field"><label for="f-ph">${esc(T.fphone)}</label><input id="f-ph" name="phone" type="tel" required autocomplete="tel"></div>
                <div class="field"><label for="f-em">${esc(T.femail)}</label><input id="f-em" name="email" type="email" required autocomplete="email"></div>
                ${options ? `<div class="field full"><label for="f-sv">${esc(T.fservice)}</label><select id="f-sv" name="service"><option value="">${esc(T.fchoose)}</option>${options}<option value="Other">${esc(T.fother)}</option></select></div>` : ''}
                <div class="field full"><label for="f-msg">${esc(T.fmsg)}</label><textarea id="f-msg" name="message" rows="3" placeholder="${esc(T.fmsgPh)}"></textarea></div>
                <div class="field full"><button class="btn btn-primary" type="submit">${esc(T.send)} ${icon('arrow_forward')}</button><p class="form-note">${icon('lock')} ${esc(T.note)}</p></div>
            </form>
        </div>
    </div></section>`;
}

function footer(d, name) {
    const year = new Date().getFullYear();
    return `<footer class="footer"><div class="wrap">
        <div class="top">
            ${safeUrl(d.logoUrl) && LOGO.show !== 'name' ? logoHtml(d, name, 'lg-foot') : `<div class="fname">${esc(name)}</div>`}
            <nav aria-label="Footer">
                ${d.services.length ? `<a href="#services">${esc(T.services)}</a>` : ''}
                ${d._about ? `<a href="#about">${esc(T.about)}</a>` : ''}
                ${d._reviews ? `<a href="#reviews">${esc(T.reviews)}</a>` : ''}
                <a href="#contact">${esc(T.contact)}</a>
            </nav>
        </div>
        <div class="bottom"><span>© ${year} ${esc(name)}. ${esc(T.rights)}</span><a href="https://solutionsquasar.ca" target="_blank" rel="noopener">${esc(T.credit)}</a></div>
    </div></footer>
    <div class="mbar">
        <a href="${d.phone ? `tel:${esc(telOf(d.phone))}` : '#contact'}" class="btn btn-light" data-call>${icon('call')} ${esc(T.call)}</a>
        <a href="#contact" class="btn btn-primary" data-chat>${icon('chat')} ${esc(T.write)}</a>
    </div>`;
}

// ---------- behaviour ----------
// Live AI agent (chat bubble), mounted once per page
let AGENT = null, VOICE = null, CTA = null;

function wire(d) {
    document.querySelectorAll('[data-chat]').forEach(b => b.addEventListener('click', (e) => { if (AGENT) { e.preventDefault(); AGENT.open(); } }));
    // "Call" buttons reach the AI receptionist (the real number stays in the contact section and footer)
    document.querySelectorAll('[data-call]').forEach(b => b.addEventListener('click', (e) => { if (VOICE) { e.preventDefault(); VOICE.open(); } }));
    onScroll();

    const drawer = document.getElementById('drawer');
    const toggle = (open) => { drawer.classList.toggle('open', open); drawer.setAttribute('aria-hidden', String(!open)); document.body.style.overflow = open ? 'hidden' : ''; };
    document.getElementById('burger').onclick = () => toggle(true);
    document.getElementById('drawer-x').onclick = () => toggle(false);
    drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', () => toggle(false)));

    document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
        const u = new URL(location.href); u.searchParams.set('lang', b.dataset.lang); location.href = u.toString();
    }));

    const lb = document.getElementById('lightbox');
    document.querySelectorAll('.g-item').forEach(g => g.addEventListener('click', () => { lb.querySelector('img').src = g.dataset.full; lb.hidden = false; }));
    lb.onclick = () => { lb.hidden = true; };
    closeDrawer = () => toggle(false);

    document.querySelectorAll('[data-design]').forEach(b => b.addEventListener('click', () => switchDesign(Number(b.dataset.design))));

    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12, rootMargin: '0px 0px -40px 0px' }) : null;
    document.querySelectorAll('.reveal').forEach(el => (io ? io.observe(el) : el.classList.add('in')));

    setupForm(d);
}

let lastY = 0;
const onScroll = () => {
    document.getElementById('hdr')?.classList.toggle('solid', scrollY > 30 || !document.body.classList.contains('hero-full'));
    // Mobile: the design switcher hides while scrolling down, comes back when scrolling up
    const sw = document.querySelector('.dswitch');
    if (sw) sw.classList.toggle('away', scrollY > 200 && scrollY > lastY + 2);
    if (Math.abs(scrollY - lastY) > 2) lastY = scrollY;
};
let closeDrawer = () => { };
addEventListener('scroll', onScroll, { passive: true });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { document.getElementById('lightbox').hidden = true; closeDrawer(); } });

const erpUrl = (d, design = 0) => { const u = new URL(d.slug ? `/d/${d.slug}/erp` : '/demo/erp.html', location.origin); if (!d.slug) u.searchParams.set('id', d.id); u.searchParams.set('lang', LANG); if (design) u.searchParams.set('design', String(design + 1)); return u.pathname + u.search; };

function switcher(designs, current, d) {
    return `<div class="dswitch" role="group" aria-label="${esc(T.pickDesign)}">
        <span class="lbl">${esc(T.pickDesign)}</span>
        ${designs.map((x, i) => `<button type="button" data-design="${i}" class="${i === current ? 'on' : ''}" aria-pressed="${i === current}" ${x.name ? `title="${esc(x.name)}"` : ''}>${designs.length > 3 ? `${i + 1}` : `Design ${i + 1}`}${i === 0 ? ` <em>★${designs.length > 3 ? '' : ` ${esc(T.recommended)}`}</em>` : ''}</button>`).join('')}
        <a class="erp-link" href="${erpUrl(d, current)}">${icon('dashboard')} ERP</a>
        ${CTA ? CTA.buttonHtml('ds-cta') : ''}
    </div>`;
}

function setupForm(d) {
    const form = document.getElementById('lead-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const bad = [...form.querySelectorAll('[required]')].find(i => !i.value.trim() || (i.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.value)));
        if (bad) { bad.focus(); bad.style.borderColor = '#ef4444'; return; }
        const btn = form.querySelector('[type=submit]');
        btn.disabled = true; btn.textContent = T.sending;
        const f = Object.fromEntries(new FormData(form));
        // The client's own site: the request goes to the business by email (their mail app opens, filled in)
        if (EXPORT) {
            const to = EXPORT.email || d.email || '';
            const subject = `${T.contact} — ${f.firstName} ${f.lastName}`.trim();
            const body = [`${f.firstName} ${f.lastName}`, f.email, f.phone, f.service, '', f.message || ''].filter(x => x !== undefined).join(String.fromCharCode(10));
            if (to) location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
            document.getElementById('form-card').innerHTML = `<div class="success"><div class="ok">${icon('check')}</div><h3>${esc(T.okTitle)}</h3><p>${esc(T.okText)}</p></div>`;
            return;
        }
        const lead = { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), phone: f.phone.trim(), service: f.service || '', message: (f.message || '').trim(), lang: LANG, status: 'NEW', createdAt: serverTimestamp() };
        try {
            const added = await addDoc(collection(db, 'demos', d.id, 'mockup_appointments'), lead);
            fetch(`/api/demos/${encodeURIComponent(d.id)}/mockup-email`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appointmentId: added.id }) }).catch(e => console.warn('Mockup email failed:', e));
            const erp = erpUrl(d, (Number(new URLSearchParams(location.search).get('design')) || 1) - 1);
            document.getElementById('form-card').innerHTML = `<div class="success">
                <div class="ok">${icon('check')}</div>
                <h3>${esc(T.okTitle)}</h3><p>${esc(T.okText)}</p>
                <div class="erp-box"><p>${esc(T.erpPrompt)}</p><a class="btn btn-dark" href="${erp}" target="_blank">${icon('dashboard')} ${esc(T.erpBtn)}</a></div>
            </div>`;
        } catch (err) {
            console.error('Demo request failed:', err);
            btn.disabled = false; btn.innerHTML = `${esc(T.send)} ${icon('send')}`;
            // Shown in the form, never a browser dialog
            let note = document.getElementById('form-err');
            if (!note) { note = document.createElement('p'); note.id = 'form-err'; note.setAttribute('role', 'alert'); note.style.cssText = 'color:#b42318;font-weight:600;margin:10px 0 0;'; btn.insertAdjacentElement('afterend', note); }
            note.textContent = T.error;
        }
    });
}

// ---------- load ----------
function notFound() {
    document.getElementById('app').innerHTML = `<div class="notfound"><div><h1>${esc(T.notFound)}</h1><p>${esc(T.notFoundText)}</p></div></div>`;
    hideLoader();
}
function hideLoader() {
    const l = document.getElementById('demo-loader');
    if (!l) return;
    l.style.opacity = '0'; setTimeout(() => l.remove(), 500);
}

// A browser may still hold the previous page (old HTML + this new script): rebuild the shell
function ensureShell() {
    if (document.getElementById('app')) return;
    document.querySelectorAll('link[rel=stylesheet][href*="/demo/style.css"]').forEach(l => l.remove());
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/demo/site.css?v=7"><link href="https://fonts.googleapis.com/icon?family=Material+Icons+Round" rel="stylesheet">');
    if (!document.querySelector('meta[name=description]')) document.head.insertAdjacentHTML('beforeend', '<meta name="description" content="">');
    if (!document.getElementById('demo-favicon')) document.head.insertAdjacentHTML('beforeend', '<link rel="icon" id="demo-favicon" href="/demo/assets/images/logo.png">');
    document.body.innerHTML = '<div id="app"></div><div id="demo-loader"><div class="loader-ring"></div></div><div id="lightbox" hidden><button class="lb-close" aria-label="Fermer"><span class="material-icons-round">close</span></button><img alt=""></div>';
}

async function load() {
    ensureShell();
    if (EXPORT) {
        try {
            const raw = await (await fetch(EXPORT.data || '/site.json', { cache: 'no-cache' })).json();
            if (Array.isArray(raw.designs) && raw.designs.length) CATALOG = await import('/demo/heroes/catalog.js').catch(() => null);
            TT.fr.credit = 'Site Web conçu par Solutions Quasar'; TT.en.credit = 'Website by Solutions Quasar';
            return render(raw, 0);
        } catch (e) { console.error('Site load failed:', e); return notFound(); }
    }
    let id = params.get('id');
    const slug = (location.pathname.match(/^\/d\/([a-z0-9-]+)/i) || [])[1];
    try {
        if (!id && slug) {
            const snap = await getDocs(query(collection(db, 'demos'), where('slug', '==', slug.toLowerCase()), limit(1)));
            if (!snap.empty) id = snap.docs[0].id;
        }
        if (!id) return notFound();
        const snap = await getDoc(doc(db, 'demos', id));
        if (!snap.exists()) return notFound();
        const raw = { ...snap.data(), id: snap.id };
        // Preview of a selection not saved yet (ERP editor › "Voir sur le site"): ?designs=<JSON in base64url>
        // Widget settings not saved yet (ERP › Marque › Widget › "Voir sur le site"): ?widget=<JSON in base64url>
        if (params.get('logo')) { try { raw.logo = JSON.parse(decodeURIComponent(escape(atob(params.get('logo').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('widget')) { try { raw.widget = JSON.parse(decodeURIComponent(escape(atob(params.get('widget').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('designs')) { try { raw.designs = JSON.parse(decodeURIComponent(escape(atob(params.get('designs').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (Array.isArray(raw.designs) && raw.designs.length) CATALOG = await import('/demo/heroes/catalog.js').catch(() => null);
        render(raw);
    } catch (e) {
        console.error('Demo load failed:', e);
        notFound();
    }
}

let RAW = null, VISIT = null;
function switchDesign(i) {
    if (!RAW) return;
    const u = new URL(location.href);
    if (i) u.searchParams.set('design', String(i + 1)); else u.searchParams.delete('design');
    history.replaceState(null, '', u.toString());
    const y = scrollY;
    const app = document.getElementById('app');
    app.style.transition = 'opacity .18s ease'; app.style.opacity = '0';
    setTimeout(() => {
        render(RAW, i);
        scrollTo({ top: y, behavior: 'instant' });
        document.querySelectorAll('.reveal').forEach(el => { const r = el.getBoundingClientRect(); if (r.top < innerHeight) el.classList.add('in'); });
        app.style.opacity = '1';
    }, 180);
}

function setLanguage(raw) {
    LANG = URL_LANG || demoLang(raw);
    T = TT[LANG];
    document.documentElement.lang = LANG;
}

function render(raw, designIndex = (Number(params.get('design')) || 1) - 1) {
    RAW = raw;
    setLanguage(raw);
    COPY = raw.copy || {};
    const designs = designsOf(raw);
    const di = Math.max(0, Math.min(designs.length - 1, designIndex));
    D = designs[di];
    document.body.classList.toggle('hero-full', D.module ? D.style === 'immersive' : D.style === 'immersive' && !!safeUrl(raw.heroImage));
    HERO?.destroy?.(); HERO = null;
    const d = { ...raw, services: (raw.services || []).filter(s => s && (s.title || s.title_fr)), reviews: (raw.reviews || []).filter(r => r && r.quote && r.author), gallery: (raw.gallery || []).filter(safeUrl) };
    d._reviews = d.reviews.length > 0;
    d._gallery = d.gallery.length > 0;
    d._about = !!pick(d, 'aboutText');
    const name = d.clinicName || 'Demo';
    dedupeImages(d);
    d._gallery = d.gallery.length >= 3;

    applyBrand(D);
    applyLogo(raw);
    document.title = `${name}${pick(d, 'heroHeadline') ? ` — ${pick(d, 'heroHeadline')}` : ''}`;
    document.querySelector('meta[name=description]').content = pick(d, 'heroSubhead');
    if (safeUrl(d.logoUrl)) document.getElementById('demo-favicon').href = d.logoUrl;

    // Quasar call-to-action for the prospect (switcher button + invitation), mounted once
    if (!CTA && !EXPORT) CTA = mountQuasarCta({ demo: raw, getLang: () => LANG, page: 'site' });
    document.getElementById('app').innerHTML =
        header(d, name) + '<main>' + hero(d, name) + proof(d) + services(d) + about(d, name, !!proof(d)) + gallery(d) + reviews(d) + contact(d) + '</main>' + footer(d, name) + (EXPORT ? '' : switcher(designs, di, d));
    if (!AGENT && !EXPORT) {
        VOICE = mountVoice({ demo: raw, lang: LANG, fab: false, audience: 'customer' });
        AGENT = mountAgent({ demo: raw, lang: LANG, launcher: true, audience: 'customer', onCall: () => VOICE.open() });
    }
    document.querySelectorAll('[data-qcta]').forEach(b => b.addEventListener('click', () => { CTA?.open(); VISIT?.beacon('cta'); }));
    // Visit of the prospect (not the team): opening and time spent — see /demo/track.js
    if (!VISIT && !EXPORT) import('/demo/track.js?v=1').then(m => { VISIT = m.startVisit(raw.id, 'site'); m.trackTime(VISIT); }).catch(() => { });
    // The chat widget follows the design shown: light or dark, the site's font and corners (ERP › Marque › Widget)
    AGENT?.theme?.({ dark: D.style === 'immersive', font: 'var(--font-body)', radius: D.cardRadius });
    wire(d);
    // Classic hero: its photo keeps the chosen focal point in view when cropped (phones)
    const f = D.params?.focus;
    if (!D.module && f) document.querySelectorAll('.hero .bg img, .hero-photo img').forEach(i => { i.style.objectPosition = `${f.x}% ${f.y}%`; });
    if (D.module) mountHero(raw, D); else hideLoader();
}

/** Draws a catalogue hero (kinetic, liquid…) in the page, with the design's settings, under the site's own header. */
async function mountHero(raw, design) {
    const el = document.querySelector('.xhero');
    try {
        const [{ heroData }, mod] = await Promise.all([import('/demo/heroes/common.js'), import(`/demo/heroes/${design.hero}.js`)]);
        if (RAW !== raw || D !== design) return;              // another design was picked meanwhile
        HERO = await mod.mount(el, heroData(raw, LANG), { params: design.params, embedded: true });
    } catch (e) {
        console.error('Hero failed:', e);
        // Never a blank page: the classic hero instead
        el.outerHTML = (D = { ...design, module: false, style: 'immersive' }, hero(raw, raw.clinicName || ''));
    }
    hideLoader();
}

load();
