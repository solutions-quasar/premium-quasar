/**
 * Digital Investment Module — Backend Routes (/api/investments)
 *
 * Manages partner companies, the 5-phase Quasar Digital Deployment Checklist,
 * missing data tracking, contract proposals (from the Master Contract Template),
 * linked Client Campaigns (from the `campaigns` collection), and the AI Assistant.
 */
const express = require('express');
const { db } = require('../firebase-admin');
const store = require('./store');
const assistant = require('./assistant');
const campaignStore = require('../campaigns/store');

async function allCampaignsSummary() {
    const snap = await db.collection('campaigns').orderBy('createdAt', 'desc').limit(100).get().catch(() => ({ docs: [] }));
    return snap.docs.map(d => {
        const c = d.data();
        return {
            id: d.id,
            name: c.name || d.id,
            clientName: c.clientName || '',
            partnerId: c.partnerId || null,
            status: c.status || 'draft',
            language: c.language || 'fr',
            cities: (c.targeting?.cities || []).slice(0, 6),
            industries: (c.targeting?.industries || []).slice(0, 5),
            stats: c.stats || {}
        };
    });
}

function isQuasarInternalProject(p) {
    if (!p) return false;
    if (p.isInternal === true || p.type === 'internal') return true;
    const n = String(p.name || '').trim().toLowerCase();
    const c = String(p.clientName || '').trim().toLowerCase();
    return n === 'quasar' || n === 'solutions quasar' || n === 'premium quasar' || n.includes('solutions quasar') || c.includes('solutions quasar');
}

async function allAiProjectsAndAgents() {
    const [projSnap, agtSnap] = await Promise.all([
        db.collection('ai_projects').limit(300).get().catch(() => ({ docs: [] })),
        db.collection('ai_agents').limit(500).get().catch(() => ({ docs: [] }))
    ]);
    const projectsById = {};
    const internalProjIds = new Set();
    const allProjects = projSnap.docs.reduce((acc, d) => {
        const p = d.data();
        if (isQuasarInternalProject(p)) {
            internalProjIds.add(d.id);
            return acc;
        }
        const item = {
            id: d.id,
            name: p.name || p.businessName || p.companyName || d.id,
            clientName: p.clientName || '',
            partnerId: p.partnerId || null,
            description: p.description || '',
            portalEmail: p.portalEmail || null,
            createdAt: p.createdAt || null
        };
        projectsById[d.id] = item;
        acc.push(item);
        return acc;
    }, []).sort((a, b) => a.name.localeCompare(b.name));

    const allAgents = agtSnap.docs.reduce((acc, d) => {
        const a = d.data();
        if (a.projectId && internalProjIds.has(a.projectId)) return acc;
        const proj = projectsById[a.projectId] || null;
        acc.push({
            id: d.id,
            name: a.name || d.id,
            projectId: a.projectId || null,
            projectName: proj ? proj.name : (a.projectName || 'Entreprise'),
            clientName: proj ? proj.clientName : '',
            partnerId: a.partnerId || (proj ? proj.partnerId : null),
            role: a.role || a.type || 'Assistant IA',
            model: a.model || 'gpt-4o',
            welcomeMessage: a.welcomeMessage || '',
            knowledgeCount: Array.isArray(a.knowledgeBase) ? a.knowledgeBase.length : 0,
            createdAt: a.createdAt || null
        });
        return acc;
    }, []).sort((a, b) => `${a.projectName} ${a.name}`.localeCompare(`${b.projectName} ${b.name}`));

    return { allProjects, allAgents };
}

function matchPartnerCampaigns(partner, campaignsList) {
    const linkedIds = new Set(Array.isArray(partner.campaignIds) ? partner.campaignIds : []);
    const pName = (partner.name || '').trim().toLowerCase();
    const pLegal = (partner.legalName || '').trim().toLowerCase();
    return campaignsList.filter(c => {
        if (linkedIds.has(c.id)) return true;
        if (c.partnerId && c.partnerId === partner.id) return true;
        const cClient = (c.clientName || '').trim().toLowerCase();
        const cName = (c.name || '').trim().toLowerCase();
        if (pName && pName.length >= 3 && (cClient === pName || cClient.includes(pName) || cName.includes(pName))) return true;
        if (pLegal && pLegal.length >= 3 && (cClient === pLegal || cClient.includes(pLegal))) return true;
        return false;
    });
}

function matchPartnerAi(partner, allProjects, allAgents) {
    const linkedProjIds = new Set(Array.isArray(partner.projectIds) ? partner.projectIds : []);
    const linkedAgtIds = new Set(Array.isArray(partner.agentIds) ? partner.agentIds : []);

    const matchedProjects = allProjects.filter(proj => {
        if (linkedProjIds.has(proj.id)) return true;
        if (proj.partnerId && proj.partnerId === partner.id) return true;
        return false;
    });
    const matchedProjIdSet = new Set(matchedProjects.map(p => p.id));

    const matchedAgents = allAgents.filter(agt => {
        if (linkedAgtIds.has(agt.id)) return true;
        if (agt.partnerId && agt.partnerId === partner.id) return true;
        if (agt.projectId && matchedProjIdSet.has(agt.projectId)) return true;
        return false;
    });

    return { linkedProjects: matchedProjects, linkedAgents: matchedAgents };
}

async function view(id) {
    const partner = await store.load(id);
    const missing = store.computeMissing(partner);
    const checklistProgress = store.checklistStats(partner.checklist);
    const [allCampaigns, aiData, master] = await Promise.all([
        allCampaignsSummary(),
        allAiProjectsAndAgents(),
        store.getMasterContract()
    ]);
    const linkedCampaigns = matchPartnerCampaigns(partner, allCampaigns);
    const { linkedProjects, linkedAgents } = matchPartnerAi(partner, aiData.allProjects, aiData.allAgents);
    return {
        partner,
        missing,
        checklistProgress,
        linkedCampaigns,
        allCampaigns,
        linkedProjects,
        linkedAgents,
        allProjects: aiData.allProjects,
        allAgents: aiData.allAgents,
        masterContractTemplate: master.template
    };
}

async function create(body, user) {
    const p = store.sanitize(body, store.defaults());
    if (!p.name) throw store.err("Le nom de l'entreprise est requis.");
    const now = store.nowIso();
    p.createdAt = now;
    p.updatedAt = now;
    p.createdBy = user?.email || user?.uid || null;
    const ref = await db.collection(store.COL).add(p);
    return { id: ref.id };
}

async function update(id, body) {
    const prev = await store.load(id);
    const next = store.sanitize(body, prev);
    const { id: _id, assistant: _ast, createdAt: _ca, ...data } = next;
    await store.ref(id).set({ ...data, updatedAt: store.nowIso() }, { merge: true });

    if (Array.isArray(body.projectIds)) {
        const keep = new Set(next.projectIds);
        const snap = await db.collection('ai_projects').where('partnerId', '==', id).get();
        await Promise.all(snap.docs.filter(d => !keep.has(d.id)).map(d => d.ref.set({ partnerId: null }, { merge: true })));
    }
    if (Array.isArray(body.agentIds)) {
        const keep = new Set(next.agentIds);
        const snap = await db.collection('ai_agents').where('partnerId', '==', id).get();
        await Promise.all(snap.docs.filter(d => !keep.has(d.id)).map(d => d.ref.set({ partnerId: null }, { merge: true })));
    }

    return view(id);
}

async function generateContract(id, opts = {}, user) {
    const p = await store.load(id);
    const master = await store.getMasterContract();
    let bodyText = store.renderContractFromTemplate(master.template, p);
    if (opts.customInstructions) {
        bodyText += `\n\nCLAUSES ET DISPOSITIONS PARTICULIÈRES :\n${store.text(opts.customInstructions, 8000)}`;
    }
    const contracts = Array.isArray(p.contracts) ? [...p.contracts] : [];
    const version = contracts.length + 1;
    const newContract = {
        id: `contract-${Date.now()}`,
        title: store.str(opts.title || `Proposition de partenariat — ${p.name} (v${version})`, 200),
        status: 'draft',
        createdAt: store.nowIso(),
        updatedAt: store.nowIso(),
        createdBy: user?.email || null,
        body: bodyText
    };
    contracts.unshift(newContract);
    await store.ref(id).set({ contracts, updatedAt: store.nowIso() }, { merge: true });
    return { contract: newContract, view: await view(id) };
}

async function createLinkedCampaign(id, user) {
    const p = await store.load(id);
    const base = campaignStore.defaults('hr_consulting');
    const c = campaignStore.sanitize({
        name: `${p.name} — Campagne Digital Investment`,
        clientName: p.name,
        language: p.language || 'fr',
        sender: {
            fromName: p.contact?.name || '',
            title: p.contact?.title || '',
            company: p.name,
            postalAddress: p.contact?.address || p.city || ''
        },
        targeting: {
            country: p.country === 'US' ? 'US' : 'CA',
            cities: p.city ? [p.city] : [],
            industries: p.industry ? [p.industry] : []
        },
        agent: {
            documentation: [
                `Entreprise : ${p.name}${p.legalName ? ` (${p.legalName})` : ''}`,
                p.branding?.positioning ? `Positionnement : ${p.branding.positioning}` : '',
                p.branding?.targetAudience ? `Clientèle cible : ${p.branding.targetAudience}` : '',
                p.branding?.valueProposition ? `Proposition de valeur : ${p.branding.valueProposition}` : '',
                p.branding?.offersAndPricing ? `Offres et tarifs : ${p.branding.offersAndPricing}` : '',
                p.marketingPlan?.emailMarketingStrategy ? `Stratégie Email : ${p.marketingPlan.emailMarketingStrategy}` : ''
            ].filter(Boolean).join('\n\n')
        }
    }, base);

    const root = campaignStore.slugify(p.name) || 'campagne';
    c.slug = `${root.slice(0, 38)}-${Math.floor(100 + Math.random() * 900)}`;
    c.status = 'draft';
    c.partnerId = id;
    c.createdAt = campaignStore.nowIso();
    c.updatedAt = c.createdAt;
    c.createdBy = user?.email || user?.uid || null;

    const ref = await db.collection(campaignStore.COL).add(c);
    const campaignIds = [...new Set([...(p.campaignIds || []), ref.id])];
    await store.ref(id).set({ campaignIds, updatedAt: store.nowIso() }, { merge: true });
    return { campaignId: ref.id, view: await view(id) };
}

async function createLinkedAiProjectAndAgent(id, user) {
    const p = await store.load(id);
    const now = store.nowIso();

    // 1. Create Client Project in ai_projects
    const projData = {
        name: p.name,
        clientName: p.legalName || p.name,
        partnerId: id,
        description: [p.industry, p.city, p.branding?.positioning].filter(Boolean).join(' — '),
        createdAt: now,
        createdBy: user?.email || user?.uid || null
    };
    const projRef = await db.collection('ai_projects').add(projData);

    // 2. Create an initial pre-trained AI Agent in ai_agents
    const kb = [];
    if (p.branding?.positioning) kb.push({ title: 'Positionnement', content: p.branding.positioning });
    if (p.branding?.valueProposition) kb.push({ title: 'Proposition de valeur', content: p.branding.valueProposition });
    if (p.branding?.offersAndPricing) kb.push({ title: 'Offres, services et tarifs', content: p.branding.offersAndPricing });
    if (p.branding?.targetAudience) kb.push({ title: 'Clientèle cible', content: p.branding.targetAudience });
    if (p.contact?.address || p.contact?.phone || p.contact?.email) {
        kb.push({
            title: 'Coordonnées',
            content: [p.contact.address, p.contact.phone, p.contact.email].filter(Boolean).join(' | ')
        });
    }

    const isEn = p.language === 'en';
    const agentData = {
        projectId: projRef.id,
        partnerId: id,
        name: `${p.name} — Assistant IA`,
        role: isEn ? 'Customer Support & Lead Qualification' : 'Accueil client & Qualification de prospects',
        model: 'gpt-4o',
        color: '#dfa53a',
        toggleIcon: 'chat',
        welcomeMessage: isEn
            ? `Hello! Welcome to ${p.name}. How can I help you today?`
            : `Bonjour ! Bienvenue chez ${p.name}. Comment puis-je vous aider aujourd'hui ?`,
        systemPrompt: isEn
            ? `You are the virtual assistant for ${p.name}${p.industry ? ` (${p.industry})` : ''}. Answer customer questions clearly, qualify their needs, and invite them to book an appointment or leave their contact details.`
            : `Tu es l'assistant virtuel de ${p.name}${p.industry ? ` (${p.industry})` : ''}. Réponds aux questions des visiteurs avec courtoisie, qualifie leur besoin et propose-leur de prendre rendez-vous ou de laisser leurs coordonnées.`,
        knowledgeBase: kb,
        createdAt: now
    };
    const agentRef = await db.collection('ai_agents').add(agentData);

    const projectIds = [...new Set([...(p.projectIds || []), projRef.id])];
    const agentIds = [...new Set([...(p.agentIds || []), agentRef.id])];
    await store.ref(id).set({ projectIds, agentIds, updatedAt: now }, { merge: true });

    return { projectId: projRef.id, agentId: agentRef.id, view: await view(id) };
}

function mountInvestments(app, { verifyToken }) {
    const staff = (req, res, next) => (req.user?.staff === true ? next() : res.status(403).json({ success: false, error: "Réservé à l'équipe Quasar." }));
    const router = express.Router();
    const wrap = (fn) => async (req, res) => {
        try {
            res.json({ success: true, ...(await fn(req, res)) });
        } catch (e) {
            if (!e.status || e.status >= 500) console.error('[Investments]', req.method, req.path, e.message);
            res.status(e.status || 400).json({ success: false, error: e.message });
        }
    };

    // List all partner companies
    router.get('/', verifyToken, staff, wrap(async () => {
        const [snap, allCampaigns, aiData, master] = await Promise.all([
            db.collection(store.COL).orderBy('createdAt', 'desc').limit(100).get(),
            allCampaignsSummary(),
            allAiProjectsAndAgents(),
            store.getMasterContract()
        ]);
        const partners = snap.docs.map(d => {
            const raw = store.sanitize(d.data(), d.data());
            const partner = { id: d.id, ...raw, createdAt: d.data().createdAt || null, updatedAt: d.data().updatedAt || null };
            const checklistProgress = store.checklistStats(partner.checklist);
            const missing = store.computeMissing(partner);
            const linkedCampaigns = matchPartnerCampaigns(partner, allCampaigns);
            const { linkedProjects, linkedAgents } = matchPartnerAi(partner, aiData.allProjects, aiData.allAgents);
            return {
                id: d.id,
                name: partner.name,
                legalName: partner.legalName,
                status: partner.status,
                industry: partner.industry,
                city: partner.city,
                country: partner.country,
                contact: partner.contact,
                dealTerms: partner.dealTerms,
                checklistProgress,
                missingCount: missing.length,
                missingPreview: missing.slice(0, 4).map(m => m.label),
                contractsCount: (partner.contracts || []).length,
                campaignsCount: linkedCampaigns.length,
                projectsCount: linkedProjects.length,
                agentsCount: linkedAgents.length,
                updatedAt: partner.updatedAt || partner.createdAt
            };
        });
        return { partners, masterContractTemplate: master.template };
    }));

    // Create a partner company
    router.post('/', verifyToken, staff, wrap((req) => create(req.body || {}, req.user)));

    // Master Contract Template
    router.get('/master-contract', verifyToken, staff, wrap(() => store.getMasterContract()));
    router.put('/master-contract', verifyToken, staff, wrap((req) => store.saveMasterContract(req.body?.template, req.user)));

    // AI Assistant (side panel)
    router.post('/assistant', verifyToken, staff, wrap((req) => assistant.step(req.body || {}, req.user, { view, create, update, generateContract })));
    router.put('/:id/assistant-chat', verifyToken, staff, wrap((req) => assistant.saveChat(req.params.id, req.body?.chat, req.body?.responseId)));

    // Single partner company CRUD
    router.get('/:id', verifyToken, staff, wrap((req) => view(req.params.id)));
    router.patch('/:id', verifyToken, staff, wrap((req) => update(req.params.id, req.body || {})));
    router.delete('/:id', verifyToken, staff, wrap(async (req) => {
        await store.ref(req.params.id).delete();
        return { deleted: true };
    }));

    // Generate contract proposal from master contract template
    router.post('/:id/generate-contract', verifyToken, staff, wrap((req) => generateContract(req.params.id, req.body || {}, req.user)));

    // Create a linked campaign in the Campaigns module
    router.post('/:id/create-campaign', verifyToken, staff, wrap((req) => createLinkedCampaign(req.params.id, req.user)));

    // Create a linked Client Project + pre-trained AI Agent in the AI Agents module
    router.post('/:id/create-ai-project', verifyToken, staff, wrap((req) => createLinkedAiProjectAndAgent(req.params.id, req.user)));

    app.use('/api/investments', router);
    console.log('[Investments] Routes mounted on /api/investments');
}

module.exports = { mountInvestments };
