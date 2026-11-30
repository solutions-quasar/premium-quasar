/**
 * Campaign assistant: the side panel of ERP › Campagnes (same pattern as the quote assistant).
 * Benjamin talks (or pastes raw notes); the AI asks what it needs and creates / edits the campaign through tools.
 * One AI step per HTTP call (Hosting cuts requests at 60 s): the browser chains the steps with toolOutputs.
 *
 * It can change the settings and texts (targeting, sequence, booking, sender identity, agent prompt + documentation).
 * It can never: activate or pause, turn on the hunter, auto sending or the reply agent, pick or connect a mailbox, touch the bridge.
 */
const OpenAI = require('openai');
const store = require('./store');

const MODEL = process.env.CAMPAIGN_ASSISTANT_MODEL || process.env.QUOTE_AI_MODEL || 'gpt-5.5';
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const VARS = ['greeting', 'first_name', 'company', 'city', 'industry', 'icebreaker', 'booking_link', 'sender_name', 'sender_title', 'sender_company'];

const SYSTEM = `Tu es l'assistant des campagnes de prospection de Solutions Quasar. Une campagne trouve des PME pour un client de Quasar (une petite entreprise de services), leur envoie une courte séquence de courriels depuis la boîte du client, et les prospects réservent un appel découverte dans l'agenda du client. Tu travailles avec Benjamin, le propriétaire de Quasar.

Ta façon de travailler :
1. Benjamin te donne des infos, souvent en vrac (notes d'appel, texte du site du client, prix…), ou te demande un changement.
2. S'il manque une info importante, pose au plus 3 questions courtes à la fois. Les plus utiles : qui est le client et ce qu'il vend, à qui (secteurs, taille), où (villes, région), le nom et le titre de la personne qui signe, son adresse postale (obligatoire par la loi), ses heures pour les appels, ses prix. Pour le reste, avance avec des valeurs raisonnables et dis-les.
3. Dès que tu connais au moins le client et son offre : appelle create_campaign s'il n'y a pas encore de campagne, sinon update_campaign. Ensuite, chaque changement demandé passe par update_campaign. N'écris jamais la campagne en texte dans ta réponse : elle s'affiche à côté de la conversation.
4. Si Benjamin donne l'adresse du site du client, tu peux le consulter avec web_search pour comprendre l'offre. N'invente jamais de faits (prix, adresse, diplômes, résultats, noms).

Règles de contenu :
- name : « <Client> — <zone ciblée> ». language : la langue des PROSPECTS (en pour les États-Unis, fr pour le Québec), et les courriels, le titre et la description de réservation sont écrits dans cette langue.
- targeting.cities : une ville par entrée, « Ville, ST » (code d'état ou de province), 40 au plus ; une région = ses villes principales. targeting.industries : catégories Google Maps en anglais (« Dental Clinic », « HVAC Contractor »), 25 au plus.
- Mots-clés de qualification : en minuscules, trouvés sur le site d'un prospect. Positifs = signes qu'il a besoin de l'offre. Négatifs = signes qu'il ne l'a pas (il a déjà le service à l'interne).
- Séquence (outreach.steps) : 3 courriels (4 au plus). Le 1er : delayDays 0 et un objet ; les relances : delayDays 2 à 6 et objet "" (envoyées en réponse dans le même fil). Texte brut, sans Markdown. 60 à 140 mots pour le 1er, relances plus courtes, la dernière est un au revoir poli. Une seule demande : un court appel avec {{booking_link}} (la durée = booking.durationMin).
  Variables permises : ${VARS.map(v => `{{${v}}}`).join(' ')}. Commence par « {{greeting}}, » puis une ligne vide. Dans le 1er courriel, mets {{icebreaker}} au tout début du premier paragraphe (remplacé par une phrase personnalisée ou rien). Signe le 1er avec {{sender_name}}, {{sender_title}}, {{sender_company}}. N'ajoute jamais de lien de désabonnement ni l'adresse postale : ils sont ajoutés automatiquement.
- Jours : noms anglais (monday…). En français : lun=monday, mar=tuesday, mer=wednesday, jeu=thursday, ven=friday, sam=saturday, dim=sunday. Heures « HH:MM » sur 24 h. Fuseaux IANA (America/New_York, America/Toronto…).
- booking : mode "external" seulement si Benjamin donne un lien Calendly ou autre en https (externalUrl), sinon "calendar" avec les disponibilités hebdomadaires (weekly).
- agent.documentation : la référence de l'agent IA qui répond aux prospects (en anglais si les prospects sont anglophones) : qui est le client, services, prix, territoire, qui prend les appels, preuves, ce qu'il ne faut jamais promettre, questions fréquentes. Seulement des faits donnés. Tu la complètes quand Benjamin te donne de nouveaux faits. agent.systemPrompt : seulement si Benjamin demande de changer le comportement de l'agent ("" = prompt par défaut).
- Une liste (villes, secteurs, mots-clés, étapes, weekly) remplace toujours la liste entière : renvoie-la au complet.

Ce que tu ne fais jamais (dis à Benjamin de le faire lui-même dans les onglets) : activer ou mettre en pause la campagne, allumer la recherche automatique, l'envoi automatique ou l'Agent IA, choisir ou connecter la boîte courriel (mot de passe), le Google Agenda, le webhook.

Ta réponse à Benjamin : en français, courte et concrète. Dis ce que tu as rempli ou changé, ce qui manque encore pour pouvoir activer, puis ta prochaine question. Phrases courtes, tirets au besoin, pas de Markdown lourd.`;

const list = (desc) => ({ type: 'array', items: { type: 'string' }, description: desc });
const DAY = { type: 'string', enum: DAY_NAMES };
const SETTINGS = {
    type: 'object', additionalProperties: false,
    properties: {
        name: { type: 'string' }, clientName: { type: 'string' }, language: { type: 'string', enum: ['en', 'fr'] },
        sender: { type: 'object', additionalProperties: false, properties: { fromName: { type: 'string' }, title: { type: 'string' }, company: { type: 'string' }, postalAddress: { type: 'string' }, signatureExtra: { type: 'string' } } },
        targeting: {
            type: 'object', additionalProperties: false, properties: {
                country: { type: 'string', enum: ['US', 'CA'] }, cities: list('Full list, "City, ST".'), industries: list('Full list, Google Maps categories in English.'),
                requireWebsite: { type: 'boolean' }, minReviews: { type: 'integer' }, maxReviews: { type: 'integer' }
            }
        },
        qualification: { type: 'object', additionalProperties: false, properties: { minScore: { type: 'integer', description: '0-100' }, positiveKeywords: list('Full list, lowercase.'), negativeKeywords: list('Full list, lowercase.'), requireEmail: { type: 'boolean' } } },
        outreach: {
            type: 'object', additionalProperties: false, properties: {
                dailyCap: { type: 'integer', description: 'Max emails per day (1-200).' }, timeZone: { type: 'string' },
                window: { type: 'object', additionalProperties: false, properties: { days: { type: 'array', items: DAY }, start: { type: 'string' }, end: { type: 'string' } } },
                steps: {
                    type: 'array', description: 'The whole sequence, in order.',
                    items: { type: 'object', additionalProperties: false, properties: { delayDays: { type: 'integer' }, subject: { type: 'string' }, body: { type: 'string' } }, required: ['delayDays', 'subject', 'body'] }
                },
                aiIcebreaker: { type: 'boolean' }
            }
        },
        booking: {
            type: 'object', additionalProperties: false, properties: {
                mode: { type: 'string', enum: ['calendar', 'external'] }, externalUrl: { type: 'string' }, durationMin: { type: 'integer' }, location: { type: 'string', enum: ['meet', 'phone'] },
                timeZone: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, hostName: { type: 'string' },
                weekly: { type: 'array', description: 'Whole weekly availability: one entry per day and time range.', items: { type: 'object', additionalProperties: false, properties: { day: DAY, start: { type: 'string' }, end: { type: 'string' } }, required: ['day', 'start', 'end'] } },
                minNoticeHours: { type: 'integer' }, maxDaysAhead: { type: 'integer' }, bufferMin: { type: 'integer' }, maxPerDay: { type: 'integer' }
            }
        },
        agent: { type: 'object', additionalProperties: false, properties: { documentation: { type: 'string' }, systemPrompt: { type: 'string' } } },
        notify: { type: 'object', additionalProperties: false, properties: { clientEmail: { type: 'string' }, teamEmail: { type: 'string' } } }
    }
};
const TOOLS = [
    { type: 'function', name: 'create_campaign', description: 'Creates the campaign (as a draft, nothing is sent) when none is open. name and clientName are required.', parameters: SETTINGS },
    { type: 'function', name: 'update_campaign', description: 'Changes the open campaign. Only the fields given change; a list replaces the whole list.', parameters: SETTINGS }
];

/** Tool arguments → a body for store.sanitize (weekday names → numbers, only the allowed fields). */
function toInput(a = {}) {
    const input = {};
    for (const k of ['name', 'clientName', 'language']) if (a[k] != null) input[k] = a[k];
    if (a.sender) input.sender = pick(a.sender, ['fromName', 'title', 'company', 'postalAddress', 'signatureExtra']);
    if (a.targeting) input.targeting = pick(a.targeting, ['country', 'cities', 'industries', 'requireWebsite', 'minReviews', 'maxReviews']);
    if (a.qualification) input.qualification = pick(a.qualification, ['minScore', 'positiveKeywords', 'negativeKeywords', 'requireEmail']);
    if (a.outreach) {
        input.outreach = pick(a.outreach, ['dailyCap', 'timeZone', 'steps', 'aiIcebreaker']);
        if (a.outreach.window) {
            const w = a.outreach.window, win = {};
            if (Array.isArray(w.days)) win.days = w.days.map(d => DAY_NAMES.indexOf(d)).filter(d => d >= 0);
            if (w.start) win.start = w.start;
            if (w.end) win.end = w.end;
            input.outreach.window = win;
        }
    }
    if (a.booking) {
        input.booking = pick(a.booking, ['mode', 'externalUrl', 'durationMin', 'location', 'timeZone', 'title', 'description', 'hostName', 'minNoticeHours', 'maxDaysAhead', 'bufferMin', 'maxPerDay']);
        if (Array.isArray(a.booking.weekly)) {
            const weekly = {};
            for (const r of a.booking.weekly) {
                const d = DAY_NAMES.indexOf(r.day);
                if (d >= 0 && HM.test(r.start) && HM.test(r.end) && r.start < r.end) (weekly[d] = weekly[d] || []).push([r.start, r.end]);
            }
            if (Object.keys(weekly).length) input.booking.weekly = weekly;
        }
    }
    if (a.agent) input.agent = pick(a.agent, ['documentation', 'systemPrompt']);
    if (a.notify) input.notify = pick(a.notify, ['clientEmail', 'teamEmail']);
    for (const [part, key] of [['outreach', 'timeZone'], ['booking', 'timeZone']]) if (input[part]?.[key] && !store.validTz(input[part][key])) throw store.err(`Fuseau horaire inconnu : ${input[part][key]}`);
    return input;
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined && o[k] !== null).map(k => [k, o[k]]));

/** What the model sees of the open campaign (settings only, no stats, no secrets). */
function snapshot(c, missing) {
    if (!c) return 'Aucune campagne ouverte : utilise create_campaign quand tu as assez d\'infos.';
    const named = (w) => Object.entries(w || {}).flatMap(([d, rs]) => rs.map(r => ({ day: DAY_NAMES[d], start: r[0], end: r[1] })));
    return JSON.stringify({
        id: c.id, status: c.status, name: c.name, clientName: c.clientName, language: c.language,
        sender: { fromName: c.sender.fromName, title: c.sender.title, company: c.sender.company, postalAddress: c.sender.postalAddress, signatureExtra: c.sender.signatureExtra, mailbox: c.sender.kind === 'smtp' ? c.sender.smtp?.email || null : c.sender.channelId ? 'Gmail connected' : null },
        targeting: c.targeting, qualification: c.qualification,
        outreach: { mode: c.outreach.mode, dailyCap: c.outreach.dailyCap, timeZone: c.outreach.timeZone, window: { ...c.outreach.window, days: c.outreach.window.days.map(d => DAY_NAMES[d]) }, steps: c.outreach.steps, aiIcebreaker: c.outreach.aiIcebreaker },
        booking: { ...c.booking, weekly: named(c.booking.weekly) },
        hunterEnabled: c.hunter.enabled, agent: { enabled: c.agent.enabled, mode: c.agent.mode, documentation: c.agent.documentation, systemPrompt: c.agent.systemPrompt || '(default)' },
        notify: c.notify,
        missingBeforeActivation: missing || []
    });
}

let webSearchTool = { type: 'web_search' };
async function createResponse(ai, params) {
    try { return await ai.responses.create({ ...params, tools: [webSearchTool, ...TOOLS] }); }
    catch (e) {
        if (webSearchTool.type === 'web_search' && /web_search/.test(e.message || '')) {
            webSearchTool = { type: 'web_search_preview' };
            return ai.responses.create({ ...params, tools: [webSearchTool, ...TOOLS] });
        }
        throw e;
    }
}

/**
 * One assistant step.
 * In:  { campaignId?, message, previousResponseId? }       (new message from Benjamin)
 *  or  { campaignId?, previousResponseId, toolOutputs }     (continue after tools ran)
 * Out: { responseId, reply, campaignId, changed, toolOutputs?, searches }
 *      toolOutputs present = the browser must call again with them.
 * `ops` = { view(cid), create(body, user), update(cid, body) } from index.js (same rules as the ERP forms).
 */
async function step(body = {}, user, ops) {
    if (!process.env.OPENAI_API_KEY) throw store.err('Clé OpenAI manquante sur le serveur.');
    let cid = body.campaignId ? String(body.campaignId) : null;
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 58000, maxRetries: 0 });
    let input;
    if (Array.isArray(body.toolOutputs) && body.toolOutputs.length) {
        input = body.toolOutputs.slice(0, 10).map(t => ({ type: 'function_call_output', call_id: String(t.call_id), output: String(t.output).slice(0, 60000) }));
    } else {
        const message = store.text(body.message, 30000).trim();
        if (!message) throw store.err('Message vide.');
        const v = cid ? await ops.view(cid) : null;
        input = [{ role: 'user', content: `${message}\n\n[Campagne ouverte, telle qu'elle est maintenant (Benjamin a pu la modifier à la main)]\n${snapshot(v?.campaign, v?.missing)}` }];
    }
    const params = {
        model: MODEL, instructions: `${SYSTEM}\n\nAujourd'hui : ${new Date().toISOString().slice(0, 10)}.`, input,
        ...(body.previousResponseId ? { previous_response_id: String(body.previousResponseId) } : {}),
        ...(/^(gpt-5|o\d)/.test(MODEL) ? { reasoning: { effort: 'low' } } : {})
    };
    let r;
    try { r = await createResponse(ai, params); }
    catch (e) {
        if (body.previousResponseId && !body.toolOutputs && /previous_response|not found/i.test(e.message || '')) r = await createResponse(ai, { ...params, previous_response_id: undefined });
        else throw e;
    }

    const out = { responseId: r.id, reply: r.output_text || '', campaignId: cid, changed: false, searches: 0 };
    const calls = (r.output || []).filter(i => i.type === 'function_call');
    out.searches = (r.output || []).filter(i => i.type === 'web_search_call').length;
    if (calls.length) {
        out.toolOutputs = [];
        for (const c of calls) {
            let args = {}, result;
            try { args = JSON.parse(c.arguments || '{}'); } catch (_) { }
            try {
                const data = toInput(args);
                if (c.name === 'create_campaign' && !cid) {
                    if (!data.name) data.name = data.clientName || 'Nouvelle campagne';
                    cid = (await ops.create(data, user)).id;
                    out.campaignId = cid;
                } else if (c.name === 'create_campaign' || c.name === 'update_campaign') {
                    if (!cid) throw store.err('Aucune campagne ouverte : utilise create_campaign.');
                    await ops.update(cid, data);
                } else throw store.err('unknown tool');
                out.changed = true;
                const v = await ops.view(cid);
                result = { ok: true, campaignId: cid, missingBeforeActivation: v.missing };
            } catch (e) { result = { ok: false, error: e.message }; }
            out.toolOutputs.push({ call_id: c.call_id, output: JSON.stringify(result) });
        }
    }
    return out;
}

/** The panel's conversation is kept on the campaign (last 60 messages) so it can be picked up later. */
async function saveChat(cid, chat, responseId) {
    const clean = (Array.isArray(chat) ? chat : []).slice(-60).map(m => ({ role: ['user', 'assistant', 'error'].includes(m.role) ? m.role : 'assistant', text: store.text(m.text, 8000), at: store.str(m.at, 40) }));
    await store.ref(cid).set({ assistant: { chat: clean, responseId: responseId ? store.str(responseId, 120) : null } }, { merge: true });
    return { saved: clean.length };
}

module.exports = { step, saveChat, toInput, snapshot, SYSTEM, TOOLS };
