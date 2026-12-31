// node --test --test-force-exit test-invoices.js  (in-memory database: never touches Firestore, Stripe or email)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { computeInvoice, splitQuote, matchClient, clientFromQuote } = require('./invoices/core');
const { createInvoices } = require('./invoices');
const { fakeDb, fakeStripe } = require('./invoices/test-fakes');

const QUEBEC = [{ name: 'TPS', rate: 5, number: 'A' }, { name: 'TVQ', rate: 9.975, number: 'B' }];
const usQuote = (over = {}) => ({
    number: 'Q-100001', status: 'Accepted', currency: 'USD', clientName: 'Pat Sample', clientCompany: 'Sample Air', clientEmail: 'Pat@Sample.test', clientPhone: '(704) 555-0100', clientCity: 'Shelby, NC 28150',
    clientLanguage: 'en', taxes: [], depositPercent: 50, taxProvince: 'EXEMPT',
    items: [{ desc: 'Website\n- pages', qty: 1, price: 3200 }, { desc: 'Landing pages', qty: 1, price: 1200 }, { desc: 'Domain', qty: 1, price: 13, monthly: true }, { desc: 'Care', qty: 1, price: 49, monthly: true }],
    acceptance: { total: 4400, selected: [] }, depositPaidAt: '2026-12-01T16:03:25.954Z', depositAmount: 2200, depositSessionId: 'cs_dep', ...over
});
const setup = (data) => {
    const db = fakeDb(data), mails = [], stripe = fakeStripe();
    return { db, mails, stripe, api: createInvoices({ db, stripe, sendMail: async m => { mails.push(m); return { success: true, id: 'm1' }; }, renderPdf: async () => Buffer.from('pdf') }) };
};

test('split: 50% USD deposit without tax, monthly services left out', () => {
    const s = splitQuote(usQuote(), 2200);
    assert.equal(s.total, 4400); assert.equal(s.deposit.total, 2200); assert.equal(s.balance.total, 2200); assert.equal(s.recurring.length, 2);
});
test('split: both halves add up to the cent, taxes included, for every amount', () => {
    for (const price of [1000, 2499, 333.33, 0.99, 5748.75]) for (const pct of [1, 30, 33.33, 50, 99]) {
        const q = { items: [{ desc: 'x', qty: 3, price }], taxes: QUEBEC };
        const full = splitQuote(q, 0), got = Math.round(full.total * pct) / 100;
        if (!(got > 0 && got < full.total)) continue;
        const s = splitQuote(q, got), c = (n) => Math.round(n * 100);
        assert.equal(c(s.deposit.total) + c(s.balance.total), c(full.total));
        assert.equal(c(s.deposit.subtotal) + s.deposit.taxes.reduce((n, t) => n + c(t), 0), c(s.deposit.total));
        assert.equal(c(s.balance.subtotal) + s.balance.taxes.reduce((n, t) => n + c(t), 0), c(s.balance.total));
        const bal = computeInvoice({ items: s.items, taxes: s.taxes, credit: s.deposit });
        assert.equal(c(bal.total), c(s.balance.total)); assert.equal(c(bal.subtotal), c(s.balance.subtotal));
    }
});
test('split: only the options the client kept; too much or nothing to invoice is refused', () => {
    const q = { items: [{ desc: 'a', qty: 1, price: 100 }, { desc: 'b', qty: 1, price: 50, optional: true }, { desc: 'c', qty: 1, price: 70, optional: true }], taxes: [], acceptance: { selected: [2] } };
    assert.equal(splitQuote(q, 0).total, 170);
    assert.throws(() => splitQuote(q, 171), /dépasse/);
    assert.throws(() => splitQuote({ items: [{ desc: 'm', qty: 1, price: 9, monthly: true }] }, 0), /aucun montant/);
});
test('client match: link, email, phone, then name only as a question', () => {
    const list = [{ id: '1', name: 'Pat Sample', email: 'x@x.test' }, { id: '2', name: 'Other', email: 'PAT@sample.test' }, { id: '3', name: 'Z', phone: '+1 704 555 0100' }];
    assert.equal(matchClient(list, { ...usQuote(), clientId: '3' }).by, 'link');
    assert.equal(matchClient(list, usQuote()).client.id, '2');
    assert.equal(matchClient(list, usQuote({ clientEmail: '' })).client.id, '3');
    assert.equal(matchClient(list, usQuote({ clientEmail: '', clientPhone: '' })).maybe[0].id, '1');
    assert.deepEqual(matchClient([], usQuote()), {});
    const c = clientFromQuote(usQuote()); assert.deepEqual([c.city, c.state, c.zip, c.defaultTaxProvince], ['Shelby', 'NC', '28150', '']);
});
test('from a quote with a paid deposit: client + paid deposit + draft balance, once', async () => {
    const { api, db } = setup({ quotes: { q1: usQuote({ convertedTo: 'gone' }) }, clients: {} });
    const a = await api.createFromQuote('q1', {}), b = await api.createFromQuote('q1', {});
    assert.equal(a.created, true); assert.equal(a.clientCreated, true); assert.equal(b.created, false);
    const inv = Object.values(db.data.invoices); assert.equal(inv.length, 2); assert.equal(Object.keys(db.data.clients).length, 1);
    const dep = db.data.invoices.q1_deposit, bal = db.data.invoices.q1_balance;
    assert.deepEqual([dep.status, dep.total, dep.currency, dep.paidAt, dep.payment.method], ['Paid', 2200, 'USD', '2026-12-01T16:03:25.954Z', 'stripe']);
    assert.deepEqual([bal.status, bal.total, bal.credit.number], ['Draft', 2200, dep.number]);
    assert.notEqual(dep.number, bal.number); assert.equal(db.data.quotes.q1.convertedTo, 'q1_balance'); assert.equal(db.data.quotes.q1.clientId, 'quote_q1');
});
test('same time clicks make one set; a deleted balance can be made again', async () => {
    const { api, db } = setup({ quotes: { q1: usQuote() }, clients: {} });
    await Promise.all([api.createFromQuote('q1'), api.createFromQuote('q1'), api.createFromQuote('q1')]);
    assert.equal(Object.keys(db.data.invoices).length, 2);
    const num = db.data.invoices.q1_deposit.number; delete db.data.invoices.q1_balance;
    const r = await api.createFromQuote('q1'); assert.equal(r.created, true);
    assert.equal(db.data.invoices.q1_balance.credit.number, num); assert.equal(db.data.invoices.q1_balance.total, 2200); assert.equal(Object.keys(db.data.clients).length, 1);
});
test('existing client is linked, never changed; same name asks first', async () => {
    const file = { name: 'Patricia', email: 'pat@sample.test', city: 'Elsewhere' };
    const x = setup({ quotes: { q1: usQuote() }, clients: { c9: { ...file } } });
    const r = await x.api.createFromQuote('q1'); assert.equal(r.clientId, 'c9'); assert.deepEqual(x.db.data.clients, { c9: file });
    const y = setup({ quotes: { q1: usQuote() }, clients: { c1: { name: 'Pat Sample' } } });
    await assert.rejects(y.api.createFromQuote('q1'), e => e.status === 409 && e.extra.maybe[0].id === 'c1');
    assert.deepEqual(y.db.data.invoices || {}, {});
    assert.equal((await y.api.createFromQuote('q1', { client: 'c1' })).clientId, 'c1');
});
test('deposit received outside Stripe, or nothing received', async () => {
    const quote = usQuote({ depositPaidAt: null, depositAmount: null, depositSessionId: null, currency: 'CAD', taxes: QUEBEC });
    const x = setup({ quotes: { q1: quote }, clients: {} });
    await x.api.createFromQuote('q1', { received: 1000, paidAt: '2026-12-10', method: 'etransfer' });
    assert.equal(x.db.data.quotes.q1.depositAmount, 1000); assert.equal(x.db.data.invoices.q1_deposit.payment.method, 'etransfer');
    assert.equal(x.db.data.invoices.q1_balance.total, 4058.9);
    const y = setup({ quotes: { q1: quote }, clients: {} });
    await y.api.createFromQuote('q1', {}); assert.equal(y.db.data.invoices.q1_full.total, 5058.9); assert.equal(y.db.data.invoices.q1_full.status, 'Draft');
});
test('payment: invoice currency and amount, one session, marked paid once', async () => {
    const { api, db, stripe, mails } = setup({ quotes: { q1: usQuote() }, clients: {} });
    await api.createFromQuote('q1'); const inv = db.data.invoices.q1_balance;
    await assert.rejects(api.pay(inv.publicToken), e => e.status === 409); // draft
    inv.status = 'Sent';
    const a = await api.pay(inv.publicToken), b = await api.pay(inv.publicToken); assert.equal(a.url, b.url);
    const s = Object.values(stripe.sessions)[0]; assert.deepEqual([s.currency, s.amount_total], ['usd', 220000]);
    await api.paid({ ...s, payment_status: 'paid', currency: 'cad' }); assert.equal(inv.status, 'Sent'); assert.ok(db.data.invoices.q1_balance.mismatchedPayment);
    const ok = { ...s, payment_status: 'paid' };
    assert.equal((await api.paid(ok)).done, true); assert.equal((await api.paid(ok)).done, false);
    assert.equal(db.data.invoices.q1_balance.status, 'Paid'); assert.equal(mails.length, 2);
    await assert.rejects(api.pay(inv.publicToken), e => e.status === 409);
});
test('changed amount closes the old payment page; manual payment closes it too', async () => {
    const { api, db, stripe } = setup({ quotes: { q1: usQuote() }, clients: {} });
    await api.createFromQuote('q1'); db.data.invoices.q1_balance.status = 'Sent'; const tk = db.data.invoices.q1_balance.publicToken;
    await api.pay(tk); db.data.invoices.q1_balance.items[1].price = 1300; await api.pay(tk);
    const [s1, s2] = Object.values(stripe.sessions); assert.equal(s1.status, 'expired'); assert.equal(s2.amount_total, 230000);
    await api.markPaid('q1_balance', { method: 'cheque', paidAt: '2026-12-20' }); assert.equal(s2.status, 'expired'); assert.equal(db.data.invoices.q1_balance.payment.amount, 2300);
});
test('send: email with PDF, status Sent; a refused email leaves the draft as it was', async () => {
    const { api, db, mails } = setup({ quotes: { q1: usQuote() }, clients: {} });
    await api.createFromQuote('q1'); await api.send('q1_balance');
    assert.equal(db.data.invoices.q1_balance.status, 'Sent'); assert.equal(mails[0].attachments.length, 1); assert.match(mails[0].details[1].value, /2,200\.00 USD/);
    const bad = createInvoices({ db, stripe: null, sendMail: async () => ({ success: false, error: 'no' }), renderPdf: async () => null });
    db.data.invoices.q1_balance.status = 'Draft'; await assert.rejects(bad.send('q1_balance'), /non envoyé/); assert.equal(db.data.invoices.q1_balance.status, 'Draft');
});
test('public view hides internal fields and unknown tokens', async () => {
    const { api, db } = setup({ quotes: { q1: usQuote() }, clients: {} });
    await api.createFromQuote('q1');
    const v = await api.publicView({ id: 'x', ...db.data.invoices.q1_deposit });
    for (const k of ['clientId', 'convertedFrom', 'publicToken', 'stripeSessionId', 'checkout']) assert.equal(k in v, false);
    assert.equal('sessionId' in v.payment, false);
    await assert.rejects(api.byToken(db.data.invoices.q1_deposit.number), e => e.status === 404);
});
test('US invoice: card only; Canadian invoice keeps the other ways to pay', async () => {
    const web = await import(pathToFileURL(path.join(__dirname, '../../invoice-doc.js')));
    const { api, db, stripe } = setup({ quotes: { q1: usQuote() }, clients: {}, settings: { sales: { paymentInfo: 'Interac : x@y.ca' } } });
    await api.createFromQuote('q1'); const inv = db.data.invoices.q1_balance; inv.status = 'Sent';
    const us = await api.publicView({ id: 'x', ...inv }), ca = await api.publicView({ id: 'x', ...inv, currency: 'CAD' });
    assert.equal(us.paymentInfo, ''); assert.match(web.renderInvoice(us), /by card/);
    assert.doesNotMatch(web.renderInvoice({ ...us, paymentInfo: 'Interac : x@y.ca' }), /Interac/); assert.match(web.renderInvoice(ca), /Interac/);
    await api.pay(inv.publicToken); assert.deepEqual(Object.values(stripe.sessions)[0].payment_method_types, ['card']);
});
test('browser and server compute the same totals', async () => {
    const web = await import(pathToFileURL(path.join(__dirname, '../../invoice-doc.js')));
    const s = splitQuote({ items: [{ desc: 'x', qty: 3, price: 333.33 }], taxes: QUEBEC }, 345.67);
    for (const inv of [{ items: s.items, taxes: s.taxes }, { items: s.items, taxes: s.taxes, credit: s.deposit }, { fixedTotals: true, items: [], subtotal: s.deposit.subtotal, total: s.deposit.total, taxes: s.taxes.map((t, i) => ({ ...t, amount: s.deposit.taxes[i] })) }, { items: [{ qty: 1.005, price: 1000.1 }], taxes: QUEBEC }])
        assert.deepEqual(web.computeInvoice(inv), computeInvoice(inv));
});
