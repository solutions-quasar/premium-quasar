/**
 * Invoices: pure rules (no Firebase, no network), tested in test-invoices.js.
 *
 * An invoice is a list of lines + taxes, minus an optional credit (the deposit already invoiced):
 *   items [{desc, qty, price}], taxes [{name, rate, number}], credit { invoiceId, number, paidAt, subtotal, taxes[amounts], total }
 *   subtotal / total stored on the document = what THIS invoice bills (after the credit), so sums never count twice.
 * A deposit invoice has fixedTotals: true: its amounts come from the split (to the cent), not from rate × line.
 * The browser has the same computation in /invoice-doc.js (computeInvoice): the test compares both.
 */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const str = (v, max = 4000) => String(v ?? '').trim().slice(0, max);
const sum = (list) => r2(list.reduce((n, x) => n + num(x), 0));
const curOf = (d) => (d?.currency === 'USD' ? 'USD' : 'CAD');

function computeInvoice(inv) {
    const taxes = (inv.taxes || []).filter(t => num(t.rate) > 0 || num(t.amount) > 0);
    const credit = inv.credit && num(inv.credit.total) > 0 ? inv.credit : null;
    if (inv.fixedTotals) {
        const t = taxes.map(x => ({ ...x, amount: r2(num(x.amount)) }));
        return { gross: { subtotal: r2(num(inv.subtotal)), taxes: t, total: r2(num(inv.total)) }, credit: null, subtotal: r2(num(inv.subtotal)), taxes: t, total: r2(num(inv.total)) };
    }
    const subtotal = sum((inv.items || []).filter(i => !i.optional).map(i => r2(num(i.qty) * num(i.price))));
    const gTaxes = taxes.map(x => ({ ...x, amount: r2(subtotal * num(x.rate) / 100) }));
    const total = r2(subtotal + sum(gTaxes.map(t => t.amount)));
    const gross = { subtotal, taxes: gTaxes, total };
    if (!credit) return { gross, credit: null, subtotal, taxes: gTaxes, total };
    return {
        gross, credit,
        subtotal: r2(subtotal - num(credit.subtotal)),
        taxes: gTaxes.map((t, i) => ({ ...t, amount: r2(t.amount - num((credit.taxes || [])[i])) })),
        total: r2(total - num(credit.total))
    };
}

/** Lines the client accepted for the project: options kept only, monthly and yearly services apart. */
function linesOf(quote) {
    const keep = new Set(quote.acceptance?.selected || []);
    const kept = (quote.items || []).filter((it, i) => !it.optional || keep.has(i));
    const line = (it) => ({ desc: str(it.desc), qty: num(it.qty), price: num(it.price), ...(it.notes ? { notes: str(it.notes) } : {}) });
    return {
        project: kept.filter(it => !it.monthly && !it.yearly).map(line),
        recurring: kept.filter(it => it.monthly || it.yearly).map(it => ({ ...line(it), every: it.monthly ? 'month' : 'year' }))
    };
}

/**
 * What to invoice for a quote when `received` (taxes included) was already paid.
 * received 0 → one full invoice to pay; received = total → one full invoice, paid; otherwise deposit (paid) + balance.
 */
function splitQuote(quote, received = 0) {
    const { project, recurring } = linesOf(quote);
    if (!project.length) throw new Error('Cette soumission ne contient aucun montant de projet à facturer.');
    const taxes = (quote.taxes || []).filter(t => num(t.rate) > 0).map(t => ({ name: str(t.name, 40), rate: num(t.rate), ...(t.number ? { number: str(t.number, 60) } : {}) }));
    const full = computeInvoice({ items: project, taxes });
    if (!(full.total > 0)) throw new Error('Le total du projet est à zéro.');
    const paid = r2(num(received));
    if (paid < 0) throw new Error('Le montant reçu ne peut pas être négatif.');
    if (paid > full.total) throw new Error('Le montant reçu dépasse le total du projet.');
    const base = { items: project, taxes, total: full.total, subtotal: full.subtotal, recurring, taxAmounts: full.taxes.map(t => t.amount) };
    if (paid === 0 || paid === full.total) return { ...base, mode: 'full', paid: paid > 0, received: paid, deposit: null, balance: null };
    // The payment covers price and taxes in the same proportion; the balance takes the exact remainder
    const depTaxes = full.taxes.map(t => r2(t.amount * paid / full.total));
    const deposit = { subtotal: r2(paid - sum(depTaxes)), taxes: depTaxes, total: paid };
    return {
        ...base, mode: 'split', paid: false, received: paid, deposit,
        balance: { subtotal: r2(full.subtotal - deposit.subtotal), taxes: full.taxes.map((t, i) => r2(t.amount - depTaxes[i])), total: r2(full.total - paid) }
    };
}

// ---------- Client matching ----------

const emailKey = (v) => str(v, 200).toLowerCase();
const phoneKey = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const nameKey = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** → { client, by: 'link' | 'email' | 'phone' } sure match, { maybe: [clients] } same name only, or {} */
function matchClient(clients, quote) {
    const linked = quote.clientId && clients.find(c => c.id === quote.clientId);
    if (linked) return { client: linked, by: 'link' };
    const names = [quote.clientName, quote.clientCompany].map(nameKey).filter(Boolean);
    const sameName = (c) => [c.name, c.company].map(nameKey).some(n => n && names.includes(n));
    for (const [by, key, value] of [['email', c => emailKey(c.email), emailKey(quote.clientEmail)], ['phone', c => phoneKey(c.phone), phoneKey(quote.clientPhone)]]) {
        const found = value ? clients.filter(c => key(c) === value) : [];
        if (found.length) return { client: found.find(sameName) || found[0], by };
    }
    const maybe = clients.filter(sameName).slice(0, 5);
    return maybe.length ? { maybe } : {};
}

/** A new client file from the quote's details. "Shelby, NC 28150" → city, state, zip when it reads that way. */
function clientFromQuote(quote) {
    const place = str(quote.clientCity, 200);
    const m = place.match(/^(.+?),\s*([A-Za-z]{2})(?:\s+([A-Za-z0-9][A-Za-z0-9 -]{3,9}))?$/);
    const prov = str(quote.taxProvince, 20);
    return {
        name: str(quote.clientName, 200) || str(quote.clientCompany, 200), company: str(quote.clientCompany, 200),
        email: str(quote.clientEmail, 200), phone: str(quote.clientPhone, 60), address: str(quote.clientAddress, 300),
        city: m ? m[1].trim() : place, state: m ? m[2].toUpperCase() : '', zip: m?.[3]?.trim() || '',
        status: 'Active', preferredLanguage: quote.clientLanguage === 'en' ? 'en' : 'fr', currency: curOf(quote),
        defaultTaxProvince: prov && prov !== 'EXEMPT' ? prov : ''
    };
}

module.exports = { computeInvoice, linesOf, splitQuote, matchClient, clientFromQuote, curOf, num, r2, str };
