/**
 * Sales taxes on subscriptions, decided by the ERP (not Stripe Tax).
 *
 * Rates: the ERP tax rules (Sales › Settings › Tax rules) = settings/sales.taxRules
 *        [{ province: 'QC', taxes: [{ name: 'TPS', rate: 5, number: '…' }, { name: 'TVQ', rate: 9.975, number: '…' }] }, …]
 * Which rule applies to a project, first match wins:
 *   1. ai_projects/{id}.taxProvince : a rule's province, or 'EXEMPT' (client outside Canada, e.g. USA: no tax)
 *   2. the CRM client's defaultTaxProvince (clients/{clientId})
 *   3. the rule named "Default" / "Standard", if any
 *   none → no tax, and the ERP shows a warning to staff.
 * Stripe only applies the rates: each (province, name, rate) gets a fixed Stripe Tax Rate, created once
 * and cached in billing_settings/catalog.{stripe|stripeTest}.taxRates.
 */
const { db } = require('../firebase-admin');

const EXEMPT = 'EXEMPT';
const CA_PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];
const isDefaultRule = (r) => /^(default|standard)$/i.test(String(r.province || '').trim());

async function rules() {
    const snap = await db.collection('settings').doc('sales').get().catch(() => null);
    const list = (snap?.exists ? snap.data().taxRules : null) || [];
    return list
        .filter(r => r && r.province)
        .map(r => ({
            province: String(r.province).trim(),
            taxes: (r.taxes || []).map(t => ({ name: String(t.name || '').trim(), rate: Number(t.rate) || 0, number: String(t.number || '').trim() })).filter(t => t.name && t.rate > 0)
        }));
}

/**
 * Taxes that apply to a project.
 * @returns {{ province: string|null, source: 'project'|'client'|'default'|null, exempt: boolean,
 *            taxes: {name, rate, number}[], percent: number, label: string }}
 */
async function forProject(project, allRules = null) {
    const list = allRules || await rules();
    const find = (p) => list.find(r => r.province.toLowerCase() === String(p || '').trim().toLowerCase());
    const out = (province, source, rule) => {
        const taxes = rule ? rule.taxes : [];
        return {
            province, source, exempt: province === EXEMPT, taxes,
            percent: Math.round(taxes.reduce((n, t) => n + t.rate, 0) * 1000) / 1000,
            label: taxes.map(t => t.name).join(' + ')
        };
    };
    if (project.taxProvince === EXEMPT) return out(EXEMPT, 'project', null);
    if (project.taxProvince && find(project.taxProvince)) return out(find(project.taxProvince).province, 'project', find(project.taxProvince));
    if (project.clientId) {
        const c = await db.collection('clients').doc(project.clientId).get().catch(() => null);
        const p = c?.exists ? c.data().defaultTaxProvince : null;
        if (p && find(p)) return out(find(p).province, 'client', find(p));
    }
    const def = list.find(isDefaultRule);
    if (def) return out(def.province, 'default', def);
    return out(null, null, null);
}

const taxType = (name) => {
    const n = name.toLowerCase();
    if (/tvh|hst/.test(n)) return 'hst';
    if (/tvq|qst/.test(n)) return 'qst';
    if (/tps|gst/.test(n)) return 'gst';
    if (/rst/.test(n)) return 'rst';
    if (/tvp|pst/.test(n)) return 'pst';
    return 'sales_tax';
};

/**
 * Stripe Tax Rate ids for these taxes (created on first use, then reused).
 * Stripe tax rates are immutable: a changed rate or name gets a new one.
 */
async function stripeRateIds({ stripe, catalogRef, stripeField, cached = {} }, tax) {
    if (!tax.taxes.length) return [];
    const cache = { ...cached };
    const ids = [];
    let changed = false;
    for (const t of tax.taxes) {
        const key = `${tax.province}|${t.name}|${t.rate}`.replace(/[.~*/[\]]/g, '_');
        if (!cache[key]) {
            const prov = String(tax.province).toUpperCase();
            const rate = await stripe.taxRates.create({
                display_name: t.name.slice(0, 50),
                percentage: t.rate,
                inclusive: false,
                tax_type: taxType(t.name),
                ...(CA_PROVINCES.includes(prov) ? { country: 'CA', state: prov } : {}),
                jurisdiction: tax.province.slice(0, 50),
                ...(t.number ? { description: `${t.name} ${t.number}`.slice(0, 200) } : {}),
                metadata: { source: 'quasar_erp_tax_rules', province: tax.province }
            });
            cache[key] = rate.id;
            changed = true;
        }
        ids.push(cache[key]);
    }
    if (changed) await catalogRef.set({ [stripeField]: { taxRates: cache } }, { merge: true });
    return ids;
}

/** What the portal / proposal page shows (no tax numbers needed there). */
const publicTax = (mode, tax) => mode !== 'erp'
    ? { mode }
    : { mode, province: tax.province, exempt: tax.exempt, taxes: tax.taxes.map(({ name, rate }) => ({ name, rate })), percent: tax.percent, label: tax.label };

module.exports = { EXEMPT, rules, forProject, stripeRateIds, publicTax };
