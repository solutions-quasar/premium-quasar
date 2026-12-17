// Group actions on the Pipeline Leads list: pick several leads (checkboxes), then act on all of them at once.
// The selection only ever holds leads that are in the current view (tab + industry + search): what you see is what you act on.
import { writeBatch, doc, collection, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const selected = new Set();
let ctx = null;          // { db, auth, apiBase, visible(), escapeHtml, sync(id, patch), statusLabel(s), demoUrl(lead), refreshCounts() }
let lastClickedId = null;
let running = null;      // { label, done, total, cancel }

const MAX_RUN = 500;
const STATUSES = [
    ['NEW', 'Nouveau'], ['APPROVED', 'Approuvé'], ['CONTACTED', 'Contacté'], ['INTERESTED', 'Intéressé'],
    ['COLD_NURTURE', 'Nurturing'], ['MEETING_SCHEDULED', 'RDV fixé'], ['CLIENT', 'Client'], ['REJECTED', 'Archivé']
];
const STOP_SEQUENCE = ['REJECTED', 'CLIENT', 'MEETING_SCHEDULED', 'INTERESTED'];

export function initLeadBulk(c) { ctx = c; }

// Team members who can receive leads in their Espace vendeur (same list as the "Agent assigné" dropdown)
let sellers = null;
let sellersLoading = false;
async function loadSellers() {
    if (sellers || sellersLoading || !ctx) return;
    sellersLoading = true;
    try {
        const snap = await getDocs(collection(ctx.db, 'team'));
        const list = [];
        snap.forEach(d => {
            const m = d.data() || {};
            const isExternal = m.role === 'External Seller' || m.role === 'Vendeur externe';
            if (isExternal && m.sellerActive === false) return;
            list.push({ id: d.id, name: m.name || m.email || 'Membre' });
        });
        sellers = list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    } catch (e) {
        sellers = [];
        console.warn('[LeadBulk] team list:', e.message);
    } finally {
        sellersLoading = false;
        if (selected.size && !running) renderBar();
    }
}

const visibleList = () => ctx?.visible() || [];
const selectedLeads = () => visibleList().filter(l => selected.has(l.id));
const esc = (s) => ctx.escapeHtml(String(s ?? ''));
const toast = (m, t = 'info') => window.showToast?.(m, t);

/** Checkbox for one row (list view). */
export function bulkRowCheckbox(id) {
    return `<label class="lead-bulk-check" onclick="event.stopPropagation()" title="Sélectionner"><input type="checkbox" data-bulk-id="${esc(id)}" ${selected.has(id) ? 'checked' : ''} onclick="window.leadBulkToggle(event, '${esc(id)}')"><span></span></label>`;
}

/** Checkbox of the header: selects / clears the page shown. */
export function bulkHeaderCheckbox() {
    return `<label class="lead-bulk-check" title="Sélectionner la page"><input type="checkbox" id="lead-bulk-page" onclick="window.leadBulkTogglePage(this.checked)"><span></span></label>`;
}

/** Called after each render of the list: drops leads that left the view, refreshes the boxes and the bar. */
export function bulkAfterRender(pageIds) {
    window.__leadsPageIds = pageIds || [];
    const inView = new Set(visibleList().map(l => l.id));
    [...selected].forEach(id => { if (!inView.has(id)) selected.delete(id); });
    paint();
}

function paint() {
    document.querySelectorAll('input[data-bulk-id]').forEach(cb => {
        const on = selected.has(cb.dataset.bulkId);
        cb.checked = on;
        cb.closest('.lead-row-clean')?.classList.toggle('is-selected', on);
    });
    const page = window.__leadsPageIds || [];
    const head = document.getElementById('lead-bulk-page');
    if (head) {
        const n = page.filter(id => selected.has(id)).length;
        head.checked = page.length > 0 && n === page.length;
        head.indeterminate = n > 0 && n < page.length;
    }
    renderBar();
}

window.leadBulkToggle = (e, id) => {
    e.stopPropagation();
    const on = e.target.checked;
    const page = window.__leadsPageIds || [];
    // Shift-click: the whole range since the last box clicked on this page
    if (e.shiftKey && lastClickedId && page.includes(lastClickedId) && page.includes(id)) {
        const [a, b] = [page.indexOf(lastClickedId), page.indexOf(id)].sort((x, y) => x - y);
        page.slice(a, b + 1).forEach(x => (on ? selected.add(x) : selected.delete(x)));
    } else if (on) selected.add(id); else selected.delete(id);
    lastClickedId = id;
    paint();
};
window.leadBulkTogglePage = (on) => {
    (window.__leadsPageIds || []).forEach(id => (on ? selected.add(id) : selected.delete(id)));
    paint();
};
window.leadBulkSelectAll = () => { visibleList().forEach(l => selected.add(l.id)); paint(); };
window.leadBulkClear = () => { selected.clear(); paint(); };

function renderBar() {
    let bar = document.getElementById('lead-bulk-bar');
    const n = selected.size;
    if (!n && !running) { bar?.remove(); return; }
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'lead-bulk-bar';
        document.body.appendChild(bar);
    }
    if (running) {
        const pct = running.total ? Math.round((running.done / running.total) * 100) : 0;
        bar.innerHTML = `
            <div class="lbb-count"><span class="material-icons lbb-spin">sync</span>${esc(running.label)} · ${running.done}/${running.total}</div>
            <div class="lbb-progress"><div style="width:${pct}%"></div></div>
            <button type="button" class="lbb-btn" onclick="window.leadBulkCancel()"><span class="material-icons">stop_circle</span>Arrêter</button>`;
        return;
    }
    const total = visibleList().length;
    const statusOpts = STATUSES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
    if (!sellers) loadSellers();
    const sellerOpts = sellers
        ? sellers.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('') + `<option value="__none">Retirer l'attribution</option>`
        : `<option value="" disabled>Chargement…</option>`;
    bar.innerHTML = `
        <div class="lbb-count"><b>${n}</b> sélectionné${n > 1 ? 's' : ''}
            ${n < total ? `<button type="button" class="lbb-link" onclick="window.leadBulkSelectAll()">Tout sélectionner (${total})</button>` : ''}
            <button type="button" class="lbb-link" onclick="window.leadBulkClear()">Effacer</button>
        </div>
        <div class="lbb-actions">
            <button type="button" class="lbb-btn" onclick="window.leadBulkRun('website')" title="Cherche le site officiel sur Google Maps (leads sans site)"><span class="material-icons">travel_explore</span>Trouver les sites</button>
            <button type="button" class="lbb-btn" onclick="window.leadBulkRun('email')" title="Cherche le courriel publié par l'entreprise : Facebook, site, annuaires (leads sans courriel)"><span class="material-icons">alternate_email</span>Trouver les courriels</button>
            <button type="button" class="lbb-btn" onclick="window.leadBulkRun('contacts')" title="Lit le site de chaque lead pour en tirer téléphone, courriel et réseaux sociaux"><span class="material-icons">contact_page</span>Lire les sites</button>
            <button type="button" class="lbb-btn" onclick="window.leadBulkRun('phones')" title="Mobile ou ligne fixe : dit si le numéro peut recevoir des SMS"><span class="material-icons">phonelink_ring</span>Qualifier les numéros</button>
            <select class="lbb-btn lbb-select" onchange="window.leadBulkStatus(this.value); this.value=''" title="Changer le statut des leads sélectionnés">
                <option value="">Changer le statut…</option>${statusOpts}
            </select>
            <select class="lbb-btn lbb-select" onchange="window.leadBulkAssign(this.value); this.value=''" title="Les leads choisis apparaissent dans l'Espace vendeur de cette personne (sans SMS)">
                <option value="">Attribuer à un vendeur…</option>${sellerOpts}
            </select>
            <select class="lbb-btn lbb-select" onchange="window.leadBulkMore(this.value); this.value=''" title="Autres actions">
                <option value="">Plus…</option>
                <option value="hold">Exclure de la prospection auto</option>
                <option value="unhold">Remettre dans la prospection auto</option>
                <option value="copy_phones">Copier les téléphones</option>
                <option value="copy_emails">Copier les courriels</option>
                <option value="copy_demos">Copier les liens de démo</option>
                <option value="csv">Exporter en CSV</option>
            </select>
        </div>`;
}

async function token() { return (await ctx.auth.currentUser?.getIdToken()) || localStorage.getItem('authToken') || ''; }
async function post(path, body) {
    const r = await fetch(`${ctx.apiBase}${path}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${await token()}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok && data.success !== false) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
}

/** Runs fn on each item, 3 at a time, with the progress bar; stops early on "Arrêter". */
async function runEach(label, items, fn) {
    running = { label, done: 0, total: items.length, cancel: false };
    renderBar();
    let i = 0;
    const worker = async () => {
        while (i < items.length && !running.cancel) {
            const item = items[i++];
            try { await fn(item); } catch (e) { item.__err = e.message; }
            running.done++;
            renderBar();
        }
    };
    await Promise.all([worker(), worker(), worker()]);
    const cancelled = running.cancel;
    running = null;
    paint();
    return cancelled;
}
window.leadBulkCancel = () => { if (running) running.cancel = true; };

const hasSite = (l) => String(l.website || '').trim().length > 3;
const hasEmail = (l) => String(l.email || '').trim().length > 3;
const hasPhone = (l) => String(l.phone || l.phone_number || '').replace(/\D/g, '').length >= 10;

window.leadBulkRun = async (kind) => {
    if (running) return;
    const all = selectedLeads();
    const cfg = {
        website: { pick: l => !hasSite(l), skip: 'ont déjà un site', label: 'Recherche des sites', cost: 0.035, what: 'Recherche Google Maps du site officiel' },
        email: { pick: l => !hasEmail(l), skip: 'ont déjà un courriel', label: 'Recherche des courriels', cost: 0.003, what: 'Recherche Google du courriel publié (Facebook, site, annuaires)' },
        contacts: { pick: l => hasSite(l), skip: 'n\'ont pas de site', label: 'Lecture des sites', cost: 0, what: 'Lecture du site de chaque lead (téléphone, courriel, réseaux sociaux; rien n\'est remplacé)' },
        phones: { pick: l => hasPhone(l), skip: 'n\'ont pas de numéro', label: 'Qualification des numéros', cost: 0.005, what: 'Vérification mobile / ligne fixe de chaque numéro' }
    }[kind];
    if (!cfg) return;
    const todo = all.filter(cfg.pick);
    const skipped = all.length - todo.length;
    if (!todo.length) { toast(`Rien à faire : les ${all.length} leads sélectionnés ${cfg.skip}.`, 'warning'); return; }
    if (todo.length > MAX_RUN) { toast(`Maximum ${MAX_RUN} leads par action (${todo.length} sélectionnés). Réduisez la sélection.`, 'warning'); return; }
    const cost = cfg.cost ? ` Coût estimé : ~${(todo.length * cfg.cost).toFixed(2)} $.` : '';
    const ok = await window.erpConfirm(`${cfg.what} pour <b>${todo.length}</b> lead${todo.length > 1 ? 's' : ''}${skipped ? ` (${skipped} ignoré${skipped > 1 ? 's' : ''} : ${cfg.skip})` : ''}.${cost}`, cfg.label);
    if (!ok) return;

    let found = 0, failed = 0;
    let cancelled;
    if (kind === 'phones') {
        // the server checks 15 numbers per call
        const chunks = [];
        for (let k = 0; k < todo.length; k += 15) chunks.push(todo.slice(k, k + 15));
        running = { label: cfg.label, done: 0, total: todo.length, cancel: false };
        renderBar();
        for (const ch of chunks) {
            if (running.cancel) break;
            try {
                const r = await post('/api/leads/batch-validate-phones', { leadIds: ch.map(l => l.id) });
                (r.results || []).forEach(x => {
                    if (!x.leadId) return;
                    ctx.sync(x.leadId, { phone_type: x.phone_type, sms_eligible: x.sms_eligible, carrier_name: x.carrier_name || null });
                    found++;
                });
            } catch (_) { failed += ch.length; }
            running.done += ch.length;
            renderBar();
        }
        cancelled = running.cancel;
        running = null;
        paint();
    } else {
        cancelled = await runEach(cfg.label, todo, async (l) => {
            if (kind === 'website') {
                const r = await post(`/api/leads/${encodeURIComponent(l.id)}/find-website`);
                if (!r.success) { failed++; return; }
                if (r.found && r.updates) { ctx.sync(l.id, r.updates); if (r.updates.website) found++; }
            } else if (kind === 'email') {
                const r = await post(`/api/leads/${encodeURIComponent(l.id)}/find-public-email`);
                if (!r.success) { failed++; return; }
                if (r.found && r.applied) { ctx.sync(l.id, { email: r.email }); found++; }
            } else if (kind === 'contacts') {
                const r = await post(`/api/leads/${encodeURIComponent(l.id)}/enrich-contacts`);
                if (!r.success) { failed++; return; }
                if (r.updated) { ctx.sync(l.id, r.updates || {}); found++; }
            }
        });
    }
    const verb = { website: 'site trouvé', email: 'courriel trouvé', contacts: 'lead enrichi', phones: 'numéro qualifié' }[kind];
    toast(`${cancelled ? 'Arrêté. ' : ''}${found} ${verb}${found > 1 ? 's' : ''} sur ${todo.length}${failed ? ` · ${failed} erreur${failed > 1 ? 's' : ''}` : ''}.`, found ? 'success' : 'warning');
    ctx.rerender();
};

window.leadBulkStatus = async (status) => {
    if (!status || running) return;
    const leads = selectedLeads();
    if (!leads.length) return;
    const label = (STATUSES.find(s => s[0] === status) || [, status])[1];
    let warn = '';
    if (status === 'APPROVED') {
        const auto = leads.filter(l => l.outreach_hold !== true).length;
        if (auto) warn = `<br><br><b style="color:#FBBF24">Attention :</b> ${auto} de ces leads ne sont pas exclus de la prospection auto. Approuvés, ceux qui ont un mobile peuvent recevoir la séquence SMS automatique.`;
    }
    if (STOP_SEQUENCE.includes(status)) warn += '<br><br>Les séquences en cours de ces leads seront arrêtées.';
    const ok = await window.erpConfirm(`Passer <b>${leads.length}</b> lead${leads.length > 1 ? 's' : ''} au statut <b>${esc(label)}</b> ?${warn}`, 'Changer le statut');
    if (!ok) return;

    const now = new Date().toISOString();
    const patch = { status, updated_at: now, updatedAt: now };
    if (STOP_SEQUENCE.includes(status)) {
        Object.assign(patch, { nextStepDue: null, nextStepNumber: null, sequenceStatus: status === 'MEETING_SCHEDULED' ? 'STOPPED_MEETING' : (status === 'INTERESTED' ? 'STOPPED_REPLIED' : 'STOPPED_MANUAL') });
    }
    try {
        for (let k = 0; k < leads.length; k += 400) {
            const b = writeBatch(ctx.db);
            leads.slice(k, k + 400).forEach(l => b.update(doc(ctx.db, 'leads', l.id), patch));
            await b.commit();
        }
        // Active sequence instances are stopped on the server too (same as the single-lead status change)
        if (STOP_SEQUENCE.includes(status)) {
            const active = leads.filter(l => l.activeSequenceId || l.sequence_id || /ACTIVE|RUNNING|PENDING/i.test(String(l.sequenceStatus || '')));
            await Promise.all(active.map(l => post('/api/sequences/stop', { leadId: l.id }).catch(() => {})));
        }
        leads.forEach(l => ctx.sync(l.id, patch));
        selected.clear();
        ctx.refreshCounts();
        ctx.rerender();
        toast(`${leads.length} lead${leads.length > 1 ? 's' : ''} → ${label}.`, 'success');
    } catch (e) {
        toast(`Erreur : ${e.message}`, 'error');
    }
};

window.leadBulkAssign = async (sellerId) => {
    if (!sellerId || running) return;
    const leads = selectedLeads();
    if (!leads.length) return;
    const unassign = sellerId === '__none';
    const seller = unassign ? null : (sellers || []).find(m => m.id === sellerId);
    if (!unassign && !seller) return;
    const n = `<b>${leads.length}</b> lead${leads.length > 1 ? 's' : ''}`;
    const already = unassign ? 0 : leads.filter(l => l.assignedSellerId && l.assignedSellerId !== sellerId).length;
    const ok = await window.erpConfirm(unassign
        ? `Retirer l'attribution de ${n} : ils ne seront plus dans l'Espace vendeur.`
        : `Attribuer ${n} à <b>${esc(seller.name)}</b> : ils apparaîtront dans son Espace vendeur. Aucun SMS n'est envoyé.${already ? `<br><br>${already} sont déjà attribués à quelqu'un d'autre et seront réattribués.` : ''}`,
    unassign ? "Retirer l'attribution" : 'Attribuer à un vendeur');
    if (!ok) return;
    const now = new Date().toISOString();
    const callStatuses = ['TO_CALL', 'NO_ANSWER', 'CALLBACK', 'BOOKED', 'NOT_INTERESTED'];
    const patchFor = (l) => unassign
        ? { assigned_agent_id: '', assignedSellerId: null, assignedSellerName: null, updated_at: now }
        : {
            assigned_agent_id: sellerId, assignedSellerId: sellerId, assignedSellerName: seller.name,
            assignedAt: l.assignedSellerId === sellerId && l.assignedAt ? l.assignedAt : now,
            sellerCallStatus: callStatuses.includes(l.sellerCallStatus) ? l.sellerCallStatus : 'TO_CALL',
            updated_at: now
        };
    try {
        for (let k = 0; k < leads.length; k += 400) {
            const b = writeBatch(ctx.db);
            leads.slice(k, k + 400).forEach(l => b.update(doc(ctx.db, 'leads', l.id), patchFor(l)));
            await b.commit();
        }
        leads.forEach(l => ctx.sync(l.id, patchFor(l)));
        selected.clear();
        ctx.rerender();
        toast(unassign
            ? `Attribution retirée pour ${leads.length} lead${leads.length > 1 ? 's' : ''}.`
            : `${leads.length} lead${leads.length > 1 ? 's' : ''} attribué${leads.length > 1 ? 's' : ''} à ${seller.name}.`, 'success');
    } catch (e) {
        toast(`Erreur : ${e.message}`, 'error');
    }
};

window.leadBulkMore = async (action) => {
    if (!action || running) return;
    const leads = selectedLeads();
    if (!leads.length) return;
    const copy = async (list, what) => {
        const text = [...new Set(list.filter(Boolean))].join('\n');
        if (!text) { toast(`Aucun ${what} dans la sélection.`, 'warning'); return; }
        await navigator.clipboard.writeText(text).catch(() => {});
        toast(`${text.split('\n').length} ${what}${text.includes('\n') ? 's' : ''} copié${text.includes('\n') ? 's' : ''}.`, 'success');
    };
    if (action === 'copy_phones') return copy(leads.map(l => l.phone || l.phone_number), 'téléphone');
    if (action === 'copy_emails') return copy(leads.map(l => l.email), 'courriel');
    if (action === 'copy_demos') return copy(leads.map(l => ctx.demoUrl(l)), 'lien');
    if (action === 'csv') return exportCsv(leads);
    if (action === 'hold' || action === 'unhold') {
        const hold = action === 'hold';
        const ok = await window.erpConfirm(hold
            ? `Exclure <b>${leads.length}</b> lead${leads.length > 1 ? 's' : ''} de la prospection automatique (audit, SMS et courriels auto). Vous pourrez toujours les contacter à la main.`
            : `Remettre <b>${leads.length}</b> lead${leads.length > 1 ? 's' : ''} dans la prospection automatique : ils pourront être audités et recevoir les séquences SMS / courriel automatiques.`,
        hold ? 'Exclure de la prospection auto' : 'Remettre dans la prospection auto');
        if (!ok) return;
        const patch = hold ? { outreach_hold: true, outreach_hold_reason: 'manual' } : { outreach_hold: false, outreach_hold_reason: null };
        try {
            for (let k = 0; k < leads.length; k += 400) {
                const b = writeBatch(ctx.db);
                leads.slice(k, k + 400).forEach(l => b.update(doc(ctx.db, 'leads', l.id), patch));
                await b.commit();
            }
            leads.forEach(l => ctx.sync(l.id, patch));
            toast(`${leads.length} lead${leads.length > 1 ? 's' : ''} ${hold ? 'exclu(s) de' : 'remis dans'} la prospection auto.`, 'success');
            ctx.rerender();
        } catch (e) { toast(`Erreur : ${e.message}`, 'error'); }
    }
};

function exportCsv(leads) {
    const cols = [
        ['Entreprise', l => l.business_name || l.name], ['Téléphone', l => l.phone || l.phone_number], ['Courriel', l => l.email],
        ['Site web', l => l.website], ['Démo', l => ctx.demoUrl(l)], ['Ville', l => l.city], ['Province/État', l => l.state || l.province],
        ['Adresse', l => l.address], ['Catégorie', l => l.category], ['Statut', l => ctx.statusLabel(l.status)],
        ['Type de ligne', l => l.phone_type], ['Dirigeant', l => l.dm_name], ['Créé le', l => (l.created_at || '').slice(0, 10)]
    ];
    const cell = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csv = '﻿' + [cols.map(c => c[0]).join(','), ...leads.map(l => cols.map(c => cell(c[1](l))).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `leads-${new Date().toISOString().slice(0, 10)}-${leads.length}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`${leads.length} leads exportés.`, 'success');
}
