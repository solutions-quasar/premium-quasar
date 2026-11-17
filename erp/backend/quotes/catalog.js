// Quasar price list: every feature à la carte (settings/quote_catalog). The quote assistant builds the packs
// and shows the savings. Separate from the AI agent Stripe catalog (billing/), which bills real subscriptions.
const { db } = require('../firebase-admin');
const DEFAULT = require('./catalog-defaults');

const n = (v) => Math.max(0, Math.round(Number(v) * 100) / 100 || 0);
const s = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const slug = (v) => s(v, 60).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function cleanItem(o, used) {
    let key = slug(o.key) || slug(o.name) || 'item';
    while (used.has(key)) key += '_2';
    used.add(key);
    const monthly = o.monthly != null && o.monthly !== '' && !(o.price > 0);
    return {
        key, name: s(o.name), desc: s(o.desc, 400), why: s(o.why, 300),
        ...(monthly ? { monthly: n(o.monthly) } : { price: n(o.price) }),
        unit: s(o.unit, 40) || (monthly ? 'mois' : 'forfait'),
        ...(n(o.setup) ? { setup: n(o.setup) } : {}), ...(o.from ? { from: true } : {}), ...(o.core ? { core: true } : {})
    };
}

function clean(c = {}) {
    const used = new Set();
    const cats = (Array.isArray(c.categories) && c.categories.length ? c.categories : DEFAULT.categories).slice(0, 30).map(cat => ({
        key: slug(cat.key) || slug(cat.name), name: s(cat.name, 100),
        ...(n(cat.publicFrom) ? { publicFrom: n(cat.publicFrom) } : {}),
        items: (cat.items || []).filter(o => s(o?.name)).slice(0, 80).map(o => cleanItem(o, used))
    })).filter(cat => cat.name);
    const p = c.packs || DEFAULT.packs;
    return {
        categories: cats,
        packs: {
            minDiscount: Math.min(90, n(p.minDiscount ?? 10)), maxDiscount: Math.min(90, n(p.maxDiscount ?? 30)),
            rule: s(p.rule, 1000) || DEFAULT.packs.rule,
            examples: (p.examples || []).filter(e => s(e?.name)).slice(0, 20).map(e => ({
                name: s(e.name), items: (e.items || []).map(k => s(k, 60)).filter(k => used.has(k)),
                ...(n(e.price) ? { price: n(e.price) } : {}), ...(n(e.monthly) ? { monthly: n(e.monthly) } : {}), ...(n(e.setup) ? { setup: n(e.setup) } : {})
            }))
        }
    };
}

let cache = null;
async function getCatalog() {
    if (cache && Date.now() - cache.at < 60e3) return cache.c;
    const snap = await db.collection('settings').doc('quote_catalog').get().catch(() => null);
    const data = snap?.exists ? snap.data() : null;
    const c = clean(data?.categories ? data : DEFAULT); // older format (before categories) → defaults
    cache = { at: Date.now(), c };
    return c;
}

async function saveCatalog(input, user) {
    const c = clean(input);
    if (!c.categories.length) throw new Error('Catalogue vide.');
    await db.collection('settings').doc('quote_catalog').set({ ...c, updatedAt: new Date().toISOString(), updatedBy: user?.email || '' });
    cache = null;
    return c;
}

const money = (v) => `${Number(v).toLocaleString('fr-CA')} $`;
const priceOf = (o) => o.monthly != null
    ? `${money(o.monthly)} / ${o.unit === 'mois' ? 'mois' : o.unit}${o.setup ? ` + installation ${money(o.setup)}` : ''}`
    : `${o.from ? 'à partir de ' : ''}${money(o.price)}${o.unit && o.unit !== 'forfait' ? ` / ${o.unit}` : ''}`;

/** The price list as text for the assistant's instructions. */
function catalogText(c) {
    const byKey = Object.fromEntries(c.categories.flatMap(cat => cat.items.map(o => [o.key, o])));
    const lines = [];
    for (const cat of c.categories) {
        lines.push(`${cat.name}${cat.publicFrom ? ` (affiché « à partir de ${money(cat.publicFrom)} » sur le site)` : ''} :`);
        for (const o of cat.items) lines.push(`- [${o.key}] ${o.name} : ${priceOf(o)}${o.monthly != null ? ' (mensuel)' : ''}${o.core ? ' (base de la catégorie)' : ''} — inclus : ${o.desc}${o.why ? ` — pour le client : ${o.why}` : ''}`);
    }
    const p = c.packs;
    lines.push('', `Forfaits : ${p.rule} Rabais entre ${p.minDiscount} % et ${p.maxDiscount} % de la valeur à la carte.`);
    if (p.examples.length) {
        lines.push('Forfaits de référence (prix déjà fixés par Benjamin, à reprendre tels quels) :');
        for (const e of p.examples) {
            const its = e.items.map(k => byKey[k]).filter(Boolean);
            const once = its.reduce((t, o) => t + (o.price || 0), 0), mo = its.reduce((t, o) => t + (o.monthly || 0), 0), setup = its.reduce((t, o) => t + (o.setup || 0), 0);
            const parts = [once ? `${money(e.price ?? once)} au lieu de ${money(once)}` : '', mo ? `${money(e.monthly ?? mo)} / mois au lieu de ${money(mo)}` : '', setup ? `installation ${money(e.setup ?? setup)} au lieu de ${money(setup)}` : ''].filter(Boolean);
            lines.push(`- ${e.name} [${e.items.join(', ')}] : ${parts.join(', ')}`);
        }
    }
    return lines.join('\n');
}

module.exports = { getCatalog, saveCatalog, catalogText, DEFAULT };
