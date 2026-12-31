import { db } from '../firebase-config.js';
import { collection, query, orderBy, getDocs, addDoc, where, doc, updateDoc, getDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { t } from '../services/translationService.js';

// --- INIT ---
export async function initCRM() {
    console.log('Initializing CRM...');
    const container = document.getElementById('view-crm');
    if (!container) return;

    container.innerHTML = `
        <style>
            /* Phones: less margin, compact header, one clean line per client (name, then company · email) */
            @media (max-width:600px){
                #view-crm{margin:-14px -14px 0;width:calc(100% + 28px)}
                #view-crm .crm-head{gap:10px;margin-bottom:12px!important;align-items:flex-start!important}
                #view-crm .crm-head .text-h{font-size:1.2rem!important;gap:8px!important}
                #view-crm .crm-head .text-h .material-icons{font-size:1.4rem!important}
                #view-crm .crm-head .text-sm{font-size:.78rem}
                #view-crm .crm-head .btn{padding:0 12px;height:40px;font-size:.8rem;white-space:nowrap}
                #view-crm .form-group{margin-bottom:12px!important}
                #client-list{gap:8px!important}
                #client-list .client-item{padding:12px!important;gap:10px;border-radius:12px}
                #client-list .ci-l{gap:10px!important;min-width:0;flex:1}
                #client-list .ci-l .avatar{width:36px!important;height:36px!important;flex-shrink:0}
                #client-list .ci-t{min-width:0}
                #client-list .ci-t>div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
                #client-list .ci-r{flex-direction:column;align-items:flex-end!important;gap:5px!important;flex-shrink:0}
                #client-list .ci-r .badge{padding:2px 8px!important;font-size:10px!important}
            }
        </style>
        <div class="view-header crm-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 2rem;">
            <div>
                <div class="text-h text-gold" style="font-size: 1.5rem; display:flex; align-items:center; gap:10px;">
                    <span class="material-icons" style="font-size: 1.8rem;">groups</span> 
                    <span data-i18n="crm_title">${t('crm_title')}</span>
                </div>
                <div class="text-sm text-muted">Manage your client relationships and financials.</div>
            </div>
            <button class="btn btn-primary" id="btn-add-client" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                <span class="material-icons">person_add</span> <span data-i18n="crm_new_client">${t('crm_new_client')}</span>
            </button>
        </div>

        <div class="form-group" style="margin-bottom: 1.5rem;">
            <div style="position:relative;">
                <input type="text" id="crm-search" class="form-input" placeholder="${t('crm_search_placeholder')}" style="padding-left: 40px;">
                <span class="material-icons text-muted" style="position:absolute; left:12px; top:50%; transform:translateY(-50%); font-size:20px;">search</span>
            </div>
        </div>

        <div id="client-list" class="crm-grid" style="display: flex; flex-direction: column; gap: 10px;">
            <div class="text-center text-muted" style="padding: 2rem;">
                <span class="material-icons rotating" style="color:var(--gold);">refresh</span>
                <p>${t('crm_loading')}</p>
            </div>
        </div>
        
        <!-- Modal Container for CRM -->
        <div id="crm-modal-host"></div>
    `;

    loadClients();

    // Event Listeners
    document.getElementById('crm-search').addEventListener('input', (e) => handleSearch(e));
    document.getElementById('btn-add-client').addEventListener('click', () => openNewClientModal());
}

function getLevenshteinDistance(a, b) {
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;
    const matrix = [];
    for (let i = 0; i <= b.length; i++) matrix[i] = [i];
    for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
    for (let i = 1; i <= b.length; i++) {
        for (let j = 1; j <= a.length; j++) {
            if (b.charAt(i - 1) === a.charAt(j - 1)) {
                matrix[i][j] = matrix[i - 1][j - 1];
            } else {
                matrix[i][j] = Math.min(matrix[i - 1][j - 1] + 1, Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1));
            }
        }
    }
    return matrix[b.length][a.length];
}

function handleSearch(e) {
    const term = e.target.value.toLowerCase().trim();
    const items = document.querySelectorAll('.client-item');
    items.forEach(item => {
        if (term.length === 0) {
            item.style.display = 'flex';
            return;
        }
        const text = item.innerText.toLowerCase();
        // Exact
        if (text.includes(term)) {
            item.style.display = 'flex';
            return;
        }
        // Fuzzy
        const words = text.split(/[\s•]+/);
        const isMatch = words.some(word => {
            if (Math.abs(word.length - term.length) > 3) return false;
            const maxDist = term.length > 4 ? 2 : 1;
            return getLevenshteinDistance(term, word) <= maxDist;
        });
        item.style.display = isMatch ? 'flex' : 'none';
    });
}

// --- RENDER LOGIC ---

async function loadClients() {
    try {
        const q = query(collection(db, "clients"), orderBy("createdAt", "desc"));
        const querySnapshot = await getDocs(q);
        const listContainer = document.getElementById('client-list');
        if (!listContainer) return;

        if (querySnapshot.empty) {
            listContainer.innerHTML = `
                <div class="card p-5 text-center border-dashed" style="opacity: 0.6; border-color: var(--border);">
                    <span class="material-icons text-muted" style="font-size: 3rem; margin-bottom: 1rem;">person_off</span>
                    <div class="text-h text-muted">${t('crm_no_clients')}</div>
                </div>`;
            return;
        }

        listContainer.innerHTML = '';
        querySnapshot.forEach((docSnap) => {
            const client = docSnap.data();
            const clientJson = encodeURIComponent(JSON.stringify({ ...client, id: docSnap.id }));

            const card = document.createElement('div');
            card.className = 'card client-item clickable';
            card.style.cssText = `display:flex; justify-content:space-between; align-items:center; padding: 1rem 1.5rem; transition: transform 0.2s;`;
            card.onclick = () => openCRMDetail(clientJson);
            card.onmouseover = () => { card.style.transform = 'translateX(5px)'; card.style.background = 'var(--bg-card-hover)'; };
            card.onmouseout = () => { card.style.transform = 'translateX(0)'; card.style.background = 'var(--bg-card)'; };

            card.innerHTML = `
                <div class="ci-l" style="display:flex; align-items:center; gap: 15px;">
                    <div class="avatar" style="width:42px; height:42px; border-radius:50%; background:rgba(223, 165, 58, 0.1); color:var(--gold); display:flex; align-items:center; justify-content:center; font-weight:bold; border: 1px solid rgba(223, 165, 58, 0.2);">
                        ${(client.name || '?').charAt(0)}
                    </div>
                    <div class="ci-t">
                        <div class="text-h" style="font-size:1rem; margin:0; color:var(--text-main); font-weight:600;">${client.name}</div>
                        <div class="text-sm text-muted">${client.company} <span style="opacity:0.5; margin: 0 4px;">•</span> ${client.email || t('crm_no_email')}</div>
                    </div>
                </div>
                <div class="ci-r" style="display:flex; align-items:center; gap: 8px;">
                    <span class="badge" style="background:rgba(223,165,58,0.12); color:var(--gold); font-size:10px; font-weight:700; padding:3px 7px; border-radius:4px; border:1px solid rgba(223,165,58,0.25);">
                        🌐 ${(client.preferredLanguage || 'fr').toUpperCase()}
                    </span>
                    <div class="badge ${client.status === 'Active' ? 'badge-gold' : (client.status === 'Lead' ? 'badge-blue' : 'badge-grey')}" style="padding: 4px 12px; font-size: 11px;">
                        ${client.status === 'Active' ? t('crm_status_active') : (client.status === 'Lead' ? t('crm_status_prospect') : (client.status === 'Inactive' ? t('crm_status_inactive') : client.status))}
                    </div>
                </div>
            `;
            listContainer.appendChild(card);
        });

    } catch (e) {
        console.error("Error loading clients: ", e);
    }
}

// --- MODAL LOGIC ---

// Client sheet: crm_client_sheet.js draws it, this loads the data and wires the actions
// The sheet lives on <body>: inside the page, a parent of the CRM view moves "fixed" elements (it was offset and cut)
const sheetHost = () => {
    let h = document.getElementById('crm-sheet-host');
    if (!h) { h = document.createElement('div'); h.id = 'crm-sheet-host'; document.body.appendChild(h); }
    return h;
};
const closeDetail = () => { const h = document.getElementById('crm-sheet-host'); if (h) h.innerHTML = ''; };
// Leaving the Clients page closes the sheet
window.addEventListener('hashchange', () => { if (location.hash.split('?')[0] !== '#crm') closeDetail(); });

async function ensureTaxRules() {
    // The Sales screen loads the tax rules; from here, read them once
    if (window.salesSettings?.taxRules?.length) return;
    try {
        const s = await getDoc(doc(db, 'settings', 'sales'));
        if (s.exists()) window.salesSettings = { snippets: {}, ...(window.salesSettings || {}), ...s.data(), taxRules: s.data().taxRules || [] };
    } catch (_) { }
}

// Go to a page, then run an action once its module is on screen
function goThen(hash, ready, run) {
    if (location.hash.split('?')[0] !== hash) location.hash = hash;
    let n = 0;
    const tick = () => { if (ready()) setTimeout(run, 150); else if (n++ < 40) setTimeout(tick, 100); };
    tick();
}

async function openQuoteFor(client, quote) {
    let host = document.getElementById('global-sales-modal-host');
    if (!host) { host = document.createElement('div'); host.id = 'global-sales-modal-host'; document.body.appendChild(host); }
    const { openQuoteEditor } = await import('./quote_editor.js?v=20261230a');
    const reopen = () => window.openCRMDetail(encodeURIComponent(JSON.stringify(client)));
    const ctx = {
        host,
        onClose: () => { host.innerHTML = ''; reopen(); },
        onOpenInvoice: (inv) => { host.innerHTML = ''; openInvoice(inv); }
    };
    closeDetail();
    if (quote) return openQuoteEditor(quote, ctx);
    const rules = window.salesSettings?.taxRules || [];
    const rule = rules.find(r => r.province === client.defaultTaxProvince)
        || rules.find(r => `${client.state || ''} ${client.city || ''}`.toLowerCase().includes(String(r.province).toLowerCase()));
    openQuoteEditor(null, {
        ...ctx,
        prefill: {
            clientId: client.id, clientName: client.name || '', clientCompany: client.company || '',
            clientEmail: client.email || '', clientPhone: client.phone || '', clientAddress: client.address || '',
            clientCity: [client.city, client.state].filter(Boolean).join(', ') + (client.zip ? ` ${client.zip}` : ''),
            clientLanguage: client.preferredLanguage === 'en' ? 'en' : 'fr',
            ...(rule ? { taxProvince: rule.province, taxes: rule.taxes.map(x => ({ name: x.name, rate: Number(x.rate) || 0, ...(x.number ? { number: x.number } : {}) })) } : {})
        }
    });
}

function openInvoice(inv) {
    closeDetail();
    goThen('#sales',
        () => typeof window.openSalesEditor === 'function' && typeof window.switchSalesTab === 'function' && document.querySelector('#view-sales.active #btn-sales-main-action'),
        () => { window.switchSalesTab('invoices'); window.openSalesEditor(encodeURIComponent(JSON.stringify(inv)).replace(/'/g, '%27')); });
}

window.openCRMDetail = async (json) => {
    const client = JSON.parse(decodeURIComponent(json));
    const host = sheetHost();

    // Loading state first
    host.innerHTML = `
        <div class="crm-modal-overlay" style="z-index: 10000; background: var(--bg-dark); display: flex; align-items: center; justify-content: center; padding: 0; left: ${(() => { const m = document.getElementById('main-content'); return m && innerWidth >= 1024 ? Math.max(0, Math.round(m.getBoundingClientRect().left)) : 0; })()}px; width: auto; right: 0;">
            <div class="text-gold" style="display:flex; align-items:center; gap:10px;">
                <span class="material-icons rotating">refresh</span> ${t('btn_loading')}
            </div>
        </div>
    `;

    const [quotes, invoices, { openClientSheet }] = await Promise.all([
        fetchClientDocs('quotes', client),
        fetchClientDocs('invoices', client),
        import('./crm_client_sheet.js?v=4'),
        ensureTaxRules()
    ]);

    openClientSheet(host, client, {
        quotes, invoices,
        taxRules: window.salesSettings?.taxRules || [],
        onSave: (values) => saveClient(client.id, values),
        onBook: () => window.bookCallFor({ clientId: client.id, lang: client.preferredLanguage === 'en' ? 'en' : 'fr', prefill: { name: client.name || '', company: client.company || '', email: client.email || '', phone: client.phone || '' } }),
        onSms: typeof window.openSmsOutreachModal === 'function' ? () => window.openSmsOutreachModal(null, client.phone || '', client.name || client.company || '', client.preferredLanguage || 'fr') : null,
        onNewQuote: () => openQuoteFor(client, null),
        onOpenQuote: (q) => openQuoteFor(client, q),
        onOpenInvoice: (inv) => openInvoice(inv)
    });
};

window.openNewClientModal = () => {
    const host = document.getElementById('crm-modal-host');
    host.innerHTML = `
        <div class="crm-modal-overlay" style="z-index: 10000; background: rgba(0,0,0,0.85); display: flex; align-items: center; justify-content: center; backdrop-filter: blur(4px);" onclick="if(event.target === this) document.getElementById('crm-modal-host').innerHTML=''">
            <div class="card" style="width: 500px; max-width: 95vw; background: var(--bg-dark); padding: 0; box-shadow: 0 25px 50px rgba(0,0,0,0.5); overflow: hidden;" onclick="event.stopPropagation()">
                <div style="padding: 20px 25px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; background: var(--bg-card);">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span class="material-icons text-gold">person_add</span>
                        <h2 class="text-h" style="margin:0; font-size:1.2rem;">${t('crm_new_client')}</h2>
                    </div>
                    <button class="icon-btn" onclick="document.getElementById('crm-modal-host').innerHTML=''"><span class="material-icons">close</span></button>
                </div>

                <form id="new-client-form" onsubmit="handleNewClientSubmit(event)" style="padding: 25px; display: flex; flex-direction: column; gap: 15px;">
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted tracking-wider">${t('crm_name')} *</label>
                        <input type="text" id="new-client-name" class="form-input" required placeholder="John Doe">
                    </div>
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted tracking-wider">${t('crm_company_name')} *</label>
                        <input type="text" id="new-client-company" class="form-input" required placeholder="Acme Inc.">
                    </div>
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted tracking-wider">${t('crm_email')}</label>
                        <input type="email" id="new-client-email" class="form-input" placeholder="john@example.com">
                    </div>
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted tracking-wider">${t('crm_phone')}</label>
                        <input type="text" id="new-client-phone" class="form-input" placeholder="+1...">
                    </div>
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted tracking-wider">Initial Status</label>
                        <select id="new-client-status" class="form-input" style="background:var(--bg-dark); border:1px solid var(--border); color:var(--text-main);">
                            <option value="Lead">${t('crm_status_prospect')}</option>
                            <option value="Active">${t('crm_status_active')}</option>
                        </select>
                    </div>

                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted tracking-wider">Default Tax Province</label>
                        <select id="new-client-tax-province" class="form-input" style="background:var(--bg-dark); border:1px solid var(--border); color:var(--text-main);">
                            <option value="">None (Follow Address)</option>
                            ${(window.salesSettings?.taxRules || []).map(r => `
                                <option value="${r.province}">${r.province}</option>
                            `).join('')}
                        </select>
                    </div>

                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted tracking-wider">Preferred Communication Language</label>
                        <select id="new-client-preferred-language" class="form-input" style="background:var(--bg-dark); border:1px solid var(--border); color:var(--text-main);">
                            <option value="fr" selected>Français (French)</option>
                            <option value="en">English (Anglais)</option>
                        </select>
                        <div class="text-xs text-muted mt-1" style="font-style:italic;">All emails and subscription invitations will default to this language.</div>
                    </div>

                    <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 15px;">
                        <button type="button" class="btn btn-secondary" onclick="document.getElementById('crm-modal-host').innerHTML=''">Cancel</button>
                        <button type="submit" class="btn btn-primary" id="btn-save-new-client">
                            <span class="material-icons" style="font-size:18px;">check</span> Create Client
                        </button>
                    </div>
                </form>
            </div>
        </div>
    `;
};

window.handleNewClientSubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById('new-client-name').value;
    const company = document.getElementById('new-client-company').value;
    const email = document.getElementById('new-client-email').value;
    const phone = document.getElementById('new-client-phone').value;
    const status = document.getElementById('new-client-status').value;
    const defaultTaxProvince = document.getElementById('new-client-tax-province').value;
    const preferredLanguage = document.getElementById('new-client-preferred-language')?.value || 'fr';

    const btn = document.getElementById('btn-save-new-client');
    btn.disabled = true;
    btn.innerHTML = '<span class="material-icons rotating">refresh</span> Creating...';

    try {
        await addDoc(collection(db, "clients"), {
            name, company, email, phone, status, defaultTaxProvince, preferredLanguage,
            createdAt: new Date().toISOString()
        });
        window.showToast(t('crm_add_success'), "success");
        document.getElementById('crm-modal-host').innerHTML = '';
        loadClients();
    } catch (error) {
        console.error("Error creating client:", error);
        window.showToast(t('crm_add_error'), "error");
        btn.disabled = false;
        btn.innerHTML = '<span class="material-icons">check</span> Create Client';
    }
};

// Linked by the client file (clientId); documents made before that link existed are found by exact name
async function fetchClientDocs(collectionName, client) {
    try {
        const col = collection(db, collectionName);
        const snaps = await Promise.all([
            getDocs(query(col, where("clientId", "==", client.id))),
            ...(client.name ? [getDocs(query(col, where("clientName", "==", client.name)))] : [])
        ]);
        const docs = new Map();
        // Same name but linked to another file: not this client's
        snaps.forEach(s => s.forEach(d => { const x = { ...d.data(), id: d.id }; if (!x.clientId || x.clientId === client.id) docs.set(d.id, x); }));
        return [...docs.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    } catch (e) {
        console.error(`Error fetching ${collectionName}:`, e);
        return [];
    }
}

async function saveClient(id, values) {
    try {
        await updateDoc(doc(db, "clients", id), { ...values, updatedAt: new Date().toISOString() });
        window.showToast(t('crm_save_success'), "success");
        loadClients();
        closeDetail();
    } catch (e) {
        console.error("Error updating client:", e);
        window.showToast(t('crm_save_error'), "error");
        throw e;
    }
}

export async function addClient(clientData) {
    try {
        await addDoc(collection(db, "clients"), {
            ...clientData,
            createdAt: new Date().toISOString()
        });
        loadClients();
        return true;
    } catch (e) {
        console.error("Error adding client: ", e);
        return false;
    }
}
