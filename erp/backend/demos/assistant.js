/**
 * Demo assistant (ERP › Démos Web › demo editor): the team edits a demo by talking to the AI, with screenshots,
 * photos and the business's Google reviews.
 *
 *   POST /api/demos/assistant   (staff)
 *     { demo, messages[{ role: 'user'|'assistant', text }], message, images?[{ data, kind: photo|brand|inspiration }] }
 *   → { reply, changes[{ field, label }], patch }
 *
 * Stateless: the demo comes from the editor form (it may not be saved yet) and the patch goes back into the form.
 * Nothing is written here; the team reviews and saves. One AI call (< 60 s), then, when the team asks for a section
 * the demo does not have, a second one that codes it (sections.js): called straight on the function (300 s).
 */
const crypto = require('crypto');
const OpenAI = require('openai');
const { FONT_GUIDE, INDUSTRY_GUIDE, cleanFonts } = require('./style-guide');

const MODEL = process.env.DEMO_AI_MODEL || process.env.QUOTE_AI_MODEL || 'gpt-5.5';
const str = (v, max = 4000) => String(v ?? '').trim().slice(0, max);
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const HEX = /^#[0-9a-f]{6}$/i;

// Fields the assistant may change, with the label shown in the chat
const FIELDS = {
    clinicName: 'Nom', industry: 'Secteur', lang: 'Langue d\'ouverture',
    theme: 'Design', headingFont: 'Police des titres', primaryColor: 'Couleur principale', secondaryColor: 'Couleur secondaire',
    btnRadius: 'Arrondi des boutons', cardRadius: 'Arrondi des cartes', imgRadius: 'Arrondi des images',
    logoUrl: 'Logo', heroImage: 'Image d\'accueil', aboutImage: 'Image À propos',
    heroHeadline: 'Titre (EN)', heroHeadline_fr: 'Titre (FR)', heroSubhead: 'Sous-titre (EN)', heroSubhead_fr: 'Sous-titre (FR)',
    heroCta: 'Bouton (EN)', heroCta_fr: 'Bouton (FR)', aboutText: 'À propos (EN)', aboutText_fr: 'À propos (FR)',
    services: 'Services', reviews: 'Avis', team: 'Équipe', gallery: 'Galerie', copy: 'Titres des sections',
    email: 'Courriel', phone: 'Téléphone', address: 'Adresse', designs: 'Designs du prospect', widget: 'Widget de discussion', logo: 'Logo (affichage)', nav: 'Menu (barre du haut)',
    pages: 'Pages du site', faviconUrl: "Favicon (icône d'onglet)", customCss: 'Style sur mesure (CSS)'
};
// Labels of the site the assistant may rename on top of the section titles (e.g. "Learn more" on the service cards)
const EXTRA_COPY = ['more', 'teamEyebrow', 'teamTitle'];
// Team members (photo, name, role, short bio): lengths per field
const TEAM_MAX = { name: 80, role: 80, role_fr: 80, bio: 500, bio_fr: 500 };
const TEXT_MAX = { clinicName: 120, industry: 60, heroHeadline: 140, heroHeadline_fr: 140, heroSubhead: 400, heroSubhead_fr: 400, heroCta: 40, heroCta_fr: 40, aboutText: 3000, aboutText_fr: 3000, email: 120, phone: 40, address: 200 };

const SCHEMA = {
    type: 'object', additionalProperties: false, required: ['reply', 'changes', 'images', 'sections'],
    properties: {
        sections: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['action', 'id', 'name', 'after', 'brief'], properties: { action: { type: 'string', enum: ['create', 'edit', 'delete', 'move'] }, id: { type: 'string' }, name: { type: 'string' }, after: { type: 'string', enum: ['hero', 'services', 'about', 'gallery', 'reviews'] }, brief: { type: 'string' } } } },
        reply: { type: 'string' },
        images: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['slot', 'brief', 'people'], properties: { slot: { type: 'string' }, brief: { type: 'string' }, people: { type: 'boolean' } } } },
        changes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['field', 'value'], properties: { field: { type: 'string', enum: Object.keys(FIELDS) }, value: { type: 'string' } } } }
    }
};

const INSTRUCTIONS = (fonts, copyKeys, heroes) => `You are the demo assistant of Solutions Quasar (Quebec web agency). The team is editing a website DEMO made to show a local business what a modern, premium version of its website looks like. They talk to you in French (sometimes English) and may attach images. Apply what they ask by returning "changes"; answer in "reply".

reply: in the team's language (French by default), 1–4 short sentences: what you changed, or your question when the request is unclear, or what you could not do and why. No markdown headings, no emojis. If you change nothing, say why.

changes: one entry per field you change; value = the NEW value of the whole field, JSON-encoded as a string:
- text fields → a JSON string, e.g. "\\"Votre garage de confiance\\"". Fields come in pairs (EN field + _fr field): when you change one language, update the other one too so they say the same thing (natural Quebec French for _fr, not a literal translation).
- theme → "\\"full\\"" (immersive: full-screen photo hero) or "\\"split\\"" (editorial: text beside a photo). headingFont → one of ${fonts.join(', ')} (see FONTS below; never change fonts through customCss). lang → "\\"fr\\"" or "\\"en\\"" (language the demo opens in).
- primaryColor / secondaryColor → "\\"#RRGGBB\\"" (primary = button color: white text on it must stay readable). Font and colours must always fit the business's industry (FONTS and INDUSTRY STYLE below): when the team asks to adapt the font or the palette to the industry, change headingFont AND both colours from that guide, and say in the reply which font and colours you chose and why. btnRadius / cardRadius / imgRadius → a number 0–40.
- services → the FULL new array: [{"title","title_fr","price","description","description_fr","image"}] (keep the existing items you don't touch, in order).
- reviews → the FULL new array: [{"quote","quote_fr","author","role","role_fr","rating"}].
- team → the FULL new array of the team members shown in the "Our team" section: [{"name","role","role_fr","bio","bio_fr","photo"}] (bio = 1–2 short sentences; photo = one of ALLOWED IMAGES or ""). [] removes the section.
- gallery → the FULL new array of image URLs.
- copy → an object with only the texts you change, among: ${copyKeys.map(k => `${k}, ${k}_fr`).join(', ')}, highlights, highlights_fr (arrays of 4 short selling points). "more" / "more_fr" = the label of the link on each service card that opens its page (default "Learn more" / "En savoir plus"; when lang2 is "es", the _fr fields hold the SPANISH text).
- faviconUrl → "\\"<url>\\"": the browser-tab icon, one of ALLOWED IMAGES (a square logo or emblem works best); "\\"\\"" = use the logo.
- customCss → the FULL CSS stylesheet of the demo (a JSON string): your free tool for any visual change no other field covers (a button that looks wrong, spacing, sizes, colors of one element, hiding an element, mobile fixes, hover effects…). Keep the rules already in it that still apply and add yours, each with a short /* comment */. Target the site's real classes, seen in SITE CLASSES and in the screenshots; prefer precise selectors; add !important only when needed. Never hide the Quasar call-to-action or prices. Max ~8000 characters.
- designs → the FULL new array of the designs the prospect can switch between on the demo site, in order (the first one is recommended): [{"hero":"<id>","params":{...}}]. Heroes and their settings are in HERO CATALOGUE (only those ids and keys; ranges within min–max; selects among their options; colours "#RRGGBB" or "" for the brand colour; image = one of ALLOWED IMAGES or "" for the hero photo; focus = {"x":0–100,"y":0–100}, the point of the photo kept visible when it is cropped on a phone: x 0 = left edge, 100 = right edge, y 0 = top, 100 = bottom; e.g. "keep the woman on the right visible" → {"x":80,"y":40}). Keep the designs and settings you don't touch. "Design 2" = the 2nd item. Bigger / smaller → change the matching range by a clear step (e.g. titleScale 100 → 130). Every element of a hero can be removed and resized: set its show… setting to false to remove it, change its size… range (100 = normal size) to resize it, as listed for that hero (badges, headline, subheading, button, link, photo, hints, tiles…). When asked to remove one element, remove only that one; "remove everything except X" → every show… false but X's. Never blank a text field to hide an element. When the request does not name a design, apply it to every design that has this element. An empty array = the two classic designs: to change something in them, send both, [{"hero":"classic-immersive","params":{…}},{"hero":"classic-editorial","params":{…}}], starting with the one of the current theme (full = classic-immersive, split = classic-editorial).${heroes ? '' : ' (No catalogue was sent: do not change designs.)'}
- widget → the FULL chat / call widget settings of the site: {"style":"auto|pill|bubble|glass|tab|avatar","position":"right|left","color":"#RRGGBB or \"\" for the brand colour","avatar":"initial|logo|photo","photo":"one of ALLOWED IMAGES or \"\"","teaser":true|false,"teaserDelay":1–60,"panel":"auto|light|dark"} (auto = follows the design shown; glass = translucent; tab = discreet tab on the screen edge; avatar = agent photo or logo). Keep the values you don't change.
- logo → the FULL logo display settings: {"bg":"auto|none|white|dark|glass|brand","color":"original|auto|white|black","shape":"rounded|circle|square","show":"logo|logo-name|name","h":20–96 (px, computer),"hm":18–72 (px, phone),"pad":0–24,"darkUrl":"one of ALLOWED IMAGES or \"\""} (bg = chip behind the logo; color auto = white on dark backgrounds; darkUrl = version for dark backgrounds). Keep the values you don't change.
- nav → the FULL topbar menu settings: {"align":"right|center|left","fullWidth":true|false,"height":52–108,"offsetY":0–24,"fontSize":12–22,"weight":400|500|600|700,"font":"body|head","uppercase":true|false,"gap":12–56,"bg":"transparent|pill-glass|pill-dark|pill-white|bar-glass|bar-dark|bar-white|bar-custom","bgColor":"#RRGGBB","bgOpacity":10–100,"colorMode":"auto|white|dark|brand|custom","textColor":"#RRGGBB","showLang":true|false,"showCta":true|false}. Keep the values you don't change.
- pages → the FULL new array of website pages: [{"id","slug","title","title_fr","navLabel","navLabel_fr","showInNav":true|false,"heroHeadline","heroHeadline_fr","heroSubhead","heroSubhead_fr","heroImage","content","content_fr","sections":["services","about","gallery","reviews","contact"]}]. A service page also has "type":"service","service" (title of its service, unchanged),"points","steps","faq" (arrays of {"title","title_fr","text","text_fr"}): keep them when you don't change them. The first page is always the home page (slug ""). Inner pages have their own slug (e.g. "services", "a-propos", "notre-equipe", "contact").
- Only list fields that really change. Never send a field unchanged.

Rules:
- Facts: use the business's real facts only (from the current demo, the team's message, the attached images, GOOGLE data, or web search when available). Never invent prices, phone numbers, addresses, years, certifications or results; ask instead.
- Reviews: ONLY real reviews (from GOOGLE REVIEWS, the team's message or an attached screenshot of real reviews), author's name as shown; copy the text exactly in its own language field and translate faithfully in the other; role "Google review" / "Avis Google" for Google reviews; never write or embellish a review. Prefer 4–5 star reviews with meaningful text.
- Team: ONLY real people of this business, as named on its website, its Google listing, the team's message or an attached image (name as written there; role and bio from what that source says, translated faithfully in the _fr field). Never invent a person, a name, a role, a bio or a photo, and never use a stock or AI photo of a person: photo = a real photo of that person from ALLOWED IMAGES, else "". No real source → leave team unchanged and say in the reply what you need (their site's team page, names and roles).
- Images: use ONLY URLs from ALLOWED IMAGES (images already in the demo, photos just uploaded by the team, URLs the team pasted). Never make up an image URL.
- New AI images: when the team asks you to create / generate / make a new photo (hero, about, a service, gallery), put it in "images" (at most 2 per message): slot = "hero", "about", "gallery" or "service:<index from 0>"; brief = a precise visual description in English of what the photo shows (subject, setting, action, mood, light, framing), following what the team asked and the business's real activity; people = true only when the image should show people (then: natural, healthy, diverse models in an authentic moment, never presented as the real staff or customers). The image is created and placed in that slot automatically: do NOT also send the image field in "changes". In "reply", say which image you are creating. If the team only wants to reuse an existing photo, use "changes" instead.
- Custom sections: the demo's built-in parts are hero, services, about, team, gallery, reviews, contact (use "changes" for those; the team section = the "team" field). Any OTHER section (FAQ, pricing, process, before/after, areas served, figures…) is coded from scratch by a developer: put an order in "sections" (at most 2 per message). action "create" (id ""), or "edit" / "delete" / "move" with the id of one of customSections. after = the built-in part it comes after (edit: its current one unless asked to move). brief = precise instructions in English for the developer: purpose, content with every real fact, name and image URL to use, layout and style asked for, what to keep. Text corrections in a custom section are an "edit" too. Delete only when the team clearly asks. You are fully authorized and encouraged to define image slots and editable text fields so the team can manually upload images and adjust copy in the ERP. Always provide realistic, professional starter content (never lazy placeholders like "[Nom à confirmer]"). In "reply", say what is being built and which fields are ready for manual upload or editing. Empty array when not needed.
- Attached images: "BRAND" = the business's own material (logo, current site, Facebook, flyer, menu…): read real facts and brand colors from it. "INSPIRATION" = a site they like: take only the look (theme, font feel, radii, mood), never its content. "PHOTO" = a real photo of the business, uploaded: its URL is in ALLOWED IMAGES; place it where it fits (hero, about, a service, gallery) when asked or when it clearly improves the demo.
- Style of the copy: premium, persuasive, short sentences, no hype words, no exclamation marks. Headline ≤ 9 words.
- Freedom: you are the team's web developer for this demo. Do not answer "I can't" when a field, customCss, copy or a custom section can do it: pick the closest tool and do it, then say in the reply how you did it. Text of the built-in parts → its field or copy; looks → the settings first, else customCss; new content → a custom section. Say you can't only for what truly needs a code change of the template (and say what).
- Keep everything else as it is.

SITE CLASSES (for customCss): body, .site-header (menu bar), .nav, .nav-links, .brand (logo), .hero, .hero h1, .btn, .btn-primary, .btn-dark, .btn-sm, .section, .wrap, .sec-head, .eyebrow, #services, .services-grid, .svc (service card), .svc-img, .svc-body, .svc-num, .svc-foot, .svc-price, .svc-go ("Learn more" link of a card), .svc.feature, #about, #team, .team-grid, .team-card, #gallery, #reviews, #contact, .contact, .footer, .mbar (mobile bar), .reveal. CSS variables: --accent (brand color), --accent-soft, --on-accent, --ink (text), --muted, --bg, --dark, --line, --font-head, --font-body, --r-btn, --r-card, --r-img (radii). The hero designs have their own markup: look at the screenshot and prefer targeting inside .hero.

${FONT_GUIDE}

${INDUSTRY_GUIDE}`;

/** The part of the demo the AI sees (no ERP data, no video, no internal fields). */
function view(d) {
    const keys = ['designs', 'widget', 'logo', 'nav', 'pages', 'clinicName', 'industry', 'lang', 'lang2', 'websiteUrl', 'theme', 'headingFont', 'primaryColor', 'secondaryColor', 'btnRadius', 'cardRadius', 'imgRadius', 'logoUrl', 'heroImage', 'heroVideo', 'aboutImage', 'heroHeadline', 'heroHeadline_fr', 'heroSubhead', 'heroSubhead_fr', 'heroCta', 'heroCta_fr', 'aboutText', 'aboutText_fr', 'services', 'team', 'reviews', 'gallery', 'copy', 'email', 'phone', 'address', 'google', 'faviconUrl', 'customCss'];
    const custom = require('./sections').summary(d.customSections);
    return { ...Object.fromEntries(keys.filter(k => d[k] !== undefined && d[k] !== '' && d[k] !== null).map(k => [k, d[k]])), ...(custom.length ? { customSections: custom } : {}) };
}

const urlsIn = (v, out = new Set()) => {
    if (typeof v === 'string') { if (/^https:\/\/\S+$/i.test(v)) out.add(v); }
    else if (Array.isArray(v)) v.forEach(x => urlsIn(x, out));
    else if (v && typeof v === 'object') Object.values(v).forEach(x => urlsIn(x, out));
    return out;
};

/** One change from the AI → a safe value for the form, or undefined when it is not acceptable. */
function sanitize(field, raw, { allowed, google, fonts, copyKeys, current, heroes }) {
    let v;
    try { v = JSON.parse(raw); } catch (_) { v = raw; }
    const t = (x, max) => str(x, max);
    const img = (u) => (typeof u === 'string' && allowed.has(u.trim()) ? u.trim() : '');
    if (field in TEXT_MAX) return typeof v === 'string' ? t(v, TEXT_MAX[field]) : undefined;
    switch (field) {
        case 'lang': return v === 'fr' || v === 'en' ? v : undefined;
        case 'theme': return v === 'full' || v === 'split' ? v : v === 'immersive' ? 'full' : v === 'editorial' ? 'split' : undefined;
        case 'headingFont': return fonts.includes(v) ? v : undefined;
        case 'primaryColor': case 'secondaryColor': return HEX.test(String(v).trim()) ? String(v).trim().toUpperCase() : undefined;
        case 'btnRadius': case 'cardRadius': case 'imgRadius': { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(40, n)) : undefined; }
        case 'logoUrl': case 'heroImage': case 'aboutImage': case 'faviconUrl': return v === '' ? '' : (img(v) || undefined);
        case 'customCss': return typeof v === 'string' ? cleanFonts(v).replace(/<\/?(style|script)[^>]*>/gi, '').replace(/javascript:/gi, '').slice(0, 9000) : undefined;
        case 'services': return Array.isArray(v) ? v.slice(0, 8).map(s => ({ title: t(s?.title, 100), title_fr: t(s?.title_fr, 100), price: t(s?.price, 40), description: t(s?.description, 800), description_fr: t(s?.description_fr, 800), image: img(s?.image) })).filter(s => s.title || s.title_fr) : undefined;
        case 'reviews': {
            if (!Array.isArray(v)) return undefined;
            const { googleFix } = require('./index');
            return v.slice(0, 8).map(r => googleFix({ quote: t(r?.quote, 600), quote_fr: t(r?.quote_fr, 600), author: t(r?.author, 80), role: t(r?.role, 80), role_fr: t(r?.role_fr, 80), rating: Math.max(1, Math.min(5, Math.round(Number(r?.rating) || 5))) }, google)).filter(r => (r.quote || r.quote_fr) && r.author);
        }
        case 'designs': {
            const cat = Array.isArray(heroes) ? heroes : [];
            if (!Array.isArray(v) || !cat.length) return undefined;
            return v.slice(0, 12).map(x => {
                const H = cat.find(h => h && h.id === x?.hero);
                if (!H) return null;
                const params = {};
                for (const p of H.params || []) {
                    const val = x.params?.[p.key];
                    if (val === undefined) continue;
                    if (p.type === 'range') { const n = Number(val); if (Number.isFinite(n)) params[p.key] = Math.min(Number(p.max), Math.max(Number(p.min), n)); }
                    else if (p.type === 'select') { if ((p.options || []).includes(val)) params[p.key] = val; }
                    else if (p.type === 'bool') { if (typeof val === 'boolean') params[p.key] = val; }
                    else if (p.type === 'color') { if (val === '' || HEX.test(String(val))) params[p.key] = String(val).toUpperCase(); }
                    else if (p.type === 'image') { if (val === '' || allowed.has(String(val))) params[p.key] = String(val); }
                    else if (p.type === 'focus') { const n = (k) => Math.min(100, Math.max(0, Math.round(Number(val?.[k]) * 10) / 10)); if (val && Number.isFinite(Number(val.x)) && Number.isFinite(Number(val.y))) params[p.key] = { x: n('x'), y: n('y') }; }
                }
                return { hero: H.id, params };
            }).filter(Boolean).filter((x, i, a) => a.findIndex(y => y.hero === x.hero) === i);
        }
        case 'logo': {
            if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
            const cur = current.logo || {};
            const one = (k, list, d) => (list.includes(v[k]) ? v[k] : list.includes(cur[k]) ? cur[k] : d);
            const num = (k, a, b, d) => Math.max(a, Math.min(b, Math.round(Number(v[k] ?? cur[k]) || d)));
            return {
                bg: one('bg', ['auto', 'none', 'white', 'dark', 'glass', 'brand'], 'auto'), color: one('color', ['original', 'auto', 'white', 'black'], 'original'),
                shape: one('shape', ['rounded', 'circle', 'square'], 'rounded'), show: one('show', ['logo', 'logo-name', 'name'], 'logo'),
                h: num('h', 20, 160, 40), hm: num('hm', 18, 110, 34), pad: num('pad', 0, 24, 6),
                darkUrl: v.darkUrl === '' ? '' : img(v.darkUrl) || cur.darkUrl || ''
            };
        }
        case 'nav': {
            if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
            const cur = current.nav || {};
            const one = (k, list, d) => (list.includes(v[k]) ? v[k] : list.includes(cur[k]) ? cur[k] : d);
            const num = (k, a, b, d) => Math.max(a, Math.min(b, Math.round(Number(v[k] ?? cur[k]) || d)));
            const bool = (k, d) => (typeof v[k] === 'boolean' ? v[k] : typeof cur[k] === 'boolean' ? cur[k] : d);
            const hex = (k, fb) => (HEX.test(String(v[k] || '').trim()) ? String(v[k]).trim().toUpperCase() : HEX.test(String(cur[k] || '').trim()) ? String(cur[k]).trim().toUpperCase() : fb);
            const w = Number(v.weight ?? cur.weight);
            return {
                align: one('align', ['right', 'center', 'left'], 'right'),
                fullWidth: bool('fullWidth', false),
                height: num('height', 52, 108, 72),
                offsetY: Math.max(0, Math.min(24, Math.round(Number(v.offsetY ?? cur.offsetY) || 0))),
                fontSize: num('fontSize', 12, 22, 15),
                weight: [400, 500, 600, 700].includes(w) ? w : 500,
                font: one('font', ['body', 'head'], 'body'),
                uppercase: bool('uppercase', false),
                gap: num('gap', 12, 56, 30),
                bg: one('bg', ['transparent', 'pill-glass', 'pill-dark', 'pill-white', 'bar-glass', 'bar-dark', 'bar-white', 'bar-custom'], 'transparent'),
                bgColor: hex('bgColor', '#0F1416'),
                bgOpacity: num('bgOpacity', 10, 100, 75),
                colorMode: one('colorMode', ['auto', 'white', 'dark', 'brand', 'custom'], 'auto'),
                textColor: hex('textColor', '#FFFFFF'),
                showLang: bool('showLang', true),
                showCta: bool('showCta', true)
            };
        }
        case 'pages': {
            if (!Array.isArray(v)) return undefined;
            return v.slice(0, 15).map((p, idx) => ({
                id: t(p?.id, 40) || `p_${idx}`,
                isHome: idx === 0 || p?.isHome === true || p?.slug === '',
                slug: idx === 0 || p?.isHome === true ? '' : t(p?.slug, 50).toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
                title: t(p?.title, 80) || (idx === 0 ? 'Home' : 'Page'),
                title_fr: t(p?.title_fr, 80) || (idx === 0 ? 'Accueil' : 'Page'),
                navLabel: t(p?.navLabel, 40),
                navLabel_fr: t(p?.navLabel_fr, 40),
                showInNav: p?.showInNav !== false,
                heroHeadline: t(p?.heroHeadline, 140),
                heroHeadline_fr: t(p?.heroHeadline_fr, 140),
                heroSubhead: t(p?.heroSubhead, 400),
                heroSubhead_fr: t(p?.heroSubhead_fr, 400),
                heroImage: img(p?.heroImage),
                heroImageOpacity: Math.max(10, Math.min(100, Math.round(Number(p?.heroImageOpacity ?? 40)))),
                content: t(p?.content, 5000),
                content_fr: t(p?.content_fr, 5000),
                ...(p?.type === 'service' ? require('./pages').serviceFields(p) : {}),
                sections: Array.isArray(p?.sections) ? p.sections.slice(0, 10).map(s => t(s, 50)) : []
            }));
        }
        case 'widget': {
            if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
            const cur = current.widget || {};
            const one = (k, list, d) => (list.includes(v[k]) ? v[k] : list.includes(cur[k]) ? cur[k] : d);
            return {
                style: one('style', ['auto', 'pill', 'bubble', 'glass', 'tab', 'avatar'], 'auto'),
                position: one('position', ['right', 'left'], 'right'),
                color: v.color === '' ? '' : HEX.test(String(v.color || '')) ? String(v.color).toUpperCase() : (HEX.test(cur.color || '') ? cur.color : ''),
                avatar: one('avatar', ['initial', 'logo', 'photo'], 'initial'),
                photo: v.photo === '' ? '' : img(v.photo) || cur.photo || '',
                teaser: typeof v.teaser === 'boolean' ? v.teaser : cur.teaser !== false,
                teaserDelay: Math.max(1, Math.min(60, Math.round(Number(v.teaserDelay ?? cur.teaserDelay) || 5))),
                panel: one('panel', ['auto', 'light', 'dark'], 'auto')
            };
        }
        case 'team': return Array.isArray(v) ? v.slice(0, 12).map(m => ({ ...Object.fromEntries(Object.entries(TEAM_MAX).map(([k, max]) => [k, t(m?.[k], max)])), photo: img(m?.photo) })).filter(m => m.name) : undefined;
        case 'gallery': return Array.isArray(v) ? [...new Set(v.map(img).filter(Boolean))].slice(0, 12) : undefined;
        case 'copy': {
            if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
            const out = { ...(current.copy || {}) };
            for (const k of copyKeys.flatMap(k => [k, `${k}_fr`])) if (typeof v[k] === 'string') out[k] = t(v[k], 300);
            for (const k of ['highlights', 'highlights_fr']) if (Array.isArray(v[k])) out[k] = v[k].slice(0, 4).map(h => t(h, 80)).filter(Boolean);
            return out;
        }
        default: return undefined;
    }
}

async function demoAssistant({ demo, messages, message, images, heroCatalog } = {}) {
    if (!process.env.OPENAI_API_KEY) throw err('OPENAI_API_KEY manquant sur le serveur.', 500);
    const deadline = Date.now() + 270000;          // the function stops at 300 s
    const d = demo && typeof demo === 'object' ? demo : {};
    message = str(message, 3000);
    const { refImages, respond, FONT_KEYS, COPY_KEYS } = require('./index');
    const refs = refImages(images);
    if (!message && !refs.length) throw err('Écrivez votre demande.');
    const history = (Array.isArray(messages) ? messages : []).slice(-12)
        .map(m => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', text: str(m?.text, 1500) })).filter(m => m.text);

    // Google reviews / rating only when the request is about them (2 Places calls)
    const aboutGoogle = /google|avis|review|t[ée]moignage|[ée]toile|\bnote\b|rating/i.test(message);
    const { storeAt } = require('./images');
    const batch = crypto.randomUUID();
    const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
    const [google, photoUrls] = await Promise.all([
        aboutGoogle ? withTimeout(require('./presence').googleReviews({ name: d.clinicName, city: d.address, url: d.websiteUrl }).catch(() => null), 10000) : null,
        Promise.all(refs.map((x, i) => x.kind !== 'inspiration' ? storeAt(`demos/uploads/${batch}/${i + 1}.${x.ext}`, x.buf, x.mime).catch(e => { console.warn('[Demo assistant] Photo upload:', e.message); return ''; }) : ''))
    ]);
    refs.forEach((x, i) => { x.url = photoUrls[i] || ''; });
    const photos = refs.filter(x => x.kind === 'photo' && x.url);

    const allowed = urlsIn([d.logoUrl, d.faviconUrl, d.heroImage, d.aboutImage, d.services, d.team, d.gallery, d.aiImages, d.ogImage, (Array.isArray(d.customSections) ? d.customSections : []).map(s => s?.images)]);
    photos.forEach(x => allowed.add(x.url));
    // Brand material is stored too, so it can become the logo or the favicon
    const brands = refs.filter(x => x.kind === 'brand');
    brands.forEach(x => x.url && allowed.add(x.url));
    (message.match(/https:\/\/[^\s"'<>]+/g) || []).forEach(u => allowed.add(u.replace(/[.,;)]+$/, '')));

    const gReviews = (google?.reviews || []).map(v => ({ author: v.author, rating: v.rating, language: v.lang, when: v.when, text: v.text }));
    const content0 = [];
    const brief = [
        d.lang2 === 'ko' ? 'SECOND LANGUAGE OF THIS DEMO: KOREAN. Every *_fr field (and the "fr" texts of custom sections) holds natural, polite Korean (해요체), never French, whatever the rules say about French. Google review role_fr = "Google 리뷰".' : d.lang2 === 'es' ? 'SECOND LANGUAGE OF THIS DEMO: SPANISH. Every *_fr field (and the "fr" texts of custom sections) holds natural, neutral Latin American Spanish (usted), never French, whatever the rules say about French. Google review role_fr = "Reseña de Google".' : '',
        `CURRENT DEMO (JSON):\n${JSON.stringify(view(d)).slice(0, 40000)}`,
        `ALLOWED IMAGES:\n${[...allowed].slice(0, 80).join('\n') || '(none)'}`,
        google ? `GOOGLE BUSINESS LISTING (real, from Google Maps): ${google.name || ''}, rated ${google.rating}/5 from ${google.count} reviews.${gReviews.length ? `\nGOOGLE REVIEWS (real, exact text):\n${JSON.stringify(gReviews)}` : ''}`
            : aboutGoogle ? 'GOOGLE: no Google listing clearly matches this business (check the name, address or website in the demo).' : '',
        brands.some(x => x.url) ? `Brand images just attached by the team (usable as logoUrl or faviconUrl when asked, e.g. "use this as the favicon"):\n${brands.map((x, i) => x.url ? `BRAND ${i + 1}: ${x.url}` : '').filter(Boolean).join('\n')}` : '',
        photos.length ? `Photos just uploaded by the team (attached below as PHOTO 1, 2…):\n${photos.map((x, i) => `PHOTO ${i + 1}: ${x.url}`).join('\n')}` : '',
        history.length ? `CONVERSATION SO FAR:\n${history.map(m => `${m.role === 'user' ? 'Team' : 'You'}: ${m.text}`).join('\n')}` : '',
        `TEAM'S REQUEST NOW:\n${message || '(images only: look at them and suggest or apply what fits)'}`
    ].filter(Boolean).join('\n\n');

    // Hero designs catalogue (sent by the editor): ids, names and settings
    const heroes = Array.isArray(heroCatalog) ? heroCatalog.slice(0, 40) : null;
    if (heroes) content0.push(`HERO CATALOGUE (designs the prospect can switch between; settings with type, min–max or options, default):${String.fromCharCode(10)}${JSON.stringify(heroes).slice(0, 60000)}`);
    const n = { photo: 0, brand: 0, inspiration: 0 };
    const content = [{ type: 'input_text', text: [brief, ...content0].join(String.fromCharCode(10, 10)) }];
    for (const x of refs) {
        if (x.kind === 'photo' && !x.url) continue;
        n[x.kind]++;
        content.push({ type: 'input_text', text: `${x.kind.toUpperCase()} ${n[x.kind]}:` }, { type: 'input_image', image_url: x.data, detail: x.kind === 'brand' ? 'high' : 'low' });
    }

    // Web search only when asked (it adds 10–20 s)
    // (the team section too: its members come from the business's own pages)
    const search = /cherch|search|trouve|internet|\bweb\b|facebook|instagram|leur site|their site|en ligne|[ée]quipe|\bteam\b|staff|personnel|employ|fondat|founder|propri[ée]taire|owner/i.test(message);
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 52000, maxRetries: 0 });
    const r = await respond(openai, {
        model: MODEL, instructions: INSTRUCTIONS(FONT_KEYS, [...COPY_KEYS, ...EXTRA_COPY], !!heroes), input: [{ role: 'user', content }],
        reasoning: { effort: 'low' },
        text: { format: { type: 'json_schema', name: 'demo_edit', schema: SCHEMA, strict: true } }
    }, search);

    let o;
    try { o = JSON.parse(r.output_text || '{}'); } catch (_) { throw err('Réponse de l\'IA illisible, réessayez.', 502); }
    const patch = {}; const changes = []; const refused = [];
    for (const c of o.changes || []) {
        if (!(c.field in FIELDS) || c.field in patch) continue;
        const v = sanitize(c.field, c.value, { allowed, google, fonts: FONT_KEYS, copyKeys: [...COPY_KEYS, ...EXTRA_COPY], current: d, heroes });
        if (v === undefined) { refused.push(FIELDS[c.field]); continue; }
        if (JSON.stringify(v) === JSON.stringify(d[c.field] ?? (Array.isArray(v) ? [] : ''))) continue;
        patch[c.field] = v;
        changes.push({ field: c.field, label: FIELDS[c.field] });
    }
    // Images asked in the chat: created now (in parallel, 2 at most) and placed in their slot
    const asked = (o.images || []).filter(x => /^(hero|about|gallery|service:\d{1,2})$/.test(String(x?.slot || '')) && str(x.brief, 1200)).slice(0, 2);
    const made = [], failed = [];
    // Custom sections: coded now, in parallel with the images
    const building = (o.sections || []).length
        ? require('./sections').runSections(o.sections, { demo: d, view: view({ ...d, ...patch }), request: message, allowed, images: refs, deadline })
        : Promise.resolve([]);
    if (asked.length) {
        const { imageFromBrief } = require('./images');
        const results = await Promise.all(asked.map(x => imageFromBrief(d, { slot: x.slot, brief: x.brief, people: !!x.people, key: d.id || 'drafts' }).catch(e => ({ slot: x.slot, error: e.message }))));
        const LABEL = { hero: 'Image d\'accueil', about: 'Image À propos', gallery: 'Galerie' };
        for (const r of results) {
            if (!r.url) { failed.push(`${LABEL[r.slot] || r.slot} (${r.error})`); continue; }
            patch.aiImages = { ...(patch.aiImages || d.aiImages || {}), [r.slot]: r.url };
            if (r.slot === 'hero') { patch.heroImage = r.url; changes.push({ field: 'heroImage', label: FIELDS.heroImage }); }
            else if (r.slot === 'about') { patch.aboutImage = r.url; changes.push({ field: 'aboutImage', label: FIELDS.aboutImage }); }
            else if (r.slot === 'gallery') { patch.gallery = [...(patch.gallery || d.gallery || []), r.url].slice(-12); changes.push({ field: 'gallery', label: FIELDS.gallery }); }
            else {
                const i = Number(r.slot.split(':')[1]);
                const services = [...(patch.services || d.services || [])];
                if (!services[i]) { failed.push(`service ${i + 1} (introuvable)`); continue; }
                services[i] = { ...services[i], image: r.url };
                patch.services = services;
                changes.push({ field: 'services', label: FIELDS.services });
            }
            made.push(LABEL[r.slot] || `Service ${Number(r.slot.split(':')[1]) + 1}`);
        }
    }
    const sectionOps = [], sectionErrors = [];
    for (const x of await building) {
        if (x.error) { sectionErrors.push(`${x.label} (${x.error})`); continue; }
        sectionOps.push(...x.ops);
        changes.push({ field: 'customSections', label: `Section : ${x.label}` });
    }
    if (patch.theme) patch.style = patch.theme === 'full' ? 'immersive' : 'editorial';
    if (google && google.count) patch.google = { rating: Math.round(google.rating * 10) / 10, count: google.count, url: google.url || '' };
    let reply = str(o.reply, 2000) || (changes.length ? 'C\'est fait.' : 'Je n\'ai rien changé.');
    if (refused.length) reply += `\n(Modification ignorée, valeur non valide : ${[...new Set(refused)].join(', ')}.)`;
    if (made.length) reply += `\n(Image créée : ${made.join(', ')}. Vérifiez puis enregistrez.)`;
    if (failed.length) reply += `\n(Image non créée : ${failed.join(', ')}.)`;
    if (sectionErrors.length) reply += `\n(Section non modifiée : ${sectionErrors.join(', ')}.)`;
    return { reply, changes, patch, sectionOps };
}

module.exports = { demoAssistant, _sanitize: sanitize };
