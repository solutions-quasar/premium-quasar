/**
 * Digital Investment Module — Store, Default 5-Phase Quasar Checklist, Master Contract Template & Missing Data Engine.
 * Collection: digital_investments/{id}
 * Settings:   settings/investment_master_contract
 */
const { db } = require('../firebase-admin');

const COL = 'digital_investments';
const MASTER_CONTRACT_DOC = 'investment_master_contract';

const nowIso = () => new Date().toISOString();
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const text = (v, max = 25000) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const num = (v, def = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
};
const slugify = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);

function err(message, status = 400) {
    const e = new Error(message);
    e.status = status;
    return e;
}

// ---------- Default 5-Phase Quasar Digital Deployment Checklist ----------

const DEFAULT_CHECKLIST_PHASES = [
    {
        id: 'phase-1',
        title: 'PHASE 1 — IDENTITÉ DIGITALE ET BRANDING',
        items: [
            { id: 'p1-1', title: 'Vérifier le nom commercial et sa disponibilité' },
            { id: 'p1-2', title: "Définir le positionnement de l'entreprise" },
            { id: 'p1-3', title: 'Identifier la clientèle cible' },
            { id: 'p1-4', title: 'Définir la proposition de valeur' },
            { id: 'p1-5', title: 'Identifier les avantages concurrentiels' },
            { id: 'p1-6', title: 'Créer ou moderniser le logo' },
            { id: 'p1-7', title: 'Définir les couleurs et typographies' },
            { id: 'p1-8', title: 'Créer une charte graphique' },
            { id: 'p1-9', title: 'Définir le slogan et les messages commerciaux' },
            { id: 'p1-10', title: 'Préparer les photos et visuels professionnels' },
            { id: 'p1-11', title: "Rédiger la présentation de l'entreprise" },
            { id: 'p1-12', title: 'Définir les offres, produits et services' }
        ]
    },
    {
        id: 'phase-2',
        title: 'PHASE 2 — DOMAINE, COURRIELS ET INFRASTRUCTURE',
        items: [
            { id: 'p2-1', title: 'Acheter ou transférer le nom de domaine' },
            { id: 'p2-2', title: 'Configurer les DNS' },
            { id: 'p2-3', title: 'Activer le certificat SSL' },
            { id: 'p2-4', title: "Configurer l'hébergement" },
            { id: 'p2-5', title: 'Créer les adresses courriel professionnelles' },
            { id: 'p2-6', title: 'Configurer SPF, DKIM et DMARC' },
            { id: 'p2-7', title: 'Créer les signatures courriel' },
            { id: 'p2-8', title: 'Tester la délivrabilité des courriels' },
            { id: 'p2-9', title: 'Configurer les redirections nécessaires' },
            { id: 'p2-10', title: "Activer l'authentification à deux facteurs" },
            { id: 'p2-11', title: 'Configurer les sauvegardes' },
            { id: 'p2-12', title: 'Documenter les accès et la propriété des comptes' }
        ]
    },
    {
        id: 'phase-3',
        title: 'PHASE 3 — SITE WEB PROFESSIONNEL',
        items: [
            { id: 'p3-1', title: 'Définir les objectifs du site' },
            { id: 'p3-2', title: "Définir l'arborescence et les pages" },
            { id: 'p3-3', title: 'Concevoir le parcours client' },
            { id: 'p3-4', title: 'Créer les maquettes UX/UI' },
            { id: 'p3-5', title: 'Rédiger les contenus' },
            { id: 'p3-6', title: "Créer la page d'accueil" },
            { id: 'p3-7', title: 'Créer les pages de services' },
            { id: 'p3-8', title: 'Créer la page À propos' },
            { id: 'p3-9', title: 'Créer la page Contact' },
            { id: 'p3-10', title: 'Ajouter les témoignages et réalisations authentiques' },
            { id: 'p3-11', title: 'Intégrer les appels à l\'action (CTA)' },
            { id: 'p3-12', title: 'Configurer les formulaires de contact' },
            { id: 'p3-13', title: 'Intégrer la prise de rendez-vous si nécessaire' },
            { id: 'p3-14', title: "Optimiser l'affichage mobile et tablette" },
            { id: 'p3-15', title: 'Optimiser la vitesse de chargement' },
            { id: 'p3-16', title: "Vérifier l'accessibilité" },
            { id: 'p3-17', title: 'Ajouter les politiques de confidentialité' },
            { id: 'p3-18', title: 'Configurer les consentements nécessaires' },
            { id: 'p3-19', title: 'Tester tous les liens et formulaires' },
            { id: 'p3-20', title: 'Mettre le site en ligne' },
            { id: 'p3-21', title: 'Effectuer les vérifications après lancement' }
        ]
    },
    {
        id: 'phase-4',
        title: 'PHASE 4 — SEO ET VISIBILITÉ GOOGLE',
        items: [
            { id: 'p4-1', title: 'Analyser les concurrents' },
            { id: 'p4-2', title: 'Rechercher les mots-clés pertinents' },
            { id: 'p4-3', title: 'Définir la stratégie SEO' },
            { id: 'p4-4', title: 'Optimiser les titres et descriptions' },
            { id: 'p4-5', title: 'Optimiser les balises H1, H2 et H3' },
            { id: 'p4-6', title: 'Optimiser les URL' },
            { id: 'p4-7', title: 'Optimiser les images et textes alternatifs' },
            { id: 'p4-8', title: 'Configurer le sitemap XML' },
            { id: 'p4-9', title: 'Configurer robots.txt' },
            { id: 'p4-10', title: 'Vérifier les balises canonical' },
            { id: 'p4-11', title: 'Ajouter les données structurées Schema.org' },
            { id: 'p4-12', title: 'Configurer Google Search Console' },
            { id: 'p4-13', title: 'Soumettre le sitemap' },
            { id: 'p4-14', title: "Vérifier l'indexation des pages" },
            { id: 'p4-15', title: 'Créer ou optimiser Google Business Profile si admissible' },
            { id: 'p4-16', title: 'Uniformiser les coordonnées sur les annuaires' },
            { id: 'p4-17', title: 'Optimiser les pages pour le SEO local' },
            { id: 'p4-18', title: "Mettre en place une stratégie de collecte d'avis" },
            { id: 'p4-19', title: 'Planifier la création de contenus SEO' },
            { id: 'p4-20', title: 'Suivre les positions, impressions et clics' }
        ]
    },
    {
        id: 'phase-5',
        title: 'PHASE 5 — CRM ET ERP',
        items: [
            { id: 'p5-1', title: "Définir les besoins de gestion de l'entreprise" },
            { id: 'p5-2', title: 'Configurer le CRM' },
            { id: 'p5-3', title: 'Importer les contacts existants' },
            { id: 'p5-4', title: 'Organiser les clients et prospects' },
            { id: 'p5-5', title: 'Créer le pipeline commercial' },
            { id: 'p5-6', title: 'Configurer les étapes de vente' },
            { id: 'p5-7', title: 'Configurer les produits et services' },
            { id: 'p5-8', title: 'Configurer les devis' },
            { id: 'p5-9', title: 'Configurer la facturation' },
            { id: 'p5-10', title: 'Configurer les taxes applicables' }
        ]
    }
];

function buildDefaultChecklist() {
    return DEFAULT_CHECKLIST_PHASES.map(phase => ({
        id: phase.id,
        title: phase.title,
        items: phase.items.map(item => ({
            id: item.id,
            title: item.title,
            status: 'todo', // 'todo' | 'doing' | 'done'
            note: '',
            assignee: '',
            dueDate: ''
        }))
    }));
}

// ---------- Default Master Contract Template ----------

const DEFAULT_MASTER_CONTRACT = `ENTENTE DE PARTENARIAT ET D'INVESTISSEMENT DIGITAL
Entre :
SOLUTIONS QUASAR INC., société légalement constituée ayant son siège social au 131 rue Montambault, Deschambault, QC, G0A 1S0, représentée par Benjamin Sultan (ci-après « Quasar »)

Et :
{{legal_name}} (opérant sous le nom « {{company_name}} »), {{legal_structure}}, ayant son adresse au {{address}}, représentée par {{representative_name}}, {{representative_title}} (ci-après « L'Entreprise Partenaire »).

Date d'entrée en vigueur : {{date}}

1. OBJET DU PARTENARIAT
Solutions Quasar accompagne L'Entreprise Partenaire dans la création, la structuration et la croissance de son écosystème digital complet, de sa structure opérationnelle et de son acquisition client, en contrepartie d'un paiement différé prédéfini et d'une prise de participation au capital (et/ou partage de revenus) selon les modalités ci-dessous.

2. ÉCOSYSTÈME DIGITAL DÉPLOYÉ PAR QUASAR
Quasar s'engage à concevoir, développer et déployer pour L'Entreprise Partenaire :
- Phase 1 : Identité digitale, positionnement (« {{positioning}} ») et branding complet.
- Phase 2 : Nom de domaine ({{domain_name}}), courriels professionnels et infrastructure sécurisée.
- Phase 3 : Site web professionnel haute conversion adapté aux offres : {{offers_summary}}.
- Phase 4 : Référencement naturel (SEO) et visibilité Google locale et organique.
- Phase 5 : Système CRM & ERP sur mesure (pipeline, devis, facturation, automatisations).

3. PLAN MARKETING DIGITAL & ACQUISITION
Quasar met en place et opère la stratégie d'acquisition digitale suivante :
- Google Search & Visibilité : {{google_search_strategy}}
- Campagnes Email Marketing & Prospection B2B/B2C : {{email_marketing_strategy}}
- Stratégie SEO & Mots-clés ciblés : {{seo_strategy}}

4. STRUCTURE LÉGALE & ACCOMPAGNEMENT
Structure légale de L'Entreprise Partenaire : {{legal_structure_details}}.

5. MODALITÉS FINANCIÈRES DIFFÉRÉES ET PARTICIPATION AU CAPITAL (EQUITY)
- Valeur estimée de l'écosystème et des prestations initiales : {{estimated_value}} {{currency}}.
- Montant forfaitaire prédéfini à payer à Quasar : {{deferred_amount}} {{currency}}.
- Échéance / Déclencheur du paiement : Après un délai de {{payment_delay_months}} mois (Conditions : {{payment_trigger}}).
- Participation au capital (Parts de l'entreprise) : Quasar acquiert {{equity_percent}} % des parts de L'Entreprise Partenaire selon le mécanisme suivant : {{equity_mechanism}}.
- Partage de revenus additionnel (si applicable) : {{rev_share_percent}} %.

6. ENGAGEMENTS ET COLLABORATION
L'Entreprise Partenaire s'engage à fournir les informations opérationnelles nécessaires, à valider les étapes de déploiement dans des délais raisonnables et à maintenir une transparence comptable et commerciale complète avec Quasar.

SIGNATURES

Pour SOLUTIONS QUASAR INC. :
Nom : Benjamin Sultan, Président
Date : {{date}}

Pour {{legal_name}} ({{company_name}}) :
Nom : {{representative_name}} ({{representative_title}})
Date : ________________________`;

function defaults() {
    return {
        name: '',
        legalName: '',
        slug: '',
        status: 'onboarding', // 'onboarding' | 'building' | 'marketing' | 'active' | 'paused' | 'archived'
        industry: '',
        city: '',
        country: 'CA',
        language: 'fr',
        websiteUrl: '',
        contact: {
            name: '',
            title: '',
            email: '',
            phone: '',
            address: ''
        },
        branding: {
            commercialNameAvailable: '',
            positioning: '',
            targetAudience: '',
            valueProposition: '',
            competitiveAdvantages: '',
            slogan: '',
            salesMessages: '',
            offersAndPricing: '',
            logoStatus: '',
            colorsAndFonts: '',
            brandGuidelines: '',
            domainName: '',
            registrarAndDns: '',
            businessEmails: ''
        },
        marketingPlan: {
            googleSearchStrategy: '',
            targetKeywords: '',
            monthlyAdsBudget: '',
            emailMarketingStrategy: '',
            leadMagnetsAndSequences: '',
            seoStrategy: '',
            localSeoAndGbp: '',
            kpisAndGoals: ''
        },
        legalStructure: {
            form: '', // Inc., SENC, LLC, Corp, À créer...
            jurisdiction: '', // Québec, Canada, Delaware, etc.
            incorporationStatus: '', // Existante, À constituer, En cours
            registrationNumber: '', // NEQ / EIN / Numéro société
            shareholders: '', // Répartition actuelle des parts
            structureToCreate: '', // Étapes légales à créer
            legalNotes: ''
        },
        dealTerms: {
            currency: 'CAD',
            estimatedServicesValue: 0,
            realCostCommitted: 0,
            deferredAmount: 0,
            paymentDelayMonths: 6,
            paymentTrigger: '',
            equityPercent: 0,
            equityPurchaseMechanism: '',
            revSharePercent: 0,
            notes: ''
        },
        checklist: buildDefaultChecklist(),
        contracts: [],
        campaignIds: [],
        projectIds: [],
        agentIds: [],
        blueprint: {
            team: [],
            capacityAndScheduling: '',
            services: [],
            serviceArea: '',
            idealClient: '',
            pricingLogic: '',
            qualificationQuestions: '',
            workflowSteps: [],
            automations: ['appointment_sms_reminder', 'quote_followup_3d', 'invoice_payment_reminder', 'google_review_after_payment'],
            automationsNotes: '',
            payments: {
                methods: ['stripe_card', 'interac'],
                flowAndDeposits: '',
                stripeStatus: 'to_create',
                stripeFeatures: ['invoice_payment_link', 'quote_deposit'],
                taxes: 'TPS_TVQ',
                accountingSoftware: ''
            },
            documents: [],
            currentToolsAndMigration: ''
        },
        notes: ''
    };
}

function sanitizeBlueprint(inputBp, fallbackBp) {
    const def = defaults().blueprint;
    const prev = fallbackBp && typeof fallbackBp === 'object' ? { ...def, ...fallbackBp } : def;
    const raw = inputBp && typeof inputBp === 'object' ? inputBp : {};

    const teamSrc = Array.isArray(raw.team) ? raw.team : (Array.isArray(prev.team) ? prev.team : []);
    const team = teamSrc.slice(0, 60).map((m, idx) => ({
        id: str(m.id || `member-${Date.now()}-${idx}`, 80),
        name: str(m.name || 'Membre', 160),
        role: str(m.role || '', 160),
        skills: text(m.skills || '', 1500),
        painPoints: text(m.painPoints || '', 1500),
        erpAccess: str(m.erpAccess || 'Complet', 120)
    }));

    const svcSrc = Array.isArray(raw.services) ? raw.services : (Array.isArray(prev.services) ? prev.services : []);
    const services = svcSrc.slice(0, 80).map((s, idx) => ({
        id: str(s.id || `svc-${Date.now()}-${idx}`, 80),
        name: str(s.name || 'Service', 200),
        priceRange: str(s.priceRange || '', 160),
        durationOrUnit: str(s.durationOrUnit || '', 160),
        notes: text(s.notes || '', 1500)
    }));

    const wfSrc = Array.isArray(raw.workflowSteps) ? raw.workflowSteps : (Array.isArray(prev.workflowSteps) ? prev.workflowSteps : []);
    const workflowSteps = wfSrc.slice(0, 40).map((w, idx) => ({
        id: str(w.id || `step-${Date.now()}-${idx}`, 80),
        title: str(w.title || `Étape ${idx + 1}`, 220),
        currentOwnerAndWay: text(w.currentOwnerAndWay || '', 1500),
        erpTargetAutomation: text(w.erpTargetAutomation || '', 1500)
    }));

    const docSrc = Array.isArray(raw.documents) ? raw.documents : (Array.isArray(prev.documents) ? prev.documents : []);
    const documents = docSrc.slice(0, 60).map((d, idx) => ({
        id: str(d.id || `doc-${Date.now()}-${idx}`, 80),
        title: str(d.title || 'Document', 200),
        type: str(d.type || 'Autre', 80),
        status: ['to_integrate', 'integrated'].includes(d.status) ? d.status : 'to_integrate',
        fileName: str(d.fileName || '', 240),
        fileDataUrl: str(d.fileDataUrl || '', 350000),
        contentOrNotes: text(d.contentOrNotes || '', 8000)
    }));

    const payPrev = prev.payments || def.payments;
    const payRaw = raw.payments && typeof raw.payments === 'object' ? raw.payments : {};

    return {
        team,
        capacityAndScheduling: text(raw.capacityAndScheduling ?? prev.capacityAndScheduling, 3000),
        services,
        serviceArea: text(raw.serviceArea ?? prev.serviceArea, 2000),
        idealClient: text(raw.idealClient ?? prev.idealClient, 3000),
        pricingLogic: text(raw.pricingLogic ?? prev.pricingLogic, 3000),
        qualificationQuestions: text(raw.qualificationQuestions ?? prev.qualificationQuestions, 3000),
        workflowSteps,
        automations: Array.isArray(raw.automations)
            ? [...new Set(raw.automations.map(x => str(x, 80)).filter(Boolean))]
            : (Array.isArray(prev.automations) ? prev.automations : def.automations),
        automationsNotes: text(raw.automationsNotes ?? prev.automationsNotes, 2000),
        payments: {
            methods: Array.isArray(payRaw.methods)
                ? [...new Set(payRaw.methods.map(x => str(x, 60)).filter(Boolean))]
                : (Array.isArray(payPrev.methods) ? payPrev.methods : def.payments.methods),
            flowAndDeposits: text(payRaw.flowAndDeposits ?? payPrev.flowAndDeposits, 2000),
            stripeStatus: str(payRaw.stripeStatus ?? payPrev.stripeStatus ?? 'to_create', 80),
            stripeFeatures: Array.isArray(payRaw.stripeFeatures)
                ? [...new Set(payRaw.stripeFeatures.map(x => str(x, 80)).filter(Boolean))]
                : (Array.isArray(payPrev.stripeFeatures) ? payPrev.stripeFeatures : def.payments.stripeFeatures),
            taxes: str(payRaw.taxes ?? payPrev.taxes ?? 'TPS_TVQ', 80),
            accountingSoftware: str(payRaw.accountingSoftware ?? payPrev.accountingSoftware, 200)
        },
        documents,
        currentToolsAndMigration: text(raw.currentToolsAndMigration ?? prev.currentToolsAndMigration, 3000)
    };
}

function sanitizeChecklist(inputChecklist, fallbackChecklist) {
    if (!Array.isArray(inputChecklist) || !inputChecklist.length) {
        return Array.isArray(fallbackChecklist) && fallbackChecklist.length ? fallbackChecklist : buildDefaultChecklist();
    }
    return inputChecklist.slice(0, 20).map((p, pIdx) => ({
        id: str(p.id || `phase-${pIdx + 1}`, 60),
        title: str(p.title || `PHASE ${pIdx + 1}`, 200),
        items: (Array.isArray(p.items) ? p.items : []).slice(0, 80).map((it, iIdx) => ({
            id: str(it.id || `p${pIdx + 1}-${iIdx + 1}`, 60),
            title: str(it.title || 'Tâche', 300),
            status: ['todo', 'doing', 'done'].includes(it.status) ? it.status : 'todo',
            note: text(it.note || '', 2000),
            assignee: str(it.assignee || '', 120),
            dueDate: str(it.dueDate || '', 40)
        }))
    }));
}

function sanitizeContracts(inputContracts, fallbackContracts) {
    const list = Array.isArray(inputContracts) ? inputContracts : (Array.isArray(fallbackContracts) ? fallbackContracts : []);
    return list.slice(0, 30).map((c, idx) => ({
        id: str(c.id || `contract-${Date.now()}-${idx}`, 80),
        title: str(c.title || 'Proposition de partenariat', 200),
        status: ['draft', 'sent', 'signed', 'archived'].includes(c.status) ? c.status : 'draft',
        createdAt: str(c.createdAt || nowIso(), 40),
        updatedAt: nowIso(),
        body: text(c.body || '', 60000)
    }));
}

function sanitize(input = {}, prev = defaults()) {
    const base = { ...defaults(), ...prev };
    const out = {
        name: str(input.name ?? base.name, 160),
        legalName: str(input.legalName ?? base.legalName, 200),
        slug: slugify(input.slug ?? (base.slug || input.name || base.name)),
        status: ['onboarding', 'building', 'marketing', 'active', 'paused', 'archived'].includes(input.status) ? input.status : (base.status || 'onboarding'),
        industry: str(input.industry ?? base.industry, 160),
        city: str(input.city ?? base.city, 160),
        country: ['CA', 'US', 'OTHER'].includes(input.country) ? input.country : (base.country || 'CA'),
        language: ['fr', 'en'].includes(input.language) ? input.language : (base.language || 'fr'),
        websiteUrl: str(input.websiteUrl ?? base.websiteUrl, 300),
        contact: {
            name: str(input.contact?.name ?? base.contact?.name, 160),
            title: str(input.contact?.title ?? base.contact?.title, 160),
            email: str(input.contact?.email ?? base.contact?.email, 200),
            phone: str(input.contact?.phone ?? base.contact?.phone, 80),
            address: str(input.contact?.address ?? base.contact?.address, 300)
        },
        branding: {
            commercialNameAvailable: str(input.branding?.commercialNameAvailable ?? base.branding?.commercialNameAvailable, 300),
            positioning: text(input.branding?.positioning ?? base.branding?.positioning, 2000),
            targetAudience: text(input.branding?.targetAudience ?? base.branding?.targetAudience, 2000),
            valueProposition: text(input.branding?.valueProposition ?? base.branding?.valueProposition, 2000),
            competitiveAdvantages: text(input.branding?.competitiveAdvantages ?? base.branding?.competitiveAdvantages, 2000),
            slogan: str(input.branding?.slogan ?? base.branding?.slogan, 400),
            salesMessages: text(input.branding?.salesMessages ?? base.branding?.salesMessages, 2000),
            offersAndPricing: text(input.branding?.offersAndPricing ?? base.branding?.offersAndPricing, 4000),
            logoStatus: str(input.branding?.logoStatus ?? base.branding?.logoStatus, 400),
            colorsAndFonts: str(input.branding?.colorsAndFonts ?? base.branding?.colorsAndFonts, 400),
            brandGuidelines: text(input.branding?.brandGuidelines ?? base.branding?.brandGuidelines, 2000),
            domainName: str(input.branding?.domainName ?? base.branding?.domainName, 200),
            registrarAndDns: str(input.branding?.registrarAndDns ?? base.branding?.registrarAndDns, 400),
            businessEmails: str(input.branding?.businessEmails ?? base.branding?.businessEmails, 500)
        },
        marketingPlan: {
            googleSearchStrategy: text(input.marketingPlan?.googleSearchStrategy ?? base.marketingPlan?.googleSearchStrategy, 3000),
            targetKeywords: text(input.marketingPlan?.targetKeywords ?? base.marketingPlan?.targetKeywords, 2000),
            monthlyAdsBudget: str(input.marketingPlan?.monthlyAdsBudget ?? base.marketingPlan?.monthlyAdsBudget, 200),
            emailMarketingStrategy: text(input.marketingPlan?.emailMarketingStrategy ?? base.marketingPlan?.emailMarketingStrategy, 3000),
            leadMagnetsAndSequences: text(input.marketingPlan?.leadMagnetsAndSequences ?? base.marketingPlan?.leadMagnetsAndSequences, 2000),
            seoStrategy: text(input.marketingPlan?.seoStrategy ?? base.marketingPlan?.seoStrategy, 3000),
            localSeoAndGbp: text(input.marketingPlan?.localSeoAndGbp ?? base.marketingPlan?.localSeoAndGbp, 2000),
            kpisAndGoals: text(input.marketingPlan?.kpisAndGoals ?? base.marketingPlan?.kpisAndGoals, 2000)
        },
        legalStructure: {
            form: str(input.legalStructure?.form ?? base.legalStructure?.form, 160),
            jurisdiction: str(input.legalStructure?.jurisdiction ?? base.legalStructure?.jurisdiction, 160),
            incorporationStatus: str(input.legalStructure?.incorporationStatus ?? base.legalStructure?.incorporationStatus, 200),
            registrationNumber: str(input.legalStructure?.registrationNumber ?? base.legalStructure?.registrationNumber, 120),
            shareholders: text(input.legalStructure?.shareholders ?? base.legalStructure?.shareholders, 2000),
            structureToCreate: text(input.legalStructure?.structureToCreate ?? base.legalStructure?.structureToCreate, 2000),
            legalNotes: text(input.legalStructure?.legalNotes ?? base.legalStructure?.legalNotes, 3000)
        },
        dealTerms: {
            currency: ['CAD', 'USD'].includes(input.dealTerms?.currency) ? input.dealTerms.currency : (base.dealTerms?.currency || 'CAD'),
            estimatedServicesValue: num(input.dealTerms?.estimatedServicesValue ?? base.dealTerms?.estimatedServicesValue, 0),
            realCostCommitted: num(input.dealTerms?.realCostCommitted ?? base.dealTerms?.realCostCommitted, 0),
            deferredAmount: num(input.dealTerms?.deferredAmount ?? base.dealTerms?.deferredAmount, 0),
            paymentDelayMonths: num(input.dealTerms?.paymentDelayMonths ?? base.dealTerms?.paymentDelayMonths, 6),
            paymentTrigger: text(input.dealTerms?.paymentTrigger ?? base.dealTerms?.paymentTrigger, 1000),
            equityPercent: num(input.dealTerms?.equityPercent ?? base.dealTerms?.equityPercent, 0),
            equityPurchaseMechanism: text(input.dealTerms?.equityPurchaseMechanism ?? base.dealTerms?.equityPurchaseMechanism, 2000),
            revSharePercent: num(input.dealTerms?.revSharePercent ?? base.dealTerms?.revSharePercent, 0),
            notes: text(input.dealTerms?.notes ?? base.dealTerms?.notes, 3000)
        },
        checklist: sanitizeChecklist(input.checklist, base.checklist),
        contracts: sanitizeContracts(input.contracts, base.contracts),
        campaignIds: Array.isArray(input.campaignIds)
            ? [...new Set(input.campaignIds.map(x => str(x, 120)).filter(Boolean))]
            : (Array.isArray(base.campaignIds) ? base.campaignIds : []),
        projectIds: Array.isArray(input.projectIds)
            ? [...new Set(input.projectIds.map(x => str(x, 120)).filter(Boolean))]
            : (Array.isArray(base.projectIds) ? base.projectIds : []),
        agentIds: Array.isArray(input.agentIds)
            ? [...new Set(input.agentIds.map(x => str(x, 120)).filter(Boolean))]
            : (Array.isArray(base.agentIds) ? base.agentIds : []),
        blueprint: sanitizeBlueprint(input.blueprint, base.blueprint),
        notes: text(input.notes ?? base.notes, 10000)
    };
    return out;
}

/**
 * Computes checklist statistics (total tasks, done, doing, progress %).
 */
function checklistStats(checklist = []) {
    let total = 0, done = 0, doing = 0;
    for (const ph of checklist) {
        for (const it of (ph.items || [])) {
            total++;
            if (it.status === 'done') done++;
            else if (it.status === 'doing') doing++;
        }
    }
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, doing, pct };
}

/**
 * Missing Data Detector — identifies every important piece of data not yet provided
 * so Benjamin can see them at a glance, click to fill manually, or feed them to the AI assistant.
 */
function computeMissing(p) {
    const missing = [];
    const check = (cond, key, label, category, fieldPath) => {
        if (!cond) missing.push({ key, label, category, fieldPath });
    };

    // 1. Entreprise & Dirigeant
    check(!!p.industry, 'industry', "Secteur d'activité", 'Entreprise', 'industry');
    check(!!p.city, 'city', 'Ville / Région', 'Entreprise', 'city');
    check(!!p.contact?.name, 'contact.name', 'Nom du dirigeant', 'Entreprise', 'contact.name');
    check(!!p.contact?.email || !!p.contact?.phone, 'contact.email', 'Courriel ou téléphone', 'Entreprise', 'contact.email');
    check(!!p.legalStructure?.form, 'legalStructure.form', 'Forme juridique (Inc., à créer…)', 'Entreprise', 'legalStructure.form');

    // 2. Deal & Brief Stratégique
    check(p.dealTerms?.deferredAmount > 0, 'dealTerms.deferredAmount', 'Montant différé à payer ($)', 'Deal & Brief', 'dealTerms.deferredAmount');
    check(p.dealTerms?.equityPercent > 0 || p.dealTerms?.revSharePercent > 0, 'dealTerms.equityPercent', '% de parts Quasar (Equity)', 'Deal & Brief', 'dealTerms.equityPercent');
    const hasBrief = !!(p.notes || p.branding?.positioning || p.branding?.offersAndPricing || p.marketingPlan?.googleSearchStrategy);
    check(hasBrief, 'notes', 'Brief, offre & stratégie marketing', 'Deal & Brief', 'notes');

    return missing;
}

/**
 * Interpolates a contract template (master or custom) with the partner company's data.
 */
function renderContractFromTemplate(templateText, p) {
    const tpl = templateText || DEFAULT_MASTER_CONTRACT;
    const map = {
        company_name: p.name || '[NOM COMMERCIAL]',
        legal_name: p.legalName || p.name || '[RAISON SOCIALE]',
        legal_structure: p.legalStructure?.form || '[FORME JURIDIQUE]',
        registration_number: p.legalStructure?.registrationNumber || '[NEQ / NUMÉRO D\'IMMATRICULATION]',
        address: p.contact?.address || p.city || '[ADRESSE DE L\'ENTREPRISE]',
        representative_name: p.contact?.name || '[NOM DU REPRÉSENTANT]',
        representative_title: p.contact?.title || 'Président / Dirigeant',
        industry: p.industry || '[SECTEUR D\'ACTIVITÉ]',
        positioning: p.branding?.positioning || '[POSITIONNEMENT]',
        target_audience: p.branding?.targetAudience || '[CLIENTÈLE CIBLE]',
        offers_summary: p.branding?.offersAndPricing || '[OFFRES ET SERVICES]',
        domain_name: p.branding?.domainName || '[NOM DE DOMAINE]',
        google_search_strategy: p.marketingPlan?.googleSearchStrategy || 'Campagnes Google Search ciblées sur les intentions d\'achat locales et sectorielles.',
        email_marketing_strategy: p.marketingPlan?.emailMarketingStrategy || 'Prospection automatisée et séquences de conversion via le module Campagnes Quasar.',
        seo_strategy: p.marketingPlan?.seoStrategy || p.marketingPlan?.targetKeywords || 'Optimisation SEO technique, locale (Google Business Profile) et éditoriale.',
        legal_structure_details: [p.legalStructure?.form, p.legalStructure?.incorporationStatus, p.legalStructure?.structureToCreate, p.legalStructure?.shareholders].filter(Boolean).join(' — ') || '[DÉTAILS DE LA STRUCTURE LÉGALE À COMPLÉTER]',
        estimated_value: (p.dealTerms?.estimatedServicesValue || 0).toLocaleString('fr-CA'),
        deferred_amount: (p.dealTerms?.deferredAmount || 0).toLocaleString('fr-CA'),
        currency: p.dealTerms?.currency || 'CAD',
        payment_delay_months: String(p.dealTerms?.paymentDelayMonths || 6),
        payment_trigger: p.dealTerms?.paymentTrigger || `À l'issue de la période de ${p.dealTerms?.paymentDelayMonths || 6} mois suivant le déploiement initial`,
        equity_percent: String(p.dealTerms?.equityPercent || 0),
        equity_mechanism: p.dealTerms?.equityPurchaseMechanism || 'Acquisition de parts sociales au capital de l\'entreprise selon les conditions convenues entre les actionnaires.',
        rev_share_percent: String(p.dealTerms?.revSharePercent || 0),
        date: new Date().toISOString().slice(0, 10)
    };
    return tpl.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, k) => {
        const key = k.toLowerCase();
        return map[key] !== undefined ? map[key] : `{{${k}}}`;
    });
}

function ref(id) {
    return db.collection(COL).doc(String(id));
}

async function load(id) {
    const snap = await ref(id).get();
    if (!snap.exists) throw err('Entreprise partenaire introuvable.', 404);
    const data = sanitize(snap.data(), snap.data());
    return { id: snap.id, ...data, assistant: snap.data().assistant || { chat: [], responseId: null }, createdAt: snap.data().createdAt || null, updatedAt: snap.data().updatedAt || null };
}

async function getMasterContract() {
    const snap = await db.collection('settings').doc(MASTER_CONTRACT_DOC).get();
    if (!snap.exists || !snap.data()?.template) {
        return { template: DEFAULT_MASTER_CONTRACT, updatedAt: null };
    }
    return { template: snap.data().template, updatedAt: snap.data().updatedAt || null };
}

async function saveMasterContract(templateText, user) {
    const clean = text(templateText, 80000) || DEFAULT_MASTER_CONTRACT;
    const payload = { template: clean, updatedAt: nowIso(), updatedBy: user?.email || user?.uid || null };
    await db.collection('settings').doc(MASTER_CONTRACT_DOC).set(payload, { merge: true });
    return payload;
}

module.exports = {
    COL,
    DEFAULT_CHECKLIST_PHASES,
    DEFAULT_MASTER_CONTRACT,
    nowIso,
    str,
    text,
    num,
    slugify,
    err,
    defaults,
    buildDefaultChecklist,
    sanitize,
    checklistStats,
    computeMissing,
    renderContractFromTemplate,
    ref,
    load,
    getMasterContract,
    saveMasterContract
};
