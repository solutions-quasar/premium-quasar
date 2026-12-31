/**
 * The invoice document: one drawing for the client page (invoice.html), the PDF (that page printed) and the
 * ERP editor (same drawing with editable fields). computeInvoice follows erp/backend/invoices/core.js:
 * test-invoices.js checks that both give the same amounts.
 */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (list) => r2(list.reduce((n, x) => n + num(x), 0));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const COMPANY = { name: 'Solutions Quasar Inc.', address: '131 rue Montambault', city: 'Deschambault QC, G0A 1S0', email: 'info@solutionsquasar.ca' };

export function computeInvoice(inv) {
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

export const langOf = (inv) => (inv.clientLanguage === 'en' ? 'en' : 'fr');
export const curOf = (inv) => (inv.currency === 'USD' ? 'USD' : 'CAD');
export function moneyOf(inv) {
    const en = langOf(inv) === 'en', cur = curOf(inv);
    const f = new Intl.NumberFormat(en ? (cur === 'USD' ? 'en-US' : 'en-CA') : 'fr-CA', { style: 'currency', currency: cur });
    return (n) => f.format(num(n));
}
export function dateText(iso, lang) {
    if (!iso) return '';
    const d = new Date(String(iso).length === 10 ? `${iso}T12:00:00-05:00` : iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang === 'en' ? 'en-CA' : 'fr-CA', { timeZone: 'America/Toronto', year: 'numeric', month: 'long', day: 'numeric' });
}
const WORDS = {
    fr: { invoice: 'Facture', number: 'Numéro', to: 'Facturé à', from: 'De', date: 'Date', due: 'Échéance', onReceipt: 'À la réception', quote: 'Soumission', desc: 'Description', qty: 'Qté', price: 'Prix', amount: 'Montant', subtotal: 'Sous-total', project: 'Total du projet', total: 'Total', toPay: 'Montant à payer', paidAmount: 'Montant payé', deposit: 'Acompte déjà payé', invoiceShort: 'facture', paidOn: 'Payée le', cancelled: 'Annulée', draft: 'Brouillon', how: 'Comment payer', online: 'Payez en ligne par carte sur la page de cette facture.', notes: 'Notes', rest: 'Reste à facturer sur le projet' },
    en: { invoice: 'Invoice', number: 'Number', to: 'Billed to', from: 'From', date: 'Date', due: 'Due date', onReceipt: 'On receipt', quote: 'Quote', desc: 'Description', qty: 'Qty', price: 'Price', amount: 'Amount', subtotal: 'Subtotal', project: 'Project total', total: 'Total', toPay: 'Amount due', paidAmount: 'Amount paid', deposit: 'Deposit already paid', invoiceShort: 'invoice', paidOn: 'Paid on', cancelled: 'Cancelled', draft: 'Draft', how: 'How to pay', online: 'Pay online by card on the page of this invoice.', notes: 'Notes', rest: 'Left to bill on the project' }
};
const METHODS = {
    fr: { stripe: 'par carte, en ligne', etransfer: 'par virement Interac', cheque: 'par chèque', transfer: 'par virement bancaire', cash: 'en argent comptant', card: 'par carte', other: '' },
    en: { stripe: 'by card, online', etransfer: 'by Interac e-Transfer', cheque: 'by check', transfer: 'by bank transfer', cash: 'in cash', card: 'by card', other: '' }
};
export function paidText(inv) {
    const lang = langOf(inv);
    return `${WORDS[lang].paidOn} ${dateText(inv.paidAt, lang)}${METHODS[lang][inv.payment?.method] ? ` ${METHODS[lang][inv.payment.method]}` : ''}`;
}

export const INVOICE_CSS = `
.iv{--ink:#17191d;--soft:#5b616b;--line:#dcdfe4;--gold:#a87415;--ok:#17713f;box-sizing:border-box;width:100%;max-width:816px;min-height:1056px;margin:0 auto;padding:56px;background:#fff;color:var(--ink);font:400 14px/1.5 Geist,system-ui,-apple-system,'Segoe UI',sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.iv *{box-sizing:border-box}
.iv h1,.iv h2,.iv p,.iv ul,.iv dl,.iv dd{margin:0;padding:0}
.iv h1{font-size:28px;font-weight:600;line-height:1.15;letter-spacing:-.01em}
.iv h2{font-size:13px;font-weight:600;color:var(--soft);margin-bottom:4px}
.iv .soft{color:var(--soft)}
.iv .ok{color:var(--ok);font-weight:600}
.iv-brand{display:flex;gap:12px;align-items:flex-start}
.iv-brand img{width:44px;height:44px;border-radius:8px;display:block}
.iv-brand b{font-size:16px;font-weight:600;display:block}
.iv-b{font-weight:600;display:block}
.iv-meta{display:grid;grid-template-columns:auto 1fr;gap:3px 18px}
.iv-meta dt{color:var(--soft)}
.iv-lines{width:100%;border-collapse:collapse;margin-top:36px}
.iv-lines th{font-weight:600;font-size:13px;color:var(--soft);text-align:left;padding:0 0 8px;border-bottom:1.5px solid var(--ink)}
.iv-lines td{padding:14px 0;border-bottom:1px solid var(--line);vertical-align:top}
.iv-lines tr{break-inside:avoid}
.iv-lines .n{text-align:right;white-space:nowrap;padding-left:20px;width:1%;overflow-wrap:normal}
.iv-lines .t{font-weight:600;display:block}
.iv-lines .d{color:var(--soft);font-size:13px;display:block;margin-top:2px}
.iv-lines .d ul{list-style:none}
.iv-lines .d li{padding-left:12px;position:relative}
.iv-lines .d li::before{content:"";position:absolute;left:0;top:.68em;width:4px;height:1.5px;background:var(--soft)}
.iv-foot{display:grid;grid-template-columns:1fr minmax(280px,46%);gap:40px;margin-top:20px;align-items:start}
.iv-tot{break-inside:avoid}
.iv-tot div{display:flex;justify-content:space-between;gap:20px;padding:5px 0}
.iv-tot div span:last-child{white-space:nowrap;overflow-wrap:normal}
.iv-tot .sep{border-top:1px solid var(--line);margin-top:5px;padding-top:10px}
.iv-tot .due{border-top:1.5px solid var(--ink);margin-top:8px;padding-top:12px;font-size:19px;font-weight:600}
.iv-tot small{display:block;color:var(--soft);font-size:12.5px;font-weight:400}
.iv-notes>section+section{margin-top:18px}
.iv-notes p{white-space:pre-wrap}
.iv-tax{margin-top:36px;padding-top:12px;border-top:1px solid var(--line);color:var(--soft);font-size:12.5px;display:flex;flex-wrap:wrap;gap:2px 20px}
.iv .iv-head{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;padding-bottom:28px;border-bottom:2px solid var(--gold)}
.iv .iv-title{text-align:right}
.iv .iv-info{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:28px}
/* editing */
.iv [data-e]{outline:0;border-radius:4px;box-shadow:0 0 0 1px transparent;transition:box-shadow .12s;min-width:1ch;white-space:pre-wrap;cursor:text}
.iv [data-e]:hover{box-shadow:0 0 0 3px #f1ede3}
.iv [data-e]:focus{box-shadow:0 0 0 2px var(--gold)}
.iv [data-e]:empty::before{content:attr(data-ph);color:#9aa0aa;font-weight:400}
.iv-row-tools{display:flex;gap:4px;margin-top:6px}
.iv-row-tools button,.iv-add{font:inherit;font-size:12.5px;border:1px solid var(--line);background:#fff;color:var(--soft);border-radius:6px;padding:4px 10px;cursor:pointer}
.iv-row-tools button:hover,.iv-add:hover{border-color:var(--gold);color:var(--ink)}
.iv-row-tools button:disabled{opacity:.4;cursor:default}
.iv-add{margin-top:12px;padding:7px 14px}
@media screen and (max-width:640px){
.iv{padding:24px 18px;min-height:0}
.iv-info{grid-template-columns:1fr;gap:20px}
.iv .iv-head{flex-wrap:wrap;gap:18px}.iv .iv-title{text-align:left;width:100%}
.iv-foot{grid-template-columns:1fr;gap:28px}.iv-tot{order:-1}
.iv-lines thead{display:none}.iv-lines tbody tr{display:grid;grid-template-columns:auto auto 1fr;border-bottom:1px solid var(--line);padding:14px 0}
.iv-lines td{border:0;padding:0}.iv-lines td:first-child{grid-column:1/-1;margin-bottom:6px}.iv-lines .n{padding:0;width:auto;text-align:left}.iv-lines .n.q::after{content:"×";margin:0 6px;color:var(--soft)}.iv-lines .n:last-child{text-align:right;font-weight:600}
.iv-lines tbody tr:first-child{border-top:1.5px solid var(--ink)}
}
@media print{.iv{max-width:none;min-height:0;padding:0}}
@page{size:letter;margin:15mm}
`;

/** inv: the saved invoice. opts: { edit (fields can be typed in), logo } */
export function renderInvoice(inv, { edit = false, logo = '/logo_google_120.png' } = {}) {
    const lang = langOf(inv), W = WORDS[lang], money = moneyOf(inv), t = computeInvoice(inv);
    const isPaid = inv.status === 'Paid';
    const f = (key, value, ph = '', cls = '') => edit
        ? `<span class="${cls}" contenteditable="plaintext-only" role="textbox" aria-label="${esc(ph || key)}" data-e="${key}" data-ph="${esc(ph)}" style="display:block">${esc(value)}</span>`
        : value ? `<span class="${cls}" style="display:block">${esc(value)}</span>` : '';
    const P = lang === 'en' ? { name: 'Contact name', company: 'Company', address: 'Address', city: 'City, state, zip', email: 'Email', phone: 'Phone', title: 'Line title', details: 'Details', notes: 'Note to the client' } : { name: 'Nom du contact', company: 'Entreprise', address: 'Adresse', city: 'Ville, province, code postal', email: 'Courriel', phone: 'Téléphone', title: 'Titre de la ligne', details: 'Détails', notes: 'Note au client' };

    const title = `<h1>${W.invoice}</h1>`;
    const status = isPaid ? `<p class="ok">${esc(paidText(inv))}</p>` : inv.status === 'Cancelled' ? `<p class="soft">${W.cancelled}</p>` : inv.status === 'Draft' || !inv.status ? `<p class="soft">${W.draft}</p>` : '';
    const brand = `<div class="iv-brand"><img src="${esc(logo)}" alt=""><div><b>${COMPANY.name}</b><span class="soft">${COMPANY.address}<br>${COMPANY.city}<br>${COMPANY.email}</span></div></div>`;
    const party = `<section class="iv-party"><h2>${W.to}</h2>${f('clientCompany', inv.clientCompany, P.company, 'iv-b')}${edit || inv.clientName !== inv.clientCompany ? f('clientName', inv.clientName, P.name, inv.clientCompany ? '' : 'iv-b') : ''}<div class="soft">${f('clientAddress', inv.clientAddress, P.address)}${f('clientCity', inv.clientCity, P.city)}${f('clientEmail', inv.clientEmail, P.email)}${f('clientPhone', inv.clientPhone, P.phone)}</div></section>`;
    const meta = `<dl class="iv-meta"><dt>${W.number}</dt><dd>${esc(inv.number)}</dd><dt>${W.date}</dt><dd>${esc(dateText(inv.issuedAt || (isPaid && inv.paidAt) || inv.createdAt, lang))}</dd>${isPaid ? '' : `<dt>${W.due}</dt><dd>${inv.dueDate ? esc(dateText(inv.dueDate, lang)) : W.onReceipt}</dd>`}${inv.quoteNumber ? `<dt>${W.quote}</dt><dd>${esc(inv.quoteNumber)}</dd>` : ''}</dl>`;

    const items = inv.items || [];
    const details = (text) => {
        let html = '', list = [];
        const flush = () => { if (list.length) html += `<ul>${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`; list = []; };
        for (const l of text.split('\n')) { const m = l.match(/^\s*[-•]\s+(.*)$/); if (m) list.push(m[1]); else { flush(); if (l.trim()) html += `<div>${esc(l)}</div>`; } }
        flush(); return html;
    };
    const row = (it, i) => {
        const [head, ...rest] = String(it.desc || '').split('\n');
        const more = [rest.join('\n'), it.notes || ''].filter(Boolean).join('\n');
        const cell = (k, v) => edit ? `<span contenteditable="plaintext-only" inputmode="decimal" role="textbox" data-e="items.${i}.${k}" data-ph="0" aria-label="${k === 'qty' ? W.qty : W.price}">${esc(num(v))}</span>` : k === 'qty' ? esc(num(v).toLocaleString(lang === 'en' ? 'en-CA' : 'fr-CA')) : esc(money(v));
        return `<tr><td>${edit ? f(`items.${i}.title`, head, P.title, 't') + f(`items.${i}.details`, more, P.details, 'd') : `<span class="t">${esc(head)}</span>${more ? `<div class="d">${details(more)}</div>` : ''}`}
            ${edit ? `<div class="iv-row-tools"><button data-row="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="${lang === 'en' ? 'Move up' : 'Monter'}">↑</button><button data-row="down" data-i="${i}" ${i < items.length - 1 ? '' : 'disabled'} aria-label="${lang === 'en' ? 'Move down' : 'Descendre'}">↓</button><button data-row="del" data-i="${i}">${lang === 'en' ? 'Remove' : 'Retirer'}</button></div>` : ''}</td>
            <td class="n q">${cell('qty', it.qty)}</td><td class="n">${cell('price', it.price)}</td><td class="n" data-line="${i}">${esc(money(r2(num(it.qty) * num(it.price))))}</td></tr>`;
    };
    const lines = `<table class="iv-lines"><thead><tr><th>${W.desc}</th><th class="n">${W.qty}</th><th class="n">${W.price}</th><th class="n">${W.amount}</th></tr></thead><tbody>${items.map(row).join('')}</tbody></table>${edit ? `<button class="iv-add" data-row="add">${lang === 'en' ? 'Add a line' : 'Ajouter une ligne'}</button>` : ''}`;
    // US clients (invoiced in USD) pay by card only: Interac or a Canadian check is no use to them
    const how = isPaid ? '' : curOf(inv) === 'USD' ? W.online : inv.paymentInfo ? `${W.online}\n${inv.paymentInfo}` : '';
    const notes = `<div class="iv-notes">${how ? `<section><h2>${W.how}</h2><p>${esc(how)}</p></section>` : ''}${edit || inv.notes ? `<section><h2>${W.notes}</h2>${edit ? f('notes', inv.notes, P.notes) : `<p>${esc(inv.notes)}</p>`}</section>` : ''}</div>`;
    const foot = `<div class="iv-foot">${notes}<div class="iv-tot">${totalsHtml(inv)}</div></div>`;
    const taxIds = (inv.taxes || []).filter(x => x.number).map(x => `<span>${esc(x.name)} ${esc(x.number)}</span>`).join('');
    const tax = taxIds ? `<div class="iv-tax">${taxIds}</div>` : '';

    return `<article class="iv" lang="${lang}"><div class="iv-head">${brand}<div class="iv-title">${title}${status}</div></div><div class="iv-info">${party}${meta}</div>${lines}${foot}${tax}</article>`;
}

/** Totals block alone: the editor refreshes it while typing, without losing the cursor. */
export function totalsHtml(inv) {
    const lang = langOf(inv), W = WORDS[lang], money = moneyOf(inv), t = computeInvoice(inv), isPaid = inv.status === 'Paid';
    const rate = (r) => `${String(num(r)).replace('.', lang === 'en' ? '.' : ',')}${lang === 'en' ? '' : '\u00a0'}%`;
    const row = (a, b, cls = '') => `<div class="${cls}"><span>${a}</span><span>${esc(b)}</span></div>`;
    const noTax = !t.gross.taxes.length; // subtotal = total: one line is enough
    return `${noTax ? '' : row(W.subtotal, money(t.gross.subtotal))}
        ${t.gross.taxes.map(x => row(`${esc(x.name)} (${rate(x.rate)})`, money(x.amount))).join('')}
        ${t.credit ? row(W.project, money(t.gross.total), noTax ? '' : 'sep') + row(`${W.deposit}<small>${esc(dateText(t.credit.paidAt, lang))}, ${W.invoiceShort} ${esc(t.credit.number)}</small>`, `−${money(t.credit.total)}`) : ''}
        ${row(`${isPaid ? W.paidAmount : W.toPay} (${curOf(inv)})`, money(t.total), 'due')}
        ${inv.kind === 'deposit' && num(inv.projectTotal) > t.total ? row(W.rest, money(r2(num(inv.projectTotal) - t.total)), 'soft') : ''}`;
}
