/**
 * Demo generator (ERP › Démos Web)
 *
 * POST /api/demos/generate  { url?, name?, city?, notes?, images?[{ data: dataURL, kind: photo|brand|inspiration, note? }] }   (staff only)
 *   Reads the business website (home page + a few inner pages) and its Google listing (rating + real reviews),
 *   looks at the reference images (team photos are stored and may be used on the site), then asks the AI
 *   to fill a demo record in the exact shape of the `demos` collection (FR + EN).
 *   Returns { demo } for the ERP form to show pre-filled; nothing is saved here.
 *
 * Must answer in < 60 s (Firebase Hosting → function proxy limit).
 */
const express = require('express');
const dns = require('dns').promises;
const net = require('net');
const OpenAI = require('openai');
const { db } = require('../firebase-admin');

const MODEL = process.env.DEMO_AI_MODEL || process.env.QUOTE_AI_MODEL || 'gpt-5.5';
const UA = 'Mozilla/5.0 (compatible; SolutionsQuasarDemoBot/1.0; +https://solutionsquasar.ca)';
const str = (v, max = 4000) => String(v ?? '').trim().slice(0, max);

// ---------- Safe fetch (no internal addresses, size and time limits) ----------

function isPrivateIp(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
    }
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

async function assertPublicUrl(u) {
    let url;
    try { url = new URL(u); } catch (_) { throw new Error('Adresse invalide.'); }
    if (!/^https?:$/.test(url.protocol)) throw new Error('Adresse invalide (http ou https seulement).');
    if (/^(localhost|.*\.local|.*\.internal)$/i.test(url.hostname)) throw new Error('Adresse non permise.');
    const addrs = await dns.lookup(url.hostname, { all: true }).catch(() => []);
    if (!addrs.length) throw new Error(`Site introuvable : ${url.hostname}`);
    if (addrs.some(a => isPrivateIp(a.address))) throw new Error('Adresse non permise.');
    return url;
}

async function fetchPage(u, { timeoutMs = 8000, maxBytes = 1_500_000 } = {}) {
    let url = await assertPublicUrl(u);
    for (let hop = 0; hop < 5; hop++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
            const res = await fetch(url, { redirect: 'manual', signal: ctrl.signal, headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'fr-CA,fr;q=0.9,en;q=0.8' } });
            if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
                url = await assertPublicUrl(new URL(res.headers.get('location'), url).toString());
                continue;
            }
            if (!res.ok) throw new Error(`Le site répond ${res.status}.`);
            const type = res.headers.get('content-type') || '';
            if (type && !/html|xml|text/i.test(type)) throw new Error('Ce n\'est pas une page web.');
            const reader = res.body.getReader();
            const chunks = []; let size = 0;
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                size += value.length; chunks.push(value);
                if (size > maxBytes) { ctrl.abort(); break; }
            }
            return { url: url.toString(), html: Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8') };
        } finally { clearTimeout(timer); }
    }
    throw new Error('Trop de redirections.');
}

// ---------- HTML extraction (no dependency) ----------

const decode = (s) => String(s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&eacute;/g, 'é').replace(/&egrave;/g, 'è').replace(/&agrave;/g, 'à').replace(/&ccedil;/g, 'ç').replace(/&ecirc;/g, 'ê');
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? decode(m[1] ?? m[2] ?? m[3]) : ''; };
const abs = (u, base) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.toString() : ''; } catch (_) { return ''; } };

function extract(html, base) {
    const out = { title: '', description: '', themeColor: '', ogImage: '', icons: [], logos: [], images: [], links: [], phones: [], emails: [], colors: {}, text: '', jsonLd: [] };
    out.title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
        const key = (attr(tag, 'name') || attr(tag, 'property')).toLowerCase();
        const content = attr(tag, 'content');
        if (!content) continue;
        if ((key === 'description' || key === 'og:description') && !out.description) out.description = content;
        if (key === 'theme-color') out.themeColor = content;
        if ((key === 'og:image' || key === 'twitter:image') && !out.ogImage) out.ogImage = abs(content, base);
    }
    for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
        const rel = attr(tag, 'rel').toLowerCase();
        if (/icon/.test(rel)) { const h = abs(attr(tag, 'href'), base); if (h) out.icons.push(h); }
    }
    for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) out.jsonLd.push(m[1].trim().slice(0, 4000));
    for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
        const src = abs(attr(tag, 'src') || attr(tag, 'data-src') || (attr(tag, 'srcset').split(/\s+/)[0] || ''), base);
        if (!src || /\.svg(\?|$)/i.test(src) && !/logo/i.test(tag)) continue;
        if (/pixel|spacer|tracking|facebook\.com\/tr|gravatar|badge|sprite|icon[-_]/i.test(src)) continue;
        const w = parseInt(attr(tag, 'width'), 10);
        if (/logo/i.test(src + ' ' + attr(tag, 'alt') + ' ' + attr(tag, 'class') + ' ' + attr(tag, 'id'))) out.logos.push(src);
        else if (!(w && w < 120)) out.images.push({ src, alt: attr(tag, 'alt').slice(0, 120) });
    }
    for (const m of html.matchAll(/url\(\s*['"]?([^'")]+\.(?:jpe?g|png|webp)[^'")]*)['"]?\s*\)/gi)) { const s = abs(m[1], base); if (s) out.images.push({ src: s, alt: 'background' }); }
    for (const tag of html.match(/<a\b[^>]*>/gi) || []) {
        const href = attr(tag, 'href');
        if (/^tel:/i.test(href)) out.phones.push(href.slice(4).trim());
        else if (/^mailto:/i.test(href)) out.emails.push(href.slice(7).split('?')[0].trim());
        else { const h = abs(href, base); if (h) out.links.push(h.split('#')[0]); }
    }
    for (const m of html.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
        let h = m[1].toLowerCase(); if (h.length === 3) h = h.split('').map(c => c + c).join('');
        if (/^(fff{4}|000{4}|f{6}|0{6})$/.test(h)) continue;
        out.colors['#' + h] = (out.colors['#' + h] || 0) + 1;
    }
    out.text = decode(html
        .replace(/<(script|style|noscript|svg|iframe|template)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<\/(p|div|section|article|li|h[1-6]|br|tr|header|footer)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' '))
        .replace(/[ \t\f\r]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
    return out;
}

const INNER = /(service|soin|traitement|treatment|prestation|produit|product|menu|tarif|price|pricing|about|a-propos|apropos|qui-sommes|notre-equipe|equipe|team|contact|avis|review|temoignage|testimonial|realisation|portfolio|galerie|gallery)/i;

async function crawl(startUrl) {
    const home = await fetchPage(startUrl);
    const base = home.url;
    const host = new URL(base).hostname.replace(/^www\./, '');
    const pages = [{ url: base, ...extract(home.html, base) }];
    const seen = new Set([base.replace(/\/$/, '')]);
    const inner = [...new Set(pages[0].links)]
        .filter(l => { try { const u = new URL(l); return u.hostname.replace(/^www\./, '') === host && INNER.test(u.pathname) && !/\.(pdf|jpe?g|png|zip|docx?)$/i.test(u.pathname); } catch (_) { return false; } })
        .filter(l => { const k = l.replace(/\/$/, ''); if (seen.has(k)) return false; seen.add(k); return true; })
        .slice(0, 4);
    const results = await Promise.allSettled(inner.map(l => fetchPage(l, { timeoutMs: 6000 })));
    results.forEach(r => { if (r.status === 'fulfilled') pages.push({ url: r.value.url, ...extract(r.value.html, r.value.url) }); });

    const uniq = (a) => [...new Set(a.filter(Boolean))];
    const images = []; const seenImg = new Set();
    for (const p of pages) for (const i of p.images) if (!seenImg.has(i.src)) { seenImg.add(i.src); images.push(i); }
    const colorCount = {};
    pages.forEach(p => Object.entries(p.colors).forEach(([c, n]) => { colorCount[c] = (colorCount[c] || 0) + n; }));
    return {
        url: base,
        title: pages[0].title,
        description: pages[0].description,
        themeColor: pages[0].themeColor,
        ogImage: pages[0].ogImage,
        logos: uniq(pages.flatMap(p => p.logos)).slice(0, 6),
        icons: uniq(pages.flatMap(p => p.icons)).slice(0, 4),
        images: images.slice(0, 40),
        phones: uniq(pages.flatMap(p => p.phones)).slice(0, 4),
        emails: uniq(pages.flatMap(p => p.emails)).slice(0, 4),
        colors: Object.entries(colorCount).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c]) => c),
        jsonLd: pages.flatMap(p => p.jsonLd).slice(0, 3),
        pages: pages.map(p => ({ url: p.url, title: p.title, text: p.text.slice(0, 7000) }))
    };
}

// ---------- AI ----------

const S = { type: 'string' };
const { FONT_GUIDE, INDUSTRY_GUIDE } = require('./style-guide');
// Curated modern type pairings, rendered by demo/template-loader.js (FONTS)
const FONT_KEYS = ['geist', 'intertight', 'manrope', 'fraunces', 'instrument', 'newsreader', 'bricolage', 'outfit', 'spacegrotesk'];
const DESIGN = {
    type: 'object', additionalProperties: false,
    required: ['style', 'headingFont', 'primaryColor', 'secondaryColor', 'bgColor', 'btnRadius', 'cardRadius', 'imgRadius', 'why', 'why_fr'],
    properties: {
        style: { type: 'string', enum: ['editorial', 'immersive'] },
        headingFont: { type: 'string', enum: FONT_KEYS },
        primaryColor: S, secondaryColor: S, bgColor: S,
        btnRadius: { type: 'integer' }, cardRadius: { type: 'integer' }, imgRadius: { type: 'integer' },
        why: S, why_fr: S
    }
};
const COPY_KEYS = ['svcEyebrow', 'svcTitle', 'svcSub', 'aboutEyebrow', 'aboutTitle', 'galEyebrow', 'galTitle', 'revEyebrow', 'revTitle', 'ctaTitle', 'ctaText', 'ctEyebrow', 'ctTitle', 'ctSub', 'formTitle', 'formSub'];
const COPY = {
    type: 'object', additionalProperties: false,
    required: [...COPY_KEYS.flatMap(k => [k, k + '_fr']), 'highlights', 'highlights_fr'],
    properties: { ...Object.fromEntries(COPY_KEYS.flatMap(k => [[k, S], [k + '_fr', S]])), highlights: { type: 'array', items: S }, highlights_fr: { type: 'array', items: S } }
};
// Hero designs of the catalogue (/demo/heroes/catalog.js) the AI may offer to the prospect
// Only "Classique immersif" is kept (full-width photo, text over its lower part): the other heroes were dropped (2026-11-28)
const HERO_IDS = ['classic-immersive'];
const SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['clinicName', 'industry', 'lang', 'lang2', 'websiteUrl', 'designs', 'heroes', 'widget', 'logoOnDark', 'copy', 'email', 'phone', 'address', 'logoUrl', 'heroHeadline', 'heroHeadline_fr', 'heroSubhead', 'heroSubhead_fr', 'heroCta', 'heroCta_fr', 'heroImage', 'aboutImage', 'aboutText', 'aboutText_fr', 'services', 'reviews', 'gallery', 'notes'],
    properties: {
        clinicName: S, industry: S, websiteUrl: S,
        lang: { type: 'string', enum: ['en', 'fr'] },
        lang2: { type: 'string', enum: ['fr', 'es', 'ko'] },
        designs: { type: 'array', items: DESIGN },
        heroes: { type: 'array', items: { type: 'string', enum: HERO_IDS } },
        widget: { type: 'object', additionalProperties: false, required: ['style', 'avatar'], properties: { style: { type: 'string', enum: ['auto', 'pill', 'bubble', 'glass', 'tab', 'avatar'] }, avatar: { type: 'string', enum: ['initial', 'logo'] } } },
        logoOnDark: { type: 'string', enum: ['chip', 'white', 'original'] },
        copy: COPY,
        email: S, phone: S, address: S, logoUrl: S,
        heroHeadline: S, heroHeadline_fr: S, heroSubhead: S, heroSubhead_fr: S, heroCta: S, heroCta_fr: S,
        heroImage: S, aboutImage: S, aboutText: S, aboutText_fr: S,
        services: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'title_fr', 'price', 'description', 'description_fr', 'image'], properties: { title: S, title_fr: S, price: S, description: S, description_fr: S, image: S } } },
        reviews: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['quote', 'quote_fr', 'author', 'role', 'role_fr', 'rating'], properties: { quote: S, quote_fr: S, author: S, role: S, role_fr: S, rating: { type: 'integer' } } } },
        gallery: { type: 'array', items: S },
        notes: S
    }
};

const INSTRUCTIONS = `You build a website demo for Solutions Quasar Inc. (Quebec web agency) to show a local business what a modern, premium version of ITS website would look like. Fill every field of the JSON for that business.

SECOND LANGUAGE (lang2): the *_fr fields hold the second language of the site. "es" when the business is located in the United States: then EVERY *_fr text field (headline, about, services, section titles, highlights, reviews, calls to action) is written in natural, neutral Latin American Spanish (formal "usted"), never in French, and wherever these rules say Quebec French for *_fr, read Spanish; role_fr of a Google review = "Reseña de Google"; "lang" is then "en". "ko" only when the request asks for Korean: then every *_fr text field is natural, polite Korean (해요체) instead, role_fr of a Google review = "Google 리뷰", and "lang" is "en". Otherwise (Canada…) "fr": Quebec French. Only industry, notes and why_fr stay in French (for the Quasar team).

Rules:
- Use the business's REAL facts only (name, services, prices, phone, email, address, hours, story). Never invent facts, prices, phone numbers, addresses or emails: leave "" when unknown.
- address: the full postal address as written by the business or its Google listing, always with the city, the state or province (2-letter code: CA, FL, QC, ON…) and the postal code, e.g. "13800 Main St, Suite 600, Cerritos, CA 90703". The site shows "City, State" from it: never drop the state.
- Reviews: include ONLY real customer reviews quoted on the website, found in public sources or listed under GOOGLE REVIEWS, with the author's name as shown (first name + initial is fine). Never write or embellish a review. If none, return an empty array.
  When GOOGLE REVIEWS are given, use them first: up to 6 reviews rated 4 or 5 with a meaningful text (skip one-word reviews), the most specific ones first. Copy the text exactly in the field of its own language (quote for English, quote_fr for French; fix nothing, cut nothing except a very long review, which you may end with "…" at a sentence end), and write a faithful translation in the other field. author = the name exactly as given; role = "Google review", role_fr = "Avis Google"; rating = the given rating.
- REFERENCE IMAGES (when attached, each introduced by its label):
  "BRAND" = material from the business itself (its logo, current website, Facebook page, flyer, menu, storefront, vehicle…): real facts readable in it count as real facts (name, services, prices, phone…), and take the brand colors from it.
  "INSPIRATION" = another website the business or the Quasar team likes: take ONLY the look from it (style editorial/immersive, font family feel, radii, how bold or calm it is), never its text, facts, colors that are not the business's, or images.
  "PHOTO" = a real photo of the business supplied by the team, listed with its URL in "Team photos": these are the best images available, prefer them for heroImage, aboutImage, services and gallery (pick the one that fits each spot, by what you see in it).
- Write premium, persuasive marketing copy in BOTH languages: English fields and *_fr fields in natural Quebec French (not a literal translation). CTA 2–3 words fitting the industry (book, order, get a quote…). About text: 2–3 short paragraphs separated by \\n.
- Services: 3 to 6 main services, each with a 2–3 sentence description; price only if published.
- Images: use ONLY URLs from the provided image list (logo, hero, about, services, gallery). Pick large photos relevant to the content for hero/about/services, never logos or icons; "" when nothing fits. Gallery: up to 8 distinct photos.
- HERO TEXT, as short and simple as possible (it sits on the photo, a phone shows it first):
  heroHeadline = the main service + where, nothing else: "<main service> in <City, ST>", e.g. "Medical Aesthetics in Franklin, TN", "Dental Clinic in Laval, QC", "Landscaping in Cerritos, CA" (2-letter state / province code from the address; no city known → the main service alone). heroHeadline_fr = the same in the second language ("Esthétique médicale à Franklin, TN", "Estética médica en Franklin, TN"). No slogan, no promise, no adjective ("Refresh Your Look, Naturally" is wrong).
  heroSubhead / heroSubhead_fr = ONE short plain sentence, at most 12 words, saying what the visitor can do or get (e.g. "Botox, fillers and skin treatments by licensed nurse injectors."). Never a paragraph, never a second sentence.
- heroImage: the hero is ALWAYS a full-width photo with the headline over its lower part: pick the best large landscape photo (no logo, no text, no screenshot), "" only when there is none.
- designs: EXACTLY 1 design, style "immersive" (full-width photo hero, the only design used).
  The page itself is always white with near-black text: you choose ONLY two brand colors (hex #RRGGBB), taken from the logo/brand:
  primaryColor = the ACTION color (every button): the most distinctive brand color, saturated enough and dark enough for white text on it (contrast with white ≥ 4.5:1); deepen it if the raw brand color is too light (no beige, mustard, pastel or grey buttons).
  secondaryColor = a second brand color used only for small accents and to tint the dark closing section; may be light or dark.
  bgColor = "#FFFFFF". Stay faithful to the brand — never introduce a hue that is not in the logo or website. Avoid dated combos (gold + cream, brown + beige) unless they ARE the brand. When the logo/site gives no usable colour (black, grey, white or none), take the palette of the industry from INDUSTRY STYLE.
  headingFont + colours: follow FONTS and INDUSTRY STYLE below (font and palette must fit the industry; brand colours first). Radii 0–24: classic/luxury → small, friendly/modern → larger; btnRadius ≥ 20 means pill buttons.
  why / why_fr: one short sentence for the business owner explaining the design choice.
- heroes: ["classic-immersive"] (the only hero design).
- widget: the chat / call button of the site. style "auto" (follows the design; good default), "glass" (premium, photo-heavy brands), "pill" (friendly local services), "bubble" (minimal), "avatar" (personal brands: coaches, agents, therapists), "tab" (very discreet: law, finance). avatar: "logo" when the logo is a clean symbol or monogram that reads small, else "initial".
- logoOnDark: how the logo shows over a dark photo: "chip" when it has its own solid background (JPG/JPEG logos, logos in a box) or many colours (it sits on a white chip), "white" when it is a single-colour mark on a transparent background (PNG/SVG) that reads well all white, "original" when it is already light-coloured or made for dark backgrounds.
- copy: section titles written for THIS business and industry (no generic or clinic wording unless it is a clinic), short and punchy, EN + natural Quebec French (_fr). svcEyebrow/aboutEyebrow/galEyebrow/revEyebrow/ctEyebrow: 1–3 words. Titles ≤ 8 words. svcSub, ctaText, ctSub, formSub: one sentence. formTitle = what the visitor sends (request a quote, book an appointment, reserve a table…). aboutTitle may include the business name. highlights / highlights_fr: 4 short real selling points (≤ 6 words each) from the facts (years in business, licensed, family owned, areas served…), never invented.
- lang: the language the demo opens in. "fr" ONLY when the business is clearly francophone (its website or listings are in French, or it is located in Quebec or a francophone community); otherwise "en" (English is the default).
- industry: one or two words in French (ex. "clinique dentaire", "paysagement").
- notes: in French, 1–3 short lines for the Quasar team: what was missing or uncertain and should be checked.

${FONT_GUIDE}

${INDUSTRY_GUIDE}`;

let webSearchTool = { type: 'web_search' };
async function respond(openai, params, useSearch) {
    const call = (p) => openai.responses.create(useSearch ? { ...p, tools: [webSearchTool] } : p).then(require('./cost').addResponse);
    try { return await call(params); }
    catch (e) {
        if (useSearch && webSearchTool.type === 'web_search' && /web_search/.test(e.message || '')) { webSearchTool = { type: 'web_search_preview' }; return call(params); }
        throw e;
    }
}

const HEX = /^#[0-9a-f]{6}$/i;
const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'demo';

async function uniqueSlug(name) {
    const base = slugify(name);
    for (let i = 0; i < 20; i++) {
        const slug = i ? `${base}-${i + 1}` : base;
        const snap = await db.collection('demos').where('slug', '==', slug).limit(1).get();
        if (snap.empty) return slug;
    }
    return `${base}-${Date.now().toString(36)}`;
}

function designFields(x, color, radius, t) {
    const style = x.style === 'immersive' ? 'immersive' : 'editorial';
    return {
        style, theme: style === 'immersive' ? 'full' : 'split',
        headingFont: FONT_KEYS.includes(x.headingFont) ? x.headingFont : (style === 'immersive' ? 'geist' : 'intertight'),
        primaryColor: color(x.primaryColor, '#B5A18C'), secondaryColor: color(x.secondaryColor, '#1A1A1A'), bgColor: color(x.bgColor, '#F9F8F6'),
        btnRadius: radius(x.btnRadius), cardRadius: radius(x.cardRadius), imgRadius: radius(x.imgRadius),
        designWhy: t(x.why, 300), designWhy_fr: t(x.why_fr, 300)
    };
}

function clean(d, site, { photos = [], google = null } = {}) {
    const allowed = new Set([...(site ? [site.ogImage, ...site.logos, ...site.icons, ...site.images.map(i => i.src)] : []), ...photos].filter(Boolean));
    const img = (u) => (u && allowed.has(u) ? u : '');
    const color = (c, fb) => (HEX.test(c || '') ? c.toUpperCase() : fb);
    const radius = (n) => Math.max(0, Math.min(40, Math.round(Number(n) || 0)));
    const t = (v, max = 1500) => str(v, max);
    const ds = Array.isArray(d.designs) ? d.designs : [];
    // One design only: always the immersive one (full-width photo hero)
    const d1 = { ...(ds[0] || {}), style: 'immersive' };
    const d2 = d1;
    return {
        clinicName: t(d.clinicName, 120), industry: t(d.industry, 60), lang: d.lang === 'fr' && !['es', 'ko'].includes(d.lang2) ? 'fr' : 'en', lang2: ['es', 'ko'].includes(d.lang2) ? d.lang2 : 'fr', websiteUrl: site?.url || t(d.websiteUrl, 300),
        ...designFields(d1, color, radius, t),
        altDesign: designFields(d2, color, radius, t),
        copy: Object.fromEntries([...COPY_KEYS.flatMap(k => [[k, t(d.copy?.[k], 300)], [k + '_fr', t(d.copy?.[k + '_fr'], 300)]]), ['highlights', (d.copy?.highlights || []).slice(0, 4).map(h => t(h, 80)).filter(Boolean)], ['highlights_fr', (d.copy?.highlights_fr || []).slice(0, 4).map(h => t(h, 80)).filter(Boolean)]]),
        email: t(d.email, 120), phone: t(d.phone, 40), address: t(d.address, 200), logoUrl: img(d.logoUrl),
        ...shortHero(d, t),
        heroCta: t(d.heroCta, 40), heroCta_fr: t(d.heroCta_fr, 40),
        heroImage: img(d.heroImage), aboutImage: img(d.aboutImage),
        aboutText: t(d.aboutText, 3000), aboutText_fr: t(d.aboutText_fr, 3000),
        services: (d.services || []).slice(0, 8).map(s => ({ title: t(s.title, 100), title_fr: t(s.title_fr, 100), price: t(s.price, 40), description: t(s.description, 800), description_fr: t(s.description_fr, 800), image: img(s.image) })).filter(s => s.title),
        reviews: (d.reviews || []).slice(0, 6).map(r => googleFix({ lang2: d.lang2, quote: t(r.quote, 600), quote_fr: t(r.quote_fr, 600), author: t(r.author, 80), role: t(r.role, 80), role_fr: t(r.role_fr, 80), rating: Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5))) }, google)).filter(r => r.quote && r.author),
        google: google && google.count ? { rating: Math.round(google.rating * 10) / 10, count: google.count, url: google.url || '' } : null,
        // The hero designs offered to the prospect, the chat widget and the logo display (all editable in the ERP)
        designs: [{ hero: 'classic-immersive', params: {} }],
        widget: { style: ['auto', 'pill', 'bubble', 'glass', 'tab', 'avatar'].includes(d.widget?.style) ? d.widget.style : 'auto', position: 'right', color: '', avatar: d.widget?.avatar === 'logo' && img(d.logoUrl) ? 'logo' : 'initial', photo: '', teaser: true, teaserDelay: 5, panel: 'auto' },
        // Logo on a transparent background by default (64 px computer, 48 px phone); a single-colour mark turns white on dark photos
        logo: { bg: 'none', color: 'original', shape: 'rounded', pad: 6, h: 64, hm: 48, darkUrl: '', show: 'logo' },
        gallery: [...new Set((d.gallery || []).map(img).filter(Boolean))].slice(0, 8),
        notes: t(d.notes, 600)
    };
}

// The hero text stays short (service + where, one short sentence): a long AI headline becomes "<first service> in <City, ST>",
// a subheading keeps its first sentence only
const placeOf = (address) => { const m = String(address || '').match(/([^,\d][^,]*),\s*([A-Z]{2})\b(?:\s+[\w -]{3,10})?\s*(?:,\s*(?:USA?|United States|Canada))?\s*$/); return m ? `${m[1].trim()}, ${m[2]}` : ''; };
const firstSentence = (v) => { const x = String(v || '').trim(); if (x.split(/\s+/).length <= 12) return x; const m = x.match(/^.{20,}?[.!?](?=\s)/); return (m ? m[0] : x).trim(); };
const words = (v) => String(v || '').trim().split(/\s+/).filter(Boolean).length;
function shortHero(d, t) {
    const place = placeOf(d.address), svc = (d.services || []).find(s => s && s.title);
    const head = (v, title, word) => { const h = t(v, 140); return words(h) <= 8 || !title || !place ? h : `${title} ${word} ${place}`; };
    const w2 = d.lang2 === 'es' ? 'en' : d.lang2 === 'ko' ? '' : 'à';
    return {
        heroHeadline: head(d.heroHeadline, svc?.title, 'in'),
        heroHeadline_fr: w2 ? head(d.heroHeadline_fr, svc?.title_fr, w2) : t(d.heroHeadline_fr, 140),
        heroSubhead: t(firstSentence(d.heroSubhead), 200), heroSubhead_fr: t(firstSentence(d.heroSubhead_fr), 200)
    };
}

// A review copied from Google keeps Google's rating and its exact original text (the AI only writes the translation)
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
function googleFix({ lang2, ...r }, google) {
    const g = (google?.reviews || []).find(x => sameName(x.author, r.author));
    if (!g) return r;
    const out = { ...r, rating: Math.max(1, Math.min(5, g.rating || r.rating)) };
    const own = g.text.length > 600 ? `${g.text.slice(0, 597).replace(/\s+\S*$/, '')}…` : g.text;
    if (g.lang === (['es', 'ko'].includes(lang2) ? lang2 : 'fr')) out.quote_fr = own; else if (g.lang === 'en') out.quote = own;
    return out;
}

// Reference images sent by the team with the request: data URLs (resized in the browser), at most 8
const REF_KINDS = ['photo', 'brand', 'inspiration'];
const MAGIC = { jpeg: (b) => b[0] === 0xff && b[1] === 0xd8, png: (b) => b.slice(0, 4).toString('hex') === '89504e47', webp: (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' };
function refImages(list) {
    return (Array.isArray(list) ? list : []).slice(0, 8).map(x => {
        const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(x?.data || ''));
        if (!m) return null;
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length < 200 || buf.length > 3_000_000 || !MAGIC[m[1]](buf)) return null;
        return { kind: REF_KINDS.includes(x.kind) ? x.kind : 'brand', ext: m[1] === 'jpeg' ? 'jpg' : m[1], mime: `image/${m[1]}`, data: x.data, buf, note: str(x.note, 200) };
    }).filter(Boolean);
}

async function generateDemo({ url, name, city, notes, images } = {}) {
    if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY manquant sur le serveur.');
    url = str(url, 500); name = str(name, 120); city = str(city, 120); notes = str(notes, 1500);
    if (!url && !name) throw new Error('Indiquez l\'adresse du site ou le nom de l\'entreprise.');
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const refs = refImages(images);

    // In parallel: read the site, find the Google listing (rating + real reviews), store the team's photos
    const { storeAt } = require('./images');
    const batch = require('crypto').randomUUID();
    const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
    const [crawled, google, photoUrls] = await Promise.all([
        url ? crawl(url).then(s => ({ s }), e => ({ e })) : Promise.resolve({}),
        withTimeout(require('./presence').googleReviews({ name, city, url }).catch(e => { console.warn('[Demos] Google reviews:', e.message); return null; }), 12000),
        Promise.all(refs.map((x, i) => x.kind === 'photo' ? storeAt(`demos/uploads/${batch}/${i + 1}.${x.ext}`, x.buf, x.mime).catch(e => { console.warn('[Demos] Photo upload:', e.message); return ''; }) : ''))
    ]);
    let site = crawled.s || null;
    // A site that blocks robots (403, Cloudflare…) or is down: the AI finds the business on the web instead
    if (crawled.e) console.warn('[Demos] Crawl failed, using web search:', crawled.e.message);
    refs.forEach((x, i) => { x.url = photoUrls[i] || ''; });
    const photos = refs.filter(x => x.kind === 'photo' && x.url);

    // Sites built in JavaScript give almost no text: let the AI search the web too
    const thin = !site || site.pages.reduce((n, p) => n + p.text.length, 0) < 800;
    const gReviews = (google?.reviews || []).map(v => ({ author: v.author, rating: v.rating, language: v.lang, when: v.when, text: v.text }));
    const brief = [
        name && `Business name: ${name}`, city && `City: ${city}`, notes && `Notes from the Quasar team: ${notes}`,
        crawled.e && url && `WEBSITE ${url} COULD NOT BE READ (${crawled.e.message}: it blocks automated visits or is down). Search the web for this exact address and the business behind it (the domain or the path often names the person or company), then its other public pages (brokerage profile, Google Business, Facebook, Instagram, LinkedIn, directories). Use only facts found there.`,
        site && `Website content (read just now; image list = "images", "logos", "icons", "ogImage"):\n${JSON.stringify({ ...site, images: site.images.map(i => `${i.src}${i.alt ? ` | ${i.alt}` : ''}`) }).slice(0, 60000)}`,
        google && `GOOGLE BUSINESS LISTING (real, from Google Maps): ${google.name || ''}${google.address ? `, address: ${google.address}` : ''}, rated ${google.rating}/5 from ${google.count} reviews.${gReviews.length ? `\nGOOGLE REVIEWS (real, exact text):\n${JSON.stringify(gReviews)}` : ''}`,
        photos.length && `Team photos (real photos of this business, allowed image URLs; they are attached below as PHOTO 1, 2…):\n${photos.map((x, i) => `PHOTO ${i + 1}: ${x.url}${x.note ? ` | ${x.note}` : ''}`).join('\n')}`,
        thin && `${site ? 'The website gave little text. ' : 'No website content available. '}Use web search to find the business's official website and public listings (Google Business, Facebook, directories) and use what you find.${site || photos.length ? '' : ' Image fields must be "" (no image list).'}`
    ].filter(Boolean).join('\n\n');

    // The images themselves go with the request (vision), each one after its label
    const n = { photo: 0, brand: 0, inspiration: 0 };
    const content = [{ type: 'input_text', text: brief }];
    for (const x of refs) {
        if (x.kind === 'photo' && !x.url) continue;
        n[x.kind]++;
        content.push({ type: 'input_text', text: `${x.kind.toUpperCase()} ${n[x.kind]}${x.note ? ` (${x.note})` : ''}:` }, { type: 'input_image', image_url: x.data, detail: x.kind === 'brand' ? 'high' : 'low' });
    }

    // Called straight on the function (not through the 60 s Hosting proxy): web search may take up to ~100 s
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: thin ? 180000 : 90000, maxRetries: 1 });
    const r = await respond(openai, {
        model: MODEL, instructions: INSTRUCTIONS, input: content.length > 1 ? [{ role: 'user', content }] : brief,
        reasoning: { effort: 'low' },
        text: { format: { type: 'json_schema', name: 'demo', schema: SCHEMA, strict: true } }
    }, thin);

    let data;
    try { data = JSON.parse(r.output_text || '{}'); } catch (_) { throw new Error('Réponse de l\'IA illisible, réessayez.'); }
    const demo = clean(data, site, { photos: photos.map(x => x.url), google });
    if (!demo.google) delete demo.google;
    // The state / province must be in the address (the site shows "City, ST"): the Google listing's address otherwise
    const hasRegion = (a) => /\b[A-Z]{2}\b,?\s*(\d{5}|[A-Z]\d[A-Z])/.test(String(a || ''));
    if (google?.address && !hasRegion(demo.address)) demo.address = String(google.address).replace(/,\s*(USA|United States|Canada)$/i, '').slice(0, 200);
    if (!demo.clinicName) demo.clinicName = name || site?.title || 'Démo';
    demo.slug = await uniqueSlug(demo.clinicName);
    return { demo, source: { blocked: crawled.e ? crawled.e.message : null, url: site?.url || null, pages: site?.pages.length || 0, images: site?.images.length || 0, webSearch: thin, refs: refs.length, google: google ? { rating: google.rating, count: google.count, reviews: google.reviews.length } : null } };
}

// ---------- Router ----------

function mountDemos(app, { verifyToken }) {
    const router = express.Router();
    router.use(express.json({ limit: '200kb' }));
    const staff = (req, res, next) => (req.user && req.user.role !== 'client') ? next() : res.status(403).json({ success: false, error: 'Réservé à l\'équipe.' });

    // Demo ↔ lead (prospect) link — see leadlink.js
    require('./leadlink').mountLeadLink(router, { verifyToken, staff });
    // Batch of draft demos from a spreadsheet of leads — see batch.js
    require('./batch').mountBatch(router, { verifyToken, staff });

    router.post('/generate', verifyToken, staff, async (req, res) => {
        try {
            const out = await generateDemo(req.body || {});
            // Spa / med spa / esthetics / nails / massage…: online booking on by default (the ERP editor shows it, still switchable)
            // The lead it is made for (Cold calling, Leads): its category, Google types and hunter query count too
            const leadId = /^[\w-]{1,60}$/.test(String(req.body?.leadId || '')) ? req.body.leadId : '';
            const lead = leadId ? await db.collection('leads').doc(leadId).get().then(s => s.data() || {}).catch(() => ({})) : {};
            const beauty = out?.demo && require('./beauty').applyBookingDefault(out.demo, lead, { business_name: req.body?.name || '' });
            if (beauty) out.demo.notes = [out.demo.notes, `Réservation en ligne activée par défaut (beauté / bien-être : ${beauty}).`].filter(Boolean).join('\n');
            res.json({ success: true, ...out });
        }
        catch (e) { console.error('[Demos]', e.message); res.status(400).json({ success: false, error: /timed? ?out|aborted|connection error|fetch failed|econnreset/i.test(e.message) ? 'L\'IA a pris trop de temps ou la connexion a été interrompue, réessayez.' : e.message }); }
    });

    // Pages of the offer, and second language of a demo — see pages.js (called straight on the function, not through the 60 s proxy)
    const big = express.json({ limit: '2mb' });
    for (const [path, fn] of [['/pages', 'buildPages'], ['/translate', 'translateDemo']]) router.post(path, verifyToken, staff, big, async (req, res) => {
        try { res.json({ success: true, ...(await require('./pages')[fn](req.body || {})) }); }
        catch (e) { console.error('[Demo pages]', e.message); res.status(e.status || 400).json({ success: false, error: /timed? ?out|aborted/i.test(e.message) ? 'L\'IA a pris trop de temps, réessayez.' : e.message }); }
    });

    // Demo assistant: edit the demo open in the editor by talking to the AI (with images) — see assistant.js
    router.post('/assistant', verifyToken, staff, async (req, res) => {
        try {
            const out = await require('./assistant').demoAssistant(req.body || {});
            // The conversation is kept on the demo, visible to the whole team (see assistant-log.js)
            await require('./assistant-log').save(req.body?.demo?.id, req.user, { text: req.body?.message, images: (req.body?.images || []).length }, out).catch(e => console.warn('[Demo assistant log]', e.message));
            res.json({ success: true, ...out });
        }
        catch (e) { console.error('[Demo assistant]', e.message); res.status(e.status || 400).json({ success: false, error: /timed? ?out|aborted/i.test(e.message) ? 'L\'IA a pris trop de temps, réessayez.' : e.message }); }
    });
    router.get('/:id/assistant/log', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, messages: await require('./assistant-log').list(req.params.id) }); }
        catch (e) { res.status(e.status || 400).json({ success: false, error: e.message }); }
    });

    // Photo for the demo open in the editor (not written on the demo: the editor puts it in the form) — images.js
    router.post('/images/draft', verifyToken, staff, express.json({ limit: '2mb' }), async (req, res) => {
        try { res.json({ success: true, ...(await require('./images').draftImage(req.body?.demo, req.body || {})) }); }
        catch (e) { console.error('[Demo images draft]', e.message); res.status(e.status || 400).json({ success: false, error: /timed? ?out|aborted/i.test(e.message) ? 'L\'image a pris trop de temps, réessayez.' : /safety|moderation|rejected/i.test(e.message) ? 'Image refusée par le filtre de sécurité, réessayez.' : e.message }); }
    });

    // AI audit of the demo open in the editor: what to fix before sending it to the prospect — audit.js
    router.post('/audit', verifyToken, staff, express.json({ limit: '2mb' }), async (req, res) => {
        try { res.json({ success: true, ...(await require('./audit').auditDemo(req.body?.demo)) }); }
        catch (e) { console.error('[Demo audit]', e.message); res.status(e.status || 400).json({ success: false, error: /timed? ?out|aborted/i.test(e.message) ? 'L\'IA a pris trop de temps, réessayez.' : e.message }); }
    });

    // Demo ERP: AI config + fictional data (part = core, then activity)
    router.post('/:id/erp/generate', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./erp').generateErp(req.params.id, req.body?.part === 'activity' ? 'activity' : 'core')) }); }
        catch (e) { console.error('[Demos ERP]', e.message); res.status(e.status || 400).json({ success: false, error: /timed? ?out|aborted/i.test(e.message) ? 'L\'IA a pris trop de temps, réessayez.' : e.message }); }
    });

    // AI images (staff): one slot per request — hero, about, service:<i>, gallery
    router.post('/:id/images', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./images').generateImage(req.params.id, req.body || {})) }); }
        catch (e) { console.error('[Demo images]', e.message); res.status(e.status || 400).json({ success: false, error: /timed? ?out|aborted/i.test(e.message) ? 'L\'image a pris trop de temps, réessayez.' : /safety|moderation|rejected/i.test(e.message) ? 'Image refusée par le filtre de sécurité, réessayez.' : e.message }); }
    });

    // Hero video (staff): compresses an uploaded raw video in Storage (or URL) to a 5 s silent 720p MP4 + WebP poster
    router.post('/hero-video', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./hero-video').compressHeroVideo(req.body || {})) }); }
        catch (e) { console.error('[Demo hero video]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    });

    // Hero video generated by Veo (staff click per demo only): GET = prompt + cost before the run, POST = start, /poll = finish
    const veoErr = (res, e) => { console.error('[Hero Veo]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); };
    router.get('/:id/hero-veo', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./hero-veo').info(req.params.id)) }); } catch (e) { veoErr(res, e); }
    });
    router.post('/:id/hero-veo', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, job: await require('./hero-veo').start(req.params.id, req.user, req.body || {}) }); } catch (e) { veoErr(res, e); }
    });
    router.post('/:id/hero-veo/poll', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, job: await require('./hero-veo').poll(req.params.id) }); } catch (e) { veoErr(res, e); }
    });

    // Live AI agent of a demo (public: website chat + "Test the agent"), rate limited in agent.js
    router.post('/:id/agent', async (req, res) => {
        try { res.json({ success: true, ...(await require('./agent').agentChat(req.params.id, req.body || {}, { ip: String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim() })) }); }
        catch (e) {
            if (e.status === 429) return res.status(429).json({ success: false, error: e.message === 'limit' ? 'daily_limit' : 'rate_limit' });
            console.error('[Demos agent]', e.message);
            res.status(e.status || 400).json({ success: false, error: e.status === 404 ? 'not_found' : 'error' });
        }
    });

    // Presentation video: staff asks for it (manual only), the renderDemoVideo function makes it — see video-job.js
    router.post('/:id/video', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./video-job').requestVideo(req.params.id, req.user, { format: req.body?.format })) }); }
        catch (e) { res.status(e.status || 400).json({ success: false, error: e.message }); }
    });
    router.get('/:id/video/captions.vtt', async (req, res) => {
        try { res.set('Cache-Control', 'public, max-age=300').type('text/vtt').send(await require('./video-job').captions(req.params.id)); }
        catch (e) { res.status(e.status || 400).type('text/plain').send(''); }
    });
    // An image fetched for the ERP (logo cut-out in the browser: other sites' images can't be read by the page)
    router.get('/fetch-image', verifyToken, staff, async (req, res) => {
        try {
            const url = String(req.query.url || '');
            if (!/^https:\/\/[^\s]+$/i.test(url)) throw Object.assign(new Error('URL invalide.'), { status: 400 });
            const r = await require('axios').get(url, { responseType: 'arraybuffer', timeout: 15000, maxContentLength: 8e6, headers: { 'User-Agent': 'Mozilla/5.0 (Quasar ERP)' } });
            const type = String(r.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
            if (!/^image\/(png|jpeg|webp|gif|avif|svg\+xml)$/.test(type)) throw Object.assign(new Error('Ce n’est pas une image.'), { status: 400 });
            res.set('Cache-Control', 'private, max-age=300').type(type).send(Buffer.from(r.data));
        } catch (e) { res.status(e.status || 400).json({ success: false, error: e.message }); }
    });

    // The demo as the client's own website (ZIP for a new Firebase project) — see export.js
    router.post('/:id/export', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./export').exportSite(req.params.id, req.user, req.body || {})) }); }
        catch (e) { console.error('[Demo export]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    });

    // Sending the video to the prospect, and what they do with it — see tracking.js
    router.get('/history', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./tracking').history({ demoId: req.query.demo || '', limit: req.query.limit })) }); }
        catch (e) { console.error('[Demo history]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    });
    router.post('/:id/send', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./tracking').sendVideo(req.params.id, req.user, req.body || {})) }); }
        catch (e) { console.error('[Demo send]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    });
    // Pings from the video page and the demo site (sendBeacon posts text/plain)
    router.post('/:id/track', express.text({ type: 'text/plain', limit: '4kb' }), async (req, res) => {
        try {
            const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
            res.json({ success: true, ...(await require('./tracking').track(req.params.id, body, { ua: String(req.headers['user-agent'] || ''), headers: req.headers })) });
        } catch (e) { res.status(e.status || 400).json({ success: false, error: e.status ? e.message : 'bad_request' }); }
    });
    router.post('/:id/video/view', async (req, res) => {
        try { res.json({ success: true, ...(await require('./video-job').countView(req.params.id, String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim())) }); }
        catch (e) { res.status(e.status || 400).json({ success: false, error: e.message }); }
    });

    // Prospect asks Quasar for a discovery call from their demo (public) — see discovery.js
    router.post('/:id/discovery', async (req, res) => {
        try { res.json({ success: true, ...(await require('./discovery').requestDiscovery(req.params.id, req.body || {}, { ip: String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim() })) }); }
        catch (e) { if (e.status !== 400) console.error('[Demo discovery]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    });

    // Public endpoint for demo sites (fallback when firestore.googleapis.com is blocked by client adblockers / content filters)
    router.get('/public/:slugOrId', async (req, res) => {
        try {
            const target = String(req.params.slugOrId || '').trim().toLowerCase();
            if (!target) return res.status(400).json({ success: false, error: 'target_required' });

            // 1. Check direct doc ID
            let snap = await db.collection('demos').doc(req.params.slugOrId).get();
            if (snap.exists) {
                return res.json({ success: true, demo: { ...snap.data(), id: snap.id } });
            }

            // 2. Query by slug
            const querySnap = await db.collection('demos').where('slug', '==', target).limit(1).get();
            if (!querySnap.empty) {
                const doc = querySnap.docs[0];
                return res.json({ success: true, demo: { ...doc.data(), id: doc.id } });
            }

            // 3. Fallback: match slug with or without hyphens (e.g. mpower-fitness <-> m-power-fitness)
            const cleanTarget = target.replace(/[^a-z0-9]/g, '');
            if (cleanTarget.length >= 3) {
                const allRecent = await db.collection('demos').limit(100).get();
                for (const doc of allRecent.docs) {
                    const s = String(doc.data().slug || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                    if (s && s === cleanTarget) {
                        return res.json({ success: true, demo: { ...doc.data(), id: doc.id } });
                    }
                }
            }

            return res.status(404).json({ success: false, error: 'not_found' });
        } catch (e) {
            console.error('[Demo public lookup error]', e.message);
            res.status(500).json({ success: false, error: 'server_error' });
        }
    });

    // Confirmation email of the demo site's request form (public, one email per fresh request) — see mockup-email.js
    router.post('/:id/mockup-email', async (req, res) => {
        try { res.json({ success: true, ...(await require('./mockup-email').sendMockupEmail(req.params.id, req.body || {})) }); }
        catch (e) { if (!e.status) console.error('[Demo mockup email]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    });

    // Voice agent (Vapi web call): 5 calls per demo for its whole life, 2 min each — see voice.js
    const voiceIpHits = new Map();
    const voiceIpOk = (req) => {
        const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
        const now = Date.now(); const hits = (voiceIpHits.get(ip) || []).filter(x => now - x < 3600e3);
        if (hits.length >= 10) return false; hits.push(now); voiceIpHits.set(ip, hits); if (voiceIpHits.size > 5000) voiceIpHits.clear(); return true;
    };
    const voiceErr = (res, e) => {
        if (e.status === 429) return res.status(429).json({ success: false, error: e.message === 'exhausted' ? 'exhausted' : 'rate_limit' });
        console.error('[Demo voice]', e.message);
        res.status(e.status === 404 ? 404 : 400).json({ success: false, error: e.status === 404 ? 'not_found' : 'error' });
    };
    router.post('/:id/voice/start', async (req, res) => {
        if (!voiceIpOk(req)) return res.status(429).json({ success: false, error: 'rate_limit' });
        try { res.json({ success: true, ...(await require('./voice').startCall(req.params.id)) }); } catch (e) { voiceErr(res, e); }
    });
    router.post('/:id/voice/offer', async (req, res) => {
        try { res.json({ success: true, ...(await require('./voice').offerCall(req.params.id, req.body || {})) }); } catch (e) { voiceErr(res, e); }
    });
    router.post('/:id/voice/release', async (req, res) => {
        if (!voiceIpOk(req)) return res.status(429).json({ success: false, error: 'rate_limit' });
        try { res.json({ success: true, ...(await require('./voice').releaseCall(req.params.id)) }); } catch (e) { voiceErr(res, e); }
    });
    router.post('/:id/voice/summary', async (req, res) => {
        try { res.json({ success: true, ...(await require('./voice').summarizeCall(req.params.id, req.body || {})) }); } catch (e) { voiceErr(res, e); }
    });
    router.delete('/:id/voice', verifyToken, staff, async (req, res) => {
        try { res.json({ success: true, ...(await require('./voice').deleteVoice(req.params.id)) }); } catch (e) { voiceErr(res, e); }
    });

    app.use('/api/demos', router);
    console.log('[Demos] Routes mounted on /api/demos');
}

module.exports = { mountDemos, generateDemo, refImages, googleFix, respond, FONT_KEYS, COPY_KEYS, _crawl: crawl, _extract: extract, _fetchPage: fetchPage, _uniqueSlug: uniqueSlug, _slugify: slugify, _clean: clean };
