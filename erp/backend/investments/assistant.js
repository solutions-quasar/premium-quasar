/**
 * Digital Investment AI Assistant — side panel of ERP › Investissement Digital.
 * Benjamin pastes raw notes, transcripts, or instructions; the AI creates/updates the partner company,
 * populates the 5-phase digital deployment checklist, identifies missing data, and generates contract proposals.
 * One AI step per HTTP call (Hosting 60s limit); the browser chains toolOutputs.
 */
const OpenAI = require('openai');
const store = require('./store');

const MODEL = process.env.INVESTMENT_ASSISTANT_MODEL || process.env.QUOTE_AI_MODEL || 'gpt-5.5';

const SYSTEM = `Tu es l'assistant IA du module « Investissement Digital » de Solutions Quasar. Tu travailles avec Benjamin, président de Solutions Quasar Inc.

Le concept d'Investissement Digital de Quasar :
1. Créer l'écosystème digital complet pour une entreprise partenaire (Identité & Branding, Domaine & Courriels, Site Web pro, SEO & Visibilité Google, CRM & ERP), piloté via une Checklist dynamique en 5 phases.
2. Créer et déployer son plan marketing digital (essentiellement Google Search, Email Marketing via les Campagnes Clients Quasar, et SEO).
3. Structurer ou accompagner la création de la structure légale de l'entreprise.
4. L'entreprise paie à Quasar un montant prédéfini après un certain délai (paiement différé), et Quasar acquiert des parts (Equity) dans l'entreprise (et/ou un % de revenus).

Ta façon de travailler :
1. Benjamin te donne souvent toutes les infos en vrac (notes d'appel, description du projet, nom, secteur, dirigeants, offres, prix, idées de domaine, accord financier, etc.) ou te demande des modifications.
2. Dès que tu as au moins le nom ou le concept de l'entreprise :
   - S'il n'y a pas encore d'entreprise ouverte, appelle \`create_partner\` en remplissant un maximum de champs (identité, branding, plan marketing Google Search / Email / SEO, structure légale, conditions financières). Si certaines stratégies (ex: proposition de valeur, mots-clés SEO, stratégie Google Search, structure d'email marketing) peuvent être déduites intelligemment du secteur et des notes de Benjamin, propose-les directement dans les champs !
   - Si une entreprise est déjà ouverte, appelle \`update_partner\` avec les nouveaux champs ou modifications.
3. Si Benjamin mentionne que certaines étapes de la checklist sont déjà faites, en cours, ou donne des détails précis liés à des tâches de la checklist (ex: nom de domaine choisi, logo existant, positionnement validé), utilise aussi \`update_checklist_items\` pour mettre à jour le statut ('todo', 'doing', 'done') ou ajouter une note sur les tâches correspondantes (codes p1-1 à p5-10), ou ajouter des tâches personnalisées.
4. Si Benjamin te demande de générer la proposition de contrat (ou si les conditions principales sont définies et qu'il le souhaite), appelle \`generate_contract_proposal\`.
5. Si Benjamin donne une URL de site web, tu peux utiliser \`web_search\` pour analyser l'entreprise. N'invente jamais de faits légaux ou financiers (numéro d'entreprise, montant du contrat, % de parts) qui n'ont pas été dits par Benjamin.

Ta réponse à Benjamin :
- Toujours en français, directe, structurée et concise.
- Indique brièvement ce que tu viens d'enregistrer/mettre à jour dans la fiche à gauche.
- Liste clairement les **données importantes encore manquantes** (en t'appuyant sur \`missingFields\`) et pose 2 ou 3 questions courtes maximum pour aider Benjamin à compléter le dossier rapidement.`;

const PARTNER_PARAMS = {
    type: 'object',
    additionalProperties: false,
    properties: {
        name: { type: 'string', description: "Nom commercial de l'entreprise" },
        legalName: { type: 'string', description: 'Raison sociale / nom légal (si connu)' },
        status: { type: 'string', enum: ['onboarding', 'building', 'marketing', 'active', 'paused', 'archived'] },
        industry: { type: 'string', description: "Secteur d'activité" },
        city: { type: 'string', description: 'Ville, Province/État' },
        country: { type: 'string', enum: ['CA', 'US', 'OTHER'] },
        language: { type: 'string', enum: ['fr', 'en'] },
        websiteUrl: { type: 'string' },
        contact: {
            type: 'object',
            additionalProperties: false,
            properties: {
                name: { type: 'string' },
                title: { type: 'string' },
                email: { type: 'string' },
                phone: { type: 'string' },
                address: { type: 'string' }
            }
        },
        branding: {
            type: 'object',
            additionalProperties: false,
            properties: {
                commercialNameAvailable: { type: 'string' },
                positioning: { type: 'string' },
                targetAudience: { type: 'string' },
                valueProposition: { type: 'string' },
                competitiveAdvantages: { type: 'string' },
                slogan: { type: 'string' },
                salesMessages: { type: 'string' },
                offersAndPricing: { type: 'string' },
                logoStatus: { type: 'string' },
                colorsAndFonts: { type: 'string' },
                brandGuidelines: { type: 'string' },
                domainName: { type: 'string' },
                registrarAndDns: { type: 'string' },
                businessEmails: { type: 'string' }
            }
        },
        marketingPlan: {
            type: 'object',
            additionalProperties: false,
            properties: {
                googleSearchStrategy: { type: 'string', description: 'Stratégie Google Search / Ads (intentions, campagnes, ciblage)' },
                targetKeywords: { type: 'string', description: 'Mots-clés prioritaires Google Search & SEO' },
                monthlyAdsBudget: { type: 'string' },
                emailMarketingStrategy: { type: 'string', description: 'Stratégie Email Marketing & Prospection B2B/B2C' },
                leadMagnetsAndSequences: { type: 'string' },
                seoStrategy: { type: 'string', description: 'Stratégie SEO technique, contenu et autorité' },
                localSeoAndGbp: { type: 'string', description: 'Google Business Profile & SEO local' },
                kpisAndGoals: { type: 'string' }
            }
        },
        legalStructure: {
            type: 'object',
            additionalProperties: false,
            properties: {
                form: { type: 'string', description: 'Ex: Inc. (Québec/Canada), LLC, SENC, À créer' },
                jurisdiction: { type: 'string' },
                incorporationStatus: { type: 'string' },
                registrationNumber: { type: 'string' },
                shareholders: { type: 'string', description: 'Répartition actuelle des actionnaires' },
                structureToCreate: { type: 'string', description: 'Démarches et structure légale à créer' },
                legalNotes: { type: 'string' }
            }
        },
        dealTerms: {
            type: 'object',
            additionalProperties: false,
            properties: {
                currency: { type: 'string', enum: ['CAD', 'USD'] },
                estimatedServicesValue: { type: 'number', description: 'Valeur marchande estimée de l\'écosystème digital livré' },
                realCostCommitted: { type: 'number', description: 'Coût réel engagé par Quasar' },
                deferredAmount: { type: 'number', description: 'Montant prédéfini que l\'entreprise paiera à Quasar après un certain temps' },
                paymentDelayMonths: { type: 'number', description: 'Délai avant paiement en mois (ex: 6, 12)' },
                paymentTrigger: { type: 'string', description: 'Conditions ou échéance déclenchant le paiement' },
                equityPercent: { type: 'number', description: 'Pourcentage de parts (Equity) acquis par Quasar (0-100)' },
                equityPurchaseMechanism: { type: 'string', description: 'Mécanisme d\'achat/attribution des parts par Quasar' },
                revSharePercent: { type: 'number', description: 'Pourcentage sur les revenus si applicable (0-100)' },
                notes: { type: 'string' }
            }
        },
        blueprint: {
            type: 'object',
            description: "Blueprint opérationnel de l'entreprise pour concevoir son futur ERP sur mesure (équipe/skills, services/prix, rayon d'action, client idéal, process de A à Z, paiements/Stripe, documents à intégrer).",
            additionalProperties: false,
            properties: {
                team: {
                    type: 'array',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            name: { type: 'string' },
                            role: { type: 'string' },
                            skills: { type: 'string', description: 'Compétences et responsabilités clés' },
                            painPoints: { type: 'string', description: 'Goulot d\'étranglement ou perte de temps à automatiser dans l\'ERP' }
                        }
                    }
                },
                capacityAndScheduling: { type: 'string', description: 'Agenda utilisé, types de RDV, capacité actuelle et maximale par semaine' },
                services: {
                    type: 'array',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            name: { type: 'string' },
                            priceRange: { type: 'string' },
                            durationOrUnit: { type: 'string' },
                            notes: { type: 'string' }
                        }
                    }
                },
                serviceArea: { type: 'string', description: 'Rayon d\'action géographique, villes couvertes, sur place vs à distance' },
                idealClient: { type: 'string', description: 'Client / prospect idéal (ICP), besoin déclencheur, budget' },
                pricingLogic: { type: 'string', description: 'Comment l\'entreprise calcule ses prix et soumissions' },
                qualificationQuestions: { type: 'string', description: 'Les questions posées au prospect pour qualifier et chiffrer un devis' },
                workflowSteps: {
                    type: 'array',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            title: { type: 'string', description: 'Nom de l\'étape (ex: 1. Demande entrante, 2. Visite & Devis...)' },
                            currentOwnerAndWay: { type: 'string', description: 'Qui le fait aujourd\'hui et comment' },
                            erpTargetAutomation: { type: 'string', description: 'Comment le futur ERP Quasar l\'automatise' }
                        }
                    }
                },
                payments: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        flowAndDeposits: { type: 'string', description: 'Acomptes, échéancier de paiement, quand et comment le client paie' },
                        stripeStatus: { type: 'string', enum: ['to_create', 'existing', 'stripe_connect'] },
                        taxes: { type: 'string' },
                        accountingSoftware: { type: 'string' }
                    }
                },
                documents: {
                    type: 'array',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            title: { type: 'string' },
                            type: { type: 'string', description: 'Devis, Contrat, Bon de travail, Facture, Grille Excel, Checklist...' },
                            contentOrNotes: { type: 'string', description: 'Champs ou contenu du document à intégrer dans l\'ERP' }
                        }
                    }
                },
                currentToolsAndMigration: { type: 'string', description: 'Logiciels actuels à remplacer et données (Excel clients, produits) à importer' }
            }
        },
        notes: { type: 'string' }
    }
};

const CHECKLIST_TOOL_PARAMS = {
    type: 'object',
    additionalProperties: false,
    properties: {
        updates: {
            type: 'array',
            description: 'Liste des tâches existantes à mettre à jour (par id ex: p1-1, p1-2, p2-1, p3-1, p4-1, p5-1... ou par titre exact).',
            items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    id: { type: 'string', description: 'ID de la tâche (ex: p1-1, p1-2... p5-10)' },
                    status: { type: 'string', enum: ['todo', 'doing', 'done'] },
                    note: { type: 'string', description: 'Note ou information recueillie pour cette tâche' }
                },
                required: ['id']
            }
        },
        addItems: {
            type: 'array',
            description: 'Nouvelles tâches sur mesure à ajouter dans une phase (phaseId: phase-1 à phase-5).',
            items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    phaseId: { type: 'string', description: 'phase-1, phase-2, phase-3, phase-4 ou phase-5' },
                    title: { type: 'string' },
                    status: { type: 'string', enum: ['todo', 'doing', 'done'] },
                    note: { type: 'string' }
                },
                required: ['phaseId', 'title']
            }
        }
    }
};

const CONTRACT_TOOL_PARAMS = {
    type: 'object',
    additionalProperties: false,
    properties: {
        title: { type: 'string', description: 'Titre de la proposition de contrat' },
        customInstructions: { type: 'string', description: 'Notes ou clauses spécifiques à intégrer en plus du modèle maître' }
    }
};

const TOOLS = [
    {
        type: 'function',
        name: 'create_partner',
        description: "Crée une nouvelle entreprise partenaire dans le module Investissement Digital avec toutes les informations fournies en vrac et initialise sa checklist de déploiement.",
        parameters: PARTNER_PARAMS
    },
    {
        type: 'function',
        name: 'update_partner',
        description: "Met à jour les informations de l'entreprise partenaire ouverte (identité, branding, plan marketing, structure légale, conditions financières).",
        parameters: PARTNER_PARAMS
    },
    {
        type: 'function',
        name: 'update_checklist_items',
        description: "Met à jour le statut ('todo', 'doing', 'done') ou les notes des tâches de la checklist de déploiement digital, ou ajoute de nouvelles tâches personnalisées.",
        parameters: CHECKLIST_TOOL_PARAMS
    },
    {
        type: 'function',
        name: 'generate_contract_proposal',
        description: "Génère une nouvelle proposition de contrat pour l'entreprise partenaire à partir du modèle maître Quasar et des données de l'entreprise.",
        parameters: CONTRACT_TOOL_PARAMS
    }
];

function deepMergeSection(prevSec = {}, patchSec = {}) {
    const out = { ...prevSec };
    for (const [k, v] of Object.entries(patchSec)) {
        if (v !== undefined && v !== null && v !== '') out[k] = v;
    }
    return out;
}

/**
 * Automatically syncs filled branding/domain/SEO/CRM fields onto the checklist notes
 * so the checklist immediately reflects what Benjamin provided in bulk.
 */
function syncFieldsToChecklistNotes(partner) {
    const map = {
        'p1-1': partner.branding?.commercialNameAvailable,
        'p1-2': partner.branding?.positioning,
        'p1-3': partner.branding?.targetAudience,
        'p1-4': partner.branding?.valueProposition,
        'p1-5': partner.branding?.competitiveAdvantages,
        'p1-6': partner.branding?.logoStatus,
        'p1-7': partner.branding?.colorsAndFonts,
        'p1-8': partner.branding?.brandGuidelines,
        'p1-9': partner.branding?.slogan || partner.branding?.salesMessages,
        'p1-12': partner.branding?.offersAndPricing,
        'p2-1': partner.branding?.domainName,
        'p2-2': partner.branding?.registrarAndDns,
        'p2-5': partner.branding?.businessEmails,
        'p4-2': partner.marketingPlan?.targetKeywords,
        'p4-3': partner.marketingPlan?.seoStrategy,
        'p4-15': partner.marketingPlan?.localSeoAndGbp
    };
    const checklist = Array.isArray(partner.checklist) ? partner.checklist : store.buildDefaultChecklist();
    for (const phase of checklist) {
        for (const item of (phase.items || [])) {
            const val = map[item.id];
            if (val && !item.note) {
                item.note = String(val).slice(0, 600);
                if (item.status === 'todo') item.status = 'doing';
            }
        }
    }
    return checklist;
}

function snapshot(p, missing) {
    if (!p) return "Aucune entreprise partenaire ouverte : appelle create_partner dès que Benjamin te donne des informations sur une entreprise.";
    const stats = store.checklistStats(p.checklist);
    return JSON.stringify({
        id: p.id,
        name: p.name,
        legalName: p.legalName,
        status: p.status,
        industry: p.industry,
        city: p.city,
        country: p.country,
        language: p.language,
        websiteUrl: p.websiteUrl,
        contact: p.contact,
        branding: p.branding,
        marketingPlan: p.marketingPlan,
        legalStructure: p.legalStructure,
        dealTerms: p.dealTerms,
        blueprint: p.blueprint,
        notes: p.notes,
        checklistProgress: stats,
        checklistItemsWithStatusOrNotes: (p.checklist || []).flatMap(ph => (ph.items || []).filter(i => i.status !== 'todo' || i.note).map(i => ({ id: i.id, title: i.title, status: i.status, note: i.note }))),
        contractsCount: (p.contracts || []).length,
        missingFields: (missing || []).map(m => `${m.category} → ${m.label} (${m.key})`)
    });
}

let webSearchTool = { type: 'web_search' };
async function createResponse(ai, params) {
    try {
        return await ai.responses.create({ ...params, tools: [webSearchTool, ...TOOLS] });
    } catch (e) {
        if (webSearchTool.type === 'web_search' && /web_search/.test(e.message || '')) {
            webSearchTool = { type: 'web_search_preview' };
            return ai.responses.create({ ...params, tools: [webSearchTool, ...TOOLS] });
        }
        throw e;
    }
}

async function step(body = {}, user, ops) {
    if (!process.env.OPENAI_API_KEY) throw store.err('Clé OpenAI manquante sur le serveur.');
    let pid = body.partnerId ? String(body.partnerId) : null;
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 58000, maxRetries: 0 });

    let input;
    if (Array.isArray(body.toolOutputs) && body.toolOutputs.length) {
        input = body.toolOutputs.slice(0, 10).map(t => ({
            type: 'function_call_output',
            call_id: String(t.call_id),
            output: String(t.output).slice(0, 60000)
        }));
    } else {
        const message = store.text(body.message, 30000).trim();
        if (!message) throw store.err('Message vide.');
        const v = pid ? await ops.view(pid) : null;
        input = [{
            role: 'user',
            content: `${message}\n\n[État actuel de la fiche entreprise partenaire]\n${snapshot(v?.partner, v?.missing)}`
        }];
    }

    const params = {
        model: MODEL,
        instructions: `${SYSTEM}\n\nAujourd'hui : ${new Date().toISOString().slice(0, 10)}.`,
        input,
        ...(body.previousResponseId ? { previous_response_id: String(body.previousResponseId) } : {}),
        ...(/^(gpt-5|o\d)/.test(MODEL) ? { reasoning: { effort: 'low' } } : {})
    };

    let r;
    try {
        r = await createResponse(ai, params);
    } catch (e) {
        if (body.previousResponseId && !body.toolOutputs && /previous_response|not found/i.test(e.message || '')) {
            r = await createResponse(ai, { ...params, previous_response_id: undefined });
        } else {
            throw e;
        }
    }

    const out = { responseId: r.id, reply: r.output_text || '', partnerId: pid, changed: false, searches: 0 };
    const calls = (r.output || []).filter(i => i.type === 'function_call');
    out.searches = (r.output || []).filter(i => i.type === 'web_search_call').length;

    if (calls.length) {
        out.toolOutputs = [];
        for (const c of calls) {
            let args = {}, result;
            try { args = JSON.parse(c.arguments || '{}'); } catch (_) { }
            try {
                if (c.name === 'create_partner' && !pid) {
                    if (!args.name) args.name = args.legalName || 'Nouvelle entreprise partenaire';
                    const created = await ops.create(args, user);
                    pid = created.id;
                    out.partnerId = pid;
                    const currentView = await ops.view(pid);
                    const syncedChecklist = syncFieldsToChecklistNotes(currentView.partner);
                    await ops.update(pid, { checklist: syncedChecklist });
                } else if (c.name === 'create_partner' || c.name === 'update_partner') {
                    if (!pid) {
                        if (!args.name) args.name = args.legalName || 'Nouvelle entreprise partenaire';
                        const created = await ops.create(args, user);
                        pid = created.id;
                        out.partnerId = pid;
                    }
                    const currentView = await ops.view(pid);
                    const prev = currentView.partner;
                    const merged = {
                        ...args,
                        contact: deepMergeSection(prev.contact, args.contact),
                        branding: deepMergeSection(prev.branding, args.branding),
                        marketingPlan: deepMergeSection(prev.marketingPlan, args.marketingPlan),
                        legalStructure: deepMergeSection(prev.legalStructure, args.legalStructure),
                        dealTerms: deepMergeSection(prev.dealTerms, args.dealTerms),
                        blueprint: deepMergeSection(prev.blueprint, args.blueprint)
                    };
                    const updatedView = await ops.update(pid, merged);
                    const syncedChecklist = syncFieldsToChecklistNotes(updatedView.partner);
                    await ops.update(pid, { checklist: syncedChecklist });
                } else if (c.name === 'update_checklist_items') {
                    if (!pid) throw store.err("Aucune entreprise ouverte : appelle d'abord create_partner.");
                    const currentView = await ops.view(pid);
                    const checklist = [...(currentView.partner.checklist || [])];
                    if (Array.isArray(args.updates)) {
                        for (const u of args.updates) {
                            for (const ph of checklist) {
                                const item = (ph.items || []).find(it => it.id === u.id || it.title.toLowerCase() === String(u.id || '').toLowerCase());
                                if (item) {
                                    if (u.status && ['todo', 'doing', 'done'].includes(u.status)) item.status = u.status;
                                    if (u.note !== undefined) item.note = store.text(u.note, 2000);
                                }
                            }
                        }
                    }
                    if (Array.isArray(args.addItems)) {
                        for (const a of args.addItems) {
                            const ph = checklist.find(p => p.id === a.phaseId) || checklist[checklist.length - 1];
                            if (ph) {
                                ph.items = ph.items || [];
                                ph.items.push({
                                    id: `${ph.id}-custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                                    title: store.str(a.title, 300),
                                    status: ['todo', 'doing', 'done'].includes(a.status) ? a.status : 'todo',
                                    note: store.text(a.note || '', 2000),
                                    assignee: '',
                                    dueDate: ''
                                });
                            }
                        }
                    }
                    await ops.update(pid, { checklist });
                } else if (c.name === 'generate_contract_proposal') {
                    if (!pid) throw store.err("Aucune entreprise ouverte : appelle d'abord create_partner.");
                    await ops.generateContract(pid, args, user);
                } else {
                    throw store.err(`Outil inconnu : ${c.name}`);
                }
                out.changed = true;
                const v = await ops.view(pid);
                result = {
                    ok: true,
                    partnerId: pid,
                    checklistProgress: store.checklistStats(v.partner.checklist),
                    missingFields: (v.missing || []).map(m => `${m.category}: ${m.label}`)
                };
            } catch (e) {
                result = { ok: false, error: e.message };
            }
            out.toolOutputs.push({ call_id: c.call_id, output: JSON.stringify(result) });
        }
    }
    return out;
}

async function saveChat(pid, chat, responseId) {
    const clean = (Array.isArray(chat) ? chat : []).slice(-60).map(m => ({
        role: ['user', 'assistant', 'error'].includes(m.role) ? m.role : 'assistant',
        text: store.text(m.text, 8000),
        changed: !!m.changed,
        at: store.str(m.at, 40)
    }));
    await store.ref(pid).set({
        assistant: {
            chat: clean,
            responseId: responseId ? store.str(responseId, 120) : null
        }
    }, { merge: true });
    return { saved: clean.length };
}

module.exports = { step, saveChat };
