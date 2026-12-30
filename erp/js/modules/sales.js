import { db, auth } from '../firebase-config.js';
import { collection, query, where, getDocs, getDoc, setDoc, updateDoc, deleteDoc, doc, addDoc, orderBy } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { t } from '../services/translationService.js';
import { erpConfirm } from '../services/uiService.js';
import './quote_opens.js?v=1';

// Global State
let currentTab = 'quotes'; // 'quotes' | 'invoices'

const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1')
    ? 'http://localhost:5000'
    : '';

// --- INIT ---
export async function initSales() {
    console.log('Initializing Sales Module...');
    const container = document.getElementById('view-sales');

    // Inject local styles if not exists
    if (!document.getElementById('sales-styles')) {
        const style = document.createElement('style');
        style.id = 'sales-styles';
        style.innerHTML = `
            .tab-btn {
                background: transparent;
                border: none;
                color: var(--text-muted);
                padding: 10px 20px;
                cursor: pointer;
                font-size: 1rem;
                border-bottom: 2px solid transparent;
                transition: all 0.3s;
                font-weight: 500;
            }
            .tab-btn:hover { color: var(--text-main); }
            .tab-btn.active {
                color: var(--gold);
                border-bottom-color: var(--gold);
            }
            .sales-item {
                display: flex; 
                justify-content: space-between; 
                align-items: center; 
                padding: 1.2rem;
                border-bottom: 1px solid var(--border);
                background: var(--bg-card);
                cursor: pointer;
                transition: all 0.2s;
            }
            .sales-item:first-child { border-top-left-radius: 12px; border-top-right-radius: 12px; }
            .sales-item:last-child { border-bottom-left-radius: 12px; border-bottom-right-radius: 12px; border-bottom: none; }
            .sales-item:hover {
                background: var(--bg-card-hover);
                padding-left: 1.5rem; /* Slide effect */
            }
            .badge-status {
                padding: 4px 10px;
                border-radius: 20px;
                font-size: 0.75rem;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.5px;
            }
            .status-draft { background: rgba(255, 255, 255, 0.1); color: var(--text-muted); }
            .status-sent { background: rgba(49, 204, 236, 0.15); color: var(--info); }
            .status-accepted { background: rgba(33, 186, 69, 0.15); color: var(--success); }
            .status-paid { background: rgba(33, 186, 69, 0.25); color: #21BA45; border: 1px solid #21BA45; }
            .status-rejected { background: rgba(193, 0, 21, 0.15); color: var(--danger); }
            
            /* PDF Preview Styles */
            .pdf-preview-container {
                background: white; 
                color: black; 
                padding: 40px; 
                font-family: 'Helvetica', sans-serif;
                margin: 0 auto;
                max-width: 800px;
                box-shadow: 0 0 50px rgba(0,0,0,0.5);
            }
        `;
        document.head.appendChild(style);
    }

    container.innerHTML = `
        <style>
            /* Phones: less margin, compact title and button, tabs scroll sideways instead of being cut */
            @media (max-width:600px){
                #view-sales{margin:-14px -14px 0;width:calc(100% + 28px)}
                #view-sales .sl-top{gap:10px;margin-bottom:12px!important}
                #view-sales .sl-top .text-h{font-size:1.2rem!important;gap:8px!important;min-width:0}
                #view-sales .sl-top .text-h .material-icons{font-size:1.4rem!important}
                #view-sales .sl-top .btn{padding:0 14px;height:40px;font-size:.82rem;white-space:nowrap}
                #view-sales .sl-tabs{gap:4px!important;margin-bottom:12px!important;overflow-x:auto;flex-wrap:nowrap;scrollbar-width:none;-webkit-overflow-scrolling:touch}
                #view-sales .sl-tabs::-webkit-scrollbar{display:none}
                #view-sales .sl-tabs .tab-btn{flex-shrink:0;white-space:nowrap;padding:10px 12px;font-size:.88rem}
                #sales-list-container .card{border-radius:12px}
            }
            /* Phones: the document editor stacks (settings, then lines), the actions become a bar at the bottom */
            @media (max-width:820px){
                #sales-editor-root{flex-direction:column!important;overflow-y:auto!important;gap:0!important;height:100dvh!important;padding-bottom:84px}
                #sales-editor-root>.se-side{width:100%!important;border-radius:0!important;flex-shrink:0}
                #sales-editor-root>.se-side>div:last-child{overflow:visible!important;padding:14px 12px!important}
                #sales-editor-root>.se-side>div:first-child{padding:14px 12px!important}
                #sales-editor-root>.se-main{padding:0 10px!important;flex:none!important}
                #sales-editor-root>.se-main>div:first-child{padding:12px 0!important;flex-wrap:wrap;gap:8px}
                .se-actions{left:0!important;right:0!important;bottom:0!important;gap:8px!important;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--bg-dark) 92%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-top:1px solid var(--border)}
                .se-actions .btn{flex:1;justify-content:center;padding:12px 10px!important;font-size:.95rem!important;box-shadow:none!important}
            }
        </style>
        <div class="top-actions sl-top" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem;">
            <div class="text-h text-gold" style="font-size: 1.5rem; display:flex; align-items:center; gap:10px;">
                <span class="material-icons" style="font-size: 1.8rem;">receipt_long</span> <span data-i18n="sales_title">Sales & Billing</span>
            </div>
            <div id="sales-top-actions" style="display:flex; gap:10px;">
                <button class="btn btn-primary" id="btn-sales-main-action" onclick="openSalesEditor('new')" style="display:flex; align-items:center; gap:5px;">
                    <span class="material-icons">add</span> ${t('sales_new_quote')}
                </button>
            </div>
        </div>

        <div class="tabs-container sl-tabs" style="display:flex; gap:1rem; margin-bottom:1.5rem; border-bottom: 1px solid var(--border);">
            <button class="tab-btn ${currentTab === 'quotes' ? 'active' : ''}" id="tab-quotes" onclick="switchSalesTab('quotes')">${t('sales_quotes')}</button>
            <button class="tab-btn ${currentTab === 'invoices' ? 'active' : ''}" id="tab-invoices" onclick="switchSalesTab('invoices')">${t('sales_invoices')}</button>
            <button class="tab-btn ${currentTab === 'subscriptions' ? 'active' : ''}" id="tab-subscriptions" onclick="switchSalesTab('subscriptions')">Subscriptions</button>
            <button class="tab-btn ${currentTab === 'catalog' ? 'active' : ''}" id="tab-catalog" onclick="switchSalesTab('catalog')">${QL('Catalogue de prix', 'Price catalog')}</button>
            <button class="tab-btn ${currentTab === 'settings' ? 'active' : ''}" id="tab-settings" onclick="switchSalesTab('settings')">${t('sales_settings')}</button>
        </div>

        <div id="sales-list-container">
            <div class="text-center text-muted" style="padding: 3rem;">${t('sales_loading')}</div>
        </div>

        <div id="sales-modal-host"></div>
    `;

    // Load Settings First (Async but don't block render of list)
    loadSalesSettings().then(() => {
        if (currentTab === 'settings') renderSalesSettings();
        else if (currentTab === 'catalog') renderPriceCatalog();
        else if (currentTab === 'subscriptions') loadSubscriptionsList();
        else loadSalesList();
        reopenLastQuote();
    });

    // Check for payment redirect feedback
    const urlParams = new URLSearchParams(window.location.hash.split('?')[1]);
    if (urlParams.get('payment') === 'success') {
        window.showToast("Payment Successful! Invoice updated.", "success");
        window.location.hash = window.location.hash.split('?')[0];
    } else if (urlParams.get('payment') === 'cancelled') {
        window.showToast("Payment cancelled.", "normal");
        window.location.hash = window.location.hash.split('?')[0];
    } else if (urlParams.get('subscription') === 'cancelled') {
        window.showToast("Subscription setup cancelled.", "normal");
        window.location.hash = window.location.hash.split('?')[0];
    }
}

/** After a page refresh, reopen the quote that was open in the editor (sessionStorage, set by quote_editor.js). */
async function reopenLastQuote() {
    try {
        const { lastOpenQuote } = await import('./quote_editor.js?v=20261230a');
        const last = lastOpenQuote();
        if (!last?.id || last.view !== '#sales' || document.querySelector('.qe')) return;
        const snap = await getDoc(doc(db, 'quotes', last.id));
        if (!snap.exists()) return;
        if (currentTab !== 'quotes') window.switchSalesTab('quotes');
        window.openSalesEditor(encodeURIComponent(JSON.stringify({ ...snap.data(), id: last.id })).replace(/'/g, '%27'));
    } catch (e) { console.warn('[Sales] Reopen quote failed:', e.message); }
}

// Global Settings State
window.salesSettings = {
    snippets: {},
    paymentInfo: '',
    taxId: '', // Legacy, kept for fallback
    taxRules: [] // [{ province: 'Quebec', taxes: [{name: 'TPS', rate: 5.0, number: '...'}] }]
};

window.switchSalesTab = (tab) => {
    currentTab = tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    const activeTabEl = document.getElementById(`tab-${tab}`);
    if (activeTabEl) activeTabEl.classList.add('active');

    const actionBtn = document.getElementById('btn-sales-main-action');
    if (actionBtn) {
        if (tab === 'subscriptions') {
            actionBtn.innerHTML = '<span class="material-icons">add_card</span> New Subscription';
            actionBtn.onclick = () => window.openNewSubscriptionModal();
            actionBtn.style.display = 'flex';
        } else if (tab === 'settings' || tab === 'catalog') {
            actionBtn.style.display = 'none';
        } else {
            actionBtn.innerHTML = `<span class="material-icons">add</span> ${tab === 'quotes' ? t('sales_new_quote') : 'New Invoice'}`;
            actionBtn.onclick = () => openSalesEditor('new');
            actionBtn.style.display = 'flex';
        }
    }

    if (tab === 'settings') {
        renderSalesSettings();
    } else if (tab === 'catalog') {
        renderPriceCatalog();
    } else if (tab === 'subscriptions') {
        loadSubscriptionsList();
    } else {
        loadSalesList();
    }
}

async function loadSalesSettings() {
    try {
        const docSnap = await getDoc(doc(db, 'settings', 'sales'));
        if (docSnap.exists()) {
            const data = docSnap.data();
            window.salesSettings = {
                ...window.salesSettings,
                ...data,
                taxRules: data.taxRules || []
            };

            // Ensure snippets are populated
            if (!window.salesSettings.snippets || Object.keys(window.salesSettings.snippets).length === 0) {
                window.salesSettings.snippets = { ...SALES_SNIPPETS_DEFAULT };
            }
        } else {
            // Defaults
            window.salesSettings.snippets = { ...SALES_SNIPPETS_DEFAULT };
            window.salesSettings.paymentInfo = "Please make checks payable to Solutions Quasar Inc.";
            window.salesSettings.taxRules = [];
        }
    } catch (e) {
        console.error("Error loading settings", e);
    }
}

// Map province name/code to tax rule
window.applyProvinceTaxes = (locationString, forceProvince = null) => {
    if (!window.salesSettings || !window.salesSettings.taxRules) return;

    const rules = window.salesSettings.taxRules;

    let matchedRule = null;

    if (forceProvince) {
        matchedRule = rules.find(r => r.province === forceProvince);
    }

    if (!matchedRule) {
        const loc = (locationString || '').toLowerCase();
        // 1. Find exact or partial match for province
        matchedRule = rules.find(r => r.province && loc.includes(r.province.toLowerCase()));

        // 2. Fallback to "Default" if nothing matches
        if (!matchedRule) {
            matchedRule = rules.find(r => r.province && (r.province.toLowerCase() === 'default' || r.province.toLowerCase() === 'standard'));
        }
    }

    if (matchedRule) {
        window.currentSalesTaxes = matchedRule.taxes.map(t => ({ ...t }));

        // Sync the dropdown in the UI if it exists
        const select = document.getElementById('sales-tax-province');
        if (select) select.value = matchedRule.province;

        if (typeof renderSalesTaxes === 'function') renderSalesTaxes();
        if (typeof updateTotalDisplay === 'function') updateTotalDisplay();
        window.showToast(`Applied tax rules for ${matchedRule.province}`, "info");
    }
};

/** Price catalog tab: every feature à la carte + pack rules, used by the quote AI (quote_catalog_admin.js). */
function renderPriceCatalog() {
    const container = document.getElementById('sales-list-container');
    container.innerHTML = '<div id="quote-catalog-card"></div>';
    import('./quote_catalog_admin.js?v=4').then(m => m.mountQuoteCatalog(document.getElementById('quote-catalog-card'))).catch(e => console.error('[quote catalog]', e));
}

function renderSalesSettings() {
    const container = document.getElementById('sales-list-container');
    container.innerHTML = `
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px; max-width:1200px; margin:0 auto; padding-bottom: 50px;">
            
            <!-- Left Column: Basics & Taxes -->
            <div style="display:flex; flex-direction:column; gap:20px;">
                <!-- Default Settings -->
                <div class="card">
                    <h3 class="text-gold" style="margin-top:0;">Invoice Defaults</h3>
                    <div class="form-group">
                        <label class="form-label">Payment Instructions / Footer Text</label>
                        <textarea id="setting-payment" class="form-input" rows="4" onchange="saveSalesSettings()">${window.salesSettings.paymentInfo || ''}</textarea>
                    </div>
                </div>

                <!-- Tax Rules Manager -->
                <div class="card">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                        <h3 class="text-gold" style="margin:0;">Tax Rules by Province</h3>
                        <button class="btn btn-sm" onclick="addTaxRule()">+ Add Province</button>
                    </div>
                    <div id="tax-rules-list" style="display:flex; flex-direction:column; gap:15px;">
                        ${(window.salesSettings.taxRules || []).map((rule, rIdx) => `
                            <div style="background:var(--bg-dark); padding:15px; border-radius:8px; border:1px solid var(--border);">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                                    <input type="text" class="form-input" style="font-weight:bold; width:60%;" value="${rule.province}" placeholder="Province name (e.g. Quebec)" onchange="updateTaxRule(${rIdx}, 'province', this.value)">
                                    <button class="text-danger icon-btn" onclick="deleteTaxRule(${rIdx})"><span class="material-icons">delete</span></button>
                                </div>
                                <div style="display:flex; flex-direction:column; gap:8px; padding-left:10px; border-left:2px solid var(--gold);">
                                    ${rule.taxes.map((t, tIdx) => `
                                        <div style="display:grid; grid-template-columns: 2fr 1.5fr 3fr 30px; gap:8px; align-items:center;">
                                            <input type="text" class="form-input text-xs" value="${t.name}" placeholder="Tax Name" onchange="updateTaxRuleDetail(${rIdx}, ${tIdx}, 'name', this.value)">
                                            <div style="display:flex; align-items:center; gap:3px;">
                                                <input type="number" class="form-input text-xs" value="${t.rate}" step="0.001" style="text-align:right;" onchange="updateTaxRuleDetail(${rIdx}, ${tIdx}, 'rate', this.value)">
                                                <span class="text-muted text-xs">%</span>
                                            </div>
                                            <input type="text" class="form-input text-xs" value="${t.number || ''}" placeholder="Tax ID / No." onchange="updateTaxRuleDetail(${rIdx}, ${tIdx}, 'number', this.value)">
                                            <button class="text-danger icon-btn" onclick="deleteTaxRuleDetail(${rIdx}, ${tIdx})"><span class="material-icons" style="font-size:16px;">close</span></button>
                                        </div>
                                    `).join('')}
                                    <button class="btn btn-xs" style="align-self:flex-start; margin-top:5px; font-size:10px;" onclick="addTaxRuleDetail(${rIdx})">+ Add Tax</button>
                                </div>
                            </div>
                        `).join('')}
                        ${(!window.salesSettings.taxRules?.length) ? '<div class="text-muted text-center text-xs">No tax rules defined. Add one to enable auto-taxing.</div>' : ''}
                    </div>
                </div>
            </div>

            <!-- Right Column: Snippets -->
            <div class="card" style="display: flex; flex-direction: column;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                    <h3 class="text-gold" style="margin:0;">Snippets Library</h3>
                    <button class="btn btn-sm" onclick="addSnippet()">+ Add New</button>
                </div>
                <div id="snippets-list" style="flex: 1; max-height:800px; overflow-y:auto; display:flex; flex-direction:column; gap:10px;">
                    ${Object.entries(window.salesSettings.snippets || {}).map(([key, val]) => `
                        <div style="background:var(--bg-dark); padding:12px; border-radius:4px; border:1px solid var(--border);">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                                <div style="font-weight:bold;">${key}</div>
                                <button class="text-danger icon-btn" onclick="deleteSnippet('${key}')"><span class="material-icons" style="font-size:16px;">delete</span></button>
                            </div>
                            <div style="font-size:12px; color:var(--text-muted); white-space:pre-wrap;">${val.substring(0, 150)}${val.length > 150 ? '...' : ''}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
        </div>
    `;
}

window.saveSalesSettings = async () => {
    // Only pick basic values here if they exist in DOM
    const payInput = document.getElementById('setting-payment');
    if (payInput) window.salesSettings.paymentInfo = payInput.value;

    try {
        await setDoc(doc(db, 'settings', 'sales'), window.salesSettings);
        window.showToast("Settings Saved", "success");
    } catch (e) {
        console.error(e);
        window.showToast("Error saving settings", "error");
    }
};

// --- Tax Rule Handlers ---
window.addTaxRule = () => {
    window.salesSettings.taxRules.unshift({
        province: '',
        taxes: [{ name: 'TPS', rate: 5.0, number: '' }]
    });
    renderSalesSettings();
    saveSalesSettings();
};

window.deleteTaxRule = (index) => {
    window.salesSettings.taxRules.splice(index, 1);
    renderSalesSettings();
    saveSalesSettings();
};

window.updateTaxRule = (index, field, value) => {
    window.salesSettings.taxRules[index][field] = value;
    saveSalesSettings();
};

window.addTaxRuleDetail = (ruleIndex) => {
    window.salesSettings.taxRules[ruleIndex].taxes.push({ name: '', rate: 0, number: '' });
    renderSalesSettings();
    saveSalesSettings();
};

window.deleteTaxRuleDetail = (ruleIndex, taxIndex) => {
    window.salesSettings.taxRules[ruleIndex].taxes.splice(taxIndex, 1);
    renderSalesSettings();
    saveSalesSettings();
};

window.updateTaxRuleDetail = (ruleIndex, taxIndex, field, value) => {
    let finalVal = value;
    if (field === 'rate') finalVal = parseFloat(value) || 0;
    window.salesSettings.taxRules[ruleIndex].taxes[taxIndex][field] = finalVal;
    saveSalesSettings();
};

// Add Snippet helper
window.showPromptModal = window.showPromptModal || function ({ title = 'Saisie', label = '', placeholder = '', defaultValue = '', isTextarea = false, confirmText = 'Confirmer', cancelText = 'Annuler' } = {}) {
    return new Promise((resolve) => {
        const existing = document.getElementById('app-native-prompt-modal');
        if (existing) existing.remove();

        const modalHtml = `
        <div id="app-native-prompt-modal" class="crm-modal-overlay" style="z-index:10050; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,0.85); position:fixed; top:0; left:0; width:100vw; height:100vh; backdrop-filter:blur(8px);">
            <div class="crm-modal-content" style="width:90%; max-width:440px; background:#12141A; border:1px solid rgba(223,165,58,0.4); border-radius:14px; padding:24px; box-shadow:0 20px 60px rgba(0,0,0,0.9);">
                <h4 style="margin:0 0 12px 0; color:var(--gold); font-size:1.15rem; font-weight:700;">${title}</h4>
                ${label ? `<div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:10px; white-space:pre-wrap;">${label}</div>` : ''}
                ${isTextarea
                    ? `<textarea id="app-prompt-input" class="form-input" rows="4" placeholder="${placeholder}" style="margin-bottom:18px;">${defaultValue}</textarea>`
                    : `<input type="text" id="app-prompt-input" class="form-input" placeholder="${placeholder}" value="${defaultValue}" style="margin-bottom:18px;">`
                }
                <div style="display:flex; justify-content:flex-end; gap:10px;">
                    <button class="btn btn-secondary" id="app-prompt-cancel-btn">${cancelText}</button>
                    <button class="btn btn-primary" id="app-prompt-ok-btn">${confirmText}</button>
                </div>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', modalHtml);
        const inputEl = document.getElementById('app-prompt-input');
        if (inputEl) inputEl.focus();

        const close = (val) => {
            document.getElementById('app-native-prompt-modal')?.remove();
            resolve(val);
        };

        document.getElementById('app-prompt-cancel-btn').onclick = () => close(null);
        document.getElementById('app-prompt-ok-btn').onclick = () => close(inputEl ? inputEl.value.trim() : null);
        if (inputEl && !isTextarea) {
            inputEl.onkeydown = (e) => {
                if (e.key === 'Enter') close(inputEl.value.trim());
                if (e.key === 'Escape') close(null);
            };
        }
    });
};

// Add Snippet helper
window.addSnippet = async () => {
    const key = await window.showPromptModal({ title: "New Snippet", label: "Enter Snippet Title (e.g. 'Intro'):", placeholder: "Intro" });
    if (!key) return;
    const val = await window.showPromptModal({ title: "Snippet Content", label: "Enter Snippet Content:", defaultValue: "", isTextarea: true });
    if (!val) return;

    if (!window.salesSettings.snippets) window.salesSettings.snippets = {};
    window.salesSettings.snippets[key] = val;
    renderSalesSettings();
    await saveSalesSettingsFull();
}

window.deleteSnippet = async (key) => {
    if (!await erpConfirm('Delete this snippet?')) return;
    delete window.salesSettings.snippets[key];
    renderSalesSettings();
    await saveSalesSettingsFull();
}

window.saveSalesSettingsFull = async () => {
    try {
        await setDoc(doc(db, 'settings', 'sales'), window.salesSettings);
    } catch (e) { console.error(e); }
}

async function loadSalesList() {
    const listContainer = document.getElementById('sales-list-container');
    listContainer.innerHTML = `<div class="text-center text-muted" style="padding: 3rem; display:flex; flex-direction:column; align-items:center; gap:10px;"><span class="material-icons rotating">refresh</span> ${t('sales_loading')}</div>`;

    try {
        const q = query(collection(db, currentTab), orderBy('createdAt', 'desc'));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            listContainer.innerHTML = `
                <div class="text-center text-muted" style="padding: 4rem; opacity: 0.6;">
                    <span class="material-icons" style="font-size: 3rem; margin-bottom: 1rem;">description</span>
                    <br>
                    ${t('sales_no_items')}
                </div>`;
            return;
        }

        let html = '<div class="card" style="padding:0; overflow:hidden;">';
        querySnapshot.forEach(docSnap => {
            const data = docSnap.data();
            const id = docSnap.id;
            const itemJson = encodeURIComponent(JSON.stringify({ ...data, id })).replace(/'/g, "%27");

            // Format Currency
            const total = new Intl.NumberFormat('en-CA', { style: 'currency', currency: data.currency === 'USD' ? 'USD' : 'CAD' }).format(data.total || 0);
            const date = data.createdAt ? new Date(data.createdAt).toLocaleDateString() : 'N/A';

            html += `
                <div class="sales-item" onclick="openSalesEditor('${itemJson}')">
                    <div style="display:flex; align-items:center; gap:15px;">
                        <div style="width:45px; height:45px; border-radius:8px; background: rgba(223, 165, 58, 0.1); color: var(--gold); display:flex; align-items:center; justify-content:center;">
                            <span class="material-icons">${currentTab === 'quotes' ? 'request_quote' : 'receipt'}</span>
                        </div>
                        <div>
                            <div class="text-h" style="font-size:1rem; margin:0;">${data.clientName || 'Unknown Client'}</div>
                            <div class="text-sm text-muted">#${data.number || id.substr(0, 6).toUpperCase()} • ${date}${currentTab === 'invoices' && data.kind === 'deposit' ? ` • ${QL('Acompte', 'Deposit')}` : currentTab === 'invoices' && data.kind === 'balance' ? ` • ${QL('Solde', 'Balance')}` : ''}</div>
                        </div>
                    </div>
                    
                    <div style="text-align:right;">
                        <div class="text-gold" style="font-weight:bold; font-size:1.1rem; margin-bottom:4px;">${total}</div>
                        ${currentTab === 'quotes' ? (() => {
                            // Where the quote stands, from the online page tracking
                            const [cls, label] = data.declined ? ['rejected', QL('Refusée', 'Declined')]
                                : data.depositPaidAt ? ['paid', QL('Acompte payé', 'Deposit paid')]
                                : data.acceptance || data.status === 'Accepted' ? ['accepted', QL('Acceptée', 'Accepted')]
                                : data.views?.count ? ['sent', QL(`Ouverte ${data.views.count}×`, `Opened ${data.views.count}×`)]
                                : data.sentAt || data.status === 'Sent' ? ['sent', QL('Envoyée', 'Sent')]
                                : data.status === 'Rejected' ? ['rejected', QL('Refusée', 'Declined')]
                                : data.status === 'Paid' ? ['paid', QL('Payée', 'Paid')]
                                : ['draft', QL('Brouillon', 'Draft')];
                            // Sent quotes: the badge opens "who opened it" (device, time spent, team opens not counted)
                            const who = data.sentAt ? ` onclick="event.stopPropagation(); openQuoteOpens('${id}', { title: this.dataset.qoTitle, onChange: () => window.switchSalesTab && window.switchSalesTab('quotes') })" data-qo-title="${esc(`#${data.number || ''} · ${data.clientName || ''}`)}" title="${QL('Qui a ouvert la soumission', 'Who opened the quote')}" style="cursor:pointer;"` : '';
                            return `<span class="badge-status status-${cls}"${who}>${label}${data.sentAt ? ' <span class="material-icons" style="font-size:.85rem;vertical-align:-2px;">visibility</span>' : ''}</span>`;
                        })() : `<span class="badge-status status-${String(data.status || 'Draft').toLowerCase()}">${{ Draft: QL('Brouillon', 'Draft'), Sent: QL('Envoyée', 'Sent'), Paid: QL('Payée', 'Paid'), Overdue: QL('En retard', 'Overdue'), Cancelled: QL('Annulée', 'Cancelled') }[data.status || 'Draft'] || data.status}</span>`}
                    </div>
                </div>
            `;
        });
        html += '</div>';
        listContainer.innerHTML = html;

    } catch (e) {
        console.error(e);
        listContainer.innerHTML = `<div class="text-danger text-center p-4">${t('sales_error_loading')}: ${e.message}</div>`;
    }
}

// --- CONSTANTS ---

const SALES_SNIPPETS_DEFAULT = {
    "Révisions": "Nombre de révisions incluses + tarif révision supplémentaire",
    "Délais & Conditions": "Délais conditionnels à la réception : logo, textes, liste de services/prix, photos, accès domaine",
    "Hors Périmètre": "Hors périmètre explicite (e-commerce complet, multi-langue, pub, CRM, blog, etc.)",
    "Frais Récurrents": "Récurrents séparés (hébergement/maintenance) + taxes applicables",
    "Integration Réservation": "Réservation en ligne (intégration complète)",
    "Paiement en Ligne": "Paiement/dépôt en ligne + politique + tests",
    "Formulaires Santé": "Formulaires santé/consentement + sécurisation + acheminement",
    "GMB Création": "Google Business Profile (création/optimisation)",
    "Photos Pro": "Photos pro / retouches avant-après + optimisation web",
    "Maintenance Mensuelle": "Maintenance mensuelle (mises à jour, sauvegardes, petites modifs)",
    "Gestion Projet": "Gestion de projet + 1 appel brief + 1 appel livraison",
    "SEO Local Base": "SEO local de base + indexation",
    "Analytics": "Configuration Analytics + suivi des clics (tel, réserver)",
    "Loi 25": "Politique de confidentialité + consentement (formulaire / prise de RDV) – mention “aligné Loi 25” (sans prétendre conseil juridique)",
    "Politique Annulation": "Politique d’annulation / no-show (affichée clairement)",
    "Politique Cookies": "Politique cookies (si tracking/analytics)",
    "Mentions Légales": "Mentions légales : résultats variables, infos non médicales (selon services)",
    "Opt SEO Local": "Optimisation SEO local : ville/quartier, services + “clinique esthétique”, “massage thérapeutique”",
    "Opt GMB": "Google Business Profile (option mais très rentable) : optimisation, catégories, services, photos",
    "Tech SEO": "Données structurées LocalBusiness/Service, balises, vitesse, indexation Search Console",
    "Détails Réservation": "Réservation en ligne (outil choisi ou intégration) : services, durées, employés, disponibilités",
    "Règles Dépôt": "Dépôt / paiement en ligne (option) + règles : annulation, no-show, retard",
    "Form Prise Info": "Formulaire de prise d’info / consentement (option) :",
    "Questionnaire Santé": "Questionnaire santé (massage / esthétique), contre-indications, consentement éclairé",
    "Reçus Masso": "Reçus (massage thérapeutique) : mentionner si la clinique fournit des reçus et comment c’est géré (outil / process)",
    "UX Mobile": "Boutons rapides mobile : Appeler / Itinéraire / Réserver",
    "Structure Hero": "Hero : promesse + 1 CTA principal (“Réserver”) + 1 CTA secondaire (“Appeler”)",
    "Structure Services": "Services (cartes claires par service) :",
    "Détails Services": "Durée, prix “à partir de”, zones, pour qui, contre-indications (résumé), résultats attendus réalistes",
    "Forfaits": "Forfaits / abonnements : packs de séances, cures, “membership” (si vous en vendez)",
    "Cartes Cadeaux": "Cartes-cadeaux : achat + conditions (expiration, non remboursable, transfert, etc.)",
    "Section Équipe": "Équipe / certifications : bios courtes, formations, approche, années d’expérience (si fourni)",
    "Preuves Confiance": "Preuves de confiance : avis, avant/après (si applicable), certifications, politiques",
    "Section FAQ": "FAQ : douleur, fréquence, préparation, annulation, reçus d’assurance (massage)",
    "Section Contact": "Contact : adresse, stationnement, heures, Google Maps, zones desservies"
};

// --- LISTENERS ---

window.saveAsTemplate = async () => {
    const name = await window.showPromptModal({ title: "Save Template", label: "Enter a name for this template:", placeholder: "Standard Web Package" });
    if (!name) return;

    const item = {
        name,
        items: window.currentSalesItems,
        notes: document.getElementById('sales-notes').value,
        createdAt: new Date().toISOString()
    };

    try {
        await addDoc(collection(db, "quote_templates"), item);
        window.showToast("Template saved!", "success");
    } catch (e) {
        console.error(e);
        window.showToast("Error saving template", "error");
    }
};

window.loadTemplate = async () => {
    const q = query(collection(db, "quote_templates"));
    const snap = await getDocs(q);

    if (snap.empty) return window.showToast("No templates found.", "warning");

    let msg = "Type the ID of the template to load:\n";
    const templates = {};
    snap.forEach(doc => {
        templates[doc.id] = doc.data();
        msg += `- ${doc.data().name} [ID: ${doc.id}]\n`;
    });

    const id = await window.showPromptModal({ title: "Load Template", label: msg, placeholder: "Template ID" });
    if (id && templates[id]) {
        const t = templates[id];
        window.currentSalesItems = t.items;
        document.getElementById('sales-notes').value = t.notes || '';
        renderSalesItems();
    } else if (id) {
        window.showToast("Invalid ID", "error");
    }
};

window.injectSnippet = (index) => {
    const modalId = 'snippet-picker-modal';
    let modal = document.getElementById(modalId);
    if (modal) modal.remove();

    modal = document.createElement('div');
    modal.id = modalId;
    modal.style.cssText = `
    position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
    background: var(--bg-card); padding: 20px; border: 1px solid var(--border);
    z-index: 10000; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5); border-radius: 8px;
    width: 400px; max-height: 80vh; overflow-y: auto;
    `;

    // Use current settings snippets or default
    const snippets = window.salesSettings.snippets || SALES_SNIPPETS_DEFAULT;

    let html = '<h3 class="text-gold" style="margin-top:0;">Select Snippet</h3><div style="display:grid; gap:10px;">';
    for (let key in snippets) {
        html += `<button class="btn btn-sm" onclick="applySnippet(${index}, '${key.replace(/'/g, "\\'")}')" style="text-align:left;">${key}</button>`;
    }
    html += '</div><button class="btn btn-sm text-danger mt-3" onclick="this.parentElement.remove()">Cancel</button>';

    modal.innerHTML = html;
    document.body.appendChild(modal);
}

window.applySnippet = (index, key) => {
    const snippets = window.salesSettings.snippets || SALES_SNIPPETS_DEFAULT;
    const text = snippets[key];
    const textarea = document.querySelector(`.item-desc-input[data-index="${index}"]`);
    if (textarea) {
        const currentVal = textarea.value;
        textarea.value = currentVal ? currentVal + '\n\n' + text : text;
        updateLineItem(index, 'desc', textarea.value, false);
        // Auto resize
        textarea.style.height = 'auto';
        textarea.style.height = (textarea.scrollHeight) + 'px';
    }
    const modal = document.getElementById('snippet-picker-modal');
    if (modal) modal.remove();
}


window.openSalesEditor = (data) => {
    // Quotes: the new editor (document view + AI assistant + online sending). Invoices keep the editor below.
    if (currentTab === 'quotes') {
        let host = document.getElementById('global-sales-modal-host');
        if (!host) { host = document.createElement('div'); host.id = 'global-sales-modal-host'; document.body.appendChild(host); }
        const item = data === 'new' ? null : JSON.parse(decodeURIComponent(data));
        import('./quote_editor.js?v=20261230a').then(({ openQuoteEditor }) => openQuoteEditor(item, {
            host,
            onClose: () => { host.innerHTML = ''; loadSalesList(); },
            onOpenInvoice: async (inv) => {
                host.innerHTML = '';
                window.switchSalesTab('invoices');
                window.openSalesEditor(encodeURIComponent(JSON.stringify(inv)).replace(/'/g, "%27"));
            }
        }));
        return;
    }
    // Invoices: typed in directly on the document. Opened from elsewhere with only an id, it is read first.
    if (currentTab === 'invoices') {
        let host = document.getElementById('global-sales-modal-host');
        if (!host) { host = document.createElement('div'); host.id = 'global-sales-modal-host'; document.body.appendChild(host); }
        (async () => {
            const { openInvoiceEditor } = await import('./invoice_editor.js?v=1');
            let item = data === 'new' ? null : JSON.parse(decodeURIComponent(data));
            if (item?.id) {
                // The list may be a few minutes old: always open the invoice as it is now
                const snap = await getDoc(doc(db, 'invoices', item.id));
                if (!snap.exists()) { window.showToast(QL('Cette facture n’existe plus.', 'This invoice no longer exists.'), 'error'); return loadSalesList(); }
                item = { ...snap.data(), id: snap.id };
            }
            openInvoiceEditor(item, { host, onClose: () => { host.innerHTML = ''; if (currentTab === 'invoices') loadSalesList(); } });
        })().catch(e => { console.error(e); window.showToast(e.message, 'error'); });
        return;
    }
    let item = {};
    const isNew = data === 'new';

    if (!isNew) {
        item = JSON.parse(decodeURIComponent(data));
    } else {
        item = {
            id: null,
            clientName: '',
            clientCompany: '',
            clientEmail: '',
            clientPhone: '',
            clientAddress: '',
            clientCity: '',
            number: `${currentTab === 'quotes' ? 'Q' : 'INV'}-${Date.now().toString().slice(-6)}`,
            items: [{ desc: 'Service / Product', qty: 1, price: 0 }],
            status: 'Draft',
            total: 0,
            status: 'Draft',
            total: 0,
            taxes: [
                { name: 'TPS', rate: 5.000 },
                { name: 'TVQ', rate: 9.975 }
            ]
        };
    }

    let host = document.getElementById('global-sales-modal-host');
    if (!host) {
        host = document.createElement('div');
        host.id = 'global-sales-modal-host';
        document.body.appendChild(host);
    }

    // Store globally for easy access by toolbar functions
    window.currentSalesItemData = item;
    // AI assistant state kept with the quote (chat, market analysis, conversation id)
    window.currentQuoteExtras = { aiChat: item.aiChat || [], analysis: item.analysis || null, ai: item.ai || {} };
    window.salesCloseAssistant?.();

    // Split View Layout
    host.innerHTML = `
        <div style="position: fixed; inset: 0; z-index: 10000; background: var(--bg-dark); display: flex; align-items: center; justify-content: center;">
            <div id="sales-editor-root" style="width: 100vw; height: 100vh; background: var(--bg-dark); display: flex; overflow: hidden; gap: 12px;">
                
                <!-- LEFT SIDEBAR: Client & Settings -->
                <div class="se-side" style="width: 350px; background: var(--bg-card); display: flex; flex-direction: column; flex-shrink: 0; border-radius: 0 12px 12px 0; border-right: none;">
                    
                    <!-- Sidebar Header -->
                    <div style="padding: 1.5rem; border-bottom: 1px solid var(--border);">
                        <div class="text-xs text-gold uppercase tracking-widest font-bold mb-1">Configuration</div>
                        <h2 class="text-h text-xl m-0">${isNew ? t('sales_new_quote').split(' ')[0] : t('sales_edit')} ${currentTab === 'quotes' ? t('sales_quotes').slice(0, -1) : t('sales_invoices').slice(0, -1)}</h2>
                    </div>

                    <!-- Sidebar Content -->
                    <div style="flex: 1; overflow-y: auto; padding: 1.5rem; display: flex; flex-direction: column; gap: 20px;">
                        
                        <!-- Client Section -->
                        <div>
                             <div class="text-xs text-muted uppercase font-bold mb-3">${t('sales_doc_client')}</div>
                             
                             <div class="form-group" style="position:relative;">
                                <label class="form-label text-xs">${t('sales_client')}</label>
                                <input type="text" id="sales-client" class="form-input" value="${item.clientName}" placeholder="${t('sales_doc_search_client')}" autocomplete="off">
                                <span class="material-icons text-muted" style="position:absolute; right:12px; top:32px; font-size:16px; pointer-events:none;">search</span>
                                <!-- Search Results -->
                                <div id="sales-client-search-results" style="display:none; position:absolute; top:calc(100% + 5px); left:0; width:100%; background:var(--bg-card); border:1px solid var(--border); border-radius:4px; max-height:200px; overflow-y:auto; z-index:100; box-shadow:0 10px 30px rgba(0,0,0,0.5);"></div>
                            </div>
                            
                            <div class="form-group">
                                <label class="form-label text-xs">${t('sales_doc_company')}</label>
                                <input type="text" id="sales-company" class="form-input" value="${item.clientCompany || ''}" placeholder="Company Name">
                            </div>

                            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
                                <div class="form-group">
                                    <label class="form-label text-xs">${t('sales_doc_email')}</label>
                                    <input type="text" id="sales-email" class="form-input" value="${item.clientEmail || ''}">
                                </div>
                                <div class="form-group">
                                    <label class="form-label text-xs">${t('sales_doc_phone')}</label>
                                    <input type="text" id="sales-phone" class="form-input" value="${item.clientPhone || ''}">
                                </div>
                            </div>

                             <div class="form-group">
                                <label class="form-label text-xs">${t('sales_doc_address')}</label>
                                <input type="text" id="sales-address" class="form-input" value="${item.clientAddress || ''}" placeholder="${t('sales_doc_street_address')}">
                            </div>
                             <div class="form-group">
                                <label class="form-label text-xs">${t('sales_doc_city')}</label>
                                <input type="text" id="sales-city" class="form-input" value="${item.clientCity || ''}" placeholder="${t('sales_doc_location')}">
                            </div>

                            <div class="form-group">
                                <label class="form-label text-xs">${t('sales_tax_rule')}</label>
                                <select id="sales-tax-province" class="form-input" style="background:var(--bg-dark); border:1px solid var(--border); color:var(--text-main);">
                                    <option value="">${t('sales_select_placeholder')}</option>
                                    ${(window.salesSettings?.taxRules || []).map(r => `
                                        <option value="${r.province}">${r.province}</option>
                                    `).join('')}
                                </select>
                            </div>
                        </div>

                        <div style="height:1px; background:var(--border); margin: 0 -1.5rem;"></div>

                        <!-- Settings Section -->
                        <div>
                            <div class="text-xs text-muted uppercase font-bold mb-3">${t('sales_doc_details')}</div>
                            
                            <div class="form-group">
                                <label class="form-label text-xs">${t('sales_number')}</label>
                                <input type="text" id="sales-number" class="form-input font-mono" value="${item.number}">
                            </div>

                            <div class="form-group">
                                <label class="form-label text-xs">${t('sales_status')}</label>
                                <select id="sales-status" class="form-input">
                                    <option value="Draft" ${item.status === 'Draft' ? 'selected' : ''}>${t('sales_status_draft')}</option>
                                    <option value="Sent" ${item.status === 'Sent' ? 'selected' : ''}>${t('sales_status_sent')}</option>
                                    <option value="Accepted" ${item.status === 'Accepted' ? 'selected' : ''}>${t('sales_status_accepted')}</option>
                                    <option value="Paid" ${item.status === 'Paid' ? 'selected' : ''}>${t('sales_status_paid')}</option>
                                    <option value="Rejected" ${item.status === 'Rejected' ? 'selected' : ''}>${t('sales_status_rejected')}</option>
                                </select>
                            </div>

                            <div class="form-group">
                                <label class="form-label text-xs">${QL('Langue du document', 'Document language')}</label>
                                <select id="sales-lang" class="form-input">
                                    <option value="fr" ${(item.clientLanguage || 'fr') !== 'en' ? 'selected' : ''}>Français</option>
                                    <option value="en" ${item.clientLanguage === 'en' ? 'selected' : ''}>English</option>
                                </select>
                            </div>
                        </div>

                        ${currentTab === 'quotes' ? quoteClientPageSection(item) : ''}

                    </div>
                </div>

                <!-- RIGHT MAIN: Editor Area -->
                <div class="se-main" style="flex: 1; display: flex; flex-direction: column; background: var(--bg-dark); padding-right: 12px;">
                    
                    <!-- Top Toolbar -->
                    <div style="padding: 1rem 2rem 1rem 0; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; background: var(--bg-dark);">
                        <div class="text-muted text-sm">
                            <span class="material-icons" style="font-size:16px; vertical-align:middle; margin-right:5px;">calendar_today</span>
                            ${new Date().toLocaleDateString()}
                        </div>
                        <div style="display:flex; gap:10px;">
                            ${currentTab === 'quotes' ? `
                                <button class="btn btn-sm" onclick="salesOpenAssistant()" title="${QL('Concevoir la soumission avec l\'IA', 'Design the quote with AI')}" style="background:linear-gradient(135deg, rgba(223,165,58,.25), rgba(223,165,58,.08)); border:1px solid rgba(223,165,58,.6); color:var(--gold);">
                                    <span class="material-icons">auto_awesome</span> ${QL('Assistant IA', 'AI assistant')}
                                </button>
                                <button class="btn btn-sm btn-primary" onclick="salesSendQuoteLink(event)" title="${QL('Courriel au client avec le lien pour consulter, accepter et payer l\'acompte en ligne', 'Email the client a link to view, accept and pay the deposit online')}" style="background:var(--gold); color:#000; border:none;">
                                    <span class="material-icons">forward_to_inbox</span> ${QL('Envoyer au client', 'Send to client')}
                                </button>
                            ` : ''}
                            ${!isNew ? `
                                <button class="btn btn-sm" onclick="salesGeneratePDF()" title="Preview Document">
                                    <span class="material-icons">visibility</span> ${t('sales_pdf')}
                                </button>
                                ${currentTab === 'quotes' ? `
                                <div style="display:flex; flex-direction:column; align-items:center;">
                                    <button class="btn btn-sm btn-primary" onclick="salesConvertToInvoice('${item.id}')" title="Convert to Invoice" style="background:var(--success); border:none; color:white;">
                                        <span class="material-icons">transform</span> ${t('sales_convert')}
                                    </button>
                                    <span style="font-size: 0.65rem; color: var(--text-muted); margin-top: 4px;">${t('sales_convert_hint')}</span>
                                </div>
                                ` : ''}
                                <div style="display:flex; flex-direction:column; align-items:center; position:relative;">
                                    <button class="btn btn-sm btn-email" onclick="salesSendEmail(event)" title="Email">
                                        <span class="material-icons">${currentTab === 'quotes' ? 'attach_email' : 'send'}</span> ${currentTab === 'quotes' ? QL('PDF par courriel', 'Email PDF') : t('sales_send')}
                                    </button>
                                    <div class="email-status-text" style="font-size: 0.65rem; color: var(--text-muted); margin-top: 4px; text-align: center; line-height: 1.1;">
                                        ${item.lastEmailedAt ? `<span style="color:var(--success)">${t('sales_last_sent')}</span><br>${new Date(item.lastEmailedAt).toLocaleDateString()} ${new Date(item.lastEmailedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                                    </div>
                                </div>
                                ${currentTab === 'invoices' && item.status !== 'Paid' ? `
                                ${item.paymentLink ? `
                                    <button class="btn btn-sm" onclick="salesGeneratePaymentLink('${item.id}', ${item.total}, '${item.clientName}', '${item.clientEmail}', '${item.number}')" style="background:transparent; border:1px solid var(--success); color:var(--success);" title="Link already generated">
                                        <span class="material-icons">check_circle</span> ${t('sales_link_generated')}
                                    </button>
                                ` : `
                                    <button class="btn btn-sm" onclick="salesGeneratePaymentLink('${item.id}', ${item.total}, '${item.clientName}', '${item.clientEmail}', '${item.number}')" style="background:var(--gold-dark); border:none; color:white;">
                                        <span class="material-icons">credit_card</span> ${t('sales_pay_link')}
                                    </button>
                                `}
                                ` : ''}
                                <div style="width:1px; background:var(--border); margin:0 5px;"></div>
                                <button class="btn btn-sm text-danger" onclick="salesDeleteItem('${item.id}')">
                                    <span class="material-icons">delete</span>
                                </button>
                            ` : ''}
                            <button class="icon-btn" onclick="document.getElementById('global-sales-modal-host').innerHTML=''">
                                <span class="material-icons">close</span>
                            </button>
                        </div>
                    </div>

                    <!-- Items Editor (Scrollable) -->
                    <div style="flex: 1; overflow-y: auto; padding: 2rem 0; padding-bottom: 120px; position: relative;">
                        
                        <div style="width: 100%; margin: 0 auto;">
                            <!-- Items Table Header -->
                            <div style="display: grid; grid-template-columns: 50px 4fr 1fr 1.5fr 1.5fr 40px; gap: 15px; padding-bottom: 10px; border-bottom: 1px solid var(--border); margin-bottom: 15px; color: var(--text-muted); font-size: 0.8rem; text-transform: uppercase; font-weight: bold;">
                                <div>#</div>
                                <div>${t('sales_item_desc')}</div>
                                <div>${t('sales_item_qty')}</div>
                                <div style="text-align:right;">${t('sales_item_price')}</div>
                                <div style="text-align:right;">${t('sales_item_total')}</div>
                                <div></div>
                            </div>

                            <!-- Items Container -->
                            <div id="sales-items-container" style="margin-bottom: 30px;"></div>

                            <button class="btn btn-secondary btn-sm" onclick="salesAddItem()" style="margin-bottom: 40px;">
                                + ${t('sales_add_item')}
                            </button>

                            <!-- Footer Section (Notes & Totals) -->
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 40px; border-top: 1px solid var(--border); padding-top: 30px;">
                                <div>
                                    <label class="form-label text-xs uppercase font-bold text-muted">${t('sales_doc_notes')}</label>
                                    <textarea id="sales-notes" class="form-input" rows="4" placeholder="${t('sales_doc_notes')}...">${item.notes || ''}</textarea>
                                    ${currentTab === 'quotes' ? `
                                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:16px;">
                                        <div><label class="form-label text-xs uppercase font-bold text-muted">${QL('Inclus', 'Included')}</label><textarea id="sales-scope-included" class="form-input" rows="3">${esc(item.scope?.included || '')}</textarea></div>
                                        <div><label class="form-label text-xs uppercase font-bold text-muted">${QL('Non inclus', 'Not included')}</label><textarea id="sales-scope-excluded" class="form-input" rows="3">${esc(item.scope?.excluded || '')}</textarea></div>
                                        <div><label class="form-label text-xs uppercase font-bold text-muted">${QL('Hypothèses', 'Assumptions')}</label><textarea id="sales-scope-assumptions" class="form-input" rows="3">${esc(item.scope?.assumptions || '')}</textarea></div>
                                        <div><label class="form-label text-xs uppercase font-bold text-muted">${QL('Échéancier', 'Timeline')}</label><textarea id="sales-timeline" class="form-input" rows="3">${esc(item.timeline || '')}</textarea></div>
                                    </div>` : ''}
                                </div>
                                <div style="text-align: right;">
                                    <div style="display:flex; justify-content:space-between; margin-bottom:10px; font-size:1.1rem;">
                                        <span class="text-muted">${t('sales_subtotal')}</span>
                                        <span class="text-white" id="sales-subtotal-display">$0.00</span>
                                    </div>
                                    <div id="sales-taxes-container" style="margin-bottom:10px;">
                                        <!-- Taxes will be rendered here -->
                                    </div>
                                    <div style="text-align:right; margin-bottom:10px;">
                                        <button class="btn btn-sm btn-secondary" onclick="salesAddTax()">+ ${t('sales_add_tax')}</button>
                                    </div>
                                    <div style="display:flex; justify-content:space-between; margin-bottom:20px; font-size:1.5rem; font-weight:bold; color:var(--gold); border-top: 1px solid var(--border); padding-top: 10px;">
                                        <span>${t('sales_grand_total')}</span>
                                        <span id="sales-total-display">$0.00</span>
                                    </div>
                                    
                                    <div class="se-actions" style="position: fixed; bottom: 30px; right: 30px; display: flex; gap: 15px; z-index: 10001;">
                                        <button class="btn btn-secondary" onclick="document.getElementById('global-sales-modal-host').innerHTML=''" style="padding: 10px 30px; border-radius: 30px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); display:flex; align-items:center;">
                                            <span class="material-icons" style="margin-right:8px;">close</span> 
                                            ${t('btn_cancel') || (localStorage.getItem('erp_lang') === 'fr' ? 'Fermer' : 'Close')}
                                        </button>
                                        <button class="btn btn-primary" onclick="salesSaveItem('${item.id || ''}')" style="padding: 15px 40px; border-radius: 30px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); display:flex; align-items:center; font-size: 1.1rem; background: var(--gold); color: black;">
                                            <span class="material-icons" style="margin-right:8px;">save</span> 
                                            ${t('sales_save')}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                    </div>
                </div>

            </div>
        </div>
    `;

    // Store items in memory for editing
    window.currentSalesItems = item.items || [];

    // Initialize Taxes (Migration from old taxRate if needed)
    if (!item.taxes) {
        if (item.taxRate !== undefined) {
            item.taxes = [{ name: 'Tax', rate: item.taxRate }];
        } else {
            item.taxes = [
                { name: 'TPS', rate: 5.000 },
                { name: 'TVQ', rate: 9.975 }
            ];
        }
    }
    window.currentSalesTaxes = item.taxes;

    renderSalesItems();

    // Attach Search Listener
    const input = document.getElementById('sales-client');
    const resultsContainer = document.getElementById('sales-client-search-results');

    input.addEventListener('input', async (e) => {
        const term = e.target.value.toLowerCase();
        if (term.length < 2) {
            resultsContainer.style.display = 'none';
            return;
        }

        const q = query(collection(db, "clients"));
        const snap = await getDocs(q);

        const matches = [];
        snap.forEach(doc => {
            const c = doc.data();
            const name = c.name.toLowerCase();

            // 1. Exact/Includes
            if (name.includes(term)) {
                matches.push(c);
            } else {
                // 2. Fuzzy (Levenshtein)
                // Allow 1 typo for short strings, 2 for longer
                const maxDist = term.length > 4 ? 2 : 1;
                if (getLevenshteinDistance(term, name) <= maxDist) {
                    matches.push(c);
                }
            }
        });

        if (matches.length > 0) {
            resultsContainer.innerHTML = '';
            matches.forEach(c => {
                const div = document.createElement('div');
                div.style.cssText = 'padding:10px; border-bottom:1px solid var(--border); cursor:pointer; background:var(--bg-card);';
                div.onmouseover = () => div.style.background = 'var(--bg-card-hover)';
                div.onmouseout = () => div.style.background = 'var(--bg-card)';
                div.innerHTML = `<div style="font-weight:bold;">${c.name}</div><div class="text-xs text-muted">${c.company || ''}</div>`;
                div.onclick = () => {
                    input.value = c.name;
                    document.getElementById('sales-company').value = c.company || '';
                    document.getElementById('sales-email').value = c.email || '';
                    document.getElementById('sales-phone').value = c.phone || '';
                    document.getElementById('sales-address').value = c.address || '';
                    window.currentClientPreferredLanguage = c.preferredLanguage || 'fr';

                    // Format Location
                    let loc = c.city || '';
                    if (c.state) loc += `, ${c.state}`;
                    if (c.zip) loc += ` ${c.zip}`;
                    document.getElementById('sales-city').value = loc;
                    resultsContainer.style.display = 'none';

                    // Dynamic Tax Trigger
                    const taxProvince = c.defaultTaxProvince || loc || c.state || c.city || '';
                    if (c.defaultTaxProvince) {
                        applyProvinceTaxes('', c.defaultTaxProvince);
                    } else {
                        applyProvinceTaxes(taxProvince);
                    }
                };
                resultsContainer.appendChild(div);
            });
            resultsContainer.style.display = 'block';
        } else {
            resultsContainer.style.display = 'none';
        }
    });

    // Close search on click outside
    document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !resultsContainer.contains(e.target)) {
            resultsContainer.style.display = 'none';
        }
    });

    const cityInput = document.getElementById('sales-city');
    if (cityInput) {
        cityInput.addEventListener('change', (e) => {
            applyProvinceTaxes(e.target.value);
        });
    }

    // Manual Tax Rule Change
    const taxRuleInput = document.getElementById('sales-tax-province');
    if (taxRuleInput) {
        taxRuleInput.addEventListener('change', (e) => {
            if (e.target.value) {
                applyProvinceTaxes('', e.target.value);
            }
        });
    }

    // Escape key to close
    document.addEventListener('keydown', function closeOnEsc(e) {
        if (e.key === 'Escape') {
            document.getElementById('global-sales-modal-host').innerHTML = '';
            document.removeEventListener('keydown', closeOnEsc);
        }
    });
}

// --- QUOTES: client page, AI assistant, online sending ---

const QL = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString(QL('fr-CA', 'en-CA'), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const authToken = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));

/** Left sidebar: what the client sees online + tracking (sent, opened, accepted, deposit). */
function quoteClientPageSection(item) {
    const fmt = (n) => new Intl.NumberFormat(QL('fr-CA', 'en-CA'), { style: 'currency', currency: item.currency === 'USD' ? 'USD' : 'CAD' }).format(n || 0);
    const track = [];
    if (item.sentAt) track.push(`<div>📨 ${QL('Envoyée le', 'Sent on')} ${fmtDate(item.sentAt)}${item.validUntil ? ` · ${QL('valide jusqu\'au', 'valid until')} ${fmtDate(item.validUntil + 'T12:00:00')}` : ''}</div>`);
    if (item.views?.count) track.push(`<div>👀 ${QL(`Ouverte ${item.views.count} fois`, `Opened ${item.views.count} times`)} · ${QL('dernière fois le', 'last on')} ${fmtDate(item.views.lastAt)}</div>`);
    if (item.sentAt && item.id) track.push(`<a href="#" onclick="event.preventDefault(); openQuoteOpens('${item.id}', { title: this.dataset.qoTitle })" data-qo-title="${esc(`#${item.number || ''} · ${item.clientName || ''}`)}" style="color:var(--gold);">${QL('Qui l\'a ouverte ?', 'Who opened it?')}</a>`);
    if (item.acceptance) track.push(`<div style="color:var(--success);">✅ ${QL('Acceptée par', 'Accepted by')} ${esc(item.acceptance.name)} ${QL('le', 'on')} ${fmtDate(item.acceptance.at)} · ${fmt(item.acceptance.total)}</div>`);
    if (item.depositPaidAt) track.push(`<div style="color:var(--success);">💳 ${QL('Acompte payé', 'Deposit paid')} : ${fmt(item.depositAmount)}</div>`);
    if (item.declined) track.push(`<div style="color:var(--danger);">❌ ${QL('Refusée', 'Declined')} ${fmtDate(item.declined.at)}${item.declined.reason ? ` : « ${esc(item.declined.reason)} »` : ''}</div>`);
    if (item.followupsSent?.length) track.push(`<div>🔁 ${QL(`${item.followupsSent.length} relance(s) envoyée(s)`, `${item.followupsSent.length} follow-up(s) sent`)}</div>`);
    return `
        <div style="height:1px; background:var(--border); margin: 0 -1.5rem;"></div>
        <div>
            <div class="text-xs text-muted uppercase font-bold mb-3">${QL('Page client en ligne', 'Online client page')}</div>
            ${track.length ? `<div style="font-size:.78rem; line-height:1.6; background:rgba(255,255,255,.03); border:1px solid var(--border); border-radius:8px; padding:10px; margin-bottom:12px;">${track.join('')}${item.number || item.publicToken ? `<a href="/q/${item.number || item.publicToken}?preview=1" target="_blank" rel="noopener" style="color:var(--gold); display:inline-block; margin-top:4px;">${QL('Voir la page du client', 'View the client page')} ↗</a>` : ''}</div>` : ''}
            <div class="form-group">
                <label class="form-label text-xs">${QL('Message au client (haut de la page)', 'Message to the client (top of the page)')}</label>
                <textarea id="sales-intro" class="form-input" rows="4">${esc(item.intro || '')}</textarea>
            </div>
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
                <div class="form-group">
                    <label class="form-label text-xs">${QL('Acompte (%)', 'Deposit (%)')}</label>
                    <input type="number" id="sales-deposit" class="form-input" min="0" max="100" step="5" value="${item.depositPercent ?? 30}">
                </div>
                <div class="form-group">
                    <label class="form-label text-xs">${QL('Validité (jours)', 'Valid for (days)')}</label>
                    <input type="number" id="sales-valid-days" class="form-input" min="1" max="180" value="${item.validDays ?? 30}">
                </div>
            </div>
            <label style="display:flex; align-items:flex-start; gap:8px; font-size:.8rem; cursor:pointer;">
                <input type="checkbox" id="sales-followups" ${item.followupsEnabled === false ? '' : 'checked'} style="margin-top:2px;">
                <span>${QL('Relances automatiques au client (après 3 et 7 jours sans réponse)', 'Automatic follow-ups to the client (after 3 and 7 days without answer)')}</span>
            </label>
        </div>`;
}

/** Quote-only fields saved with the document. */
window.salesQuoteExtras = () => {
    const v = (id) => document.getElementById(id)?.value ?? '';
    const x = window.currentQuoteExtras || {};
    return {
        intro: v('sales-intro'),
        scope: { included: v('sales-scope-included'), excluded: v('sales-scope-excluded'), assumptions: v('sales-scope-assumptions') },
        timeline: v('sales-timeline'),
        depositPercent: Math.min(100, Math.max(0, Number(v('sales-deposit')) || 0)),
        validDays: Math.min(180, Math.max(1, Math.round(Number(v('sales-valid-days')) || 30))),
        followupsEnabled: document.getElementById('sales-followups') ? document.getElementById('sales-followups').checked : true,
        aiChat: (x.aiChat || []).slice(-60),
        analysis: x.analysis || null,
        ai: x.ai || {}
    };
};

/** The quote as currently shown in the editor (sent to the AI with each message). */
function currentQuoteState() {
    const v = (id) => document.getElementById(id)?.value ?? '';
    return {
        clientName: v('sales-client'), clientCompany: v('sales-company'), clientEmail: v('sales-email'), clientCity: v('sales-city'),
        clientLanguage: v('sales-lang') || 'fr', number: v('sales-number'), notes: v('sales-notes'),
        items: window.currentSalesItems || [], taxes: window.currentSalesTaxes || [],
        ...window.salesQuoteExtras()
    };
}

/** Applies what the AI changed (update_quote) to the editor. */
function applyAiPatch(p) {
    const set = (id, val) => { const el = document.getElementById(id); if (el && val != null) el.value = val; };
    if (p.items) { window.currentSalesItems = p.items.map(i => ({ desc: i.desc, qty: i.qty, price: i.price, ...(i.optional ? { optional: true } : {}) })); renderSalesItems(); }
    if ('notes' in p) set('sales-notes', p.notes);
    if ('intro' in p) set('sales-intro', p.intro);
    if ('timeline' in p) set('sales-timeline', p.timeline);
    if (p.scope) { set('sales-scope-included', p.scope.included); set('sales-scope-excluded', p.scope.excluded); set('sales-scope-assumptions', p.scope.assumptions); }
    if ('depositPercent' in p) set('sales-deposit', p.depositPercent);
    if ('validDays' in p) set('sales-valid-days', p.validDays);
    if (p.client) {
        const c = p.client;
        if (c.name) set('sales-client', c.name);
        if (c.company) set('sales-company', c.company);
        if (c.email) set('sales-email', c.email);
        if (c.phone) set('sales-phone', c.phone);
        if (c.city) set('sales-city', c.city);
        if (c.language) { set('sales-lang', c.language); window.currentClientPreferredLanguage = c.language; }
        if (c.province && (window.salesSettings?.taxRules || []).some(r => r.province === c.province)) {
            applyProvinceTaxes('', c.province);
            set('sales-tax-province', c.province);
        }
    }
}

window.salesOpenAssistant = async () => {
    const { openQuoteAssistant, closeQuoteAssistant } = await import('./quote_assistant.js?v=20261112q');
    window.salesCloseAssistant = closeQuoteAssistant;
    openQuoteAssistant({
        host: document.getElementById('sales-editor-root'),
        apiBase: API_BASE,
        getToken: authToken,
        getQuote: currentQuoteState,
        applyPatch: applyAiPatch,
        state: window.currentQuoteExtras
    });
};

window.salesSendQuoteLink = async (event) => {
    const btn = event?.target.closest('button');
    const email = document.getElementById('sales-email')?.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) return window.showToast(QL('Ajoutez le courriel du client.', 'Add the client email.'), 'error');
    if (!(window.currentSalesItems || []).length) return window.showToast(QL('La soumission est vide.', 'The quote is empty.'), 'error');
    const total = document.getElementById('sales-total-display')?.innerText || '';
    if (!await erpConfirm(QL(`Envoyer la soumission à ${email} ?\n\nLe client reçoit un courriel avec un lien pour la consulter, choisir les options, l'accepter en ligne et payer l'acompte. Total actuel : ${total}.`, `Send the quote to ${email}?\n\nThe client gets an email with a link to view it, pick options, accept it online and pay the deposit. Current total: ${total}.`))) return;
    const original = btn?.innerHTML;
    if (btn) { btn.disabled = true; btn.innerHTML = `<span class="material-icons rotating">refresh</span> ${QL('Envoi…', 'Sending…')}`; }
    try {
        const id = await window.salesPersistOpenItem();
        if (!id) throw new Error(QL('Enregistrement impossible.', 'Could not save.'));
        const res = await fetch(`${API_BASE}/api/quotes/${id}/send`, { method: 'POST', headers: { Authorization: `Bearer ${await authToken()}` } });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
        window.showToast(QL('Soumission envoyée au client.', 'Quote sent to the client.'), 'success');
        const sel = document.getElementById('sales-status');
        if (sel) sel.value = 'Sent';
        Object.assign(window.currentSalesItemData, { status: 'Sent', sentAt: data.sentAt, validUntil: data.validUntil, publicToken: data.url.split('q=')[1] });
        await navigator.clipboard?.writeText(data.url).catch(() => { });
    } catch (e) {
        window.showToast(e.message, 'error');
    }
    if (btn) { btn.disabled = false; btn.innerHTML = original; }
};

// --- HELPERS ---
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

window.renderSalesItems = (shouldFocusIndex = -1, focusField = '') => {
    const container = document.getElementById('sales-items-container');
    const totalDisplay = document.getElementById('sales-total-display');

    if (!container) return;

    let html = '';
    let total = 0;

    window.currentSalesItems.forEach((line, index) => {
        const lineTotal = (parseFloat(line.qty) || 0) * (parseFloat(line.price) || 0);
        if (!line.optional) total += lineTotal; // optional lines: the client adds them on the quote page

        html += `
            <div style="display:grid; grid-template-columns: 50px 4fr 1fr 1.5fr 1.5fr 40px; gap:10px; align-items:start; margin-bottom:10px; padding-bottom:10px; border-bottom:1px solid rgba(255,255,255,0.1);">
                <div style="padding-top:32px; color:var(--text-muted); font-size:0.9rem; font-weight:bold; text-align:center;">${index + 1}</div>
                <div class="form-group" style="margin:0; position:relative;">
                    <label class="form-label text-xs">${t('sales_item_desc')}</label>
                    <textarea class="form-input item-desc-input" data-index="${index}" rows="2" style="font-family:inherit; min-height:60px;" oninput="updateLineItem(${index}, 'desc', this.value, false)">${line.desc}</textarea>
                    <button class="btn btn-sm" onclick="injectSnippet(${index})" title="Insert Snippet" style="position:absolute; right:5px; top:28px; padding:2px 8px; font-size:10px; background:var(--bg-card); border:1px solid var(--border);">
                        <span class="material-icons" style="font-size:14px;">auto_fix_high</span>
                    </button>
                </div>
                <div class="form-group" style="margin:0;">
                    <label class="form-label text-xs">${t('sales_item_qty')}</label>
                    <input type="number" class="form-input item-qty-input" data-index="${index}" value="${line.qty}" step="1" oninput="updateLineItem(${index}, 'qty', this.value, true)">
                    ${currentTab === 'quotes' ? `<label title="${localStorage.getItem('erp_lang') === 'en' ? 'Optional: not in the total, the client can add it on the quote page' : 'Option : hors du total, le client peut l\'ajouter sur la page de la soumission'}" style="display:flex; align-items:center; gap:5px; margin-top:8px; font-size:0.72rem; color:${line.optional ? 'var(--gold)' : 'var(--text-muted)'}; cursor:pointer;"><input type="checkbox" ${line.optional ? 'checked' : ''} onchange="updateLineItem(${index}, 'optional', this.checked, false); renderSalesItems();"> Option</label>` : ''}
                </div>
                <div class="form-group" style="margin:0;">
                     <label class="form-label text-xs">${t('sales_item_price')} ($)</label>
                    <input type="number" class="form-input item-price-input" data-index="${index}" value="${line.price}" step="0.01" oninput="updateLineItem(${index}, 'price', this.value, true)">
                </div>
                 <div class="form-group" style="margin:0; text-align:right;">
                    <label class="form-label text-xs">${t('sales_item_total')}</label>
                    <div style="padding:12px 0; color:var(--text-main); font-weight:bold;" id="total-${index}">$${lineTotal.toFixed(2)}</div>
                </div>
                <button class="icon-btn text-danger" onclick="removeSalesItem(${index})" style="margin-bottom:5px; margin-top: 25px;">
                    <span class="material-icons" style="font-size:20px;">delete</span>
                </button>
            </div>
        `;
    });

    container.innerHTML = html;
    updateTotalDisplay();

    if (shouldFocusIndex >= 0 && focusField) {
        const input = container.querySelector(`.item-${focusField}-input[data-index="${shouldFocusIndex}"]`);
        if (input) {
            input.focus();
            const val = input.value;
            input.value = '';
            input.value = val;
        }
    }
}

window.renderSalesTaxes = () => {
    const container = document.getElementById('sales-taxes-container');
    if (!container) return;

    let html = '';
    let subtotal = 0;
    window.currentSalesItems.forEach(line => {
        if (!line.optional) subtotal += (parseFloat(line.qty) || 0) * (parseFloat(line.price) || 0);
    });

    window.currentSalesTaxes.forEach((tax, index) => {
        const amount = subtotal * (parseFloat(tax.rate) / 100);
        html += `
            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px; font-size:1rem; flex-direction:column; background:rgba(255,255,255,0.03); padding:8px; border-radius:4px;">
                <div style="display:flex; align-items:center; gap:8px; width:100%;">
                    <input type="text" class="form-input" value="${tax.name}" placeholder="Tax (e.g. TPS)" style="flex:2; padding:4px 8px; font-size:0.9rem;" oninput="updateTaxLine(${index}, 'name', this.value)">
                    <input type="number" class="form-input" value="${tax.rate}" style="width:70px; padding:4px 8px; font-size:0.9rem; text-align:right;" step="0.001" oninput="updateTaxLine(${index}, 'rate', this.value)">
                    <span class="text-muted" style="font-size:0.8rem;">%</span>
                    <div style="width:80px; text-align:right; font-weight:bold; color:var(--gold);">
                        $${amount.toFixed(2)}
                    </div>
                     <button class="icon-btn text-danger" onclick="removeSalesTax(${index})" style="padding:0;"><span class="material-icons" style="font-size:16px;">close</span></button>
                </div>
                <div style="width:100%; margin-top:5px;">
                    <input type="text" class="form-input" value="${tax.number || ''}" placeholder="Tax Number / ID" style="width:100%; padding:2px 8px; font-size:0.8rem; background:transparent; border:none; border-bottom:1px solid var(--border);" oninput="updateTaxLine(${index}, 'number', this.value)">
                </div>
            </div>
        `;
    });
    container.innerHTML = html;
}

window.updateTotalDisplay = () => {
    let subtotal = 0;
    window.currentSalesItems.forEach(line => {
        if (!line.optional) subtotal += (parseFloat(line.qty) || 0) * (parseFloat(line.price) || 0);
    });

    // Calculate Taxes
    let totalTax = 0;
    if (window.currentSalesTaxes) {
        window.currentSalesTaxes.forEach(tax => {
            const taxAmount = subtotal * ((parseFloat(tax.rate) || 0) / 100);
            totalTax += taxAmount;
        });
    }

    const total = subtotal + totalTax;

    const totalDisplay = document.getElementById('sales-total-display');
    const subtotalDisplay = document.getElementById('sales-subtotal-display');

    const fmt = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

    if (totalDisplay) totalDisplay.innerText = fmt.format(total);
    if (subtotalDisplay) subtotalDisplay.innerText = fmt.format(subtotal);

    renderSalesTaxes();
}

window.updateTaxLine = (index, field, value) => {
    window.currentSalesTaxes[index][field] = value;
    updateTotalDisplay(); // Re-render taxes to update dollar amounts
}

window.salesAddTax = () => {
    window.currentSalesTaxes.push({ name: 'Tax', rate: 0 });
    updateTotalDisplay();
}

window.removeSalesTax = (index) => {
    window.currentSalesTaxes.splice(index, 1);
    updateTotalDisplay();
}

window.updateLineItem = (index, field, value, shouldRenderTotal = false) => {
    window.currentSalesItems[index][field] = value;
    if (shouldRenderTotal) {
        const line = window.currentSalesItems[index];
        const lineTotal = (parseFloat(line.qty) || 0) * (parseFloat(line.price) || 0);
        const lineTotalEl = document.getElementById(`total-${index}`);
        if (lineTotalEl) lineTotalEl.innerText = `$${lineTotal.toFixed(2)}`;
        updateTotalDisplay();
    }
}

window.salesAddItem = () => {
    window.currentSalesItems.push({ desc: '', qty: 1, price: 0 });
    renderSalesItems();
}

window.removeSalesItem = (index) => {
    window.currentSalesItems.splice(index, 1);
    renderSalesItems();
}

window.salesDeleteItem = async (id) => {
    if (!id || !await erpConfirm('Are you sure you want to delete this?')) return;
    try {
        await deleteDoc(doc(db, currentTab, id));
        document.getElementById('global-sales-modal-host').innerHTML = '';
        loadSalesList();
        window.showToast(`${currentTab === 'quotes' ? 'Quote' : 'Invoice'} deleted`, 'normal');
    } catch (e) {
        window.showToast(e.message, 'error');
    }
}

/** Saves the open document without closing the editor (used before sending the quote link). Returns its id. */
window.salesPersistOpenItem = async () => {
    const payload = window.salesBuildPayload();
    if (!payload) return null;
    const current = window.currentSalesItemData || {};
    if (current.id) {
        await updateDoc(doc(db, currentTab, current.id), payload);
    } else {
        payload.createdAt = new Date().toISOString();
        const ref = await addDoc(collection(db, currentTab), payload);
        current.id = ref.id;
    }
    Object.assign(current, payload);
    window.currentSalesItemData = current;
    return current.id;
};

window.salesSaveItem = async (id) => {
    const payload = window.salesBuildPayload();
    if (!payload) return;
    id = id || window.currentSalesItemData?.id || '';
    try {
        if (id) {
            await updateDoc(doc(db, currentTab, id), payload);
        } else {
            payload.createdAt = new Date().toISOString();
            await addDoc(collection(db, currentTab), payload);
        }
        document.getElementById('global-sales-modal-host').innerHTML = '';
        window.showToast('Saved Successfully', 'success');
        loadSalesList();
    } catch (e) {
        window.showToast(e.message, 'error');
        console.error(e);
    }
}

window.salesBuildPayload = () => {
    const clientName = document.getElementById('sales-client').value;
    const clientCompany = document.getElementById('sales-company').value;
    const clientEmail = document.getElementById('sales-email').value;
    const clientPhone = document.getElementById('sales-phone').value;
    const clientAddress = document.getElementById('sales-address').value;
    const clientCity = document.getElementById('sales-city').value;
    const number = document.getElementById('sales-number').value;
    const status = document.getElementById('sales-status').value;
    const notes = document.getElementById('sales-notes').value;

    if (!clientName) { window.showToast("Client Name is required", "error"); return null; }

    let subtotal = 0;
    window.currentSalesItems.forEach(i => {
        if (!i.optional) subtotal += (parseFloat(i.qty) || 0) * (parseFloat(i.price) || 0);
    });

    let totalTax = 0;
    window.currentSalesTaxes.forEach(tax => {
        totalTax += subtotal * ((parseFloat(tax.rate) || 0) / 100);
    });
    const total = subtotal + totalTax;

    const payload = {
        clientName,
        clientCompany,
        clientEmail,
        clientPhone,
        clientAddress,
        clientCity,
        number,
        status,
        notes,
        items: window.currentSalesItems,
        taxes: window.currentSalesTaxes,
        subtotal,
        total,
        clientLanguage: document.getElementById('sales-lang')?.value || window.currentClientPreferredLanguage || window.currentSalesItemData?.clientLanguage || 'fr',
        ...(currentTab === 'quotes' ? window.salesQuoteExtras() : {}),
        updatedAt: new Date().toISOString()
    };
    return payload;
}

window.salesSendEmail = async (event) => {
    const item = window.currentSalesItemData;
    if (!item || !item.id) {
        return window.showToast("Please save the document first before sending.", "error");
    }

    // Validation for Payment Link on Invoices
    if (currentTab === 'invoices' && item.status !== 'Paid' && !item.paymentLink) {
        const proceed = await erpConfirm("You haven't generated a Payment Link for this Invoice yet. Are you sure you want to email it without a payment link?");
        if (!proceed) return;
    }

    const email = document.getElementById('sales-email').value;
    if (!email) {
        return window.showToast("Please provide a client email address.", "error");
    }

    // UI Feedback
    const btn = event ? event.target.closest('button') : null;
    let originalHtml = '';
    if (btn) {
        originalHtml = btn.innerHTML;
        btn.innerHTML = '<span class="material-icons rotating">refresh</span> Sending...';
        btn.disabled = true;
    }

    window.showToast("Preparing email...", "info");

    const lang = (item.clientLanguage || item.preferredLanguage || window.currentClientPreferredLanguage || localStorage.getItem('erp_lang') || 'fr') === 'en' ? 'en' : 'fr';
    const isFr = (lang === 'fr');
    const docTypeLabel = currentTab === 'quotes' ? (isFr ? 'Devis' : 'Quote') : (isFr ? 'Facture' : 'Invoice');
    const isQuote = currentTab === 'quotes';
    // For quotes: show subtotal (before tax). For invoices: show grand total.
    const displayAmount = isQuote ? (item.subtotal || 0) : (item.total || 0);
    const amountStr = new Intl.NumberFormat('en-CA', { style: 'currency', currency: item.currency || 'CAD' }).format(displayAmount);
    const subject = isFr
        ? `${docTypeLabel} #${document.getElementById('sales-number').value} - Solutions Quasar Inc.`
        : `${docTypeLabel} #${document.getElementById('sales-number').value} - Solutions Quasar Inc.`;

    // Translations for email
    const copy = {
        en: {
            title: `Your ${docTypeLabel} is ready`,
            greeting: `Hello ${item.clientName},`,
            body: isQuote ? `Please find the estimate for your project below. A PDF copy is also attached.` : `Please find your invoice summary below. A PDF copy is also attached.`,
            amount: isQuote ? 'Estimated Subtotal' : 'Amount Due',
            plusTax: isQuote ? '+ applicable taxes' : '',
            viewBtn: 'View Document',
            payBtn: 'Pay Online Securely',
            footer: 'If you have any questions, simply reply to this email.'
        },
        fr: {
            title: `Votre ${docTypeLabel === 'Quote' ? 'Devis' : 'Facture'} est ${docTypeLabel === 'Quote' ? 'prêt' : 'prête'}`,
            greeting: `Bonjour ${item.clientName},`,
            body: isQuote ? `Veuillez trouver l'estimation de votre projet ci-dessous. Une copie PDF est également jointe.` : `Veuillez trouver le résumé de votre facture ci-dessous. Une copie PDF est également jointe.`,
            amount: isQuote ? 'Sous-total Estimé' : 'Montant Dû',
            plusTax: isQuote ? '+ taxes applicables' : '',
            viewBtn: 'Voir le document',
            payBtn: 'Payer en ligne',
            footer: 'Si vous avez des questions, répondez simplement à cet email.'
        }
    }[lang];

    // Build the beautiful Quasar HTML Email (Aggressive Inline Styles for Gmail support)
    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${subject}</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #0B0D10; color: #F0F2F5; font-family: 'Helvetica Neue', Arial, sans-serif; -webkit-font-smoothing: antialiased;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #0B0D10; width: 100%; margin: 0; padding: 20px 0;">
            <tr>
                <td align="center">
                    <!-- Main Container -->
                    <table width="600" cellpadding="0" cellspacing="0" border="0" style="background-color: #15171C; border-radius: 12px; border: 1px solid #2d3139; overflow: hidden; max-width: 600px; width: 100%; margin: 0 auto;">
                        
                        <!-- Header -->
                        <tr>
                            <td align="center" style="background-color: #0B0D10; padding: 20px; border-bottom: 2px solid #DFA53A;">
                                <h1 style="color: #DFA53A; margin: 0; font-size: 24px; font-weight: bold;">Solutions Quasar Inc.</h1>
                                <p style="color: #888888; font-size: 13px; margin: 5px 0 0 0;">131 rue Montambault, Deschambault QC, G0A 1S0</p>
                            </td>
                        </tr>
                        
                        <!-- Content -->
                        <tr>
                            <td align="center" style="padding: 20px 30px; background-color: #15171C;">
                                <h2 style="margin: 0 0 10px 0; color: #F0F2F5; font-size: 20px; font-weight: normal;">${copy.title}</h2>
                                <p style="color: #A0A5B0; font-size: 16px; margin: 0 0 10px 0;">${copy.greeting}</p>
                                <p style="color: #A0A5B0; line-height: 1.5; margin: 0 0 20px 0;">${copy.body}</p>
                                
                                <!-- Amount Box -->
                                <table width="100%" cellpadding="0" cellspacing="0" border="0">
                                    <tr>
                                        <td align="center">
                                            <div style="margin: 15px auto; padding: 20px; border-radius: 8px; border: 1px solid rgba(223, 165, 58, 0.3); background-color: rgba(223, 165, 58, 0.05); max-width: 300px;">
                                                <div style="font-size: 12px; color: #A0A5B0; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px;">${copy.amount}</div>
                                                <div style="font-size: 32px; color: #DFA53A; font-weight: bold; line-height: 1;">${amountStr}</div>
                                                ${copy.plusTax ? `<div style="font-size: 11px; color: #A0A5B0; margin-top: 8px; font-style: italic;">${copy.plusTax}</div>` : ''}
                                            </div>
                                        </td>
                                    </tr>
                                </table>

                                <!-- Action Button & Footer -->
                                <div style="margin-top: 25px;">
                                    ${(!isQuote && item.paymentLink) ? `
                                        <a href="${item.paymentLink}" style="display: inline-block; background-color: #DFA53A; color: #000000; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 16px;">${copy.payBtn}</a>
                                        <br><br>
                                    ` : ''}
                                    <p style="color: #888888; font-size: 14px; margin: 0;">${copy.footer}</p>
                                </div>
                            </td>
                        </tr>
                        
                        <!-- Footer -->
                        <tr>
                            <td align="center" style="padding: 15px; background-color: #0B0D10; color: #888888; font-size: 12px; border-top: 1px solid #2d3139;">
                                &copy; ${new Date().getFullYear()} Solutions Quasar Inc. All rights reserved.
                            </td>
                        </tr>
                        
                    </table>
                </td>
            </tr>
        </table>
    </body>
    </html>
    `;

    try {
        // --- Generate PDF Document in Background ---
        let base64Pdf = null;
        if (typeof html2pdf !== 'undefined') {
            window.showToast("Generating PDF attachment...", "info");

            // Build temporary DOM element containing a simplified invoice view
            const buildTempDocument = () => {
                const salesItems = window.currentSalesItems || [];
                const salesTaxes = window.currentSalesTaxes || [];
                const subtotal = salesItems.filter(i => !i.optional).reduce((sum, i) => sum + ((parseFloat(i.qty) || 0) * (parseFloat(i.price) || 0)), 0);

                // Build tax rows + collect tax IDs
                let taxRowsHtml = '';
                let taxIdsHtml = '';
                salesTaxes.forEach(tx => {
                    const amt = subtotal * ((parseFloat(tx.rate) || 0) / 100);
                    taxRowsHtml += `
                        <tr>
                            <td style="padding:4px 0; color:#666;">${tx.name || tx.tax} (${tx.rate}%)</td>
                            <td style="padding:4px 0; text-align:right;">$${amt.toFixed(2)}</td>
                        </tr>`;
                    if (tx.number) {
                        taxIdsHtml += `<div>${tx.name || tx.tax}: ${tx.number}</div>`;
                    }
                });

                const paymentInfo = item.paymentInfo || window.salesSettings?.paymentInfo || 'Please make checks payable to Solutions Quasar Inc.';
                const notes = item.notes ? `<div style="margin-top:12px;"><strong style="font-size:11px;text-transform:uppercase;color:#555;">Notes</strong><div style="font-size:12px;color:#444;margin-top:4px;">${item.notes}</div></div>` : '';

                const wrapper = document.createElement('div');
                wrapper.innerHTML = `
                <div style="padding:15px 25px; font-family:Helvetica,Arial,sans-serif; color:#111; background:#fff; width:800px;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:20px; border-bottom:2px solid #111; padding-bottom:10px;">
                        <div>
                            <h1 style="color:#DFA53A; margin:0;">Solutions Quasar Inc.</h1>
                            <p style="color:#777; font-size:12px; margin:5px 0 0 0;">131 rue Montambault, Deschambault QC, G0A 1S0</p>
                            <p style="color:#555; font-size:11px; margin:2px 0 0 0;">info@solutionsquasar.ca</p>
                        </div>
                        <div style="text-align:right;">
                            <h2 style="margin:0; text-transform:uppercase;">${docTypeLabel}</h2>
                            <h3 style="margin:5px 0 0 0; color:#555;">#${document.getElementById('sales-number').value}</h3>
                        </div>
                    </div>
                    
                    <div style="display:flex; justify-content:space-between; margin-bottom:25px;">
                        <div>
                            <h4 style="margin:0 0 5px 0; color:#555; text-transform:uppercase; font-size:12px;">Bill To</h4>
                            <strong>${item.clientName}</strong><br>
                            ${item.clientCompany ? item.clientCompany + '<br>' : ''}
                            ${item.clientAddress || ''}<br>
                            ${item.clientCity || ''}
                        </div>
                        <div style="text-align:right;">
                            <h4 style="margin:0 0 5px 0; color:#555; text-transform:uppercase; font-size:12px;">Date</h4>
                            <strong>${new Date().toLocaleDateString()}</strong>
                        </div>
                    </div>

                    <table style="width:100%; border-collapse:collapse; margin-bottom:25px;">
                        <thead>
                            <tr>
                                <th style="text-align:left; padding:8px 10px; border-bottom:2px solid #111; text-transform:uppercase; font-size:12px;">Description</th>
                                <th style="text-align:right; padding:8px 10px; border-bottom:2px solid #111; text-transform:uppercase; font-size:12px;">Qty</th>
                                <th style="text-align:right; padding:8px 10px; border-bottom:2px solid #111; text-transform:uppercase; font-size:12px;">Price</th>
                                <th style="text-align:right; padding:8px 10px; border-bottom:2px solid #111; text-transform:uppercase; font-size:12px;">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${salesItems.map(i => `
                            <tr>
                                <td style="padding:10px; border-bottom:1px solid #eee;">
                                    <strong style="white-space:pre-line;">${i.desc || ''}</strong>${i.optional ? ` <em style="color:#b7791f; font-size:11px;">(${isFr ? 'option, non incluse dans le total' : 'optional, not in the total'})</em>` : ''}
                                    ${i.notes ? `<div style="font-size:12px; color:#666; margin-top:5px;">${i.notes}</div>` : ''}
                                </td>
                                <td style="padding:10px; border-bottom:1px solid #eee; text-align:right;">${i.qty}</td>
                                <td style="padding:10px; border-bottom:1px solid #eee; text-align:right;">$${parseFloat(i.price).toFixed(2)}</td>
                                <td style="padding:10px; border-bottom:1px solid #eee; text-align:right; font-weight:bold;">$${((parseFloat(i.qty) || 0) * (parseFloat(i.price) || 0)).toFixed(2)}</td>
                            </tr>
                            `).join('')}
                        </tbody>
                    </table>

                    <div style="display:flex; justify-content:space-between; gap:20px;">
                        <div style="flex:1; font-size:12px; color:#555; border-top:2px solid #111; padding-top:12px;">
                            <strong style="font-size:11px; text-transform:uppercase;">Payment Instructions</strong>
                            <div style="margin-top:6px;">${paymentInfo}</div>
                            ${(!isQuote && taxIdsHtml) ? `<div style="margin-top:8px; font-size:11px; color:#777; font-weight:600;">${taxIdsHtml}</div>` : ''}
                            ${notes}
                        </div>
                        <div style="width:280px;">
                            <table style="width:100%;">
                                <tr>
                                    <td style="padding:4px 0; color:#666;">Subtotal</td>
                                    <td style="padding:4px 0; text-align:right;">$${subtotal.toFixed(2)}</td>
                                </tr>
                                ${taxRowsHtml}
                                <tr>
                                    <td style="padding:10px 0; font-weight:bold; font-size:18px; border-top:2px solid #111;">Grand Total</td>
                                    <td style="padding:10px 0; text-align:right; font-weight:bold; font-size:18px; border-top:2px solid #111; color:#DFA53A;">${amountStr}</td>
                                </tr>
                            </table>
                        </div>
                    </div>
                </div>
                `;
                return wrapper;
            };

            const element = buildTempDocument();
            const opt = {
                margin: 0,
                filename: `${docTypeLabel.toLowerCase()}_${document.getElementById('sales-number').value}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true },
                jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' }
            };

            // Generate the base64 string
            const pdfBase64DataUri = await html2pdf().set(opt).from(element).outputPdf('datauristring');

            // html2pdf outputPdf('datauristring') returns "data:application/pdf;filename=generated.pdf;base64,JVBERi..."
            // We need to strip the prefix for Resend
            if (pdfBase64DataUri && pdfBase64DataUri.includes('base64,')) {
                base64Pdf = pdfBase64DataUri.split('base64,')[1];
            } else {
                console.error("Failed to parse base64 from html2pdf output", pdfBase64DataUri);
            }
        } else {
            console.warn("html2pdf library missing. Sending email without attachment.");
        }

        window.showToast("Dispatching email via backend...", "info");

        // --- Send Email ---
        const token = localStorage.getItem('authToken');

        const fetchPayload = {
            to: email,
            subject: subject,
            body: htmlContent
        };

        if (base64Pdf) {
            fetchPayload.attachments = [{
                filename: `${docTypeLabel}_${document.getElementById('sales-number').value}.pdf`,
                content: base64Pdf
            }];
        }

        const response = await fetch(`${API_BASE}/api/send-email`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(fetchPayload)
        });

        const data = await response.json();

        if (btn) {
            btn.innerHTML = originalHtml;
            btn.disabled = false;
        }

        if (data.success) {
            window.showToast("Email sent successfully to client.", "success");

            const nowIso = new Date().toISOString();

            // Update Firestore Last Emailed Date
            try {
                await updateDoc(doc(db, currentTab, item.id), {
                    lastEmailedAt: nowIso,
                    updatedAt: nowIso
                });
                item.lastEmailedAt = nowIso; // Update local state for immediate re-render if needed

                // Immediately update the visual clue under the button without reloading modal
                if (btn && btn.nextElementSibling && btn.nextElementSibling.classList.contains('email-status-text')) {
                    const statusText = btn.nextElementSibling;
                    const lang = localStorage.getItem('erp_lang') || 'en';
                    const prefix = lang === 'fr' ? 'Dernier envoi:' : 'Last sent:';
                    const dateStr = new Date(nowIso).toLocaleDateString() + ' ' + new Date(nowIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    statusText.innerHTML = `<span style="color:var(--success)">${prefix}</span><br>${dateStr}`;
                }
            } catch (err) {
                console.error("Failed to update lastEmailedAt tracking", err);
            }

            // Mark as Sent if it was a draft
            if (item.status === 'Draft') {
                document.getElementById('sales-status').value = 'Sent';
                if (item.id) window.salesSaveItem(item.id); // Auto-save status
            }
        } else {
            throw new Error(data.error || data.message || "Failed to send email");
        }
    } catch (e) {
        console.error(e);
        if (btn) {
            btn.innerHTML = originalHtml;
            btn.disabled = false;
        }
        window.showToast(e.message, "error");
    }
}

// --- NEW PDF STRATEGY ---
window.salesGeneratePDF = () => {
    // 1. Gather Data
    const item = {
        type: currentTab,
        date: new Date().toISOString(),
        clientName: document.getElementById('sales-client').value,
        clientCompany: document.getElementById('sales-company').value,
        clientAddress: document.getElementById('sales-address').value,
        clientCity: document.getElementById('sales-city').value,
        clientEmail: document.getElementById('sales-email').value,
        clientPhone: document.getElementById('sales-phone').value,
        number: document.getElementById('sales-number').value,
        status: document.getElementById('sales-status').value,
        notes: document.getElementById('sales-notes').value,
        items: window.currentSalesItems,
        taxes: window.currentSalesTaxes,
        // Calculate totals dynamically to be safe
        total: document.getElementById('sales-total-display').innerText.replace(/[^0-9.-]+/g, ""),
        paymentInfo: window.salesSettings.paymentInfo,
        // Pass all tax rules and specific matched numbers if any
        taxRules: window.salesSettings.taxRules,
        lang: localStorage.getItem('erp_lang') || 'en' // Pass the selected language
    };

    // 2. Save to LocalStorage
    localStorage.setItem('currentQuoteToPrint', JSON.stringify(item));

    // 3. Open New Tab
    window.open('quote_view.html', '_blank');
}

window.salesConvertToInvoice = async (quoteId) => {
    if (!await erpConfirm("Create a new Invoice from this Quote?")) return;

    try {
        const quoteSnap = await getDoc(doc(db, 'quotes', quoteId));
        if (!quoteSnap.exists()) throw new Error("Quote not found");

        const quoteData = quoteSnap.data();

        // Prepare Invoice Data
        const invoiceData = {
            ...quoteData,
            number: 'INV-' + Date.now().toString().slice(-6),
            status: 'Draft', // Reset status
            createdAt: new Date().toISOString(),
            convertedFrom: quoteId
        };
        delete invoiceData.id; // ensure new ID

        // Create Invoice
        const invRef = await addDoc(collection(db, 'invoices'), invoiceData);

        // Close Modal and Switch Tab
        document.getElementById('global-sales-modal-host').innerHTML = '';
        window.switchSalesTab('invoices'); // Switch to Invoices tab

        // Optional: Open the new invoice
        const newInvSnap = await getDoc(invRef);
        const itemJson = encodeURIComponent(JSON.stringify({ ...newInvSnap.data(), id: newInvSnap.id })).replace(/'/g, "%27");
        openSalesEditor(itemJson);

        window.showToast("Converted to Invoice successfully!", "success");

    } catch (e) {
        console.error(e);
        window.showToast("Error converting to invoice", "error");
    }
}

window.salesGeneratePaymentLink = async (invoiceId, amount, clientName, clientEmail, number) => {
    const token = localStorage.getItem('authToken');
    if (!token) return window.showToast("Unauthorized", "error");

    try {
        const btn = event.target.closest('button');
        const originalHtml = btn.innerHTML;
        btn.innerHTML = '<span class="material-icons rotating">refresh</span> Generating...';
        btn.disabled = true;

        const response = await fetch(`${API_BASE}/api/sales/create-checkout-session`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ invoiceId, amount, clientName, clientEmail, number })
        });

        const data = await response.json();
        btn.innerHTML = originalHtml;
        btn.disabled = false;

        if (data.success && data.url) {
            // Save link to firestore
            await updateDoc(doc(db, 'invoices', invoiceId), {
                paymentLink: data.url,
                updatedAt: new Date().toISOString()
            });

            // Visually update the button without having to close/reopen modal
            btn.style.cssText = "background:transparent; border:1px solid var(--success); color:var(--success);";
            btn.innerHTML = '<span class="material-icons">check_circle</span> LINK GENERATED';
            btn.title = "Link already generated";
            btn.disabled = false;

            // Open in new tab
            window.open(data.url, '_blank');
            window.showToast("Checkout link saved and opened", "success");
        } else {
            throw new Error(data.error || "Failed to generate link");
        }
    } catch (e) {
        console.error(e);
        window.showToast(e.message, "error");
    }
};

// ==========================================
// --- RECURRING STRIPE SUBSCRIPTION SUITE ---
// ==========================================

async function loadSubscriptionsList() {
    const listContainer = document.getElementById('sales-list-container');
    listContainer.innerHTML = `<div class="text-center text-muted" style="padding: 3rem; display:flex; flex-direction:column; align-items:center; gap:10px;"><span class="material-icons rotating">refresh</span> Fetching live subscriptions from Stripe...</div>`;

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/subscriptions`, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        const result = await resp.json();
        if (!result.success) {
            throw new Error(result.error || "Failed to fetch live subscriptions from Stripe.");
        }

        const subscriptions = result.subscriptions || [];

        if (subscriptions.length === 0) {
            listContainer.innerHTML = `
                <div class="text-center text-muted" style="padding: 4rem; opacity: 0.6;">
                    <span class="material-icons" style="font-size: 3rem; margin-bottom: 1rem;">autorenew</span>
                    <br>
                    No recurring client subscriptions found in Stripe.
                    <div style="margin-top: 1.5rem;">
                        <button class="btn btn-primary" onclick="openNewSubscriptionModal()">
                            <span class="material-icons">add_card</span> Create First Subscription
                        </button>
                    </div>
                </div>`;
            return;
        }

        let html = '<div class="card" style="padding:0; overflow:hidden;">';
        subscriptions.forEach(sub => {
            const currency = sub.currency || 'CAD';
            const intervalLabel = sub.interval === 'year' ? 'yr' : 'mo';
            const formattedAmount = new Intl.NumberFormat('en-CA', { style: 'currency', currency: currency }).format(sub.amount || 0);
            const date = sub.createdAt ? new Date(sub.createdAt).toLocaleDateString() : 'N/A';
            const renewal = sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString() : null;

            // Status Badge formatting (from live Stripe status)
            let statusBadge = '';
            const st = (sub.status || '').toLowerCase();
            if (st === 'active') {
                statusBadge = '<span class="badge-status status-paid">ACTIVE</span>';
            } else if (st === 'pending') {
                statusBadge = '<span class="badge-status status-sent">PENDING PAYMENT</span>';
            } else if (st === 'past_due' || st === 'unpaid') {
                statusBadge = '<span class="badge-status status-rejected">PAST DUE</span>';
            } else if (st === 'trialing') {
                statusBadge = '<span class="badge-status status-info">TRIAL</span>';
            } else if (st === 'incomplete') {
                statusBadge = '<span class="badge-status status-rejected">INCOMPLETE</span>';
            } else {
                statusBadge = '<span class="badge-status status-draft">CANCELED</span>';
            }

            html += `
                <div class="sales-item" style="cursor: default;">
                    <div style="display:flex; align-items:center; gap:15px; flex: 1;">
                        <div style="width:45px; height:45px; border-radius:8px; background: rgba(223, 165, 58, 0.1); color: var(--gold); display:flex; align-items:center; justify-content:center;">
                            <span class="material-icons">autorenew</span>
                        </div>
                        <div>
                            <div class="text-h" style="font-size:1.05rem; margin:0; display:flex; align-items:center; gap:8px;">
                                ${sub.planName || 'Recurring Subscription'}
                                <span style="font-size:0.75rem; background:rgba(255,255,255,0.06); padding:2px 8px; border-radius:4px; color:var(--text-muted); text-transform:uppercase;">${sub.interval || 'month'}</span>
                            </div>
                            <div class="text-sm text-muted">Client: <strong>${sub.clientName || 'Client'}</strong> &bull; ${sub.clientEmail || ''} &bull; Created: ${date}</div>
                            ${renewal ? `<div class="text-xs text-info" style="margin-top:2px;">Next Renewal: <strong>${renewal}</strong></div>` : ''}
                        </div>
                    </div>
                    
                    <div style="display:flex; align-items:center; gap:20px;">
                        <div style="text-align:right;">
                            <div class="text-gold" style="font-weight:bold; font-size:1.15rem; margin-bottom:4px;">${formattedAmount} <span style="font-size:0.8rem; color:var(--text-muted);">/ ${intervalLabel}</span></div>
                            ${statusBadge}
                        </div>

                        <div style="display:flex; gap:6px;">
                            ${sub.paymentLink ? `
                                <button class="btn btn-xs" style="background:rgba(255,255,255,0.06); border:1px solid var(--border);" onclick="window.copySubscriptionLink('${sub.paymentLink}')" title="Copy Stripe Checkout Link">
                                    <span class="material-icons" style="font-size:16px;">content_copy</span> Link
                                </button>
                                <button class="btn btn-xs btn-outline-gold" onclick="window.resendSubscriptionEmail('${sub.clientEmail}', '${(sub.clientName || 'Client').replace(/'/g, "\\'")}', '${(sub.planName || 'Subscription').replace(/'/g, "\\'")}', ${sub.amount}, '${sub.currency}', '${sub.interval}', '${sub.paymentLink}', '${sub.preferredLanguage || 'fr'}')" title="Send Email Invitation to Client">
                                    <span class="material-icons" style="font-size:16px;">mail</span> Send
                                </button>
                                <button class="btn btn-xs btn-outline-gold" onclick="window.open('${sub.paymentLink}', '_blank')" title="Open Checkout Page">
                                    <span class="material-icons" style="font-size:16px;">open_in_new</span>
                                </button>
                            ` : ''}

                            ${sub.latestInvoiceUrl ? `
                                <button class="btn btn-xs" style="background:rgba(255,255,255,0.06); border:1px solid var(--border);" onclick="window.open('${sub.latestInvoiceUrl}', '_blank')" title="View Latest Stripe Invoice / Receipt">
                                    <span class="material-icons" style="font-size:16px;">receipt</span>
                                </button>
                            ` : ''}

                            ${sub.stripeCustomerId ? `
                                <button class="btn btn-xs btn-secondary" onclick="window.openSubscriptionPortal('${sub.stripeCustomerId}', '${sub.clientId || ''}')" title="Open Stripe Customer Billing Portal">
                                    <span class="material-icons" style="font-size:16px;">credit_card</span> Portal
                                </button>
                            ` : ''}

                            ${st === 'active' || st === 'trialing' || st === 'past_due' ? `
                                <button class="btn btn-xs" style="background:rgba(193,0,21,0.1); border:1px solid var(--danger); color:var(--danger);" onclick="window.cancelSubscriptionPlan('${sub.stripeSubscriptionId}', null)" title="Cancel Subscription in Stripe">
                                    <span class="material-icons" style="font-size:16px;">close</span>
                                </button>
                            ` : ''}

                            ${st === 'pending' && sub.stripeCheckoutSessionId ? `
                                <button class="btn btn-xs" style="background:rgba(193,0,21,0.1); border:1px solid var(--danger); color:var(--danger);" onclick="window.cancelSubscriptionPlan(null, '${sub.stripeCheckoutSessionId}')" title="Expire Checkout Session">
                                    <span class="material-icons" style="font-size:16px;">close</span>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                </div>
            `;
        });
        html += '</div>';
        listContainer.innerHTML = html;

    } catch (e) {
        console.error("Error loading live Stripe subscriptions:", e);
        listContainer.innerHTML = `<div class="text-danger text-center p-4">Error loading subscriptions from Stripe: ${e.message}</div>`;
    }
}

window.loadSubscriptionsList = loadSubscriptionsList;

// Modal for Creating New Recurring Subscription
window.openNewSubscriptionModal = async () => {
    let clients = [];
    try {
        const clientSnap = await getDocs(collection(db, 'clients'));
        clientSnap.forEach(d => clients.push({ id: d.id, ...d.data() }));
    } catch (err) {
        console.warn("Could not load clients list", err);
    }

    const modalId = 'modal-new-subscription';
    let host = document.getElementById(modalId);
    if (host) host.remove();

    host = document.createElement('div');
    host.id = modalId;
    host.className = 'erp-modal-backdrop show';

    const clientOptionsHtml = clients.map(c => `
        <option value="${c.id}" data-name="${c.name || c.displayName || ''}" data-email="${c.email || ''}" data-lang="${c.preferredLanguage || 'fr'}">
            ${c.name || c.displayName || 'Client'} (${c.email || 'No email'}) [${(c.preferredLanguage || 'fr').toUpperCase()}]
        </option>
    `).join('');

    host.innerHTML = `
        <div class="erp-modal-card" style="max-width: 520px; width: 95%;">
            <div class="erp-modal-title" style="display:flex; justify-content:space-between; align-items:center;">
                <div style="display:flex; align-items:center; gap:8px;">
                    <span class="material-icons text-gold">add_card</span>
                    <span>New Client Subscription Plan</span>
                </div>
                <button class="icon-btn text-muted" onclick="window.closeNewSubscriptionModal()"><span class="material-icons">close</span></button>
            </div>
            
            <div class="erp-modal-body" style="display:flex; flex-direction:column; gap:16px; padding: 1.5rem 0;">
                <div class="form-group">
                    <label class="form-label text-xs uppercase text-muted font-bold">Select Client</label>
                    <select id="sub-client-select" class="form-input" onchange="window.handleSubscriptionClientSelect(this)">
                        <option value="">-- Choose Existing Client (Optional) --</option>
                        ${clientOptionsHtml}
                    </select>
                </div>

                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px;">
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted font-bold">Client Name *</label>
                        <input type="text" id="sub-client-name" class="form-input" placeholder="Acme Law Firm">
                    </div>
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted font-bold">Client Email *</label>
                        <input type="email" id="sub-client-email" class="form-input" placeholder="billing@acme.com">
                    </div>
                </div>

                <div class="form-group">
                    <label class="form-label text-xs uppercase text-muted font-bold">Preferred Communication Language</label>
                    <select id="sub-preferred-language" class="form-input">
                        <option value="fr" selected>Français (French)</option>
                        <option value="en">English (Anglais)</option>
                    </select>
                </div>

                <div class="form-group">
                    <label class="form-label text-xs uppercase text-muted font-bold">Plan / Retainer Name *</label>
                    <input type="text" id="sub-plan-name" class="form-input" value="Monthly Web & AI Maintenance Retainer" placeholder="e.g. Website Hosting & Maintenance">
                </div>

                <div style="display:grid; grid-template-columns: 1.5fr 1fr 1fr; gap:12px;">
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted font-bold">Amount *</label>
                        <input type="number" id="sub-amount" class="form-input" value="350" min="1" step="0.01">
                    </div>
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted font-bold">Interval</label>
                        <select id="sub-interval" class="form-input">
                            <option value="month" selected>Monthly</option>
                            <option value="year">Yearly</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label text-xs uppercase text-muted font-bold">Currency</label>
                        <select id="sub-currency" class="form-input">
                            <option value="cad" selected>CAD ($)</option>
                            <option value="usd">USD ($)</option>
                        </select>
                    </div>
                </div>

                <div class="text-xs text-muted" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:6px; padding:10px;">
                    <span class="text-gold font-bold">Stripe Recurring Billing:</span> A secured Stripe Checkout link will be created. Once the client enters their card, Stripe will automatically bill them every cycle and record paid invoices in your ERP.
                </div>
            </div>

            <div class="erp-modal-actions" style="display:flex; justify-content:flex-end; gap:10px; align-items:center;">
                <button class="btn btn-secondary" onclick="window.closeNewSubscriptionModal()">${t('btn_cancel')}</button>
                <button class="btn btn-outline-gold" id="btn-copy-subscription" onclick="window.submitNewSubscription(false)" title="Generate link and copy to clipboard">
                    <span class="material-icons">content_copy</span> Copy Link Only
                </button>
                <button class="btn btn-primary" id="btn-submit-subscription" onclick="window.submitNewSubscription(true)" title="Generate link and email directly to client">
                    <span class="material-icons">send</span> Send Link to Client
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(host);
};

window.closeNewSubscriptionModal = () => {
    const host = document.getElementById('modal-new-subscription');
    if (host) host.remove();
};

window.handleSubscriptionClientSelect = (selectEl) => {
    const selectedOption = selectEl.options[selectEl.selectedIndex];
    if (!selectedOption || !selectedOption.value) return;

    const name = selectedOption.getAttribute('data-name');
    const email = selectedOption.getAttribute('data-email');
    const lang = selectedOption.getAttribute('data-lang') || 'fr';

    if (name) document.getElementById('sub-client-name').value = name;
    if (email) document.getElementById('sub-client-email').value = email;
    const langSelect = document.getElementById('sub-preferred-language');
    if (langSelect) langSelect.value = lang;
};

/**
 * Builds localized subscription invitation email HTML & subject
 */
function renderSubscriptionInvitationEmail(clientName, planName, amount, currency, interval, checkoutUrl, lang = 'fr') {
    const isEn = lang === 'en';
    const currencyCode = (currency || 'CAD').toUpperCase();
    const formattedAmount = `$${Number(amount).toFixed(2)}`;

    if (isEn) {
        const intervalLabel = interval === 'year' ? 'year' : 'month';
        return {
            subject: `Subscription Setup: ${planName}`,
            body: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 580px; margin: 0 auto; background-color: #0B0D10; color: #F0F2F5; border: 1px solid rgba(223, 165, 58, 0.25); border-radius: 12px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #15171C 0%, #0B0D10 100%); padding: 32px 24px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); text-align: center;">
                    <h2 style="color: #DFA53A; margin: 0; font-size: 22px; font-weight: 700; letter-spacing: 0.5px;">Solutions Quasar Inc.</h2>
                    <p style="color: #A0A5B0; margin: 6px 0 0 0; font-size: 13px;">Recurring Service Retainer</p>
                </div>
                <div style="padding: 32px 24px;">
                    <p style="font-size: 15px; margin: 0 0 16px 0;">Hello <strong>${clientName || 'Valued Client'}</strong>,</p>
                    <p style="color: #A0A5B0; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
                        A recurring service subscription plan has been generated for your account. Please click the button below to review your plan details and activate payment securely via Stripe.
                    </p>
                    <div style="background: #15171C; border-radius: 8px; padding: 20px; border: 1px solid rgba(255, 255, 255, 0.06); margin-bottom: 28px;">
                        <div style="font-size: 16px; font-weight: 600; color: #F0F2F5; margin-bottom: 6px;">${planName}</div>
                        <div style="font-size: 22px; font-weight: 700; color: #DFA53A;">${formattedAmount} <span style="font-size: 14px; color: #A0A5B0; font-weight: normal;">/ ${intervalLabel} (${currencyCode})</span></div>
                    </div>
                    <div style="text-align: center; margin: 28px 0;">
                        <a href="${checkoutUrl}" target="_blank" style="background-color: #DFA53A; color: #000000; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 700; font-size: 15px; display: inline-block;">
                            Activate Subscription &rarr;
                        </a>
                    </div>
                    <p style="font-size: 12px; color: #6c757d; text-align: center; margin: 24px 0 0 0; line-height: 1.5;">
                        Secured 256-bit SSL encrypted checkout powered by Stripe.<br>
                        If the button doesn't work, copy and paste this link into your browser:<br>
                        <a href="${checkoutUrl}" style="color: #DFA53A; word-break: break-all;">${checkoutUrl}</a>
                    </p>
                </div>
            </div>`
        };
    } else {
        const intervalLabel = interval === 'year' ? 'an' : 'mois';
        return {
            subject: `Activation de votre forfait d'abonnement : ${planName}`,
            body: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 580px; margin: 0 auto; background-color: #0B0D10; color: #F0F2F5; border: 1px solid rgba(223, 165, 58, 0.25); border-radius: 12px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #15171C 0%, #0B0D10 100%); padding: 32px 24px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); text-align: center;">
                    <h2 style="color: #DFA53A; margin: 0; font-size: 22px; font-weight: 700; letter-spacing: 0.5px;">Solutions Quasar Inc.</h2>
                    <p style="color: #A0A5B0; margin: 6px 0 0 0; font-size: 13px;">Forfait d'entretien récurrent</p>
                </div>
                <div style="padding: 32px 24px;">
                    <p style="font-size: 15px; margin: 0 0 16px 0;">Bonjour <strong>${clientName || 'Cher Client'}</strong>,</p>
                    <p style="color: #A0A5B0; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
                        Un forfait d'abonnement et d'entretien récurrent a été configuré pour votre compte. Veuillez cliquer sur le bouton ci-dessous pour confirmer les détails et activer votre paiement en toute sécurité via Stripe.
                    </p>
                    <div style="background: #15171C; border-radius: 8px; padding: 20px; border: 1px solid rgba(255, 255, 255, 0.06); margin-bottom: 28px;">
                        <div style="font-size: 16px; font-weight: 600; color: #F0F2F5; margin-bottom: 6px;">${planName}</div>
                        <div style="font-size: 22px; font-weight: 700; color: #DFA53A;">${formattedAmount} <span style="font-size: 14px; color: #A0A5B0; font-weight: normal;">/ ${intervalLabel} (${currencyCode})</span></div>
                    </div>
                    <div style="text-align: center; margin: 28px 0;">
                        <a href="${checkoutUrl}" target="_blank" style="background-color: #DFA53A; color: #000000; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 700; font-size: 15px; display: inline-block;">
                            Activer l'abonnement &rarr;
                        </a>
                    </div>
                    <p style="font-size: 12px; color: #6c757d; text-align: center; margin: 24px 0 0 0; line-height: 1.5;">
                        Paiement sécurisé et chiffré SSL 256 bits propulsé par Stripe.<br>
                        Si le bouton ne fonctionne pas, copiez et collez ce lien dans votre navigateur :<br>
                        <a href="${checkoutUrl}" style="color: #DFA53A; word-break: break-all;">${checkoutUrl}</a>
                    </p>
                </div>
            </div>`
        };
    }
}

window.submitNewSubscription = async (sendEmail = false) => {
    const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
    if (!token) return window.showToast("Unauthorized. Please sign in.", "error");

    const clientSelect = document.getElementById('sub-client-select');
    const clientId = clientSelect ? clientSelect.value : '';
    const clientName = document.getElementById('sub-client-name').value.trim();
    const clientEmail = document.getElementById('sub-client-email').value.trim();
    const planName = document.getElementById('sub-plan-name').value.trim();
    const amount = parseFloat(document.getElementById('sub-amount').value);
    const interval = document.getElementById('sub-interval').value;
    const currency = document.getElementById('sub-currency').value;
    const preferredLanguage = document.getElementById('sub-preferred-language')?.value || 'fr';

    if (!clientEmail || !clientEmail.includes('@')) {
        return window.showToast("Please enter a valid client email address.", "warning");
    }
    if (!amount || amount <= 0) {
        return window.showToast("Please enter a valid recurring amount.", "warning");
    }
    if (!planName) {
        return window.showToast("Please enter a plan name.", "warning");
    }

    const activeBtn = sendEmail ? document.getElementById('btn-submit-subscription') : document.getElementById('btn-copy-subscription');
    const originalText = activeBtn ? activeBtn.innerHTML : '';
    if (activeBtn) {
        activeBtn.innerHTML = '<span class="material-icons rotating">refresh</span> Creating Stripe Plan...';
        activeBtn.disabled = true;
    }

    try {
        const resp = await fetch(`${API_BASE}/api/subscriptions/create-checkout-session`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                clientId,
                clientName: clientName || clientEmail,
                clientEmail,
                planName,
                amount,
                interval,
                currency,
                lang: preferredLanguage
            })
        });

        const data = await resp.json();
        if (!data.success || !data.url) {
            throw new Error(data.error || "Failed to create subscription checkout session.");
        }

        // Copy link to clipboard
        if (navigator.clipboard) {
            try { await navigator.clipboard.writeText(data.url); } catch (_) {}
        }

        // Send email directly to client if requested
        if (sendEmail) {
            if (activeBtn) activeBtn.innerHTML = '<span class="material-icons rotating">refresh</span> Sending Email...';
            const { subject, body } = renderSubscriptionInvitationEmail(clientName, planName, amount, currency, interval, data.url, preferredLanguage);

            try {
                await fetch(`${API_BASE}/api/send-email`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        to: clientEmail,
                        subject,
                        body
                    })
                });
            } catch (mailErr) {
                console.warn("Email dispatch notice:", mailErr);
            }
        }

        window.closeNewSubscriptionModal();
        if (sendEmail) {
            window.showToast(`Subscription link created & emailed to ${clientEmail}!`, "success");
        } else {
            window.showToast("Subscription link created & copied to clipboard!", "success");
        }

        // Reload list
        loadSubscriptionsList();

    } catch (err) {
        console.error("Error creating subscription:", err);
        window.showToast(err.message, "error");
        if (activeBtn) {
            activeBtn.innerHTML = originalText;
            activeBtn.disabled = false;
        }
    }
};

window.resendSubscriptionEmail = async (clientEmail, clientName, planName, amount, currency, interval, checkoutUrl, lang = 'fr') => {
    if (!clientEmail || !checkoutUrl) return;
    const confirmPrompt = lang === 'en'
        ? `Send direct Stripe payment invitation to ${clientEmail}?`
        : `Envoyer le courriel d'activation Stripe à ${clientEmail} ?`;
    const confirmTitle = lang === 'en' ? "Send Email to Client" : "Envoyer le courriel au client";

    const confirmed = await erpConfirm(confirmPrompt, confirmTitle);
    if (!confirmed) return;

    const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
    if (!token) return window.showToast("Unauthorized.", "error");

    window.showToast("Dispatching invitation email...", "info");
    const { subject, body } = renderSubscriptionInvitationEmail(clientName, planName, amount, currency, interval, checkoutUrl, lang);

    try {
        const resp = await fetch(`${API_BASE}/api/send-email`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                to: clientEmail,
                subject,
                body
            })
        });
        const d = await resp.json();
        if (d.success) {
            window.showToast(`Email sent successfully to ${clientEmail}!`, "success");
        } else {
            throw new Error(d.message || "Failed to send email");
        }
    } catch (e) {
        console.error(e);
        window.showToast(`Error sending email: ${e.message}`, "error");
    }
};

window.copySubscriptionLink = async (link) => {
    if (!link) return;
    try {
        if (navigator.clipboard) {
            await navigator.clipboard.writeText(link);
            window.showToast("Payment link copied to clipboard!", "success");
            return;
        }
    } catch (e) {
        console.warn("Clipboard write failed:", e);
    }

    // App-native popup modal (Strictly NO native browser prompt)
    const modalId = 'modal-copy-link';
    let host = document.getElementById(modalId);
    if (host) host.remove();
    host = document.createElement('div');
    host.id = modalId;
    host.className = 'erp-modal-backdrop show';
    host.innerHTML = `
        <div class="erp-modal-card" style="max-width: 480px; width:95%;">
            <div class="erp-modal-title" style="display:flex; justify-content:space-between; align-items:center;">
                <div style="display:flex; align-items:center; gap:8px;">
                    <span class="material-icons text-gold">link</span>
                    <span>Stripe Checkout Link</span>
                </div>
                <button class="icon-btn text-muted" onclick="document.getElementById('${modalId}').remove()"><span class="material-icons">close</span></button>
            </div>
            <div class="erp-modal-body" style="padding: 1.5rem 0;">
                <p class="text-sm text-muted" style="margin-bottom: 8px;">Copy and send this direct payment link to your client:</p>
                <input type="text" class="form-input" value="${link}" readonly onclick="this.select()" style="font-family:monospace; font-size:0.85rem;">
            </div>
            <div class="erp-modal-actions" style="display:flex; justify-content:flex-end;">
                <button class="btn btn-secondary" onclick="document.getElementById('${modalId}').remove()">${typeof t === 'function' ? t('btn_close') : 'Close'}</button>
            </div>
        </div>
    `;
    document.body.appendChild(host);
};

window.openSubscriptionPortal = async (stripeCustomerId, clientId) => {
    const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
    if (!token) return window.showToast("Unauthorized.", "error");

    try {
        window.showToast("Generating customer billing portal link...", "info");
        const resp = await fetch(`${API_BASE}/api/subscriptions/portal-session`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ stripeCustomerId, clientId })
        });
        const data = await resp.json();
        if (data.success && data.url) {
            window.open(data.url, '_blank');
        } else {
            throw new Error(data.error || "Could not open billing portal.");
        }
    } catch (err) {
        console.error(err);
        window.showToast(err.message, "error");
    }
};

window.cancelSubscriptionPlan = async (stripeSubscriptionId, stripeCheckoutSessionId) => {
    const promptMsg = stripeSubscriptionId 
        ? "Are you sure you want to cancel this recurring subscription in Stripe? The client will no longer be charged automatically."
        : "Are you sure you want to expire this pending checkout link?";
    const titleMsg = stripeSubscriptionId ? "Cancel Stripe Subscription" : "Expire Checkout Link";

    const confirmed = await erpConfirm(promptMsg, titleMsg);
    if (!confirmed) return;

    const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
    if (!token) return window.showToast("Unauthorized.", "error");

    try {
        window.showToast("Updating Stripe...", "info");
        const resp = await fetch(`${API_BASE}/api/subscriptions/cancel`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ stripeSubscriptionId, stripeCheckoutSessionId })
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast("Subscription cancelled successfully in Stripe.", "success");
            loadSubscriptionsList();
        } else {
            throw new Error(data.error || "Failed to cancel subscription.");
        }
    } catch (err) {
        console.error(err);
        window.showToast(err.message, "error");
    }
};

