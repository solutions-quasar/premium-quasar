/**
 * Quotes: AI quote assistant (staff) + public quote page (client) with online acceptance,
 * deposit payment, view tracking and automatic follow-ups.
 *
 * Data: Firestore `quotes/{id}` (the ERP Sales module's quotes). Fields used here, on top of the
 * existing ones (clientName, clientEmail, number, items[{desc, qty, price, notes?, optional?}], taxes, notes, status…):
 *   intro, scope { included, excluded, assumptions }, timeline, validDays, validUntil, depositPercent,
 *   followupsEnabled, publicToken, sentAt, followup { step, nextAt }, views { count, firstAt, lastAt },
 *   acceptance { name, at, selected, total, deposit, ip }, declined { at, reason }, depositPaidAt,
 *   analysis (internal market analysis, never shown to the client), ai { responseId }
 *
 * Staff routes (Bearer token, staff claim):
 *   POST /api/quotes/assistant          one AI step (the browser chains steps: Hosting cuts requests at 60 s)
 *   POST /api/quotes/:id/send           publish the quote page and email the link to the client
 * Public routes (no login, unguessable token):
 *   GET  /api/quotes/public/:token
 *   POST /api/quotes/public/:token/accept
 *   POST /api/quotes/public/:token/decline
 */
const express = require('express');
const crypto = require('crypto');
const OpenAI = require('openai');
const { db } = require('../firebase-admin');
const { writeDossier, dossierImage, publicDossier } = require('./dossier');
const { getCatalog, saveCatalog, catalogText } = require('./catalog');

const PUBLIC_BASE = process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca';
const ERP_URL = `${PUBLIC_BASE}/erp/#sales`;
const MODEL = process.env.QUOTE_AI_MODEL || 'gpt-5.5';
const stripe = process.env.STRIPE_SECRET_KEY ? require('stripe')(process.env.STRIPE_SECRET_KEY) : null;
const COMPANY = { name: 'Solutions Quasar Inc.', email: 'info@solutionsquasar.ca', address: '131 rue Montambault, Deschambault QC, G0A 1S0', site: 'solutionsquasar.ca' };

const nowIso = () => new Date().toISOString();
const quotesRef = () => db.collection('quotes');
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round(n * 100) / 100;
const str = (v, max = 4000) => String(v ?? '').trim().slice(0, max);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, lang = 'fr') => new Intl.NumberFormat(lang === 'en' ? 'en-CA' : 'fr-CA', { style: 'currency', currency: 'CAD' }).format(num(n));
const langOf = (q) => (q.clientLanguage === 'en' ? 'en' : 'fr');
const T = (lang, fr, en) => (lang === 'en' ? en : fr);

// ---------- Totals (same rules as the ERP editor: taxes on the subtotal) ----------

/**
 * selected: indexes of optional items the client kept (null = none).
 * Lines with monthly:true are recurring (price per month): they are totalled apart and never in the deposit.
 *   subtotal / taxes / total / deposit       = one-time amounts (paid for the project)
 *   monthly { subtotal, taxes, total }       = every month, from the start of the services
 */
function totalsOf(quote, selected = null) {
    const keep = new Set(selected || []);
    const items = (quote.items || []).map((it, i) => ({ ...it, index: i, lineTotal: round2(num(it.qty) * num(it.price)) }));
    const counted = items.filter(it => !it.optional || keep.has(it.index));
    const taxOn = (amount) => (quote.taxes || []).filter(t => num(t.rate) > 0).map(t => ({ name: str(t.name, 40), rate: num(t.rate), number: str(t.number, 60), amount: round2(amount * num(t.rate) / 100) }));
    const subtotal = round2(counted.filter(it => !it.monthly).reduce((n, it) => n + it.lineTotal, 0));
    const taxes = taxOn(subtotal);
    const total = round2(subtotal + taxes.reduce((n, t) => n + t.amount, 0));
    const mSub = round2(counted.filter(it => it.monthly).reduce((n, it) => n + it.lineTotal, 0));
    const mTaxes = taxOn(mSub);
    const depositPercent = Math.min(100, Math.max(0, num(quote.depositPercent)));
    return {
        items, subtotal, taxes, total, depositPercent, deposit: round2(total * depositPercent / 100),
        monthly: { subtotal: mSub, taxes: mTaxes, total: round2(mSub + mTaxes.reduce((n, t) => n + t.amount, 0)) },
        commitmentMonths: Math.max(0, Math.round(num(quote.commitmentMonths)))
    };
}

const validUntilOf = (q) => q.validUntil || (q.sentAt ? new Date(Date.parse(q.sentAt) + (num(q.validDays) || 30) * 86400e3).toISOString().slice(0, 10) : null);
const isExpired = (q) => { const v = validUntilOf(q); return !!v && v < new Date().toISOString().slice(0, 10); };

// ---------- AI assistant ----------

const SYSTEM = (lang, catalog = '') => `Tu es l'assistant de soumission de Solutions Quasar Inc. (Deschambault, Québec) : sites web, applications, agents IA (messagerie et téléphone), automatisations, SEO, marketing numérique, hébergement et maintenance. Tu travailles avec Benjamin, le propriétaire, qui te décrit le besoin d'un client. Ensemble, vous concevez une soumission claire, juste et compétitive.

Ta façon de travailler :
1. Comprends le besoin. S'il manque une information qui change vraiment le prix (nombre de pages, langues, contenu fourni, intégrations, délais, budget), pose au plus 3 questions courtes à la fois. Sinon, avance avec des hypothèses raisonnables, que tu écris dans scope.assumptions.
2. Construis la soumission avec l'outil update_quote, dès que tu as assez d'éléments, puis à chaque changement demandé. N'écris jamais la soumission en texte dans ta réponse : elle s'affiche à côté de la conversation.
   - Une ligne par livrable, avec un titre court et, dans details, ce qui est inclus (2 à 5 puces commençant par « - »).
   - Prix en dollars canadiens, avant taxes. Quantité 1 pour un forfait ; heures ou unités sinon.
   - Mets en optional:true les extras que le client peut ajouter ou non (SEO, photos, maintenance…).
   - Les services mensuels récurrents (hébergement, maintenance, agent IA, gestion de campagnes) : monthly:true, price = prix PAR MOIS, qty = 1 (ou le nombre d'unités par mois). Ne mets jamais « / mois » dans le titre et ne multiplie jamais par le nombre de mois : la page du client affiche « 349 $ / mois » à part du prix du projet. S'il y a un engagement minimal, mets commitmentMonths (ex. 12), sinon 0.
   - intro : 2 ou 3 phrases chaleureuses adressées au client, qui reformulent son besoin et ce que la soumission propose.
   - scope.excluded : ce qui n'est pas inclus, pour éviter les malentendus. timeline : étapes et délais réalistes.
   - depositPercent : 30 par défaut pour un projet, 0 pour du récurrent pur.
3. Prix du marché : quand tu proposes un prix pour un type de service, ou si Benjamin le demande, cherche sur le web (outil web_search) les prix pratiqués au Québec ou au Canada pour un service comparable (agences, pigistes, plateformes). Puis appelle record_market_analysis avec une fourchette basse / typique / haute par livrable important, le prix proposé, un verdict, et les sources réellement consultées (titre + URL). N'invente jamais un prix du marché ni une source.
Stratégie de prix Quasar : le site web est la porte d'entrée, au prix du catalogue pour un site vitrine comme ceux des démos ; n'augmente ce prix que pour une vraie complexité (boutique en ligne, beaucoup plus de pages), et dis-le. La valeur et la marge viennent des modules qui rapportent au client : Harper (l'agent IA), l'ERP sur mesure, le SEO local, l'hébergement. Propose-les quand ils servent le client, chacun avec un bénéfice concret ; ce qui n'est pas essentiel au départ va en option, pour que le client compose lui-même.
Catalogue Quasar, chaque fonctionnalité à la carte (avant taxes ; suis ces prix sauf raison claire que tu expliques). Le code entre crochets sert à te repérer, ne l'écris jamais dans la soumission :
${catalog}
Règles du catalogue :
- Pars des fonctionnalités à la carte qui répondent au besoin (celles montrées dans la démo s'il y en a une). Si une fonctionnalité n'est pas au catalogue, estime-la au taux horaire de développement et dis-le.
- ERP : jamais une seule ligne « ERP ». Le socle et chaque module choisi sont visibles (une ligne par module, ou un forfait qui les nomme tous dans details). Ajoute l'hébergement de l'ERP et les utilisateurs prévus en mensuel.
- Forfaits : c'est toi qui les composes. Quand 2 éléments ou plus d'une même famille vont ensemble, propose-les en un forfait (une ligne pour le prix unique, une ligne mensuelle s'il y a du récurrent, une ligne d'installation si besoin), avec le rabais prévu. Dans details, liste ce que le forfait contient. Mets dans listPrice la valeur à la carte d'une unité (somme des prix à la carte des éléments) : la page du client affiche alors le prix barré et l'économie, n'écris donc pas l'économie dans le texte. Reprends les forfaits de référence tels quels quand ils s'appliquent. Un élément seul reste au prix à la carte.
- Les options gardent leur prix à la carte, pour que le forfait reste le meilleur choix.
- SEO : en paiement unique, sauf le suivi mensuel, qui est une option.
4. Cohérence avec Quasar : appelle get_quasar_reference pour connaître les modèles, les textes réutilisables et les soumissions passées (acceptées ou refusées), et reste cohérent avec le catalogue.
5. Client : si Benjamin nomme un client, appelle find_client pour récupérer sa fiche CRM (courriel, ville, province, langue), puis mets-la dans update_quote.client.

Ta réponse à Benjamin (en français, même si la soumission est en anglais) : courte, concrète. Dis ce que tu as fait, ton raisonnement de prix en une ou deux phrases, et la prochaine question ou suggestion. Pas de Markdown lourd : phrases courtes, tirets au besoin.
La soumission elle-même (titres, détails, intro, portée, échéancier) est rédigée dans la langue du client : ${lang === 'en' ? 'ANGLAIS' : 'FRANÇAIS'}${lang === 'en' ? '' : ' (français du Québec, vouvoiement)'}.
Explication pour le client : chaque ligne a un benefit, une phrase simple et sans jargon sur ce que la ligne change pour le client (pars de « pour le client » du catalogue et adapte-la à son entreprise ; pour un forfait, une phrase pour l'ensemble). Garde le benefit d'une ligne qui ne change pas. Si la soumission a des phases (dossierPhases), chaque ligne a aussi sa phase.
Benjamin a toujours le dernier mot : tu proposes, il décide et c'est lui qui envoie. Tu ne promets jamais de délai ou de résultat garanti.`;

const TOOLS = [
    {
        type: 'function', name: 'update_quote',
        description: 'Updates the quote shown next to the chat. Only the fields given are replaced. items replaces the whole list of lines.',
        parameters: {
            type: 'object', additionalProperties: false,
            properties: {
                items: {
                    type: 'array', description: 'All the lines of the quote, in order.',
                    items: {
                        type: 'object', additionalProperties: false,
                        properties: {
                            title: { type: 'string', description: 'Short line title.' },
                            details: { type: 'string', description: 'What is included, 2-5 lines starting with "- ".' },
                            qty: { type: 'number' }, price: { type: 'number', description: 'Unit price in CAD before tax.' },
                            optional: { type: 'boolean', description: 'true = extra the client may add or not.' },
                            monthly: { type: 'boolean', description: 'true = recurring service, price is per month.' },
                            benefit: { type: 'string', description: 'Client dossier: one sentence on what this line changes for the client (keep the current one if the line did not change).' },
                            phase: { type: 'number', description: 'Client dossier: index of the strategy phase of this line (keep the current one).' },
                            listPrice: { type: 'number', description: 'Pack lines only: à la carte value of one unit (sum of the catalog prices of what the pack contains). The client page shows it struck through with the savings. Omit for lines that are not packs.' }
                        },
                        required: ['title', 'qty', 'price']
                    }
                },
                intro: { type: 'string', description: 'Message to the client at the top of the quote.' },
                scope: {
                    type: 'object', additionalProperties: false,
                    properties: { included: { type: 'string' }, excluded: { type: 'string' }, assumptions: { type: 'string' } }
                },
                timeline: { type: 'string', description: 'Steps and lead times, one per line.' },
                notes: { type: 'string', description: 'Conditions shown at the bottom (payment, revisions, validity).' },
                depositPercent: { type: 'number', description: 'Deposit on the one-time amount (monthly services are never in the deposit).' }, validDays: { type: 'number' },
                commitmentMonths: { type: 'number', description: 'Minimum commitment for the monthly services, in months (0 = none).' },
                client: {
                    type: 'object', additionalProperties: false,
                    properties: { name: { type: 'string' }, company: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' }, city: { type: 'string' }, province: { type: 'string' }, language: { type: 'string', enum: ['fr', 'en'] } }
                }
            }
        }
    },
    {
        type: 'function', name: 'record_market_analysis',
        description: 'Saves the internal market price analysis (never shown to the client).',
        parameters: {
            type: 'object', additionalProperties: false,
            properties: {
                summary: { type: 'string', description: 'Two or three sentences: where the quote stands against the market.' },
                comparisons: {
                    type: 'array',
                    items: {
                        type: 'object', additionalProperties: false,
                        properties: {
                            item: { type: 'string' }, low: { type: 'number' }, typical: { type: 'number' }, high: { type: 'number' },
                            unit: { type: 'string', description: 'e.g. "forfait", "/ mois", "/ heure"' },
                            ours: { type: 'number', description: 'Price proposed in the quote.' },
                            verdict: { type: 'string', enum: ['low', 'fair', 'high'] }
                        },
                        required: ['item', 'low', 'typical', 'high']
                    }
                },
                sources: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { title: { type: 'string' }, url: { type: 'string' } }, required: ['url'] } }
            },
            required: ['summary']
        }
    },
    {
        type: 'function', name: 'get_quasar_reference',
        description: 'Quasar quote templates, reusable texts, and recent quotes with their status (accepted / refused). The price list is in your instructions.',
        parameters: { type: 'object', additionalProperties: false, properties: { topic: { type: 'string', description: 'What you are pricing, to pick the most relevant past quotes.' } } }
    },
    {
        type: 'function', name: 'find_client',
        description: 'Looks up a client in the Quasar CRM by name or company.',
        parameters: { type: 'object', additionalProperties: false, properties: { name: { type: 'string' } }, required: ['name'] }
    }
];

async function quasarReference(topic = '') {
    const words = String(topic).toLowerCase().split(/\W+/).filter(w => w.length > 3);
    const score = (text) => words.reduce((n, w) => n + (String(text).toLowerCase().includes(w) ? 1 : 0), 0);
    const [sales, templates, past] = await Promise.all([
        db.collection('settings').doc('sales').get().catch(() => null),
        db.collection('quote_templates').limit(30).get().catch(() => ({ docs: [] })),
        quotesRef().orderBy('createdAt', 'desc').limit(60).get().catch(() => ({ docs: [] }))
    ]);
    const quotes = past.docs.map(d => d.data()).filter(q => (q.items || []).length).map(q => ({
        number: q.number, date: String(q.createdAt || '').slice(0, 10), status: q.status, client: q.clientCompany || q.clientName,
        subtotal: q.subtotal, items: (q.items || []).slice(0, 15).map(i => ({ desc: String(i.desc || '').split('\n')[0].slice(0, 120), qty: i.qty, price: num(i.price), optional: !!i.optional, monthly: !!i.monthly })),
        _score: score((q.items || []).map(i => i.desc).join(' '))
    })).sort((a, b) => b._score - a._score).slice(0, 15).map(({ _score, ...q }) => q);
    return {
        priceList: 'see "Grille de prix Quasar" in your instructions',
        reusableTexts: Object.keys((sales?.exists && sales.data().snippets) || {}).slice(0, 60),
        templates: templates.docs.map(d => ({ name: d.data().name, items: (d.data().items || []).slice(0, 12).map(i => ({ desc: String(i.desc || '').split('\n')[0].slice(0, 100), qty: i.qty, price: num(i.price) })) })),
        recentQuotes: quotes,
        stats: { accepted: quotes.filter(q => /accepted|paid/i.test(q.status)).length, refused: quotes.filter(q => /rejected/i.test(q.status)).length }
    };
}

async function findClient(name) {
    const term = String(name || '').toLowerCase().trim();
    if (term.length < 2) return { found: [] };
    const snap = await db.collection('clients').get();
    const found = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(c => `${c.name || ''} ${c.company || ''}`.toLowerCase().includes(term))
        .slice(0, 5)
        .map(c => ({ name: c.name || '', company: c.company || '', email: c.email || '', phone: c.phone || '', city: [c.city, c.state].filter(Boolean).join(', '), province: c.defaultTaxProvince || c.state || '', language: c.preferredLanguage === 'en' ? 'en' : 'fr' }));
    return { found };
}

/** The model's update_quote arguments → a clean patch for the ERP editor. */
function cleanPatch(a = {}) {
    const p = {};
    if (Array.isArray(a.items)) {
        p.items = a.items.slice(0, 40).map(it => ({
            desc: [str(it.title, 200), str(it.details, 2000)].filter(Boolean).join('\n'),
            qty: num(it.qty) || 1, price: round2(num(it.price)), ...(it.optional ? { optional: true } : {}), ...(it.monthly ? { monthly: true } : {}),
            ...(str(it.benefit) ? { benefit: str(it.benefit, 240) } : {}), ...(Number.isInteger(it.phase) && it.phase >= 0 ? { phase: Math.min(2, it.phase) } : {}),
            ...(num(it.listPrice) > num(it.price) ? { listPrice: round2(num(it.listPrice)) } : {})
        })).filter(it => it.desc);
    }
    for (const k of ['intro', 'timeline', 'notes']) if (k in a) p[k] = str(a[k]);
    if (a.scope) p.scope = { included: str(a.scope.included), excluded: str(a.scope.excluded), assumptions: str(a.scope.assumptions) };
    if ('depositPercent' in a) p.depositPercent = Math.min(100, Math.max(0, num(a.depositPercent)));
    if ('validDays' in a) p.validDays = Math.min(180, Math.max(1, Math.round(num(a.validDays)) || 30));
    if ('commitmentMonths' in a) p.commitmentMonths = Math.min(60, Math.max(0, Math.round(num(a.commitmentMonths))));
    if (a.client) p.client = Object.fromEntries(Object.entries(a.client).map(([k, v]) => [k, str(v, 200)]).filter(([, v]) => v));
    return p;
}

function cleanAnalysis(a = {}) {
    return {
        summary: str(a.summary, 1500),
        comparisons: (a.comparisons || []).slice(0, 20).map(c => ({ item: str(c.item, 150), low: num(c.low), typical: num(c.typical), high: num(c.high), unit: str(c.unit, 30), ours: c.ours == null ? null : num(c.ours), verdict: ['low', 'fair', 'high'].includes(c.verdict) ? c.verdict : null })),
        sources: (a.sources || []).filter(s => /^https?:\/\//.test(String(s.url || ''))).slice(0, 15).map(s => ({ title: str(s.title, 200) || str(s.url, 200), url: str(s.url, 500).replace(/[?&]utm_source=openai$/, '') })),
        at: nowIso()
    };
}

let webSearchTool = { type: 'web_search' };
async function createResponse(openai, params) {
    try {
        return await openai.responses.create({ ...params, tools: [webSearchTool, ...TOOLS] });
    } catch (e) {
        // Older API versions only know the preview tool name
        if (webSearchTool.type === 'web_search' && /web_search/.test(e.message || '')) {
            webSearchTool = { type: 'web_search_preview' };
            return openai.responses.create({ ...params, tools: [webSearchTool, ...TOOLS] });
        }
        throw e;
    }
}

/**
 * One assistant step.
 * In:  { message, quote, previousResponseId }  (new message from Benjamin)
 *  or  { previousResponseId, toolOutputs }     (continue after tools ran)
 * Out: { responseId, reply, patch, analysis, toolOutputs?, searches, citations }
 *      toolOutputs present = the browser must call again with them (the model is not done).
 */
async function assistantStep({ message, quote = {}, previousResponseId = null, toolOutputs = null }) {
    if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY manquant sur le serveur.');
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 58000, maxRetries: 0 });
    const lang = quote.clientLanguage === 'en' ? 'en' : 'fr';
    let input;
    if (toolOutputs?.length) {
        input = toolOutputs.map(t => ({ type: 'function_call_output', call_id: String(t.call_id), output: String(t.output).slice(0, 60000) }));
    } else {
        const state = {
            client: { name: quote.clientName, company: quote.clientCompany, email: quote.clientEmail, city: quote.clientCity, language: lang },
            number: quote.number, items: (quote.items || []).map(i => ({ desc: i.desc, qty: i.qty, price: i.price, optional: !!i.optional, monthly: !!i.monthly, ...(i.benefit ? { benefit: i.benefit } : {}), ...(i.phase != null ? { phase: i.phase } : {}), ...(i.listPrice ? { listPrice: i.listPrice } : {}) })),
            dossierPhases: (quote.dossier?.phases || []).map((p, i) => `${i}: ${p.title}`),
            commitmentMonths: quote.commitmentMonths ?? 0,
            intro: quote.intro || '', scope: quote.scope || {}, timeline: quote.timeline || '', notes: quote.notes || '',
            depositPercent: quote.depositPercent ?? null, validDays: quote.validDays ?? null, taxes: (quote.taxes || []).map(t => `${t.name} ${t.rate}%`)
        };
        input = [{ role: 'user', content: `${str(message, 8000)}\n\n[État actuel de la soumission, tel qu'affiché (Benjamin a pu le modifier à la main)]\n${JSON.stringify(state)}` }];
    }
    const params = {
        model: MODEL, instructions: SYSTEM(lang, catalogText(await getCatalog())), input,
        ...(previousResponseId ? { previous_response_id: previousResponseId } : {}),
        reasoning: { effort: 'low' }
    };
    let r;
    try {
        r = await createResponse(openai, params);
    } catch (e) {
        // Expired or unknown conversation id: start again from this message
        if (previousResponseId && !toolOutputs && /previous_response|not found/i.test(e.message || '')) {
            r = await createResponse(openai, { ...params, previous_response_id: undefined });
        } else throw e;
    }

    const out = { responseId: r.id, reply: r.output_text || '', patch: null, analysis: null, searches: 0, citations: [] };
    const calls = [];
    for (const item of r.output || []) {
        if (item.type === 'web_search_call') out.searches++;
        if (item.type === 'message') (item.content || []).forEach(c => (c.annotations || []).forEach(a => a.url && out.citations.push({ title: a.title || a.url, url: a.url.replace(/[?&]utm_source=openai$/, '') })));
        if (item.type === 'function_call') calls.push(item);
    }
    if (calls.length) {
        out.toolOutputs = [];
        for (const c of calls) {
            let args = {};
            try { args = JSON.parse(c.arguments || '{}'); } catch (_) { }
            let result;
            try {
                if (c.name === 'update_quote') {
                    out.patch = { ...(out.patch || {}), ...cleanPatch(args) };
                    const t = out.patch.items ? totalsOf({ items: out.patch.items, taxes: quote.taxes }) : null;
                    result = { ok: true, shown: true, ...(t ? { lines: out.patch.items.length, subtotalWithoutOptions: t.subtotal } : {}) };
                } else if (c.name === 'record_market_analysis') {
                    out.analysis = cleanAnalysis(args);
                    result = { ok: true, saved: true };
                } else if (c.name === 'get_quasar_reference') {
                    result = await quasarReference(args.topic);
                } else if (c.name === 'find_client') {
                    result = await findClient(args.name);
                } else result = { error: 'unknown tool' };
            } catch (e) { result = { error: e.message }; }
            out.toolOutputs.push({ call_id: c.call_id, output: JSON.stringify(result) });
        }
    }
    const seen = new Set();
    out.citations = out.citations.filter(c => !seen.has(c.url) && seen.add(c.url)).slice(0, 12);
    return out;
}

// ---------- Public quote page ----------

const newToken = () => crypto.randomBytes(18).toString('hex');

async function byToken(token) {
    if (!/^[a-f0-9]{36}$/.test(String(token || ''))) throw Object.assign(new Error('Soumission introuvable.'), { status: 404 });
    const snap = await quotesRef().where('publicToken', '==', token).limit(1).get();
    if (snap.empty) throw Object.assign(new Error('Soumission introuvable.'), { status: 404 });
    return { ref: snap.docs[0].ref, quote: { id: snap.docs[0].id, ...snap.docs[0].data() } };
}

/** What the client sees: never the internal analysis or AI data. */
function publicView(q) {
    const t = totalsOf(q, q.acceptance?.selected || null);
    const lang = langOf(q);
    return {
        lang, number: q.number || '', date: q.sentAt || q.createdAt || null, validUntil: validUntilOf(q), expired: isExpired(q),
        client: { name: q.clientName || '', company: q.clientCompany || '' },
        intro: q.intro || '', notes: q.notes || '', timeline: q.timeline || '',
        scope: q.scope || {},
        items: t.items.map(it => {
            const [title, ...rest] = String(it.desc || '').split('\n');
            return { index: it.index, title, details: [rest.join('\n'), it.notes || ''].filter(Boolean).join('\n').trim(), qty: num(it.qty), price: num(it.price), total: it.lineTotal, optional: !!it.optional, monthly: !!it.monthly, benefit: str(it.benefit, 240), phase: Number.isInteger(it.phase) ? it.phase : null, ...(num(it.listPrice) > num(it.price) ? { listPrice: num(it.listPrice) } : {}) };
        }),
        dossier: publicDossier(q.dossier),
        taxes: (q.taxes || []).filter(t => num(t.rate) > 0).map(t => ({ name: t.name, rate: num(t.rate), number: t.number || '' })),
        depositPercent: t.depositPercent, commitmentMonths: t.commitmentMonths,
        // 'draft' = not sent yet: the team previews it, the client page shows nothing to accept
        status: q.acceptance ? 'accepted' : q.declined ? 'declined' : !q.sentAt ? 'draft' : 'open',
        acceptance: q.acceptance ? { name: q.acceptance.name, at: q.acceptance.at, selected: q.acceptance.selected || [], total: q.acceptance.total, deposit: q.acceptance.deposit } : null,
        depositPaid: !!q.depositPaidAt,
        company: COMPANY
    };
}

async function teamAlert(q, { subject, title, color = '#DFA53A', details = [], snippet = '' }) {
    await require('../email-alert-service').sendAdminAlertEmail({
        subject, title: esc(title), badgeText: 'Soumission', badgeColor: color,
        details: [{ label: 'Soumission', value: esc(`${q.number || ''} · ${q.clientCompany || q.clientName || ''}`) }, ...details],
        snippet, ctaUrl: ERP_URL, ctaText: 'Ouvrir les ventes'
    }).catch(e => console.warn('[Quotes] Team alert failed:', e.message));
}

async function viewPublic(token, { track = true, lang = null } = {}) {
    const { ref, quote } = await byToken(token);
    if (track) {
        const first = !quote.views?.count;
        await ref.set({ views: { count: (quote.views?.count || 0) + 1, firstAt: quote.views?.firstAt || nowIso(), lastAt: nowIso() } }, { merge: true });
        if (first) teamAlert(quote, { subject: `👀 Soumission ouverte : ${quote.clientCompany || quote.clientName || quote.number}`, title: `${quote.clientName || 'Le client'} a ouvert la soumission` });
    }
    const view = publicView(quote);
    if (lang && lang !== view.lang) return applyTranslation(view, await translated(ref, quote, lang));
    return view;
}

// ---------- Translation (client page FR ⇄ EN) ----------
// The quote is written in the client's language; the other language is translated once by the AI and
// cached on the quote (translations.{lang} with a hash of the source: re-translated only when the text changes).

const TRANSLATE_MODEL = process.env.QUOTE_TRANSLATE_MODEL || 'gpt-5.4-mini';
const sourceOf = (v) => ({
    intro: v.intro, notes: v.notes, timeline: v.timeline, scope: { included: v.scope?.included || '', excluded: v.scope?.excluded || '', assumptions: v.scope?.assumptions || '' },
    items: v.items.map(i => ({ title: i.title, details: i.details, benefit: i.benefit || '' })),
    ...(v.dossier ? { dossier: { headline: v.dossier.headline, situation: v.dossier.situation, challenges: v.dossier.challenges, goals: v.dossier.goals.map(g => ({ title: g.title, text: g.text })), phases: v.dossier.phases } } : {})
});

async function translated(ref, quote, lang) {
    const src = sourceOf(publicView(quote));
    const hash = crypto.createHash('sha1').update(JSON.stringify(src)).digest('hex');
    const cached = quote.translations?.[lang];
    if (cached?.hash === hash && cached.content) return cached.content;
    if (!process.env.OPENAI_API_KEY) return null;
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 50000, maxRetries: 0 });
    const target = lang === 'en' ? 'English (Canada)' : 'French (Quebec, formal "vous")';
    try {
        const r = await openai.chat.completions.create({
            model: TRANSLATE_MODEL,
            response_format: { type: 'json_object' },
            messages: [
                { role: 'system', content: `Translate this business quote to ${target}. Keep the exact same JSON structure and keys, the same number of items in the same order, line breaks and "- " bullets. Translate naturally, as a native professional would write a quote. Keep amounts, brand and product names (Quasar, Google, Messenger…) unchanged. Return only the JSON.` },
                { role: 'user', content: JSON.stringify(src) }
            ]
        });
        const out = JSON.parse(r.choices[0]?.message?.content || '{}');
        if (!Array.isArray(out.items) || out.items.length !== src.items.length) throw new Error('item count changed');
        const content = {
            intro: str(out.intro), notes: str(out.notes), timeline: str(out.timeline),
            scope: { included: str(out.scope?.included), excluded: str(out.scope?.excluded), assumptions: str(out.scope?.assumptions) },
            items: out.items.map(i => ({ title: str(i.title, 300), details: str(i.details), benefit: str(i.benefit, 240) }))
        };
        const d = src.dossier, od = out.dossier;
        if (d && od && (od.goals || []).length === d.goals.length && (od.phases || []).length === d.phases.length && (od.challenges || []).length === d.challenges.length) {
            content.dossier = {
                headline: str(od.headline, 120), situation: str(od.situation, 800), challenges: od.challenges.map(c => str(c, 160)),
                goals: od.goals.map(g => ({ title: str(g.title, 80), text: str(g.text, 240) })),
                phases: od.phases.map(p => ({ title: str(p.title, 80), outcome: str(p.outcome, 400), duration: str(p.duration, 60) }))
            };
        }
        await ref.set({ translations: { [lang]: { hash, content, at: nowIso() } } }, { merge: true });
        return content;
    } catch (e) {
        console.warn('[Quotes] Translation failed:', e.message);
        return null;
    }
}

/** The client view with the translated texts (labels are translated by the page itself). */
function applyTranslation(view, c) {
    if (!c) return { ...view, translationFailed: true };
    return {
        ...view, lang: view.lang === 'en' ? 'fr' : 'en', translated: true,
        intro: c.intro, notes: c.notes, timeline: c.timeline, scope: c.scope,
        items: view.items.map((it, i) => ({ ...it, title: c.items[i]?.title || it.title, details: c.items[i]?.details ?? it.details, benefit: c.items[i]?.benefit || it.benefit })),
        dossier: view.dossier && c.dossier ? {
            ...view.dossier, headline: c.dossier.headline, situation: c.dossier.situation, challenges: c.dossier.challenges,
            goals: view.dossier.goals.map((g, i) => ({ ...g, ...c.dossier.goals[i] })), phases: c.dossier.phases
        } : view.dossier
    };
}

// A quote previewed before sending has a link but cannot be answered
const notSent = (q) => { if (!q.sentAt) throw Object.assign(new Error(T(langOf(q), 'Cette soumission n\'a pas encore été envoyée.', 'This quote has not been sent yet.')), { status: 409 }); };

/** Staff preview of the client page, also for a draft: gives the quote its link without sending anything. */
async function previewLink(id) {
    const ref = quotesRef().doc(String(id));
    const snap = await ref.get();
    if (!snap.exists) throw Object.assign(new Error('Soumission introuvable.'), { status: 404 });
    let token = snap.data().publicToken;
    if (!token) { token = newToken(); await ref.set({ publicToken: token, updatedAt: nowIso() }, { merge: true }); }
    return { token, url: `${PUBLIC_BASE}/quote.html?q=${token}&preview=1` };
}

async function acceptPublic(token, { name, selected = [], acceptTerms }, meta = {}) {
    const { ref, quote } = await byToken(token);
    notSent(quote);
    if (quote.acceptance) throw new Error(T(langOf(quote), 'Cette soumission est déjà acceptée.', 'This quote is already accepted.'));
    if (quote.declined) throw new Error(T(langOf(quote), 'Cette soumission a été refusée. Écrivez-nous pour en discuter.', 'This quote was declined. Write to us to talk about it.'));
    if (isExpired(quote)) throw new Error(T(langOf(quote), 'Cette soumission a expiré. Écrivez-nous pour la renouveler.', 'This quote has expired. Write to us to renew it.'));
    if (acceptTerms !== true) throw new Error(T(langOf(quote), 'Veuillez confirmer votre acceptation.', 'Please confirm your acceptance.'));
    const signer = str(name, 120);
    if (signer.length < 2) throw new Error(T(langOf(quote), 'Écrivez votre nom complet pour signer.', 'Type your full name to sign.'));
    const optionalIdx = new Set((quote.items || []).map((it, i) => (it.optional ? i : -1)).filter(i => i >= 0));
    const keep = [...new Set((Array.isArray(selected) ? selected : []).map(Number).filter(i => optionalIdx.has(i)))];
    const t = totalsOf(quote, keep);
    const acceptance = { name: signer, at: nowIso(), selected: keep, subtotal: t.subtotal, total: t.total, deposit: t.deposit, monthly: t.monthly.subtotal, monthlyTotal: t.monthly.total, ip: str(meta.ip, 60), userAgent: str(meta.userAgent, 300) };
    await ref.set({ acceptance, status: 'Accepted', acceptedAt: acceptance.at, followup: { step: 99, nextAt: null }, updatedAt: nowIso() }, { merge: true });
    const lang = langOf(quote);
    teamAlert(quote, {
        subject: `✅ Soumission acceptée : ${quote.clientCompany || quote.clientName || quote.number} (${money(t.total)})`,
        title: `${signer} a accepté la soumission`, color: '#3ecf8e',
        details: [
            { label: 'Projet, taxes incluses', value: esc(money(t.total)) },
            ...(t.monthly.subtotal ? [{ label: 'Services mensuels', value: esc(`${money(t.monthly.subtotal)} / mois + taxes${t.commitmentMonths ? ` (engagement ${t.commitmentMonths} mois)` : ''}`) }] : []),
            ...(keep.length ? [{ label: 'Options choisies', value: esc(keep.map(i => String(quote.items[i].desc || '').split('\n')[0]).join(', ')) }] : []),
            ...(t.deposit ? [{ label: 'Acompte demandé', value: esc(`${money(t.deposit)} (${t.depositPercent} %)`) }] : [])
        ]
    });
    let depositUrl = null;
    if (t.deposit > 0 && stripe) depositUrl = await depositCheckout(quote, token, t, lang).catch(e => { console.warn('[Quotes] Deposit checkout failed:', e.message); return null; });
    return { accepted: true, depositUrl, view: publicView({ ...quote, acceptance }) };
}

async function depositCheckout(quote, token, t, lang) {
    const back = `${PUBLIC_BASE}/quote.html?q=${token}`;
    const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        ...(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(quote.clientEmail || '') ? { customer_email: quote.clientEmail } : {}),
        line_items: [{
            price_data: {
                currency: 'cad', unit_amount: Math.round(t.deposit * 100),
                product_data: { name: T(lang, `Acompte de ${t.depositPercent} % · Soumission ${quote.number || ''}`, `${t.depositPercent}% deposit · Quote ${quote.number || ''}`), description: T(lang, `Sur un total de ${money(t.total, lang)} taxes incluses`, `On a total of ${money(t.total, lang)} including taxes`) }
            }, quantity: 1
        }],
        metadata: { type: 'quote_deposit', quoteId: quote.id },
        locale: lang,
        success_url: `${back}&paid=1`, cancel_url: `${back}&paid=0`
    });
    return session.url;
}

/** Deposit link again (client accepted earlier but closed the payment page). */
async function depositAgain(token) {
    const { quote } = await byToken(token);
    if (!quote.acceptance || quote.depositPaidAt) throw new Error('Rien à payer.');
    const t = totalsOf(quote, quote.acceptance.selected || []);
    if (!(t.deposit > 0) || !stripe) throw new Error('Rien à payer.');
    return { depositUrl: await depositCheckout(quote, token, t, langOf(quote)) };
}

/** Stripe webhook: checkout.session.completed with metadata.type = quote_deposit. */
async function depositPaid(session) {
    const id = session.metadata?.quoteId;
    if (!id) return;
    const ref = quotesRef().doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data().depositPaidAt) return;
    const amount = (session.amount_total || 0) / 100;
    await ref.set({ depositPaidAt: nowIso(), depositAmount: amount, depositSessionId: session.id, updatedAt: nowIso() }, { merge: true });
    const q = { id, ...snap.data() };
    teamAlert(q, { subject: `💳 Acompte payé : ${q.clientCompany || q.clientName || q.number} (${money(amount)})`, title: `Acompte de ${money(amount)} reçu`, color: '#3ecf8e' });
}

async function declinePublic(token, { reason }) {
    const { ref, quote } = await byToken(token);
    notSent(quote);
    if (quote.acceptance) throw new Error(T(langOf(quote), 'Cette soumission est déjà acceptée.', 'This quote is already accepted.'));
    if (quote.declined) return { declined: true };
    await ref.set({ declined: { at: nowIso(), reason: str(reason, 1500) }, status: 'Rejected', followup: { step: 99, nextAt: null }, updatedAt: nowIso() }, { merge: true });
    teamAlert(quote, { subject: `❌ Soumission refusée : ${quote.clientCompany || quote.clientName || quote.number}`, title: `${quote.clientName || 'Le client'} a refusé la soumission`, color: '#ef4444', snippet: str(reason, 1500) || '(aucune raison donnée)' });
    return { declined: true };
}

// ---------- Sending + follow-ups ----------

const FOLLOWUP_DAYS = [3, 7]; // after sending, when nothing happened

function clientEmail(q, url, kind = 'send') {
    const lang = langOf(q);
    const t = totalsOf(q);
    const firstName = String(q.clientName || '').split(' ')[0];
    const titles = {
        send: T(lang, `Votre soumission ${q.number || ''}`, `Your quote ${q.number || ''}`),
        f1: T(lang, `Avez-vous eu le temps de regarder la soumission ?`, `Did you have time to look at the quote?`),
        f2: T(lang, `Votre soumission est toujours disponible`, `Your quote is still available`)
    };
    const intros = {
        send: q.intro || T(lang, 'Voici notre soumission pour votre projet. Vous pouvez la consulter, choisir les options et l\'accepter en ligne.', 'Here is our quote for your project. You can review it, pick the options and accept it online.'),
        f1: T(lang, 'Je voulais m\'assurer que vous avez bien reçu notre soumission. Si vous avez des questions ou souhaitez ajuster quelque chose, répondez simplement à ce courriel.', 'I wanted to make sure you received our quote. If you have questions or want to adjust anything, just reply to this email.'),
        f2: T(lang, `Petit rappel : votre soumission est valide jusqu'au ${validUntilOf(q) || ''}. Nous serions heureux de démarrer votre projet.`, `A quick reminder: your quote is valid until ${validUntilOf(q) || ''}. We would be glad to start your project.`)
    };
    return {
        to: q.clientEmail,
        subject: kind === 'send' ? `${titles.send} · ${COMPANY.name}` : `${titles[kind]} · ${q.number || ''}`,
        title: esc(firstName ? `${T(lang, 'Bonjour', 'Hello')} ${firstName},` : titles[kind]),
        badgeText: T(lang, 'Soumission', 'Quote'), badgeColor: '#DFA53A',
        details: [
            { label: T(lang, 'Soumission', 'Quote'), value: esc(q.number || '') },
            ...(t.subtotal ? [{ label: T(lang, 'Projet', 'Project'), value: esc(`${money(t.subtotal, lang)} + taxes`) }] : []),
            ...(t.monthly.subtotal ? [{ label: T(lang, 'Services mensuels', 'Monthly services'), value: esc(`${money(t.monthly.subtotal, lang)} ${T(lang, '/ mois', '/ month')} + taxes`) }] : []),
            ...(validUntilOf(q) ? [{ label: T(lang, 'Valide jusqu\'au', 'Valid until'), value: esc(validUntilOf(q)) }] : [])
        ],
        snippet: intros[kind],
        ctaUrl: url, ctaText: T(lang, 'Voir et accepter la soumission', 'View and accept the quote')
    };
}

async function sendQuote(id, { user } = {}) {
    const ref = quotesRef().doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new Error('Soumission introuvable (enregistrez-la d\'abord).');
    const q = { id, ...snap.data() };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(q.clientEmail || '')) throw new Error('Ajoutez le courriel du client avant d\'envoyer.');
    if (!(q.items || []).length) throw new Error('La soumission est vide.');
    if (q.acceptance) throw new Error('Cette soumission est déjà acceptée.');
    const token = q.publicToken || newToken();
    const sentAt = nowIso();
    const validUntil = new Date(Date.now() + (num(q.validDays) || 30) * 86400e3).toISOString().slice(0, 10);
    const url = `${PUBLIC_BASE}/quote.html?q=${token}`;
    const next = { ...q, publicToken: token, sentAt, validUntil };
    const r = await require('../email-alert-service').sendAdminAlertEmail(clientEmail(next, url, 'send'));
    if (!r.success) throw new Error(`Courriel non envoyé : ${r.error || 'erreur inconnue'}`);
    const followupsOn = q.followupsEnabled !== false;
    await ref.set({
        publicToken: token, sentAt, validUntil, status: 'Sent', lastEmailedAt: sentAt, updatedAt: sentAt, declined: null,
        followup: { step: 0, nextAt: followupsOn ? new Date(Date.parse(sentAt) + FOLLOWUP_DAYS[0] * 86400e3).toISOString() : null },
        sentBy: user?.email || null
    }, { merge: true });
    // Prepare the other language now, so the FR/EN switch on the client page is instant
    translated(ref, next, langOf(next) === 'en' ? 'fr' : 'en').catch(() => { });
    return { url, sentAt, validUntil };
}

/** Called by the sequence worker every 2 minutes. */
async function processFollowups() {
    const snap = await quotesRef().where('followup.nextAt', '<=', nowIso()).limit(20).get().catch(() => ({ docs: [] }));
    for (const d of snap.docs) {
        const q = { id: d.id, ...d.data() };
        const step = q.followup?.step || 0;
        const stop = () => d.ref.set({ followup: { step: 99, nextAt: null } }, { merge: true });
        if (q.acceptance || q.declined || q.status !== 'Sent' || q.followupsEnabled === false || isExpired(q) || step >= FOLLOWUP_DAYS.length || !q.publicToken) { await stop(); continue; }
        // Claim this step first so two workers never send it twice
        const nextStep = step + 1;
        await d.ref.set({ followup: { step: nextStep, nextAt: FOLLOWUP_DAYS[nextStep] ? new Date(Date.parse(q.sentAt) + FOLLOWUP_DAYS[nextStep] * 86400e3).toISOString() : null } }, { merge: true });
        const r = await require('../email-alert-service').sendAdminAlertEmail(clientEmail(q, `${PUBLIC_BASE}/quote.html?q=${q.publicToken}`, nextStep === 1 ? 'f1' : 'f2'));
        await d.ref.set({ followupsSent: [...(q.followupsSent || []), { at: nowIso(), step: nextStep, ok: !!r.success }] }, { merge: true });
        console.log(`[Quotes] Follow-up ${nextStep} for ${q.number || d.id}: ${r.success ? 'sent' : r.error}`);
    }
}

// ---------- Router ----------

function mountQuotes(app, { verifyToken }) {
    const router = express.Router();
    router.use(express.json({ limit: '1mb' }));
    const handle = (fn) => async (req, res) => {
        try { res.json({ success: true, ...(await fn(req)) }); }
        catch (e) { console.error('[Quotes]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    };
    const staff = (req, res, next) => (req.user && req.user.role !== 'client') ? next() : res.status(403).json({ success: false, error: 'Réservé à l\'équipe.' });

    router.post('/assistant', verifyToken, staff, handle(async (req) => assistantStep(req.body || {})));
    router.get('/catalog', verifyToken, staff, handle(async () => ({ catalog: await getCatalog() })));
    router.put('/catalog', verifyToken, staff, handle(async (req) => ({ catalog: await saveCatalog(req.body?.catalog || {}, req.user) })));
    router.post('/dossier/write', verifyToken, staff, handle(async (req) => writeDossier(req.body?.quote || {})));
    router.post('/:id/dossier/image', verifyToken, staff, handle(async (req) => dossierImage(req.params.id, req.body || {})));
    router.post('/:id/send', verifyToken, staff, handle(async (req) => sendQuote(req.params.id, { user: req.user })));
    router.post('/:id/preview-link', verifyToken, staff, handle(async (req) => previewLink(req.params.id)));

    router.get('/public/:token', handle(async (req) => ({ quote: await viewPublic(req.params.token, { track: req.query.preview !== '1' && !req.query.lang, lang: ['fr', 'en'].includes(req.query.lang) ? req.query.lang : null }) })));
    router.post('/public/:token/accept', handle(async (req) => acceptPublic(req.params.token, req.body || {}, { ip: req.headers['x-forwarded-for'] || req.ip, userAgent: req.headers['user-agent'] })));
    router.post('/public/:token/deposit', handle(async (req) => depositAgain(req.params.token)));
    router.post('/public/:token/decline', handle(async (req) => declinePublic(req.params.token, req.body || {})));

    app.use('/api/quotes', router);
    console.log('[Quotes] Routes mounted on /api/quotes');
}

module.exports = { mountQuotes, processFollowups, depositPaid, totalsOf, _assistantStep: assistantStep, _sendQuote: sendQuote, _acceptPublic: acceptPublic, _viewPublic: viewPublic, _declinePublic: declinePublic, _publicView: publicView };
