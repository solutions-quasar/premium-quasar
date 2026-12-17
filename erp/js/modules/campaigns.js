/**
 * Campagnes clients — prospection vendue comme un service : leads qualifiés + appels découverte
 * réservés dans le calendrier du client. Tout passe par /api/campaigns (collection campaigns/*,
 * séparée des leads Quasar).
 */
import { auth } from '../firebase-config.js';
import { erpConfirm } from '../services/uiService.js'; // the ERP's own dialogs, never the browser's
import { openCampaignAssistant } from './campaign_assistant.js?v=1';
import { openCampaignDocs } from './campaign_docs.js?v=1';
import { openUnifiedCallModal } from './lead_call_workspace.js?v=2';

const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1') ? 'http://localhost:5000' : '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, type = 'success') => (window.showToast ? window.showToast(m, type) : console.log('[Campagnes]', m));

// Custom lightweight SVG icons (16x16, stroke-based, zero external dependency)
const SVG_PATHS = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    prospects: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    sequence: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    targeting: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    agent: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4"/><circle cx="12" cy="3" r="1"/><path d="M9 14h.01"/><path d="M15 14h.01"/><path d="M9.5 17.5a3.5 3.5 0 0 0 5 0"/>',
    meetings: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>'
};
const ico = (name, size = 16) => `<svg class="cmp-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG_PATHS[name] || ''}</svg>`;

const STATE_LABEL = {
    new: 'À qualifier', qualified: 'Qualifié', approved: 'Approuvé', in_sequence: 'En séquence', replied: 'A répondu', booked: 'RDV réservé',
    completed: 'Séquence finie', no_email: 'Sans courriel', disqualified: 'Écarté', unsubscribed: 'Désinscrit', bounced: 'Rebond', skipped: 'Ignoré'
};
const STATE_TONE = { qualified: 'gold', approved: 'blue', in_sequence: 'blue', replied: 'green', booked: 'green', no_email: 'muted', disqualified: 'muted', unsubscribed: 'red', bounced: 'red', skipped: 'muted', completed: 'muted', new: 'muted' };
const STATUS_LABEL = { draft: 'Brouillon', active: 'Active', paused: 'En pause', archived: 'Archivée' };
const DAYS = [['1', 'Lun'], ['2', 'Mar'], ['3', 'Mer'], ['4', 'Jeu'], ['5', 'Ven'], ['6', 'Sam'], ['0', 'Dim']];
const TZS = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Toronto', 'America/Montreal', 'America/Moncton', 'America/Halifax', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg'];

let state = { list: [], current: null, tab: 'overview', prospects: [], filter: 'qualified', projects: null, meetings: [], events: [] };

async function api(path, opts = {}) {
    const token = await auth.currentUser?.getIdToken();
    const r = await fetch(`${API_BASE}/api/campaigns${path}`, {
        method: opts.method || 'GET',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(opts.body ? { body: JSON.stringify(opts.body) } : {})
    });
    const d = await r.json().catch(() => ({ success: false, error: `HTTP ${r.status}` }));
    if (!d.success) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
}

function injectStyles() {
    if (document.getElementById('cmp-styles')) return;
    const s = document.createElement('style');
    s.id = 'cmp-styles';
    s.textContent = `
    .cmp { max-width: 1180px; margin: 0 auto; }
    .cmp-ico { flex-shrink:0; display:inline-block; vertical-align:middle; }
    .cmp-top { display:flex; justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap; margin-bottom:1.15rem; padding-bottom:1rem; border-bottom:1px solid rgba(255,255,255,.06); }
    .cmp-head-left { display:flex; flex-direction:column; gap:4px; min-width:0; }
    .cmp-title-row { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
    .cmp-title { font-size:1.45rem; font-weight:750; color:var(--gold); margin:0; letter-spacing:-.025em; line-height:1.15; }
    .cmp-sub { color:var(--text-muted); font-size:.84rem; margin:2px 0 0; line-height:1.45; }
    .cmp-btn { display:inline-flex; align-items:center; justify-content:center; gap:7px; height:38px; padding:0 14px; border-radius:10px; border:1px solid rgba(255,255,255,.11); background:#141820; color:var(--text-main); font:600 .82rem/1 inherit; cursor:pointer; text-transform:none; white-space:nowrap; transition:border-color .15s, background .15s, color .15s, box-shadow .15s, transform .12s; }
    .cmp-btn:hover { border-color:rgba(223,165,58,.48); background:#191E28; }
    .cmp-btn:active { transform:translateY(1px); }
    .cmp-btn.primary { background:var(--gold); color:#0A0C10; border-color:var(--gold); box-shadow:0 4px 18px rgba(223,165,58,.18); }
    .cmp-btn.primary:hover { background:#e7b34d; border-color:#e7b34d; box-shadow:0 6px 22px rgba(223,165,58,.28); }
    .cmp-btn.active { border-color:rgba(223,165,58,.6); background:rgba(223,165,58,.14); color:var(--gold); }
    .cmp-btn.icon-only { width:38px; padding:0; color:#94A3B8; }
    .cmp-btn.icon-only:hover { color:var(--gold); }
    .cmp-btn.danger { color:#F87171; border-color:rgba(239,68,68,.35); }
    .cmp-btn.sm { height:32px; padding:0 11px; font-size:.78rem; border-radius:8px; }
    .cmp-btn[disabled] { opacity:.5; cursor:wait; }
    .cmp-btn .material-icons { font-size:17px; }
    .cmp-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:14px; }
    .cmp-overview-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; margin-top:16px; }
    .cmp-card { background:#13171F; border:1px solid rgba(255,255,255,.07); border-radius:14px; padding:16px 18px; transition:border-color .15s; }
    .cmp-card.ov { display:flex; flex-direction:column; justify-content:space-between; gap:14px; }
    .cmp-card.ov:hover { border-color:rgba(255,255,255,.13); }
    .cmp-card-h { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:6px; }
    .cmp-card-title { display:flex; align-items:center; gap:10px; }
    .cmp-card-ico { width:34px; height:34px; border-radius:10px; background:rgba(223,165,58,.1); border:1px solid rgba(223,165,58,.22); color:var(--gold); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; }
    .cmp-card.click { cursor:pointer; } .cmp-card.click:hover { border-color:rgba(223,165,58,.4); }
    .cmp-card h3 { margin:0; font-size:.98rem; color:#fff; font-weight:700; }
    .cmp-pill { display:inline-flex; align-items:center; gap:5px; font-size:.73rem; font-weight:600; padding:4px 10px; border-radius:999px; background:rgba(255,255,255,.06); color:#CBD5E1; white-space:nowrap; border:1px solid rgba(255,255,255,.07); line-height:1; }
    .cmp-pill.gold { background:rgba(223,165,58,.14); color:var(--gold); border-color:rgba(223,165,58,.28); }
    .cmp-pill.green { background:rgba(34,197,94,.14); color:#4ADE80; border-color:rgba(34,197,94,.28); }
    .cmp-pill.blue { background:rgba(96,165,250,.14); color:#93C5FD; border-color:rgba(96,165,250,.28); }
    .cmp-pill.red { background:rgba(239,68,68,.14); color:#FCA5A5; border-color:rgba(239,68,68,.28); }
    .cmp-pill.muted { color:#94A3B8; }
    .cmp-pill.clickable { cursor:pointer; background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.12); color:#CBD5E1; transition:border-color .15s, background .15s, color .15s; font-family:inherit; text-transform:none; }
    .cmp-pill.clickable:hover { border-color:rgba(223,165,58,.55); background:rgba(223,165,58,.12); color:var(--gold); }
    .cmp-dot { width:6px; height:6px; border-radius:50%; background:currentColor; flex-shrink:0; }
    .cmp-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(112px,1fr)); gap:10px; margin:14px 0 0; }
    .cmp-kpi { background:#13171F; border:1px solid rgba(255,255,255,.06); border-radius:12px; padding:12px 13px; transition:border-color .15s; }
    .cmp-kpi:hover { border-color:rgba(255,255,255,.13); }
    .cmp-kpi b { display:block; font-size:1.35rem; font-weight:750; color:#fff; letter-spacing:-.02em; line-height:1.15; }
    .cmp-kpi span { display:block; margin-top:4px; font-size:.69rem; font-weight:600; color:#8B95A7; text-transform:uppercase; letter-spacing:.05em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .cmp-kpi.hl { border-color:rgba(74,222,128,.2); background:linear-gradient(180deg, rgba(34,197,94,.07), rgba(19,23,31,1)); }
    .cmp-kpi.hl b { color:#4ADE80; }
    .cmp-tabs { display:flex; gap:6px; overflow-x:auto; padding:4px; margin:0 0 16px; background:#0E1117; border:1px solid rgba(255,255,255,.06); border-radius:13px; scrollbar-width:none; } .cmp-tabs::-webkit-scrollbar { display:none; }
    .cmp-tab { flex-shrink:0; display:inline-flex; align-items:center; gap:7px; border:1px solid transparent; background:transparent; color:#94A3B8; border-radius:9px; padding:8px 13px; font:600 .8rem/1 inherit; cursor:pointer; text-transform:none; transition:background .15s, color .15s, border-color .15s; }
    .cmp-tab:hover { color:#E2E8F0; background:rgba(255,255,255,.04); }
    .cmp-tab.on { background:var(--gold); color:#0A0C10; border-color:var(--gold); box-shadow:0 2px 10px rgba(223,165,58,.2); }
    .cmp-form { display:grid; gap:14px; }
    .cmp-row { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
    .cmp-row3 { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; }
    .cmp-field { display:grid; gap:5px; font-size:.78rem; color:var(--text-muted); font-weight:600; }
    .cmp-field input, .cmp-field select, .cmp-field textarea { background:#0E1014; border:1px solid rgba(255,255,255,.1); border-radius:8px; color:var(--text-main); padding:9px 11px; font:400 .88rem/1.45 inherit; width:100%; box-sizing:border-box; }
    .cmp-field textarea { min-height:90px; resize:vertical; font-family:inherit; }
    .cmp-hint { font-weight:400; font-size:.74rem; color:#64748B; }
    .cmp-section { font-size:.74rem; text-transform:uppercase; letter-spacing:.06em; color:var(--gold); font-weight:700; margin:8px 0 -4px; }
    .cmp-days { display:flex; gap:6px; flex-wrap:wrap; } .cmp-days label { display:inline-flex; gap:4px; align-items:center; font-weight:600; color:#CBD5E1; background:rgba(255,255,255,.04); border-radius:8px; padding:6px 9px; }
    .cmp-missing { background:linear-gradient(135deg, rgba(245,165,36,.09), rgba(245,165,36,.04)); border:1px solid rgba(245,165,36,.32); border-radius:14px; padding:14px 16px; color:#FCD34D; font-size:.84rem; }
    .cmp-missing-head { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px; }
    .cmp-missing-title { display:inline-flex; align-items:center; gap:8px; font-weight:700; font-size:.86rem; color:#FCD34D; }
    .cmp-tasks { display:grid; gap:7px; }
    .cmp-task { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:8px 10px 8px 12px; border-radius:10px; background:rgba(10,12,16,.38); border:1px solid rgba(245,165,36,.18); transition:border-color .15s, background .15s; }
    .cmp-task:hover { border-color:rgba(245,165,36,.42); background:rgba(10,12,16,.55); }
    .cmp-task-lbl { display:flex; align-items:center; gap:8px; color:#FEF3C7; font-size:.83rem; line-height:1.35; }
    .cmp-task-dot { width:6px; height:6px; border-radius:50%; background:#F59E0B; flex-shrink:0; }
    .cmp-task-btn { display:inline-flex; align-items:center; gap:5px; padding:5px 10px; border-radius:8px; border:1px solid rgba(245,165,36,.38); background:rgba(245,165,36,.12); color:#FCD34D; font:600 .76rem/1 inherit; cursor:pointer; white-space:nowrap; text-transform:none; transition:background .15s, color .15s, border-color .15s; }
    .cmp-task-btn:hover { background:var(--gold); color:#0A0C10; border-color:var(--gold); }
    .cmp-ok { display:flex; align-items:center; gap:9px; background:rgba(34,197,94,.08); border:1px solid rgba(34,197,94,.28); border-radius:12px; padding:11px 14px; color:#86EFAC; font-size:.84rem; }
    @keyframes cmpPulse { 0% { box-shadow:0 0 0 0 rgba(223,165,58,.65); border-color:var(--gold); } 50% { box-shadow:0 0 0 6px rgba(223,165,58,.15); border-color:var(--gold); } 100% { box-shadow:0 0 0 0 rgba(223,165,58,0); } }
    .cmp-focus-pulse { animation:cmpPulse 1.1s ease-out 2; border-color:var(--gold) !important; }
    .cmp-list { display:grid; gap:8px; }
    .cmp-p { background:#14171D; border:1px solid rgba(255,255,255,.07); border-radius:12px; padding:12px 14px; display:grid; grid-template-columns:minmax(0,1fr) auto; gap:6px 12px; align-items:start; }
    .cmp-p h4 { margin:0; font-size:.92rem; color:#fff; } .cmp-p .meta { font-size:.78rem; color:var(--text-muted); display:flex; flex-wrap:wrap; gap:4px 10px; margin-top:3px; }
    .cmp-p .acts { display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; }
    .cmp-p .note { grid-column:1/-1; font-size:.8rem; color:#CBD5E1; background:rgba(255,255,255,.03); border-radius:8px; padding:7px 10px; }
    .cmp-step { border:1px solid rgba(255,255,255,.08); border-radius:12px; padding:12px; display:grid; gap:10px; }
    .cmp-step-h { display:flex; justify-content:space-between; align-items:center; gap:8px; font-weight:700; color:#fff; font-size:.88rem; }
    .cmp-vars { font-size:.74rem; color:#94A3B8; line-height:1.7; } .cmp-vars code { background:rgba(255,255,255,.06); padding:1px 5px; border-radius:4px; color:var(--gold); }
    .cmp-modal-bg { position:fixed; inset:0; background:rgba(0,0,0,.7); z-index:2100; display:flex; align-items:center; justify-content:center; padding:16px; }
    .cmp-modal { background:#14171D; border:1px solid rgba(255,255,255,.1); border-radius:16px; width:100%; max-width:640px; max-height:90vh; overflow:auto; padding:20px; }
    .cmp-pre { white-space:pre-wrap; overflow-wrap:anywhere; font:400 .84rem/1.5 inherit; background:#0E1014; border-radius:10px; padding:12px; color:#E2E8F0; }
    .cmp-ev { font-size:.8rem; color:#CBD5E1; padding:8px 0; border-bottom:1px solid rgba(255,255,255,.05); display:flex; gap:10px; } .cmp-ev time { color:#64748B; flex-shrink:0; width:110px; }
    .cmp-bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .cmp-url { font-family:monospace; font-size:.78rem; color:var(--gold); word-break:break-all; background:rgba(223,165,58,.06); border:1px solid rgba(223,165,58,.18); padding:6px 10px; border-radius:8px; }
    @media (max-width: 820px) {
        .cmp-overview-grid { grid-template-columns:1fr; }
    }
    @media (max-width: 760px) {
        .cmp-row, .cmp-row3 { grid-template-columns:1fr; }
        .cmp-top .cmp-btn:not(.icon-only) { flex:1; }
        .cmp-task { flex-direction:column; align-items:flex-start; }
        .cmp-p { grid-template-columns:1fr; } .cmp-p .acts { justify-content:flex-start; }
        .cmp-ev { flex-direction:column; gap:2px; } .cmp-ev time { width:auto; }
        .cmp-bar .cmp-btn:not(.icon-only) { flex:1 1 calc(50% - 4px); }
        .cmp-modal { padding:16px; }
    }`;
    document.head.appendChild(s);
}

const root = () => document.getElementById('view-campaigns');

export async function initCampaigns() {
    injectStyles();
    const id = new URLSearchParams((location.hash.split('?')[1] || '')).get('id');
    if (id) return openCampaign(id);
    return renderList();
}

// ---------------- List ----------------

async function renderList() {
    const el = root();
    el.innerHTML = `<div class="cmp"><div class="cmp-top"><div><h1 class="cmp-title">Campagnes clients</h1><p class="cmp-sub">Prospection pour vos clients : leads qualifiés et appels découverte réservés dans leur calendrier.</p></div>
        <div class="cmp-bar"><button class="cmp-btn icon-only" id="cmp-docs-list" title="Documentation du module" aria-label="Documentation du module">${ico('help', 17)}</button><button class="cmp-btn" id="cmp-new">${ico('plus', 16)}Nouvelle campagne</button><button class="cmp-btn primary" id="cmp-ai">${ico('sparkles', 16)}Créer avec l'assistant</button></div></div><div id="cmp-list"><p class="cmp-sub">Chargement…</p></div></div>`;
    document.getElementById('cmp-docs-list').onclick = () => openCampaignDocs('overview');
    document.getElementById('cmp-new').onclick = openCreate;
    document.getElementById('cmp-ai').onclick = () => openAssistant(null);
    try {
        const { campaigns } = await api('/list');
        state.list = campaigns;
        const box = document.getElementById('cmp-list');
        if (!campaigns.length) {
            box.innerHTML = `<div class="cmp-card"><h3>Aucune campagne</h3><p class="cmp-sub">Créez une campagne pour un client : vous choisissez les villes et les secteurs, Quasar trouve et qualifie les entreprises, envoie les courriels depuis la boîte Gmail du client, et les prospects réservent un appel directement dans son agenda.</p></div>`;
            return;
        }
        box.innerHTML = `<div class="cmp-grid">${campaigns.map(c => `
            <div class="cmp-card click" data-id="${esc(c.id)}">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;"><div><h3>${esc(c.name)}</h3><div class="cmp-sub">${esc(c.clientName || '')}</div></div>
                <span class="cmp-pill ${c.status === 'active' ? 'green' : c.status === 'paused' ? 'gold' : 'muted'}">${STATUS_LABEL[c.status] || c.status}</span></div>
                <div class="cmp-kpis">${kpi('Trouvés', c.stats.found)}${kpi('Contactés', c.stats.contacted)}${kpi('Réponses', c.stats.replied)}${kpi('RDV', c.stats.booked, true)}</div>
            </div>`).join('')}</div>`;
        box.querySelectorAll('[data-id]').forEach(n => n.onclick = () => { location.hash = `#campaigns?id=${n.dataset.id}`; openCampaign(n.dataset.id); });
    } catch (e) { document.getElementById('cmp-list').innerHTML = `<p class="cmp-missing">${esc(e.message)}</p>`; }
}
const kpi = (label, v, hl = false) => `<div class="cmp-kpi ${hl ? 'hl' : ''}"><b>${Number(v || 0)}</b><span>${label}</span></div>`;

async function loadProjects() {
    if (!state.projects) { const m = await api('/meta/projects'); state.projects = m.projects; state.mailProviders = m.mailProviders || {}; }
    return state.projects;
}

async function openCreate() {
    const projects = await loadProjects().catch(() => []);
    const bg = modal(`<h2 style="margin:0 0 4px;color:#fff;font-size:1.1rem;">Nouvelle campagne</h2><p class="cmp-sub" style="margin-bottom:14px;">Vous pourrez tout régler ensuite. Rien ne part tant que la campagne n'est pas activée.</p>
        <div class="cmp-form">
            <label class="cmp-field">Nom de la campagne<input id="n-name" placeholder="Fivefold HR — Sud-ouest PA"></label>
            <label class="cmp-field">Client<input id="n-client" placeholder="FiveFold HR Consulting"></label>
            <label class="cmp-field">Projet client (portail Quasar)<select id="n-project"><option value="">— Choisir plus tard —</option>${projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select><span class="cmp-hint">Sa boîte Gmail sert à envoyer, son Google Agenda reçoit les RDV.</span></label>
            <label class="cmp-field">Modèle<select id="n-preset"><option value="hr_consulting">Consultation RH (PME sans service RH)</option></select><span class="cmp-hint">Secteurs, mots-clés de qualification et séquence de départ.</span></label>
            <div class="cmp-bar" style="justify-content:flex-end;"><button class="cmp-btn" data-close>Annuler</button><button class="cmp-btn primary" id="n-go">Créer</button></div>
        </div>`);
    bg.querySelector('#n-go').onclick = async (ev) => {
        ev.target.disabled = true;
        try {
            const { id } = await api('/new', { method: 'POST', body: { name: bg.querySelector('#n-name').value, clientName: bg.querySelector('#n-client').value, projectId: bg.querySelector('#n-project').value || null, preset: bg.querySelector('#n-preset').value } });
            bg.remove(); location.hash = `#campaigns?id=${id}`; openCampaign(id);
        } catch (e) { toast(e.message, 'error'); ev.target.disabled = false; }
    };
}

// ---------------- Assistant (side panel) ----------------

function openAssistant(campaign = null) {
    const panel = openCampaignAssistant({
        api, campaign,
        onChanged: (cid, { created } = {}) => {
            const named = () => panel?.setName?.(state.current?.campaign?.name);
            if (created) { location.hash = `#campaigns?id=${cid}`; return openCampaign(cid).then(named); }
            if (state.current?.campaign?.id === cid) openCampaign(cid).then(named);
        }
    });
}

function modal(html) {
    const bg = document.createElement('div');
    bg.className = 'cmp-modal-bg';
    bg.innerHTML = `<div class="cmp-modal" role="dialog" aria-modal="true">${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    const onKey = (e) => { if (e.key === 'Escape' && document.body.lastElementChild === bg) bg.remove(); };
    document.addEventListener('keydown', onKey);
    new MutationObserver((_, o) => { if (!bg.isConnected) { document.removeEventListener('keydown', onKey); o.disconnect(); } }).observe(document.body, { childList: true });
    document.body.appendChild(bg);
    return bg;
}

// ---------------- Detail ----------------

async function openCampaign(id, tab = null) {
    if (tab) state.tab = tab;
    const el = root();
    el.innerHTML = `<div class="cmp"><p class="cmp-sub">Chargement…</p></div>`;
    try {
        const v = await api(`/c/${id}`);
        state.current = v;
        renderDetail();
    } catch (e) { el.innerHTML = `<div class="cmp"><p class="cmp-missing">${esc(e.message)}</p><button class="cmp-btn" onclick="location.hash='#campaigns'">Retour</button></div>`; }
}

function renderDetail() {
    const { campaign: c } = state.current;
    const tabs = [
        ['overview', 'Aperçu', 'overview'],
        ['prospects', 'Prospects', 'prospects'],
        ['sequence', 'Séquence', 'sequence'],
        ['targeting', 'Ciblage', 'targeting'],
        ['agent', 'Agent IA', 'agent'],
        ['meetings', 'RDV', 'meetings'],
        ['activity', 'Activité', 'activity']
    ];
    const statusTone = c.status === 'active' ? 'green' : c.status === 'paused' ? 'gold' : 'muted';
    const isAuto = c.outreach.mode === 'auto';
    root().innerHTML = `<div class="cmp">
        <div class="cmp-top">
            <div class="cmp-head-left">
                <div class="cmp-title-row">
                    <h1 class="cmp-title">${esc(c.name)}</h1>
                    <span class="cmp-pill ${statusTone}"><span class="cmp-dot"></span>${STATUS_LABEL[c.status] || c.status}</span>
                    <button type="button" class="cmp-pill clickable" id="cmp-mode-pill" title="Cliquer pour modifier le mode d'envoi">${ico('sliders', 12)}Mode ${isAuto ? 'automatique' : 'manuel'}</button>
                </div>
                ${c.clientName ? `<p class="cmp-sub">${esc(c.clientName)}</p>` : ''}
            </div>
            <div class="cmp-bar">
                <button type="button" class="cmp-btn icon-only" id="cmp-docs" title="Documentation du module" aria-label="Documentation du module">${ico('help', 17)}</button>
                <button type="button" class="cmp-btn ${state.tab === 'settings' ? 'active' : ''}" id="cmp-settings">${ico('settings', 16)}Réglages</button>
                <button type="button" class="cmp-btn" id="cmp-assist">${ico('sparkles', 16)}Assistant</button>
                ${c.status === 'active'
                    ? `<button type="button" class="cmp-btn" data-status="paused">${ico('pause', 15)}Mettre en pause</button>`
                    : `<button type="button" class="cmp-btn primary" data-status="active">${ico('play', 14)}Activer</button>`}
            </div>
        </div>
        <div class="cmp-tabs">${tabs.map(([k, l, ic]) => `<button type="button" class="cmp-tab ${state.tab === k ? 'on' : ''}" data-tab="${k}">${ico(ic, 15)}<span>${l}</span></button>`).join('')}</div>
        <div id="cmp-body"></div></div>`;
    document.getElementById('cmp-docs').onclick = () => openCampaignDocs('overview');
    document.getElementById('cmp-settings').onclick = () => { state.tab = 'settings'; renderDetail(); };
    document.getElementById('cmp-mode-pill').onclick = () => jumpToSetting('settings', 'st-mode');
    document.getElementById('cmp-assist').onclick = () => openAssistant(c);
    root().querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; renderDetail(); });
    root().querySelectorAll('[data-status]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try { await api(`/c/${c.id}/status`, { method: 'POST', body: { status: b.dataset.status } }); toast(b.dataset.status === 'active' ? 'Campagne activée' : 'Campagne en pause'); openCampaign(c.id); }
        catch (e) { toast(e.message, 'error'); b.disabled = false; }
    });
    const fn = ({ overview: tabOverview, prospects: tabProspects, sequence: tabSequence, targeting: tabTargeting, settings: tabSettings, agent: tabAgent, meetings: tabMeetings, activity: tabActivity })[state.tab];
    return fn ? fn() : undefined;
}

async function jumpToSetting(tab, targetId) {
    state.tab = tab || 'settings';
    await renderDetail();
    if (!targetId) return;
    requestAnimationFrame(() => {
        const el = document.getElementById(targetId);
        if (!el) return;
        const target = el.closest('.cmp-field') || el;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.remove('cmp-focus-pulse');
        void el.offsetWidth;
        el.classList.add('cmp-focus-pulse');
        if (typeof el.focus === 'function') {
            try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
        }
        setTimeout(() => el.classList.remove('cmp-focus-pulse'), 2400);
    });
}

function resolveMissingItems(current) {
    if (Array.isArray(current.missingItems) && current.missingItems.length) return current.missingItems;
    // Fallback if backend has not yet been restarted with missingItems
    return (current.missing || []).map(label => {
        const l = String(label || '').toLowerCase();
        if (l.includes('smtp')) return { label, tab: 'settings', targetId: 'mb-email', actionLabel: 'Connecter la boîte' };
        if (l.includes('boîte') || l.includes('gmail')) return { label, tab: 'settings', targetId: 'st-kind', actionLabel: 'Choisir une boîte' };
        if (l.includes('nom de l\'expéditeur')) return { label, tab: 'settings', targetId: 'st-from', actionLabel: 'Renseigner' };
        if (l.includes('adresse postale')) return { label, tab: 'settings', targetId: 'st-addr', actionLabel: 'Ajouter l\'adresse' };
        if (l.includes('séquence')) return { label, tab: 'sequence', targetId: 'cmp-body', actionLabel: 'Créer la séquence' };
        if (l.includes('villes')) return { label, tab: 'targeting', targetId: 'g-cities', actionLabel: 'Ajouter des villes' };
        if (l.includes('secteurs')) return { label, tab: 'targeting', targetId: 'g-ind', actionLabel: 'Ajouter des secteurs' };
        if (l.includes('agenda')) return { label, tab: 'settings', targetId: 'st-project', actionLabel: 'Connecter le projet' };
        if (l.includes('externe')) return { label, tab: 'settings', targetId: 'st-ext', actionLabel: 'Ajouter le lien' };
        if (l.includes('slug') || l.includes('réservation')) return { label, tab: 'settings', targetId: 'st-slug', actionLabel: 'Définir l\'adresse' };
        return { label, tab: 'settings', targetId: 'cmp-body', actionLabel: 'Configurer' };
    });
}
const body = () => document.getElementById('cmp-body');

// ---------------- Agent IA (répond aux prospects et réserve les appels) ----------------

const INTENT_LABEL = { book: 'Veut un RDV', question: 'Question', later: 'Plus tard', not_interested: 'Pas intéressé', handoff: 'À traiter par un humain', other: 'Autre' };
const slotLabel = (iso, tz) => new Date(iso).toLocaleString('fr-CA', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

async function tabAgent() {
    const { campaign: c, agentDefaultPrompt } = state.current;
    const a = c.agent || {};
    const tz = c.booking.timeZone;
    body().innerHTML = `<div class="cmp-form">
        <div class="cmp-card"><h3 style="margin:0 0 4px;">Brouillons à approuver</h3><p class="cmp-sub" style="margin:0 0 10px;">Réponses préparées par l'agent. Vous pouvez les corriger avant l'envoi. S'il y a un créneau, le RDV est réservé au moment de l'envoi.</p><div id="ag-drafts"><p class="cmp-sub">Chargement…</p></div></div>
        <div class="cmp-section">Réglages de l'agent</div>
        <div class="cmp-row"><label class="cmp-days"><label><input type="checkbox" id="ag-on" ${a.enabled ? 'checked' : ''}> Agent actif : il répond aux prospects qui écrivent</label></label>
        <label class="cmp-field">Mode<select id="ag-mode"><option value="draft" ${a.mode !== 'auto' ? 'selected' : ''}>Brouillons : j'approuve chaque réponse</option><option value="auto" ${a.mode === 'auto' ? 'selected' : ''}>Automatique : il envoie les cas simples, le reste en brouillon</option></select></label></div>
        <label class="cmp-field">Prompt système<textarea id="ag-prompt" rows="14">${esc(a.systemPrompt || agentDefaultPrompt || '')}</textarea><span class="cmp-hint">Les infos de la campagne (expéditeur, lien de réservation, créneaux libres, prospect, conversation) sont ajoutées automatiquement.</span></label>
        <div class="cmp-bar"><button class="cmp-btn sm" id="ag-reset"><span class="material-icons">restart_alt</span>Remettre le prompt par défaut</button></div>
        <label class="cmp-field">Documentation pour l'agent<textarea id="ag-doc" rows="12" placeholder="Services, prix de départ, zone desservie, processus, questions fréquentes, ce qu'il ne faut jamais promettre…">${esc(a.documentation || '')}</textarea><span class="cmp-hint">L'agent répond uniquement à partir de ce texte. Sinon, il renvoie la question à l'appel.</span></label>
        <div class="cmp-bar"><button class="cmp-btn primary" id="ag-save" style="margin-left:auto;">Enregistrer l'agent</button></div>
        <div class="cmp-section">Tester l'agent</div>
        <label class="cmp-field">Réponse d'un prospect (exemple)<textarea id="ag-test-msg" rows="3" placeholder="Sounds interesting. How much does it cost, and could we talk Thursday morning?"></textarea></label>
        <div class="cmp-bar"><button class="cmp-btn" id="ag-test"><span class="material-icons">science</span>Voir ce qu'il répondrait</button><span class="cmp-hint">Utilise le prompt et la documentation enregistrés. Rien n'est envoyé.</span></div>
        <div id="ag-test-out"></div></div>`;
    const v = (id) => document.getElementById(id);
    v('ag-reset').onclick = () => { v('ag-prompt').value = agentDefaultPrompt || ''; toast('Prompt par défaut remis : enregistrez pour l\'appliquer', 'info'); };
    v('ag-save').onclick = busy(v('ag-save'), () => {
        const prompt = v('ag-prompt').value.trim();
        return save({ agent: { enabled: v('ag-on').checked, mode: v('ag-mode').value, systemPrompt: prompt === (agentDefaultPrompt || '').trim() ? '' : prompt, documentation: v('ag-doc').value } }, 'Agent enregistré');
    });
    v('ag-test').onclick = busy(v('ag-test'), async () => {
        const r = await api(`/c/${c.id}/agent/test`, { method: 'POST', body: { message: v('ag-test-msg').value } });
        v('ag-test-out').innerHTML = `<div class="cmp-card"><p class="cmp-sub" style="margin:0 0 8px;"><span class="cmp-pill gold">${esc(INTENT_LABEL[r.intent] || r.intent)}</span> ${r.autoSendOk ? '· envoyable seul' : '· à vérifier'} ${r.slot ? `· RDV : ${esc(slotLabel(r.slot, tz))}` : ''}<br>${esc(r.note)}</p>
            <div class="cmp-pre">${esc(r.reply || '(pas de réponse)')}</div>
            <p class="cmp-hint" style="margin-top:8px;">${r.slots.length ? `Créneaux proposés à l'agent : ${r.slots.map(s => esc(s.label)).join(' · ')}` : 'Aucun créneau (agenda non connecté ou lien externe) : il donne le lien de réservation.'}</p></div>`;
    });
    loadDrafts();
}

async function loadDrafts() {
    const c = state.current.campaign, tz = c.booking.timeZone;
    const box = document.getElementById('ag-drafts');
    if (!box) return;
    try {
        const { drafts } = await api(`/c/${c.id}/drafts`);
        if (!drafts.length) { box.innerHTML = `<p class="cmp-sub" style="margin:0;">Aucun brouillon en attente.</p>`; return; }
        box.innerHTML = drafts.map(d => `<div class="cmp-card" style="margin-bottom:10px;background:#0F1217;" data-draft="${esc(d.id)}">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;"><strong>${esc(d.company || d.email)}</strong><span class="cmp-sub">${esc(d.email)} · <span class="cmp-pill ${d.draft.intent === 'handoff' ? 'red' : 'gold'}">${esc(INTENT_LABEL[d.draft.intent] || d.draft.intent)}</span></span></div>
            <div class="cmp-sub" style="margin:8px 0 4px;">Son message :</div><div class="cmp-pre" style="max-height:160px;overflow:auto;">${esc((d.inbound.slice(-1)[0] || {}).text || d.replySnippet || '')}</div>
            ${d.draft.note ? `<p class="cmp-hint" style="margin:6px 0 0;">${esc(d.draft.note)}</p>` : ''}
            <label class="cmp-field" style="margin-top:8px;">Réponse<textarea rows="7" data-body>${esc(d.draft.body || '')}</textarea></label>
            ${d.draft.slot ? `<label class="cmp-days" style="margin-top:6px;"><label><input type="checkbox" data-slot="${esc(d.draft.slot)}" checked> Réserver le RDV : ${esc(slotLabel(d.draft.slot, tz))}</label></label>` : ''}
            ${d.draft.error ? `<p class="cmp-hint" style="color:#FCA5A5;margin:6px 0 0;">⚠️ ${esc(d.draft.error)}</p>` : ''}
            <div class="cmp-bar" style="margin-top:8px;"><button class="cmp-btn primary sm" data-act="send"><span class="material-icons">send</span>Envoyer</button><button class="cmp-btn sm" data-act="redo"><span class="material-icons">refresh</span>Refaire</button><button class="cmp-btn sm" data-act="discard">Ignorer</button></div></div>`).join('');
        box.querySelectorAll('[data-draft]').forEach(card => {
            const pid = card.dataset.draft;
            card.querySelectorAll('[data-act]').forEach(btn => btn.onclick = busy(btn, async () => {
                const act = btn.dataset.act;
                if (act === 'send') {
                    const slotBox = card.querySelector('[data-slot]');
                    const r = await api(`/c/${c.id}/prospects/${pid}/draft/send`, { method: 'POST', body: { body: card.querySelector('[data-body]').value, ...(slotBox ? { slot: slotBox.checked ? slotBox.dataset.slot : '' } : {}) } });
                    toast(r.booked ? 'Réponse envoyée et RDV réservé' : 'Réponse envoyée');
                } else if (act === 'redo') {
                    await api(`/c/${c.id}/prospects/${pid}/draft/redo`, { method: 'POST', body: {} });
                    toast('Nouveau brouillon prêt');
                } else {
                    await api(`/c/${c.id}/prospects/${pid}/draft/discard`, { method: 'POST', body: {} });
                    toast('Brouillon ignoré');
                }
                loadDrafts();
            }));
        });
    } catch (e) { box.innerHTML = `<p class="cmp-sub" style="color:#FCA5A5;">${esc(e.message)}</p>`; }
}

async function save(patch, msg = 'Enregistré') {
    const c = state.current.campaign;
    state.current = await api(`/c/${c.id}`, { method: 'PUT', body: patch });
    toast(msg);
    renderDetail();
}

function busy(btn, fn) {
    return async () => {
        btn.disabled = true; const old = btn.innerHTML; btn.innerHTML = '<span class="material-icons">hourglass_top</span>…';
        try { await fn(); } catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; btn.innerHTML = old; }
    };
}

function tabOverview() {
    const { campaign: c, status, bookingUrl } = state.current;
    const missingItems = resolveMissingItems(state.current);
    const s = c.stats || {};
    const h = c.hunter.lastRunSummary;
    const mailBadge = status.channelEmail
        ? (status.channelOk ? `<span class="cmp-pill green">Connectée</span>` : `<span class="cmp-pill red">Erreur</span>`)
        : `<span class="cmp-pill muted">Non configurée</span>`;
    const huntBadge = c.hunter.enabled
        ? `<span class="cmp-pill green">Auto · ${c.hunter.intervalHours}h</span>`
        : `<span class="cmp-pill muted">Manuel</span>`;
    const bookBadge = c.booking.mode === 'external'
        ? (c.booking.externalUrl ? `<span class="cmp-pill blue">Lien externe</span>` : `<span class="cmp-pill muted">À configurer</span>`)
        : (status.calendarOk ? `<span class="cmp-pill green">Agenda connecté</span>` : `<span class="cmp-pill gold">Non connecté</span>`);

    body().innerHTML = `
        ${missingItems.length
            ? `<div class="cmp-missing">
                <div class="cmp-missing-head">
                    <span class="cmp-missing-title">${ico('alert', 16)}Avant d'activer</span>
                    <span class="cmp-pill gold">${missingItems.length} ${missingItems.length > 1 ? 'étapes restantes' : 'étape restante'}</span>
                </div>
                <div class="cmp-tasks">
                    ${missingItems.map((m, idx) => `<div class="cmp-task">
                        <span class="cmp-task-lbl"><span class="cmp-task-dot"></span>${esc(m.label)}</span>
                        <button type="button" class="cmp-task-btn" data-jump="${idx}">${esc(m.actionLabel || 'Configurer')}${ico('arrowRight', 13)}</button>
                    </div>`).join('')}
                </div>
            </div>`
            : `<div class="cmp-ok">${ico('checkCircle', 17)}<span>Tout est prêt${c.status === 'active' ? ' — la campagne tourne toutes les 2 minutes (envois dans la fenêtre choisie).' : '. Activez la campagne pour lancer les envois.'}</span></div>`}
        <div class="cmp-kpis">${kpi('Trouvés', s.found)}${kpi('Qualifiés', s.qualified)}${kpi('Sans courriel', s.noEmail)}${kpi('Contactés', s.contacted)}${kpi('Courriels', s.emailsSent)}${kpi('Réponses', s.replied)}${kpi('RDV', s.booked, true)}${kpi('Désinscrits', s.unsubscribed)}${kpi('Rebonds', s.bounced)}</div>
        <div class="cmp-overview-grid">
            <div class="cmp-card ov">
                <div>
                    <div class="cmp-card-h"><div class="cmp-card-title"><span class="cmp-card-ico">${ico('send', 16)}</span><h3>Envoi</h3></div>${mailBadge}</div>
                    <p class="cmp-sub">${status.channelEmail ? `Depuis <strong>${esc(status.channelEmail)}</strong> ${status.channelOk ? '✓' : '⚠️ ' + esc(status.channelError || '')}` : 'Aucune boîte courriel choisie'}<br>${c.outreach.dailyCap} courriels / jour max · ${c.outreach.window.start}–${c.outreach.window.end} (${esc(c.outreach.timeZone)})</p>
                </div>
                <div class="cmp-bar"><button type="button" class="cmp-btn sm" id="ov-test">${ico('mail', 14)}Courriel test</button><button type="button" class="cmp-btn sm" id="ov-send">${ico('send', 14)}Envoyer 1 maintenant</button></div>
            </div>
            <div class="cmp-card ov">
                <div>
                    <div class="cmp-card-h"><div class="cmp-card-title"><span class="cmp-card-ico">${ico('search', 16)}</span><h3>Recherche de leads</h3></div>${huntBadge}</div>
                    <p class="cmp-sub">${c.hunter.enabled ? `Auto toutes les ${c.hunter.intervalHours} h (si moins de ${c.hunter.poolTarget} leads en attente)` : 'Recherche automatique désactivée'}<br>${h ? `Dernière : « ${esc(h.query)} » → ${h.added} ajoutés` : 'Aucune recherche encore'}</p>
                </div>
                <div class="cmp-bar"><button type="button" class="cmp-btn sm" id="ov-hunt">${ico('search', 14)}Chercher maintenant</button><button type="button" class="cmp-btn sm" id="ov-enrich">${ico('check', 14)}Qualifier</button></div>
            </div>
            <div class="cmp-card ov">
                <div>
                    <div class="cmp-card-h"><div class="cmp-card-title"><span class="cmp-card-ico">${ico('meetings', 16)}</span><h3>Réservation</h3></div>${bookBadge}</div>
                    <p class="cmp-sub">${c.booking.mode === 'external' ? `Lien externe : ${esc(c.booking.externalUrl || '—')}` : `${c.booking.calendarSource === 'quasar' ? (status.calendarOk ? 'Agenda Quasar connecté ✓' : 'Agenda Quasar non connecté') : (status.calendarOk ? 'Google Agenda du client connecté ✓' : 'Google Agenda du client non connecté')} · ${c.booking.durationMin} min · ${c.booking.location === 'meet' ? 'Google Meet' : 'Téléphone'}`}</p>
                    ${bookingUrl && c.booking.mode === 'calendar' ? `<div class="cmp-url" style="margin-top:8px;">${esc(bookingUrl)}</div>` : ''}
                </div>
                <div class="cmp-bar">${bookingUrl && c.booking.mode === 'calendar' ? `<a class="cmp-btn sm" href="${esc(bookingUrl)}" target="_blank" rel="noopener">${ico('external', 14)}Ouvrir la page</a>` : `<button type="button" class="cmp-btn sm" id="ov-book-cfg">${ico('settings', 14)}Configurer</button>`}</div>
            </div>
            <div class="cmp-card ov">
                <div>
                    <div class="cmp-card-h"><div class="cmp-card-title"><span class="cmp-card-ico">${ico('download', 16)}</span><h3>Exporter</h3></div><span class="cmp-pill muted">CSV</span></div>
                    <p class="cmp-sub">Téléchargez tous les prospects de cette campagne au format CSV (ouvrable directement dans Excel ou Google Sheets).</p>
                </div>
                <div class="cmp-bar"><button type="button" class="cmp-btn sm" id="ov-csv">${ico('download', 14)}Télécharger le CSV</button></div>
            </div>
        </div>`;
    body().querySelectorAll('[data-jump]').forEach(btn => {
        btn.onclick = () => {
            const item = missingItems[Number(btn.dataset.jump)];
            if (item) jumpToSetting(item.tab, item.targetId);
        };
    });
    const bookCfgBtn = document.getElementById('ov-book-cfg');
    if (bookCfgBtn) bookCfgBtn.onclick = () => jumpToSetting('settings', 'st-bmode');
    document.getElementById('ov-hunt').onclick = busy(document.getElementById('ov-hunt'), async () => {
        const r = await api(`/c/${c.id}/hunt`, { method: 'POST', body: { max: 20 } });
        toast(`« ${r.hunt.query} » : ${r.hunt.added} nouveaux, ${r.enrich.qualified} qualifiés`);
        openCampaign(c.id);
    });
    document.getElementById('ov-enrich').onclick = busy(document.getElementById('ov-enrich'), async () => {
        const r = await api(`/c/${c.id}/enrich`, { method: 'POST', body: { max: 12 } });
        toast(`${r.processed} analysés : ${r.qualified} qualifiés, ${r.noEmail} sans courriel, ${r.disqualified} écartés`);
        openCampaign(c.id);
    });
    document.getElementById('ov-test').onclick = () => {
        const bg = modal(`<h2 style="margin:0 0 10px;color:#fff;font-size:1.05rem;">Envoyer un courriel test</h2>
            <div class="cmp-form"><label class="cmp-field">Adresse de test<input id="t-to" type="email" value="${esc(auth.currentUser?.email || '')}"></label>
            <label class="cmp-field">Étape<select id="t-step">${c.outreach.steps.map((_, i) => `<option value="${i}">Courriel ${i + 1}</option>`).join('')}</select></label>
            <div class="cmp-bar" style="justify-content:flex-end;"><button class="cmp-btn" data-close>Annuler</button><button class="cmp-btn primary" id="t-go">Envoyer</button></div></div>`);
        bg.querySelector('#t-go').onclick = busy(bg.querySelector('#t-go'), async () => {
            await api(`/c/${c.id}/test-email`, { method: 'POST', body: { to: bg.querySelector('#t-to').value, step: bg.querySelector('#t-step').value } });
            toast('Courriel test envoyé depuis la boîte du client'); bg.remove();
        });
    };
    document.getElementById('ov-send').onclick = busy(document.getElementById('ov-send'), async () => {
        const r = await api(`/c/${c.id}/send-now`, { method: 'POST', body: { count: 1 } });
        toast(r.sent ? `${r.sent} courriel envoyé` : (r.skipped === 'daily_cap' ? 'Plafond quotidien atteint' : 'Aucun prospect approuvé à contacter'), r.sent ? 'success' : 'warning');
        openCampaign(c.id);
    });
    document.getElementById('ov-csv').onclick = busy(document.getElementById('ov-csv'), async () => {
        const token = await auth.currentUser?.getIdToken();
        const r = await fetch(`${API_BASE}/api/campaigns/c/${c.id}/export.csv`, { headers: { Authorization: `Bearer ${token}` } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `${c.slug || 'campagne'}-prospects.csv`; a.click();
    });
}

async function tabProspects() {
    const c = state.current.campaign;
    const filters = ['qualified', 'approved', 'in_sequence', 'replied', 'booked', 'no_email', 'completed', 'disqualified', 'new', 'unsubscribed', 'bounced', 'skipped'];
    body().innerHTML = `<div class="cmp-tabs" style="margin-top:0;">${filters.map(f => `<button class="cmp-tab ${state.filter === f ? 'on' : ''}" data-f="${f}">${STATE_LABEL[f]}</button>`).join('')}</div>
        ${state.filter === 'qualified' ? `<div class="cmp-bar" style="margin-bottom:10px;"><button class="cmp-btn primary sm" id="p-all"><span class="material-icons">done_all</span>Approuver tous les qualifiés</button><span class="cmp-sub">${c.outreach.mode === 'manual' ? 'Mode manuel : seuls les prospects approuvés reçoivent des courriels.' : 'Mode auto : les nouveaux qualifiés sont approuvés automatiquement.'}</span></div>` : ''}
        <div class="cmp-list" id="p-list"><p class="cmp-sub">Chargement…</p></div>`;
    body().querySelectorAll('[data-f]').forEach(b => b.onclick = () => { state.filter = b.dataset.f; tabProspects(); });
    const allBtn = document.getElementById('p-all');
    if (allBtn) allBtn.onclick = busy(allBtn, async () => { const r = await api(`/c/${c.id}/prospects/approve-all`, { method: 'POST', body: {} }); toast(`${r.approved} prospects approuvés`); tabProspects(); });
    try {
        const { prospects } = await api(`/c/${c.id}/prospects?state=${state.filter}&limit=200`);
        state.prospects = prospects;
        const list = document.getElementById('p-list');
        if (!prospects.length) { list.innerHTML = `<p class="cmp-sub">Aucun prospect dans cette catégorie.</p>`; return; }
        list.innerHTML = prospects.map(p => `<div class="cmp-p">
            <div><h4>${esc(p.company)} ${p.score != null ? `<span class="cmp-pill ${p.score >= 70 ? 'green' : 'gold'}">${p.score}</span>` : ''} <span class="cmp-pill ${STATE_TONE[p.state] || ''}">${STATE_LABEL[p.state] || p.state}</span></h4>
                <div class="meta"><span>${esc(p.industry || '')}</span><span>${esc([p.city, p.region].filter(Boolean).join(', '))}</span>${p.reviews ? `<span>★ ${p.rating || ''} (${p.reviews})</span>` : ''}${p.email ? `<span>${esc(p.email)}</span>` : ''}${p.phone ? `<button type="button" data-call-p="${p.id}" style="background:none;border:none;padding:0;color:var(--gold);font:inherit;cursor:pointer;text-decoration:underline;" title="Appeler depuis l'ERP">${esc(p.phone)}</button>` : ''}${p.website ? `<a href="${esc(p.website)}" target="_blank" rel="noopener" style="color:var(--gold)">site</a>` : ''}${p.step ? `<span>Courriel ${p.step}/${c.outreach.steps.length}</span>` : ''}</div></div>
            <div class="acts">
                ${['qualified', 'disqualified', 'skipped'].includes(p.state) && p.email ? `<button class="cmp-btn sm primary" data-act="approve" data-id="${p.id}">Approuver</button>` : ''}
                ${p.state === 'no_email' ? `<button class="cmp-btn sm" data-act="email" data-id="${p.id}">Ajouter un courriel</button>` : ''}
                ${p.email ? `<button class="cmp-btn sm" data-act="preview" data-id="${p.id}">Aperçu</button>` : ''}
                ${['qualified', 'approved'].includes(p.state) ? `<button class="cmp-btn sm" data-act="skip" data-id="${p.id}">Ignorer</button>` : ''}
                ${p.state === 'in_sequence' ? `<button class="cmp-btn sm" data-act="pause" data-id="${p.id}">Arrêter</button>` : ''}
            </div>
            ${p.replySnippet ? `<div class="note">💬 ${esc(p.replySnippet)}</div>` : p.reason ? `<div class="note">${esc(p.reason)}</div>` : ''}${p.lastError ? `<div class="note" style="color:#FCA5A5">${esc(p.lastError)}</div>` : ''}
        </div>`).join('');
        list.querySelectorAll('[data-act]').forEach(b => b.onclick = () => prospectAct(b, b.dataset.id, b.dataset.act));
        list.querySelectorAll('[data-call-p]').forEach(b => b.onclick = () => {
            const p = state.prospects.find(x => String(x.id) === String(b.dataset.callP));
            if (p?.phone) openUnifiedCallModal({ id: p.leadId || null, phone: p.phone, business_name: p.company || '', city: p.city || '', state: p.region || '', email: p.email || '' });
        });
    } catch (e) { document.getElementById('p-list').innerHTML = `<p class="cmp-missing">${esc(e.message)}</p>`; }
}

async function prospectAct(btn, pid, act) {
    const c = state.current.campaign;
    if (act === 'preview') {
        const { emails } = await api(`/c/${c.id}/prospects/${pid}/preview`, { method: 'POST', body: {} });
        modal(`<h2 style="margin:0 0 10px;color:#fff;font-size:1.05rem;">Aperçu de la séquence</h2>${emails.map((m, i) => `<div style="margin-bottom:12px;"><div class="cmp-section" style="margin:0 0 6px;">Courriel ${i + 1}${i ? ` · J+${c.outreach.steps.slice(1, i + 1).reduce((a, s) => a + s.delayDays, 0)}` : ''}</div><div class="cmp-sub" style="margin-bottom:6px;"><strong>Objet :</strong> ${esc(m.subject)}</div><div class="cmp-pre">${esc(m.body)}</div></div>`).join('')}<div class="cmp-bar" style="justify-content:flex-end;"><button class="cmp-btn" data-close>Fermer</button></div>`);
        return;
    }
    if (act === 'email') {
        const bg = modal(`<h2 style="margin:0 0 10px;color:#fff;font-size:1.05rem;">Ajouter un courriel</h2><div class="cmp-form"><label class="cmp-field">Courriel<input id="e-mail" type="email"></label><label class="cmp-field">Prénom (optionnel)<input id="e-first"></label><div class="cmp-bar" style="justify-content:flex-end;"><button class="cmp-btn" data-close>Annuler</button><button class="cmp-btn primary" id="e-go">Enregistrer</button></div></div>`);
        bg.querySelector('#e-go').onclick = busy(bg.querySelector('#e-go'), async () => { await api(`/c/${c.id}/prospects/${pid}/email`, { method: 'POST', body: { email: bg.querySelector('#e-mail').value, firstName: bg.querySelector('#e-first').value } }); bg.remove(); toast('Courriel ajouté'); tabProspects(); });
        return;
    }
    await busy(btn, async () => { await api(`/c/${c.id}/prospects/${pid}/${act}`, { method: 'POST', body: {} }); toast('Fait'); tabProspects(); })();
}

function tabSequence() {
    const c = state.current.campaign;
    const steps = JSON.parse(JSON.stringify(c.outreach.steps));
    const draw = () => {
        body().innerHTML = `<div class="cmp-form">
            <div class="cmp-vars">Variables : <code>{{greeting}}</code> (Hi John / Hi there) <code>{{first_name}}</code> <code>{{company}}</code> <code>{{city}}</code> <code>{{industry}}</code> <code>{{icebreaker}}</code> (1re phrase écrite par l'IA d'après leur site) <code>{{booking_link}}</code> <code>{{sender_name}}</code> <code>{{sender_title}}</code> <code>{{sender_company}}</code><br>La signature, l'adresse postale et le lien de désinscription sont ajoutés automatiquement à chaque courriel. Les relances partent dans le même fil (Re:) quand l'objet est vide.</div>
            ${steps.map((s, i) => `<div class="cmp-step"><div class="cmp-step-h"><span>Courriel ${i + 1}${i ? '' : ' (premier contact)'}</span>${i ? `<button class="cmp-btn sm danger" data-del="${i}"><span class="material-icons">delete</span></button>` : ''}</div>
                ${i ? `<label class="cmp-field">Envoyé après (jours sans réponse)<input type="number" min="1" max="30" data-k="delayDays" data-i="${i}" value="${s.delayDays}"></label>` : ''}
                <label class="cmp-field">Objet${i ? ' <span class="cmp-hint">(vide = réponse dans le même fil)</span>' : ''}<input data-k="subject" data-i="${i}" value="${esc(s.subject)}"></label>
                <label class="cmp-field">Message<textarea rows="10" data-k="body" data-i="${i}">${esc(s.body)}</textarea></label></div>`).join('')}
            <div class="cmp-bar">${steps.length < 6 ? `<button class="cmp-btn" id="s-add"><span class="material-icons">add</span>Ajouter une relance</button>` : ''}
                <label class="cmp-days"><label><input type="checkbox" id="s-ai" ${c.outreach.aiIcebreaker ? 'checked' : ''}> Phrase d'accroche IA</label></label>
                <button class="cmp-btn primary" id="s-save" style="margin-left:auto;">Enregistrer la séquence</button></div></div>`;
        body().querySelectorAll('[data-k]').forEach(n => n.oninput = () => { steps[n.dataset.i][n.dataset.k] = n.dataset.k === 'delayDays' ? Number(n.value) : n.value; });
        body().querySelectorAll('[data-del]').forEach(b => b.onclick = () => { steps.splice(Number(b.dataset.del), 1); draw(); });
        const add = document.getElementById('s-add'); if (add) add.onclick = () => { steps.push({ delayDays: 4, subject: '', body: '{{greeting}},\n\n\n\n{{sender_name}}' }); draw(); };
        document.getElementById('s-save').onclick = busy(document.getElementById('s-save'), () => save({ outreach: { steps, aiIcebreaker: document.getElementById('s-ai').checked } }, 'Séquence enregistrée'));
    };
    draw();
}

function tabTargeting() {
    const c = state.current.campaign;
    body().innerHTML = `<div class="cmp-form">
        <div class="cmp-section">Où et qui</div>
        <div class="cmp-row"><label class="cmp-field">Villes (une par ligne)<textarea id="g-cities" rows="8" placeholder="Pittsburgh, PA">${esc(c.targeting.cities.join('\n'))}</textarea><span class="cmp-hint">Format « Ville, État ». La recherche alterne ville × secteur à chaque passage.</span></label>
        <label class="cmp-field">Secteurs (un par ligne, en anglais pour les É.-U.)<textarea id="g-ind" rows="8">${esc(c.targeting.industries.join('\n'))}</textarea></label></div>
        <div class="cmp-row3"><label class="cmp-field">Pays<select id="g-country"><option value="US" ${c.targeting.country === 'US' ? 'selected' : ''}>États-Unis</option><option value="CA" ${c.targeting.country === 'CA' ? 'selected' : ''}>Canada</option></select></label>
        <label class="cmp-field">Avis Google min.<input id="g-min" type="number" value="${c.targeting.minReviews}"><span class="cmp-hint">Écarte les très petites entreprises</span></label>
        <label class="cmp-field">Avis Google max.<input id="g-max" type="number" value="${c.targeting.maxReviews}"><span class="cmp-hint">Écarte les chaînes</span></label></div>
        <label class="cmp-days"><label><input type="checkbox" id="g-web" ${c.targeting.requireWebsite ? 'checked' : ''}> Site web obligatoire</label><label><input type="checkbox" id="q-email" ${c.qualification.requireEmail ? 'checked' : ''}> Courriel obligatoire pour être qualifié</label></label>
        <div class="cmp-section">Qualification</div>
        <div class="cmp-row"><label class="cmp-field">Signaux positifs (un par ligne)<textarea id="q-pos" rows="7">${esc(c.qualification.positiveKeywords.join('\n'))}</textarea><span class="cmp-hint">Ex. pages carrières, « we're hiring » : l'entreprise grandit.</span></label>
        <label class="cmp-field">Signaux négatifs (un par ligne)<textarea id="q-neg" rows="7">${esc(c.qualification.negativeKeywords.join('\n'))}</textarea><span class="cmp-hint">Ex. « HR department » : elle a déjà ce que le client vend.</span></label></div>
        <label class="cmp-field" style="max-width:220px;">Score minimum (0–100)<input id="q-min" type="number" min="0" max="100" value="${c.qualification.minScore}"></label>
        <div class="cmp-section">Recherche automatique</div>
        <label class="cmp-days"><label><input type="checkbox" id="h-on" ${c.hunter.enabled ? 'checked' : ''}> Chercher de nouveaux leads automatiquement</label></label>
        <div class="cmp-row3"><label class="cmp-field">Toutes les (heures)<input id="h-int" type="number" value="${c.hunter.intervalHours}"></label>
        <label class="cmp-field">Entreprises par recherche<input id="h-per" type="number" value="${c.hunter.placesPerRun}"></label>
        <label class="cmp-field">Seulement si moins de … en attente<input id="h-pool" type="number" value="${c.hunter.poolTarget}"></label></div>
        <div class="cmp-bar"><button class="cmp-btn primary" id="g-save" style="margin-left:auto;">Enregistrer</button></div></div>`;
    const v = (id) => document.getElementById(id);
    v('g-save').onclick = busy(v('g-save'), () => save({
        targeting: { cities: v('g-cities').value, industries: v('g-ind').value, country: v('g-country').value, minReviews: v('g-min').value, maxReviews: v('g-max').value, requireWebsite: v('g-web').checked },
        qualification: { positiveKeywords: v('q-pos').value, negativeKeywords: v('q-neg').value, minScore: v('q-min').value, requireEmail: v('q-email').checked },
        hunter: { enabled: v('h-on').checked, intervalHours: v('h-int').value, placesPerRun: v('h-per').value, poolTarget: v('h-pool').value }
    }));
}

async function tabSettings() {
    const { campaign: c } = state.current;
    body().innerHTML = `<p class="cmp-sub">Chargement des projets clients…</p>`;
    const projects = await loadProjects().catch(() => []);
    const proj = projects.find(p => p.id === c.projectId);
    const mailProviders = state.mailProviders || {};
    const smtp = c.sender.smtp || {};
    const weeklyRows = DAYS.map(([d, l]) => {
        const r = (c.booking.weekly[d] || [])[0] || null, r2 = (c.booking.weekly[d] || [])[1] || null;
        return `<div class="cmp-days" style="align-items:center;"><label style="min-width:70px;"><input type="checkbox" data-wd="${d}" ${r ? 'checked' : ''}> ${l}</label>
            <input type="time" data-ws="${d}" value="${r ? r[0] : '09:00'}" style="width:auto"> – <input type="time" data-we="${d}" value="${r2 ? r2[1] : r ? r[1] : '17:00'}" style="width:auto"></div>`;
    }).join('');
    body().innerHTML = `<div class="cmp-form">
        <div class="cmp-section">Client</div>
        <div class="cmp-row"><label class="cmp-field">Nom de la campagne<input id="st-name" value="${esc(c.name)}"></label><label class="cmp-field">Client<input id="st-client" value="${esc(c.clientName)}"></label></div>
        <label class="cmp-field">Projet client (portail Quasar)<select id="st-project"><option value="">—</option>${projects.map(p => `<option value="${esc(p.id)}" ${p.id === c.projectId ? 'selected' : ''}>${esc(p.name)}${p.calendarConnected ? ' · agenda ✓' : ''}</option>`).join('')}</select>
            <span class="cmp-hint">Le Google Agenda du client (portail → Agenda) et, s'il est sur Gmail, sa boîte (Messagerie client) : la campagne utilise uniquement ceux de ce projet. Autre boîte (Namecheap…) : se connecte plus bas.</span></label>
        <div class="cmp-section">Boîte courriel d'envoi du client</div>
        <label class="cmp-field">Type de boîte<select id="st-kind">
            <option value="gmail" ${c.sender.kind !== 'smtp' ? 'selected' : ''}>Gmail / Google Workspace (connectée dans Messagerie client)</option>
            ${Object.entries(mailProviders).map(([k, p]) => `<option value="smtp:${k}" ${c.sender.kind === 'smtp' && smtp.provider === k ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
        </select></label>
        <div id="st-gmail-box"><label class="cmp-field">Boîte Gmail d'envoi<select id="st-channel"><option value="">—</option>${(proj?.mailboxes || []).map(m => `<option value="${esc(m.id)}" ${m.id === c.sender.channelId ? 'selected' : ''}>${esc(m.email)}</option>`).join('')}</select>${proj && !proj.mailboxes.length ? '<span class="cmp-hint" style="color:#FCD34D">Aucune boîte Gmail connectée pour ce projet.</span>' : ''}</label></div>
        <div id="st-smtp-box" class="cmp-form" style="gap:10px;">
            <div class="cmp-row"><label class="cmp-field">Adresse courriel<input id="mb-email" type="email" autocomplete="off" value="${esc(smtp.email || '')}" placeholder="jane@cabinetrh.com"></label>
            <label class="cmp-field">Mot de passe de la boîte<input id="mb-pass" type="password" autocomplete="new-password" placeholder="${smtp.email ? '•••••••• (enregistré — laisser vide pour le garder)' : ''}"><span class="cmp-hint">Saisi par le client ou par vous. Il est chiffré et n'est jamais réaffiché.</span></label></div>
            <div id="mb-adv" class="cmp-row3"><label class="cmp-field">Serveur SMTP<input id="mb-host" value="${esc(smtp.host || '')}"></label><label class="cmp-field">Port SMTP<input id="mb-sport" type="number" value="${esc(smtp.smtpPort || '')}"></label><label class="cmp-field">Serveur IMAP · port<span style="display:flex;gap:6px;"><input id="mb-ihost" value="${esc(smtp.imapHost || '')}"><input id="mb-iport" type="number" style="width:90px" value="${esc(smtp.imapPort || '')}"></span></label></div>
            <div class="cmp-bar"><button class="cmp-btn sm" id="mb-test"><span class="material-icons">cable</span>Tester et connecter la boîte</button>
            <span class="cmp-sub" id="mb-status">${smtp.email ? (smtp.lastError ? `⚠️ ${esc(smtp.email)} : ${esc(smtp.lastError)}` : smtp.verifiedAt ? `✓ ${esc(smtp.email)} connectée le ${new Date(smtp.verifiedAt).toLocaleDateString('fr-CA')}${smtp.sentFolder ? ` · copie dans « ${esc(smtp.sentFolder)} »` : ''}` : '') : 'Pas encore connectée'}</span></div>
            <span class="cmp-hint">Les courriels partent de cette boîte (SMTP), une copie va dans ses Éléments envoyés, et les réponses sont lues dans sa boîte de réception (IMAP) toutes les 2 minutes.</span>
        </div>
        <div class="cmp-section">Expéditeur (affiché dans chaque courriel)</div>
        <div class="cmp-row3"><label class="cmp-field">Nom<input id="st-from" value="${esc(c.sender.fromName)}"></label><label class="cmp-field">Titre<input id="st-title" value="${esc(c.sender.title)}"></label><label class="cmp-field">Entreprise<input id="st-company" value="${esc(c.sender.company)}"></label></div>
        <label class="cmp-field">Adresse postale <span class="cmp-hint">(obligatoire : CAN-SPAM aux É.-U., LCAP au Canada)</span><input id="st-addr" value="${esc(c.sender.postalAddress)}"></label>
        <label class="cmp-field">Ligne de signature en plus (optionnel)<input id="st-sig" value="${esc(c.sender.signatureExtra)}" placeholder="SHRM-CP · (724) 555-0100 · fivefoldhr.com"></label>
        <div class="cmp-section">Envoi</div>
        <div class="cmp-row3"><label class="cmp-field">Mode<select id="st-mode"><option value="manual" ${c.outreach.mode === 'manual' ? 'selected' : ''}>Manuel (j'approuve chaque prospect)</option><option value="auto" ${c.outreach.mode === 'auto' ? 'selected' : ''}>Automatique (qualifiés = approuvés)</option></select></label>
        <label class="cmp-field">Courriels / jour max.<input id="st-cap" type="number" value="${c.outreach.dailyCap}"><span class="cmp-hint">Boîte neuve : commencer à 10–20</span></label>
        <label class="cmp-field">Fuseau horaire<select id="st-tz">${TZS.map(z => `<option ${z === c.outreach.timeZone ? 'selected' : ''}>${z}</option>`).join('')}</select></label></div>
        <div class="cmp-row3"><label class="cmp-field">Début<input id="st-ws" type="time" value="${c.outreach.window.start}"></label><label class="cmp-field">Fin<input id="st-we" type="time" value="${c.outreach.window.end}"></label>
        <div class="cmp-field">Jours<div class="cmp-days">${DAYS.map(([d, l]) => `<label><input type="checkbox" data-od="${d}" ${c.outreach.window.days.includes(Number(d)) ? 'checked' : ''}>${l}</label>`).join('')}</div></div></div>
        <div class="cmp-section">Réservation des appels découverte</div>
        <div class="cmp-row3"><label class="cmp-field">Type<select id="st-bmode"><option value="calendar" ${c.booking.mode === 'calendar' && c.booking.calendarSource !== 'quasar' ? 'selected' : ''}>Page Quasar → Google Agenda du client</option><option value="calendar-quasar" ${c.booking.mode === 'calendar' && c.booking.calendarSource === 'quasar' ? 'selected' : ''}>Page Quasar → mon agenda Quasar</option><option value="external" ${c.booking.mode === 'external' ? 'selected' : ''}>Lien externe (Calendly…)</option></select></label>
        <label class="cmp-field">Adresse de la page<input id="st-slug" value="${esc(c.slug)}"><span class="cmp-hint">solutionsquasar.ca/book/…</span></label>
        <label class="cmp-field">Lien externe<input id="st-ext" value="${esc(c.booking.externalUrl)}" placeholder="https://calendly.com/…"></label></div>
        <div class="cmp-row3"><label class="cmp-field">Titre<input id="st-btitle" value="${esc(c.booking.title)}"></label><label class="cmp-field">Durée (min)<input id="st-dur" type="number" value="${c.booking.durationMin}"></label>
        <label class="cmp-field">Lieu<select id="st-loc"><option value="meet" ${c.booking.location === 'meet' ? 'selected' : ''}>Google Meet</option><option value="phone" ${c.booking.location === 'phone' ? 'selected' : ''}>Téléphone</option></select></label></div>
        <label class="cmp-field">Description sur la page<textarea id="st-bdesc" rows="2">${esc(c.booking.description)}</textarea></label>
        <div class="cmp-row3"><label class="cmp-field">Fuseau du client<select id="st-btz">${TZS.map(z => `<option ${z === c.booking.timeZone ? 'selected' : ''}>${z}</option>`).join('')}</select></label>
        <label class="cmp-field">Préavis min. (h)<input id="st-notice" type="number" value="${c.booking.minNoticeHours}"></label><label class="cmp-field">RDV max. / jour<input id="st-maxday" type="number" value="${c.booking.maxPerDay}"></label></div>
        <div class="cmp-field">Disponibilités du client<div style="display:grid;gap:6px;">${weeklyRows}</div><span class="cmp-hint">Les moments occupés dans son Google Agenda sont retirés automatiquement.</span></div>
        <div class="cmp-section">Pont vers l'ERP du client (optionnel)</div>
        <label class="cmp-days"><label><input type="checkbox" id="st-bron" ${c.bridge.enabled ? 'checked' : ''}> Envoyer les RDV et les réponses à un webhook</label></label>
        <label class="cmp-field">URL du webhook (https)<input id="st-hook" value="${esc(c.bridge.webhookUrl)}" placeholder="https://erp.client.com/api/quasar-webhook"><span class="cmp-hint">Signature HMAC-SHA256 dans X-Quasar-Signature (sha256=hex de « timestamp.body »), timestamp dans X-Quasar-Timestamp.</span></label>
        <div class="cmp-bar"><button class="cmp-btn sm" id="st-secret"><span class="material-icons">key</span>Voir le secret</button><button class="cmp-btn sm" id="st-hooktest"><span class="material-icons">bolt</span>Tester le webhook</button></div>
        <div class="cmp-section">Notifications</div>
        <div class="cmp-row"><label class="cmp-field">Courriel du client<input id="st-ncl" type="email" value="${esc(c.notify.clientEmail)}"></label><label class="cmp-field">Courriel de l'équipe Quasar<input id="st-nteam" type="email" value="${esc(c.notify.teamEmail)}"></label></div>
        <div class="cmp-bar"><button class="cmp-btn danger sm" id="st-archive">Archiver la campagne</button><button class="cmp-btn primary" id="st-save" style="margin-left:auto;">Enregistrer</button></div></div>`;
    const v = (id) => document.getElementById(id);
    v('st-project').onchange = () => {
        const p = projects.find(x => x.id === v('st-project').value);
        v('st-channel').innerHTML = `<option value="">—</option>${(p?.mailboxes || []).map(m => `<option value="${esc(m.id)}">${esc(m.email)}</option>`).join('')}`;
    };
    // Mailbox type: Gmail (Messagerie client) or SMTP/IMAP (Namecheap Private Email…)
    const syncKind = (fill) => {
        const [kind, prov] = v('st-kind').value.split(':');
        v('st-gmail-box').style.display = kind === 'smtp' ? 'none' : '';
        v('st-smtp-box').style.display = kind === 'smtp' ? '' : 'none';
        if (kind !== 'smtp') return;
        const p = mailProviders[prov] || {};
        if (fill) { v('mb-host').value = p.host || ''; v('mb-sport').value = p.smtpPort || ''; v('mb-ihost').value = p.imapHost || ''; v('mb-iport').value = p.imapPort || ''; }
        v('mb-adv').style.display = prov === 'other' || !p.host ? '' : 'none'; // known hosts: nothing to type
    };
    v('st-kind').onchange = () => syncKind(true);
    syncKind(!smtp.host);
    v('mb-test').onclick = busy(v('mb-test'), async () => {
        const prov = v('st-kind').value.split(':')[1];
        state.current = await api(`/c/${c.id}/mailbox`, { method: 'POST', body: { provider: prov, email: v('mb-email').value, password: v('mb-pass').value, host: v('mb-host').value, smtpPort: v('mb-sport').value, imapHost: v('mb-ihost').value, imapPort: v('mb-iport').value } });
        v('mb-pass').value = '';
        toast('Boîte connectée : envoi et lecture OK');
        renderDetail();
    });
    v('st-save').onclick = busy(v('st-save'), () => {
        const weekly = {};
        body().querySelectorAll('[data-wd]').forEach(cb => { const d = cb.dataset.wd; if (cb.checked) weekly[d] = [[body().querySelector(`[data-ws="${d}"]`).value, body().querySelector(`[data-we="${d}"]`).value]]; });
        const days = [...body().querySelectorAll('[data-od]')].filter(x => x.checked).map(x => Number(x.dataset.od));
        return save({
            name: v('st-name').value, clientName: v('st-client').value, projectId: v('st-project').value || null, slug: v('st-slug').value,
            sender: { kind: v('st-kind').value.startsWith('smtp') ? 'smtp' : 'gmail', channelId: v('st-channel').value || null, fromName: v('st-from').value, title: v('st-title').value, company: v('st-company').value, postalAddress: v('st-addr').value, signatureExtra: v('st-sig').value },
            outreach: { mode: v('st-mode').value, dailyCap: v('st-cap').value, timeZone: v('st-tz').value, window: { start: v('st-ws').value, end: v('st-we').value, days } },
            booking: { mode: v('st-bmode').value === 'calendar-quasar' ? 'calendar' : v('st-bmode').value, calendarSource: v('st-bmode').value === 'calendar-quasar' ? 'quasar' : 'client', externalUrl: v('st-ext').value, title: v('st-btitle').value, durationMin: v('st-dur').value, location: v('st-loc').value, description: v('st-bdesc').value, timeZone: v('st-btz').value, minNoticeHours: v('st-notice').value, maxPerDay: v('st-maxday').value, weekly, hostName: v('st-from').value },
            bridge: { enabled: v('st-bron').checked, webhookUrl: v('st-hook').value },
            notify: { clientEmail: v('st-ncl').value, teamEmail: v('st-nteam').value }
        });
    });
    v('st-secret').onclick = busy(v('st-secret'), async () => {
        const { secret } = await api(`/c/${c.id}/bridge/secret`, { method: 'POST', body: {} });
        const bg = modal(`<h2 style="margin:0 0 10px;color:#fff;font-size:1.05rem;">Secret du webhook</h2><p class="cmp-sub">À donner au développeur de l'ERP du client pour vérifier la signature. Ne le partagez pas ailleurs.</p><div class="cmp-pre" style="margin:10px 0;">${esc(secret)}</div><div class="cmp-bar" style="justify-content:flex-end;"><button class="cmp-btn danger" id="sec-rot">Générer un nouveau secret</button><button class="cmp-btn" data-close>Fermer</button></div>`);
        bg.querySelector('#sec-rot').onclick = busy(bg.querySelector('#sec-rot'), async () => { const r = await api(`/c/${c.id}/bridge/secret`, { method: 'POST', body: { rotate: true } }); bg.querySelector('.cmp-pre').textContent = r.secret; toast('Nouveau secret généré'); });
    });
    v('st-hooktest').onclick = busy(v('st-hooktest'), async () => { const r = await api(`/c/${c.id}/bridge/test`, { method: 'POST', body: {} }); toast(r.skipped ? 'Activez le pont et enregistrez d\'abord' : r.ok ? `Webhook OK (HTTP ${r.status})` : `Échec : ${r.error}`, r.ok ? 'success' : 'warning'); });
    v('st-archive').onclick = async () => {
        if (!(await erpConfirm('Archiver cette campagne ? Elle s\'arrête et disparaît du portail du client.'))) return;
        try { await api(`/c/${c.id}/status`, { method: 'POST', body: { status: 'archived' } }); toast('Campagne archivée'); location.hash = '#campaigns'; renderList(); } catch (e) { toast(e.message, 'error'); }
    };
}

async function tabMeetings() {
    const c = state.current.campaign;
    body().innerHTML = `<p class="cmp-sub">Chargement…</p>`;
    try {
        const { meetings } = await api(`/c/${c.id}/meetings`);
        const tz = c.booking.timeZone;
        body().innerHTML = meetings.length ? `<div class="cmp-list">${meetings.map(m => `<div class="cmp-p"><div><h4>${esc(m.company || m.name)} <span class="cmp-pill ${m.status === 'confirmed' ? 'green' : 'muted'}">${m.status === 'confirmed' ? 'Confirmé' : 'Annulé'}</span></h4>
            <div class="meta"><span>${esc(new Date(m.start).toLocaleString('fr-CA', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))} (${esc(tz)})</span><span>${esc(m.name)}</span><span>${esc(m.email)}</span>${m.phone ? `<span>${esc(m.phone)}</span>` : ''}</div></div>
            <div class="acts">${m.meetLink ? `<a class="cmp-btn sm" href="${esc(m.meetLink)}" target="_blank" rel="noopener">Meet</a>` : ''}</div>${m.message ? `<div class="note">${esc(m.message)}</div>` : ''}</div>`).join('')}</div>`
            : `<p class="cmp-sub">Aucun appel réservé pour l'instant.</p>`;
    } catch (e) { body().innerHTML = `<p class="cmp-missing">${esc(e.message)}</p>`; }
}

async function tabActivity() {
    const c = state.current.campaign;
    const LBL = { hunt: '🔎 Recherche', email_sent: '✉️ Envoyé', reply: '💬 Réponse', bounce: '⚠️ Rebond', unsubscribe: '🚫 Désinscription', meeting_booked: '📅 RDV réservé', send_error: '❌ Erreur d\'envoi', bridge_sent: '🔗 Webhook', bridge_error: '❌ Webhook', status: '⚙️ Statut', created: '✨ Créée', booking_click: '👆 Clic réservation' };
    body().innerHTML = `<p class="cmp-sub">Chargement…</p>`;
    try {
        const { events } = await api(`/c/${c.id}/events`);
        body().innerHTML = events.length ? `<div class="cmp-card">${events.map(e => `<div class="cmp-ev"><time>${esc(new Date(e.at).toLocaleString('fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</time><div><strong>${LBL[e.type] || esc(e.type)}</strong> ${esc(e.company || e.query || e.status || e.event || '')}${e.subject ? ` — ${esc(e.subject)}` : ''}${e.added != null ? ` → ${e.added} ajoutés` : ''}${e.error ? ` — ${esc(e.error)}` : ''}${e.snippet ? `<div class="cmp-sub">${esc(e.snippet)}</div>` : ''}</div></div>`).join('')}</div>` : `<p class="cmp-sub">Aucune activité.</p>`;
    } catch (e) { body().innerHTML = `<p class="cmp-missing">${esc(e.message)}</p>`; }
}

window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith('#campaigns')) return;
    const id = new URLSearchParams((location.hash.split('?')[1] || '')).get('id');
    if (id && state.current?.campaign?.id !== id) openCampaign(id);
    if (!id && state.current) { state.current = null; renderList(); }
});
