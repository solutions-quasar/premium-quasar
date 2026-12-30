/**
 * "Invoice" window of a quote: what was received, what is left, which client file is used, then the invoices.
 * The server decides and writes everything in one go (erp/backend/invoices): this only shows and asks.
 */
import { L, esc, num, r2, moneyIn, day, today, api, dialog, methodOptions, parseAmount, STATUS } from './invoice_ui.js?v=1';

const KIND = () => ({ deposit: L('Acompte', 'Deposit'), balance: L('Solde', 'Balance'), full: L('Facture complète', 'Full invoice') });

/** ctx: { onOpen(invoiceId), onDone(result) } */
export async function openInvoiceFromQuote(quoteId, ctx = {}) {
    const box = dialog(`<h3>${L('Facturer la soumission', 'Invoice the quote')}</h3><p class="ie-soft">${L('Chargement…', 'Loading…')}</p>`);
    let p;
    try { p = await api(`/from-quote/${encodeURIComponent(quoteId)}`); }
    catch (e) { box.el.innerHTML = `<h3>${L('Facturer la soumission', 'Invoice the quote')}</h3><p class="ie-err">${esc(e.message)}</p><div class="ie-end"><button class="ie-btn" data-x>${L('Fermer', 'Close')}</button></div>`; return; }
    const money = moneyIn(p.currency);
    const kinds = new Set(p.invoices.map(i => i.kind));
    const complete = kinds.has('full') || (kinds.has('deposit') && kinds.has('balance'));
    const list = (items) => `<div class="ie-list">${items.map(i => `<button data-open="${esc(i.id)}"><span>${KIND()[i.kind] || ''} ${esc(i.number)}<small>${STATUS()[i.status] || esc(i.status)}${i.paidAt ? `, ${esc(day(i.paidAt))}` : ''}</small></span><b>${money(i.total)}</b></button>`).join('')}</div>`;
    const bindOpen = () => box.el.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { box.close(); ctx.onOpen?.(b.dataset.open); }));
    const recurring = p.recurring.length ? `<h4>${L('Pas dans ces factures', 'Not in these invoices')}</h4><p class="ie-soft">${p.recurring.map(r => `${esc(r.title)} (${money(r.amount)} ${r.every === 'month' ? L('par mois', 'per month') : L('par an', 'per year')})`).join(', ')}. ${L('Créez un abonnement dans l’onglet Subscriptions.', 'Create a subscription in the Subscriptions tab.')}</p>` : '';

    if (complete) {
        box.el.innerHTML = `<h3>${L('Factures de la soumission', 'Invoices of the quote')} ${esc(p.number)}</h3>${list(p.invoices)}${recurring}<div class="ie-end"><button class="ie-btn" data-x>${L('Fermer', 'Close')}</button></div>`;
        return bindOpen();
    }

    const known = !!p.depositPaidAt;
    const how = { link: L('client de la soumission', 'client of the quote'), email: L('même courriel', 'same email'), phone: L('même téléphone', 'same phone') };
    const who = (c) => esc([c.name, c.company !== c.name ? c.company : '', c.email].filter(Boolean).join(', '));
    const client = p.client ? `<p>${who(p.client)}<br><span class="ie-soft">${L('Fiche existante', 'Existing file')} (${how[p.client.by]}). ${L('Elle ne sera pas modifiée.', 'It will not be changed.')}</span></p>`
        : p.maybe.length ? `<p>${L('Une fiche porte déjà ce nom. Est-ce la même personne ?', 'A file already has this name. Is it the same person?')}</p>${p.maybe.map(c => `<label class="ie-pick"><input type="radio" name="client" value="${esc(c.id)}"><span>${L('Oui', 'Yes')} : ${who(c)}</span></label>`).join('')}<label class="ie-pick"><input type="radio" name="client" value="new"><span>${L('Non, créer une nouvelle fiche', 'No, create a new file')}</span></label>`
            : `<p>${who(p.newClient)}<br><span class="ie-soft">${L('Nouvelle fiche client, créée avec les coordonnées de la soumission.', 'New client file, created from the details of the quote.')}</span></p>`;
    box.el.innerHTML = `<h3>${L('Facturer la soumission', 'Invoice the quote')} ${esc(p.number)}</h3>
        ${p.invoices.length ? `<h4>${L('Déjà créée', 'Already created')}</h4>${list(p.invoices)}` : ''}
        <div class="ie-row"><span>${L('Total du projet', 'Project total')}</span><b>${money(p.total)}</b></div>
        ${known ? `<div class="ie-row"><span>${L('Déjà reçu', 'Already received')}<small>${esc(day(p.depositPaidAt))}${p.depositMethod === 'stripe' ? L(', payé en ligne', ', paid online') : ''}</small></span><b>${money(p.received)}</b></div>`
        : `<h4>${L('Montant déjà reçu', 'Amount already received')}</h4>
            <div class="ie-grid"><label class="f wide">${L('Taxes incluses. Laissez 0 si le client n’a rien payé.', 'Taxes included. Leave 0 if the client has not paid.')}<input class="ie-in" name="received" inputmode="decimal" value="0"></label>
            ${p.suggestedDeposit > 0 && p.suggestedDeposit < p.total ? `<button class="ie-btn wide" type="button" data-dep>${L('Acompte prévu reçu', 'Planned deposit received')} : ${money(p.suggestedDeposit)}</button>` : ''}
            <label class="f" data-when hidden>${L('Reçu le', 'Received on')}<input class="ie-in" type="date" name="paidAt" max="${today()}" value="${today()}"></label>
            <label class="f" data-when hidden>${L('Mode de paiement', 'Payment method')}<select class="ie-in" name="method">${methodOptions()}</select></label></div>`}
        <div class="ie-row total"><span>${L('Reste à payer', 'Left to pay')}</span><b data-rest></b></div>
        ${p.changedSinceSigned !== null ? `<div class="ie-warn">${L(`Le client a accepté ${money(p.changedSinceSigned)}, mais la soumission a changé depuis. Vérifiez-la avant de facturer.`, `The client accepted ${money(p.changedSinceSigned)}, but the quote has changed since. Check it before invoicing.`)}</div>` : ''}
        <h4>${L('Client', 'Client')}</h4>${client}
        <h4>${L('Ce qui sera créé', 'What will be created')}</h4><p data-plan></p>
        ${recurring}
        <p class="ie-err" role="alert" hidden></p>
        <div class="ie-end"><button class="ie-btn" data-x>${L('Annuler', 'Cancel')}</button><button class="ie-btn main" data-go></button></div>`;
    bindOpen();
    const $ = (s) => box.el.querySelector(s);
    const received = () => known ? p.received : r2(parseAmount($('[name=received]').value));
    const refresh = () => {
        const got = received(), rest = r2(p.total - got), bad = got < 0 || rest < 0;
        $('[data-rest]').textContent = money(Math.max(0, rest));
        box.el.querySelectorAll('[data-when]').forEach(e => { e.hidden = !(got > 0); });
        const split = got > 0 && rest > 0;
        $('[data-plan]').textContent = bad ? L('Le montant reçu dépasse le total du projet.', 'The amount received is more than the project total.')
            : split ? L(`Une facture d’acompte de ${money(got)}, déjà payée, et une facture de ${money(rest)} pour le solde, en brouillon.`, `A deposit invoice of ${money(got)}, already paid, and a draft invoice of ${money(rest)} for the balance.`)
                : got > 0 ? L(`Une facture de ${money(p.total)}, déjà payée.`, `One invoice of ${money(p.total)}, already paid.`) : L(`Une facture de ${money(p.total)}, en brouillon.`, `One draft invoice of ${money(p.total)}.`);
        $('[data-go]').textContent = p.invoices.length ? L('Créer la facture manquante', 'Create the missing invoice') : split ? L('Créer les deux factures', 'Create both invoices') : L('Créer la facture', 'Create the invoice');
        $('[data-go]').disabled = bad || (!p.client && p.maybe.length > 0 && !$('[name=client]:checked'));
    };
    box.el.addEventListener('input', refresh);
    $('[data-dep]')?.addEventListener('click', () => { $('[name=received]').value = String(p.suggestedDeposit).replace('.', L(',', '.')); refresh(); });
    refresh();
    $('[data-go]').addEventListener('click', async () => {
        const go = $('[data-go]'), err = $('.ie-err');
        go.disabled = true; err.hidden = true;
        try {
            const r = await api(`/from-quote/${encodeURIComponent(quoteId)}`, { received: received(), paidAt: $('[name=paidAt]')?.value, method: $('[name=method]')?.value, client: $('[name=client]:checked')?.value });
            ctx.onDone?.(r);
            box.el.innerHTML = `<h3>${r.created ? L('Factures prêtes', 'Invoices ready') : L('Ces factures existaient déjà', 'These invoices already existed')}</h3>${r.clientCreated ? `<p>${L('La fiche client a été créée.', 'The client file was created.')}</p>` : ''}${list(r.invoices)}<p class="ie-soft">${L('Rien n’a été envoyé au client.', 'Nothing was sent to the client.')}</p><div class="ie-end"><button class="ie-btn" data-x>${L('Fermer', 'Close')}</button></div>`;
            bindOpen();
        } catch (e) { err.textContent = e.message; err.hidden = false; go.disabled = false; }
    });
}
