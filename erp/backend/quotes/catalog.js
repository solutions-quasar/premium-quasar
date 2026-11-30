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
        key, name: s(o.name), desc: s(o.desc, 2000), why: s(o.why, 300),
        ...(monthly ? { monthly: n(o.monthly) } : { price: n(o.price), ...(o.yearly ? { yearly: true } : {}) }),
        unit: s(o.unit, 40) || (monthly ? 'mois' : o.yearly ? 'an' : 'forfait'),
        ...(n(o.setup) ? { setup: n(o.setup) } : {}), ...(o.from ? { from: true } : {}), ...(o.core ? { core: true } : {})
    };
}

function clean(c = {}) {
    const used = new Set();
    const cats = (Array.isArray(c.categories) && c.categories.length ? c.categories : DEFAULT.categories).slice(0, 30).map(cat => ({
        key: slug(cat.key) || slug(cat.name), name: s(cat.name, 100),
        ...(n(cat.publicFrom) ? { publicFrom: n(cat.publicFrom) } : {}),
        // publicPage: site page that shows this category's prices (makes it readable without login); note: rules for the assistant only
        ...(/^[a-z0-9-]+\.html$/.test(s(cat.publicPage, 80)) ? { publicPage: s(cat.publicPage, 80) } : {}),
        ...(s(cat.note, 1500) ? { note: s(cat.note, 1500) } : {}),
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
    ? `${o.from ? 'à partir de ' : ''}${money(o.monthly)} / ${o.unit === 'mois' ? 'mois' : o.unit}${o.setup ? ` + installation ${money(o.setup)}` : ''}`
    : `${o.from ? 'à partir de ' : ''}${money(o.price)}${o.unit && o.unit !== 'forfait' ? ` / ${o.unit}` : ''}${o.yearly && !/\ban\b/.test(o.unit) ? ' / an' : ''}`;

/** The price list as text for the assistant's instructions. */
function catalogText(c) {
    const byKey = Object.fromEntries(c.categories.flatMap(cat => cat.items.map(o => [o.key, o])));
    const lines = [];
    for (const cat of c.categories) {
        lines.push(`${cat.name}${cat.publicFrom ? ` (affiché « à partir de ${money(cat.publicFrom)} » sur le site)` : ''} :`);
        if (cat.note) lines.push(`  Règles : ${cat.note}`);
        for (const o of cat.items) lines.push(`- [${o.key}] ${o.name} : ${priceOf(o)}${o.monthly != null ? ' (mensuel)' : o.yearly ? ' (annuel)' : ''}${o.core ? ' (base de la catégorie)' : ''} — inclus : ${o.desc}${o.why ? ` — pour le client : ${o.why}` : ''}`);
    }
    const p = c.packs;
    lines.push('', `Forfaits : ${p.rule} Rabais entre ${p.minDiscount} % et ${p.maxDiscount} % de la valeur à la carte.`);
    if (p.examples.length) {
        lines.push('Forfaits de référence (prix déjà fixés par Benjamin, à reprendre tels quels) :');
        for (const e of p.examples) {
            const its = e.items.map(k => byKey[k]).filter(Boolean);
            const once = its.reduce((t, o) => t + (o.yearly ? 0 : o.price || 0), 0), mo = its.reduce((t, o) => t + (o.monthly || 0), 0), setup = its.reduce((t, o) => t + (o.setup || 0), 0);
            const parts = [once ? `${money(e.price ?? once)} au lieu de ${money(once)}` : '', mo ? `${money(e.monthly ?? mo)} / mois au lieu de ${money(mo)}` : '', setup ? `installation ${money(e.setup ?? setup)} au lieu de ${money(setup)}` : ''].filter(Boolean);
            lines.push(`- ${e.name} [${e.items.join(', ')}] : ${parts.join(', ')}`);
        }
    }
    return lines.join('\n');
}

/** Prices of one category for the public site. Only categories that have a publicPage; names and prices only. */
async function publicCategory(key) {
    const cat = (await getCatalog()).categories.find(c => c.key === slug(key) && c.publicPage);
    if (!cat) throw Object.assign(new Error('Catégorie introuvable.'), { status: 404 });
    return {
        key: cat.key, name: cat.name, ...(cat.publicFrom ? { publicFrom: cat.publicFrom } : {}),
        items: cat.items.map(o => ({ key: o.key, name: o.name, ...(o.monthly != null ? { monthly: o.monthly } : { price: o.price }), unit: o.unit, ...(o.from ? { from: true } : {}) }))
    };
}

/** Prices of the official offer for the public site (offer.js), as { key: { price | monthly, setup } }. A missing key (item removed) hides its card. */
const OFFER_KEYS = ['site_launch', 'site_service_page', 'ads_search', 'ads_search_manage', 'erp_core', 'chat_site', 'chat_site_extra', 'voice_site', 'voice_site_min', 'assist_booking', 'chat_internal', 'chat_internal_extra', 'voice_internal', 'voice_internal_min', 'host_site', 'erp_hosting', 'erp_extra_user', 'erp_extra_storage', 'erp_extra_email', 'domain', 'domain_transfer', 'mailbox', 'mailbox_migration', 'outreach_essential', 'outreach_growth', 'outreach_scale'];
async function offerPrices() {
    const items = (await getCatalog()).categories.flatMap(c => c.items);
    return Object.fromEntries(items.filter(o => OFFER_KEYS.includes(o.key) && (o.monthly ?? o.price) > 0).map(o => [o.key,
        { ...(o.monthly != null ? { monthly: o.monthly } : { price: o.price }), ...(o.setup ? { setup: o.setup } : {}) }]));
}

// USD → CAD, Bank of Canada daily rate (kept 6 hours): price of the demos made for US prospects
let FX = null;
async function usdRate() {
    if (FX && Date.now() - FX.at < 6 * 3600e3) return FX.rate;
    try {
        const r = await fetch('https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1', { signal: AbortSignal.timeout(1200) });
        const rate = Number((await r.json()).observations?.[0]?.FXUSDCAD?.v);
        if (rate > 1 && rate < 2) FX = { rate, at: Date.now() };
    } catch (_) { }
    return FX?.rate || null;
}

module.exports = { usdRate, offerPrices, getCatalog, saveCatalog, catalogText, publicCategory, DEFAULT };
