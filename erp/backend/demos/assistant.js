/**
 * Demo assistant (ERP › Démos Web › demo editor): the team edits a demo by talking to the AI, with screenshots,
 * photos and the business's Google reviews.
 *
 *   POST /api/demos/assistant   (staff)
 *     { demo, messages[{ role: 'user'|'assistant', text }], message, images?[{ data, kind: photo|brand|inspiration }] }
 *   → { reply, changes[{ field, label }], patch }
 *
 * Stateless: the demo comes from the editor form (it may not be saved yet) and the patch goes back into the form.
 * Nothing is written here; the team reviews and saves. One AI call (< 60 s, Firebase Hosting proxy limit).
 */
const crypto = require('crypto');
const OpenAI = require('openai');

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
    services: 'Services', reviews: 'Avis', gallery: 'Galerie', copy: 'Titres des sections',
    email: 'Courriel', phone: 'Téléphone', address: 'Adresse', designs: 'Designs du prospect', widget: 'Widget de discussion', logo: 'Logo (affichage)'
};
const TEXT_MAX = { clinicName: 120, industry: 60, heroHeadline: 140, heroHeadline_fr: 140, heroSubhead: 400, heroSubhead_fr: 400, heroCta: 40, heroCta_fr: 40, aboutText: 3000, aboutText_fr: 3000, email: 120, phone: 40, address: 200 };

const SCHEMA = {
    type: 'object', additionalProperties: false, required: ['reply', 'changes', 'images'],
    properties: {
        reply: { type: 'string' },
        images: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['slot', 'brief', 'people'], properties: { slot: { type: 'string' }, brief: { type: 'string' }, people: { type: 'boolean' } } } },
        changes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['field', 'value'], properties: { field: { type: 'string', enum: Object.keys(FIELDS) }, value: { type: 'string' } } } }
    }
};

const INSTRUCTIONS = (fonts, copyKeys, heroes) => `You are the demo assistant of Solutions Quasar (Quebec web agency). The team is editing a website DEMO made to show a local business what a modern, premium version of its website looks like. They talk to you in French (sometimes English) and may attach images. Apply what they ask by returning "changes"; answer in "reply".

reply: in the team's language (French by default), 1–4 short sentences: what you changed, or your question when the request is unclear, or what you could not do and why. No markdown headings, no emojis. If you change nothing, say why.

changes: one entry per field you change; value = the NEW value of the whole field, JSON-encoded as a string:
- text fields → a JSON string, e.g. "\\"Votre garage de confiance\\"". Fields come in pairs (EN field + _fr field): when you change one language, update the other one too so they say the same thing (natural Quebec French for _fr, not a literal translation).
- theme → "\\"full\\"" (immersive: full-screen photo hero) or "\\"split\\"" (editorial: text beside a photo). headingFont → one of ${fonts.join(', ')}. lang → "\\"fr\\"" or "\\"en\\"" (language the demo opens in).
- primaryColor / secondaryColor → "\\"#RRGGBB\\"" (primary = button color: white text on it must stay readable). btnRadius / cardRadius / imgRadius → a number 0–40.
- services → the FULL new array: [{"title","title_fr","price","description","description_fr","image"}] (keep the existing items you don't touch, in order).
- reviews → the FULL new array: [{"quote","quote_fr","author","role","role_fr","rating"}].
- gallery → the FULL new array of image URLs.
- copy → an object with only the section titles you change, among: ${copyKeys.map(k => `${k}, ${k}_fr`).join(', ')}, highlights, highlights_fr (arrays of 4 short selling points).
- designs → the FULL new array of the designs the prospect can switch between on the demo site, in order (the first one is recommended): [{"hero":"<id>","params":{...}}]. Heroes and their settings are in HERO CATALOGUE (only those ids and keys; ranges within min–max; selects among their options; colours "#RRGGBB" or "" for the brand colour; image = one of ALLOWED IMAGES or "" for the hero photo; focus = {"x":0–100,"y":0–100}, the point of the photo kept visible when it is cropped on a phone: x 0 = left edge, 100 = right edge, y 0 = top, 100 = bottom; e.g. "keep the woman on the right visible" → {"x":80,"y":40}). Keep the designs and settings you don't touch. "Design 2" = the 2nd item. Bigger / smaller → change the matching range by a clear step (e.g. titleScale 100 → 130). An empty array = the two classic designs.${heroes ? '' : ' (No catalogue was sent: do not change designs.)'}
- widget → the FULL chat / call widget settings of the site: {"style":"auto|pill|bubble|glass|tab|avatar","position":"right|left","color":"#RRGGBB or \"\" for the brand colour","avatar":"initial|logo|photo","photo":"one of ALLOWED IMAGES or \"\"","teaser":true|false,"teaserDelay":1–60,"panel":"auto|light|dark"} (auto = follows the design shown; glass = translucent; tab = discreet tab on the screen edge; avatar = agent photo or logo). Keep the values you don't change.
- logo → the FULL logo display settings: {"bg":"auto|none|white|dark|glass|brand","color":"original|auto|white|black","shape":"rounded|circle|square","show":"logo|logo-name|name","h":20–96 (px, computer),"hm":18–72 (px, phone),"pad":0–24,"darkUrl":"one of ALLOWED IMAGES or \"\""} (bg = chip behind the logo; color auto = white on dark backgrounds; darkUrl = version for dark backgrounds). Keep the values you don't change.
- Only list fields that really change. Never send a field unchanged.

Rules:
- Facts: use the business's real facts only (from the current demo, the team's message, the attached images, GOOGLE data, or web search when available). Never invent prices, phone numbers, addresses, years, certifications or results; ask instead.
- Reviews: ONLY real reviews (from GOOGLE REVIEWS, the team's message or an attached screenshot of real reviews), author's name as shown; copy the text exactly in its own language field and translate faithfully in the other; role "Google review" / "Avis Google" for Google reviews; never write or embellish a review. Prefer 4–5 star reviews with meaningful text.
- Images: use ONLY URLs from ALLOWED IMAGES (images already in the demo, photos just uploaded by the team, URLs the team pasted). Never make up an image URL.
- New AI images: when the team asks you to create / generate / make a new photo (hero, about, a service, gallery), put it in "images" (at most 2 per message): slot = "hero", "about", "gallery" or "service:<index from 0>"; brief = a precise visual description in English of what the photo shows (subject, setting, action, mood, light, framing), following what the team asked and the business's real activity; people = true only when the image should show people (then: natural, healthy, diverse models in an authentic moment, never presented as the real staff or customers). The image is created and placed in that slot automatically: do NOT also send the image field in "changes". In "reply", say which image you are creating. If the team only wants to reuse an existing photo, use "changes" instead.
- Attached images: "BRAND" = the business's own material (logo, current site, Facebook, flyer, menu…): read real facts and brand colors from it. "INSPIRATION" = a site they like: take only the look (theme, font feel, radii, mood), never its content. "PHOTO" = a real photo of the business, uploaded: its URL is in ALLOWED IMAGES; place it where it fits (hero, about, a service, gallery) when asked or when it clearly improves the demo.
- Style of the copy: premium, persuasive, short sentences, no hype words, no exclamation marks. Headline ≤ 9 words.
- Keep everything else as it is.`;

/** The part of the demo the AI sees (no ERP data, no video, no internal fields). */
function view(d) {
    const keys = ['designs', 'widget', 'logo', 'clinicName', 'industry', 'lang', 'websiteUrl', 'theme', 'headingFont', 'primaryColor', 'secondaryColor', 'btnRadius', 'cardRadius', 'imgRadius', 'logoUrl', 'heroImage', 'aboutImage', 'heroHeadline', 'heroHeadline_fr', 'heroSubhead', 'heroSubhead_fr', 'heroCta', 'heroCta_fr', 'aboutText', 'aboutText_fr', 'services', 'reviews', 'gallery', 'copy', 'email', 'phone', 'address', 'google'];
    return Object.fromEntries(keys.filter(k => d[k] !== undefined && d[k] !== '' && d[k] !== null).map(k => [k, d[k]]));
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
        case 'logoUrl': case 'heroImage': case 'aboutImage': return v === '' ? '' : (img(v) || undefined);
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
                h: num('h', 20, 96, 40), hm: num('hm', 18, 72, 34), pad: num('pad', 0, 24, 6),
                darkUrl: v.darkUrl === '' ? '' : img(v.darkUrl) || cur.darkUrl || ''
            };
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
        Promise.all(refs.map((x, i) => x.kind === 'photo' ? storeAt(`demos/uploads/${batch}/${i + 1}.${x.ext}`, x.buf, x.mime).catch(e => { console.warn('[Demo assistant] Photo upload:', e.message); return ''; }) : ''))
    ]);
    refs.forEach((x, i) => { x.url = photoUrls[i] || ''; });
    const photos = refs.filter(x => x.kind === 'photo' && x.url);

    const allowed = urlsIn([d.logoUrl, d.heroImage, d.aboutImage, d.services, d.gallery, d.aiImages, d.ogImage]);
    photos.forEach(x => allowed.add(x.url));
    (message.match(/https:\/\/[^\s"'<>]+/g) || []).forEach(u => allowed.add(u.replace(/[.,;)]+$/, '')));

    const gReviews = (google?.reviews || []).map(v => ({ author: v.author, rating: v.rating, language: v.lang, when: v.when, text: v.text }));
    const content0 = [];
    const brief = [
        `CURRENT DEMO (JSON):\n${JSON.stringify(view(d)).slice(0, 40000)}`,
        `ALLOWED IMAGES:\n${[...allowed].slice(0, 80).join('\n') || '(none)'}`,
        google ? `GOOGLE BUSINESS LISTING (real, from Google Maps): ${google.name || ''}, rated ${google.rating}/5 from ${google.count} reviews.${gReviews.length ? `\nGOOGLE REVIEWS (real, exact text):\n${JSON.stringify(gReviews)}` : ''}`
            : aboutGoogle ? 'GOOGLE: no Google listing clearly matches this business (check the name, address or website in the demo).' : '',
        photos.length ? `Photos just uploaded by the team (attached below as PHOTO 1, 2…):\n${photos.map((x, i) => `PHOTO ${i + 1}: ${x.url}`).join('\n')}` : '',
        history.length ? `CONVERSATION SO FAR:\n${history.map(m => `${m.role === 'user' ? 'Team' : 'You'}: ${m.text}`).join('\n')}` : '',
        `TEAM'S REQUEST NOW:\n${message || '(images only: look at them and suggest or apply what fits)'}`
    ].filter(Boolean).join('\n\n');

    // Hero designs catalogue (sent by the editor): ids, names and settings
    const heroes = Array.isArray(heroCatalog) ? heroCatalog.slice(0, 40) : null;
    if (heroes) content0.push(`HERO CATALOGUE (designs the prospect can switch between; settings with type, min–max or options, default):${String.fromCharCode(10)}${JSON.stringify(heroes).slice(0, 14000)}`);
    const n = { photo: 0, brand: 0, inspiration: 0 };
    const content = [{ type: 'input_text', text: [brief, ...content0].join(String.fromCharCode(10, 10)) }];
    for (const x of refs) {
        if (x.kind === 'photo' && !x.url) continue;
        n[x.kind]++;
        content.push({ type: 'input_text', text: `${x.kind.toUpperCase()} ${n[x.kind]}:` }, { type: 'input_image', image_url: x.data, detail: x.kind === 'brand' ? 'high' : 'low' });
    }

    // Web search only when asked (it adds 10–20 s)
    const search = /cherch|search|trouve|internet|\bweb\b|facebook|instagram|leur site|their site|en ligne/i.test(message);
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 52000, maxRetries: 0 });
    const r = await respond(openai, {
        model: MODEL, instructions: INSTRUCTIONS(FONT_KEYS, COPY_KEYS, !!heroes), input: [{ role: 'user', content }],
        reasoning: { effort: 'low' },
        text: { format: { type: 'json_schema', name: 'demo_edit', schema: SCHEMA, strict: true } }
    }, search);

    let o;
    try { o = JSON.parse(r.output_text || '{}'); } catch (_) { throw err('Réponse de l\'IA illisible, réessayez.', 502); }
    const patch = {}; const changes = []; const refused = [];
    for (const c of o.changes || []) {
        if (!(c.field in FIELDS) || c.field in patch) continue;
        const v = sanitize(c.field, c.value, { allowed, google, fonts: FONT_KEYS, copyKeys: COPY_KEYS, current: d, heroes });
        if (v === undefined) { refused.push(FIELDS[c.field]); continue; }
        if (JSON.stringify(v) === JSON.stringify(d[c.field] ?? (Array.isArray(v) ? [] : ''))) continue;
        patch[c.field] = v;
        changes.push({ field: c.field, label: FIELDS[c.field] });
    }
    // Images asked in the chat: created now (in parallel, 2 at most) and placed in their slot
    const asked = (o.images || []).filter(x => /^(hero|about|gallery|service:\d{1,2})$/.test(String(x?.slot || '')) && str(x.brief, 1200)).slice(0, 2);
    const made = [], failed = [];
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
    if (patch.theme) patch.style = patch.theme === 'full' ? 'immersive' : 'editorial';
    if (google && google.count) patch.google = { rating: Math.round(google.rating * 10) / 10, count: google.count, url: google.url || '' };
    let reply = str(o.reply, 2000) || (changes.length ? 'C\'est fait.' : 'Je n\'ai rien changé.');
    if (refused.length) reply += `\n(Modification ignorée, valeur non valide : ${[...new Set(refused)].join(', ')}.)`;
    if (made.length) reply += `\n(Image créée : ${made.join(', ')}. Vérifiez puis enregistrez.)`;
    if (failed.length) reply += `\n(Image non créée : ${failed.join(', ')}.)`;
    return { reply, changes, patch };
}

module.exports = { demoAssistant, _sanitize: sanitize };
