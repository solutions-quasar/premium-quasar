/**
 * Invoices: created from an accepted quote (deposit already paid + balance), client file found or created,
 * public invoice page (/i/:token) with online payment, PDF and email.
 *
 * Staff routes (Bearer token):
 *   GET  /api/invoices/from-quote/:quoteId    what would be invoiced, the client found, invoices that already exist
 *   POST /api/invoices/from-quote/:quoteId    { received?, paidAt?, method?, client? } creates everything in one transaction
 *   POST /api/invoices/:id/link               public link of the invoice
 *   POST /api/invoices/:id/send               { cc? } emails the link (+ PDF) to the client
 *   POST /api/invoices/:id/paid               { paidAt, method } payment received outside Stripe
 * Public routes (unguessable token, never the invoice number):
 *   GET  /api/invoices/public/:token
 *   GET  /api/invoices/public/:token/pdf
 *   POST /api/invoices/public/:token/pay      Stripe Checkout for the amount and currency of the invoice
 */
const express = require('express');
const crypto = require('crypto');
const { computeInvoice, splitQuote, matchClient, clientFromQuote, curOf, num, r2, str } = require('./core');

const PUBLIC_BASE = process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca';
const T = (lang, fr, en) => (lang === 'en' ? en : fr);
const langOf = (d) => (d.clientLanguage === 'en' ? 'en' : 'fr');
const nowIso = () => new Date().toISOString();
const fail = (message, status = 400, extra = {}) => Object.assign(new Error(message), { status, extra });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, lang, cur) => new Intl.NumberFormat(lang === 'en' ? (cur === 'USD' ? 'en-US' : 'en-CA') : 'fr-CA', { style: 'currency', currency: cur }).format(num(n));
const METHODS = ['stripe', 'etransfer', 'cheque', 'transfer', 'cash', 'card', 'other'];
const EMAIL_RE = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;
// A plain date (2026-12-10) means that day in Quebec, not midnight UTC (the evening before)
const dayOf = (v) => { const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00-05:00` : v); if (Number.isNaN(d.getTime())) throw fail('Date de paiement invalide.'); return d; };
const newToken = () => crypto.randomBytes(18).toString('hex');

/** deps are injected so the tests run on an in-memory database, without Stripe nor email. */
function createInvoices({ db, stripe = null, sendMail, renderPdf }) {
    const invoices = () => db.collection('invoices');
    const clientsRef = () => db.collection('clients');
    const idsOf = (quoteId) => ({ deposit: `${quoteId}_deposit`, balance: `${quoteId}_balance`, full: `${quoteId}_full` });
    const brief = (id, d) => ({ id, kind: d.kind || 'full', number: d.number || '', status: d.status || 'Draft', total: num(d.total), currency: curOf(d), paidAt: d.paidAt || null });

    /** Invoices of a quote that exist now (fixed ids, plus the one made by the old conversion). */
    async function existing(get, quoteId, quote) {
        const ids = [...new Set([...Object.values(idsOf(quoteId)), ...(quote.convertedTo ? [quote.convertedTo] : [])])];
        const snaps = await Promise.all(ids.map(id => get(invoices().doc(id))));
        return snaps.filter(s => s.exists).map(s => ({ id: s.id, ...s.data() }));
    }

    async function preview(quoteId, received) {
        const ref = db.collection('quotes').doc(quoteId);
        const snap = await ref.get();
        if (!snap.exists) throw fail('Soumission introuvable.', 404);
        const quote = { id: quoteId, ...snap.data() };
        const made = await existing(r => r.get(), quoteId, quote);
        const all = (await clientsRef().get()).docs.map(d => ({ id: d.id, ...d.data() }));
        const m = matchClient(all, quote);
        const card = (c) => ({ id: c.id, name: c.name || '', company: c.company || '', email: c.email || '' });
        const paid = quote.depositPaidAt ? num(quote.depositAmount) : num(received);
        const split = splitQuote(quote, paid);
        const signed = quote.acceptance ? num(quote.acceptance.total) : null;
        return {
            currency: curOf(quote), number: quote.number || '', total: split.total, received: split.received,
            depositPaidAt: quote.depositPaidAt || null, depositMethod: quote.depositSessionId ? 'stripe' : quote.depositMethod || null,
            suggestedDeposit: r2(split.total * num(quote.depositPercent) / 100),
            balance: split.balance?.total ?? (split.paid ? 0 : split.total),
            changedSinceSigned: signed !== null && Math.abs(signed - split.total) >= 0.01 ? signed : null,
            recurring: split.recurring.map(i => ({ title: i.desc.split('\n')[0], amount: r2(i.qty * i.price), every: i.every })),
            client: m.client ? { ...card(m.client), by: m.by } : null, maybe: (m.maybe || []).map(card),
            newClient: clientFromQuote(quote),
            invoices: made.map(d => brief(d.id, d))
        };
    }

    async function createFromQuote(quoteId, { received, paidAt, method, client: choice } = {}) {
        const quoteRef = db.collection('quotes').doc(quoteId);
        // Numbers: picked before the transaction, same INV-###### form as before
        const base = Date.now();
        const numbers = [];
        for (let k = 0; numbers.length < 2 && k < 50; k++) {
            const n = `INV-${String(base + k).slice(-6)}`;
            if ((await invoices().where('number', '==', n).limit(1).get()).empty) numbers.push(n);
        }
        if (numbers.length < 2) throw fail('Aucun numéro de facture libre, réessayez.');

        return db.runTransaction(async (tx) => {
            const snap = await tx.get(quoteRef);
            if (!snap.exists) throw fail('Soumission introuvable.', 404);
            const quote = { id: quoteId, ...snap.data() };
            const made = await existing(r => tx.get(r), quoteId, quote);
            // One full invoice, or both halves: nothing left to make (second click, other tab…)
            const kinds = new Set(made.map(d => d.kind || 'full'));
            if (kinds.has('full') || (kinds.has('deposit') && kinds.has('balance'))) return { created: false, clientId: quote.clientId || null, invoices: made.map(d => brief(d.id, d)) };

            // The amount paid online is a fact; outside Stripe it is what the team typed (or the half already invoiced)
            const oldDeposit = made.find(d => d.kind === 'deposit'), oldBalance = made.find(d => d.kind === 'balance');
            const got = oldDeposit ? num(oldDeposit.total) : oldBalance ? num(oldBalance.credit?.total) : quote.depositPaidAt ? num(quote.depositAmount) : r2(num(received));
            const split = splitQuote(quote, got);
            const when = oldDeposit?.paidAt || quote.depositPaidAt || (paidAt ? dayOf(paidAt).toISOString() : nowIso());
            if (Date.parse(when) > Date.now() + 86400e3) throw fail('La date du paiement est dans le futur.');
            const how = oldDeposit?.payment?.method || (quote.depositSessionId ? 'stripe' : quote.depositMethod || (METHODS.includes(method) ? method : 'other'));

            // Client: all reads before any write
            const list = (await tx.get(clientsRef())).docs.map(d => ({ id: d.id, ...d.data() }));
            const m = matchClient(list, quote);
            let clientId = m.client?.id || null, clientCreated = false;
            if (!clientId && choice && choice !== 'new') {
                if (!list.some(c => c.id === choice)) throw fail('Client introuvable.');
                clientId = choice;
            }
            if (!clientId && m.maybe && choice !== 'new') throw fail('Un client porte déjà ce nom : est-ce la même personne ?', 409, { maybe: m.maybe.map(c => ({ id: c.id, name: c.name || '', company: c.company || '', email: c.email || '' })) });
            const at = nowIso();
            if (!clientId) {
                const fresh = clientFromQuote(quote);
                if (!fresh.name) throw fail('Ajoutez le nom du client dans la soumission.');
                clientId = `quote_${quoteId}`; // fixed id: two clicks can never make two files
                tx.set(clientsRef().doc(clientId), { ...fresh, source: 'quote', sourceQuoteId: quoteId, createdAt: at });
                clientCreated = true;
            }

            const common = {
                clientId, clientName: quote.clientName || '', clientCompany: quote.clientCompany || '', clientEmail: str(quote.clientEmail, 200), clientPhone: quote.clientPhone || '',
                clientAddress: quote.clientAddress || '', clientCity: quote.clientCity || '', clientLanguage: langOf(quote), currency: curOf(quote), taxProvince: quote.taxProvince || '',
                convertedFrom: quoteId, quoteNumber: quote.number || '', notes: '', createdAt: at, updatedAt: at
            };
            const payment = { method: how, at: when, amount: split.received, ...(how === 'stripe' && quote.depositSessionId ? { sessionId: quote.depositSessionId } : {}) };
            const ids = idsOf(quoteId), out = [...made];
            const put = (id, d) => { const full = { ...common, ...d, publicToken: newToken() }; tx.set(invoices().doc(id), full); out.push({ id, ...full }); };

            if (split.mode === 'full') {
                put(ids.full, { kind: 'full', number: numbers[0], items: split.items, taxes: split.taxes, subtotal: split.subtotal, total: split.total, status: split.paid ? 'Paid' : 'Draft', ...(split.paid ? { paidAt: when, payment } : {}) });
            } else {
                const lang = langOf(quote);
                const pct = r2(split.received / split.total * 100);
                const depositNumber = oldDeposit?.number || (oldBalance?.credit?.number) || numbers[0];
                if (!oldDeposit) put(ids.deposit, {
                    kind: 'deposit', number: depositNumber, fixedTotals: true, projectTotal: split.total,
                    items: [{ desc: `${T(lang, `Acompte de ${String(pct).replace('.', ',')} %, soumission ${quote.number || ''}`, `${pct}% deposit, quote ${quote.number || ''}`)}\n${split.items.map(i => `- ${i.desc.split('\n')[0]}`).join('\n')}`, qty: 1, price: split.deposit.subtotal }],
                    taxes: split.taxes.map((t, i) => ({ ...t, amount: split.deposit.taxes[i] })), subtotal: split.deposit.subtotal, total: split.deposit.total,
                    status: 'Paid', paidAt: when, payment
                });
                if (!oldBalance) put(ids.balance, {
                    kind: 'balance', number: numbers[1], items: split.items, taxes: split.taxes, subtotal: split.balance.subtotal, total: split.balance.total, status: 'Draft',
                    credit: { invoiceId: ids.deposit, number: depositNumber, paidAt: when, ...split.deposit }
                });
            }
            tx.set(quoteRef, {
                clientId, convertedTo: split.mode === 'full' ? ids.full : ids.balance, updatedAt: at,
                ...(quote.status === 'Accepted' || quote.status === 'Paid' ? {} : { status: 'Accepted' }),
                ...(split.received > 0 && !quote.depositPaidAt ? { depositPaidAt: when, depositAmount: split.received, depositMethod: how } : {})
            }, { merge: true });
            return { created: true, clientId, clientCreated, invoices: out.map(d => brief(d.id, d)) };
        });
    }

    // ---------- Public page ----------

    async function byToken(token) {
        const raw = String(token || '').toLowerCase();
        if (!/^[a-f0-9]{36}$/.test(raw)) throw fail('Facture introuvable.', 404);
        const snap = await invoices().where('publicToken', '==', raw).limit(1).get();
        if (snap.empty) throw fail('Facture introuvable.', 404);
        return { ref: snap.docs[0].ref, inv: { id: snap.docs[0].id, ...snap.docs[0].data() } };
    }
    const salesSettings = async () => (await db.collection('settings').doc('sales').get()).data() || {};

    /** Only what is printed on the invoice; the page computes the totals with the shared module. */
    async function publicView(inv) {
        const s = await salesSettings();
        const pick = {};
        for (const k of ['kind', 'number', 'status', 'currency', 'clientLanguage', 'clientName', 'clientCompany', 'clientAddress', 'clientCity', 'clientEmail', 'clientPhone', 'items', 'taxes', 'credit', 'fixedTotals', 'subtotal', 'total', 'projectTotal', 'quoteNumber', 'notes', 'createdAt', 'issuedAt', 'dueDate', 'paidAt']) if (inv[k] !== undefined) pick[k] = inv[k];
        if (inv.payment) pick.payment = { method: inv.payment.method, at: inv.payment.at, amount: inv.payment.amount };
        return { ...pick, currency: curOf(inv), paymentInfo: curOf(inv) === 'USD' ? '' : str(s.paymentInfo, 1000), canPay: !!stripe && inv.status !== 'Paid' && inv.status !== 'Draft' && inv.status !== 'Cancelled' && computeInvoice(inv).total >= 0.5 };
    }

    async function pay(token) {
        const { ref, inv } = await byToken(token);
        const lang = langOf(inv), cur = curOf(inv);
        if (inv.status === 'Paid') throw fail(T(lang, 'Cette facture est déjà payée.', 'This invoice is already paid.'), 409);
        if (['Draft', 'Cancelled'].includes(inv.status || 'Draft')) throw fail(T(lang, 'Cette facture ne peut pas être payée pour l\'instant.', 'This invoice cannot be paid right now.'), 409);
        if (!stripe) throw fail(T(lang, 'Le paiement en ligne est indisponible. Écrivez-nous.', 'Online payment is unavailable. Please write to us.'), 503);
        const amount = Math.round(computeInvoice(inv).total * 100);
        if (amount < 50) throw fail(T(lang, 'Montant trop petit pour un paiement en ligne.', 'Amount too small for an online payment.'));
        // One live payment page per invoice: reuse it, or close it when the amount changed
        if (inv.checkout?.id) {
            const old = await stripe.checkout.sessions.retrieve(inv.checkout.id).catch(() => null);
            if (old?.status === 'complete') { await paid(old); throw fail(T(lang, 'Cette facture est déjà payée.', 'This invoice is already paid.'), 409); }
            if (old?.status === 'open') {
                if (old.amount_total === amount && old.currency === cur.toLowerCase() && old.url) return { url: old.url };
                await stripe.checkout.sessions.expire(old.id);
            }
        }
        const back = `${PUBLIC_BASE}/i/${inv.publicToken}`;
        const session = await stripe.checkout.sessions.create({
            mode: 'payment', locale: lang,
            ...(cur === 'USD' ? { payment_method_types: ['card'] } : {}), // US clients pay by card
            ...(EMAIL_RE.test(inv.clientEmail || '') ? { customer_email: inv.clientEmail } : {}),
            line_items: [{ quantity: 1, price_data: { currency: cur.toLowerCase(), unit_amount: amount, product_data: { name: `${T(lang, 'Facture', 'Invoice')} ${inv.number || ''} · Solutions Quasar Inc.` } } }],
            metadata: { type: 'invoice_payment', invoiceId: inv.id },
            success_url: `${back}?paid=1`, cancel_url: back
        });
        await ref.set({ checkout: { id: session.id, at: nowIso() } }, { merge: true });
        return { url: session.url };
    }

    /** Stripe webhook (checkout.session.completed with metadata.invoiceId). Safe to receive twice. */
    async function paid(session) {
        const id = session.metadata?.invoiceId;
        if (!id || (session.payment_status && session.payment_status !== 'paid')) return { done: false };
        const ref = invoices().doc(id);
        const res = await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) return { done: false, problem: 'facture introuvable' };
            const inv = snap.data();
            if (inv.stripeSessionId === session.id) return { done: false };
            const amount = num(session.amount_total) / 100, cur = String(session.currency || '').toUpperCase();
            const payment = { method: 'stripe', at: nowIso(), amount, currency: cur, sessionId: session.id };
            if (inv.status === 'Paid') { tx.set(ref, { extraPayment: payment }, { merge: true }); return { done: false, inv, payment, problem: 'facture déjà payée, paiement en double' }; }
            // A payment that does not match is kept but never closes the invoice by itself
            if (cur !== curOf(inv) || Math.abs(amount - computeInvoice(inv).total) >= 0.01) { tx.set(ref, { mismatchedPayment: payment, updatedAt: payment.at }, { merge: true }); return { done: false, inv, payment, problem: 'montant ou devise différents de la facture' }; }
            tx.set(ref, { status: 'Paid', paidAt: payment.at, payment, stripeSessionId: session.id, updatedAt: payment.at }, { merge: true });
            return { done: true, inv, payment };
        });
        if (res.done || res.problem) {
            const who = res.inv?.clientCompany || res.inv?.clientName || id;
            await sendMail({
                subject: res.done ? `💳 Facture payée : ${who} (${money(res.payment.amount, 'fr', curOf(res.inv))})` : `⚠️ Paiement à vérifier : ${who}`,
                title: res.done ? 'Facture payée en ligne' : 'Paiement Stripe à vérifier', badgeText: 'Facture', badgeColor: res.done ? '#3ecf8e' : '#ef4444',
                details: [{ label: 'Facture', value: esc(res.inv?.number || id) }, ...(res.payment ? [{ label: 'Reçu', value: esc(`${res.payment.amount} ${res.payment.currency}`) }] : []), ...(res.problem ? [{ label: 'Raison', value: esc(res.problem) }] : [])],
                ctaUrl: `${PUBLIC_BASE}/erp/#sales`, ctaText: 'Ouvrir les ventes'
            }).catch(e => console.warn('[Invoices] Team alert failed:', e.message));
        }
        return res;
    }

    // ---------- Team actions ----------

    async function load(id) {
        const ref = invoices().doc(String(id));
        const snap = await ref.get();
        if (!snap.exists) throw fail('Facture introuvable.', 404);
        return { ref, inv: { id: snap.id, ...snap.data() } };
    }
    async function link(id) {
        const { ref, inv } = await load(id);
        const token = inv.publicToken || newToken();
        if (!inv.publicToken) await ref.set({ publicToken: token }, { merge: true });
        return { token, url: `${PUBLIC_BASE}/i/${token}` };
    }
    async function send(id, { cc = [] } = {}) {
        const { ref, inv } = await load(id);
        if (!EMAIL_RE.test(inv.clientEmail || '')) throw fail('Ajoutez le courriel du client avant d\'envoyer.');
        if (inv.status === 'Cancelled') throw fail('Cette facture est annulée.');
        const t = computeInvoice(inv);
        if (!(t.total > 0)) throw fail('Le total de la facture est à zéro.');
        const copies = [...new Set((Array.isArray(cc) ? cc : String(cc || '').split(/[,;\s]+/)).map(e => str(e, 200).toLowerCase()).filter(Boolean))].filter(e => e !== inv.clientEmail.toLowerCase());
        const bad = copies.find(e => !EMAIL_RE.test(e));
        if (bad) throw fail(`Adresse en copie invalide : ${bad}`);
        if (copies.length > 5) throw fail('Cinq adresses en copie au maximum.');
        const { url } = await link(id);
        const lang = langOf(inv), isPaid = inv.status === 'Paid', cur = curOf(inv);
        const before = inv.status || 'Draft';
        const issuedAt = inv.issuedAt || nowIso();
        // Sent first, so the PDF and the page the client opens show the invoice as sent; put back if the email fails
        if (!isPaid) await ref.set({ status: before === 'Overdue' ? 'Overdue' : 'Sent', issuedAt }, { merge: true });
        const pdf = await renderPdf(`${url}?print=1`).catch(e => { console.warn('[Invoices] PDF failed:', e.message); return null; });
        const first = String(inv.clientName || '').split(' ')[0];
        const r = await sendMail({
            to: inv.clientEmail, cc: copies,
            subject: `${isPaid ? T(lang, 'Reçu de paiement, facture', 'Payment receipt, invoice') : T(lang, 'Facture', 'Invoice')} ${inv.number || ''} · Solutions Quasar Inc.`,
            title: esc(`${T(lang, 'Bonjour', 'Hello')}${first ? ` ${first}` : ''},`), badgeText: T(lang, 'Facture', 'Invoice'), badgeColor: '#DFA53A',
            details: [
                { label: T(lang, 'Facture', 'Invoice'), value: esc(inv.number || '') },
                { label: isPaid ? T(lang, 'Montant payé', 'Amount paid') : T(lang, 'Montant à payer', 'Amount due'), value: esc(`${money(t.total, lang, cur)} ${cur}`) },
                ...(!isPaid && inv.dueDate ? [{ label: T(lang, 'Échéance', 'Due date'), value: esc(inv.dueDate) }] : [])
            ],
            snippet: isPaid ? T(lang, 'Merci, votre paiement a bien été reçu. Voici la facture pour vos dossiers.', 'Thank you, your payment was received. Here is the invoice for your records.')
                : T(lang, 'Voici votre facture. Vous pouvez la consulter et la payer en ligne. Pour toute question, répondez à ce courriel.', 'Here is your invoice. You can view it and pay it online. If you have any questions, just reply to this email.'),
            ctaUrl: url, ctaText: isPaid ? T(lang, 'Voir la facture', 'View the invoice') : T(lang, 'Voir et payer la facture', 'View and pay the invoice'),
            attachments: pdf ? [{ filename: `${inv.number || 'invoice'}.pdf`, content: pdf.toString('base64') }] : []
        });
        if (!r?.success) {
            if (!isPaid) await ref.set({ status: before, issuedAt: inv.issuedAt || null }, { merge: true });
            throw fail(`Courriel non envoyé : ${r?.error || 'erreur inconnue'}`);
        }
        const at = nowIso();
        const lastSend = { at, to: inv.clientEmail, cc: copies, emailId: r.id || null, pdf: !!pdf };
        await ref.set({ lastSend, lastEmailedAt: at, updatedAt: at }, { merge: true });
        return { url, lastSend, status: isPaid ? 'Paid' : before === 'Overdue' ? 'Overdue' : 'Sent', issuedAt };
    }
    async function markPaid(id, { paidAt, method } = {}) {
        const { ref, inv } = await load(id);
        if (inv.status === 'Paid') throw fail('Cette facture est déjà payée.', 409);
        const at = paidAt ? dayOf(paidAt) : new Date();
        if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 86400e3) throw fail('Date de paiement invalide.');
        // Close the open payment page, so the client cannot pay a second time
        if (inv.checkout?.id && stripe) {
            const s = await stripe.checkout.sessions.retrieve(inv.checkout.id).catch(() => null);
            if (s?.status === 'complete') { await paid(s); throw fail('Le client vient de payer cette facture en ligne.', 409); }
            if (s?.status === 'open') await stripe.checkout.sessions.expire(s.id);
        }
        const payment = { method: METHODS.includes(method) ? method : 'other', at: at.toISOString(), amount: computeInvoice(inv).total };
        await ref.set({ status: 'Paid', paidAt: payment.at, payment, updatedAt: nowIso() }, { merge: true });
        return { payment };
    }

    function router({ verifyToken }) {
        const r = express.Router();
        r.use(express.json({ limit: '1mb' }));
        const handle = (fn) => async (req, res) => {
            try { res.json({ success: true, ...(await fn(req)) }); }
            catch (e) { if (!e.status) console.error('[Invoices]', e.message); res.status(e.status || 400).json({ success: false, error: e.message, ...(e.extra || {}) }); }
        };
        const staff = [verifyToken, (req, res, next) => (req.user && req.user.role !== 'client') ? next() : res.status(403).json({ success: false, error: 'Réservé à l\'équipe.' })];
        r.get('/from-quote/:quoteId', staff, handle(req => preview(req.params.quoteId, req.query.received)));
        r.post('/from-quote/:quoteId', staff, handle(req => createFromQuote(req.params.quoteId, req.body || {})));
        r.get('/public/:token', handle(async (req) => ({ invoice: await publicView((await byToken(req.params.token)).inv) })));
        r.get('/public/:token/pdf', async (req, res) => {
            try {
                const { inv } = await byToken(req.params.token);
                const pdf = await renderPdf(`${PUBLIC_BASE}/i/${inv.publicToken}?print=1`);
                res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${String(inv.number || 'invoice').replace(/[^\w-]/g, '')}.pdf"` }).send(pdf);
            } catch (e) { console.error('[Invoices] PDF', e.message); res.status(e.status || 500).json({ success: false, error: e.status ? e.message : 'PDF indisponible.' }); }
        });
        r.post('/public/:token/pay', handle(req => pay(req.params.token)));
        r.post('/:id/link', staff, handle(req => link(req.params.id)));
        r.post('/:id/send', staff, handle(req => send(req.params.id, req.body || {})));
        r.post('/:id/paid', staff, handle(req => markPaid(req.params.id, req.body || {})));
        return r;
    }

    return { preview, createFromQuote, publicView, byToken, pay, paid, link, send, markPaid, router };
}

// ---------- Real services ----------

/** The invoice page printed by Chromium: real text, same look as on screen. */
async function renderPdf(url) {
    const fs = require('fs');
    const { chromium } = require('playwright-core');
    const local = !process.env.K_SERVICE && (process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p)));
    const sc = local ? null : require('@sparticuz/chromium');
    const browser = await chromium.launch(local ? { executablePath: local, headless: true } : { executablePath: await sc.executablePath(), headless: true, args: sc.args });
    try {
        const page = await browser.newPage();
        await page.goto(url, { waitUntil: 'networkidle', timeout: 25000 });
        await page.waitForSelector('[data-ready]', { timeout: 15000 });
        return await page.pdf({ format: 'Letter', printBackground: true, preferCSSPageSize: true });
    } finally { await browser.close().catch(() => { }); }
}

let real = null;
function service() {
    if (!real) real = createInvoices({
        db: require('../firebase-admin').db,
        stripe: process.env.STRIPE_SECRET_KEY ? require('stripe')(process.env.STRIPE_SECRET_KEY) : null,
        sendMail: (m) => require('../email-alert-service').sendAdminAlertEmail(m),
        renderPdf
    });
    return real;
}
function mountInvoices(app, { verifyToken }) {
    app.use('/api/invoices', service().router({ verifyToken }));
    console.log('[Invoices] Routes mounted on /api/invoices');
}

module.exports = { mountInvoices, createInvoices, renderPdf, invoicePaid: (session) => service().paid(session) };
