// Quasar price list used by the quote assistant (settings/quote_catalog).
// Separate from the AI agent Stripe catalog (billing/), which bills real subscriptions.
const { db } = require('../firebase-admin');

const DEFAULT = {
    site: [
        { key: 'site', name: 'Site vitrine (comme les démos)', price: 1800, note: 'accueil, services, à propos, avis, contact et formulaire, mobile, une langue' },
        { key: 'site_lang', name: 'Deuxième langue du site', price: 900 }
    ],
    erp: [
        { key: 'core', name: 'Socle ERP (comptes, rôles, tableau de bord, fiches clients)', price: 2500, required: true },
        { key: 'crm', name: 'CRM et pipeline de ventes', price: 1500 },
        { key: 'calendar', name: 'Calendrier et réservation en ligne', price: 1200 },
        { key: 'inbox', name: 'Messagerie unifiée (courriel, texto, Facebook, Instagram)', price: 1800 },
        { key: 'billing', name: 'Soumissions, factures et paiement en ligne', price: 2000 },
        { key: 'portal', name: 'Portail client', price: 2000 },
        { key: 'projects', name: 'Projets et tâches', price: 1500 },
        { key: 'automations', name: 'Automatisations (relances, rappels, flux)', price: 1500 },
        { key: 'reports', name: 'Rapports et indicateurs', price: 1200 },
        { key: 'integration', name: 'Intégration avec un outil existant (par outil)', price: 800 },
        { key: 'migration', name: 'Migration des données', price: 600, from: true }
    ],
    erpMonthly: { base: 99, perUser: 15 },
    harper: {
        modules: [
            { key: 'chat', name: 'Harper clavardage (site, Messenger, Instagram)', monthly: 349, setup: 399 },
            { key: 'voice', name: 'Harper vocal (répond au téléphone)', monthly: 449, setup: 399 },
            { key: 'booking', name: 'Harper prise de rendez-vous', monthly: 149, setup: 399 }
        ],
        pack: { name: 'Harper complet (clavardage + vocal + rendez-vous)', monthly: 677, setup: 799 }
    },
    seo: [{ key: 'seo', name: 'SEO local et fiche Google (mise en place unique)', price: 1699 }],
    hosting: [{ key: 'hosting', name: 'Hébergement, maintenance et support', monthly: 149 }]
};

const n = (v) => Math.max(0, Math.round(Number(v) * 100) / 100 || 0);
const s = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const line = (o, monthly) => ({ key: s(o.key, 40) || Math.random().toString(36).slice(2, 8), name: s(o.name), ...(monthly ? { monthly: n(o.monthly) } : { price: n(o.price) }), ...(o.setup != null ? { setup: n(o.setup) } : {}), ...(o.note ? { note: s(o.note, 300) } : {}), ...(o.required ? { required: true } : {}), ...(o.from ? { from: true } : {}) });

function clean(c = {}) {
    const list = (a, d, monthly) => (Array.isArray(a) ? a : d).filter(o => s(o?.name)).slice(0, 40).map(o => line(o, monthly));
    return {
        site: list(c.site, DEFAULT.site), erp: list(c.erp, DEFAULT.erp),
        erpMonthly: { base: n(c.erpMonthly?.base ?? DEFAULT.erpMonthly.base), perUser: n(c.erpMonthly?.perUser ?? DEFAULT.erpMonthly.perUser) },
        harper: {
            modules: list(c.harper?.modules, DEFAULT.harper.modules, true),
            pack: { name: s(c.harper?.pack?.name) || DEFAULT.harper.pack.name, monthly: n(c.harper?.pack?.monthly ?? DEFAULT.harper.pack.monthly), setup: n(c.harper?.pack?.setup ?? DEFAULT.harper.pack.setup) }
        },
        seo: list(c.seo, DEFAULT.seo), hosting: list(c.hosting, DEFAULT.hosting, true)
    };
}

let cache = null;
async function getCatalog() {
    if (cache && Date.now() - cache.at < 60e3) return cache.c;
    const snap = await db.collection('settings').doc('quote_catalog').get().catch(() => null);
    const c = clean(snap?.exists ? snap.data() : DEFAULT);
    cache = { at: Date.now(), c };
    return c;
}

async function saveCatalog(input, user) {
    const c = clean(input);
    await db.collection('settings').doc('quote_catalog').set({ ...c, updatedAt: new Date().toISOString(), updatedBy: user?.email || '' });
    cache = null;
    return c;
}

const money = (v) => `${Number(v).toLocaleString('fr-CA')} $`;

/** The price list as text for the assistant's instructions. */
function catalogText(c) {
    const h = c.harper;
    const alaCarte = h.modules.reduce((t, m) => t + m.monthly, 0);
    const alaCarteSetup = h.modules.reduce((t, m) => t + (m.setup || 0), 0);
    return [
        'Site web :', ...c.site.map(o => `- ${o.name} : ${money(o.price)}${o.note ? ` (${o.note})` : ''}`),
        'ERP sur mesure, prix par module (une ligne par module) :', ...c.erp.map(o => `- ${o.name} : ${o.from ? 'à partir de ' : ''}${money(o.price)}${o.required ? ' (toujours inclus si ERP)' : ''}`),
        `- Hébergement de l'ERP : ${money(c.erpMonthly.base)} par mois + ${money(c.erpMonthly.perUser)} par utilisateur par mois (mensuel)`,
        'Harper, agent IA (mensuel), à la carte :', ...h.modules.map(o => `- ${o.name} : ${money(o.monthly)} par mois, installation ${money(o.setup || 0)}`),
        `- Forfait ${h.pack.name} : ${money(h.pack.monthly)} par mois au lieu de ${money(alaCarte)} à la carte, installation ${money(h.pack.setup)} au lieu de ${money(alaCarteSetup)}`,
        'SEO :', ...c.seo.map(o => `- ${o.name} : ${money(o.price)} en paiement unique (pas mensuel)`),
        'Hébergement du site :', ...c.hosting.map(o => `- ${o.name} : ${money(o.monthly)} par mois`)
    ].join('\n');
}

module.exports = { getCatalog, saveCatalog, catalogText, DEFAULT };
