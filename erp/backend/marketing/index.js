/**
 * Marketing studio (ERP › Marketing): an AI assistant that writes ready-to-edit content for Solutions Quasar
 * (or for a client): memes, motion graphic videos and social posts. Everything is drawn and exported in the browser
 * (js/modules/marketing.js: canvas → PNG / video); the server only does the AI work and keeps the library.
 *
 *   POST   /api/marketing/assistant   { message, previousResponseId?, brand? } → { reply, responseId, items: [spec…] }
 *   POST   /api/marketing/image       { prompt, format }                       → { path, dataUrl }   (AI background, kept in Storage)
 *   GET    /api/marketing/image?path=  → the image bytes (fetched with the token, so the canvas is never tainted)
 *   POST   /api/marketing/check       { kind, spec, lang, market }             → { guard }   (guard.js, no AI, free)
 *   GET    /api/marketing/items        → { items }      (library, newest first; library.js)
 *   POST   /api/marketing/items        { id?, kind, title, spec, lang, market, brand, cost } → { id, status, guard }
 *   POST   /api/marketing/items/:id/status    { status, ack?, reason? }
 *   POST   /api/marketing/items/:id/schedule  { schedule: { date, channel } | null }
 *   DELETE /api/marketing/items/:id
 *   GET    /api/marketing/usage        → { usage, settings }    PUT /api/marketing/settings { monthlyBudgetUsd, dailyBudgetUsd, bannedWords }
 *   POST   /api/marketing/tale  { script, owner?, brand, market } → { item, cost }  (any script → illustrated story shots, tale.js)
 *   POST   /api/marketing/voice  { text, speaker? } → { path, sec, cost }  (voice-over of one scene, or a character's line, voice.js)   GET /audio?path= → the file
 *   POST   /api/marketing/upload-audio { dataUrl } → { path, sec }  (a real call recording for a character video)
 *   "Créer" (batch.js): POST /ideas · GET|POST /batches · GET /batches/:id · POST /batches/:id/{produce,image,retry,schedule,approve}
 *
 * Every AI call checks the caps first and records its cost (budget.js). Every content gets the automatic check (guard.js).
 * Collections (Admin SDK only): marketing_content, marketing_settings, marketing_usage.
 * One AI call per HTTP request (Hosting cuts requests at 60 s).
 */
const express = require('express');
const crypto = require('crypto');
const OpenAI = require('openai');
const { admin, db } = require('../firebase-admin');
const guard = require('./guard');
const budget = require('./budget');
const library = require('./library');
const batch = require('./batch');
const voice = require('./voice');
const tale = require('./tale');

const MODEL = process.env.MARKETING_AI_MODEL || process.env.CAMPAIGN_ASSISTANT_MODEL || process.env.QUOTE_AI_MODEL || 'gpt-5.5';
const IMAGE_MODEL = process.env.MARKETING_IMAGE_MODEL || 'gpt-image-1';
const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const text = (v, max = 2000) => String(v ?? '').slice(0, max);

const MEME_TEMPLATES = ['classic', 'twopanel', 'expectation', 'post', 'pov', 'photo'];
const SCENE_TYPES = ['hook', 'bullets', 'stat', 'compare', 'quote', 'cta'];
// the animated illustrations a motion-graphic scene can show (drawn by js/modules/marketing_art.js)
const ARTS = {
    phone: 'téléphone qui sonne', missed: 'appels manqués, le compteur monte', clock: 'horloge qui tourne, il est tard', calendar: 'agenda qui se remplit de rendez-vous',
    chat: 'conversation par texto', robot: 'Q, l\'assistant IA, répond au téléphone (24/7)', night: 'maison la nuit, le téléphone s\'allume', money: 'billets qui s\'envolent (clients perdus)',
    stars: 'avis 5 étoiles', website: 'site web qui se construit', search: 'recherche locale, carte et épingle', paperwork: 'pile de paperasse qui monte',
    rival: 'le concurrent décroche avant vous', growth: 'courbe qui monte', handshake: 'contrat signé, client gagné'
};
const ART_KEYS = Object.keys(ARTS);
const S = { type: 'string' };
const SA = { type: 'array', items: S };

// Strict JSON schema (every property required; "" or [] when not used)
const ITEM = {
    type: 'object', additionalProperties: false,
    required: ['kind', 'lang', 'title', 'caption', 'hashtags', 'meme', 'video', 'post'],
    properties: {
        kind: { type: 'string', enum: ['meme', 'video', 'post'] },
        lang: { type: 'string', enum: ['fr', 'en', 'es'], description: 'Language of every text of this item.' },
        title: S,
        caption: { type: 'string', description: 'Text to publish with it (the platform caption).' },
        hashtags: SA,
        meme: {
            type: 'object', additionalProperties: false,
            required: ['template', 'format', 'top', 'bottom', 'left', 'right', 'imagePrompt'],
            properties: {
                template: { type: 'string', enum: MEME_TEMPLATES },
                format: { type: 'string', enum: ['square', 'portrait'] },
                top: S, bottom: S, left: S, right: S,
                imagePrompt: { type: 'string', description: 'English prompt for an AI background photo/illustration. No text, no logos, no real people, no known characters. "" = plain brand gradient.' }
            }
        },
        video: {
            type: 'object', additionalProperties: false,
            required: ['format', 'accent', 'scenes'],
            properties: {
                format: { type: 'string', enum: ['vertical', 'square', 'horizontal'] },
                accent: { type: 'string', description: 'Hex colour, e.g. #dfa53a (Quasar gold).' },
                scenes: {
                    type: 'array',
                    items: {
                        type: 'object', additionalProperties: false,
                        required: ['type', 'title', 'sub', 'items', 'value', 'seconds', 'narration', 'imagePrompt', 'art'],
                        properties: {
                            type: { type: 'string', enum: SCENE_TYPES },
                            title: S, sub: S, items: SA,
                            value: { type: 'string', description: 'stat: the number, e.g. "73%" or "24/7".' },
                            seconds: { type: 'number' },
                            narration: { type: 'string', description: 'Voice-over videos only: the words spoken over this scene (1 to 3 sentences). "" otherwise.' },
                            art: { type: 'string', enum: ['', ...ART_KEYS], description: 'The animated illustration that tells this scene at a glance ("" = none).' },
                            imagePrompt: { type: 'string', description: 'Voice-over videos only: English prompt for the scene\'s background illustration (no text, no logos, no real known people). "" otherwise.' }
                        }
                    }
                }
            }
        },
        post: { type: 'object', additionalProperties: false, required: ['platform', 'text'], properties: { platform: { type: 'string', enum: ['facebook', 'instagram', 'linkedin', 'tiktok', 'google'] }, text: S } }
    }
};
const SCHEMA = { type: 'object', additionalProperties: false, required: ['reply', 'items'], properties: { reply: S, items: { type: 'array', items: ITEM } } };
const ONE_SCHEMA = { type: 'object', additionalProperties: false, required: ['item'], properties: { item: ITEM } };   // one content of a batch

const SYSTEM = `Tu es le directeur créatif de Solutions Quasar (Moncton, Nouveau-Brunswick), une agence qui fait des sites web, des agents IA (chat et téléphone 24/7 qui répondent et prennent des rendez-vous), un ERP/CRM et de la prospection pour les PME. Tu travailles avec Benjamin, le propriétaire, dans le module Marketing de l'ERP. Ton travail : produire du contenu prêt à publier pour les réseaux sociaux, que l'ERP dessine lui-même.

Ce que tu produis (champ items) :
- meme : une image drôle et partageable. Gabarits :
  classic = image de fond + texte du haut (top) et du bas (bottom) en gros caractères.
  twopanel = deux lignes comparées : left = l'option rejetée, right = l'option choisie (format « Non / Oui »).
  expectation = top = titre de l'attente, left = ce qu'on imagine, right = la réalité.
  post = une fausse publication de la page Solutions Quasar : top = le texte du post (court, punché).
  pov = top = « POV : … », bottom = chute facultative, sur une image de fond.
  photo = une image (imagePrompt obligatoire) avec top = un titre court posé dessus, bottom = précision facultative (sert aux publications « image »).
  Le texte d'un mème est court : 4 à 14 mots par zone. L'humour vient des situations vraies des propriétaires de PME (appels manqués le soir, site qui date de 2012, soumissions faites à la main, clients qui demandent les prix par message à 23 h…). Jamais méchant envers un client ou un concurrent nommé, jamais de personnage ou de mème protégé (pas de Drake, Shrek, etc.), jamais de vraie personne.
- video : une courte vidéo motion graphic (typographie animée, aux couleurs de Quasar). 4 à 7 scènes, 15 à 35 secondes au total, 2 à 6 s par scène. Types de scène :
  hook = phrase choc d'ouverture (title, 3 à 9 mots ; sub facultatif).
  bullets = title + items (2 à 4 points de 2 à 6 mots).
  stat = value (ex. « 24/7 ») + title (ce qu'il veut dire) + sub (précision). Seulement une promesse du service sans pourcentage (« 24/7 », « 0 appel manqué ») ou un chiffre que Benjamin a donné lui-même dans la conversation (sub = d'où il vient). Jamais de pourcentage, de « X fois plus », d'étude ou de statistique de ton cru : s'il n'y a pas de chiffre donné, prends une scène hook ou compare.
  compare = items[0] = avant, items[1] = après (courts) ; title facultatif.
  quote = title = une phrase de client ou de propriétaire (seulement si Benjamin la donne ; sinon une question que se pose un client).
  cta = title = l'appel à l'action, sub = « solutionsquasar.ca » ou le contact donné.
  La dernière scène est toujours un cta. Format vertical par défaut (Reels, TikTok, Shorts).
  narration et imagePrompt des scènes restent "" sauf pour une « vidéo voix off » (demandée explicitement).
  art = l'illustration animée de la scène, celle qui raconte la scène d'un coup d'œil (la plupart des scènes en ont une ; varie-les, jamais deux fois la même de suite) : ${ART_KEYS.map(k => `${k} = ${ARTS[k]}`).join(' ; ')}. "" si aucune ne colle.
- post : un texte de publication (platform + text).
Chaque item a aussi caption (le texte à publier avec, 1 à 3 phrases) et hashtags (3 à 8, sans le #).
Les champs qui ne servent pas au type choisi restent vides ("" ou [], scenes: []), avec template "classic", format "square"/"vertical", accent "#dfa53a".

Façon de travailler :
- Benjamin demande souvent plusieurs idées : propose 2 à 4 items variés quand il ne précise pas, un seul quand il demande un changement précis à un item (renvoie alors l'item complet modifié).
- Langue (champ lang de chaque item) : celle que Benjamin demande. Marché Canada : sinon le français acadien/québécois naturel (« courriel », « soumission »). Marché États-Unis : JAMAIS de français ; anglais, et une version espagnole de chaque idée (un item séparé, même idée adaptée, pas une traduction mot à mot) sauf si Benjamin demande une seule langue. Toutes les zones de texte d'un item sont dans sa langue.
- Si le contenu est pour un client de Quasar, Benjamin donne son nom et son métier : écris pour SES clients à lui et n'utilise pas la marque Quasar, sauf l'accent de couleur qu'il donne.
- Pas de promesses chiffrées inventées, pas de faux témoignages, pas de prix inventés, pas de « selon une étude », pas de « n° 1 ». Seulement ce que le client peut constater lui-même.
- Mots du client, jamais de jargon : pas de SEO, référencement naturel, CTA, taux de conversion, KPI, ROI, funnel, Core Web Vitals, backlinks, UX. Dis « être trouvé sur Google », « plus de clients qui appellent », etc.
- Chaque contenu passe ensuite par un contrôle automatique ; ce qui ne respecte pas ces règles est bloqué avant publication.
- reply : 1 à 3 phrases en français à Benjamin : l'idée derrière chaque item et une suggestion pour la suite. Pas de Markdown.`;

function clean(items) {
    const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : '#dfa53a');
    return (Array.isArray(items) ? items : []).slice(0, 6).map(i => ({
        id: crypto.randomUUID(),
        kind: ['meme', 'video', 'post'].includes(i.kind) ? i.kind : 'post',
        lang: ['fr', 'en', 'es'].includes(i.lang) ? i.lang : '',
        title: text(i.title, 120), caption: text(i.caption, 2000),
        hashtags: (i.hashtags || []).slice(0, 12).map(h => text(h, 40).replace(/^#/, '').replace(/\s+/g, '')),
        meme: i.meme && {
            template: MEME_TEMPLATES.includes(i.meme.template) ? i.meme.template : 'classic',
            format: i.meme.format === 'portrait' ? 'portrait' : 'square',
            top: text(i.meme.top, 300), bottom: text(i.meme.bottom, 300), left: text(i.meme.left, 200), right: text(i.meme.right, 200),
            imagePrompt: text(i.meme.imagePrompt, 1000)
        },
        video: i.video && {
            format: ['vertical', 'square', 'horizontal'].includes(i.video.format) ? i.video.format : 'vertical',
            accent: hex(i.video.accent),
            scenes: (i.video.scenes || []).slice(0, 10).map(s => ({
                type: SCENE_TYPES.includes(s.type) ? s.type : 'hook',
                title: text(s.title, 160), sub: text(s.sub, 160), items: (s.items || []).slice(0, 5).map(x => text(x, 80)),
                value: text(s.value, 16), seconds: Math.min(s.narration ? 30 : 8, Math.max(1.5, Number(s.seconds) || 3)),
                ...(s.narration ? { narration: text(s.narration, voice.MAX_CHARS) } : {}),
                ...(s.imagePrompt ? { imagePrompt: text(s.imagePrompt, 1000) } : {}),
                ...(ART_KEYS.includes(s.art) ? { art: s.art } : {})
            }))
        },
        post: i.post && { platform: i.post.platform || 'facebook', text: text(i.post.text, 3000) }
    }));
}

async function assistant(body) {
    if (!process.env.OPENAI_API_KEY) throw err('Clé OpenAI manquante sur le serveur.');
    const message = text(body.message, 20000).trim();
    if (!message) throw err('Message vide.');
    const settings = await budget.assertBudget(db);
    const market = body.brand?.market === 'us' ? 'us' : 'ca';
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 58000, maxRetries: 0 });
    const brand = body.brand && typeof body.brand === 'object'
        ? `\n\n[Contenu pour] ${text(body.brand.name, 120) || 'Solutions Quasar'}${body.brand.about ? ` — ${text(body.brand.about, 600)}` : ''}${body.brand.accent ? ` — couleur d'accent ${text(body.brand.accent, 9)}` : ''}`
        : '';
    const target = `\n\n[Marché] ${market === 'us' ? 'États-Unis (anglais + espagnol, jamais de français)' : 'Canada'}`;
    const current = body.current ? `\n\n[Item ouvert dans l'éditeur, tel qu'il est maintenant]\n${text(JSON.stringify(body.current), 6000)}` : '';
    const params = {
        model: MODEL,
        instructions: `${SYSTEM}\n\nAujourd'hui : ${new Date().toISOString().slice(0, 10)}.`,
        input: [{ role: 'user', content: message + brand + target + current }],
        text: { format: { type: 'json_schema', name: 'marketing_content', schema: SCHEMA, strict: true } },
        ...(body.previousResponseId ? { previous_response_id: text(body.previousResponseId, 200) } : {}),
        ...(/^(gpt-5|o\d)/.test(MODEL) ? { reasoning: { effort: 'low' } } : {})
    };
    let r;
    try { r = await ai.responses.create(params); }
    catch (e) {
        if (!body.previousResponseId || !/previous_response|not found/i.test(e.message || '')) throw e;
        delete params.previous_response_id;
        r = await ai.responses.create(params);
    }
    const usd = budget.responseCost(r);
    await budget.record(db, usd, 'call', admin).catch(e => console.error('[Marketing] coût non enregistré :', e.message));
    let out = {};
    try { out = JSON.parse(r.output_text || '{}'); } catch (_) { throw err('Réponse IA illisible, réessayez.', 502); }
    const items = clean(out.items);
    // the call's cost is shared between the items it wrote; each item comes with its check
    for (const it of items) {
        it.cost = { usd: Math.round(usd / items.length * 10000) / 10000 };
        it.guard = guard.check({ kind: it.kind, spec: specOf(it), lang: it.lang, market }, settings);
    }
    return { responseId: r.id, reply: text(out.reply, 3000), items, cost: { usd } };
}

/** One AI call with a strict JSON schema, through the caps; records its cost. → { out, usd, id } */
async function respond({ instructions, input, schema, name }) {
    if (!process.env.OPENAI_API_KEY) throw err('Clé OpenAI manquante sur le serveur.');
    await budget.assertBudget(db);
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 58000, maxRetries: 0 });
    const r = await ai.responses.create({
        model: MODEL,
        instructions: `${instructions}

Aujourd'hui : ${new Date().toISOString().slice(0, 10)}.`,
        input: [{ role: 'user', content: input }],
        text: { format: { type: 'json_schema', name, schema, strict: true } },
        ...(/^(gpt-5|od)/.test(MODEL) ? { reasoning: { effort: 'low' } } : {})
    });
    const usd = budget.responseCost(r);
    await budget.record(db, usd, 'call', admin).catch(e => console.error('[Marketing] coût non enregistré :', e.message));
    try { return { out: JSON.parse(r.output_text || '{}'), usd, id: r.id }; }
    catch (_) { throw err('Réponse IA illisible, réessayez.', 502); }
}

/** The part of a Studio item that is saved and checked (same shape as the library's spec). */
function specOf(it) {
    return { caption: it.caption, hashtags: it.hashtags, ...(it.kind === 'meme' ? { meme: it.meme } : it.kind === 'video' ? { video: it.video } : { post: it.post }) };
}

async function image(body, user) {
    const r = await generateImage(body, user);
    return { path: r.path, dataUrl: `data:image/png;base64,${r.b64}`, cost: { usd: r.usd } };
}

/** An AI image (gpt-image-1, medium), kept in Storage. → { path, b64, usd } */
async function generateImage(body, user) {
    if (!process.env.OPENAI_API_KEY) throw err('Clé OpenAI manquante sur le serveur.');
    const prompt = text(body.prompt, 1500).trim();
    if (!prompt) throw err('Décrivez l\'image.');
    await budget.assertBudget(db);
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 58000, maxRetries: 0 });
    const size = body.format === 'portrait' ? '1024x1536' : body.format === 'landscape' ? '1536x1024' : '1024x1024';
    const r = await ai.images.generate({
        model: IMAGE_MODEL, size, quality: 'medium', n: 1,
        prompt: `${prompt}\n\nSocial media background image. No text, no letters, no logos, no watermarks. Leave calm areas at the top and bottom for captions.`
    });
    const b64 = r.data?.[0]?.b64_json;
    if (!b64) throw err('Aucune image reçue.', 502);
    const usd = budget.imageCost(body.format);
    await budget.record(db, usd, 'image', admin).catch(e => console.error('[Marketing] coût non enregistré :', e.message));
    const buf = Buffer.from(b64, 'base64');
    const path = `marketing/images/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.png`;
    await admin.storage().bucket(BUCKET).file(path).save(buf, { resumable: false, metadata: { contentType: 'image/png', metadata: { createdBy: user?.email || user?.uid || '' } } });
    return { path, b64, usd };
}

async function readImage(path, res) {
    path = String(path || '');
    if (!/^marketing\/images\/[\w-]+\/[\w-]+\.(png|jpe?g|webp)$/.test(path)) throw err('Image introuvable.', 404);
    const [buf] = await admin.storage().bucket(BUCKET).file(path).download().catch(() => { throw err('Image introuvable.', 404); });
    res.set('Content-Type', path.endsWith('.png') ? 'image/png' : path.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
    res.set('Cache-Control', 'private, max-age=86400');
    res.send(buf);
}

async function upload(body, user) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl || ''));
    if (!m) throw err('Image invalide (PNG, JPEG ou WebP).');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 8 * 1024 * 1024) throw err('Image trop lourde (8 Mo au plus).');
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const path = `marketing/images/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
    await admin.storage().bucket(BUCKET).file(path).save(buf, { resumable: false, metadata: { contentType: `image/${m[1]}`, metadata: { createdBy: user?.email || user?.uid || '' } } });
    return { path };
}

function mountMarketing(app, { verifyToken }) {
    const r = express.Router();
    r.use(express.json({ limit: '12mb' }));
    const staff = (req, res, next) => (req.user?.staff === true ? next() : res.status(403).json({ success: false, error: 'Réservé à l\'équipe.' }));
    const handle = (fn) => async (req, res) => {
        try { res.json({ success: true, ...(await fn(req)) }); }
        catch (e) { if (!e.status || e.status >= 500) console.error('[Marketing]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    };
    r.use(verifyToken, staff);
    r.post('/assistant', handle(req => assistant(req.body || {})));
    r.post('/image', handle(req => image(req.body || {}, req.user)));
    r.post('/upload', handle(req => upload(req.body || {}, req.user)));
    r.get('/image', async (req, res) => {
        try { await readImage(req.query.path, res); }
        catch (e) { res.status(e.status || 400).json({ success: false, error: e.message }); }
    });
    r.post('/check', handle(async req => {
        const b = req.body || {}, s = await budget.getSettings(db);
        return { guard: guard.check({ kind: b.kind, spec: b.spec || {}, lang: b.lang, market: b.market }, s) };
    }));
    r.get('/items', handle(() => library.listItems(db)));
    r.post('/items', handle(async req => library.saveItem(db, admin, req.body || {}, req.user, await budget.getSettings(db))));
    r.post('/items/:id/status', handle(req => library.setStatus(db, admin, req.params.id, req.body || {}, req.user)));
    r.post('/items/:id/schedule', handle(req => library.setSchedule(db, req.params.id, req.body || {})));
    r.delete('/items/:id', handle(async req => { await db.collection(library.COL).doc(String(req.params.id)).delete(); return {}; }));
    // "Créer": ideas → batch → production → plan (batch.js)
    const deps = { db, admin, SYSTEM, ONE_SCHEMA, clean, specOf, respond, generateImage };
    deps.narrate = (body, user) => voice.narrate(deps, body, user);
    r.post('/voice', handle(async req => { const v = await deps.narrate(req.body || {}, req.user); return { path: v.path, sec: v.sec, text: v.text, cost: { usd: v.usd } }; }));
    r.post('/tale', handle(req => tale.fromScript(deps, req.body || {})));   // any script → an illustrated story (shot cards)
    r.post('/upload-audio', handle(req => voice.saveUpload(deps, req.body || {}, req.user)));
    r.get('/audio', async (req, res) => {
        try { await voice.readAudio(deps, req.query.path, res); }
        catch (e) { res.status(e.status || 400).json({ success: false, error: e.message }); }
    });
    r.post('/batches/:id/media', handle(req => batch.media(deps, req.params.id, String(req.body?.key || ''), req.user)));
    r.post('/ideas', handle(req => batch.ideas(deps, req.body || {})));
    r.get('/batches', handle(() => batch.listBatches(deps)));
    r.post('/batches', handle(req => batch.createBatch(deps, req.body || {}, req.user)));
    r.get('/batches/:id', handle(req => batch.getBatch(deps, req.params.id)));
    r.post('/batches/:id/produce', handle(req => batch.produce(deps, req.params.id, String(req.body?.key || ''), req.user)));
    r.post('/batches/:id/image', handle(req => batch.imageForJob(deps, req.params.id, String(req.body?.key || ''), req.user)));
    r.post('/batches/:id/retry', handle(req => batch.retry(deps, req.params.id, String(req.body?.key || ''))));
    r.post('/batches/:id/schedule', handle(req => batch.schedule(deps, req.params.id, req.body || {})));
    r.post('/batches/:id/approve', handle(req => batch.approveClean(deps, req.params.id, req.user)));
    r.get('/usage', handle(async () => ({ usage: await budget.getUsage(db), settings: await budget.getSettings(db) })));
    r.put('/settings', handle(async req => ({ settings: await budget.saveSettings(db, req.body || {}) })));
    app.use('/api/marketing', r);
}

module.exports = { mountMarketing, _clean: clean, ART_KEYS };
