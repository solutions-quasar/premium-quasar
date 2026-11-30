/**
 * Module Investissement Digital — ERP Quasar (#investments)
 *
 * - Gestion des entreprises partenaires & détection interactive des données manquantes
 * - Assistant IA rétractable sur le côté droit (création et mise à jour en vrac)
 * - Checklist dynamique de déploiement digital Quasar (5 phases, 75 points + personnalisable)
 * - Propositions de contrat générées et modifiables depuis un Modèle Maître
 * - Liaison directe avec les campagnes du module Campagnes clients (#campaigns)
 */
import { auth } from '../firebase-config.js';
import { erpConfirm } from '../services/uiService.js';
import {
    openInvestmentAssistant,
    closeInvestmentAssistant,
    isInvestmentAssistantOpen,
    investmentAssistantFor,
    prefillInvestmentAssistant
} from './investment_assistant.js?v=1';

const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1') ? 'http://localhost:5000' : '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, type = 'success') => (window.showToast ? window.showToast(m, type) : console.log('[Investissements]', m));

const STATUS_LABEL = {
    onboarding: 'En création / Onboarding',
    building: 'Déploiement digital',
    marketing: 'Marketing & Acquisition',
    active: 'Partenariat actif',
    paused: 'En pause',
    archived: 'Archivé'
};
const STATUS_TONE = {
    onboarding: 'gold',
    building: 'blue',
    marketing: 'green',
    active: 'green',
    paused: 'muted',
    archived: 'muted'
};

const CONTRACT_STATUS_LABEL = {
    draft: 'Brouillon',
    sent: 'Envoyé au partenaire',
    signed: 'Signé',
    archived: 'Archivé'
};

let state = {
    partners: [],
    masterContractTemplate: '',
    current: null, // { partner, missing, checklistProgress, linkedCampaigns, allCampaigns, masterContractTemplate }
    tab: 'overview', // 'overview' | 'checklist' | 'contracts'
    checklistFilter: 'all', // 'all' | 'todo' | 'doing' | 'done'
    checklistSearch: '',
    openPhases: null, // Set of open phase indices (accordion)
    activeContractId: null,
    missingCollapsed: false
};

async function api(path, opts = {}) {
    const token = await auth.currentUser?.getIdToken();
    const r = await fetch(`${API_BASE}/api/investments${path}`, {
        method: opts.method || 'GET',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(opts.body ? { body: JSON.stringify(opts.body) } : {})
    });
    const d = await r.json().catch(() => ({ success: false, error: `HTTP ${r.status}` }));
    if (!d.success) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
}

function injectStyles() {
    if (document.getElementById('inv-styles')) return;
    const s = document.createElement('style');
    s.id = 'inv-styles';
    s.textContent = `
    .inv { max-width: 1220px; margin: 0 auto; padding-bottom: 60px; }
    .inv-top { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:1.15rem; }
    .inv-title { font-size:1.35rem; font-weight:700; color:var(--gold); margin:0; letter-spacing:-.02em; display:flex; align-items:center; gap:8px; }
    .inv-sub { color:var(--text-muted); font-size:.85rem; margin:3px 0 0; }
    .inv-bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .inv-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; height:38px; padding:0 14px; border-radius:9px; border:1px solid rgba(255,255,255,.12); background:#14171D; color:var(--text-main); font:600 .82rem/1 inherit; cursor:pointer; text-transform:none; white-space:nowrap; transition:border-color .15s, background .15s; }
    .inv-btn:hover { border-color:rgba(223,165,58,.55); }
    .inv-btn.primary { background:var(--gold); color:#0A0C10; border-color:var(--gold); font-weight:700; }
    .inv-btn.primary:hover { filter:brightness(1.06); }
    .inv-btn.ai { background:rgba(223,165,58,.14); color:var(--gold); border-color:rgba(223,165,58,.45); }
    .inv-btn.ai:hover { background:rgba(223,165,58,.22); }
    .inv-btn.danger { color:#F87171; border-color:rgba(239,68,68,.35); }
    .inv-btn.sm { height:31px; padding:0 10px; font-size:.77rem; border-radius:7px; }
    .inv-btn[disabled] { opacity:.5; cursor:wait; }
    .inv-btn .material-icons { font-size:17px; }

    .inv-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:12px; margin-bottom:18px; }
    .inv-kpi { background:#14171D; border:1px solid rgba(255,255,255,.07); border-radius:12px; padding:13px 15px; }
    .inv-kpi b { display:block; font-size:1.35rem; color:#fff; margin-bottom:2px; }
    .inv-kpi span { font-size:.73rem; color:var(--text-muted); text-transform:uppercase; letter-spacing:.04em; }
    .inv-kpi.gold b { color:var(--gold); }
    .inv-kpi.green b { color:#4ADE80; }
    .inv-kpi.warn b { color:#FCD34D; }

    .inv-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(330px,1fr)); gap:14px; }
    .inv-card { background:#14171D; border:1px solid rgba(255,255,255,.08); border-radius:14px; padding:17px; display:flex; flex-direction:column; gap:11px; position:relative; }
    .inv-card.click { cursor:pointer; transition:border-color .16s, transform .16s; }
    .inv-card.click:hover { border-color:rgba(223,165,58,.45); transform:translateY(-1px); }
    .inv-card h3 { margin:0; font-size:1.05rem; color:#fff; }
    .inv-card h4 { margin:0; font-size:.93rem; color:var(--gold); display:flex; align-items:center; gap:7px; }

    .inv-pill { display:inline-flex; align-items:center; gap:4px; font-size:.72rem; font-weight:600; padding:3px 9px; border-radius:999px; background:rgba(255,255,255,.06); color:#CBD5E1; white-space:nowrap; }
    .inv-pill.gold { background:rgba(223,165,58,.15); color:var(--gold); }
    .inv-pill.green { background:rgba(34,197,94,.15); color:#4ADE80; }
    .inv-pill.blue { background:rgba(96,165,250,.15); color:#93C5FD; }
    .inv-pill.warn { background:rgba(245,165,36,.15); color:#FCD34D; }
    .inv-pill.muted { color:#94A3B8; }

    .inv-prog-wrap { display:flex; flex-direction:column; gap:5px; }
    .inv-prog-head { display:flex; justify-content:space-between; font-size:.76rem; color:var(--text-muted); font-weight:600; }
    .inv-prog-bar { height:7px; border-radius:999px; background:rgba(255,255,255,.07); overflow:hidden; }
    .inv-prog-fill { height:100%; border-radius:999px; background:linear-gradient(90deg, var(--gold), #4ADE80); transition:width .3s ease; }

    /* Missing data interactive box */
    .inv-missing-box { background:rgba(245,165,36,.06); border:1px solid rgba(245,165,36,.32); border-radius:13px; padding:13px 16px; margin-bottom:14px; }
    .inv-missing-head { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
    .inv-missing-title { display:flex; align-items:center; gap:8px; color:#FCD34D; font-weight:700; font-size:.88rem; }
    .inv-missing-cats { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px; margin-top:11px; }
    .inv-missing-cat { background:rgba(0,0,0,.22); border:1px solid rgba(255,255,255,.06); border-radius:10px; padding:9px 11px; }
    .inv-missing-cat-t { font-size:.71rem; text-transform:uppercase; letter-spacing:.05em; color:#94A3B8; font-weight:700; margin-bottom:6px; }
    .inv-missing-chips { display:flex; flex-wrap:wrap; gap:5px; }
    .inv-missing-chip { border:1px dashed rgba(245,165,36,.45); background:rgba(245,165,36,.09); color:#FDE68A; border-radius:7px; padding:4px 8px; font-size:.75rem; cursor:pointer; display:inline-flex; align-items:center; gap:4px; transition:background .15s, border-color .15s; }
    .inv-missing-chip:hover { background:rgba(245,165,36,.2); border-color:#FCD34D; color:#fff; }
    .inv-complete-box { background:rgba(34,197,94,.08); border:1px solid rgba(34,197,94,.3); border-radius:12px; padding:11px 15px; color:#86EFAC; font-size:.85rem; display:flex; align-items:center; gap:8px; margin-bottom:14px; }

    .inv-sticky-nav { position:sticky; top:0; z-index:40; background:rgba(10,12,16,.95); backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px); padding:8px 0; margin:-6px 0 12px; border-bottom:1px solid rgba(255,255,255,.08); display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .inv-switcher { background:#14171D; border:1px solid rgba(223,165,58,.42); color:#fff; border-radius:8px; height:32px; padding:0 10px; font:700 .85rem inherit; cursor:pointer; max-width:230px; }
    .inv-switcher:focus { outline:none; border-color:var(--gold); }

    .inv-tabs { display:flex; gap:5px; overflow-x:auto; padding:0; margin:0; scrollbar-width:none; align-items:center; }
    .inv-tabs::-webkit-scrollbar { display:none; }
    .inv-tab { flex-shrink:0; border:1px solid rgba(255,255,255,.08); background:#14171D; color:#CBD5E1; border-radius:8px; height:32px; padding:0 12px; font:600 .78rem inherit; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:background .15s, border-color .15s; }
    .inv-tab:hover { border-color:rgba(223,165,58,.45); }
    .inv-tab .material-icons { font-size:15px; }
    .inv-tab.on { background:var(--gold); color:#0A0C10; border-color:var(--gold); font-weight:700; }

    .inv-autosave { font-size:.72rem; color:#4ADE80; font-weight:600; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; opacity:.85; }
    .inv-autosave.saving { color:var(--gold); }

    .inv-bp-toolbar { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; background:#14171D; border:1px solid rgba(255,255,255,.08); border-radius:11px; padding:8px 12px; }
    .inv-quick-add { display:flex; gap:6px; align-items:center; background:rgba(255,255,255,.02); border:1px dashed rgba(255,255,255,.14); border-radius:9px; padding:6px 8px; }
    .inv-quick-add input, .inv-quick-add select { background:#0D0F13; border:1px solid rgba(255,255,255,.09); border-radius:6px; color:#fff; padding:6px 9px; font:400 .8rem inherit; min-width:0; }
    .inv-quick-add input:focus, .inv-quick-add select:focus { outline:none; border-color:var(--gold); }

    .inv-form-grid { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
    .inv-row { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
    .inv-row3 { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; }
    .inv-field { display:flex; flex-direction:column; gap:5px; font-size:.77rem; color:var(--text-muted); font-weight:600; }
    .inv-field input, .inv-field select, .inv-field textarea { background:#0D0F13; border:1px solid rgba(255,255,255,.1); border-radius:8px; color:var(--text-main); padding:9px 11px; font:400 .86rem/1.45 inherit; width:100%; box-sizing:border-box; transition:border-color .2s, box-shadow .2s; }
    .inv-field textarea { min-height:74px; resize:vertical; font-family:inherit; }
    .inv-field input:focus, .inv-field select:focus, .inv-field textarea:focus { outline:none; border-color:var(--gold); box-shadow:0 0 0 2px rgba(223,165,58,.18); }
    .inv-field.pulse-focus input, .inv-field.pulse-focus textarea, .inv-field.pulse-focus select { border-color:#FCD34D !important; box-shadow:0 0 0 3px rgba(252,211,77,.28) !important; }

    /* Dynamic Checklist — Compact Accordion */
    .inv-phase { background:#14171D; border:1px solid rgba(255,255,255,.08); border-radius:13px; margin-bottom:10px; overflow:hidden; transition:border-color .15s; }
    .inv-phase:hover { border-color:rgba(223,165,58,.28); }
    .inv-phase-h { padding:11px 15px; background:rgba(255,255,255,.02); display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; cursor:pointer; user-select:none; }
    .inv-phase.open .inv-phase-h { border-bottom:1px solid rgba(255,255,255,.06); background:rgba(223,165,58,.04); }
    .inv-phase-title { font-weight:700; font-size:.89rem; color:var(--gold); letter-spacing:.02em; display:flex; align-items:center; gap:8px; }
    .inv-tasks-grid { display:grid; grid-template-columns:1fr 1fr; gap:0; }
    .inv-task { display:flex; align-items:center; gap:10px; padding:8px 14px; border-bottom:1px solid rgba(255,255,255,.04); border-right:1px solid rgba(255,255,255,.04); transition:background .12s; }
    .inv-task:hover { background:rgba(255,255,255,.025); }
    .inv-task.done .inv-task-title { text-decoration:line-through; color:#64748B; }
    .inv-task-chk { width:20px; height:20px; flex-shrink:0; border-radius:6px; border:2px solid rgba(255,255,255,.22); background:transparent; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; color:#000; padding:0; }
    .inv-task-chk.done { background:#4ADE80; border-color:#4ADE80; color:#052e16; }
    .inv-task-chk.doing { background:rgba(223,165,58,.2); border-color:var(--gold); color:var(--gold); }
    .inv-task-body { flex:1; min-width:0; display:flex; align-items:center; justify-content:space-between; gap:8px; cursor:pointer; }
    .inv-task-title { font-size:.83rem; color:#F1F5F9; font-weight:500; line-height:1.35; overflow:hidden; text-overflow:ellipsis; }
    .inv-task-note-chip { font-size:.71rem; color:#CBD5E1; background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.08); border-radius:6px; padding:2px 7px; max-width:170px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex-shrink:0; }
    .inv-task-acts { display:flex; align-items:center; gap:4px; flex-shrink:0; }
    .inv-icon-btn { border:0; background:transparent; color:#64748B; cursor:pointer; padding:3px; border-radius:5px; display:inline-flex; align-items:center; justify-content:center; }
    .inv-icon-btn:hover { color:#fff; background:rgba(255,255,255,.06); }
    .inv-icon-btn.has-note { color:var(--gold); }

    /* Connected Ecosystem rows */
    .inv-eco-row { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 11px; background:#0D0F13; border:1px solid rgba(255,255,255,.07); border-radius:10px; }

    /* Modal */
    .inv-modal-bg { position:fixed; inset:0; background:rgba(0,0,0,.76); z-index:2200; display:flex; align-items:center; justify-content:center; padding:16px; backdrop-filter:blur(4px); }
    .inv-modal { background:#14171D; border:1px solid rgba(223,165,58,.32); border-radius:16px; width:100%; max-width:780px; max-height:90vh; overflow:auto; padding:22px; box-shadow:0 24px 70px rgba(0,0,0,.7); }
    .inv-vars { font-size:.75rem; color:#94A3B8; line-height:1.7; background:rgba(255,255,255,.03); border-radius:9px; padding:9px 12px; margin-bottom:10px; }
    .inv-vars code { background:rgba(223,165,58,.14); padding:1px 5px; border-radius:4px; color:var(--gold); font-family:monospace; }

    @media (max-width: 860px) {
        .inv-form-grid, .inv-row, .inv-row3, .inv-tasks-grid { grid-template-columns:1fr; }
    }
    `;
    document.head.appendChild(s);
}

// ---------- Persistent Navigation (URL Hash + Browser History + LocalStorage) ----------

const NAV_STORAGE_KEY = 'quasar_inv_nav_state';
const VALID_TABS = new Set(['overview', 'blueprint', 'checklist', 'contracts']);
let navListenerBound = false;
let restoringNav = false;

function readSavedNav() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#investments') && hash.includes('?')) {
        const q = new URLSearchParams(hash.split('?')[1]);
        const id = q.get('id');
        const tab = VALID_TABS.has(q.get('tab')) ? q.get('tab') : 'overview';
        const contract = q.get('contract') || null;
        if (id) return { partnerId: id, tab, contractId: contract };
        if (q.get('view') === 'list') return { partnerId: null, tab: 'overview', contractId: null };
    }
    try {
        const raw = localStorage.getItem(NAV_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            return {
                partnerId: parsed.partnerId || null,
                tab: VALID_TABS.has(parsed.tab) ? parsed.tab : 'overview',
                contractId: parsed.contractId || null,
                checklistFilter: parsed.checklistFilter || 'all'
            };
        }
    } catch (_) { }
    return { partnerId: null, tab: 'overview', contractId: null, checklistFilter: 'all' };
}

function syncNavState({ pushHistory = true } = {}) {
    const partnerId = state.current?.partner?.id || null;
    const tab = VALID_TABS.has(state.tab) ? state.tab : 'overview';
    const contractId = state.activeContractId || null;
    try {
        localStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({
            partnerId,
            tab,
            contractId,
            checklistFilter: state.checklistFilter || 'all'
        }));
    } catch (_) { }

    if (!window.location.hash.startsWith('#investments')) return;
    const q = new URLSearchParams();
    if (partnerId) {
        q.set('id', partnerId);
        if (tab !== 'overview') q.set('tab', tab);
        if (tab === 'contracts' && contractId) q.set('contract', contractId);
    }
    const qs = q.toString();
    const targetUrl = `${window.location.pathname}${window.location.search}#investments${qs ? `?${qs}` : ''}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (targetUrl === currentUrl) return;
    if (restoringNav || !pushHistory) {
        window.history.replaceState({ inv: true }, '', targetUrl);
    } else {
        window.history.pushState({ inv: true }, '', targetUrl);
    }
}

async function handlePopState() {
    if (!window.location.hash.startsWith('#investments')) return;
    const viewEl = document.getElementById('view-investments');
    if (!viewEl || !viewEl.classList.contains('active')) return;
    const hash = window.location.hash;
    const q = new URLSearchParams(hash.includes('?') ? hash.split('?')[1] : '');
    const urlId = q.get('id');
    const urlTab = VALID_TABS.has(q.get('tab')) ? q.get('tab') : 'overview';
    const urlContract = q.get('contract') || null;

    restoringNav = true;
    try {
        if (!urlId) {
            if (state.current) await loadList({ clearSaved: true, pushHistory: false });
        } else if (state.current?.partner?.id !== urlId) {
            state.activeContractId = urlContract;
            await openPartner(urlId, urlTab, { pushHistory: false });
        } else {
            state.tab = urlTab;
            if (urlContract) state.activeContractId = urlContract;
            syncNavState({ pushHistory: false });
            render();
        }
    } finally {
        restoringNav = false;
    }
}

// ---------- Main Entry & Data Loading ----------

export async function initInvestments() {
    injectStyles();
    if (!navListenerBound) {
        window.addEventListener('popstate', handlePopState);
        navListenerBound = true;
    }
    const root = document.getElementById('view-investments');
    if (!root) return;
    root.innerHTML = `<div class="inv"><p class="inv-sub">Chargement du portefeuille d'investissement digital…</p></div>`;

    const saved = readSavedNav();
    if (saved.checklistFilter) state.checklistFilter = saved.checklistFilter;
    restoringNav = true;
    try {
        await loadList({ keepSaved: true, skipRender: Boolean(saved.partnerId), pushHistory: false });
        if (saved.partnerId && state.partners.some(p => p.id === saved.partnerId)) {
            state.activeContractId = saved.contractId || null;
            await openPartner(saved.partnerId, saved.tab || 'overview', { pushHistory: false });
        } else {
            syncNavState({ pushHistory: false });
            render();
        }
    } finally {
        restoringNav = false;
    }
}

async function loadList(opts = {}) {
    try {
        const d = await api('/');
        state.partners = d.partners || [];
        state.masterContractTemplate = d.masterContractTemplate || '';
        state.current = null;
        if (isInvestmentAssistantOpen() && investmentAssistantFor() !== null) {
            closeInvestmentAssistant();
        }
        if (!opts.keepSaved) {
            syncNavState({ pushHistory: opts.pushHistory !== false });
        }
        if (!opts.skipRender) render();
    } catch (e) {
        const root = document.getElementById('view-investments');
        if (root) root.innerHTML = `<div class="inv"><div class="inv-missing-box">Erreur de chargement : ${esc(e.message)}</div></div>`;
    }
}

async function openPartner(id, tab = state.tab || 'overview', opts = {}) {
    try {
        const d = await api(`/${id}`);
        const isDifferentPartner = state.current?.partner?.id !== id;
        state.current = d;
        state.tab = VALID_TABS.has(tab) ? tab : 'overview';
        if (isDifferentPartner || !state.openPhases) {
            const phases = d.partner.checklist || [];
            const firstIncomplete = phases.findIndex(ph => (ph.items || []).some(it => it.status !== 'done'));
            state.openPhases = new Set([firstIncomplete >= 0 ? firstIncomplete : 0]);
        }
        if ((!state.activeContractId || !d.partner.contracts?.some(c => c.id === state.activeContractId)) && d.partner.contracts?.length) {
            state.activeContractId = d.partner.contracts[0].id;
        }
        syncNavState({ pushHistory: opts.pushHistory !== false });
        render();
        if (isInvestmentAssistantOpen() && investmentAssistantFor() !== id) {
            openAssistantForCurrent();
        }
    } catch (e) {
        toast(e.message, 'error');
    }
}

function openAssistantForCurrent(initialDraft = '') {
    const partner = state.current?.partner || null;
    openInvestmentAssistant({
        api,
        partner,
        initialDraft,
        onChanged: async (partnerId) => {
            if (partnerId) {
                await openPartner(partnerId, state.tab);
            } else {
                await loadList();
            }
        }
    });
}

// ---------- Rendering ----------

function render() {
    const root = document.getElementById('view-investments');
    if (!root) return;
    if (!state.current) {
        root.innerHTML = renderPortfolioList();
        bindPortfolioList(root);
    } else {
        root.innerHTML = renderPartnerDetail();
        bindPartnerDetail(root);
    }
}

function renderPortfolioList() {
    const list = state.partners;
    const totalPartners = list.length;
    const avgPct = totalPartners ? Math.round(list.reduce((s, p) => s + (p.checklistProgress?.pct || 0), 0) / totalPartners) : 0;
    const totalMissing = list.reduce((s, p) => s + (p.missingCount || 0), 0);
    const totalCampaigns = list.reduce((s, p) => s + (p.campaignsCount || 0), 0);
    const totalAgents = list.reduce((s, p) => s + (p.agentsCount || 0), 0);

    const cards = list.map(p => {
        const cp = p.checklistProgress || { done: 0, total: 75, pct: 0 };
        const dt = p.dealTerms || {};
        return `
        <div class="inv-card click" data-open="${esc(p.id)}">
            <div style="display:flex;justify-content:space-between;align-items:start;gap:8px;">
                <div>
                    <h3>${esc(p.name)}</h3>
                    <div class="inv-sub">${esc([p.industry, p.city].filter(Boolean).join(' · ') || 'Secteur & ville à préciser')}</div>
                </div>
                <span class="inv-pill ${STATUS_TONE[p.status] || 'muted'}">${esc(STATUS_LABEL[p.status] || p.status)}</span>
            </div>

            <div class="inv-prog-wrap">
                <div class="inv-prog-head">
                    <span>Checklist de lancement</span>
                    <span style="color:#fff;">${cp.done} / ${cp.total} (${cp.pct}%)</span>
                </div>
                <div class="inv-prog-bar"><div class="inv-prog-fill" style="width:${cp.pct}%"></div></div>
            </div>

            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;">
                ${dt.deferredAmount > 0 ? `<span class="inv-pill gold">Différé : ${Number(dt.deferredAmount).toLocaleString('fr-CA')} ${esc(dt.currency || 'CAD')} (${dt.paymentDelayMonths || 6}m)</span>` : `<span class="inv-pill muted">Montant différé à définir</span>`}
                ${dt.equityPercent > 0 ? `<span class="inv-pill blue">Parts Quasar : ${dt.equityPercent}%</span>` : ''}
                ${dt.revSharePercent > 0 ? `<span class="inv-pill blue">Rev-Share : ${dt.revSharePercent}%</span>` : ''}
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.05);font-size:.76rem;">
                ${p.missingCount > 0
                ? `<span style="color:#FCD34D;font-weight:600;display:inline-flex;align-items:center;gap:4px;" title="${esc((p.missingPreview || []).join(', '))}"><span class="material-icons" style="font-size:15px;">warning_amber</span>${p.missingCount} donnée${p.missingCount > 1 ? 's' : ''} manquante${p.missingCount > 1 ? 's' : ''}</span>`
                : `<span style="color:#4ADE80;font-weight:600;display:inline-flex;align-items:center;gap:4px;"><span class="material-icons" style="font-size:15px;">check_circle</span>Dossier complet</span>`}
                <span style="color:var(--text-muted);">${p.contractsCount || 0} contrat · ${p.campaignsCount || 0} camp. · ${p.agentsCount || 0} IA</span>
            </div>
        </div>`;
    }).join('');

    return `
    <div class="inv">
        <div class="inv-top">
            <div>
                <h2 class="inv-title"><span class="material-icons">rocket_launch</span>Investissement Digital — Entreprises Partenaires</h2>
                <p class="inv-sub">Écosystème digital complet, plan marketing (Google Search, Email, SEO), structure légale, paiement différé et prise de participation Quasar.</p>
            </div>
            <div class="inv-bar">
                <button class="inv-btn" id="inv-master-contract"><span class="material-icons">description</span>Modèle Maître de Contrat</button>
                <button class="inv-btn" id="inv-new-manual"><span class="material-icons">assistant_direction</span>+ Nouvelle entreprise (Wizard)</button>
                <button class="inv-btn primary" id="inv-new-ai"><span class="material-icons">auto_awesome</span>Créer en vrac avec l'IA</button>
            </div>
        </div>

        <div class="inv-kpis">
            <div class="inv-kpi gold"><b>${totalPartners}</b><span>Entreprises partenaires</span></div>
            <div class="inv-kpi green"><b>${avgPct}%</b><span>Progression moyenne Checklists</span></div>
            <div class="inv-kpi warn"><b>${totalMissing}</b><span>Données manquantes à compléter</span></div>
            <div class="inv-kpi"><b>${totalCampaigns}</b><span>Campagnes clients rattachées</span></div>
            <div class="inv-kpi"><b>${totalAgents}</b><span>Agents IA rattachés</span></div>
        </div>

        ${cards ? `<div class="inv-grid">${cards}</div>` : `
        <div class="inv-card" style="text-align:center;padding:38px 20px;">
            <span class="material-icons" style="font-size:40px;color:var(--gold);margin:0 auto;">rocket_launch</span>
            <h3 style="margin-top:6px;">Aucune entreprise partenaire pour le moment</h3>
            <p class="inv-sub" style="max-width:540px;margin:4px auto 16px;">Cliquez sur <b>Créer en vrac avec l'IA</b> pour coller toutes vos notes sur une entreprise : l'assistant créera sa fiche, son plan de lancement (Checklist 5 phases) et sa proposition de contrat.</p>
            <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
                <button class="inv-btn primary" id="inv-empty-ai"><span class="material-icons">auto_awesome</span>Créer en vrac avec l'Assistant IA</button>
                <button class="inv-btn" id="inv-empty-manual"><span class="material-icons">add</span>Créer manuellement</button>
            </div>
        </div>`}
    </div>`;
}

function bindPortfolioList(root) {
    root.querySelectorAll('[data-open]').forEach(el => el.addEventListener('click', () => openPartner(el.dataset.open, 'overview')));
    root.querySelector('#inv-master-contract')?.addEventListener('click', openMasterContractModal);
    root.querySelector('#inv-new-manual')?.addEventListener('click', () => openNewPartnerModal(null));
    root.querySelector('#inv-empty-manual')?.addEventListener('click', () => openNewPartnerModal(null));
    const launchAi = () => {
        openInvestmentAssistant({
            api,
            partner: null,
            onChanged: async (partnerId) => {
                if (partnerId) await openPartner(partnerId, 'overview');
                else await loadList();
            }
        });
    };
    root.querySelector('#inv-new-ai')?.addEventListener('click', launchAi);
    root.querySelector('#inv-empty-ai')?.addEventListener('click', launchAi);
}

// ---------- Partner 360° Detail View ----------

function renderMissingBanner(missing) {
    if (!missing || !missing.length || state.missingCollapsed) return '';
    return `
    <div class="inv-missing-box" style="padding:10px 14px;margin-bottom:12px;">
        <div class="inv-missing-head">
            <div class="inv-missing-title" style="font-size:.82rem;">
                <span class="material-icons" style="font-size:17px;">fact_check</span>
                <span>${missing.length} donnée${missing.length > 1 ? 's' : ''} manquante${missing.length > 1 ? 's' : ''} — Cliquez sur une puce pour aller au champ :</span>
            </div>
            <div class="inv-bar">
                <button type="button" class="inv-btn sm ai" id="inv-feed-missing-ai"><span class="material-icons">auto_awesome</span>Donner en vrac à l'IA</button>
                <button type="button" class="inv-btn sm" id="inv-close-missing">Masquer</button>
            </div>
        </div>
        <div class="inv-missing-chips" style="margin-top:8px;">
            ${missing.map(it => `<button type="button" class="inv-missing-chip" data-focus-field="${esc(it.fieldPath)}" data-missing-label="${esc(it.label)}">+ ${esc(it.label)}</button>`).join('')}
        </div>
    </div>`;
}

function renderPartnerDetail() {
    const { partner: p, missing = [], checklistProgress: cp } = state.current;
    const t = state.tab;
    const partnersList = Array.isArray(state.partners) && state.partners.length ? state.partners : [p];

    return `
    <div class="inv">
        <div class="inv-sticky-nav">
            <!-- Left: Back + Switcher + Status -->
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <button class="inv-btn sm" id="inv-back" title="Retour au portefeuille" style="padding:0 8px;"><span class="material-icons">arrow_back</span></button>
                <select class="inv-switcher" id="inv-partner-switcher" title="Changer d'entreprise partenaire">
                    ${partnersList.map(item => `<option value="${esc(item.id)}" ${item.id === p.id ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}
                </select>
                <span class="inv-pill ${STATUS_TONE[p.status] || 'muted'}">${esc(STATUS_LABEL[p.status] || p.status)}</span>
                ${missing.length > 0
            ? `<button type="button" class="inv-pill warn" id="inv-toggle-missing" style="border:1px solid rgba(245,165,36,.45);cursor:pointer;" title="Afficher/Masquer les données manquantes"><span class="material-icons" style="font-size:13px;">warning_amber</span>${missing.length} manquante${missing.length > 1 ? 's' : ''}</button>`
            : `<span class="inv-pill green" title="Toutes les données clés sont renseignées"><span class="material-icons" style="font-size:13px;">check_circle</span>Complet</span>`}
            </div>

            <!-- Center: 4 Clean Tabs -->
            <div class="inv-tabs">
                ${[
            ['overview', 'business', 'Aperçu & Deal'],
            ['blueprint', 'architecture', 'Blueprint ERP'],
            ['checklist', 'checklist', `Checklist (${cp.done}/${cp.total})`],
            ['contracts', 'description', `Contrat (${(p.contracts || []).length})`]
        ].map(([k, ic, lbl]) => `<button class="inv-tab ${t === k ? 'on' : ''}" data-tab="${k}"><span class="material-icons">${ic}</span>${esc(lbl)}</button>`).join('')}
            </div>

            <!-- Right: AutoSave Indicator + Actions -->
            <div class="inv-bar" style="gap:6px;">
                <span class="inv-autosave" id="inv-autosave-ind"><span class="material-icons" style="font-size:14px;">cloud_done</span>Auto-save</span>
                <button class="inv-btn sm" id="inv-open-wizard" title="Ouvrir le parcours guidé en 6 étapes"><span class="material-icons">assistant_direction</span>Wizard</button>
                <button class="inv-btn sm ai" id="inv-open-ai"><span class="material-icons">auto_awesome</span>Assistant IA</button>
                <button class="inv-btn sm" id="inv-quick-contract" title="Générer une proposition de contrat"><span class="material-icons">gavel</span>Contrat</button>
                <button class="inv-btn danger sm" id="inv-delete" title="Supprimer l'entreprise" style="padding:0 7px;"><span class="material-icons">delete</span></button>
            </div>
        </div>

        ${renderMissingBanner(missing)}

        <div id="inv-tab-body">${renderTabContent()}</div>
    </div>`;
}

function renderTabContent() {
    switch (state.tab) {
        case 'overview': return renderOverviewTab();
        case 'blueprint': return renderBlueprintTab();
        case 'checklist': return renderChecklistTab();
        case 'contracts': return renderContractsTab();
        default: return renderOverviewTab();
    }
}

// ---------- Tab 1: Streamlined Overview (Connected Ecosystem + Essential Info + Deal & Brief) ----------

function buildUnifiedBrief(p) {
    if (p.notes && p.notes.trim()) return p.notes;
    const b = p.branding || {};
    const m = p.marketingPlan || {};
    const parts = [];
    if (b.positioning) parts.push(`Positionnement : ${b.positioning}`);
    if (b.targetAudience) parts.push(`Clientèle cible : ${b.targetAudience}`);
    if (b.valueProposition) parts.push(`Proposition de valeur : ${b.valueProposition}`);
    if (b.offersAndPricing) parts.push(`Offres & Tarifs : ${b.offersAndPricing}`);
    if (m.googleSearchStrategy) parts.push(`Google Search : ${m.googleSearchStrategy}`);
    if (m.emailMarketingStrategy) parts.push(`Email Marketing : ${m.emailMarketingStrategy}`);
    if (m.seoStrategy) parts.push(`SEO : ${m.seoStrategy}`);
    return parts.join('\n\n');
}

function renderOverviewTab() {
    const {
        partner: p,
        linkedCampaigns = [],
        allCampaigns = [],
        linkedProjects = [],
        linkedAgents = [],
        allProjects = [],
        allAgents = []
    } = state.current;
    const c = p.contact || {};
    const b = p.branding || {};
    const l = p.legalStructure || {};
    const d = p.dealTerms || {};

    const linkedCmpIds = new Set(linkedCampaigns.map(x => x.id));
    const unlinkedCampaigns = allCampaigns.filter(x => !linkedCmpIds.has(x.id));

    const linkedProjIds = new Set(linkedProjects.map(x => x.id));
    const linkedAgtIds = new Set(linkedAgents.map(x => x.id));
    const unlinkedProjects = allProjects.filter(x => !linkedProjIds.has(x.id));
    const unlinkedAgents = allAgents.filter(x => !linkedAgtIds.has(x.id));

    const unifiedBrief = buildUnifiedBrief(p);

    return `
    <div style="display:grid;gap:14px;">
        <!-- Row 1: Connected Ecosystem (Campaigns & AI Agents in one glance) -->
        <div class="inv-form-grid">
            <!-- Campagnes Marketing -->
            <div class="inv-card" style="padding:14px 16px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <h4 style="margin:0;"><span class="material-icons">campaign</span>Campagnes Marketing (${linkedCampaigns.length})</h4>
                    <div class="inv-bar">
                        ${unlinkedCampaigns.length ? `
                        <select id="inv-link-existing-cmp" style="background:#0D0F13;border:1px solid rgba(255,255,255,.14);border-radius:7px;color:#fff;padding:5px 8px;font-size:.76rem;max-width:175px;">
                            <option value="">+ Rattacher…</option>
                            ${unlinkedCampaigns.map(cm => `<option value="${esc(cm.id)}">${esc(cm.name)}</option>`).join('')}
                        </select>` : ''}
                        <button type="button" class="inv-btn sm primary" id="inv-create-linked-cmp"><span class="material-icons">add</span>Créer campagne</button>
                    </div>
                </div>
                ${linkedCampaigns.length ? `
                <div style="display:grid;gap:6px;">
                    ${linkedCampaigns.map(cm => {
        const st = cm.stats || {};
        return `
                        <div class="inv-eco-row">
                            <div style="min-width:0;flex:1;">
                                <div style="font-weight:600;font-size:.85rem;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(cm.name)}</div>
                                <div style="font-size:.73rem;color:var(--text-muted);">${st.qualified || 0} qualifiés · ${(st.approved || 0) + (st.in_sequence || 0)} en séquence · <b style="color:#4ADE80;">${st.booked || 0} RDV</b></div>
                            </div>
                            <div class="inv-bar">
                                <span class="inv-pill ${cm.status === 'active' ? 'green' : 'muted'}">${esc(cm.status)}</span>
                                <button type="button" class="inv-btn sm" data-open-campaign-module="${esc(cm.id)}"><span class="material-icons">open_in_new</span>Ouvrir</button>
                                <button type="button" class="inv-icon-btn" data-unlink-campaign="${esc(cm.id)}" title="Détacher"><span class="material-icons" style="font-size:16px;">close</span></button>
                            </div>
                        </div>`;
    }).join('')}
                </div>` : `<div class="inv-sub">Aucune campagne rattachée. Créez-en une en 1 clic ou rattachez une campagne existante.</div>`}
            </div>

            <!-- Agents IA -->
            <div class="inv-card" style="padding:14px 16px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <h4 style="margin:0;"><span class="material-icons">smart_toy</span>Agents IA (${linkedAgents.length || linkedProjects.length})</h4>
                    <div class="inv-bar">
                        ${unlinkedProjects.length ? `
                        <select id="inv-link-existing-proj" style="background:#0D0F13;border:1px solid rgba(255,255,255,.14);border-radius:7px;color:#fff;padding:5px 8px;font-size:.76rem;max-width:160px;">
                            <option value="">+ Entreprise IA…</option>
                            ${unlinkedProjects.map(pr => `<option value="${esc(pr.id)}">${esc(pr.name)}</option>`).join('')}
                        </select>` : ''}
                        ${unlinkedAgents.length ? `
                        <select id="inv-link-existing-agt" style="background:#0D0F13;border:1px solid rgba(255,255,255,.14);border-radius:7px;color:#fff;padding:5px 8px;font-size:.76rem;max-width:160px;">
                            <option value="">+ Agent IA…</option>
                            ${unlinkedAgents.map(ag => `<option value="${esc(ag.id)}">[${esc(ag.projectName)}] ${esc(ag.name)}</option>`).join('')}
                        </select>` : ''}
                        <button type="button" class="inv-btn sm primary" id="inv-create-linked-ai"><span class="material-icons">add</span>Créer Agent IA</button>
                    </div>
                </div>
                ${(linkedAgents.length || linkedProjects.length) ? `
                <div style="display:grid;gap:6px;">
                    ${linkedAgents.map(ag => `
                        <div class="inv-eco-row">
                            <div style="min-width:0;flex:1;">
                                <div style="font-weight:600;font-size:.85rem;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(ag.name)}</div>
                                <div style="font-size:.73rem;color:var(--text-muted);">${esc(ag.role || 'Assistant IA')} · ${ag.knowledgeCount || 0} doc(s)</div>
                            </div>
                            <div class="inv-bar">
                                <button type="button" class="inv-btn sm" data-open-ai-agent="${esc(ag.id)}" data-agent-project="${esc(ag.projectId || '')}"><span class="material-icons">tune</span>Configurer</button>
                                ${ag.projectId ? `<button type="button" class="inv-btn sm" data-open-ai-inbox="${esc(ag.projectId)}" title="Messagerie"><span class="material-icons">forum</span></button>` : ''}
                                ${ag.projectId ? `<button type="button" class="inv-btn sm" data-open-ai-voice="${esc(ag.projectId)}" title="Vocal"><span class="material-icons">call</span></button>` : ''}
                                <button type="button" class="inv-icon-btn" data-unlink-ai-agent="${esc(ag.id)}" title="Détacher"><span class="material-icons" style="font-size:16px;">close</span></button>
                            </div>
                        </div>`).join('')}
                    ${!linkedAgents.length ? linkedProjects.map(pr => `
                        <div class="inv-eco-row">
                            <div style="min-width:0;flex:1;">
                                <div style="font-weight:600;font-size:.85rem;color:#fff;">${esc(pr.name)}</div>
                                <div style="font-size:.73rem;color:var(--text-muted);">Espace Entreprise (Agents IA)</div>
                            </div>
                            <div class="inv-bar">
                                <button type="button" class="inv-btn sm" data-open-ai-project="${esc(pr.id)}"><span class="material-icons">open_in_new</span>Ouvrir</button>
                                <button type="button" class="inv-icon-btn" data-unlink-ai-project="${esc(pr.id)}" title="Détacher"><span class="material-icons" style="font-size:16px;">close</span></button>
                            </div>
                        </div>`).join('') : ''}
                </div>` : `<div class="inv-sub">Aucun Agent IA rattaché. Créez un agent pré-entraîné en 1 clic ou rattachez un agent existant.</div>`}
            </div>
        </div>

        <!-- Row 2: Simple 2-Card Partner & Deal Form -->
        <form id="inv-overview-form" style="display:grid;gap:14px;">
            <div class="inv-form-grid">
                <!-- Left Card: Entreprise, Dirigeant & Structure Légale -->
                <div class="inv-card">
                    <h4><span class="material-icons">storefront</span>Entreprise, Dirigeant & Structure Légale</h4>
                    <div class="inv-row">
                        <label class="inv-field" data-f="name">Nom commercial *<input name="name" value="${esc(p.name)}" required></label>
                        <label class="inv-field" data-f="legalName">Raison sociale (Nom légal)<input name="legalName" value="${esc(p.legalName)}" placeholder="Ex: NovaSanté Inc."></label>
                    </div>
                    <div class="inv-row3">
                        <label class="inv-field" data-f="status">Statut
                            <select name="status">
                                ${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
                            </select>
                        </label>
                        <label class="inv-field" data-f="industry">Secteur d'activité<input name="industry" value="${esc(p.industry)}" placeholder="Ex: Clinique, Rénovation…"></label>
                        <label class="inv-field" data-f="city">Ville & Province<input name="city" value="${esc(p.city)}" placeholder="Ex: Montréal, QC"></label>
                    </div>
                    <div class="inv-row">
                        <label class="inv-field" data-f="contact.name">Nom du dirigeant<input name="contact_name" value="${esc(c.name)}" placeholder="Prénom Nom"></label>
                        <label class="inv-field" data-f="websiteUrl">Site web / Domaine<input name="websiteUrl" value="${esc(p.websiteUrl || b.domainName)}" placeholder="https://..."></label>
                    </div>
                    <div class="inv-row">
                        <label class="inv-field" data-f="contact.email">Courriel<input name="contact_email" value="${esc(c.email)}" placeholder="dirigeant@entreprise.com"></label>
                        <label class="inv-field" data-f="contact.phone">Téléphone<input name="contact_phone" value="${esc(c.phone)}" placeholder="+1 ..."></label>
                    </div>
                    <div class="inv-row">
                        <label class="inv-field" data-f="legalStructure.form">Forme juridique & Statut légal<input name="legal_form" value="${esc(l.form)}" placeholder="Ex: Inc. (Québec) — À constituer"></label>
                        <label class="inv-field" data-f="contact.address">Adresse / Siège social<input name="contact_address" value="${esc(c.address)}" placeholder="Rue, Ville, Code postal"></label>
                    </div>
                </div>

                <!-- Right Card: Deal Quasar & Brief Stratégique -->
                <div class="inv-card">
                    <h4><span class="material-icons">pie_chart</span>Accord Financier, Parts Quasar & Brief</h4>
                    <div class="inv-row3">
                        <label class="inv-field" data-f="dealTerms.deferredAmount">Montant différé à payer ($)<input type="number" step="100" name="deal_deferred" value="${d.deferredAmount || 0}"></label>
                        <label class="inv-field" data-f="dealTerms.paymentDelayMonths">Délai (Mois)<input type="number" step="1" name="deal_delay" value="${d.paymentDelayMonths ?? 6}"></label>
                        <label class="inv-field" data-f="dealTerms.equityPercent">Parts Quasar — Equity (%)<input type="number" step="0.5" name="deal_equity" value="${d.equityPercent || 0}"></label>
                    </div>
                    <div class="inv-row3">
                        <label class="inv-field" data-f="dealTerms.estimatedServicesValue">Valeur écosystème ($)<input type="number" step="100" name="deal_est_value" value="${d.estimatedServicesValue || 0}"></label>
                        <label class="inv-field" data-f="dealTerms.revSharePercent">Rev-Share (%)<input type="number" step="0.5" name="deal_revshare" value="${d.revSharePercent || 0}"></label>
                        <label class="inv-field" data-f="dealTerms.currency">Devise
                            <select name="deal_currency">
                                <option value="CAD" ${d.currency === 'CAD' ? 'selected' : ''}>CAD ($)</option>
                                <option value="USD" ${d.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
                            </select>
                        </label>
                    </div>
                    <label class="inv-field" data-f="dealTerms.paymentTrigger">Condition de paiement & Mécanisme d'achat des parts<input name="deal_trigger" value="${esc(d.paymentTrigger || d.equityPurchaseMechanism)}" placeholder="Ex: Paiement après 12 mois + acquisition de 20% des actions ordinaires par Quasar"></label>
                    <label class="inv-field" data-f="notes">Brief, Positionnement, Offre & Plan Marketing (Google Search, Email, SEO)
                        <textarea name="notes" style="min-height:135px;" placeholder="Résumé de l'offre, clientèle cible, stratégie Google Search / Email / SEO et notes clés…">${esc(unifiedBrief)}</textarea>
                    </label>
                </div>
            </div>

            <div class="inv-bar" style="justify-content:flex-end;">
                <button type="submit" class="inv-btn primary"><span class="material-icons">save</span>Enregistrer</button>
            </div>
        </form>
    </div>`;
}

// ---------- Tab 2: Compact Accordion 5-Phase Checklist ----------

function renderChecklistTab() {
    const p = state.current.partner;
    const cp = state.current.checklistProgress;
    const filter = state.checklistFilter;
    const q = (state.checklistSearch || '').trim().toLowerCase();
    const phases = p.checklist || [];
    if (!state.openPhases) state.openPhases = new Set([0]);
    const allExpanded = phases.length > 0 && phases.every((_, idx) => state.openPhases.has(idx));

    const phasesHtml = phases.map((ph, pIdx) => {
        const allItems = ph.items || [];
        const pDone = allItems.filter(i => i.status === 'done').length;
        const pPct = allItems.length ? Math.round((pDone / allItems.length) * 100) : 0;
        const isOpen = Boolean(q) || state.openPhases.has(pIdx);

        const visibleItems = allItems.filter(it => {
            if (filter !== 'all' && it.status !== filter) return false;
            if (q && !it.title.toLowerCase().includes(q) && !(it.note || '').toLowerCase().includes(q)) return false;
            return true;
        });

        return `
        <div class="inv-phase ${isOpen ? 'open' : ''}" data-phase-idx="${pIdx}">
            <div class="inv-phase-h" data-toggle-phase="${pIdx}">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                    <span class="material-icons" style="color:var(--gold);font-size:20px;">${isOpen ? 'expand_more' : 'chevron_right'}</span>
                    <div style="min-width:0;flex:1;">
                        <div class="inv-phase-title">${esc(ph.title)} <span class="inv-pill ${pPct === 100 ? 'green' : 'gold'}" style="margin-left:4px;">${pDone}/${allItems.length} (${pPct}%)</span></div>
                    </div>
                </div>
                <div class="inv-bar" onclick="event.stopPropagation()">
                    <button type="button" class="inv-btn sm" data-phase-add-task="${pIdx}"><span class="material-icons">add</span>Tâche</button>
                    <button type="button" class="inv-btn sm" data-phase-check-all="${pIdx}"><span class="material-icons">done_all</span>${pDone === allItems.length && allItems.length ? 'Tout décocher' : 'Tout cocher'}</button>
                </div>
            </div>
            ${isOpen ? `
            <div class="inv-tasks-grid">
                ${visibleItems.length ? visibleItems.map(it => {
            const chkIcon = it.status === 'done' ? 'check' : it.status === 'doing' ? 'more_horiz' : '';
            return `
                    <div class="inv-task ${it.status}" data-item-id="${esc(it.id)}">
                        <button type="button" class="inv-task-chk ${it.status}" data-toggle-task="${esc(it.id)}" title="Cliquer pour cocher / décocher">
                            ${chkIcon ? `<span class="material-icons" style="font-size:14px;font-weight:bold;">${chkIcon}</span>` : ''}
                        </button>
                        <div class="inv-task-body" data-toggle-task="${esc(it.id)}">
                            <div class="inv-task-title" title="${esc(it.title)}">${esc(it.title)}</div>
                            ${it.note ? `<span class="inv-task-note-chip" title="${esc(it.note)}">${esc(it.note)}</span>` : ''}
                        </div>
                        <div class="inv-task-acts">
                            <button type="button" class="inv-icon-btn ${it.note ? 'has-note' : ''}" data-edit-note="${esc(it.id)}" title="${it.note ? `Note : ${esc(it.note)}` : 'Ajouter une note'}"><span class="material-icons" style="font-size:16px;">sticky_note_2</span></button>
                            <button type="button" class="inv-icon-btn" data-del-task="${esc(it.id)}" title="Supprimer"><span class="material-icons" style="font-size:15px;">close</span></button>
                        </div>
                    </div>`;
        }).join('') : `<div style="padding:12px 15px;color:var(--text-muted);font-size:.81rem;grid-column:1/-1;">Aucune tâche pour ce filtre dans cette phase.</div>`}
            </div>` : ''}
        </div>`;
    }).join('');

    return `
    <div>
        <div class="inv-card" style="margin-bottom:12px;padding:13px 16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                <div style="flex:1;min-width:220px;">
                    <div class="inv-prog-head" style="margin-bottom:5px;">
                        <span style="color:#fff;font-size:.86rem;">Déploiement digital — ${esc(p.name)}</span>
                        <span style="color:var(--gold);font-size:.9rem;">${cp.done} / ${cp.total} (${cp.pct}%)</span>
                    </div>
                    <div class="inv-prog-bar" style="height:8px;"><div class="inv-prog-fill" style="width:${cp.pct}%"></div></div>
                </div>
                <div class="inv-bar">
                    <input type="search" id="inv-chk-search" value="${esc(state.checklistSearch)}" placeholder="Rechercher…" style="background:#0D0F13;border:1px solid rgba(255,255,255,.12);border-radius:8px;color:#fff;padding:6px 10px;font-size:.8rem;width:160px;">
                    ${[['all', 'Toutes'], ['todo', 'À faire'], ['done', 'Faites']].map(([k, l]) => `<button type="button" class="inv-btn sm ${filter === k ? 'primary' : ''}" data-chk-filter="${k}">${l}</button>`).join('')}
                    <button type="button" class="inv-btn sm" id="inv-toggle-all-phases">${allExpanded ? 'Tout replier' : 'Tout déplier'}</button>
                    <button type="button" class="inv-btn sm" id="inv-add-phase"><span class="material-icons">add</span>Phase</button>
                </div>
            </div>
        </div>
        ${phasesHtml}
    </div>`;
}

// ---------- Tab 3: Contract Proposals & Master Template ----------

function renderContractsTab() {
    const p = state.current.partner;
    const contracts = p.contracts || [];
    const active = contracts.find(c => c.id === state.activeContractId) || contracts[0] || null;
    if (active && state.activeContractId !== active.id) state.activeContractId = active.id;

    return `
    <div style="display:grid;gap:14px;">
        <div class="inv-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                <div>
                    <h4 style="margin:0;"><span class="material-icons">gavel</span>Propositions de Contrat — ${esc(p.name)}</h4>
                    <p class="inv-sub">Générez une proposition à partir du Modèle Maître Quasar (pré-remplie avec les données de l'entreprise) et adaptez-la.</p>
                </div>
                <div class="inv-bar">
                    <button type="button" class="inv-btn" id="inv-edit-master"><span class="material-icons">settings</span>Modèle Maître Quasar</button>
                    <button type="button" class="inv-btn primary" id="inv-gen-contract"><span class="material-icons">note_add</span>+ Générer une proposition de contrat</button>
                </div>
            </div>
        </div>

        ${contracts.length ? `
        <div style="display:grid;grid-template-columns:280px minmax(0,1fr);gap:14px;align-items:start;">
            <div class="inv-card" style="padding:12px;">
                <div style="font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;color:var(--text-muted);font-weight:700;margin-bottom:6px;">Versions (${contracts.length})</div>
                <div style="display:grid;gap:6px;">
                    ${contracts.map(c => `
                        <div class="inv-card click" data-select-contract="${esc(c.id)}" style="padding:10px 12px;border-color:${active?.id === c.id ? 'var(--gold)' : 'rgba(255,255,255,.07)'};background:${active?.id === c.id ? 'rgba(223,165,58,.08)' : '#0E1014'};">
                            <div style="font-weight:600;font-size:.85rem;color:#fff;">${esc(c.title)}</div>
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
                                <span class="inv-pill ${c.status === 'signed' ? 'green' : c.status === 'sent' ? 'blue' : 'gold'}">${esc(CONTRACT_STATUS_LABEL[c.status] || c.status)}</span>
                                <span style="font-size:.72rem;color:var(--text-muted);">${esc((c.updatedAt || c.createdAt || '').slice(0, 10))}</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>

            ${active ? `
            <div class="inv-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                    <div class="inv-row" style="flex:1;min-width:260px;">
                        <label class="inv-field">Titre de la proposition<input id="inv-contract-title" value="${esc(active.title)}"></label>
                        <label class="inv-field">Statut
                            <select id="inv-contract-status">
                                ${Object.entries(CONTRACT_STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${active.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
                            </select>
                        </label>
                    </div>
                    <div class="inv-bar">
                        <button type="button" class="inv-btn" id="inv-contract-pdf"><span class="material-icons">picture_as_pdf</span>Exporter PDF</button>
                        <button type="button" class="inv-btn primary" id="inv-contract-save"><span class="material-icons">save</span>Enregistrer</button>
                        <button type="button" class="inv-btn danger sm" id="inv-contract-del"><span class="material-icons">delete</span></button>
                    </div>
                </div>
                <label class="inv-field">Contenu du contrat (modifiable)
                    <textarea id="inv-contract-body" style="min-height:460px;font-family:'Inter',system-ui,sans-serif;font-size:.87rem;line-height:1.6;padding:16px;">${esc(active.body)}</textarea>
                </label>
            </div>` : ''}
        </div>` : `
        <div class="inv-card" style="text-align:center;padding:32px 20px;">
            <span class="material-icons" style="font-size:36px;color:var(--gold);margin:0 auto;">description</span>
            <h3>Aucune proposition de contrat générée pour ${esc(p.name)}</h3>
            <p class="inv-sub">Cliquez sur <b>+ Générer une proposition de contrat</b> pour créer le contrat pré-rempli à partir du Modèle Maître.</p>
        </div>`}
    </div>`;
}

// ---------- Tab 2: Blueprint ERP (Radiographie Opérationnelle & Architecture ERP) ----------

const PAYMENT_METHODS_LIST = [
    ['stripe_card', 'Carte de crédit (Stripe)'],
    ['interac', 'Virement Interac'],
    ['pad_bank', 'Prélèvement bancaire (PAD)'],
    ['cheque', 'Chèque'],
    ['cash', 'Comptant'],
    ['financing', 'Financement']
];

const STRIPE_FEATURES_LIST = [
    ['invoice_payment_link', 'Paiement 1-clic sur factures'],
    ['quote_deposit', 'Acompte en ligne à l\'acceptation du devis'],
    ['recurring_subscription', 'Abonnement / Facturation récurrente'],
    ['online_booking_pay', 'Paiement à la prise de RDV en ligne'],
    ['pos_terminal', 'Terminal sur place (POS)']
];

const ERP_AUTOMATIONS_LIST = [
    ['appointment_sms_reminder', 'Rappel automatique de RDV (SMS & Courriel 24h avant)'],
    ['quote_followup_3d', 'Relance automatique des soumissions non signées (J+3 / J+7)'],
    ['invoice_payment_reminder', 'Relance automatique des factures échues avec lien Stripe'],
    ['google_review_after_payment', 'Envoi automatique de la demande d\'Avis Google après paiement'],
    ['recurring_service_reminder', 'Rappel automatique d\'entretien / renouvellement (6 ou 12 mois)']
];

function setAutosaveStatus(mode = 'saved') {
    const el = document.getElementById('inv-autosave-ind');
    if (!el) return;
    if (mode === 'saving') {
        el.className = 'inv-autosave saving';
        el.innerHTML = `<span class="material-icons" style="font-size:14px;">sync</span>Enregistrement…`;
    } else {
        el.className = 'inv-autosave';
        el.innerHTML = `<span class="material-icons" style="font-size:14px;">cloud_done</span>Enregistré`;
    }
}

function renderBlueprintTab() {
    const p = state.current.partner;
    const bp = p.blueprint || {};
    const team = Array.isArray(bp.team) ? bp.team : [];
    const services = Array.isArray(bp.services) ? bp.services : [];
    const workflow = Array.isArray(bp.workflowSteps) ? bp.workflowSteps : [];
    const docs = Array.isArray(bp.documents) ? bp.documents : [];
    const pay = bp.payments || {};
    const payMethods = new Set(Array.isArray(pay.methods) ? pay.methods : ['stripe_card', 'interac']);
    const stripeFeats = new Set(Array.isArray(pay.stripeFeatures) ? pay.stripeFeatures : ['invoice_payment_link', 'quote_deposit']);
    const autos = new Set(Array.isArray(bp.automations) ? bp.automations : ['appointment_sms_reminder', 'quote_followup_3d', 'invoice_payment_reminder', 'google_review_after_payment']);

    return `
    <div style="display:grid;gap:12px;">
        <!-- Slim 1-Line Toolbar -->
        <div class="inv-bp-toolbar">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="inv-pill gold"><span class="material-icons" style="font-size:13px;">groups</span>${team.length} personne(s)</span>
                <span class="inv-pill blue"><span class="material-icons" style="font-size:13px;">sell</span>${services.length} service(s)</span>
                <span class="inv-pill green"><span class="material-icons" style="font-size:13px;">account_tree</span>${workflow.length} étape(s)</span>
                <span class="inv-pill gold"><span class="material-icons" style="font-size:13px;">folder_copy</span>${docs.length} doc(s)</span>
                <span class="inv-pill ${pay.stripeStatus === 'existing' ? 'green' : 'blue'}">Stripe : ${pay.stripeStatus === 'existing' ? 'Connecté' : pay.stripeStatus === 'stripe_connect' ? 'Connect' : 'À créer'}</span>
            </div>
            <div class="inv-bar">
                <button type="button" class="inv-btn sm ai" id="inv-bp-fill-ai"><span class="material-icons">auto_awesome</span>Dicter le fonctionnement à l'IA</button>
                <button type="button" class="inv-btn sm primary" id="inv-generate-erp-prompt"><span class="material-icons">bolt</span>Cahier des Charges / Prompt ERP</button>
            </div>
        </div>

        <form id="inv-blueprint-form" style="display:grid;gap:12px;">
            <!-- ROW 1: 1. Équipe & Skills + 2. Offre, Prix, Rayon & Client Idéal -->
            <div class="inv-form-grid">
                <!-- 1. Équipe, Skills par personne & Capacité -->
                <div class="inv-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                        <h4 style="margin:0;"><span class="material-icons">groups</span>1. Équipe, Skills & Agenda</h4>
                        <button type="button" class="inv-btn sm" id="inv-bp-add-member" title="Ajout détaillé"><span class="material-icons">open_in_new</span>Détails</button>
                    </div>

                    <!-- Quick Inline Add Person -->
                    <div class="inv-quick-add">
                        <input id="qa-member-name" placeholder="Nom (ex: Marc)" style="flex:1;">
                        <input id="qa-member-role" placeholder="Rôle (ex: Estimateur)" style="flex:1;">
                        <input id="qa-member-skills" placeholder="Skills / Perte de temps…" style="flex:1.5;">
                        <button type="button" class="inv-btn sm primary" id="qa-member-btn" title="Ajouter (Entrée)"><span class="material-icons">add</span></button>
                    </div>

                    ${team.length ? `
                    <div style="display:grid;gap:6px;">
                        ${team.map((m, idx) => `
                        <div class="inv-eco-row" style="flex-direction:column;align-items:stretch;gap:4px;">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                <div style="font-weight:700;color:#fff;font-size:.85rem;">${esc(m.name)} ${m.role ? `<span class="inv-pill gold" style="margin-left:4px;">${esc(m.role)}</span>` : ''}</div>
                                <div class="inv-bar">
                                    <button type="button" class="inv-icon-btn" data-edit-member="${idx}" title="Modifier"><span class="material-icons" style="font-size:15px;">edit</span></button>
                                    <button type="button" class="inv-icon-btn" data-del-member="${idx}" title="Supprimer"><span class="material-icons" style="font-size:15px;">close</span></button>
                                </div>
                            </div>
                            ${m.skills ? `<div style="font-size:.78rem;color:#CBD5E1;"><b>Skills :</b> ${esc(m.skills)}</div>` : ''}
                            ${m.painPoints ? `<div style="font-size:.76rem;color:#FCD34D;"><b>À automatiser :</b> ${esc(m.painPoints)}</div>` : ''}
                        </div>`).join('')}
                    </div>` : ''}

                    <label class="inv-field">Agenda actuel, Types de RDV & Capacité hebdomadaire
                        <textarea name="bp_capacity" style="min-height:60px;" placeholder="Ex: Google Calendar, appels découverte 15 min + visites sur place 1h. Capacité actuelle : 12 clients/semaine (max 25 avec ERP)…">${esc(bp.capacityAndScheduling || '')}</textarea>
                    </label>
                </div>

                <!-- 2. Services offerts, Logique de Prix, Rayon d'action & Client Idéal -->
                <div class="inv-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                        <h4 style="margin:0;"><span class="material-icons">sell</span>2. Services, Prix, Rayon & Client Idéal</h4>
                        <button type="button" class="inv-btn sm" id="inv-bp-add-service" title="Ajout détaillé"><span class="material-icons">open_in_new</span>Détails</button>
                    </div>

                    <!-- Quick Inline Add Service -->
                    <div class="inv-quick-add">
                        <input id="qa-svc-name" placeholder="Nom du service *" style="flex:1.4;">
                        <input id="qa-svc-price" placeholder="Prix (ex: 350 $)" style="flex:.9;">
                        <input id="qa-svc-notes" placeholder="Unité / Détails…" style="flex:1.2;">
                        <button type="button" class="inv-btn sm primary" id="qa-svc-btn" title="Ajouter (Entrée)"><span class="material-icons">add</span></button>
                    </div>

                    ${services.length ? `
                    <div style="display:grid;gap:5px;">
                        ${services.map((s, idx) => `
                        <div class="inv-eco-row">
                            <div style="min-width:0;flex:1;">
                                <div style="font-weight:700;font-size:.84rem;color:#fff;">${esc(s.name)} ${s.priceRange ? `<span class="inv-pill green" style="margin-left:4px;">${esc(s.priceRange)}</span>` : ''}</div>
                                ${(s.durationOrUnit || s.notes) ? `<div style="font-size:.75rem;color:var(--text-muted);">${esc([s.durationOrUnit, s.notes].filter(Boolean).join(' · '))}</div>` : ''}
                            </div>
                            <div class="inv-bar">
                                <button type="button" class="inv-icon-btn" data-edit-service="${idx}" title="Modifier"><span class="material-icons" style="font-size:15px;">edit</span></button>
                                <button type="button" class="inv-icon-btn" data-del-service="${idx}" title="Supprimer"><span class="material-icons" style="font-size:15px;">close</span></button>
                            </div>
                        </div>`).join('')}
                    </div>` : ''}

                    <div class="inv-row">
                        <label class="inv-field">Rayon d'action géographique
                            <input name="bp_area" value="${esc(bp.serviceArea || p.city || '')}" placeholder="Ex: Grand Montréal + 50 km, sur place & à distance">
                        </label>
                        <label class="inv-field">Client / Prospect idéal (ICP)
                            <input name="bp_icp" value="${esc(bp.idealClient || p.branding?.targetAudience || '')}" placeholder="Ex: Propriétaires ou PME avec budget > 3 000 $">
                        </label>
                    </div>
                    <label class="inv-field">Formule de calcul des Prix / Devis & Questions de qualification
                        <textarea name="bp_pricing" style="min-height:60px;" placeholder="Comment chiffrent-ils un devis (forfait fixe, au pi², taux horaire + matériaux) et quelles sont les 3-5 questions posées au prospect ?">${esc([bp.pricingLogic, bp.qualificationQuestions].filter(Boolean).join('\n'))}</textarea>
                    </label>
                </div>
            </div>

            <!-- ROW 2: 3. Process de travail complet (Workflow A à Z) & Automatisations -->
            <div class="inv-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <h4 style="margin:0;"><span class="material-icons">account_tree</span>3. Process de travail complet (du 1er contact au paiement) & Automatisations</h4>
                    <div class="inv-bar">
                        ${!workflow.length ? `<button type="button" class="inv-btn sm primary" id="inv-bp-seed-workflow"><span class="material-icons">auto_fix_high</span>Pré-remplir 5 étapes types</button>` : ''}
                        <button type="button" class="inv-btn sm" id="inv-bp-add-step"><span class="material-icons">add</span>+ Étape détaillée</button>
                    </div>
                </div>

                <!-- Quick Inline Add Step -->
                <div class="inv-quick-add">
                    <input id="qa-step-title" placeholder="Étape (ex: 1. Demande entrante)" style="flex:1.1;">
                    <input id="qa-step-now" placeholder="Aujourd'hui : qui & comment (ex: Téléphone/Excel)" style="flex:1.3;">
                    <input id="qa-step-erp" placeholder="Dans le futur ERP Quasar (ex: Agent IA + Devis auto)" style="flex:1.5;">
                    <button type="button" class="inv-btn sm primary" id="qa-step-btn" title="Ajouter (Entrée)"><span class="material-icons">add</span></button>
                </div>

                ${workflow.length ? `
                <div style="display:grid;gap:6px;">
                    ${workflow.map((w, idx) => `
                    <div class="inv-eco-row" style="display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr) auto;gap:10px;align-items:center;">
                        <span class="inv-pill gold" style="font-weight:800;">#${idx + 1}</span>
                        <div>
                            <div style="font-weight:700;color:#fff;font-size:.85rem;">${esc(w.title)}</div>
                            <div style="font-size:.76rem;color:#94A3B8;"><b>Aujourd'hui :</b> ${esc(w.currentOwnerAndWay || 'À préciser')}</div>
                        </div>
                        <div style="font-size:.78rem;color:#86EFAC;background:rgba(34,197,94,.06);border:1px solid rgba(34,197,94,.2);border-radius:8px;padding:6px 9px;">
                            <b>Futur ERP :</b> ${esc(w.erpTargetAutomation || 'À automatiser dans l\'ERP')}
                        </div>
                        <div class="inv-bar">
                            <button type="button" class="inv-icon-btn" data-edit-step="${idx}" title="Modifier"><span class="material-icons" style="font-size:15px;">edit</span></button>
                            <button type="button" class="inv-icon-btn" data-del-step="${idx}" title="Supprimer"><span class="material-icons" style="font-size:15px;">close</span></button>
                        </div>
                    </div>`).join('')}
                </div>` : ''}

                <div style="border-top:1px solid rgba(255,255,255,.06);padding-top:8px;">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${ERP_AUTOMATIONS_LIST.map(([k, lbl]) => `
                        <label style="display:inline-flex;align-items:center;gap:5px;background:#0D0F13;border:1px solid ${autos.has(k) ? 'rgba(223,165,58,.45)' : 'rgba(255,255,255,.08)'};border-radius:7px;padding:5px 9px;font-size:.76rem;color:#E2E8F0;cursor:pointer;">
                            <input type="checkbox" name="bp_auto" value="${k}" ${autos.has(k) ? 'checked' : ''}>
                            <span>${esc(lbl)}</span>
                        </label>`).join('')}
                    </div>
                </div>
            </div>

            <!-- ROW 3: 4. Paiements, Facturation & Stripe + 5. Documents & Données à intégrer -->
            <div class="inv-form-grid">
                <!-- 4. Paiements, Facturation & Intégration Stripe -->
                <div class="inv-card">
                    <h4><span class="material-icons">payments</span>4. Paiements, Facturation & Stripe</h4>
                    <div style="display:flex;gap:5px;flex-wrap:wrap;">
                        ${PAYMENT_METHODS_LIST.map(([k, lbl]) => `
                        <label style="display:inline-flex;align-items:center;gap:5px;background:#0D0F13;border:1px solid ${payMethods.has(k) ? 'rgba(74,222,128,.45)' : 'rgba(255,255,255,.08)'};border-radius:7px;padding:4px 8px;font-size:.75rem;color:#E2E8F0;cursor:pointer;">
                            <input type="checkbox" name="bp_pay_method" value="${k}" ${payMethods.has(k) ? 'checked' : ''}>
                            <span>${esc(lbl)}</span>
                        </label>`).join('')}
                    </div>

                    <div class="inv-row3">
                        <label class="inv-field">Statut Stripe
                            <select name="bp_stripe_status">
                                <option value="to_create" ${pay.stripeStatus === 'to_create' ? 'selected' : ''}>À créer par Quasar</option>
                                <option value="existing" ${pay.stripeStatus === 'existing' ? 'selected' : ''}>Compte existant</option>
                                <option value="stripe_connect" ${pay.stripeStatus === 'stripe_connect' ? 'selected' : ''}>Stripe Connect</option>
                            </select>
                        </label>
                        <label class="inv-field">Taxes
                            <input name="bp_taxes" value="${esc(pay.taxes || 'TPS (5%) + TVQ (9.975%)')}" placeholder="TPS + TVQ…">
                        </label>
                        <label class="inv-field">Comptabilité
                            <input name="bp_accounting" value="${esc(pay.accountingSoftware || '')}" placeholder="QuickBooks, Excel…">
                        </label>
                    </div>

                    <div style="display:flex;gap:5px;flex-wrap:wrap;">
                        ${STRIPE_FEATURES_LIST.map(([k, lbl]) => `
                        <label style="display:inline-flex;align-items:center;gap:5px;background:#0D0F13;border:1px solid ${stripeFeats.has(k) ? 'rgba(223,165,58,.45)' : 'rgba(255,255,255,.08)'};border-radius:7px;padding:4px 8px;font-size:.75rem;color:#E2E8F0;cursor:pointer;">
                            <input type="checkbox" name="bp_stripe_feat" value="${k}" ${stripeFeats.has(k) ? 'checked' : ''}>
                            <span>${esc(lbl)}</span>
                        </label>`).join('')}
                    </div>

                    <label class="inv-field">Flux d'encaissement & Acomptes
                        <input name="bp_pay_flow" value="${esc(pay.flowAndDeposits || '')}" placeholder="Ex: 35% d'acompte par lien Stripe à l'acceptation du devis + 65% à la livraison">
                    </label>
                </div>

                <!-- 5. Documents de travail & Données à intégrer à l'ERP -->
                <div class="inv-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                        <h4 style="margin:0;"><span class="material-icons">folder_copy</span>5. Documents & Migration ERP</h4>
                        <button type="button" class="inv-btn sm primary" id="inv-bp-add-doc"><span class="material-icons">upload_file</span>+ Document / Fichier</button>
                    </div>

                    ${docs.length ? `
                    <div style="display:grid;gap:6px;">
                        ${docs.map((d, idx) => `
                        <div class="inv-eco-row">
                            <div style="min-width:0;flex:1;">
                                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                                    <span style="font-weight:700;font-size:.84rem;color:#fff;">${esc(d.title)}</span>
                                    <span class="inv-pill gold">${esc(d.type || 'Document')}</span>
                                    <span class="inv-pill ${d.status === 'integrated' ? 'green' : 'blue'}">${d.status === 'integrated' ? 'Intégré ERP' : 'À intégrer'}</span>
                                </div>
                                ${d.fileName ? `<div style="font-size:.72rem;color:var(--gold);margin-top:2px;">📎 ${esc(d.fileName)}</div>` : ''}
                                ${d.contentOrNotes ? `<div style="font-size:.74rem;color:var(--text-muted);margin-top:2px;">${esc(d.contentOrNotes)}</div>` : ''}
                            </div>
                            <div class="inv-bar">
                                ${d.fileDataUrl ? `<a href="${esc(d.fileDataUrl)}" download="${esc(d.fileName || d.title)}" class="inv-btn sm" title="Télécharger"><span class="material-icons">download</span></a>` : ''}
                                <button type="button" class="inv-icon-btn" data-toggle-doc-status="${idx}" title="Basculer À intégrer / Intégré"><span class="material-icons" style="font-size:15px;">check_circle</span></button>
                                <button type="button" class="inv-icon-btn" data-del-doc="${idx}" title="Supprimer"><span class="material-icons" style="font-size:15px;">close</span></button>
                            </div>
                        </div>`).join('')}
                    </div>` : `<div class="inv-sub">Cliquez sur <b>+ Document / Fichier</b> pour téléverser leurs modèles (soumission, bon de travail, Excel, facture…).</div>`}

                    <label class="inv-field">Logiciels actuels à remplacer & Bases de données à importer au Jour 1
                        <textarea name="bp_migration" style="min-height:60px;" placeholder="Ex: Remplacer Jobber + Calendly. Importer leur fichier Excel de 850 clients et leur grille de 40 services/prix…">${esc(bp.currentToolsAndMigration || '')}</textarea>
                    </label>
                </div>
            </div>
        </form>
    </div>`;
}

// ---------- Event Binding for Partner Detail ----------

function bindPartnerDetail(root) {
    const p = state.current.partner;

    root.querySelector('#inv-back')?.addEventListener('click', () => loadList({ pushHistory: true }));
    root.querySelector('#inv-partner-switcher')?.addEventListener('change', (e) => {
        const nextId = e.target.value;
        if (nextId && nextId !== p.id) openPartner(nextId, state.tab);
    });
    root.querySelector('#inv-open-wizard')?.addEventListener('click', () => openNewPartnerModal(p));
    root.querySelector('#inv-open-ai')?.addEventListener('click', () => openAssistantForCurrent());
    root.querySelector('#inv-toggle-missing')?.addEventListener('click', () => {
        state.missingCollapsed = !state.missingCollapsed;
        render();
    });
    root.querySelector('#inv-close-missing')?.addEventListener('click', () => {
        state.missingCollapsed = true;
        render();
    });

    // Feed all missing data prompts to AI assistant
    root.querySelector('#inv-feed-missing-ai')?.addEventListener('click', () => {
        const missingList = (state.current.missing || []).map(m => `- ${m.label} : `).join('\n');
        const draft = `Voici les informations complémentaires pour ${p.name} :\n${missingList}`;
        openAssistantForCurrent(draft);
    });

    // Click a missing data chip -> jump to field in overview tab & focus it
    root.querySelectorAll('[data-focus-field]').forEach(btn => btn.addEventListener('click', () => {
        const fieldPath = btn.dataset.focusField;
        if (state.tab !== 'overview') {
            state.tab = 'overview';
            syncNavState({ pushHistory: true });
            render();
        }
        requestAnimationFrame(() => {
            const labelEl = document.querySelector(`[data-f="${fieldPath}"]`);
            if (labelEl) {
                labelEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                labelEl.classList.add('pulse-focus');
                const input = labelEl.querySelector('input, textarea, select');
                input?.focus();
                setTimeout(() => labelEl.classList.remove('pulse-focus'), 2600);
            }
        });
    }));

    // Tab switching
    root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
        state.tab = b.dataset.tab;
        syncNavState({ pushHistory: true });
        render();
    }));

    // Quick generate contract
    const genContract = async () => {
        try {
            const res = await api(`/${p.id}/generate-contract`, { method: 'POST', body: {} });
            state.current = res.view;
            state.activeContractId = res.contract.id;
            state.tab = 'contracts';
            syncNavState({ pushHistory: true });
            render();
            toast('Proposition de contrat générée depuis le Modèle Maître.');
        } catch (e) {
            toast(e.message, 'error');
        }
    };
    root.querySelector('#inv-quick-contract')?.addEventListener('click', genContract);
    root.querySelector('#inv-gen-contract')?.addEventListener('click', genContract);
    root.querySelector('#inv-edit-master')?.addEventListener('click', openMasterContractModal);

    // Delete partner
    root.querySelector('#inv-delete')?.addEventListener('click', async () => {
        if (!(await erpConfirm(`Supprimer l'entreprise partenaire « ${p.name} » et son dossier ?`, { danger: true, okText: 'Supprimer' }))) return;
        try {
            await api(`/${p.id}`, { method: 'DELETE' });
            toast('Entreprise partenaire supprimée.');
            await loadList();
        } catch (e) {
            toast(e.message, 'error');
        }
    });

    // Bind active tab controls
    if (state.tab === 'overview') {
        bindOverviewTab(root, p);
        bindCampaignsTab(root, p);
        bindAgentsTab(root, p);
    } else if (state.tab === 'blueprint') {
        bindBlueprintTab(root, p);
    } else if (state.tab === 'checklist') {
        bindChecklistTab(root, p);
    } else if (state.tab === 'contracts') {
        bindContractsTab(root, p);
    }
}

function bindOverviewTab(root, p) {
    const form = root.querySelector('#inv-overview-form');
    if (!form) return;
    let overviewTimer = null;

    const buildOverviewBody = () => {
        const fd = new FormData(form);
        const g = (k) => String(fd.get(k) ?? '').trim();
        return {
            name: g('name') || p.name,
            legalName: g('legalName'),
            status: g('status'),
            industry: g('industry'),
            city: g('city'),
            websiteUrl: g('websiteUrl'),
            contact: {
                ...p.contact,
                name: g('contact_name'),
                email: g('contact_email'),
                phone: g('contact_phone'),
                address: g('contact_address')
            },
            legalStructure: {
                ...p.legalStructure,
                form: g('legal_form')
            },
            dealTerms: {
                ...p.dealTerms,
                currency: g('deal_currency'),
                estimatedServicesValue: Number(g('deal_est_value') || 0),
                deferredAmount: Number(g('deal_deferred') || 0),
                paymentDelayMonths: Number(g('deal_delay') || 6),
                equityPercent: Number(g('deal_equity') || 0),
                revSharePercent: Number(g('deal_revshare') || 0),
                paymentTrigger: g('deal_trigger')
            },
            notes: g('notes')
        };
    };

    const triggerOverviewAutosave = () => {
        clearTimeout(overviewTimer);
        setAutosaveStatus('saving');
        overviewTimer = setTimeout(async () => {
            try {
                state.current = await api(`/${p.id}`, { method: 'PATCH', body: buildOverviewBody() });
                setAutosaveStatus('saved');
            } catch (_) { }
        }, 650);
    };

    form.addEventListener('input', triggerOverviewAutosave);
    form.addEventListener('change', triggerOverviewAutosave);
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearTimeout(overviewTimer);
        setAutosaveStatus('saving');
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: buildOverviewBody() });
            setAutosaveStatus('saved');
            render();
            toast('Fiche enregistrée.');
        } catch (err) {
            toast(err.message, 'error');
        }
    });
}

function bindBlueprintTab(root, p) {
    const bp = p.blueprint = p.blueprint || {};
    bp.team = Array.isArray(bp.team) ? bp.team : [];
    bp.services = Array.isArray(bp.services) ? bp.services : [];
    bp.workflowSteps = Array.isArray(bp.workflowSteps) ? bp.workflowSteps : [];
    bp.documents = Array.isArray(bp.documents) ? bp.documents : [];
    bp.payments = bp.payments || {};
    let bpTimer = null;

    const readFormFieldsIntoBp = () => {
        const form = root.querySelector('#inv-blueprint-form');
        if (!form) return;
        const fd = new FormData(form);
        const g = (k) => String(fd.get(k) ?? '').trim();
        bp.capacityAndScheduling = g('bp_capacity');
        bp.serviceArea = g('bp_area');
        bp.idealClient = g('bp_icp');
        bp.pricingLogic = g('bp_pricing');
        bp.automations = fd.getAll('bp_auto');
        bp.payments = {
            ...bp.payments,
            methods: fd.getAll('bp_pay_method'),
            stripeStatus: g('bp_stripe_status') || 'to_create',
            taxes: g('bp_taxes'),
            accountingSoftware: g('bp_accounting'),
            stripeFeatures: fd.getAll('bp_stripe_feat'),
            flowAndDeposits: g('bp_pay_flow')
        };
        bp.currentToolsAndMigration = g('bp_migration');
    };

    const saveBlueprint = async (msg = 'Blueprint ERP enregistré.', reRender = true) => {
        clearTimeout(bpTimer);
        readFormFieldsIntoBp();
        setAutosaveStatus('saving');
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { blueprint: bp } });
            setAutosaveStatus('saved');
            if (reRender) render();
            if (msg) toast(msg);
        } catch (e) {
            toast(e.message, 'error');
        }
    };

    const bpForm = root.querySelector('#inv-blueprint-form');
    const triggerBpAutosave = (e) => {
        if (e.target.closest('.inv-quick-add')) return;
        clearTimeout(bpTimer);
        setAutosaveStatus('saving');
        bpTimer = setTimeout(() => saveBlueprint(null, false), 650);
    };
    bpForm?.addEventListener('input', triggerBpAutosave);
    bpForm?.addEventListener('change', triggerBpAutosave);
    bpForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        await saveBlueprint('Blueprint ERP enregistré.', true);
    });

    // Quick Inline Add Handlers (Enter or + button)
    const quickAddMember = async () => {
        const name = root.querySelector('#qa-member-name')?.value.trim();
        const role = root.querySelector('#qa-member-role')?.value.trim();
        const skills = root.querySelector('#qa-member-skills')?.value.trim();
        if (!name) return root.querySelector('#qa-member-name')?.focus();
        bp.team.push({ id: `member-${Date.now()}`, name, role, skills, painPoints: '' });
        await saveBlueprint('Personne ajoutée.', true);
        document.getElementById('qa-member-name')?.focus();
    };
    root.querySelector('#qa-member-btn')?.addEventListener('click', quickAddMember);
    ['#qa-member-name', '#qa-member-role', '#qa-member-skills'].forEach(sel => {
        root.querySelector(sel)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); quickAddMember(); } });
    });

    const quickAddService = async () => {
        const name = root.querySelector('#qa-svc-name')?.value.trim();
        const priceRange = root.querySelector('#qa-svc-price')?.value.trim();
        const notes = root.querySelector('#qa-svc-notes')?.value.trim();
        if (!name) return root.querySelector('#qa-svc-name')?.focus();
        bp.services.push({ id: `svc-${Date.now()}`, name, priceRange, durationOrUnit: '', notes });
        await saveBlueprint('Service ajouté.', true);
        document.getElementById('qa-svc-name')?.focus();
    };
    root.querySelector('#qa-svc-btn')?.addEventListener('click', quickAddService);
    ['#qa-svc-name', '#qa-svc-price', '#qa-svc-notes'].forEach(sel => {
        root.querySelector(sel)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); quickAddService(); } });
    });

    const quickAddStep = async () => {
        const title = root.querySelector('#qa-step-title')?.value.trim();
        const currentOwnerAndWay = root.querySelector('#qa-step-now')?.value.trim();
        const erpTargetAutomation = root.querySelector('#qa-step-erp')?.value.trim();
        if (!title) return root.querySelector('#qa-step-title')?.focus();
        bp.workflowSteps.push({ id: `step-${Date.now()}`, title, currentOwnerAndWay, erpTargetAutomation });
        await saveBlueprint('Étape ajoutée.', true);
        document.getElementById('qa-step-title')?.focus();
    };
    root.querySelector('#qa-step-btn')?.addEventListener('click', quickAddStep);
    ['#qa-step-title', '#qa-step-now', '#qa-step-erp'].forEach(sel => {
        root.querySelector(sel)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); quickAddStep(); } });
    });

    root.querySelector('#inv-bp-fill-ai')?.addEventListener('click', () => {
        openAssistantForCurrent(`Voici comment fonctionne ${p.name} au quotidien (équipe et skills par personne, services et calcul des prix, rayon d'action, client idéal, process de travail de A à Z, prise de paiement / Stripe et documents utilisés) :\n- `);
    });

    root.querySelector('#inv-generate-erp-prompt')?.addEventListener('click', () => {
        readFormFieldsIntoBp();
        openErpPromptModal(p);
    });

    // --- 1. Team Members ---
    const openMemberModal = (member = null, editIdx = -1) => {
        const bg = document.createElement('div');
        bg.className = 'inv-modal-bg';
        bg.innerHTML = `
        <div class="inv-modal" style="max-width:480px;">
            <h3 style="margin:0 0 10px;color:var(--gold);">${member ? 'Modifier la personne' : 'Ajouter une personne de l\'équipe'}</h3>
            <form style="display:grid;gap:11px;">
                <div class="inv-row">
                    <label class="inv-field">Prénom & Nom *<input name="name" required value="${esc(member?.name || '')}" placeholder="Ex: Marc Leblanc"></label>
                    <label class="inv-field">Rôle / Poste<input name="role" value="${esc(member?.role || '')}" placeholder="Ex: Estimateur / Technicien"></label>
                </div>
                <label class="inv-field">Compétences (Skills) & Responsabilités au quotidien<textarea name="skills" placeholder="Ce qu'il maîtrise et fait tous les jours…">${esc(member?.skills || '')}</textarea></label>
                <label class="inv-field">Perte de temps actuelle / Ce que l'ERP ou l'IA doit lui automatiser<textarea name="painPoints" placeholder="Ex: Perd 1h30 chaque soir à refaire ses soumissions et relancer les clients…">${esc(member?.painPoints || '')}</textarea></label>
                <div class="inv-bar" style="justify-content:flex-end;">
                    <button type="button" class="inv-btn" data-close>Annuler</button>
                    <button type="submit" class="inv-btn primary">Enregistrer</button>
                </div>
            </form>
        </div>`;
        document.body.appendChild(bg);
        bg.querySelector('[data-close]').addEventListener('click', () => bg.remove());
        bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
        bg.querySelector('input[name="name"]')?.focus();
        bg.querySelector('form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const item = {
                id: member?.id || `member-${Date.now()}`,
                name: String(fd.get('name') || '').trim(),
                role: String(fd.get('role') || '').trim(),
                skills: String(fd.get('skills') || '').trim(),
                painPoints: String(fd.get('painPoints') || '').trim()
            };
            if (!item.name) return;
            readFormFieldsIntoBp();
            if (editIdx >= 0) bp.team[editIdx] = item;
            else bp.team.push(item);
            bg.remove();
            await saveBlueprint('Équipe mise à jour.');
        });
    };
    root.querySelector('#inv-bp-add-member')?.addEventListener('click', () => openMemberModal());
    root.querySelectorAll('[data-edit-member]').forEach(b => b.addEventListener('click', () => {
        const idx = Number(b.dataset.editMember);
        if (bp.team[idx]) openMemberModal(bp.team[idx], idx);
    }));
    root.querySelectorAll('[data-del-member]').forEach(b => b.addEventListener('click', async () => {
        bp.team.splice(Number(b.dataset.delMember), 1);
        await saveBlueprint('Membre retiré.');
    }));

    // --- 2. Services ---
    const openServiceModal = (svc = null, editIdx = -1) => {
        const bg = document.createElement('div');
        bg.className = 'inv-modal-bg';
        bg.innerHTML = `
        <div class="inv-modal" style="max-width:480px;">
            <h3 style="margin:0 0 10px;color:var(--gold);">${svc ? 'Modifier le service' : 'Ajouter un service offert'}</h3>
            <form style="display:grid;gap:11px;">
                <label class="inv-field">Nom du service / produit *<input name="name" required value="${esc(svc?.name || '')}" placeholder="Ex: Bilan de santé préventif complet"></label>
                <div class="inv-row">
                    <label class="inv-field">Prix / Fourchette ($)<input name="priceRange" value="${esc(svc?.priceRange || '')}" placeholder="Ex: À partir de 350 $"></label>
                    <label class="inv-field">Durée / Unité<input name="durationOrUnit" value="${esc(svc?.durationOrUnit || '')}" placeholder="Ex: 60 min / Au pi² / Forfait"></label>
                </div>
                <label class="inv-field">Particularités ou étapes incluses<textarea name="notes" placeholder="Détails utiles pour le module Devis/Facturation et l'Agent IA…">${esc(svc?.notes || '')}</textarea></label>
                <div class="inv-bar" style="justify-content:flex-end;">
                    <button type="button" class="inv-btn" data-close>Annuler</button>
                    <button type="submit" class="inv-btn primary">Enregistrer</button>
                </div>
            </form>
        </div>`;
        document.body.appendChild(bg);
        bg.querySelector('[data-close]').addEventListener('click', () => bg.remove());
        bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
        bg.querySelector('input[name="name"]')?.focus();
        bg.querySelector('form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const item = {
                id: svc?.id || `svc-${Date.now()}`,
                name: String(fd.get('name') || '').trim(),
                priceRange: String(fd.get('priceRange') || '').trim(),
                durationOrUnit: String(fd.get('durationOrUnit') || '').trim(),
                notes: String(fd.get('notes') || '').trim()
            };
            if (!item.name) return;
            readFormFieldsIntoBp();
            if (editIdx >= 0) bp.services[editIdx] = item;
            else bp.services.push(item);
            bg.remove();
            await saveBlueprint('Service enregistré.');
        });
    };
    root.querySelector('#inv-bp-add-service')?.addEventListener('click', () => openServiceModal());
    root.querySelectorAll('[data-edit-service]').forEach(b => b.addEventListener('click', () => {
        const idx = Number(b.dataset.editService);
        if (bp.services[idx]) openServiceModal(bp.services[idx], idx);
    }));
    root.querySelectorAll('[data-del-service]').forEach(b => b.addEventListener('click', async () => {
        bp.services.splice(Number(b.dataset.delService), 1);
        await saveBlueprint('Service retiré.');
    }));

    // --- 3. Workflow Steps ---
    root.querySelector('#inv-bp-seed-workflow')?.addEventListener('click', async () => {
        readFormFieldsIntoBp();
        bp.workflowSteps = [
            { id: 'step-1', title: '1. Demande entrante & Qualification', currentOwnerAndWay: 'Téléphone / Courriel manuel', erpTargetAutomation: 'Agent IA (Vocal + Chat) qualifie le prospect et crée la fiche dans le Pipeline ERP' },
            { id: 'step-2', title: '2. Prise de RDV / Visite ou Consultation', currentOwnerAndWay: 'Échanges téléphoniques pour trouver un créneau', erpTargetAutomation: 'Réservation automatique dans l\'Agenda ERP + Rappel SMS 24h avant' },
            { id: 'step-3', title: '3. Soumission / Devis & Acompte', currentOwnerAndWay: 'Devis rédigé manuellement (Word / Excel)', erpTargetAutomation: 'Générateur de Devis ERP en 1 clic + Signature & Paiement d\'acompte Stripe en ligne' },
            { id: 'step-4', title: '4. Exécution du service & Suivi', currentOwnerAndWay: 'Notes papier / textos entre l\'équipe', erpTargetAutomation: 'Fiche de travail / Dossier client dans l\'ERP avec checklist terrain et photos' },
            { id: 'step-5', title: '5. Facturation finale, Avis Google & Fidélisation', currentOwnerAndWay: 'Facture manuelle + peu de relances d\'avis', erpTargetAutomation: 'Facture Stripe automatique + Envoi SMS Avis Google 5★ + Rappel récurrent' }
        ];
        await saveBlueprint('Process standard en 5 étapes initialisé.');
    });

    const openStepModal = (stepObj = null, editIdx = -1) => {
        const bg = document.createElement('div');
        bg.className = 'inv-modal-bg';
        bg.innerHTML = `
        <div class="inv-modal" style="max-width:520px;">
            <h3 style="margin:0 0 10px;color:var(--gold);">${stepObj ? 'Modifier l\'étape du process' : 'Ajouter une étape au process'}</h3>
            <form style="display:grid;gap:11px;">
                <label class="inv-field">Titre de l'étape *<input name="title" required value="${esc(stepObj?.title || '')}" placeholder="Ex: 3. Envoi de la soumission & prise d'acompte"></label>
                <label class="inv-field">Comment ils le font aujourd'hui (Qui & avec quel outil ?)<textarea name="currentOwnerAndWay" placeholder="Ex: Le patron prépare un PDF sur Word le soir et l'envoie par courriel…">${esc(stepObj?.currentOwnerAndWay || '')}</textarea></label>
                <label class="inv-field">Comment le futur ERP Quasar va l'optimiser / automatiser<textarea name="erpTargetAutomation" placeholder="Ex: Génération du devis en 30 sec depuis le catalogue ERP + lien d'acceptation et paiement d'acompte Stripe…">${esc(stepObj?.erpTargetAutomation || '')}</textarea></label>
                <div class="inv-bar" style="justify-content:flex-end;">
                    <button type="button" class="inv-btn" data-close>Annuler</button>
                    <button type="submit" class="inv-btn primary">Enregistrer</button>
                </div>
            </form>
        </div>`;
        document.body.appendChild(bg);
        bg.querySelector('[data-close]').addEventListener('click', () => bg.remove());
        bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
        bg.querySelector('input[name="title"]')?.focus();
        bg.querySelector('form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const item = {
                id: stepObj?.id || `step-${Date.now()}`,
                title: String(fd.get('title') || '').trim(),
                currentOwnerAndWay: String(fd.get('currentOwnerAndWay') || '').trim(),
                erpTargetAutomation: String(fd.get('erpTargetAutomation') || '').trim()
            };
            if (!item.title) return;
            readFormFieldsIntoBp();
            if (editIdx >= 0) bp.workflowSteps[editIdx] = item;
            else bp.workflowSteps.push(item);
            bg.remove();
            await saveBlueprint('Étape du process enregistrée.');
        });
    };
    root.querySelector('#inv-bp-add-step')?.addEventListener('click', () => openStepModal());
    root.querySelectorAll('[data-edit-step]').forEach(b => b.addEventListener('click', () => {
        const idx = Number(b.dataset.editStep);
        if (bp.workflowSteps[idx]) openStepModal(bp.workflowSteps[idx], idx);
    }));
    root.querySelectorAll('[data-del-step]').forEach(b => b.addEventListener('click', async () => {
        bp.workflowSteps.splice(Number(b.dataset.delStep), 1);
        await saveBlueprint('Étape retirée.');
    }));

    // --- 5. Documents & Templates to integrate into ERP ---
    root.querySelector('#inv-bp-add-doc')?.addEventListener('click', () => {
        const bg = document.createElement('div');
        bg.className = 'inv-modal-bg';
        bg.innerHTML = `
        <div class="inv-modal" style="max-width:520px;">
            <h3 style="margin:0 0 10px;color:var(--gold);">Ajouter un document de l'entreprise à intégrer à l'ERP</h3>
            <form style="display:grid;gap:11px;">
                <div class="inv-row">
                    <label class="inv-field">Nom du document *<input name="title" required placeholder="Ex: Modèle de soumission actuel"></label>
                    <label class="inv-field">Catégorie
                        <select name="type">
                            <option value="Devis / Soumission">Devis / Soumission</option>
                            <option value="Facture">Facture</option>
                            <option value="Contrat client">Contrat client</option>
                            <option value="Bon de travail / Terrain">Bon de travail / Terrain</option>
                            <option value="Grille de prix Excel">Grille de prix Excel</option>
                            <option value="Formulaire d'accueil">Formulaire d'accueil</option>
                            <option value="Autre">Autre</option>
                        </select>
                    </label>
                </div>
                <label class="inv-field">Fichier (PDF, Image, Excel, Word — max ~250 Ko ou collez le contenu ci-dessous)
                    <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.csv,.txt,.doc,.docx,.xls,.xlsx">
                </label>
                <label class="inv-field">Champs clés, structure du document ou lien externe (Google Drive / Notion)
                    <textarea name="contentOrNotes" placeholder="Listez les champs présents sur ce document ou collez son texte pour qu'il soit intégré tel quel dans leur futur ERP…"></textarea>
                </label>
                <div class="inv-bar" style="justify-content:flex-end;">
                    <button type="button" class="inv-btn" data-close>Annuler</button>
                    <button type="submit" class="inv-btn primary">Ajouter au Blueprint</button>
                </div>
            </form>
        </div>`;
        document.body.appendChild(bg);
        bg.querySelector('[data-close]').addEventListener('click', () => bg.remove());
        bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
        bg.querySelector('input[name="title"]')?.focus();
        bg.querySelector('form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const fileInput = bg.querySelector('input[name="file"]');
            const file = fileInput?.files?.[0] || null;
            let fileDataUrl = '';
            let fileName = '';
            if (file) {
                fileName = file.name;
                if (file.size <= 260000) {
                    fileDataUrl = await new Promise((resolve) => {
                        const r = new FileReader();
                        r.onload = () => resolve(String(r.result || ''));
                        r.onerror = () => resolve('');
                        r.readAsDataURL(file);
                    });
                } else {
                    toast('Fichier volumineux : le nom du fichier a été enregistré (privilégiez un lien ou résumé pour > 250 Ko).');
                }
            }
            readFormFieldsIntoBp();
            bp.documents.push({
                id: `doc-${Date.now()}`,
                title: String(fd.get('title') || '').trim(),
                type: String(fd.get('type') || 'Document').trim(),
                status: 'to_integrate',
                fileName,
                fileDataUrl,
                contentOrNotes: String(fd.get('contentOrNotes') || '').trim()
            });
            bg.remove();
            await saveBlueprint('Document ajouté au Blueprint ERP.');
        });
    });

    root.querySelectorAll('[data-toggle-doc-status]').forEach(b => b.addEventListener('click', async () => {
        const docItem = bp.documents[Number(b.dataset.toggleDocStatus)];
        if (!docItem) return;
        docItem.status = docItem.status === 'integrated' ? 'to_integrate' : 'integrated';
        await saveBlueprint('Statut du document mis à jour.');
    }));
    root.querySelectorAll('[data-del-doc]').forEach(b => b.addEventListener('click', async () => {
        bp.documents.splice(Number(b.dataset.delDoc), 1);
        await saveBlueprint('Document retiré.');
    }));
}

function openErpPromptModal(p) {
    const bp = p.blueprint || {};
    const pay = bp.payments || {};
    const teamLines = (bp.team || []).map(m => `- ${m.name} (${m.role || 'Équipe'}) — Skills: ${m.skills || 'N/A'} | À automatiser: ${m.painPoints || 'N/A'}`).join('\n') || '- À compléter';
    const svcLines = (bp.services || []).map(s => `- ${s.name} (${s.priceRange || 'Prix à définir'}${s.durationOrUnit ? `, ${s.durationOrUnit}` : ''})${s.notes ? ` : ${s.notes}` : ''}`).join('\n') || '- À compléter';
    const wfLines = (bp.workflowSteps || []).map((w, i) => `${i + 1}. ${w.title}\n   • Actuel : ${w.currentOwnerAndWay || 'N/A'}\n   • Cible ERP Quasar : ${w.erpTargetAutomation || 'N/A'}`).join('\n') || '- Process standard à 5 étapes';
    const docLines = (bp.documents || []).map(d => `- [${d.type}] ${d.title}${d.fileName ? ` (Fichier: ${d.fileName})` : ''}${d.contentOrNotes ? ` → ${d.contentOrNotes}` : ''}`).join('\n') || '- Modèles de devis et factures standards';

    const specText = `CAHIER DES CHARGES & BLUEPRINT ERP SUR MESURE — ${p.name.toUpperCase()}
====================================================================
Entreprise : ${p.name}${p.legalName ? ` (${p.legalName})` : ''}
Secteur : ${p.industry || 'À préciser'} | Ville / Rayon : ${bp.serviceArea || p.city || 'À préciser'}
Dirigeant : ${p.contact?.name || 'À préciser'} (${p.contact?.email || ''} ${p.contact?.phone || ''})

1. BRIEF, POSITIONNEMENT & CLIENT IDÉAL (ICP)
- Client / Prospect idéal : ${bp.idealClient || p.branding?.targetAudience || 'À préciser'}
- Brief & Stratégie : ${buildUnifiedBrief(p) || 'À préciser'}

2. ÉQUIPE, RÔLES, COMPÉTENCES & CAPACITÉ / AGENDA
${teamLines}
- Agenda & Capacité : ${bp.capacityAndScheduling || 'Agenda ERP connecté + prise de RDV automatisée'}

3. SERVICES OFFERTS & LOGIQUE DE CALCUL DES PRIX (DEVIS)
${svcLines}
- Formule de calcul des prix / devis : ${bp.pricingLogic || 'Catalogue de services + quantités + taxes'}
- Questions obligatoires de qualification : ${bp.qualificationQuestions || 'Nom, besoin, délais, budget'}

4. PROCESSUS DE TRAVAIL COMPLET (WORKFLOW DE A À Z DANS L'ERP)
${wfLines}
- Automatisations actives : ${(bp.automations || []).join(', ') || 'Rappels RDV SMS/Email, Relance devis J+3, Relance factures, Avis Google après paiement'}

5. PAIEMENTS, FACTURATION & INTÉGRATION STRIPE
- Moyens de paiement acceptés : ${(pay.methods || []).join(', ') || 'Carte de crédit (Stripe), Virement Interac'}
- Statut Stripe : ${pay.stripeStatus || 'to_create'} | Fonctions Stripe ERP : ${(pay.stripeFeatures || []).join(', ') || 'Liens de paiement factures + Acomptes devis'}
- Flux d'encaissement & Acomptes : ${pay.flowAndDeposits || 'Acompte à l\'acceptation du devis + solde à la livraison'}
- Taxes applicables : ${pay.taxes || 'TPS + TVQ'} | Comptabilité actuelle : ${pay.accountingSoftware || 'N/A'}

6. DOCUMENTS DE L'ENTREPRISE & MIGRATION DE DONNÉES À INTÉGRER
${docLines}
- Outils remplacés & Données à importer au Jour 1 : ${bp.currentToolsAndMigration || 'Import des clients et du catalogue existants'}`;

    const bg = document.createElement('div');
    bg.className = 'inv-modal-bg';
    bg.innerHTML = `
    <div class="inv-modal" style="max-width:820px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;">
            <h3 style="margin:0;color:var(--gold);display:flex;align-items:center;gap:8px;"><span class="material-icons">bolt</span>Cahier des Charges & Prompt ERP — ${esc(p.name)}</h3>
            <button type="button" class="inv-btn sm" data-close>Fermer</button>
        </div>
        <p class="inv-sub" style="margin-bottom:10px;">Ce Blueprint synthétise 100 % du fonctionnement de <b>${esc(p.name)}</b>. Vous pouvez le copier en 1 clic pour construire son ERP sur mesure ou sa Démo Web.</p>
        <textarea id="inv-erp-prompt-text" readonly style="width:100%;min-height:420px;background:#0B0D11;border:1px solid rgba(223,165,58,.35);border-radius:10px;color:#E2E8F0;padding:14px;font:400 .83rem/1.55 'Inter',monospace;box-sizing:border-box;">${esc(specText)}</textarea>
        <div class="inv-bar" style="justify-content:flex-end;margin-top:12px;">
            <button type="button" class="inv-btn" data-close>Fermer</button>
            <button type="button" class="inv-btn primary" id="inv-copy-erp-prompt"><span class="material-icons">content_copy</span>Copier le Cahier des Charges / Prompt ERP</button>
        </div>
    </div>`;
    document.body.appendChild(bg);
    bg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => bg.remove()));
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    bg.querySelector('#inv-copy-erp-prompt').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(specText);
            toast('Cahier des charges / Prompt ERP copié dans le presse-papiers !');
        } catch (_) {
            const ta = bg.querySelector('#inv-erp-prompt-text');
            ta.select();
            document.execCommand('copy');
            toast('Copié !');
        }
    });
}

function bindChecklistTab(root, p) {
    let saveTimer = null;
    const persistChecklist = async (immediate = false) => {
        clearTimeout(saveTimer);
        const run = async () => {
            try {
                state.current = await api(`/${p.id}`, { method: 'PATCH', body: { checklist: p.checklist } });
                render();
            } catch (e) {
                toast(e.message, 'error');
            }
        };
        if (immediate) await run();
        else saveTimer = setTimeout(run, 450);
    };

    const findItem = (itemId) => {
        for (const ph of (p.checklist || [])) {
            const idx = (ph.items || []).findIndex(i => i.id === itemId);
            if (idx >= 0) return { phase: ph, item: ph.items[idx], idx };
        }
        return null;
    };

    // Accordion phase toggle
    root.querySelectorAll('[data-toggle-phase]').forEach(el => el.addEventListener('click', () => {
        const idx = Number(el.dataset.togglePhase);
        if (!state.openPhases) state.openPhases = new Set();
        if (state.openPhases.has(idx)) state.openPhases.delete(idx);
        else state.openPhases.add(idx);
        render();
    }));

    // Expand / Collapse all phases
    root.querySelector('#inv-toggle-all-phases')?.addEventListener('click', () => {
        const phases = p.checklist || [];
        if (!state.openPhases) state.openPhases = new Set();
        const allOpen = phases.every((_, idx) => state.openPhases.has(idx));
        state.openPhases = allOpen ? new Set() : new Set(phases.map((_, idx) => idx));
        render();
    });

    root.querySelectorAll('[data-chk-filter]').forEach(b => b.addEventListener('click', () => {
        state.checklistFilter = b.dataset.chkFilter;
        syncNavState({ pushHistory: false });
        render();
    }));

    const searchIn = root.querySelector('#inv-chk-search');
    searchIn?.addEventListener('input', () => {
        state.checklistSearch = searchIn.value;
        const pos = searchIn.selectionStart;
        render();
        const nextIn = document.getElementById('inv-chk-search');
        if (nextIn) {
            nextIn.focus();
            nextIn.setSelectionRange(pos, pos);
        }
    });

    // Toggle checkbox or row click (todo/doing -> done, done -> todo)
    root.querySelectorAll('[data-toggle-task]').forEach(b => b.addEventListener('click', () => {
        const found = findItem(b.dataset.toggleTask);
        if (!found) return;
        found.item.status = found.item.status === 'done' ? 'todo' : 'done';
        persistChecklist(true);
    }));

    // Edit note in clean app-native modal
    root.querySelectorAll('[data-edit-note]').forEach(b => b.addEventListener('click', () => {
        const found = findItem(b.dataset.editNote);
        if (!found) return;
        openInputModal({
            title: found.item.title,
            label: 'Note, lien ou détail sur cette tâche',
            placeholder: 'Ex: Fait le 22 nov — lien ou précision…',
            initialValue: found.item.note || '',
            allowEmpty: true,
            onSubmit: async (val) => {
                found.item.note = val;
                await persistChecklist(true);
            }
        });
    }));

    // Delete task
    root.querySelectorAll('[data-del-task]').forEach(b => b.addEventListener('click', () => {
        const found = findItem(b.dataset.delTask);
        if (!found) return;
        found.phase.items.splice(found.idx, 1);
        persistChecklist(true);
    }));

    // Check all in phase
    root.querySelectorAll('[data-phase-check-all]').forEach(b => b.addEventListener('click', () => {
        const pIdx = Number(b.dataset.phaseCheckAll);
        const ph = p.checklist[pIdx];
        if (!ph) return;
        const allDone = (ph.items || []).every(i => i.status === 'done');
        (ph.items || []).forEach(i => { i.status = allDone ? 'todo' : 'done'; });
        persistChecklist(true);
    }));

    // Add task to phase (native modal)
    root.querySelectorAll('[data-phase-add-task]').forEach(b => b.addEventListener('click', () => {
        const pIdx = Number(b.dataset.phaseAddTask);
        const ph = p.checklist[pIdx];
        if (!ph) return;
        openInputModal({
            title: `Nouvelle tâche — ${ph.title}`,
            label: 'Intitulé de la tâche',
            placeholder: 'Ex: Configurer le suivi des conversions Google Ads',
            onSubmit: async (val) => {
                ph.items = ph.items || [];
                ph.items.push({
                    id: `p${pIdx + 1}-custom-${Date.now()}`,
                    title: val,
                    status: 'todo',
                    note: '',
                    assignee: '',
                    dueDate: ''
                });
                state.openPhases?.add(pIdx);
                await persistChecklist(true);
                toast('Tâche ajoutée.');
            }
        });
    }));

    // Add custom phase
    root.querySelector('#inv-add-phase')?.addEventListener('click', () => {
        openInputModal({
            title: 'Nouvelle phase de déploiement',
            label: 'Titre de la phase',
            placeholder: 'Ex: PHASE 6 — STRUCTURE LÉGALE & AUTOMATISATIONS IA',
            onSubmit: async (val) => {
                p.checklist = p.checklist || [];
                const newIdx = p.checklist.length;
                p.checklist.push({
                    id: `phase-${newIdx + 1}-${Date.now()}`,
                    title: val.toUpperCase(),
                    items: []
                });
                state.openPhases?.add(newIdx);
                await persistChecklist(true);
                toast('Nouvelle phase ajoutée.');
            }
        });
    });
}

function bindContractsTab(root, p) {
    root.querySelectorAll('[data-select-contract]').forEach(el => el.addEventListener('click', () => {
        state.activeContractId = el.dataset.selectContract;
        syncNavState({ pushHistory: true });
        render();
    }));

    root.querySelector('#inv-contract-save')?.addEventListener('click', async () => {
        const contracts = [...(p.contracts || [])];
        const cur = contracts.find(c => c.id === state.activeContractId) || contracts[0];
        if (!cur) return;
        cur.title = document.getElementById('inv-contract-title')?.value.trim() || cur.title;
        cur.status = document.getElementById('inv-contract-status')?.value || cur.status;
        cur.body = document.getElementById('inv-contract-body')?.value || '';
        cur.updatedAt = new Date().toISOString();
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { contracts } });
            render();
            toast('Contrat enregistré.');
        } catch (e) {
            toast(e.message, 'error');
        }
    });

    root.querySelector('#inv-contract-del')?.addEventListener('click', async () => {
        if (!(await erpConfirm('Supprimer cette version de proposition de contrat ?', { danger: true, okText: 'Supprimer' }))) return;
        const contracts = (p.contracts || []).filter(c => c.id !== state.activeContractId);
        state.activeContractId = contracts[0]?.id || null;
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { contracts } });
            render();
            toast('Proposition supprimée.');
        } catch (e) {
            toast(e.message, 'error');
        }
    });

    root.querySelector('#inv-contract-pdf')?.addEventListener('click', () => {
        const title = document.getElementById('inv-contract-title')?.value || `Contrat-${p.name}`;
        const bodyText = document.getElementById('inv-contract-body')?.value || '';
        exportContractPdf(title, bodyText, p.name);
    });
}

function bindCampaignsTab(root, p) {
    root.querySelector('#inv-create-linked-cmp')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
            const res = await api(`/${p.id}/create-campaign`, { method: 'POST', body: {} });
            state.current = res.view;
            render();
            toast(`Campagne créée et rattachée à ${p.name}.`);
        } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
        }
    });

    const linkSel = root.querySelector('#inv-link-existing-cmp');
    linkSel?.addEventListener('change', async () => {
        const cid = linkSel.value;
        if (!cid) return;
        const campaignIds = [...new Set([...(p.campaignIds || []), cid])];
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { campaignIds } });
            render();
            toast('Campagne rattachée.');
        } catch (e) {
            toast(e.message, 'error');
        }
    });

    root.querySelectorAll('[data-unlink-campaign]').forEach(b => b.addEventListener('click', async () => {
        const cid = b.dataset.unlinkCampaign;
        const campaignIds = (p.campaignIds || []).filter(id => id !== cid);
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { campaignIds } });
            render();
            toast('Campagne détachée.');
        } catch (e) {
            toast(e.message, 'error');
        }
    }));

    root.querySelectorAll('[data-open-campaign-module]').forEach(b => b.addEventListener('click', () => {
        window.location.hash = `#campaigns?id=${encodeURIComponent(b.dataset.openCampaignModule)}`;
    }));
}

function bindAgentsTab(root, p) {
    root.querySelector('#inv-create-linked-ai')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
            const res = await api(`/${p.id}/create-ai-project`, { method: 'POST', body: {} });
            state.current = res.view;
            render();
            toast(`Entreprise et Agent IA créés et rattachés à ${p.name}.`);
        } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
        }
    });

    const projSel = root.querySelector('#inv-link-existing-proj');
    projSel?.addEventListener('change', async () => {
        const pid = projSel.value;
        if (!pid) return;
        const projectIds = [...new Set([...(p.projectIds || []), pid])];
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { projectIds } });
            render();
            toast('Entreprise rattachée (avec ses Agents IA).');
        } catch (e) {
            toast(e.message, 'error');
        }
    });

    const agtSel = root.querySelector('#inv-link-existing-agt');
    agtSel?.addEventListener('change', async () => {
        const aid = agtSel.value;
        if (!aid) return;
        const agentIds = [...new Set([...(p.agentIds || []), aid])];
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { agentIds } });
            render();
            toast('Agent IA rattaché.');
        } catch (e) {
            toast(e.message, 'error');
        }
    });

    root.querySelectorAll('[data-unlink-ai-project]').forEach(b => b.addEventListener('click', async () => {
        const pid = b.dataset.unlinkAiProject;
        const projectIds = (p.projectIds || []).filter(id => id !== pid);
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { projectIds } });
            render();
            toast('Entreprise détachée.');
        } catch (e) {
            toast(e.message, 'error');
        }
    }));

    root.querySelectorAll('[data-unlink-ai-agent]').forEach(b => b.addEventListener('click', async () => {
        const aid = b.dataset.unlinkAiAgent;
        const agentIds = (p.agentIds || []).filter(id => id !== aid);
        try {
            state.current = await api(`/${p.id}`, { method: 'PATCH', body: { agentIds } });
            render();
            toast('Agent IA détaché.');
        } catch (e) {
            toast(e.message, 'error');
        }
    }));

    root.querySelectorAll('[data-open-ai-project]').forEach(b => b.addEventListener('click', () => {
        window.location.hash = `#ai-agents?projectId=${encodeURIComponent(b.dataset.openAiProject)}`;
    }));

    root.querySelectorAll('[data-open-ai-inbox]').forEach(b => b.addEventListener('click', () => {
        const projId = b.dataset.openAiInbox;
        window.location.hash = projId
            ? `#ai-agents?projectId=${encodeURIComponent(projId)}&tab=messaging`
            : '#ai-agents';
    }));

    root.querySelectorAll('[data-open-ai-voice]').forEach(b => b.addEventListener('click', () => {
        const projId = b.dataset.openAiVoice;
        window.location.hash = projId
            ? `#ai-agents?projectId=${encodeURIComponent(projId)}&tab=voice`
            : '#ai-agents';
    }));

    root.querySelectorAll('[data-open-ai-agent]').forEach(b => b.addEventListener('click', () => {
        const aid = b.dataset.openAiAgent;
        const pid = b.dataset.openAiProjectId;
        window.location.hash = pid
            ? `#ai-agents?projectId=${encodeURIComponent(pid)}&agentId=${encodeURIComponent(aid)}`
            : `#ai-agents?agentId=${encodeURIComponent(aid)}`;
    }));
}

// ---------- App-Native Modals (New Partner, Master Contract Template, Quick Input, PDF Export) ----------

const DEFAULT_WIZARD_STEPS = [
    { id: 'step-1', title: '1. Demande entrante & Qualification', currentOwnerAndWay: 'Téléphone / Courriel manuel', erpTargetAutomation: 'Agent IA (Vocal + Chat) qualifie le prospect et crée la fiche dans le Pipeline ERP' },
    { id: 'step-2', title: '2. Prise de RDV / Visite ou Consultation', currentOwnerAndWay: 'Échanges téléphoniques pour trouver un créneau', erpTargetAutomation: 'Réservation automatique dans l\'Agenda ERP + Rappel SMS 24h avant' },
    { id: 'step-3', title: '3. Soumission / Devis & Acompte', currentOwnerAndWay: 'Devis rédigé manuellement (Word / Excel)', erpTargetAutomation: 'Générateur de Devis ERP en 1 clic + Signature & Paiement d\'acompte Stripe en ligne' },
    { id: 'step-4', title: '4. Exécution du service & Suivi', currentOwnerAndWay: 'Notes papier / textos entre l\'équipe', erpTargetAutomation: 'Fiche de travail / Dossier client dans l\'ERP avec checklist terrain et photos' },
    { id: 'step-5', title: '5. Facturation finale, Avis Google & Fidélisation', currentOwnerAndWay: 'Facture manuelle + peu de relances d\'avis', erpTargetAutomation: 'Facture Stripe automatique + Envoi SMS Avis Google 5★ + Rappel récurrent' }
];

function openNewPartnerModal(existingPartner = null) {
    const isEdit = Boolean(existingPartner && existingPartner.id);
    const bp0 = existingPartner?.blueprint || {};
    const pay0 = bp0.payments || {};
    const dt0 = existingPartner?.dealTerms || {};
    const ct0 = existingPartner?.contact || {};
    const lg0 = existingPartner?.legalStructure || {};

    const wiz = {
        step: 1,
        name: existingPartner?.name || '',
        legalName: existingPartner?.legalName || '',
        status: existingPartner?.status || 'onboarding',
        industry: existingPartner?.industry || '',
        city: existingPartner?.city || '',
        websiteUrl: existingPartner?.websiteUrl || '',
        contactName: ct0.name || '',
        contactEmail: ct0.email || '',
        contactPhone: ct0.phone || '',
        contactAddress: ct0.address || '',
        legalForm: lg0.form || '',
        // Step 2: Services, Pricing Logic, Area & Ideal Client
        services: Array.isArray(bp0.services) && bp0.services.length
            ? bp0.services.map(s => ({ ...s }))
            : [{ id: `svc-${Date.now()}`, name: '', priceRange: '', durationOrUnit: '', notes: '' }],
        serviceArea: bp0.serviceArea || existingPartner?.city || '',
        idealClient: bp0.idealClient || existingPartner?.branding?.targetAudience || '',
        pricingLogic: bp0.pricingLogic || '',
        qualificationQuestions: bp0.qualificationQuestions || '',
        // Step 3: Team, Skills & Capacity/Agenda
        team: Array.isArray(bp0.team) && bp0.team.length
            ? bp0.team.map(m => ({ ...m }))
            : [{ id: `member-${Date.now()}`, name: ct0.name || '', role: 'Dirigeant / Opérations', skills: '', painPoints: '' }],
        capacityAndScheduling: bp0.capacityAndScheduling || '',
        // Step 4: Workflow A to Z & Automations
        workflowSteps: Array.isArray(bp0.workflowSteps) && bp0.workflowSteps.length
            ? bp0.workflowSteps.map(w => ({ ...w }))
            : DEFAULT_WIZARD_STEPS.map(w => ({ ...w })),
        automations: new Set(Array.isArray(bp0.automations) ? bp0.automations : ['appointment_sms_reminder', 'quote_followup_3d', 'invoice_payment_reminder', 'google_review_after_payment']),
        // Step 5: Payments, Stripe & Documents
        payMethods: new Set(Array.isArray(pay0.methods) ? pay0.methods : ['stripe_card', 'interac']),
        stripeStatus: pay0.stripeStatus || 'to_create',
        stripeFeatures: new Set(Array.isArray(pay0.stripeFeatures) ? pay0.stripeFeatures : ['invoice_payment_link', 'quote_deposit']),
        flowAndDeposits: pay0.flowAndDeposits || '',
        taxes: pay0.taxes || 'TPS (5%) + TVQ (9.975%)',
        accountingSoftware: pay0.accountingSoftware || '',
        documents: Array.isArray(bp0.documents) && bp0.documents.length
            ? bp0.documents.map(d => ({ ...d }))
            : [{ id: `doc-${Date.now()}`, title: 'Modèle de soumission / facture actuel', type: 'Devis / Soumission', status: 'to_integrate', fileName: '', fileDataUrl: '', contentOrNotes: '' }],
        currentToolsAndMigration: bp0.currentToolsAndMigration || '',
        // Step 6: Deal Quasar & Launch Actions
        currency: dt0.currency || 'CAD',
        estimatedServicesValue: dt0.estimatedServicesValue || 25000,
        deferredAmount: dt0.deferredAmount || 15000,
        paymentDelayMonths: dt0.paymentDelayMonths ?? 12,
        equityPercent: dt0.equityPercent || 20,
        revSharePercent: dt0.revSharePercent || 0,
        paymentTrigger: dt0.paymentTrigger || dt0.equityPurchaseMechanism || '',
        notes: existingPartner ? buildUnifiedBrief(existingPartner) : '',
        autoGenerateContract: !isEdit,
        autoCreateAiAgent: false,
        autoCreateCampaign: false
    };

    const STEP_META = [
        [1, 'storefront', '1. Identité & Dirigeant', 'Qui est l\'entreprise, son dirigeant et sa structure légale ?'],
        [2, 'sell', '2. Offre, Prix & Client Idéal', 'Quels services offrent-ils, à qui, dans quel rayon et comment calculent-ils un devis ?'],
        [3, 'groups', '3. Équipe, Skills & Agenda', 'Qui travaille dans l\'entreprise, quelles sont leurs compétences et où perdent-ils du temps ?'],
        [4, 'account_tree', '4. Process de A à Z', 'Quel est leur parcours de travail complet du 1er appel client jusqu\'au paiement ?'],
        [5, 'payments', '5. Paiements, Stripe & Docs', 'Comment encaissent-ils (Stripe, acomptes) et quels documents/logiciels utilisent-ils ?'],
        [6, 'rocket_launch', '6. Deal Quasar & Lancement', 'Conditions du partenariat Quasar et génération automatique du dossier']
    ];

    const bg = document.createElement('div');
    bg.className = 'inv-modal-bg';
    document.body.appendChild(bg);

    const captureCurrentStepDom = () => {
        const host = bg.querySelector('#inv-wiz-body');
        if (!host) return;
        const val = (sel) => {
            const el = host.querySelector(sel);
            return el ? String(el.value || '').trim() : null;
        };
        if (wiz.step === 1) {
            wiz.name = val('[name="w_name"]') ?? wiz.name;
            wiz.legalName = val('[name="w_legalName"]') ?? wiz.legalName;
            wiz.status = val('[name="w_status"]') ?? wiz.status;
            wiz.industry = val('[name="w_industry"]') ?? wiz.industry;
            wiz.city = val('[name="w_city"]') ?? wiz.city;
            wiz.websiteUrl = val('[name="w_website"]') ?? wiz.websiteUrl;
            wiz.contactName = val('[name="w_contactName"]') ?? wiz.contactName;
            wiz.contactEmail = val('[name="w_contactEmail"]') ?? wiz.contactEmail;
            wiz.contactPhone = val('[name="w_contactPhone"]') ?? wiz.contactPhone;
            wiz.legalForm = val('[name="w_legalForm"]') ?? wiz.legalForm;
            wiz.contactAddress = val('[name="w_contactAddress"]') ?? wiz.contactAddress;
        } else if (wiz.step === 2) {
            wiz.serviceArea = val('[name="w_serviceArea"]') ?? wiz.serviceArea;
            wiz.idealClient = val('[name="w_idealClient"]') ?? wiz.idealClient;
            wiz.pricingLogic = val('[name="w_pricingLogic"]') ?? wiz.pricingLogic;
            wiz.qualificationQuestions = val('[name="w_qualQuestions"]') ?? wiz.qualificationQuestions;
            const rows = [...host.querySelectorAll('[data-w-svc-row]')];
            wiz.services = rows.map((r, i) => ({
                id: wiz.services[i]?.id || `svc-${Date.now()}-${i}`,
                name: String(r.querySelector('[data-f="name"]')?.value || '').trim(),
                priceRange: String(r.querySelector('[data-f="priceRange"]')?.value || '').trim(),
                durationOrUnit: String(r.querySelector('[data-f="durationOrUnit"]')?.value || '').trim(),
                notes: String(r.querySelector('[data-f="notes"]')?.value || '').trim()
            }));
        } else if (wiz.step === 3) {
            wiz.capacityAndScheduling = val('[name="w_capacity"]') ?? wiz.capacityAndScheduling;
            const rows = [...host.querySelectorAll('[data-w-team-row]')];
            wiz.team = rows.map((r, i) => ({
                id: wiz.team[i]?.id || `member-${Date.now()}-${i}`,
                name: String(r.querySelector('[data-f="name"]')?.value || '').trim(),
                role: String(r.querySelector('[data-f="role"]')?.value || '').trim(),
                skills: String(r.querySelector('[data-f="skills"]')?.value || '').trim(),
                painPoints: String(r.querySelector('[data-f="painPoints"]')?.value || '').trim()
            }));
        } else if (wiz.step === 4) {
            const rows = [...host.querySelectorAll('[data-w-step-row]')];
            wiz.workflowSteps = rows.map((r, i) => ({
                id: wiz.workflowSteps[i]?.id || `step-${Date.now()}-${i}`,
                title: String(r.querySelector('[data-f="title"]')?.value || '').trim(),
                currentOwnerAndWay: String(r.querySelector('[data-f="currentOwnerAndWay"]')?.value || '').trim(),
                erpTargetAutomation: String(r.querySelector('[data-f="erpTargetAutomation"]')?.value || '').trim()
            }));
            wiz.automations = new Set([...host.querySelectorAll('[name="w_auto"]:checked')].map(c => c.value));
        } else if (wiz.step === 5) {
            wiz.payMethods = new Set([...host.querySelectorAll('[name="w_pay_method"]:checked')].map(c => c.value));
            wiz.stripeStatus = val('[name="w_stripeStatus"]') ?? wiz.stripeStatus;
            wiz.taxes = val('[name="w_taxes"]') ?? wiz.taxes;
            wiz.accountingSoftware = val('[name="w_accounting"]') ?? wiz.accountingSoftware;
            wiz.stripeFeatures = new Set([...host.querySelectorAll('[name="w_stripe_feat"]:checked')].map(c => c.value));
            wiz.flowAndDeposits = val('[name="w_flowAndDeposits"]') ?? wiz.flowAndDeposits;
            wiz.currentToolsAndMigration = val('[name="w_migration"]') ?? wiz.currentToolsAndMigration;
            const rows = [...host.querySelectorAll('[data-w-doc-row]')];
            wiz.documents = rows.map((r, i) => ({
                id: wiz.documents[i]?.id || `doc-${Date.now()}-${i}`,
                title: String(r.querySelector('[data-f="title"]')?.value || '').trim(),
                type: String(r.querySelector('[data-f="type"]')?.value || 'Devis / Soumission').trim(),
                status: wiz.documents[i]?.status || 'to_integrate',
                fileName: wiz.documents[i]?.fileName || '',
                fileDataUrl: wiz.documents[i]?.fileDataUrl || '',
                contentOrNotes: String(r.querySelector('[data-f="contentOrNotes"]')?.value || '').trim()
            }));
        } else if (wiz.step === 6) {
            wiz.currency = val('[name="w_currency"]') || 'CAD';
            wiz.estimatedServicesValue = Number(val('[name="w_estValue"]') || 0);
            wiz.deferredAmount = Number(val('[name="w_deferred"]') || 0);
            wiz.paymentDelayMonths = Number(val('[name="w_delay"]') || 6);
            wiz.equityPercent = Number(val('[name="w_equity"]') || 0);
            wiz.revSharePercent = Number(val('[name="w_revShare"]') || 0);
            wiz.paymentTrigger = val('[name="w_trigger"]') ?? wiz.paymentTrigger;
            wiz.notes = val('[name="w_notes"]') ?? wiz.notes;
            wiz.autoGenerateContract = Boolean(host.querySelector('[name="w_gen_contract"]')?.checked);
            wiz.autoCreateAiAgent = Boolean(host.querySelector('[name="w_gen_ai"]')?.checked);
            wiz.autoCreateCampaign = Boolean(host.querySelector('[name="w_gen_cmp"]')?.checked);
        }
    };

    const renderStepBody = () => {
        if (wiz.step === 1) {
            return `
            <div style="display:grid;gap:12px;">
                <div class="inv-row">
                    <label class="inv-field">Nom commercial de l'entreprise *<input name="w_name" required value="${esc(wiz.name)}" placeholder="Ex: Clinique NovaSanté"></label>
                    <label class="inv-field">Raison sociale (Nom légal)<input name="w_legalName" value="${esc(wiz.legalName)}" placeholder="Ex: NovaSanté Inc. (ou À créer)"></label>
                </div>
                <div class="inv-row3">
                    <label class="inv-field">Secteur d'activité<input name="w_industry" value="${esc(wiz.industry)}" placeholder="Ex: Clinique, Construction, PME…"></label>
                    <label class="inv-field">Ville & Province/État<input name="w_city" value="${esc(wiz.city)}" placeholder="Ex: Montréal, QC"></label>
                    <label class="inv-field">Site web actuel / Domaine<input name="w_website" value="${esc(wiz.websiteUrl)}" placeholder="https://..."></label>
                </div>
                <div class="inv-row3">
                    <label class="inv-field">Nom du dirigeant / signataire<input name="w_contactName" value="${esc(wiz.contactName)}" placeholder="Prénom Nom"></label>
                    <label class="inv-field">Courriel du dirigeant<input name="w_contactEmail" value="${esc(wiz.contactEmail)}" placeholder="dirigeant@entreprise.com"></label>
                    <label class="inv-field">Téléphone<input name="w_contactPhone" value="${esc(wiz.contactPhone)}" placeholder="+1 ..."></label>
                </div>
                <div class="inv-row">
                    <label class="inv-field">Forme juridique & Statut légal<input name="w_legalForm" value="${esc(wiz.legalForm)}" placeholder="Ex: Inc. (Québec) — Déjà incorporée ou À constituer"></label>
                    <label class="inv-field">Adresse postale / Siège social<input name="w_contactAddress" value="${esc(wiz.contactAddress)}" placeholder="Rue, Ville, Code postal"></label>
                </div>
            </div>`;
        }
        if (wiz.step === 2) {
            return `
            <div style="display:grid;gap:12px;">
                <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                        <span style="font-size:.78rem;font-weight:700;color:var(--gold);">Services / Produits offerts par l'entreprise</span>
                        <button type="button" class="inv-btn sm" id="w-add-svc"><span class="material-icons">add</span>+ Ajouter un service</button>
                    </div>
                    <div style="display:grid;gap:8px;">
                        ${wiz.services.map((s, idx) => `
                        <div data-w-svc-row="${idx}" style="display:grid;grid-template-columns:1.4fr .9fr .9fr 1.5fr auto;gap:8px;align-items:center;background:#0D0F13;padding:8px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.07);">
                            <input data-f="name" value="${esc(s.name)}" placeholder="Nom du service *" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.82rem;">
                            <input data-f="priceRange" value="${esc(s.priceRange)}" placeholder="Prix (ex: 450 $)" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.82rem;">
                            <input data-f="durationOrUnit" value="${esc(s.durationOrUnit)}" placeholder="Unité (1h, au pi²…)" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.82rem;">
                            <input data-f="notes" value="${esc(s.notes)}" placeholder="Détails / Inclus…" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.82rem;">
                            <button type="button" class="inv-icon-btn" data-w-del-svc="${idx}" title="Supprimer"><span class="material-icons" style="font-size:16px;">close</span></button>
                        </div>`).join('')}
                    </div>
                </div>
                <div class="inv-row">
                    <label class="inv-field">Rayon d'action géographique<input name="w_serviceArea" value="${esc(wiz.serviceArea)}" placeholder="Ex: Grand Montréal + 50 km, sur place & à distance"></label>
                    <label class="inv-field">Client / Prospect idéal (ICP)<input name="w_idealClient" value="${esc(wiz.idealClient)}" placeholder="Ex: Propriétaires résidentiels ou PME avec budget > 2 000 $"></label>
                </div>
                <div class="inv-row">
                    <label class="inv-field">Comment calculent-ils leurs prix / soumissions ? (Pricing Logic)
                        <textarea name="w_pricingLogic" style="min-height:68px;" placeholder="Ex: Prix fixe au catalogue, ou calcul au pi² + matériaux + marge 35%…">${esc(wiz.pricingLogic)}</textarea>
                    </label>
                    <label class="inv-field">Les 3 à 5 questions obligatoires posées au prospect pour qualifier / chiffrer
                        <textarea name="w_qualQuestions" style="min-height:68px;" placeholder="Ex: 1. Type de projet ? 2. Superficie / Urgence ? 3. Ville ? 4. Budget estimé ?">${esc(wiz.qualificationQuestions)}</textarea>
                    </label>
                </div>
            </div>`;
        }
        if (wiz.step === 3) {
            return `
            <div style="display:grid;gap:12px;">
                <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                        <span style="font-size:.78rem;font-weight:700;color:var(--gold);">Personnes travaillant dans l'entreprise, leurs Skills & pertes de temps</span>
                        <button type="button" class="inv-btn sm" id="w-add-member"><span class="material-icons">person_add</span>+ Ajouter une personne</button>
                    </div>
                    <div style="display:grid;gap:8px;">
                        ${wiz.team.map((m, idx) => `
                        <div data-w-team-row="${idx}" style="display:grid;grid-template-columns:1fr 1fr 1.4fr 1.4fr auto;gap:8px;align-items:center;background:#0D0F13;padding:8px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.07);">
                            <input data-f="name" value="${esc(m.name)}" placeholder="Prénom & Nom" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.82rem;">
                            <input data-f="role" value="${esc(m.role)}" placeholder="Rôle / Poste" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.82rem;">
                            <input data-f="skills" value="${esc(m.skills)}" placeholder="Skills & ce qu'il fait…" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.82rem;">
                            <input data-f="painPoints" value="${esc(m.painPoints)}" placeholder="Perte de temps à automatiser…" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.82rem;">
                            <button type="button" class="inv-icon-btn" data-w-del-member="${idx}" title="Supprimer"><span class="material-icons" style="font-size:16px;">close</span></button>
                        </div>`).join('')}
                    </div>
                </div>
                <label class="inv-field">Agenda actuel, Prise de RDV & Capacité hebdomadaire (actuelle vs maximale)
                    <textarea name="w_capacity" style="min-height:74px;" placeholder="Ex: Utilisent Google Calendar. RDV téléphoniques 15 min + visites d'estimation 1h. Capacité actuelle : 10 clients/semaine, peuvent monter à 25/semaine avec l'ERP…">${esc(wiz.capacityAndScheduling)}</textarea>
                </label>
            </div>`;
        }
        if (wiz.step === 4) {
            return `
            <div style="display:grid;gap:12px;">
                <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                        <span style="font-size:.78rem;font-weight:700;color:var(--gold);">Processus de travail complet (du 1er contact jusqu'au paiement)</span>
                        <button type="button" class="inv-btn sm" id="w-add-step"><span class="material-icons">add</span>+ Ajouter une étape</button>
                    </div>
                    <div style="display:grid;gap:7px;">
                        ${wiz.workflowSteps.map((w, idx) => `
                        <div data-w-step-row="${idx}" style="display:grid;grid-template-columns:1.1fr 1.3fr 1.4fr auto;gap:8px;align-items:center;background:#0D0F13;padding:8px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.07);">
                            <input data-f="title" value="${esc(w.title)}" placeholder="Étape (ex: 1. Demande entrante)" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:7px 9px;font-size:.81rem;font-weight:600;">
                            <input data-f="currentOwnerAndWay" value="${esc(w.currentOwnerAndWay)}" placeholder="Aujourd'hui : qui & comment ?" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#CBD5E1;padding:7px 9px;font-size:.81rem;">
                            <input data-f="erpTargetAutomation" value="${esc(w.erpTargetAutomation)}" placeholder="Dans le futur ERP Quasar…" style="background:#14171D;border:1px solid rgba(34,197,94,.28);border-radius:7px;color:#86EFAC;padding:7px 9px;font-size:.81rem;">
                            <button type="button" class="inv-icon-btn" data-w-del-step="${idx}" title="Supprimer"><span class="material-icons" style="font-size:16px;">close</span></button>
                        </div>`).join('')}
                    </div>
                </div>
                <div>
                    <div style="font-size:.76rem;color:var(--gold);font-weight:700;margin-bottom:6px;">Relances & Automatisations à activer dans leur ERP</div>
                    <div style="display:flex;gap:7px;flex-wrap:wrap;">
                        ${ERP_AUTOMATIONS_LIST.map(([k, lbl]) => `
                        <label style="display:inline-flex;align-items:center;gap:6px;background:#0D0F13;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:6px 10px;font-size:.77rem;color:#E2E8F0;cursor:pointer;">
                            <input type="checkbox" name="w_auto" value="${k}" ${wiz.automations.has(k) ? 'checked' : ''}>
                            <span>${esc(lbl)}</span>
                        </label>`).join('')}
                    </div>
                </div>
            </div>`;
        }
        if (wiz.step === 5) {
            return `
            <div style="display:grid;gap:12px;">
                <div class="inv-row">
                    <div>
                        <div style="font-size:.76rem;color:var(--gold);font-weight:700;margin-bottom:6px;">Moyens de paiement acceptés</div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                            ${PAYMENT_METHODS_LIST.map(([k, lbl]) => `
                            <label style="display:inline-flex;align-items:center;gap:5px;background:#0D0F13;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:5px 9px;font-size:.76rem;color:#E2E8F0;cursor:pointer;">
                                <input type="checkbox" name="w_pay_method" value="${k}" ${wiz.payMethods.has(k) ? 'checked' : ''}>
                                <span>${esc(lbl)}</span>
                            </label>`).join('')}
                        </div>
                    </div>
                    <div>
                        <div style="font-size:.76rem;color:var(--gold);font-weight:700;margin-bottom:6px;">Fonctions Stripe à intégrer dans l'ERP</div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                            ${STRIPE_FEATURES_LIST.map(([k, lbl]) => `
                            <label style="display:inline-flex;align-items:center;gap:5px;background:#0D0F13;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:5px 9px;font-size:.76rem;color:#E2E8F0;cursor:pointer;">
                                <input type="checkbox" name="w_stripe_feat" value="${k}" ${wiz.stripeFeatures.has(k) ? 'checked' : ''}>
                                <span>${esc(lbl)}</span>
                            </label>`).join('')}
                        </div>
                    </div>
                </div>
                <div class="inv-row3">
                    <label class="inv-field">Statut du compte Stripe
                        <select name="w_stripeStatus">
                            <option value="to_create" ${wiz.stripeStatus === 'to_create' ? 'selected' : ''}>À créer & intégrer par Quasar</option>
                            <option value="existing" ${wiz.stripeStatus === 'existing' ? 'selected' : ''}>Compte Stripe existant à connecter</option>
                            <option value="stripe_connect" ${wiz.stripeStatus === 'stripe_connect' ? 'selected' : ''}>Stripe Connect (suivi CA Quasar)</option>
                        </select>
                    </label>
                    <label class="inv-field">Taxes applicables<input name="w_taxes" value="${esc(wiz.taxes)}" placeholder="TPS + TVQ, TVH…"></label>
                    <label class="inv-field">Logiciel comptable actuel<input name="w_accounting" value="${esc(wiz.accountingSoftware)}" placeholder="QuickBooks, Acomba, Excel…"></label>
                </div>
                <label class="inv-field">Flux d'encaissement & Acomptes (quand et comment prennent-ils le paiement ?)
                    <input name="w_flowAndDeposits" value="${esc(wiz.flowAndDeposits)}" placeholder="Ex: 35% d'acompte par lien Stripe à l'acceptation du devis + 65% à la livraison">
                </label>
                <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                        <span style="font-size:.78rem;font-weight:700;color:var(--gold);">Documents utilisés par l'entreprise à intégrer dans l'ERP (devis, bon de travail, Excel…)</span>
                        <button type="button" class="inv-btn sm" id="w-add-doc"><span class="material-icons">add</span>+ Document</button>
                    </div>
                    <div style="display:grid;gap:6px;">
                        ${wiz.documents.map((d, idx) => `
                        <div data-w-doc-row="${idx}" style="display:grid;grid-template-columns:1.1fr .9fr 1.8fr auto;gap:8px;align-items:center;background:#0D0F13;padding:7px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.07);">
                            <input data-f="title" value="${esc(d.title)}" placeholder="Nom du document" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:6px 9px;font-size:.81rem;">
                            <select data-f="type" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:6px 9px;font-size:.81rem;">
                                ${['Devis / Soumission', 'Facture', 'Contrat client', 'Bon de travail / Terrain', 'Grille de prix Excel', 'Formulaire d\'accueil', 'Autre'].map(t => `<option value="${esc(t)}" ${d.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
                            </select>
                            <input data-f="contentOrNotes" value="${esc(d.contentOrNotes)}" placeholder="Champs clés, structure ou lien Drive…" style="background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:7px;color:#fff;padding:6px 9px;font-size:.81rem;">
                            <button type="button" class="inv-icon-btn" data-w-del-doc="${idx}" title="Supprimer"><span class="material-icons" style="font-size:16px;">close</span></button>
                        </div>`).join('')}
                    </div>
                </div>
                <label class="inv-field">Logiciels actuels à remplacer & Bases de données à importer au Jour 1
                    <input name="w_migration" value="${esc(wiz.currentToolsAndMigration)}" placeholder="Ex: Remplacer Jobber + Calendly, importer leur fichier Excel de 800 clients">
                </label>
            </div>`;
        }
        // Step 6: Deal Quasar & Launch
        return `
        <div style="display:grid;gap:12px;">
            <div class="inv-row3">
                <label class="inv-field">Montant différé à payer à Quasar ($)<input type="number" step="100" name="w_deferred" value="${wiz.deferredAmount}"></label>
                <label class="inv-field">Délai avant paiement (Mois)<input type="number" step="1" name="w_delay" value="${wiz.paymentDelayMonths}"></label>
                <label class="inv-field">Parts Quasar — Equity (%)<input type="number" step="0.5" name="w_equity" value="${wiz.equityPercent}"></label>
            </div>
            <div class="inv-row3">
                <label class="inv-field">Valeur estimée de l'écosystème ($)<input type="number" step="100" name="w_estValue" value="${wiz.estimatedServicesValue}"></label>
                <label class="inv-field">Partage de revenus additionnel (%)<input type="number" step="0.5" name="w_revShare" value="${wiz.revSharePercent}"></label>
                <label class="inv-field">Devise
                    <select name="w_currency">
                        <option value="CAD" ${wiz.currency === 'CAD' ? 'selected' : ''}>CAD ($)</option>
                        <option value="USD" ${wiz.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
                    </select>
                </label>
            </div>
            <label class="inv-field">Condition de déclenchement du paiement & Mécanisme d'achat des parts
                <input name="w_trigger" value="${esc(wiz.paymentTrigger)}" placeholder="Ex: Paiement 12 mois après mise en ligne + attribution de 20% des actions ordinaires à Solutions Quasar Inc.">
            </label>
            <label class="inv-field">Brief global & Plan Marketing Digital (Google Search, Email Marketing, SEO)
                <textarea name="w_notes" style="min-height:85px;" placeholder="Objectifs de lancement, stratégie Google Search, séquences Email Marketing, SEO local…">${esc(wiz.notes)}</textarea>
            </label>

            <div style="background:rgba(223,165,58,.07);border:1px solid rgba(223,165,58,.32);border-radius:11px;padding:12px 14px;">
                <div style="font-size:.79rem;font-weight:700;color:var(--gold);margin-bottom:8px;">Actions automatiques à la validation du Wizard :</div>
                <div style="display:grid;gap:7px;">
                    <label style="display:flex;align-items:center;gap:8px;font-size:.82rem;color:#fff;cursor:pointer;">
                        <input type="checkbox" name="w_gen_contract" ${wiz.autoGenerateContract ? 'checked' : ''}>
                        <span>Générer automatiquement la <b>Proposition de Contrat</b> depuis le Modèle Maître Quasar</span>
                    </label>
                    <label style="display:flex;align-items:center;gap:8px;font-size:.82rem;color:#fff;cursor:pointer;">
                        <input type="checkbox" name="w_gen_ai" ${wiz.autoCreateAiAgent ? 'checked' : ''}>
                        <span>Créer automatiquement l'<b>Entreprise & son Agent IA pré-entraîné</b> dans le module Agents IA</span>
                    </label>
                    <label style="display:flex;align-items:center;gap:8px;font-size:.82rem;color:#fff;cursor:pointer;">
                        <input type="checkbox" name="w_gen_cmp" ${wiz.autoCreateCampaign ? 'checked' : ''}>
                        <span>Créer automatiquement la <b>Campagne Marketing Client</b> dans Campagnes clients</span>
                    </label>
                </div>
            </div>
        </div>`;
    };

    const submitWizard = async (btnEl) => {
        captureCurrentStepDom();
        if (!wiz.name) {
            wiz.step = 1;
            drawWizard();
            bg.querySelector('[name="w_name"]')?.focus();
            return toast('Veuillez indiquer le nom commercial de l\'entreprise (Étape 1).', 'error');
        }
        if (btnEl) btnEl.disabled = true;

        const cleanServices = wiz.services.filter(s => s.name);
        const cleanTeam = wiz.team.filter(m => m.name);
        const cleanSteps = wiz.workflowSteps.filter(w => w.title);
        const cleanDocs = wiz.documents.filter(d => d.title);

        const payload = {
            name: wiz.name,
            legalName: wiz.legalName,
            status: wiz.status,
            industry: wiz.industry,
            city: wiz.city,
            websiteUrl: wiz.websiteUrl,
            contact: {
                ...(existingPartner?.contact || {}),
                name: wiz.contactName,
                email: wiz.contactEmail,
                phone: wiz.contactPhone,
                address: wiz.contactAddress
            },
            branding: {
                ...(existingPartner?.branding || {}),
                targetAudience: wiz.idealClient,
                offersAndPricing: cleanServices.map(s => `${s.name}${s.priceRange ? ` (${s.priceRange})` : ''}`).join(', ')
            },
            legalStructure: {
                ...(existingPartner?.legalStructure || {}),
                form: wiz.legalForm
            },
            dealTerms: {
                ...(existingPartner?.dealTerms || {}),
                currency: wiz.currency,
                estimatedServicesValue: wiz.estimatedServicesValue,
                deferredAmount: wiz.deferredAmount,
                paymentDelayMonths: wiz.paymentDelayMonths,
                equityPercent: wiz.equityPercent,
                revSharePercent: wiz.revSharePercent,
                paymentTrigger: wiz.paymentTrigger
            },
            blueprint: {
                team: cleanTeam,
                capacityAndScheduling: wiz.capacityAndScheduling,
                services: cleanServices,
                serviceArea: wiz.serviceArea,
                idealClient: wiz.idealClient,
                pricingLogic: wiz.pricingLogic,
                qualificationQuestions: wiz.qualificationQuestions,
                workflowSteps: cleanSteps,
                automations: [...wiz.automations],
                payments: {
                    methods: [...wiz.payMethods],
                    stripeStatus: wiz.stripeStatus,
                    stripeFeatures: [...wiz.stripeFeatures],
                    flowAndDeposits: wiz.flowAndDeposits,
                    taxes: wiz.taxes,
                    accountingSoftware: wiz.accountingSoftware
                },
                documents: cleanDocs,
                currentToolsAndMigration: wiz.currentToolsAndMigration
            },
            notes: wiz.notes
        };

        try {
            let partnerId = existingPartner?.id || null;
            if (isEdit) {
                state.current = await api(`/${partnerId}`, { method: 'PATCH', body: payload });
            } else {
                const created = await api('/', { method: 'POST', body: payload });
                partnerId = created.id;
            }
            if (wiz.autoGenerateContract) {
                await api(`/${partnerId}/generate-contract`, { method: 'POST', body: {} }).catch(() => { });
            }
            if (wiz.autoCreateAiAgent) {
                await api(`/${partnerId}/create-ai-project`, { method: 'POST', body: {} }).catch(() => { });
            }
            if (wiz.autoCreateCampaign) {
                await api(`/${partnerId}/create-campaign`, { method: 'POST', body: {} }).catch(() => { });
            }
            bg.remove();
            toast(isEdit ? 'Dossier et Blueprint ERP mis à jour.' : 'Entreprise partenaire créée avec son Blueprint ERP !');
            await openPartner(partnerId, 'blueprint');
        } catch (err) {
            toast(err.message, 'error');
            if (btnEl) btnEl.disabled = false;
        }
    };

    const drawWizard = () => {
        const meta = STEP_META[wiz.step - 1];
        bg.innerHTML = `
        <div class="inv-modal" style="max-width:880px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                <div>
                    <h3 style="margin:0;color:var(--gold);display:flex;align-items:center;gap:8px;">
                        <span class="material-icons">assistant_direction</span>
                        ${isEdit ? `Wizard Guidé — ${esc(wiz.name || existingPartner.name)}` : 'Nouvelle Entreprise Partenaire — Wizard Guidé'}
                    </h3>
                    <p class="inv-sub" style="margin:2px 0 0;">Étape ${wiz.step} sur 6 — ${esc(meta[3])}</p>
                </div>
                <div class="inv-bar">
                    <button type="button" class="inv-btn sm ai" id="w-switch-ai"><span class="material-icons">auto_awesome</span>Coller en vrac avec l'IA</button>
                    <button type="button" class="inv-btn sm" data-close>Fermer</button>
                </div>
            </div>

            <!-- 6-Step Progress Bar -->
            <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-bottom:16px;">
                ${STEP_META.map(([num, ic, lbl]) => {
            const active = num === wiz.step;
            const done = num < wiz.step;
            return `
                    <button type="button" data-w-goto="${num}" style="border:1px solid ${active ? 'var(--gold)' : done ? 'rgba(74,222,128,.35)' : 'rgba(255,255,255,.08)'};background:${active ? 'rgba(223,165,58,.16)' : done ? 'rgba(34,197,94,.08)' : '#0D0F13'};color:${active ? 'var(--gold)' : done ? '#86EFAC' : '#94A3B8'};border-radius:9px;padding:7px 8px;font:600 .73rem/1.2 inherit;cursor:pointer;display:flex;align-items:center;gap:5px;text-align:left;">
                        <span class="material-icons" style="font-size:15px;">${done ? 'check_circle' : ic}</span>
                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(lbl)}</span>
                    </button>`;
        }).join('')}
            </div>

            <div id="inv-wiz-body" style="min-height:290px;">${renderStepBody()}</div>

            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:18px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08);">
                <div>
                    ${wiz.step > 1 ? `<button type="button" class="inv-btn" id="w-prev"><span class="material-icons">arrow_back</span>Précédent</button>` : ''}
                </div>
                <div class="inv-bar">
                    ${wiz.step < 6 ? `<button type="button" class="inv-btn" id="w-save-now"><span class="material-icons">save</span>${isEdit ? 'Enregistrer maintenant' : 'Créer maintenant'}</button>` : ''}
                    ${wiz.step < 6
                ? `<button type="button" class="inv-btn primary" id="w-next">Suivant<span class="material-icons">arrow_forward</span></button>`
                : `<button type="button" class="inv-btn primary" id="w-finish"><span class="material-icons">rocket_launch</span>${isEdit ? 'Enregistrer le dossier complet' : 'Créer l\'entreprise & son Blueprint ERP'}</button>`}
                </div>
            </div>
        </div>`;

        bg.querySelector('[data-close]')?.addEventListener('click', () => bg.remove());
        bg.querySelector('#w-switch-ai')?.addEventListener('click', () => {
            bg.remove();
            openAssistantForCurrent();
        });
        bg.querySelectorAll('[data-w-goto]').forEach(b => b.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.step = Number(b.dataset.wGoto);
            drawWizard();
        }));
        bg.querySelector('#w-prev')?.addEventListener('click', () => {
            captureCurrentStepDom();
            if (wiz.step > 1) { wiz.step--; drawWizard(); }
        });
        bg.querySelector('#w-next')?.addEventListener('click', () => {
            captureCurrentStepDom();
            if (wiz.step === 1 && !wiz.name) {
                bg.querySelector('[name="w_name"]')?.focus();
                return toast('Indiquez au moins le nom commercial de l\'entreprise.', 'error');
            }
            if (wiz.step < 6) { wiz.step++; drawWizard(); }
        });
        bg.querySelector('#w-save-now')?.addEventListener('click', (e) => submitWizard(e.currentTarget));
        bg.querySelector('#w-finish')?.addEventListener('click', (e) => submitWizard(e.currentTarget));

        // Dynamic list handlers inside steps 2, 3, 4, 5
        bg.querySelector('#w-add-svc')?.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.services.push({ id: `svc-${Date.now()}`, name: '', priceRange: '', durationOrUnit: '', notes: '' });
            drawWizard();
        });
        bg.querySelectorAll('[data-w-del-svc]').forEach(b => b.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.services.splice(Number(b.dataset.wDelSvc), 1);
            if (!wiz.services.length) wiz.services.push({ id: `svc-${Date.now()}`, name: '', priceRange: '', durationOrUnit: '', notes: '' });
            drawWizard();
        }));

        bg.querySelector('#w-add-member')?.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.team.push({ id: `member-${Date.now()}`, name: '', role: '', skills: '', painPoints: '' });
            drawWizard();
        });
        bg.querySelectorAll('[data-w-del-member]').forEach(b => b.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.team.splice(Number(b.dataset.wDelMember), 1);
            if (!wiz.team.length) wiz.team.push({ id: `member-${Date.now()}`, name: '', role: '', skills: '', painPoints: '' });
            drawWizard();
        }));

        bg.querySelector('#w-add-step')?.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.workflowSteps.push({ id: `step-${Date.now()}`, title: `${wiz.workflowSteps.length + 1}. `, currentOwnerAndWay: '', erpTargetAutomation: '' });
            drawWizard();
        });
        bg.querySelectorAll('[data-w-del-step]').forEach(b => b.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.workflowSteps.splice(Number(b.dataset.wDelStep), 1);
            drawWizard();
        }));

        bg.querySelector('#w-add-doc')?.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.documents.push({ id: `doc-${Date.now()}`, title: '', type: 'Devis / Soumission', status: 'to_integrate', fileName: '', fileDataUrl: '', contentOrNotes: '' });
            drawWizard();
        });
        bg.querySelectorAll('[data-w-del-doc]').forEach(b => b.addEventListener('click', () => {
            captureCurrentStepDom();
            wiz.documents.splice(Number(b.dataset.wDelDoc), 1);
            drawWizard();
        }));
    };

    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    drawWizard();
    bg.querySelector('[name="w_name"]')?.focus();
}

async function openMasterContractModal() {
    let tpl = state.masterContractTemplate || state.current?.masterContractTemplate || '';
    if (!tpl) {
        try {
            const d = await api('/master-contract');
            tpl = d.template || '';
            state.masterContractTemplate = tpl;
        } catch (e) {
            return toast(e.message, 'error');
        }
    }
    const vars = [
        'company_name', 'legal_name', 'legal_structure', 'registration_number',
        'address', 'representative_name', 'representative_title', 'industry',
        'positioning', 'target_audience', 'offers_summary', 'domain_name',
        'google_search_strategy', 'email_marketing_strategy', 'seo_strategy',
        'legal_structure_details', 'estimated_value', 'deferred_amount',
        'currency', 'payment_delay_months', 'payment_trigger', 'equity_percent',
        'equity_mechanism', 'rev_share_percent', 'date'
    ];
    const bg = document.createElement('div');
    bg.className = 'inv-modal-bg';
    bg.innerHTML = `
    <div class="inv-modal">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;">
            <h3 style="margin:0;color:var(--gold);display:flex;align-items:center;gap:8px;"><span class="material-icons">gavel</span>Modèle Maître de Contrat — Investissement Digital Quasar</h3>
            <button type="button" class="inv-btn sm" data-close>Fermer</button>
        </div>
        <p class="inv-sub" style="margin-bottom:10px;">Ce modèle maître sert de base pour générer les propositions de contrat de chaque entreprise partenaire.</p>
        <div class="inv-vars">Variables dynamiques disponibles : ${vars.map(v => `<code>{{${v}}}</code>`).join(' ')}</div>
        <label class="inv-field">Contenu du Modèle Maître
            <textarea id="inv-master-tpl-text" style="min-height:420px;font-family:'Inter',system-ui,sans-serif;font-size:.86rem;line-height:1.55;padding:14px;">${esc(tpl)}</textarea>
        </label>
        <div class="inv-bar" style="justify-content:flex-end;margin-top:12px;">
            <button type="button" class="inv-btn" data-close>Annuler</button>
            <button type="button" class="inv-btn primary" id="inv-save-master-btn"><span class="material-icons">save</span>Enregistrer le Modèle Maître</button>
        </div>
    </div>`;
    document.body.appendChild(bg);
    bg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => bg.remove()));
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    bg.querySelector('#inv-save-master-btn').addEventListener('click', async () => {
        const nextTpl = bg.querySelector('#inv-master-tpl-text').value;
        try {
            const res = await api('/master-contract', { method: 'PUT', body: { template: nextTpl } });
            state.masterContractTemplate = res.template;
            if (state.current) state.current.masterContractTemplate = res.template;
            bg.remove();
            toast('Modèle Maître de contrat enregistré.');
        } catch (e) {
            toast(e.message, 'error');
        }
    });
}

function openInputModal({ title, label, placeholder = '', initialValue = '', allowEmpty = false, onSubmit }) {
    const bg = document.createElement('div');
    bg.className = 'inv-modal-bg';
    bg.innerHTML = `
    <div class="inv-modal" style="max-width:460px;">
        <h3 style="margin:0 0 10px;color:var(--gold);">${esc(title)}</h3>
        <form id="inv-quick-input-form" style="display:grid;gap:12px;">
            <label class="inv-field">${esc(label)}<input name="val" ${allowEmpty ? '' : 'required'} value="${esc(initialValue)}" placeholder="${esc(placeholder)}"></label>
            <div class="inv-bar" style="justify-content:flex-end;">
                <button type="button" class="inv-btn" data-close>Annuler</button>
                <button type="submit" class="inv-btn primary">Enregistrer</button>
            </div>
        </form>
    </div>`;
    document.body.appendChild(bg);
    bg.querySelector('[data-close]').addEventListener('click', () => bg.remove());
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    const inp = bg.querySelector('input[name="val"]');
    inp?.focus();
    bg.querySelector('#inv-quick-input-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const val = inp.value.trim();
        if (!allowEmpty && !val) return;
        bg.remove();
        await onSubmit(val);
    });
}

function exportContractPdf(title, bodyText, companyName) {
    if (typeof window.html2pdf !== 'function') {
        return toast('Bibliothèque PDF non chargée.', 'error');
    }
    const container = document.createElement('div');
    container.style.cssText = 'padding:40px 48px;font-family:Inter,Arial,sans-serif;color:#111;background:#fff;line-height:1.6;font-size:12.5px;max-width:800px;';
    container.innerHTML = `
        <div style="border-bottom:2px solid #DFA53A;padding-bottom:14px;margin-bottom:22px;display:flex;justify-content:space-between;align-items:flex-end;">
            <div>
                <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#B37D1E;font-weight:700;">Solutions Quasar Inc. · Investissement Digital</div>
                <h1 style="margin:4px 0 0;font-size:18px;color:#111;">${esc(title)}</h1>
            </div>
            <div style="font-size:11px;color:#666;">${esc(new Date().toISOString().slice(0, 10))}</div>
        </div>
        <div style="white-space:pre-wrap;font-size:12.5px;color:#1E293B;">${esc(bodyText)}</div>
    `;
    const filename = `${(companyName || 'Partenaire').replace(/[^a-z0-9-_]/gi, '_')}_Contrat_Quasar.pdf`;
    window.html2pdf().set({
        margin: [12, 12, 12, 12],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    }).from(container).save();
    toast('Génération du PDF en cours…');
}
