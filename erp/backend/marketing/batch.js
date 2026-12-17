/**
 * Marketing › "Créer": the guided way to make content in quantity.
 *   1. type (mème, image, vidéo, texte) + platform (Facebook, Instagram, YouTube) → the format and the writing rules
 *   2. POST /ideas → the AI proposes N short ideas; Benjamin ticks the ones he keeps (and can ask for more)
 *   3. POST /batches → a batch: one job per (idea × language)
 *   4. the browser runs the jobs, 3 at a time: POST /batches/:id/produce { key } writes one content (one AI call,
 *      saved in the library as a draft with title + description + hashtags made for the platform), then
 *      POST /batches/:id/image { key } adds its AI image when the batch has images. One AI call per HTTP request.
 *   5. POST /batches/:id/schedule spreads the contents over the days (Benjamin publishes them himself),
 *      POST /batches/:id/approve approves what the check passed cleanly and sends the rest to review.
 *
 *   marketing_batches/{id} { type, kind, platform, langs[], market, brand, topic, images, ideas[{id,title,angle}],
 *                            jobs{ key: { i, ideaId, lang, status: pending|done|error, itemId, image: ''|done|none|error, error } },
 *                            estimate{usd}, plan{start,everyDays,time,skipWeekends}|null, createdAt, createdBy }
 * Every AI call goes through the caps (budget.js) and every content through the check (guard.js), like the Studio.
 */
const crypto = require('crypto');
const budget = require('./budget');
const library = require('./library');
const cartoon = require('./cartoon');
const sms = require('./sms');
const pixel = require('./pixel');
const tale = require('./tale');
const industries = require('./industries');

const COL = 'marketing_batches';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const text = (v, max = 2000) => String(v ?? '').slice(0, max);
const num = (v, fb) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : fb);

// What Benjamin picks in the wizard → the library kind it becomes ("image" = a meme drawn with the "photo" template)
const TYPES = {
    meme: { kind: 'meme', label: 'mème' },
    image: { kind: 'meme', label: 'image' },
    video: { kind: 'video', label: 'vidéo motion graphic' },
    story: { kind: 'video', label: 'vidéo voix off (une situation d\'entreprise racontée, puis la solution)' },
    cartoon: { kind: 'video', label: 'vidéo personnages (un épisode de la série animée : le patron du métier, Q l\'assistant Quasar et Ringo le téléphone)' },
    sms: { kind: 'video', label: 'vidéo conversation SMS (un client écrit à une entreprise, Q, l\'assistant Quasar, répond)' },
    pixel: { kind: 'video', label: 'vidéo pixel art (un niveau de jeu de plateforme rétro : le patron affronte les défis de sa journée, Q arrive en power-up)' },
    tale: { kind: 'video', label: 'histoire illustrée (des personnages simples avec de grosses émotions, en gros plans, racontent une situation d\'entreprise puis la solution ; voix off en anglais)' },
    post: { kind: 'post', label: 'publication texte' }
};
// Per platform: the types it takes, the format of each, and how to write for it
const PLATFORMS = {
    facebook: {
        label: 'Facebook', types: ['meme', 'image', 'video', 'story', 'cartoon', 'sms', 'pixel', 'tale', 'post'], format: { meme: 'square', image: 'portrait', video: 'vertical', story: 'vertical', cartoon: 'vertical', sms: 'vertical', pixel: 'vertical', tale: 'vertical' },
        rules: `Facebook (page d'entreprise). title = nom court du contenu pour la bibliothèque (pas publié). caption = la description publiée : 1re ligne = l'accroche qui donne envie de lire (elle est coupée après ~80 caractères), puis 1 à 3 phrases courtes, puis une question simple qui invite à commenter ou l'appel à l'action (appeler, écrire, visiter le site). 1 à 3 hashtags seulement (local + métier). Vidéo = Reel vertical.`
    },
    instagram: {
        label: 'Instagram', types: ['meme', 'image', 'video', 'story', 'cartoon', 'sms', 'pixel', 'tale'], format: { meme: 'portrait', image: 'portrait', video: 'vertical', story: 'vertical', cartoon: 'vertical', sms: 'vertical', pixel: 'vertical', tale: 'vertical' },
        rules: `Instagram. title = nom court du contenu pour la bibliothèque (pas publié). caption = la légende publiée : les 125 premiers caractères portent l'accroche (le reste est caché derrière « plus »), puis 2 à 4 phrases aérées (sauts de ligne), puis l'appel à l'action (« lien dans la bio », « écrivez-nous en message »). 3 à 5 hashtags précis (métier, ville, sujet), pas de hashtags génériques géants. Vidéo = Reel vertical.`
    },
    youtube: {
        label: 'YouTube', types: ['video', 'story', 'cartoon', 'sms', 'pixel', 'tale'], format: { video: 'vertical', story: 'vertical', cartoon: 'vertical', sms: 'vertical', pixel: 'vertical', tale: 'vertical' },
        rules: `YouTube Shorts. title = LE titre publié : 40 à 70 caractères, les mots qu'une personne taperait dans la recherche au début, clair et précis, pas de clickbait mensonger, pas tout en majuscules. caption = la description publiée : 2 à 4 phrases qui reprennent les mots du titre naturellement, puis le site ou le contact. 3 à 5 hashtags, dont Shorts.`
    }
};
const LANGS = ['fr', 'en', 'es'];
const LANG_NAME = { fr: 'français (acadien/québécois naturel)', en: 'anglais', es: 'espagnol' };
// Estimates shown before a batch is launched (the real cost of each call is recorded afterwards)
const EST = { text: num(process.env.MARKETING_EST_TEXT_USD, 0.04), ideas: num(process.env.MARKETING_EST_IDEAS_USD, 0.06), story: num(process.env.MARKETING_EST_STORY_USD, 0.07), voice: num(process.env.MARKETING_EST_VOICE_USD, 0.03) };
const STORY_IMAGES = 7;   // scenes of a voice-over video that get an image (estimate)
const MAX_IDEAS = 40, MAX_JOBS = 80;

function rulesFor(type, platform) {
    const p = PLATFORMS[platform];
    if (!p) throw err('Plateforme inconnue.');
    if (!TYPES[type]) throw err('Type de contenu inconnu.');
    if (!p.types.includes(type)) throw err(`${p.label} ne prend pas ce type de contenu.`);
    return p;
}
const formatOf = (type, platform) => PLATFORMS[platform]?.format?.[type] || '';

function langsFor(langs, market) {
    let out = (Array.isArray(langs) ? langs : []).filter(l => LANGS.includes(l));
    if (market === 'us') out = out.filter(l => l !== 'fr');
    if (!out.length) out = market === 'us' ? ['en'] : ['fr'];
    return [...new Set(out)];
}

const brandLine = (brand) => (brand && brand.name
    ? `${text(brand.name, 120)}${brand.about ? ` — ${text(brand.about, 600)}` : ''}${brand.accent ? ` — couleur d'accent ${text(brand.accent, 9)}` : ''}`
    : 'Solutions Quasar');

function estimate({ jobs = 0, images = false, type = 'meme', platform = 'facebook' }) {
    let each = EST.text + (images && (type === 'meme' || type === 'image') ? budget.imageCost(formatOf(type, platform)) : 0);
    if (type === 'story') each = EST.story + EST.voice + (images ? STORY_IMAGES * budget.imageCost('portrait') : 0);
    if (type === 'cartoon' || type === 'tale') each = EST.story + EST.voice;   // the episode + the short lines of each character
    return { usd: Math.round(jobs * each * 100) / 100, perItem: Math.round(each * 1000) / 1000 };
}

/** Step 2: the AI proposes ideas (titles + angle, in French for Benjamin). One call. */
async function ideas(deps, body) {
    const type = String(body.type || ''), platform = String(body.platform || '');
    const p = rulesFor(type, platform);
    const count = Math.min(MAX_IDEAS, Math.max(3, Math.round(num(body.count, 10))));
    const market = body.market === 'us' ? 'us' : 'ca';
    await budget.assertBudget(deps.db);
    const exclude = (Array.isArray(body.exclude) ? body.exclude : []).slice(0, 120).map(t => `- ${text(t, 140)}`).join('\n');
    const schema = {
        type: 'object', additionalProperties: false, required: ['ideas'],
        properties: { ideas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'angle'], properties: { title: { type: 'string' }, angle: { type: 'string' } } } } }
    };
    const input = `Propose exactement ${count} idées de ${TYPES[type].label} pour ${p.label}.
[Contenu pour] ${brandLine(body.brand)}
[Marché] ${market === 'us' ? 'États-Unis' : 'Canada'}
${body.topic ? `[Thème demandé] ${text(body.topic, 1500)}` : '[Thème] libre : varie les sujets autour des problèmes vrais des clients de cette entreprise.'}
${exclude ? `[Déjà proposées, ne pas répéter ni reformuler]\n${exclude}` : ''}
${type === 'sms' && body.audience === 'quasar' ? `[Conversation SMS] Un propriétaire de PME écrit à Solutions Quasar. Chaque idée = une industrie visée (${Object.values(industries.FAMILIES).map(f => f.label).join(', ')}) + une question ou objection du propriétaire (${sms.OBJECTIONS.join(', ')}). Varie les industries et les objections.\n` : ''}${type === 'sms' && body.audience !== 'quasar' ? `[Conversation SMS] Chaque idée = une industrie visée + un type de question du client (${sms.QUESTIONS.join(', ')}). Varie les industries et les questions.\n${industries.rulesText}\n` : ''}${type === 'pixel' ? `[Pixel art] ${industries.rulesText}\nChaque idée est un niveau : quel patron (industrie), quel jour ou moment, et les défis quotidiens qu'il affronte (un par obstacle) avant que Q arrive en power-up. Varie les industries et les défis.\n` : ''}${type === 'tale' ? `[Histoire illustrée] ${industries.rulesText}\nChaque idée est une petite histoire vraie en 7 à 10 plans : quel patron (industrie), quel client avec quel problème concret, le moment où l'appel se perd, puis Q qui répond et ce que le patron y gagne. Varie les industries et les situations.\n` : ''}${type === 'cartoon' ? `[Série] ${cartoon.rules.split('\n').slice(0, 11).join('\n')}\n${industries.rulesText}\nChaque idée est un épisode : la situation de départ (quelle industrie, quel moment) et le gag. Varie les patrons et les industries.\n` : ''}Chaque idée : title = l'idée en une phrase courte (6 à 14 mots, en français, pour que Benjamin la choisisse), angle = en une phrase, la situation ou la chute qui la rend drôle, utile ou partageable. Les idées sont toutes différentes les unes des autres (situations, émotions, formats variés), concrètes, jamais génériques.`;
    const r = await deps.respond({ instructions: deps.SYSTEM + `\n\nÉtape « idées » : ne produis pas encore les contenus, seulement la liste d'idées.\nRègles de la plateforme : ${p.rules}`, input, schema, name: 'marketing_ideas' });
    const list = (r.out.ideas || []).slice(0, count).map(x => ({ id: crypto.randomBytes(4).toString('hex'), title: text(x.title, 200), angle: text(x.angle, 400) })).filter(x => x.title);
    return { ideas: list, cost: { usd: r.usd } };
}

function batchView(id, b, items) {
    const jobs = Object.entries(b.jobs || {}).map(([key, j]) => ({ key, ...j })).sort((a, z) => a.i - z.i || LANGS.indexOf(a.lang) - LANGS.indexOf(z.lang));
    const count = (s) => jobs.filter(j => j.status === s).length;
    return {
        id, type: b.type, kind: b.kind, audience: b.audience || '', platform: b.platform, langs: b.langs || [], market: b.market || 'ca', brand: b.brand || null,
        topic: b.topic || '', images: !!b.images, ideas: b.ideas || [], jobs, estimate: b.estimate || null, plan: b.plan || null,
        done: count('done'), errors: count('error'), pending: count('pending'),
        createdBy: b.createdBy || '', createdAt: b.createdAt?.toDate?.().toISOString() || null,
        ...(items ? { items } : {})
    };
}

/** Step 3: the batch, one job per (idea × language). */
async function createBatch(deps, body, user) {
    const type = String(body.type || ''), platform = String(body.platform || '');
    rulesFor(type, platform);
    const market = body.market === 'us' ? 'us' : 'ca';
    const langs = type === 'story' || type === 'cartoon' || type === 'tale' ? ['en'] : langsFor(body.langs, market);   // voice-over and characters: English only
    const picked = (Array.isArray(body.ideas) ? body.ideas : []).map(x => ({ id: /^[\w-]{4,40}$/.test(String(x?.id || '')) ? String(x.id) : crypto.randomBytes(4).toString('hex'), title: text(x?.title, 200).trim(), angle: text(x?.angle, 400) })).filter(x => x.title);
    if (!picked.length) throw err('Choisissez au moins une idée.');
    if (picked.length * langs.length > MAX_JOBS) throw err(`Un lot fait au plus ${MAX_JOBS} contenus : gardez moins d'idées ou une seule langue.`);
    const images = type === 'image' ? true : (type === 'meme' || type === 'story') ? body.images !== false : false;
    const jobs = {};
    picked.forEach((idea, i) => langs.forEach(lang => { jobs[`${idea.id}_${lang}`] = { i, ideaId: idea.id, lang, status: 'pending', itemId: '', image: '', error: '' }; }));
    const brand = body.brand && typeof body.brand === 'object'
        ? { name: text(body.brand.name, 120) || 'Solutions Quasar', about: text(body.brand.about, 600), accent: /^#[0-9a-f]{6}$/i.test(String(body.brand.accent || '')) ? body.brand.accent : '#dfa53a' }
        : { name: 'Solutions Quasar', about: '', accent: '#dfa53a' };
    const data = {
        type, kind: TYPES[type].kind, platform, langs, market, brand, topic: text(body.topic, 1500), images, ideas: picked, jobs,
        ...(type === 'sms' ? { audience: body.audience === 'quasar' ? 'quasar' : 'client' } : {}),   // who texts: a business's customer, or an owner texting Quasar
        estimate: estimate({ jobs: Object.keys(jobs).length, images, type, platform }), plan: null,
        createdAt: deps.admin.firestore.FieldValue.serverTimestamp(), createdBy: user?.email || ''
    };
    const ref = await deps.db.collection(COL).add(data);
    return { batch: batchView(ref.id, { ...data, createdAt: null }) };
}

async function getBatch(deps, id, { withItems = true } = {}) {
    const snap = await deps.db.collection(COL).doc(String(id)).get();
    if (!snap.exists) throw err('Lot introuvable.', 404);
    let items;
    if (withItems) {
        const q = await deps.db.collection(library.COL).where('batchId', '==', snap.id).get();
        items = q.docs.map(d => library.view(d.id, d.data()));
    }
    return { batch: batchView(snap.id, snap.data(), items) };
}

async function listBatches(deps) {
    const snap = await deps.db.collection(COL).orderBy('createdAt', 'desc').limit(20).get();
    return { batches: snap.docs.map(d => { const v = batchView(d.id, d.data()); delete v.jobs; delete v.ideas; v.count = (v.done + v.errors + v.pending); return v; }) };
}

/** Step 4a: writes the content of one job (one AI call) and saves it in the library as a draft. */
async function produce(deps, id, key, user) {
    const ref = deps.db.collection(COL).doc(String(id));
    const snap = await ref.get();
    if (!snap.exists) throw err('Lot introuvable.', 404);
    const b = snap.data(), job = b.jobs?.[key];
    if (!job) throw err('Contenu du lot introuvable.', 404);
    if (job.status === 'done' && job.itemId) return { key, itemId: job.itemId, skipped: true };
    const p = rulesFor(b.type, b.platform), idea = (b.ideas || []).find(x => x.id === job.ideaId) || { title: '', angle: '' };
    const settings = await budget.assertBudget(deps.db);
    const format = formatOf(b.type, b.platform);
    const typeRule = b.type === 'image'
        ? `kind = meme, template = photo : une belle image (imagePrompt obligatoire, détaillé, sans texte) + top = un titre court posé sur l'image (3 à 9 mots) ; bottom facultatif (une courte précision). left/right vides.`
        : b.type === 'meme' ? `kind = meme : choisis le gabarit qui sert le mieux l'idée (classic, pov, twopanel, expectation, post).${b.images ? ' imagePrompt rempli (une image de fond servira).' : ' imagePrompt vide (fond aux couleurs de la marque).'}`
            : b.type === 'video' ? 'kind = video : motion graphic vertical, 15 à 30 s, dernière scène = cta.'
            : b.type === 'story' ? `kind = video, VIDÉO VOIX OFF de 45 à 75 s : une histoire vraie de petite entreprise, racontée par une voix (narration de chaque scène), puis la solution apportée. 6 à 8 scènes, narration totale de 110 à 170 mots (environ 150 mots par minute).
  Structure : 1) hook = la situation concrète (qui, quand, ce qui tourne mal ; ex. « It's 9 p.m. A homeowner has water all over the kitchen floor… ») ; 2) la conséquence pour le propriétaire (ce qu'il perd, sans chiffre inventé) ; 3) le tournant (« Here's what changes with … ») ; 4 et 5) la solution concrète, ce que l'outil fait pour vrai (bullets ou compare) ; 6) le résultat que le propriétaire peut constater lui-même ; 7) cta.
  narration = les mots dits (phrases courtes, naturelles, à l'oral, sans liste ni symbole, chiffres écrits en lettres sauf l'heure). title / items / sub = le texte court à l'écran, qui résume la narration sans la répéter mot à mot. seconds = durée estimée de la narration.
  Jamais de scène stat avec un pourcentage ou un multiplicateur.${b.images ? ' imagePrompt de chaque scène = une illustration en anglais, cinématographique, sans texte ni logo, cohérente d\'une scène à l\'autre (même entreprise, même lieu).' : ' imagePrompt vide pour toutes les scènes.'}`
                : 'kind = post : post.text = la publication complète ; caption peut répéter le texte en plus court.';
    const input = `Produis exactement 1 contenu, prêt à publier, à partir de cette idée choisie par Benjamin.
[Idée] ${idea.title}${idea.angle ? `\n[Angle] ${idea.angle}` : ''}
[Type] ${typeRule}
[Plateforme] ${p.rules}
[Format] ${format || 'n/a'}
[Langue] ${LANG_NAME[job.lang]} : tous les textes du contenu (title compris) sont dans cette langue, lang = ${job.lang}.
[Contenu pour] ${brandLine(b.brand)}
[Marché] ${b.market === 'us' ? 'États-Unis (jamais de français)' : 'Canada'}
${b.topic ? `[Thème du lot] ${b.topic}` : ''}`;
    if (b.type === 'cartoon') return produceCartoon(deps, { ref, snap, b, key, job, idea, p, format, settings, user });
    if (b.type === 'sms') return produceSms(deps, { ref, snap, b, key, job, idea, p, format, settings, user });
    if (b.type === 'tale') return produceSms(deps, { ref, snap, b, key, job, idea, p, format, settings, user }, { what: 'histoire illustrée', english: true, voiced: true, rules: tale.rules, schema: tale.SCHEMA, name: 'marketing_tale', clean: (out) => tale.clean(out) });
    if (b.type === 'pixel') return produceSms(deps, { ref, snap, b, key, job, idea, p, format, settings, user }, { what: 'niveau', rules: pixel.rules, schema: pixel.SCHEMA, name: 'marketing_pixel', clean: (out) => pixel.clean(out, { format, accent: b.brand?.accent }) });
    let r;
    try {
        r = await deps.respond({ instructions: deps.SYSTEM, input, schema: deps.ONE_SCHEMA, name: 'marketing_one' });
    } catch (e) {
        await ref.update({ [`jobs.${key}.status`]: 'error', [`jobs.${key}.error`]: text(e.message, 300) }).catch(() => { });
        throw e;
    }
    const it = deps.clean([r.out.item])[0];
    if (!it) {
        await ref.update({ [`jobs.${key}.status`]: 'error', [`jobs.${key}.error`]: 'Réponse vide.' });
        throw err('Réponse IA vide, réessayez.', 502);
    }
    it.kind = b.kind; it.lang = job.lang;
    if (it.kind === 'meme') {
        it.meme = it.meme || { template: 'classic', top: '', bottom: '', left: '', right: '', imagePrompt: '' };
        it.meme.format = format === 'portrait' ? 'portrait' : 'square';
        if (b.type === 'image') { it.meme.template = 'photo'; it.meme.left = ''; it.meme.right = ''; }
        else if (it.meme.template === 'photo') it.meme.template = 'classic';
        if (!b.images) it.meme.imagePrompt = '';
        it.meme.imagePath = '';
    }
    if (it.kind === 'video' && it.video) {
        it.video.format = format || 'vertical'; it.video.accent = b.brand?.accent || it.video.accent;
        if (b.type === 'story') {
            it.video.narrated = true;
            for (const sc of it.video.scenes || []) {
                if (!b.images) delete sc.imagePrompt;
                if (sc.narration) sc.seconds = Math.min(30, Math.max(2, sc.narration.split(/\s+/).length / 2.5 + .6));   // until the voice is made
            }
        }
    }
    if (it.kind === 'post') it.post = { platform: b.platform === 'youtube' ? 'facebook' : b.platform, text: it.post?.text || it.caption };
    const spec = deps.specOf(it);
    if (b.platform === 'youtube') spec.title = it.title;   // the published title is checked too
    const saved = await library.saveItem(deps.db, deps.admin,
        { kind: it.kind, title: it.title || idea.title, spec, lang: job.lang, market: b.market, brand: b.brand, cost: { usd: r.usd } },
        user, settings, { batchId: snap.id, jobKey: key, channel: b.platform });
    const needsImage = b.type === 'story' || (!!b.images && it.kind === 'meme' && !!it.meme.imagePrompt);   // story: the voice, and the scene images
    await ref.update({ [`jobs.${key}.status`]: 'done', [`jobs.${key}.itemId`]: saved.id, [`jobs.${key}.error`]: '', [`jobs.${key}.image`]: needsImage ? '' : 'none' });
    return { key, itemId: saved.id, status: saved.status, guard: saved.guard, needsImage, cost: { usd: r.usd } };
}

/** Step 4a for a character video: one episode of the series (cartoon.js), English only; its voices come next (media). */
async function produceCartoon(deps, { ref, snap, b, key, job, idea, p, format, settings, user }) {
    const input = `Écris exactement 1 épisode à partir de cette idée choisie par Benjamin.
[Idée] ${idea.title}${idea.angle ? `\n[Angle] ${idea.angle}` : ''}
[Plateforme] ${p.rules}
[Langue] anglais pour tout (title, caption, hashtags, textes à l'écran, répliques).
[Contenu pour] ${brandLine(b.brand)}
[Marché] ${b.market === 'us' ? 'États-Unis' : 'Canada'}
${b.topic ? `[Thème du lot] ${b.topic}` : ''}`;
    let r;
    try {
        r = await deps.respond({ instructions: `${deps.SYSTEM}\n\n${cartoon.rules}`, input, schema: cartoon.SCHEMA, name: 'marketing_cartoon' });
    } catch (e) {
        await ref.update({ [`jobs.${key}.status`]: 'error', [`jobs.${key}.error`]: text(e.message, 300) }).catch(() => { });
        throw e;
    }
    const ep = cartoon.clean(r.out, { format, accent: b.brand?.accent });
    const spec = { caption: ep.caption, hashtags: ep.hashtags, video: ep.video };
    if (b.platform === 'youtube') spec.title = ep.title;
    const saved = await library.saveItem(deps.db, deps.admin,
        { kind: 'video', title: ep.title || idea.title, spec, lang: 'en', market: b.market, brand: b.brand, cost: { usd: r.usd } },
        user, settings, { batchId: snap.id, jobKey: key, channel: b.platform });
    const needsImage = ep.video.scenes.some(sc => sc.narration);   // the voices of the lines
    await ref.update({ [`jobs.${key}.status`]: 'done', [`jobs.${key}.itemId`]: saved.id, [`jobs.${key}.error`]: '', [`jobs.${key}.image`]: needsImage ? '' : 'none' });
    return { key, itemId: saved.id, status: saved.status, guard: saved.guard, needsImage, cost: { usd: r.usd } };
}

/** Step 4a for an SMS conversation video (sms.js) or a pixel-art level (pixel.js, through kit): one call, no media to make afterwards. */
async function produceSms(deps, { ref, snap, b, key, job, idea, p, format, settings, user }, kit = null) {
    const input = `Écris exactement 1 ${kit?.what || 'conversation'} à partir de cette idée choisie par Benjamin.
[Idée] ${idea.title}${idea.angle ? `\n[Angle] ${idea.angle}` : ''}
[Plateforme] ${p.rules}
[Langue] ${kit?.english ? 'anglais pour tout (title, caption, hashtags, titres, bulles, voix)' : `${LANG_NAME[job.lang]} : tous les textes (title, caption, hashtags, hook, ${kit ? 'jour, segments, étiquettes' : 'textos'}, fin) sont dans cette langue`}.
[Contenu pour] ${brandLine(b.brand)}
[Marché] ${b.market === 'us' ? 'États-Unis (jamais de français)' : 'Canada'}
${b.topic ? `[Thème du lot] ${b.topic}` : ''}`;
    let r;
    try {
        r = await deps.respond({ instructions: `${deps.SYSTEM}\n\n${kit ? kit.rules : sms.rulesFor(b.audience)}`, input, schema: kit ? kit.schema : sms.SCHEMA, name: kit ? kit.name : 'marketing_sms' });
    } catch (e) {
        await ref.update({ [`jobs.${key}.status`]: 'error', [`jobs.${key}.error`]: text(e.message, 300) }).catch(() => { });
        throw e;
    }
    const conv = kit ? kit.clean(r.out) : sms.clean(r.out, { format, accent: b.brand?.accent, audience: b.audience });
    const spec = { caption: conv.caption, hashtags: conv.hashtags, video: conv.video };
    if (b.platform === 'youtube') spec.title = conv.title;
    const saved = await library.saveItem(deps.db, deps.admin,
        { kind: 'video', title: conv.title || idea.title, spec, lang: kit?.english ? 'en' : job.lang, market: b.market, brand: b.brand, cost: { usd: r.usd } },
        user, settings, { batchId: snap.id, jobKey: key, channel: b.platform });
    const needsImage = !!kit?.voiced;   // illustrated stories: the voices come next (media)
    await ref.update({ [`jobs.${key}.status`]: 'done', [`jobs.${key}.itemId`]: saved.id, [`jobs.${key}.error`]: '', [`jobs.${key}.image`]: needsImage ? '' : 'none' });
    return { key, itemId: saved.id, status: saved.status, guard: saved.guard, needsImage, cost: { usd: r.usd } };
}

/** Step 4b: the AI image of one content (memes and images of a batch with images). */
async function imageForJob(deps, id, key, user) {
    const ref = deps.db.collection(COL).doc(String(id));
    const snap = await ref.get();
    if (!snap.exists) throw err('Lot introuvable.', 404);
    const job = snap.data().jobs?.[key];
    if (!job?.itemId) throw err('Le texte de ce contenu n\'est pas encore produit.', 409);
    const iref = deps.db.collection(library.COL).doc(job.itemId);
    const isnap = await iref.get();
    if (!isnap.exists) throw err('Contenu introuvable (supprimé ?).', 404);
    const item = isnap.data(), m = item.spec?.meme;
    if (!m?.imagePrompt) { await ref.update({ [`jobs.${key}.image`]: 'none' }); return { key, skipped: true }; }
    if (m.imagePath) { await ref.update({ [`jobs.${key}.image`]: 'done' }); return { key, path: m.imagePath, skipped: true }; }
    let r;
    try { r = await deps.generateImage({ prompt: m.imagePrompt, format: m.format }, user); }
    catch (e) { await ref.update({ [`jobs.${key}.image`]: 'error', [`jobs.${key}.error`]: text(e.message, 300) }).catch(() => { }); throw e; }
    const FV = deps.admin.firestore.FieldValue;
    await iref.update({ 'spec.meme.imagePath': r.path, 'cost.usd': FV.increment(r.usd), updatedAt: FV.serverTimestamp() });
    await ref.update({ [`jobs.${key}.image`]: 'done', [`jobs.${key}.error`]: '' });
    return { key, path: r.path, cost: { usd: r.usd } };
}

/**
 * Step 4b, for every type: the next missing media of one content, one AI call at most per request.
 *   meme / image → its image (imageForJob);  voice-over video → first the voices of all scenes (Telnyx, a few seconds each),
 *   then one scene image per request. → { key, remaining }  (0 = the content is complete)
 */
async function media(deps, id, key, user) {
    const ref = deps.db.collection(COL).doc(String(id));
    const snap = await ref.get();
    if (!snap.exists) throw err('Lot introuvable.', 404);
    const b = snap.data(), job = b.jobs?.[key];
    if (!job?.itemId) throw err('Le texte de ce contenu n\'est pas encore produit.', 409);
    if (b.type !== 'story' && b.type !== 'cartoon' && b.type !== 'tale') { const r = await imageForJob(deps, id, key, user); return { ...r, remaining: 0 }; }
    const iref = deps.db.collection(library.COL).doc(job.itemId);
    const isnap = await iref.get();
    if (!isnap.exists) throw err('Contenu introuvable (supprimé ?).', 404);
    const scenes = isnap.data().spec?.video?.scenes || [];
    const FV = deps.admin.firestore.FieldValue;
    const fail = async (e) => { await ref.update({ [`jobs.${key}.image`]: 'error', [`jobs.${key}.error`]: text(e.message, 300) }).catch(() => { }); throw e; };
    let usd = 0;
    const voiceless = scenes.filter(sc => sc.narration && (!sc.audioPath || sc.audioText !== sc.narration || (!!sc.beat && (sc.audioSpeaker || '') !== (sc.speaker || ''))));
    if (voiceless.length) {
        try {
            await Promise.all(voiceless.map(async sc => {
                const v = await deps.narrate({ text: sc.narration, speaker: sc.beat ? sc.speaker || '' : '' }, user);   // character videos: the speaker's own voice
                Object.assign(sc, { audioPath: v.path, audioSec: v.sec, audioText: sc.narration }); usd += v.usd;
                if (sc.beat) sc.audioSpeaker = sc.speaker || '';
            }));
        } catch (e) { return fail(e); }
    } else {
        const sc = scenes.find(x => x.imagePrompt && !x.imagePath);
        if (sc) {
            try { const r = await deps.generateImage({ prompt: sc.imagePrompt, format: 'portrait' }, user); sc.imagePath = r.path; usd += r.usd; }
            catch (e) { return fail(e); }
        }
    }
    await iref.update({ 'spec.video.scenes': scenes, 'cost.usd': FV.increment(usd), updatedAt: FV.serverTimestamp() });
    const remaining = scenes.filter(x => x.imagePrompt && !x.imagePath).length;
    if (!remaining) await ref.update({ [`jobs.${key}.image`]: 'done', [`jobs.${key}.error`]: '' });
    return { key, remaining, cost: { usd } };
}

/** Puts back an errored job (and its image) so the browser runs it again. */
async function retry(deps, id, key) {
    const ref = deps.db.collection(COL).doc(String(id));
    const snap = await ref.get();
    const job = snap.exists && snap.data().jobs?.[key];
    if (!job) throw err('Contenu du lot introuvable.', 404);
    const patch = { [`jobs.${key}.error`]: '' };
    if (job.status === 'error') patch[`jobs.${key}.status`] = 'pending';
    if (job.image === 'error') patch[`jobs.${key}.image`] = '';
    await ref.update(patch);
    return { key };
}

/** Dates of a plan: n slots from start, every everyDays days, optionally skipping Saturday and Sunday. */
function planDates({ start, everyDays = 1, skipWeekends = false }, n) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(start || '')) || Number.isNaN(Date.parse(start))) throw err('Date de début invalide.');
    const step = Math.min(30, Math.max(1, Math.round(num(everyDays, 1))));
    const d = new Date(`${start}T12:00:00Z`), out = [];
    const weekend = () => [0, 6].includes(d.getUTCDay());
    while (skipWeekends && weekend()) d.setUTCDate(d.getUTCDate() + 1);
    for (let i = 0; i < n; i++) {
        out.push(d.toISOString().slice(0, 10));
        d.setUTCDate(d.getUTCDate() + step);
        while (skipWeekends && weekend()) d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
}

/** Step 5a: spreads the batch over the days, one idea per slot (its languages share the slot). Rejected contents are left out. */
async function schedule(deps, id, body) {
    const { batch } = await getBatch(deps, id);
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.time || '')) ? String(body.time) : '';
    const plan = { start: String(body.start || ''), everyDays: Math.min(30, Math.max(1, Math.round(num(body.everyDays, 1)))), time, skipWeekends: body.skipWeekends === true };
    const order = new Map(batch.jobs.map(j => [j.itemId, j]));
    const items = batch.items.filter(x => x.status !== 'rejected' && order.has(x.id));
    const ideaIds = [...new Set(batch.jobs.filter(j => items.some(x => x.id === j.itemId)).map(j => j.ideaId))];
    const dates = planDates(plan, ideaIds.length);
    const dateOf = new Map(ideaIds.map((k, i) => [k, dates[i]]));
    const w = deps.db.batch();
    for (const x of items) {
        const sch = library.cleanSchedule({ date: dateOf.get(order.get(x.id).ideaId), time, channel: batch.platform });
        w.set(deps.db.collection(library.COL).doc(x.id), { schedule: sch }, { merge: true });
    }
    w.set(deps.db.collection(COL).doc(batch.id), { plan }, { merge: true });
    await w.commit();
    return { scheduled: items.length, first: dates[0] || null, last: dates[dates.length - 1] || null, plan };
}

/** Step 5b: approves every draft/review content of the batch whose check is clean; the ones with alerts go to review, errors stay in draft. */
async function approveClean(deps, id, user) {
    const { batch } = await getBatch(deps, id);
    const FV = deps.admin.firestore.FieldValue, by = user?.email || '';
    const out = { approved: 0, toReview: 0, blocked: 0 };
    const w = deps.db.batch();
    for (const x of batch.items) {
        if (x.status !== 'draft' && x.status !== 'review') continue;
        const g = x.guard || {}, ref = deps.db.collection(library.COL).doc(x.id);
        if ((g.errors || 0) > 0) { out.blocked++; continue; }
        if ((g.warnings || 0) > 0) { if (x.status === 'draft') w.set(ref, { status: 'review', statusAt: FV.serverTimestamp(), statusBy: by }, { merge: true }); out.toReview++; continue; }
        w.set(ref, { status: 'approved', statusAt: FV.serverTimestamp(), statusBy: by, approvedBy: by, approvedAt: FV.serverTimestamp(), ack: false, rejectReason: '' }, { merge: true });
        out.approved++;
    }
    await w.commit();
    return out;
}

module.exports = { ideas, createBatch, getBatch, listBatches, produce, imageForJob, media, retry, schedule, approveClean, planDates, estimate, langsFor, rulesFor, formatOf, TYPES, PLATFORMS, EST, COL };
