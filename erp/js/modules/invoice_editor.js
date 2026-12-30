/**
 * Invoice editor (ERP › Sales › Invoices): the invoice as the client sees it, typed in directly, saved by itself.
 * A paid or cancelled invoice is read only. Drawing and totals: /invoice-doc.js, shared with the client page and PDF.
 */
import { db } from '../firebase-config.js';
import { collection, getDocs, doc, addDoc, updateDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { erpConfirm } from '../services/uiService.js';
import { renderInvoice, totalsHtml, computeInvoice, moneyOf, INVOICE_CSS } from '../../../invoice-doc.js?v=1';
import { L, esc, num, r2, day, today, api, dialog, ensureStyles, methodOptions, parseAmount, STATUS } from './invoice_ui.js?v=1';

// Written by the server or Stripe: followed live, never sent back by the auto-save
const SERVER_FIELDS = ['status', 'paidAt', 'payment', 'publicToken', 'issuedAt', 'lastSend', 'mismatchedPayment', 'extraPayment'];
const EXEMPT = 'EXEMPT';
let current = null;

function askCurrency(done, cancel) {
    let chosen = null;
    const box = dialog(`<h3>${L('Devise de la facture', 'Invoice currency')}</h3><p>${L('Client aux États-Unis : USD. Client au Canada : CAD.', 'Client in the United States: USD. Client in Canada: CAD.')}</p>
        <div class="ie-grid"><button class="ie-btn" data-cur="CAD">CAD</button><button class="ie-btn" data-cur="USD">USD</button></div>
        <div class="ie-end"><button class="ie-btn" data-x>${L('Annuler', 'Cancel')}</button></div>`, { onClose: () => (chosen ? done(chosen) : cancel?.()) });
    box.el.querySelectorAll('[data-cur]').forEach(b => b.addEventListener('click', () => { chosen = b.dataset.cur; box.close(); }));
}

/** item: saved invoice (with id) or null. ctx: { host, onClose() } */
export function openInvoiceEditor(item, ctx) {
    if (!item) return askCurrency((currency) => start({ currency }, ctx), ctx.onClose);
    return start(item, ctx);
}

function start(item, ctx) {
    ensureStyles();
    if (!document.getElementById('iv-styles')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'iv-styles', textContent: INVOICE_CSS }));
    current?.dispose();
    const settings = window.salesSettings || {}, rules = settings.taxRules || [];
    const inv = { number: `INV-${Date.now().toString().slice(-6)}`, status: 'Draft', clientName: '', clientCompany: '', clientEmail: '', clientPhone: '', clientAddress: '', clientCity: '', clientLanguage: item.currency === 'USD' ? 'en' : 'fr', notes: '', ...JSON.parse(JSON.stringify(item)) };
    inv.currency = inv.currency === 'USD' ? 'USD' : 'CAD';
    // Old invoices: options never counted, separate line notes, single tax rate
    inv.items = (inv.items || []).filter(i => !i.optional).map(({ notes, ...i }) => ({ ...i, desc: [i.desc, notes].filter(Boolean).join('\n'), qty: num(i.qty), price: num(i.price) }));
    if (!inv.taxes) inv.taxes = inv.taxRate ? [{ name: 'Taxes', rate: num(inv.taxRate) }] : [];
    if (!inv.id && !inv.items.length) inv.items.push({ desc: '', qty: 1, price: 0 });

    let state = inv.id ? 'saved' : 'new', timer = null, saving = null, unsub = null, gone = false;
    const root = document.createElement('div');
    root.className = 'ie';
    root.innerHTML = '<div class="ie-top"></div><div class="ie-body"></div>';
    ctx.host.innerHTML = ''; ctx.host.appendChild(root);
    const locked = () => inv.status === 'Paid' || inv.status === 'Cancelled';
    const toast = (m, k = 'success') => window.showToast?.(m, k);

    // ---------- Saving ----------
    function payload() {
        const t = computeInvoice(inv), out = {};
        for (const k of ['number', 'clientName', 'clientCompany', 'clientEmail', 'clientPhone', 'clientAddress', 'clientCity', 'clientLanguage', 'currency', 'items', 'taxes', 'notes', 'dueDate', 'issuedAt', 'clientId', 'taxProvince']) if (inv[k] !== undefined) out[k] = inv[k];
        return { ...out, subtotal: t.subtotal, total: t.total, updatedAt: new Date().toISOString() };
    }
    function changed() { if (locked()) return; state = 'pending'; paintSave(); clearTimeout(timer); timer = setTimeout(flush, 800); }
    async function flush() {
        clearTimeout(timer);
        if (saving) await saving;
        if (!['pending', 'error'].includes(state) || gone) return state !== 'error';
        state = 'saving'; paintSave();
        saving = (async () => {
            try {
                if (inv.id) await updateDoc(doc(db, 'invoices', inv.id), payload());
                else {
                    inv.createdAt = new Date().toISOString();
                    inv.id = (await addDoc(collection(db, 'invoices'), { ...payload(), kind: 'full', status: 'Draft', createdAt: inv.createdAt })).id;
                    listen();
                }
                if (state === 'saving') state = 'saved';
            } catch (e) { console.error('[Invoice] save', e); state = 'error'; }
            paintSave();
        })();
        await saving; saving = null;
        return state === 'pending' ? flush() : state === 'saved';
    }
    /** Saved for sure before an action that reads the invoice on the server. */
    async function ready() {
        if (!inv.id && state === 'new') state = 'pending';
        if (!await flush() || !inv.id) throw new Error(L('La facture n’a pas pu être enregistrée. Vérifiez la connexion puis réessayez.', 'The invoice could not be saved. Check the connection and try again.'));
    }
    function listen() {
        if (unsub || !inv.id) return;
        unsub = onSnapshot(doc(db, 'invoices', inv.id), (s) => {
            if (!s.exists()) return;
            const d = s.data(), was = JSON.stringify(SERVER_FIELDS.map(k => inv[k] ?? null));
            SERVER_FIELDS.forEach(k => { if (d[k] !== undefined) inv[k] = d[k]; });
            if (JSON.stringify(SERVER_FIELDS.map(k => inv[k] ?? null)) === was) return;
            paintTop(); if (locked() || !root.contains(document.activeElement)) paintDoc();
        }, (e) => console.warn('[Invoice] live', e.message));
    }

    // ---------- Drawing ----------
    function paintSave() {
        const el = root.querySelector('.ie-save'); if (!el) return;
        el.classList.toggle('err', state === 'error');
        el.textContent = locked() ? '' : { new: '', pending: L('Modifications…', 'Editing…'), saving: L('Enregistrement…', 'Saving…'), saved: L('Enregistré', 'Saved'), error: L('Non enregistré', 'Not saved') }[state];
    }
    function paintTop() {
        const paid = inv.status === 'Paid', sent = !!inv.lastSend;
        root.querySelector('.ie-top').innerHTML = `
            <button class="ie-btn icon" data-a="close" aria-label="${L('Fermer', 'Close')}"><span class="material-icons">arrow_back</span></button>
            <div class="ie-id"><b>${esc(inv.clientCompany || inv.clientName || L('Nouvelle facture', 'New invoice'))}</b><span>${esc(inv.number)}, ${STATUS()[inv.status] || esc(inv.status)}${paid && inv.paidAt ? ` ${L('le', 'on')} ${esc(day(inv.paidAt))}` : inv.lastSend?.at ? ` ${L('le', 'on')} ${esc(day(inv.lastSend.at))}` : ''}</span></div>
            <span class="ie-save" role="status"></span>
            ${locked() ? '' : `<button class="ie-btn" data-a="settings">${L('Réglages', 'Settings')}</button>`}
            <button class="ie-btn" data-a="view">${L('Page du client', 'Client page')}</button>
            ${inv.status === 'Cancelled' ? '' : `<button class="ie-btn ${paid ? '' : 'main'}" data-a="send">${paid ? L('Envoyer le reçu', 'Send the receipt') : sent ? L('Renvoyer', 'Send again') : L('Envoyer', 'Send')}</button>`}
            <button class="ie-btn icon" data-a="more" aria-label="${L('Plus d’actions', 'More actions')}"><span class="material-icons">more_horiz</span></button>`;
        paintSave();
    }
    function paintDoc() {
        const bad = inv.mismatchedPayment || inv.extraPayment;
        root.querySelector('.ie-body').innerHTML = `${bad ? `<p class="ie-note ie-err">${L('Paiement Stripe à vérifier', 'Stripe payment to check')} : ${esc(`${bad.amount} ${bad.currency}`)}, ${esc(day(bad.at))}. ${inv.extraPayment ? L('La facture était déjà payée.', 'The invoice was already paid.') : L('Il ne correspond pas à la facture.', 'It does not match the invoice.')}</p>` : ''}
            ${renderInvoice({ ...inv, paymentInfo: settings.paymentInfo }, { edit: !locked() })}`;
    }
    function paintAmounts(i) {
        const money = moneyOf(inv);
        root.querySelector('.iv-tot').innerHTML = totalsHtml(inv);
        const cell = root.querySelector(`[data-line="${i}"]`); if (cell) cell.textContent = money(r2(num(inv.items[i].qty) * num(inv.items[i].price)));
    }

    // ---------- Typing on the invoice ----------
    root.addEventListener('input', (e) => {
        const key = e.target.dataset?.e; if (!key) return;
        const text = e.target.innerText.replace(/\u00a0/g, ' ').replace(/\n$/, '');
        const m = key.match(/^items\.(\d+)\.(\w+)$/);
        if (!m) {
            inv[key] = key === 'notes' ? text : text.trim();
            // Another person was typed in: no longer the linked client file
            if (['clientName', 'clientEmail'].includes(key) && inv.clientId && !inv.convertedFrom) inv.clientId = null;
            if (key.startsWith('client')) { const b = root.querySelector('.ie-id b'); if (b) b.textContent = inv.clientCompany || inv.clientName || L('Nouvelle facture', 'New invoice'); }
            return changed();
        }
        const it = inv.items[+m[1]], [head, ...rest] = String(it.desc || '').split('\n');
        if (m[2] === 'title') it.desc = [text.replace(/\n/g, ' '), ...rest].join('\n');
        else if (m[2] === 'details') it.desc = text ? `${head}\n${text}` : head;
        else { it[m[2]] = parseAmount(text); paintAmounts(+m[1]); }
        changed();
    });
    root.addEventListener('keydown', (e) => { const k = e.target.dataset?.e; if (k && e.key === 'Enter' && !/details$|^notes$/.test(k)) { e.preventDefault(); e.target.blur(); } });
    root.addEventListener('focusin', (e) => { if (/\.(qty|price)$/.test(e.target.dataset?.e || '')) getSelection().selectAllChildren(e.target); });
    root.addEventListener('focusout', (e) => { const m = (e.target.dataset?.e || '').match(/^items\.(\d+)\.(qty|price)$/); if (m && inv.items[+m[1]]) e.target.textContent = String(inv.items[+m[1]][m[2]]); });

    root.addEventListener('click', async (e) => {
        const row = e.target.closest('[data-row]');
        if (row) {
            const i = +row.dataset.i, a = inv.items;
            if (row.dataset.row === 'add') a.push({ desc: '', qty: 1, price: 0 });
            if (row.dataset.row === 'del') a.splice(i, 1);
            if (row.dataset.row === 'up') [a[i - 1], a[i]] = [a[i], a[i - 1]];
            if (row.dataset.row === 'down') [a[i + 1], a[i]] = [a[i], a[i + 1]];
            paintDoc(); changed();
            if (row.dataset.row === 'add') root.querySelector(`[data-e="items.${a.length - 1}.title"]`)?.focus();
            return;
        }
        const b = e.target.closest('[data-a]'); if (!b) return;
        try {
            if (b.dataset.a === 'close') return await close();
            if (b.dataset.a === 'settings') return openSettings();
            if (b.dataset.a === 'more') return menu(b);
            if (b.dataset.a === 'send') return await openSend();
            if (b.dataset.a === 'view') {
                const tab = window.open('', '_blank'); // opened now: a later one would be blocked
                try { await ready(); const { token } = await api(`/${inv.id}/link`, {}); tab.location.href = `/i/${token}`; } catch (x) { tab?.close(); throw x; }
            }
        } catch (x) { toast(x.message, 'error'); }
    });

    // ---------- Windows ----------
    async function openSend() {
        await ready();
        const money = moneyOf(inv), total = computeInvoice(inv).total, paid = inv.status === 'Paid';
        const box = dialog(`<h3>${paid ? L('Envoyer le reçu', 'Send the receipt') : L('Envoyer la facture', 'Send the invoice')}</h3>
            <div class="ie-row"><span>${L('Client', 'Client')}</span><b>${esc(inv.clientEmail || L('Courriel manquant', 'Email missing'))}</b></div>
            <div class="ie-row"><span>${paid ? L('Montant payé', 'Amount paid') : L('Montant à payer', 'Amount due')}</span><b>${money(total)} ${inv.currency}</b></div>
            <label class="f" style="margin-top:12px">${L('En copie (facultatif)', 'Copy to (optional)')}<input class="ie-in" name="cc" type="text"></label>
            <p class="ie-soft" style="margin-top:12px">${paid ? L('Le client reçoit le lien de la facture payée et le PDF.', 'The client gets the link to the paid invoice and the PDF.') : L('Le client reçoit le lien pour consulter et payer la facture, avec le PDF.', 'The client gets the link to view and pay the invoice, with the PDF.')}</p>
            <p class="ie-err" role="alert" hidden></p>
            <div class="ie-end"><button class="ie-btn" data-x>${L('Annuler', 'Cancel')}</button><button class="ie-btn main" data-go ${inv.clientEmail && total > 0 ? '' : 'disabled'}>${L('Envoyer au client', 'Send to the client')}</button></div>`);
        const go = box.el.querySelector('[data-go]'), err = box.el.querySelector('.ie-err');
        go.addEventListener('click', async () => {
            go.disabled = true; go.textContent = L('Envoi…', 'Sending…'); err.hidden = true;
            try {
                const r = await api(`/${inv.id}/send`, { cc: box.el.querySelector('[name=cc]').value });
                Object.assign(inv, { status: r.status, lastSend: r.lastSend, issuedAt: r.issuedAt });
                box.close(); paintTop(); paintDoc();
                toast(r.lastSend.pdf ? L('Facture envoyée.', 'Invoice sent.') : L('Facture envoyée, sans le PDF joint.', 'Invoice sent, without the PDF attached.'));
            } catch (x) { err.textContent = x.message; err.hidden = false; go.disabled = false; go.textContent = L('Envoyer au client', 'Send to the client'); }
        });
    }
    function openPaid() {
        const box = dialog(`<h3>${L('Paiement reçu', 'Payment received')}</h3><p>${moneyOf(inv)(computeInvoice(inv).total)} ${inv.currency}</p>
            <div class="ie-grid"><label class="f">${L('Reçu le', 'Received on')}<input class="ie-in" type="date" name="paidAt" max="${today()}" value="${today()}"></label><label class="f">${L('Mode de paiement', 'Payment method')}<select class="ie-in" name="method">${methodOptions()}</select></label></div>
            <p class="ie-err" role="alert" hidden></p><div class="ie-end"><button class="ie-btn" data-x>${L('Annuler', 'Cancel')}</button><button class="ie-btn main" data-go>${L('Marquer comme payée', 'Mark as paid')}</button></div>`);
        const go = box.el.querySelector('[data-go]');
        go.addEventListener('click', async () => {
            go.disabled = true;
            try {
                await ready();
                const { payment } = await api(`/${inv.id}/paid`, { paidAt: box.el.querySelector('[name=paidAt]').value, method: box.el.querySelector('[name=method]').value });
                Object.assign(inv, { status: 'Paid', paidAt: payment.at, payment }); box.close(); paintTop(); paintDoc();
            } catch (x) { const err = box.el.querySelector('.ie-err'); err.textContent = x.message; err.hidden = false; go.disabled = false; }
        });
    }
    async function openSettings() {
        const fixed = !!inv.credit; // the deposit already billed fixes the currency and the taxes
        const opt = (v, list) => list.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('');
        const sig = (t) => (t || []).map(x => `${x.name}:${num(x.rate)}`).join('|');
        const prov = inv.taxProvince || (inv.taxes.length ? rules.find(r => sig(r.taxes) === sig(inv.taxes))?.province || '' : EXEMPT);
        const box = dialog(`<h3>${L('Réglages de la facture', 'Invoice settings')}</h3><div class="ie-grid">
            <label class="f wide">${L('Prendre un client du CRM', 'Pick a client from the CRM')}<select class="ie-in" name="client"><option value="">${L('Chargement…', 'Loading…')}</option></select></label>
            <label class="f">${L('Numéro', 'Number')}<input class="ie-in" name="number" value="${esc(inv.number)}"></label>
            <label class="f">${L('Langue', 'Language')}<select class="ie-in" name="lang">${opt(inv.clientLanguage === 'en' ? 'en' : 'fr', [['fr', 'Français'], ['en', 'English']])}</select></label>
            <label class="f">${L('Date de la facture', 'Invoice date')}<input class="ie-in" type="date" name="issued" value="${esc(String(inv.issuedAt || inv.createdAt || today()).slice(0, 10))}"></label>
            <label class="f">${L('Échéance (vide : à la réception)', 'Due date (empty: on receipt)')}<input class="ie-in" type="date" name="due" value="${esc(inv.dueDate || '')}"></label>
            <label class="f">${L('Devise', 'Currency')}<select class="ie-in" name="cur" ${fixed ? 'disabled' : ''}>${opt(inv.currency, [['CAD', 'CAD'], ['USD', 'USD']])}</select></label>
            <label class="f">${L('Taxes', 'Taxes')}<select class="ie-in" name="prov" ${fixed ? 'disabled' : ''}>${prov ? '' : `<option value="">${L('Taxes actuelles', 'Current taxes')}</option>`}${opt(prov, [[EXEMPT, L('Aucune taxe', 'No tax')], ...rules.map(r => [r.province, r.province])])}</select></label></div>
            ${fixed ? `<p class="ie-soft" style="margin-top:12px">${L('La devise et les taxes suivent la facture d’acompte déjà payée.', 'The currency and taxes follow the deposit invoice already paid.')}</p>` : ''}
            <div class="ie-end"><button class="ie-btn" data-x>${L('Annuler', 'Cancel')}</button><button class="ie-btn main" data-go>${L('Appliquer', 'Apply')}</button></div>`);
        const v = (n) => box.el.querySelector(`[name=${n}]`);
        let list = [];
        getDocs(collection(db, 'clients')).then(s => {
            list = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
            v('client').innerHTML = `<option value="">${L('Garder le client actuel', 'Keep the current client')}</option>` + opt('', list.map(c => [c.id, [c.name, c.company !== c.name && c.company].filter(Boolean).join(', ')]));
        }).catch(() => { v('client').innerHTML = `<option value="">${L('Clients indisponibles', 'Clients unavailable')}</option>`; });
        v('client').addEventListener('change', () => { const c = list.find(x => x.id === v('client').value); if (!c) return; v('lang').value = c.preferredLanguage === 'en' ? 'en' : 'fr'; if (!fixed && inv.currency === 'CAD' && rules.some(r => r.province === c.defaultTaxProvince)) v('prov').value = c.defaultTaxProvince; });
        v('cur').addEventListener('change', () => { if (v('cur').value === 'USD') v('prov').value = EXEMPT; }); // client outside Canada
        box.el.querySelector('[data-go]').addEventListener('click', () => {
            const c = list.find(x => x.id === v('client').value);
            if (c) Object.assign(inv, { clientId: c.id, clientName: c.name || '', clientCompany: c.company || '', clientEmail: c.email || '', clientPhone: c.phone || '', clientAddress: c.address || '', clientCity: [c.city, c.state].filter(Boolean).join(', ') + (c.zip ? ` ${c.zip}` : '') });
            inv.number = v('number').value.trim() || inv.number; inv.clientLanguage = v('lang').value; inv.dueDate = v('due').value || null;
            if (v('issued').value && v('issued').value !== String(inv.issuedAt || inv.createdAt || '').slice(0, 10)) inv.issuedAt = v('issued').value;
            if (!fixed) {
                inv.currency = v('cur').value;
                const p = v('prov').value, rule = rules.find(r => r.province === p);
                if (p && p !== prov) inv.taxes = rule ? rule.taxes.map(x => ({ name: x.name, rate: num(x.rate), ...(x.number ? { number: x.number } : {}) })) : [];
                if (p) inv.taxProvince = p;
            }
            box.close(); paintTop(); paintDoc(); changed();
        });
    }
    function menu(anchor) {
        document.querySelector('.ie-menu')?.remove();
        const setStatus = async (status) => { await ready(); await updateDoc(doc(db, 'invoices', inv.id), { status, updatedAt: new Date().toISOString() }); inv.status = status; paintTop(); paintDoc(); };
        const items = [
            [L('Copier le lien du client', 'Copy the client link'), async () => {
                if (inv.status === 'Draft') { if (!await erpConfirm(L('Le client pourra payer dès qu’il aura le lien. La facture passe à « Envoyée ». Continuer ?', 'The client can pay as soon as they have the link. The invoice becomes “Sent”. Continue?'))) return; await setStatus('Sent'); }
                await ready(); const { token } = await api(`/${inv.id}/link`, {});
                await navigator.clipboard.writeText(`${location.origin}/i/${token}`); toast(L('Lien copié.', 'Link copied.'));
            }],
            ...(inv.status !== 'Paid' && inv.status !== 'Cancelled' ? [[L('Paiement reçu autrement', 'Payment received another way'), openPaid]] : []),
            ...(inv.status === 'Sent' || inv.status === 'Overdue' ? [[L('Annuler la facture', 'Cancel the invoice'), async () => { if (await erpConfirm(L('Annuler cette facture ? Le client ne pourra plus la payer.', 'Cancel this invoice? The client will no longer be able to pay it.'))) await setStatus('Cancelled'); }]] : []),
            ...(inv.status === 'Cancelled' ? [[L('Remettre en brouillon', 'Back to draft'), () => setStatus('Draft')]] : []),
            [L('Supprimer', 'Delete'), async () => {
                if (!await erpConfirm(inv.kind === 'deposit' ? L('Supprimer définitivement cette facture d’acompte ? Le solde continuera de déduire ce paiement.', 'Delete this deposit invoice for good? The balance will still deduct this payment.') : L('Supprimer définitivement cette facture ? Son lien ne fonctionnera plus.', 'Delete this invoice for good? Its link will stop working.'))) return;
                clearTimeout(timer); if (saving) await saving; gone = true;
                if (inv.id) { try { await deleteDoc(doc(db, 'invoices', inv.id)); } catch (x) { gone = false; throw x; } }
                dispose(); ctx.onClose?.();
            }, true]
        ];
        const m = document.createElement('div'); m.className = 'ie-menu';
        m.innerHTML = items.map(([t, , d], i) => `<button data-i="${i}" class="${d ? 'danger' : ''}">${t}</button>`).join('');
        document.body.appendChild(m);
        const r = anchor.getBoundingClientRect(); m.style.top = `${r.bottom + 6}px`; m.style.left = `${Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth))}px`;
        const off = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off, true); } };
        document.addEventListener('mousedown', off, true);
        m.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; m.remove(); document.removeEventListener('mousedown', off, true); try { await items[+b.dataset.i][1](); } catch (x) { toast(x.message, 'error'); } });
    }

    // ---------- Closing ----------
    const onKey = (e) => { if (e.key !== 'Escape' || document.querySelector('.ie-modal, .erp-modal-backdrop')) return; const m = document.querySelector('.ie-menu'); if (m) return m.remove(); close(); };
    const onLeave = () => { if (state === 'pending') flush(); };
    async function close() {
        if (!await flush() && state === 'error' && !await erpConfirm(L('La facture n’est pas enregistrée. Fermer quand même ?', 'The invoice is not saved. Close anyway?'))) return;
        dispose(); ctx.onClose?.();
    }
    function dispose() {
        clearTimeout(timer); unsub?.(); document.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onLeave);
        document.querySelector('.ie-menu')?.remove(); root.remove(); if (current?.root === root) current = null;
    }
    document.addEventListener('keydown', onKey); window.addEventListener('beforeunload', onLeave);
    current = { root, dispose };
    paintTop(); paintDoc(); listen();
}
