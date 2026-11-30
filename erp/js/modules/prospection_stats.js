/**
 * Module Statistiques de Prospection Quasar (#prospection-stats)
 * + Aperçu KPI configurable pour le Tableau de bord (#dashboard).
 * Lazy-load Chart.js v4 pour zéro impact sur les autres pages de l'ERP.
 */
import { auth } from '../firebase-config.js';
import { erpConfirm } from '../services/uiService.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, type = 'success') => (window.showToast ? window.showToast(m, type) : console.log('[ProspectionStats]', m));
const fmtNum = (n) => Number(n || 0).toLocaleString('fr-CA');

const METRIC_CATALOG = {
    sms_sent: { label: 'SMS envoyés (Total)', color: '#38BDF8', unit: '' },
    sms_telnyx: { label: 'SMS Telnyx (USA)', color: '#0EA5E9', unit: '' },
    sms_twilio: { label: 'SMS Twilio (Canada)', color: '#F59E0B', unit: '' },
    emails_sent: { label: 'Courriels envoyés', color: '#A78BFA', unit: '' },
    sms_forecast: { label: 'SMS prévus (Forecast)', color: '#22D3EE', unit: '', forecast: true },
    emails_forecast: { label: 'Courriels prévus (Forecast)', color: '#C084FC', unit: '', forecast: true },
    leads_hunted: { label: 'Leads chassés', color: '#94A3B8', unit: '' },
    replies: { label: 'Réponses', color: '#4ADE80', unit: '' },
    opt_outs: { label: 'STOP / Désinscriptions', color: '#F87171', unit: '' },
    meetings: { label: 'RDV fixés', color: '#10B981', unit: '' },
    sms_failed: { label: 'Échecs SMS', color: '#FB7185', unit: '' },
    sms_cost_usd: { label: 'Coût SMS estimé ($ USD)', color: '#EAB308', unit: '$' },
    sms_by_provider: { label: 'Répartition Telnyx vs Twilio vs Courriel', color: '#38BDF8', pieOnly: true }
};

export const DASHBOARD_KPI_OPTIONS = [
    { key: 'sms_sent', label: 'SMS envoyés', sub: (d) => `USA ${fmtNum(d.totals.sms_telnyx)} · CA ${fmtNum(d.totals.sms_twilio)}`, val: (d) => fmtNum(d.totals.sms_sent), color: '#38BDF8' },
    { key: 'sms_forecast_7d', label: 'SMS prévus (7j)', sub: (d) => `Auj. ${fmtNum(d.totals.sms_forecast_today)} · Dem. ${fmtNum(d.totals.sms_forecast_tomorrow)}`, val: (d) => fmtNum(d.totals.sms_forecast_7d), color: '#22D3EE' },
    { key: 'sms_forecast_today', label: 'SMS prévus aujourd\'hui', sub: (d) => `Cap USA ${fmtNum(d.poolStats?.usGlobalDailyCap || 1000)}/j`, val: (d) => fmtNum(d.totals.sms_forecast_today), color: '#22D3EE' },
    { key: 'emails_sent', label: 'Courriels envoyés', sub: (d) => d.totals.emails_failed ? `${d.totals.emails_failed} échec(s)` : 'Séquences courriel', val: (d) => fmtNum(d.totals.emails_sent), color: '#A78BFA' },
    { key: 'emails_forecast_7d', label: 'Courriels prévus (7j)', sub: () => 'Étapes programmées', val: (d) => fmtNum(d.totals.emails_forecast_7d), color: '#C084FC' },
    { key: 'replies', label: 'Réponses', sub: (d) => `Taux : ${d.rates.replyRate} %`, val: (d) => fmtNum(d.totals.replies), color: '#4ADE80' },
    { key: 'reply_rate', label: 'Taux de réponse', sub: (d) => `${fmtNum(d.totals.replies)} / ${fmtNum(d.totals.prospects_contacted)}`, val: (d) => `${d.rates.replyRate} %`, color: '#4ADE80' },
    { key: 'stop_rate', label: 'Taux de STOP', sub: (d) => `${fmtNum(d.totals.opt_outs)} opt-out`, val: (d) => `${d.rates.stopRate} %`, color: (d) => d.rates.stopRate > 4 ? '#F87171' : d.rates.stopRate > 2.5 ? '#F59E0B' : '#4ADE80' },
    { key: 'meetings', label: 'RDV fixés', sub: (d) => `Conv. ${d.rates.meetingRate} %`, val: (d) => fmtNum(d.totals.meetings), color: '#10B981' },
    { key: 'sms_cost_usd', label: 'Coût SMS estimé', sub: (d) => `${d.rates.avgSegments} seg./SMS · ${d.rates.gsm7Pct}% GSM-7`, val: (d) => `$${d.totals.sms_cost_usd}`, color: '#EAB308' },
    { key: 'sms_telnyx', label: 'SMS Telnyx USA', sub: (d) => `T-Mobile auj. ${fmtNum(d.poolStats?.byCarrier?.tmobile || 0)}`, val: (d) => fmtNum(d.totals.sms_telnyx), color: '#0EA5E9' },
    { key: 'sms_twilio', label: 'SMS Twilio Canada', sub: () => 'Canada', val: (d) => fmtNum(d.totals.sms_twilio), color: '#F59E0B' },
    { key: 'leads_hunted', label: 'Leads chassés', sub: (d) => `${fmtNum(d.totals.leads_mobile)} mobiles · ${fmtNum(d.totals.leads_landline)} fixes`, val: (d) => fmtNum(d.totals.leads_hunted), color: '#CBD5E1' }
];

let chartJsPromise = null;
function ensureChartJs() {
    if (window.Chart) return Promise.resolve(window.Chart);
    if (!chartJsPromise) {
        chartJsPromise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js';
            s.onload = () => resolve(window.Chart);
            s.onerror = () => reject(new Error('Impossible de charger Chart.js'));
            document.head.appendChild(s);
        });
    }
    return chartJsPromise;
}

async function api(path, opts = {}) {
    const token = await (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(localStorage.getItem('authToken')));
    const r = await fetch(`${API_BASE}/api/prospection${path}`, {
        method: opts.method || 'GET',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(opts.body ? { body: JSON.stringify(opts.body) } : {})
    });
    const d = await r.json().catch(() => ({ success: false, error: `HTTP ${r.status}` }));
    if (!d.success) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
}

function dateRangeForPreset(preset) {
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    if (preset === 'today') return { from: to, to };
    if (preset === 'this_month') return { from: `${to.slice(0, 8)}01`, to };
    if (preset === 'last_month') {
        const d0 = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const d1 = new Date(now.getFullYear(), now.getMonth(), 0);
        return { from: d0.toISOString().slice(0, 10), to: d1.toISOString().slice(0, 10) };
    }
    const days = preset === '7d' ? 7 : preset === '14d' ? 14 : preset === '90d' ? 90 : 30;
    const from = new Date(now.getTime() - (days - 1) * 86400000).toISOString().slice(0, 10);
    return { from, to };
}

function injectStatsStyles() {
    if (document.getElementById('pstat-styles')) return;
    const s = document.createElement('style');
    s.id = 'pstat-styles';
    s.textContent = `
    .ps { max-width:1280px; margin:0 auto; display:flex; flex-direction:column; gap:18px; }
    #ps-content { display:flex; flex-direction:column; gap:20px; position:relative; transition:opacity .18s ease; }
    #ps-content.is-loading { opacity:.48; pointer-events:none; }
    .ps-loading-banner { display:none; align-items:center; gap:10px; padding:10px 14px; border-radius:11px; background:rgba(223,165,58,.12); border:1px solid rgba(223,165,58,.38); color:var(--gold); font-size:.82rem; font-weight:600; }
    .ps-loading-banner.show { display:flex; }
    .ps-spin { width:15px; height:15px; border:2px solid rgba(223,165,58,.28); border-top-color:var(--gold); border-radius:50%; animation:psSpin .7s linear infinite; flex-shrink:0; }
    @keyframes psSpin { to { transform:rotate(360deg); } }
    .ps-top { display:flex; justify-content:space-between; align-items:flex-end; gap:12px; flex-wrap:wrap; padding-bottom:12px; border-bottom:1px solid rgba(255,255,255,.07); }
    .ps-top h1 { margin:0; font-size:1.45rem; font-weight:750; color:var(--gold); letter-spacing:-.02em; }
    .ps-sub { margin:3px 0 0; font-size:.83rem; color:var(--text-muted); }
    .ps-bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .ps-btn { display:inline-flex; align-items:center; gap:6px; height:36px; padding:0 13px; border-radius:9px; border:1px solid rgba(255,255,255,.11); background:#141820; color:var(--text-main); font:600 .8rem/1 inherit; cursor:pointer; white-space:nowrap; text-decoration:none; transition:border-color .15s, background .15s; }
    .ps-btn:hover { border-color:rgba(223,165,58,.5); background:#1A1F2A; }
    .ps-btn.primary { background:var(--gold); color:#0A0C10; border-color:var(--gold); }
    .ps-btn.sm { height:30px; padding:0 10px; font-size:.75rem; border-radius:7px; }
    .ps-btn.danger { color:#F87171; border-color:rgba(239,68,68,.32); }
    .ps-btn.ai { background:linear-gradient(135deg, rgba(168,85,247,.22), rgba(223,165,58,.22)); border-color:rgba(192,132,252,.45); color:#F8FAFC; position:relative; }
    .ps-btn.ai:hover { border-color:var(--gold); background:linear-gradient(135deg, rgba(168,85,247,.32), rgba(223,165,58,.32)); }
    .ps-dot { width:8px; height:8px; border-radius:50%; background:#F87171; box-shadow:0 0 0 3px rgba(248,113,113,.22); display:inline-block; }
    .ps-modal.ai-modal { max-width:900px; padding:0; display:flex; flex-direction:column; overflow:hidden; }
    .ai-head { padding:16px 20px; border-bottom:1px solid rgba(255,255,255,.08); display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; background:#0F131A; }
    .ai-scroll { padding:18px 20px; overflow:auto; flex:1; display:flex; flex-direction:column; gap:14px; }
    .ai-score-row { display:grid; grid-template-columns:130px 1fr; gap:16px; align-items:center; background:#0E1219; border:1px solid rgba(255,255,255,.08); border-radius:14px; padding:16px; }
    .ai-score-box { text-align:center; padding:10px; border-radius:12px; background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.07); }
    .ai-score-num { font-size:2rem; font-weight:850; line-height:1; }
    .ai-rec { background:#0F131A; border:1px solid rgba(255,255,255,.08); border-radius:12px; padding:14px 16px; display:flex; flex-direction:column; gap:8px; }
    .ai-rec-h { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
    .ai-prio { font-size:.7rem; font-weight:800; padding:3px 7px; border-radius:6px; letter-spacing:.03em; }
    .ai-prio.P0 { background:rgba(248,113,113,.18); color:#FCA5A5; border:1px solid rgba(248,113,113,.35); }
    .ai-prio.P1 { background:rgba(251,191,36,.16); color:#FDE68A; border:1px solid rgba(251,191,36,.35); }
    .ai-prio.P2 { background:rgba(56,189,248,.16); color:#7DD3FC; border:1px solid rgba(56,189,248,.35); }
    .ai-cat { font-size:.7rem; font-weight:600; padding:3px 8px; border-radius:6px; background:rgba(255,255,255,.05); color:#CBD5E1; }
    .ai-diff { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:4px; }
    .ai-diff-box { background:#090C11; border:1px solid rgba(255,255,255,.07); border-radius:8px; padding:9px 11px; font-size:.78rem; color:#CBD5E1; white-space:pre-wrap; }
    .ai-diff-box.after { border-color:rgba(74,222,128,.3); background:rgba(16,185,129,.06); color:#ECFDF5; }
    .ai-applied { display:inline-flex; align-items:center; gap:5px; font-size:.76rem; font-weight:700; color:#4ADE80; padding:5px 10px; border-radius:7px; background:rgba(74,222,128,.12); border:1px solid rgba(74,222,128,.3); }
    .ai-chat { border-top:1px solid rgba(255,255,255,.08); background:#0D1017; padding:12px 20px; display:flex; flex-direction:column; gap:8px; }
    .ai-chat-log { max-height:190px; overflow:auto; display:flex; flex-direction:column; gap:7px; }
    .ai-msg { padding:8px 11px; border-radius:10px; font-size:.8rem; line-height:1.45; white-space:pre-wrap; max-width:90%; }
    .ai-msg.user { align-self:flex-end; background:rgba(223,165,58,.18); border:1px solid rgba(223,165,58,.35); color:#FEF3C7; }
    .ai-msg.assistant { align-self:flex-start; background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.08); color:#E2E8F0; }
    @media (max-width: 720px) { .ai-score-row, .ai-diff { grid-template-columns:1fr; } }
    .ps-filters { background:#12161E; border:1px solid rgba(255,255,255,.07); border-radius:14px; padding:12px 14px; display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; }
    .ps-presets { display:flex; gap:5px; flex-wrap:wrap; }
    .ps-chip { border:1px solid rgba(255,255,255,.09); background:transparent; color:#94A3B8; border-radius:7px; padding:5px 10px; font:600 .75rem/1 inherit; cursor:pointer; }
    .ps-chip.on { background:rgba(223,165,58,.15); border-color:rgba(223,165,58,.45); color:var(--gold); }
    .ps-input { background:#0B0E14; border:1px solid rgba(255,255,255,.1); border-radius:8px; color:#E2E8F0; padding:6px 9px; font:500 .8rem inherit; }
    .ps-kpis { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:12px; }
    .ps-kpi { background:#13171F; border:1px solid rgba(255,255,255,.07); border-radius:14px; padding:14px 16px; }
    .ps-kpi small { display:block; font-size:.73rem; font-weight:600; color:#94A3B8; text-transform:uppercase; letter-spacing:.04em; }
    .ps-kpi b { display:block; font-size:1.55rem; font-weight:800; margin:6px 0 3px; letter-spacing:-.02em; }
    .ps-kpi span { font-size:.75rem; color:#64748B; }
    .ps-grid2 { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:14px; }
    .ps-card { background:#13171F; border:1px solid rgba(255,255,255,.07); border-radius:14px; padding:16px 18px; min-width:0; }
    .ps-card-h { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px; flex-wrap:wrap; }
    .ps-card-h h3 { margin:0; font-size:.96rem; font-weight:700; color:#F8FAFC; }
    .ps-chart-wrap { position:relative; height:270px; width:100%; }
    .ps-table { width:100%; border-collapse:collapse; font-size:.8rem; }
    .ps-table th { text-align:left; font-size:.7rem; text-transform:uppercase; letter-spacing:.04em; color:#64748B; padding:8px; border-bottom:1px solid rgba(255,255,255,.08); }
    .ps-table td { padding:9px 8px; border-bottom:1px solid rgba(255,255,255,.05); color:#CBD5E1; }
    .ps-funnel { display:grid; gap:8px; }
    .ps-frow { display:grid; grid-template-columns:150px 1fr 90px; gap:10px; align-items:center; font-size:.8rem; }
    .ps-fbar-bg { height:22px; background:rgba(255,255,255,.04); border-radius:6px; overflow:hidden; }
    .ps-fbar { height:100%; border-radius:6px; transition:width .35s ease; }
    .ps-modal-bg { position:fixed; inset:0; background:rgba(5,7,11,.76); backdrop-filter:blur(5px); z-index:2200; display:flex; align-items:center; justify-content:center; padding:16px; }
    .ps-modal { background:#13171F; border:1px solid rgba(255,255,255,.12); border-radius:16px; width:100%; max-width:560px; max-height:90vh; overflow:auto; padding:20px; }
    .ps-field { display:grid; gap:5px; font-size:.78rem; color:#94A3B8; font-weight:600; margin-bottom:12px; }
    .ps-checks { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
    .ps-checks label { display:flex; align-items:center; gap:7px; padding:7px 9px; border-radius:8px; background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.07); font-size:.78rem; color:#E2E8F0; cursor:pointer; font-weight:500; }
    @media (max-width: 1080px) { .ps-kpis { grid-template-columns:repeat(2, minmax(0, 1fr)); } .ps-grid2 { grid-template-columns:1fr; } }
    @media (max-width: 600px) { .ps-checks { grid-template-columns:1fr; } .ps-frow { grid-template-columns:110px 1fr 70px; } }
    `;
    document.head.appendChild(s);
}

// ---------------- FULL DEDICATED PAGE (#prospection-stats) ----------------

const initialRange = dateRangeForPreset('30d');
let psState = {
    preset: '30d',
    from: initialRange.from,
    to: initialRange.to,
    granularity: 'day',
    country: 'ALL',
    channel: 'ALL',
    sequenceId: 'ALL',
    forecastDays: 14,
    data: null,
    customCharts: [],
    chartInstances: []
};

function destroyCharts() {
    psState.chartInstances.forEach(ch => { try { ch.destroy(); } catch (_) {} });
    psState.chartInstances = [];
}

export async function initProspectionStats() {
    injectStatsStyles();
    const root = document.getElementById('view-prospection-stats');
    if (!root) return;

    root.innerHTML = `<div class="ps">
        <div class="ps-top">
            <div>
                <h1>Statistiques de Prospection Quasar</h1>
                <p class="ps-sub">Suivi complet des SMS (Telnyx USA / Twilio CA), courriels, prévisions d'envois, entonnoir et graphiques personnalisés.</p>
            </div>
            <div class="ps-bar">
                <button type="button" class="ps-btn" id="ps-refresh">↻ Actualiser</button>
                <button type="button" class="ps-btn" id="ps-csv">⬇ Exporter CSV</button>
                <button type="button" class="ps-btn ai" id="ps-ai-btn">✨ IA Analyste<span class="ps-dot" id="ps-ai-dot" style="display:none;" title="Taux de STOP élevé"></span></button>
                <button type="button" class="ps-btn primary" id="ps-new-chart">+ Nouveau graphique</button>
            </div>
        </div>
        <div class="ps-filters">
            <div class="ps-presets" id="ps-presets">
                ${[['today', 'Auj.'], ['7d', '7j'], ['14d', '14j'], ['30d', '30j'], ['90d', '90j'], ['this_month', 'Ce mois'], ['last_month', 'Mois dernier']].map(([k, l]) => `<button type="button" class="ps-chip ${psState.preset === k ? 'on' : ''}" data-preset="${k}">${l}</button>`).join('')}
            </div>
            <div class="ps-bar">
                <input type="date" class="ps-input" id="ps-from" value="${psState.from}">
                <span style="color:#64748B;font-size:.8rem;">→</span>
                <input type="date" class="ps-input" id="ps-to" value="${psState.to}">
                <select class="ps-input" id="ps-gran">
                    <option value="day" ${psState.granularity === 'day' ? 'selected' : ''}>Par jour</option>
                    <option value="week" ${psState.granularity === 'week' ? 'selected' : ''}>Par semaine</option>
                    <option value="month" ${psState.granularity === 'month' ? 'selected' : ''}>Par mois</option>
                </select>
                <select class="ps-input" id="ps-country">
                    <option value="ALL" ${psState.country === 'ALL' ? 'selected' : ''}>Tous pays</option>
                    <option value="US" ${psState.country === 'US' ? 'selected' : ''}>🇺🇸 USA</option>
                    <option value="CA" ${psState.country === 'CA' ? 'selected' : ''}>🇨🇦 Canada</option>
                </select>
                <select class="ps-input" id="ps-channel">
                    <option value="ALL" ${psState.channel === 'ALL' ? 'selected' : ''}>SMS + Courriels</option>
                    <option value="sms" ${psState.channel === 'sms' ? 'selected' : ''}>💬 SMS seul</option>
                    <option value="email" ${psState.channel === 'email' ? 'selected' : ''}>✉️ Courriels seul</option>
                </select>
                <select class="ps-input" id="ps-seq"><option value="ALL">Toutes séquences</option></select>
            </div>
        </div>
        <div class="ps-loading-banner" id="ps-loading-banner" role="status" aria-live="polite">
            <span class="ps-spin"></span>
            <span id="ps-loading-text">Chargement des données de prospection…</span>
        </div>
        <div id="ps-content"><div class="ps-card"><p class="ps-sub">Chargement des statistiques de prospection…</p></div></div>
    </div>`;

    root.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
        psState.preset = b.dataset.preset;
        const r = dateRangeForPreset(psState.preset);
        psState.from = r.from; psState.to = r.to;
        document.getElementById('ps-from').value = r.from;
        document.getElementById('ps-to').value = r.to;
        root.querySelectorAll('[data-preset]').forEach(x => x.classList.toggle('on', x.dataset.preset === psState.preset));
        loadAndRenderStats();
    });
    const onFilterChange = () => {
        psState.preset = 'custom';
        psState.from = document.getElementById('ps-from').value;
        psState.to = document.getElementById('ps-to').value;
        psState.granularity = document.getElementById('ps-gran').value;
        psState.country = document.getElementById('ps-country').value;
        psState.channel = document.getElementById('ps-channel').value;
        psState.sequenceId = document.getElementById('ps-seq').value;
        root.querySelectorAll('[data-preset]').forEach(x => x.classList.remove('on'));
        loadAndRenderStats();
    };
    ['ps-from', 'ps-to', 'ps-gran', 'ps-country', 'ps-channel', 'ps-seq'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.onchange = onFilterChange;
    });
    document.getElementById('ps-refresh').onclick = () => loadAndRenderStats(true);
    document.getElementById('ps-csv').onclick = exportStatsCsv;
    document.getElementById('ps-ai-btn').onclick = () => openAiAnalystModal();
    document.getElementById('ps-new-chart').onclick = () => openChartBuilderModal(null);

    await loadAndRenderStats();
}

let psLoadSeq = 0;

function setStatsLoading(isLoading, label = '') {
    const content = document.getElementById('ps-content');
    const banner = document.getElementById('ps-loading-banner');
    const txt = document.getElementById('ps-loading-text');
    const refreshBtn = document.getElementById('ps-refresh');
    if (content) content.classList.toggle('is-loading', isLoading);
    if (banner) banner.classList.toggle('show', isLoading);
    if (txt && label) txt.textContent = label;
    if (refreshBtn) {
        refreshBtn.disabled = isLoading;
        refreshBtn.textContent = isLoading ? '⏳ Chargement…' : '↻ Actualiser';
    }
}

async function loadAndRenderStats(forceRefresh = false) {
    const content = document.getElementById('ps-content');
    if (!content) return;
    const reqId = ++psLoadSeq;
    setStatsLoading(true, `Chargement des données (${psState.from} → ${psState.to})…`);
    try {
        const qs = new URLSearchParams({
            from: psState.from, to: psState.to, granularity: psState.granularity,
            country: psState.country, channel: psState.channel, sequenceId: psState.sequenceId,
            forecastDays: String(psState.forecastDays), ...(forceRefresh ? { refresh: '1' } : {})
        });
        const [stats, chartsRes] = await Promise.all([
            api(`/stats?${qs.toString()}`),
            api('/charts').catch(() => ({ charts: [] }))
        ]);
        if (reqId !== psLoadSeq) return;
        psState.data = stats;
        psState.customCharts = chartsRes.charts || [];

        const seqSel = document.getElementById('ps-seq');
        if (seqSel && stats.sequencesList?.length) {
            const cur = psState.sequenceId;
            seqSel.innerHTML = `<option value="ALL">Toutes séquences</option>` + stats.sequencesList.map(s => `<option value="${esc(s.id)}" ${s.id === cur ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
        }
        await renderStatsBody();
    } catch (e) {
        if (reqId !== psLoadSeq) return;
        content.innerHTML = `<div class="ps-card" style="color:#FCA5A5;">Erreur de chargement : ${esc(e.message)}</div>`;
    } finally {
        if (reqId === psLoadSeq) setStatsLoading(false);
    }
}

async function renderStatsBody() {
    const content = document.getElementById('ps-content');
    const d = psState.data;
    if (!content || !d) return;
    destroyCharts();

    const t = d.totals, r = d.rates;
    const aiDot = document.getElementById('ps-ai-dot');
    if (aiDot) aiDot.style.display = r.stopRate > 4 ? 'inline-block' : 'none';
    const stopColor = r.stopRate > 4 ? '#F87171' : r.stopRate > 2.5 ? '#F59E0B' : '#4ADE80';
    const usCap = d.poolStats?.usGlobalDailyCap || 1000;
    const usRampCap = d.poolStats?.usCapacityToday || 440;

    const kpiCard = (lbl, val, sub, col = '#F8FAFC') => `<div class="ps-kpi"><small>${lbl}</small><b style="color:${col};">${val}</b><span>${sub}</span></div>`;

    const maxFun = Math.max(1, t.leads_hunted, t.prospects_contacted);
    const funnelRows = [
        ['Leads chassés', t.leads_hunted, '#94A3B8'],
        ['Mobiles valides', t.leads_mobile, '#38BDF8'],
        ['Contactés (uniques)', t.prospects_contacted, '#60A5FA'],
        ['Réponses', t.replies, '#4ADE80'],
        ['RDV fixés', t.meetings, '#10B981']
    ];

    content.innerHTML = `
        <div class="ps-kpis">
            ${kpiCard('SMS envoyés', fmtNum(t.sms_sent), `USA ${fmtNum(t.sms_telnyx)} · CA ${fmtNum(t.sms_twilio)} · ${fmtNum(t.sms_failed)} échec(s)`, '#38BDF8')}
            ${kpiCard('Courriels envoyés', fmtNum(t.emails_sent), `${fmtNum(t.emails_failed)} échec(s) · séquences actives : ${fmtNum(t.active_instances)}`, '#A78BFA')}
            ${kpiCard('SMS prévus (7j)', fmtNum(t.sms_forecast_7d), `Auj. ${fmtNum(t.sms_forecast_today)} · Dem. ${fmtNum(t.sms_forecast_tomorrow)} · ${psState.forecastDays}j : ${fmtNum(t.sms_forecast_total)}`, '#22D3EE')}
            ${kpiCard('Courriels prévus (7j)', fmtNum(t.emails_forecast_7d), `${psState.forecastDays} prochains jours : ${fmtNum(t.emails_forecast_total)}`, '#C084FC')}
            ${kpiCard('Taux de réponse', `${r.replyRate} %`, `${fmtNum(t.replies)} réponses / ${fmtNum(t.prospects_contacted)} contactés`, '#4ADE80')}
            ${kpiCard('Taux de STOP', `${r.stopRate} %`, `${fmtNum(t.opt_outs)} opt-out (cible USA < 2,5 %)`, stopColor)}
            ${kpiCard('RDV fixés', fmtNum(t.meetings), `Conversion : ${r.meetingRate} % des contactés`, '#10B981')}
            ${kpiCard('Coût SMS estimé', `$${t.sms_cost_usd} USD`, `${r.avgSegments} seg./SMS · ${r.gsm7Pct} % GSM-7`, '#EAB308')}
        </div>

        <div class="ps-grid2">
            <div class="ps-card">
                <div class="ps-card-h">
                    <h3>Historique des envois &amp; réponses</h3>
                    <span class="ps-sub" style="margin:0;">${d.range.from} → ${d.range.to}</span>
                </div>
                <div class="ps-chart-wrap"><canvas id="ps-chart-history"></canvas></div>
            </div>
            <div class="ps-card">
                <div class="ps-card-h">
                    <h3>Prévisions d'envois à venir (SMS &amp; Courriels)</h3>
                    <select class="ps-input" id="ps-f-days" style="height:28px;padding:2px 8px;">
                        <option value="7" ${psState.forecastDays === 7 ? 'selected' : ''}>7 jours</option>
                        <option value="14" ${psState.forecastDays === 14 ? 'selected' : ''}>14 jours</option>
                        <option value="30" ${psState.forecastDays === 30 ? 'selected' : ''}>30 jours</option>
                    </select>
                </div>
                <div class="ps-chart-wrap"><canvas id="ps-chart-forecast"></canvas></div>
                <div class="ps-sub" style="margin-top:8px;">Ligne pointillée : capacité Auto-Ramp USA actuelle (${fmtNum(usRampCap)}/j) · Plafond global USA : ${fmtNum(usCap)}/j.</div>
            </div>
        </div>

        <!-- Custom Charts Section -->
        <div>
            <div class="ps-card-h" style="margin:4px 0 10px;">
                <h3>Mes graphiques personnalisés (${psState.customCharts.length})</h3>
                <button type="button" class="ps-btn sm primary" id="ps-new-chart-2">+ Créer un graphique</button>
            </div>
            ${psState.customCharts.length
                ? `<div class="ps-grid2">${psState.customCharts.map(c => `<div class="ps-card">
                    <div class="ps-card-h">
                        <h3>${esc(c.title)}</h3>
                        <div class="ps-bar" style="gap:5px;">
                            <button type="button" class="ps-btn sm" data-edit-chart="${esc(c.id)}">Modifier</button>
                            <button type="button" class="ps-btn sm" data-png-chart="${esc(c.id)}" title="Exporter en image PNG">PNG</button>
                            <button type="button" class="ps-btn sm danger" data-del-chart="${esc(c.id)}" title="Supprimer">✕</button>
                        </div>
                    </div>
                    <div class="ps-chart-wrap"><canvas id="ps-custom-${esc(c.id)}"></canvas></div>
                </div>`).join('')}</div>`
                : `<div class="ps-card"><p class="ps-sub">Aucun graphique personnalisé. Cliquez sur <strong>+ Créer un graphique</strong> pour composer vos propres vues avec date range et métriques au choix.</p></div>`}
        </div>

        <!-- Funnel + Pool/Carriers -->
        <div class="ps-grid2">
            <div class="ps-card">
                <div class="ps-card-h"><h3>Entonnoir de prospection</h3><span class="ps-sub" style="margin:0;">${fmtNum(t.leads_landline)} lignes fixes bloquées</span></div>
                <div class="ps-funnel">
                    ${funnelRows.map(([lbl, v, col]) => `<div class="ps-frow">
                        <span style="color:#CBD5E1;font-weight:600;">${lbl}</span>
                        <div class="ps-fbar-bg"><div class="ps-fbar" style="width:${Math.max(v ? 4 : 0, Math.round((v / maxFun) * 100))}%;background:${col};"></div></div>
                        <strong style="text-align:right;color:${col};">${fmtNum(v)}</strong>
                    </div>`).join('')}
                </div>
            </div>
            <div class="ps-card">
                <div class="ps-card-h"><h3>Pool 10DLC &amp; Opérateurs (Aujourd'hui PT)</h3><a class="ps-btn sm" href="#prospection">Gérer le pool →</a></div>
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;">
                    <div style="background:#0B0E14;border:1px solid rgba(255,255,255,.07);border-radius:8px;padding:8px 10px;"><small style="color:#64748B;font-size:.68rem;text-transform:uppercase;">T-Mobile</small><div style="font-size:1.05rem;font-weight:800;color:#10B981;">${fmtNum(d.poolStats?.byCarrier?.tmobile || 0)} / ${fmtNum(d.poolStats?.tmobileDailyCap || 1500)}</div></div>
                    <div style="background:#0B0E14;border:1px solid rgba(255,255,255,.07);border-radius:8px;padding:8px 10px;"><small style="color:#64748B;font-size:.68rem;text-transform:uppercase;">AT&amp;T</small><div style="font-size:1.05rem;font-weight:800;color:#38BDF8;">${fmtNum(d.poolStats?.byCarrier?.att || 0)}</div></div>
                    <div style="background:#0B0E14;border:1px solid rgba(255,255,255,.07);border-radius:8px;padding:8px 10px;"><small style="color:#64748B;font-size:.68rem;text-transform:uppercase;">Verizon</small><div style="font-size:1.05rem;font-weight:800;color:#CBD5E1;">${fmtNum(d.poolStats?.byCarrier?.verizon || 0)}</div></div>
                </div>
                <table class="ps-table">
                    <thead><tr><th>Numéro</th><th>Provider</th><th>Envoyés (période)</th><th>Segments</th></tr></thead>
                    <tbody>${(d.bySenderNumber || []).length
                        ? d.bySenderNumber.map(n => `<tr><td style="font-family:monospace;color:#fff;">${esc(n.number)}</td><td>${n.provider === 'telnyx' ? '🇺🇸 Telnyx' : '🇨🇦 Twilio'}</td><td><strong>${fmtNum(n.sent)}</strong></td><td>${fmtNum(n.segments)}</td></tr>`).join('')
                        : `<tr><td colspan="4" class="ps-sub">Aucun envoi sur cette période.</td></tr>`}</tbody>
                </table>
            </div>
        </div>

        <!-- Performance by Sequence -->
        <div class="ps-card">
            <div class="ps-card-h"><h3>Performance par séquence</h3><span class="ps-sub" style="margin:0;">Incluant variantes utilisées</span></div>
            <div style="overflow-x:auto;">
                <table class="ps-table">
                    <thead><tr><th>Séquence</th><th>SMS</th><th>Courriels</th><th>Contactés</th><th>Réponses</th><th>STOP</th><th>RDV</th><th>Variantes</th></tr></thead>
                    <tbody>${(d.bySequence || []).length
                        ? d.bySequence.map(s => {
                            const rr = s.contacted ? ((s.replies / s.contacted) * 100).toFixed(1) : '0.0';
                            const sr = s.contacted ? ((s.optOuts / s.contacted) * 100).toFixed(1) : '0.0';
                            const vars = Object.entries(s.variants || {}).map(([k, v]) => `${k}:${v}`).join(' · ') || '—';
                            return `<tr><td style="font-weight:600;color:#fff;">${esc(s.name)}</td><td>${fmtNum(s.smsSent)}</td><td>${fmtNum(s.emailsSent)}</td><td>${fmtNum(s.contacted)}</td><td style="color:#4ADE80;">${fmtNum(s.replies)} (${rr}%)</td><td style="color:${Number(sr) > 3 ? '#F87171' : '#94A3B8'};">${fmtNum(s.optOuts)} (${sr}%)</td><td style="color:#10B981;font-weight:700;">${fmtNum(s.meetings)}</td><td style="font-family:monospace;font-size:.73rem;">${esc(vars)}</td></tr>`;
                        }).join('')
                        : `<tr><td colspan="8" class="ps-sub">Aucune activité de séquence sur cette plage de dates.</td></tr>`}</tbody>
                </table>
            </div>
        </div>
    `;

    document.getElementById('ps-f-days').onchange = (e) => { psState.forecastDays = Number(e.target.value) || 14; loadAndRenderStats(); };
    document.getElementById('ps-new-chart-2').onclick = () => openChartBuilderModal(null);
    content.querySelectorAll('[data-edit-chart]').forEach(b => b.onclick = () => {
        const ch = psState.customCharts.find(x => x.id === b.dataset.editChart);
        if (ch) openChartBuilderModal(ch);
    });
    content.querySelectorAll('[data-del-chart]').forEach(b => b.onclick = async () => {
        if (!(await erpConfirm('Supprimer ce graphique personnalisé ?'))) return;
        const res = await api(`/charts/${encodeURIComponent(b.dataset.delChart)}`, { method: 'DELETE' });
        psState.customCharts = res.charts || [];
        toast('Graphique supprimé');
        renderStatsBody();
    });
    content.querySelectorAll('[data-png-chart]').forEach(b => b.onclick = () => {
        const cv = document.getElementById(`ps-custom-${b.dataset.pngChart}`);
        if (!cv) return;
        const a = document.createElement('a');
        a.href = cv.toDataURL('image/png');
        a.download = `${b.dataset.pngChart}.png`;
        a.click();
    });

    const Chart = await ensureChartJs();
    const commonOpts = {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#CBD5E1', boxWidth: 12, font: { size: 11 } } } },
        scales: {
            x: { ticks: { color: '#64748B', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
            y: { beginAtZero: true, ticks: { color: '#64748B', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.06)' } }
        }
    };

    // Chart 1: Historical sends & replies
    const hCtx = document.getElementById('ps-chart-history');
    if (hCtx) {
        psState.chartInstances.push(new Chart(hCtx, {
            type: 'bar',
            data: {
                labels: d.series.map(x => x.key),
                datasets: [
                    { label: 'SMS Telnyx USA', data: d.series.map(x => x.sms_telnyx), backgroundColor: '#0EA5E9', stack: 'sends', borderRadius: 3 },
                    { label: 'SMS Twilio CA', data: d.series.map(x => x.sms_twilio), backgroundColor: '#F59E0B', stack: 'sends', borderRadius: 3 },
                    { label: 'Courriels', data: d.series.map(x => x.emails_sent), backgroundColor: '#A78BFA', stack: 'sends', borderRadius: 3 },
                    { label: 'Réponses', type: 'line', data: d.series.map(x => x.replies), borderColor: '#4ADE80', backgroundColor: 'rgba(74,222,128,0.15)', tension: 0.3, pointRadius: 3 }
                ]
            },
            options: commonOpts
        }));
    }

    // Chart 2: Forecast (upcoming scheduled SMS & emails + Auto-Ramp cap line)
    const fCtx = document.getElementById('ps-chart-forecast');
    if (fCtx) {
        psState.chartInstances.push(new Chart(fCtx, {
            type: 'bar',
            data: {
                labels: d.forecast.map(x => x.key.slice(5)),
                datasets: [
                    { label: 'SMS USA prévus', data: d.forecast.map(x => x.sms_us), backgroundColor: '#22D3EE', stack: 'fc', borderRadius: 3 },
                    { label: 'SMS CA prévus', data: d.forecast.map(x => x.sms_ca), backgroundColor: '#FBBF24', stack: 'fc', borderRadius: 3 },
                    { label: 'Courriels prévus', data: d.forecast.map(x => x.emails), backgroundColor: '#C084FC', stack: 'fc', borderRadius: 3 },
                    { label: `Capacité USA (${usRampCap}/j)`, type: 'line', data: d.forecast.map(() => usRampCap), borderColor: '#F87171', borderDash: [5, 5], pointRadius: 0, borderWidth: 1.5 }
                ]
            },
            options: commonOpts
        }));
    }

    // Custom Charts
    for (const cfg of psState.customCharts) {
        await renderCustomChartCanvas(Chart, cfg, d, commonOpts);
    }
}

async function renderCustomChartCanvas(Chart, cfg, globalData, commonOpts) {
    const cv = document.getElementById(`ps-custom-${cfg.id}`);
    if (!cv) return;
    let source = globalData;
    if (cfg.dateMode && cfg.dateMode !== 'global') {
        const r = cfg.dateMode === 'custom' && cfg.from && cfg.to ? { from: cfg.from, to: cfg.to } : dateRangeForPreset(cfg.dateMode);
        try {
            const qs = new URLSearchParams({ from: r.from, to: r.to, granularity: cfg.granularity || 'day', country: cfg.country || 'ALL', forecastDays: '14' });
            source = await api(`/stats?${qs.toString()}`);
        } catch (_) { source = globalData; }
    }

    if (cfg.type === 'doughnut' || (cfg.metrics || []).includes('sms_by_provider')) {
        const vals = [source.totals.sms_telnyx, source.totals.sms_twilio, source.totals.emails_sent];
        psState.chartInstances.push(new Chart(cv, {
            type: 'doughnut',
            data: {
                labels: ['SMS Telnyx USA', 'SMS Twilio CA', 'Courriels'],
                datasets: [{ data: vals, backgroundColor: ['#0EA5E9', '#F59E0B', '#A78BFA'], borderColor: '#13171F', borderWidth: 2 }]
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: '#CBD5E1', font: { size: 11 } } } } }
        }));
        return;
    }

    const isForecastOnly = (cfg.metrics || []).every(m => METRIC_CATALOG[m]?.forecast);
    const rows = isForecastOnly ? source.forecast : source.series;
    const labels = rows.map(x => x.key);
    const chartType = cfg.type === 'area' ? 'line' : (cfg.type === 'stacked' ? 'bar' : (cfg.type || 'bar'));
    const datasets = (cfg.metrics || ['sms_sent']).map(m => {
        const meta = METRIC_CATALOG[m] || { label: m, color: '#38BDF8' };
        const data = rows.map(row => {
            if (m === 'sms_forecast') return row.sms_total ?? 0;
            if (m === 'emails_forecast') return row.emails ?? 0;
            return Number(row[m] || 0);
        });
        return {
            label: meta.label,
            data,
            borderColor: meta.color,
            backgroundColor: cfg.type === 'area' ? `${meta.color}33` : meta.color,
            fill: cfg.type === 'area',
            tension: 0.3,
            borderRadius: chartType === 'bar' ? 4 : 0,
            ...(cfg.type === 'stacked' ? { stack: 'custom' } : {})
        };
    });

    psState.chartInstances.push(new Chart(cv, { type: chartType, data: { labels, datasets }, options: commonOpts }));
}

function openChartBuilderModal(existing = null) {
    const c = existing || { title: '', type: 'bar', metrics: ['sms_sent', 'replies'], granularity: 'day', dateMode: 'global', from: psState.from, to: psState.to, country: 'ALL' };
    const bg = document.createElement('div');
    bg.className = 'ps-modal-bg';
    bg.innerHTML = `<div class="ps-modal" role="dialog" aria-modal="true">
        <div class="ps-card-h"><h3>${existing ? 'Modifier le graphique' : 'Créer un graphique personnalisé'}</h3><button type="button" class="ps-btn sm" data-close>✕</button></div>
        <label class="ps-field">Titre du graphique<input class="ps-input" id="cb-title" value="${esc(c.title)}" placeholder="Ex. SMS USA vs Réponses (30 jours)"></label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <label class="ps-field">Type de graphique<select class="ps-input" id="cb-type">
                <option value="bar" ${c.type === 'bar' ? 'selected' : ''}>Barres</option>
                <option value="stacked" ${c.type === 'stacked' ? 'selected' : ''}>Barres empilées</option>
                <option value="line" ${c.type === 'line' ? 'selected' : ''}>Courbe</option>
                <option value="area" ${c.type === 'area' ? 'selected' : ''}>Aire remplie</option>
                <option value="doughnut" ${c.type === 'doughnut' ? 'selected' : ''}>Donut (Répartition)</option>
            </select></label>
            <label class="ps-field">Pays<select class="ps-input" id="cb-country">
                <option value="ALL" ${c.country === 'ALL' ? 'selected' : ''}>Tous</option>
                <option value="US" ${c.country === 'US' ? 'selected' : ''}>🇺🇸 USA</option>
                <option value="CA" ${c.country === 'CA' ? 'selected' : ''}>🇨🇦 Canada</option>
            </select></label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <label class="ps-field">Plage de dates<select class="ps-input" id="cb-dmode">
                <option value="global" ${c.dateMode === 'global' ? 'selected' : ''}>Suivre le filtre global</option>
                <option value="7d" ${c.dateMode === '7d' ? 'selected' : ''}>7 derniers jours</option>
                <option value="14d" ${c.dateMode === '14d' ? 'selected' : ''}>14 derniers jours</option>
                <option value="30d" ${c.dateMode === '30d' ? 'selected' : ''}>30 derniers jours</option>
                <option value="90d" ${c.dateMode === '90d' ? 'selected' : ''}>90 derniers jours</option>
                <option value="custom" ${c.dateMode === 'custom' ? 'selected' : ''}>Dates fixes (Du … au …)</option>
            </select></label>
            <label class="ps-field">Granularité<select class="ps-input" id="cb-gran">
                <option value="day" ${c.granularity === 'day' ? 'selected' : ''}>Par jour</option>
                <option value="week" ${c.granularity === 'week' ? 'selected' : ''}>Par semaine</option>
                <option value="month" ${c.granularity === 'month' ? 'selected' : ''}>Par mois</option>
            </select></label>
        </div>
        <div id="cb-custom-dates" style="display:${c.dateMode === 'custom' ? 'grid' : 'none'};grid-template-columns:1fr 1fr;gap:10px;">
            <label class="ps-field">Du<input type="date" class="ps-input" id="cb-from" value="${esc(c.from || psState.from)}"></label>
            <label class="ps-field">Au<input type="date" class="ps-input" id="cb-to" value="${esc(c.to || psState.to)}"></label>
        </div>
        <div class="ps-field">Métriques à afficher (choisir 1 à 3)
            <div class="ps-checks">${Object.entries(METRIC_CATALOG).map(([k, m]) => `<label><input type="checkbox" name="cb-m" value="${k}" ${(c.metrics || []).includes(k) ? 'checked' : ''}><span>${m.label}</span></label>`).join('')}</div>
        </div>
        <div class="ps-bar" style="justify-content:flex-end;margin-top:12px;">
            <button type="button" class="ps-btn" data-close>Annuler</button>
            <button type="button" class="ps-btn primary" id="cb-save">Enregistrer le graphique</button>
        </div>
    </div>`;

    bg.querySelector('#cb-dmode').onchange = (e) => {
        bg.querySelector('#cb-custom-dates').style.display = e.target.value === 'custom' ? 'grid' : 'none';
    };
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    bg.querySelector('#cb-save').onclick = async () => {
        const metrics = [...bg.querySelectorAll('input[name="cb-m"]:checked')].map(x => x.value).slice(0, 3);
        if (!metrics.length) { toast('Choisissez au moins une métrique.', 'warning'); return; }
        const payload = {
            ...(existing ? { id: existing.id } : {}),
            title: bg.querySelector('#cb-title').value.trim() || METRIC_CATALOG[metrics[0]]?.label || 'Graphique',
            type: bg.querySelector('#cb-type').value,
            country: bg.querySelector('#cb-country').value,
            dateMode: bg.querySelector('#cb-dmode').value,
            granularity: bg.querySelector('#cb-gran').value,
            from: bg.querySelector('#cb-from').value,
            to: bg.querySelector('#cb-to').value,
            metrics
        };
        try {
            const res = await api('/charts', { method: 'POST', body: payload });
            psState.customCharts = res.charts || [];
            bg.remove();
            toast('Graphique enregistré !');
            renderStatsBody();
        } catch (e) { toast(e.message, 'error'); }
    };
    document.body.appendChild(bg);
}

function exportStatsCsv() {
    const d = psState.data;
    if (!d?.series?.length) return;
    const cols = ['key', 'sms_sent', 'sms_telnyx', 'sms_twilio', 'sms_segments', 'sms_cost_usd', 'emails_sent', 'leads_hunted', 'replies', 'opt_outs', 'meetings'];
    const csv = [cols.join(','), ...d.series.map(r => cols.map(c => r[c] ?? 0).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `prospection-stats-${d.range.from}_${d.range.to}.csv`;
    a.click();
}

// ---------------- CONFIGURABLE DASHBOARD KPI OVERVIEW WIDGET ----------------

export async function renderDashboardProspectionWidget(hostEl) {
    if (!hostEl) return;
    injectStatsStyles();
    try {
        const { prefs } = await api('/dashboard-kpis');
        const periodDays = prefs.periodDays || 7;
        const r = dateRangeForPreset(`${periodDays}d`);
        const stats = await api(`/stats?from=${r.from}&to=${r.to}&forecastDays=7`);

        const selected = (prefs.selected || []).map(k => DASHBOARD_KPI_OPTIONS.find(o => o.key === k)).filter(Boolean);
        hostEl.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                <span style="font-size:.76rem;color:var(--text-muted);">Période : <strong>${periodDays} derniers jours</strong> (${r.from} → ${r.to})</span>
                <div style="display:flex;gap:8px;align-items:center;">
                    <button type="button" class="qd-btn" id="qd-pros-cfg" style="height:28px;font-size:.75rem;padding:0 10px;"><span class="material-icons" style="font-size:15px;">tune</span>Configurer KPIs</button>
                    <a class="qd-btn gold" href="#prospection-stats" style="height:28px;font-size:.75rem;padding:0 10px;">Graphiques complets →</a>
                </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(150px, 1fr));gap:10px;">
                ${selected.map(o => {
                    const col = typeof o.color === 'function' ? o.color(stats) : o.color;
                    return `<a href="#prospection-stats" style="background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:12px 14px;text-decoration:none;color:inherit;display:block;transition:border-color .15s;" onmouseover="this.style.borderColor='rgba(223,165,58,.45)'" onmouseout="this.style.borderColor='rgba(255,255,255,.07)'">
                        <small style="display:block;font-size:.72rem;color:var(--text-muted);font-weight:600;">${esc(o.label)}</small>
                        <b style="display:block;font-size:1.4rem;font-weight:800;color:${col};margin:4px 0 2px;">${esc(o.val(stats))}</b>
                        <span style="font-size:.72rem;color:#64748B;">${esc(o.sub(stats))}</span>
                    </a>`;
                }).join('')}
            </div>`;

        hostEl.querySelector('#qd-pros-cfg').onclick = () => openDashboardKpiConfigModal(prefs, () => renderDashboardProspectionWidget(hostEl));
    } catch (e) {
        hostEl.innerHTML = `<div class="qd-empty">Statistiques prospection indisponibles : ${esc(e.message)}</div>`;
    }
}

function openDashboardKpiConfigModal(prefs, onSaved) {
    const bg = document.createElement('div');
    bg.className = 'ps-modal-bg';
    bg.innerHTML = `<div class="ps-modal" role="dialog" aria-modal="true">
        <div class="ps-card-h"><h3>Configurer les KPI Prospection du Tableau de bord</h3><button type="button" class="ps-btn sm" data-close>✕</button></div>
        <label class="ps-field">Période affichée sur le Tableau de bord
            <select class="ps-input" id="dk-period">
                <option value="7" ${prefs.periodDays === 7 ? 'selected' : ''}>7 derniers jours</option>
                <option value="14" ${prefs.periodDays === 14 ? 'selected' : ''}>14 derniers jours</option>
                <option value="30" ${prefs.periodDays === 30 ? 'selected' : ''}>30 derniers jours</option>
                <option value="90" ${prefs.periodDays === 90 ? 'selected' : ''}>90 derniers jours</option>
            </select>
        </label>
        <div class="ps-field">KPI à afficher (jusqu'à 8)
            <div class="ps-checks">${DASHBOARD_KPI_OPTIONS.map(o => `<label><input type="checkbox" name="dk-k" value="${o.key}" ${(prefs.selected || []).includes(o.key) ? 'checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}</div>
        </div>
        <div class="ps-bar" style="justify-content:flex-end;margin-top:12px;">
            <button type="button" class="ps-btn" data-close>Annuler</button>
            <button type="button" class="ps-btn primary" id="dk-save">Enregistrer</button>
        </div>
    </div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    bg.querySelector('#dk-save').onclick = async () => {
        const selected = [...bg.querySelectorAll('input[name="dk-k"]:checked')].map(x => x.value).slice(0, 8);
        if (!selected.length) { toast('Sélectionnez au moins un KPI.', 'warning'); return; }
        const periodDays = Number(bg.querySelector('#dk-period').value) || 7;
        try {
            await api('/dashboard-kpis', { method: 'POST', body: { periodDays, selected } });
            bg.remove();
            toast('KPI du Tableau de bord mis à jour !');
            onSaved?.();
        } catch (e) { toast(e.message, 'error'); }
    };
    document.body.appendChild(bg);
}

// ---------------- IA ANALYSTE PROSPECTION (MODAL APP-NATIVE) ----------------

function currentAnalystFilters() {
    return {
        from: psState.from,
        to: psState.to,
        granularity: psState.granularity,
        country: psState.country,
        channel: psState.channel,
        sequenceId: psState.sequenceId,
        forecastDays: psState.forecastDays
    };
}

function renderActionPreview(act) {
    if (!act || !act.type) return '';
    if (act.type === 'update_step_template') {
        const afterTxt = String(act.newTemplate || '');
        const beforeTxt = String(act.currentText || 'Texte actuel de la séquence');
        return `<div class="ai-diff">
            <div class="ai-diff-box"><small style="display:block;color:#94A3B8;font-weight:700;margin-bottom:4px;">AVANT (Étape ${esc(act.stepNumber || 1)} · ${esc((act.lang || 'en').toUpperCase())})</small>${esc(beforeTxt)}</div>
            <div class="ai-diff-box after"><small style="display:block;color:#4ADE80;font-weight:700;margin-bottom:4px;">APRÈS (${afterTxt.length} car. · GSM-7)</small>${esc(afterTxt)}</div>
        </div>`;
    }
    if (act.type === 'add_step_variants' && Array.isArray(act.variants) && act.variants.length) {
        return `<div class="ai-diff-box after" style="margin-top:4px;">
            <small style="display:block;color:#4ADE80;font-weight:700;margin-bottom:6px;">VARIANTES PROPOSÉES (Étape ${esc(act.stepNumber || 1)} · ${esc((act.lang || 'en').toUpperCase())})</small>
            ${act.variants.map((v, i) => `<div style="margin-bottom:4px;"><strong>#${i + 1} (${String(v).length} car.) :</strong> ${esc(v)}</div>`).join('')}
        </div>`;
    }
    if (act.type === 'clean_gsm7_sequence') {
        return `<div class="ai-diff-box after" style="margin-top:4px;">Nettoyage automatique 100 % GSM-7 de tous les SMS et variantes de la séquence <code>${esc(act.sequenceId)}</code>.</div>`;
    }
    if (act.type === 'pause_sequence') {
        return `<div class="ai-diff-box" style="margin-top:4px;border-color:rgba(248,113,113,.3);color:#FCA5A5;">Mettra la séquence <code>${esc(act.sequenceId)}</code> en pause (aucun nouvel envoi automatique).</div>`;
    }
    if (act.type === 'update_caps') {
        const parts = [];
        if (act.usGlobalDailyCap) parts.push(`Plafond global USA : ${act.usGlobalDailyCap}/j`);
        if (act.tmobileDailyCap) parts.push(`Plafond T-Mobile : ${act.tmobileDailyCap}/j`);
        return `<div class="ai-diff-box after" style="margin-top:4px;">Nouveaux plafonds : ${esc(parts.join(' · ') || 'Réglages pool')}</div>`;
    }
    return '';
}

function openAiAnalystModal() {
    injectStatsStyles();
    const bg = document.createElement('div');
    bg.className = 'ps-modal-bg';
    bg.innerHTML = `<div class="ps-modal ai-modal" role="dialog" aria-modal="true" style="height:88vh;">
        <div class="ai-head">
            <div>
                <h3 style="margin:0;font-size:1.05rem;color:var(--gold);font-weight:750;">✨ IA Analyste Prospection</h3>
                <div class="ps-sub" style="margin:2px 0 0;">Diagnostic chiffré sur vos vraies données Firestore · Période : <strong>${esc(psState.from)} → ${esc(psState.to)}</strong></div>
            </div>
            <div class="ps-bar">
                <select class="ps-input" id="ai-model" title="Modèle OpenAI">
                    <option value="gpt-5.4" selected>Standard (gpt-5.4)</option>
                    <option value="gpt-5.4-mini">Rapide (gpt-5.4-mini)</option>
                    <option value="o3">Approfondi (o3)</option>
                </select>
                <button type="button" class="ps-btn primary" id="ai-run">✨ Lancer une analyse</button>
                <button type="button" class="ps-btn sm" data-close>✕</button>
            </div>
        </div>
        <div style="padding:10px 20px;border-bottom:1px solid rgba(255,255,255,.06);background:#10141C;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:8px;font-size:.78rem;color:#94A3B8;">
                <span>Historique :</span>
                <select class="ps-input" id="ai-history" style="max-width:340px;"><option value="">Chargement…</option></select>
            </div>
            <span style="font-size:.73rem;color:#64748B;">Aucune modification n'est appliquée sans votre confirmation.</span>
        </div>
        <div class="ai-scroll" id="ai-body">
            <div class="ps-card"><p class="ps-sub">Chargement de l'historique des analyses…</p></div>
        </div>
        <div class="ai-chat">
            <div class="ai-chat-log" id="ai-chat-log"></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;" id="ai-quick-prompts">
                <button type="button" class="ps-chip" data-q="Pourquoi mon taux de STOP est-il élevé et comment le baisser rapidement ?">Pourquoi mon taux de STOP est élevé ?</button>
                <button type="button" class="ps-chip" data-q="Propose 3 variantes SMS en anglais (< 155 car, GSM-7) moins agressives pour obtenir plus de réponses.">3 variantes SMS plus douces</button>
                <button type="button" class="ps-chip" data-q="Est-ce que mon rythme d'envoi prévu respecte bien mes quotas 10DLC ?">Vérifier mes quotas 10DLC</button>
            </div>
            <form id="ai-chat-form" style="display:flex;gap:8px;">
                <input type="text" class="ps-input" id="ai-chat-input" style="flex:1;" placeholder="Posez une question de suivi à l'IA Analyste sur vos campagnes…">
                <button type="submit" class="ps-btn primary" id="ai-chat-send">Envoyer</button>
            </form>
        </div>
    </div>`;

    let analyses = [];
    let currentAnalysis = null;
    const chatHistory = [];

    const bodyEl = bg.querySelector('#ai-body');
    const histSel = bg.querySelector('#ai-history');
    const modelSel = bg.querySelector('#ai-model');
    const runBtn = bg.querySelector('#ai-run');
    const chatLog = bg.querySelector('#ai-chat-log');
    const chatInput = bg.querySelector('#ai-chat-input');
    const chatSend = bg.querySelector('#ai-chat-send');

    const renderAnalysis = (a) => {
        currentAnalysis = a;
        if (!a) {
            bodyEl.innerHTML = `<div class="ps-card" style="text-align:center;padding:28px 18px;">
                <p style="margin:0 0 8px;font-size:.95rem;color:#F8FAFC;font-weight:700;">Aucune analyse enregistrée pour le moment</p>
                <p class="ps-sub" style="margin:0 0 14px;">Cliquez sur <strong>✨ Lancer une analyse</strong> pour obtenir un diagnostic complet basé sur vos KPIs, vos séquences, vos réponses réelles et vos quotas 10DLC.</p>
            </div>`;
            return;
        }
        const score = Number(a.healthScore || 0);
        const scoreCol = score >= 80 ? '#4ADE80' : score >= 60 ? '#FBBF24' : '#F87171';
        const dt = a.createdAt ? new Date(a.createdAt).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' }) : '';
        const recs = Array.isArray(a.recommendations) ? a.recommendations : [];

        bodyEl.innerHTML = `
            <div class="ai-score-row">
                <div class="ai-score-box">
                    <div class="ai-score-num" style="color:${scoreCol};">${score}<span style="font-size:.95rem;color:#64748B;">/100</span></div>
                    <div style="font-size:.76rem;font-weight:700;color:${scoreCol};margin-top:5px;">${esc(a.healthStatus || 'Diagnostic')}</div>
                    <div style="font-size:.68rem;color:#64748B;margin-top:4px;">${esc(a.model || '')}</div>
                </div>
                <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                        <strong style="color:#F8FAFC;font-size:.92rem;">Résumé exécutif</strong>
                        <span style="font-size:.73rem;color:#64748B;">${esc(dt)} · ${esc(a.range?.from || '')} → ${esc(a.range?.to || '')}</span>
                    </div>
                    <p style="margin:0;font-size:.84rem;line-height:1.5;color:#CBD5E1;">${esc(a.summary || '')}</p>
                    ${(a.strengths || []).length ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;">
                        ${a.strengths.map(st => `<span style="font-size:.73rem;padding:4px 9px;border-radius:999px;background:rgba(74,222,128,.1);border:1px solid rgba(74,222,128,.25);color:#86EFAC;">✓ ${esc(st)}</span>`).join('')}
                    </div>` : ''}
                </div>
            </div>

            <div style="display:flex;flex-direction:column;gap:10px;">
                <div style="font-size:.82rem;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:.04em;">Recommandations priorisées (${recs.length})</div>
                ${recs.map(rec => `
                    <div class="ai-rec">
                        <div class="ai-rec-h">
                            <span class="ai-prio ${esc(rec.priority || 'P1')}">${esc(rec.priority || 'P1')}</span>
                            <span class="ai-cat">${esc(rec.category || 'Optimisation')}</span>
                            <strong style="color:#F8FAFC;font-size:.9rem;">${esc(rec.title)}</strong>
                        </div>
                        <div style="font-size:.8rem;color:#CBD5E1;"><strong>Constat chiffré :</strong> ${esc(rec.observation)}</div>
                        <div style="font-size:.8rem;color:#94A3B8;"><strong>En mots simples :</strong> ${esc(rec.simpleExplanation)}</div>
                        <div style="font-size:.78rem;color:#7DD3FC;"><strong>Impact attendu :</strong> ${esc(rec.expectedImpact)}</div>
                        ${renderActionPreview(rec.action)}
                        ${rec.action && rec.action.type ? `<div style="display:flex;justify-content:flex-end;margin-top:4px;">
                            ${rec.applied
                                ? `<span class="ai-applied">✓ Modification appliquée</span>`
                                : `<button type="button" class="ps-btn sm primary" data-apply-rec="${esc(rec.id)}">${esc(rec.action.label || 'Appliquer cette modification')}</button>`}
                        </div>` : ''}
                    </div>
                `).join('')}
            </div>
        `;

        bodyEl.querySelectorAll('[data-apply-rec]').forEach(btn => {
            btn.onclick = async () => {
                const recId = btn.dataset.applyRec;
                const rec = recs.find(x => x.id === recId);
                if (!rec) return;
                const ok = await erpConfirm(`Confirmer l'application de cette recommandation ?\n\n"${rec.title}"`);
                if (!ok) return;
                btn.disabled = true;
                btn.textContent = 'Application…';
                try {
                    const res = await api('/analyst/apply', { method: 'POST', body: { analysisId: currentAnalysis.id, recId } });
                    currentAnalysis.recommendations = res.recommendations || currentAnalysis.recommendations;
                    toast(res.message || 'Modification appliquée !');
                    renderAnalysis(currentAnalysis);
                    loadAndRenderStats(true);
                } catch (e) {
                    toast(e.message, 'error');
                    btn.disabled = false;
                    btn.textContent = rec.action?.label || 'Appliquer cette modification';
                }
            };
        });
    };

    const refreshHistoryDropdown = () => {
        if (!analyses.length) {
            histSel.innerHTML = `<option value="">Aucune analyse précédente</option>`;
            return;
        }
        histSel.innerHTML = analyses.map(a => {
            const dt = a.createdAt ? new Date(a.createdAt).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' }) : '';
            return `<option value="${esc(a.id)}" ${currentAnalysis?.id === a.id ? 'selected' : ''}>${esc(dt)} · Score ${a.healthScore}/100 (${esc(a.model || '')})</option>`;
        }).join('');
    };

    histSel.onchange = () => {
        const found = analyses.find(x => x.id === histSel.value);
        if (found) renderAnalysis(found);
    };

    runBtn.onclick = async () => {
        runBtn.disabled = true;
        runBtn.textContent = 'Analyse en cours…';
        bodyEl.innerHTML = `<div class="ps-card" style="text-align:center;padding:30px 18px;">
            <p style="margin:0 0 6px;color:var(--gold);font-weight:700;">✨ Analyse IA en cours (${esc(modelSel.value)})…</p>
            <p class="ps-sub" style="margin:0;">Lecture des KPIs réels, séquences, réponses anonymisées et quotas 10DLC…</p>
        </div>`;
        try {
            const res = await api('/analyst/run', {
                method: 'POST',
                body: { filters: currentAnalystFilters(), model: modelSel.value }
            });
            if (res.analysis) {
                analyses = [res.analysis, ...analyses].slice(0, 10);
                renderAnalysis(res.analysis);
                refreshHistoryDropdown();
                toast(`Analyse terminée (${res.analysis.model}) !`);
            }
        } catch (e) {
            bodyEl.innerHTML = `<div class="ps-card" style="color:#FCA5A5;">Erreur lors de l'analyse IA : ${esc(e.message)}</div>`;
        } finally {
            runBtn.disabled = false;
            runBtn.textContent = '✨ Lancer une analyse';
        }
    };

    const appendChatMsg = (role, text) => {
        const div = document.createElement('div');
        div.className = `ai-msg ${role}`;
        div.textContent = text;
        chatLog.appendChild(div);
        chatLog.scrollTop = chatLog.scrollHeight;
        return div;
    };

    const sendChatQuestion = async (q) => {
        const question = String(q || '').trim();
        if (!question) return;
        chatInput.value = '';
        chatInput.disabled = true;
        chatSend.disabled = true;
        appendChatMsg('user', question);
        const thinking = appendChatMsg('assistant', 'Réflexion en cours…');
        try {
            const res = await api('/analyst/chat', {
                method: 'POST',
                body: { question, history: chatHistory, filters: currentAnalystFilters(), model: modelSel.value === 'o3' ? 'gpt-5.4' : modelSel.value }
            });
            thinking.textContent = res.reply || 'Aucune réponse.';
            chatHistory.push({ role: 'user', content: question }, { role: 'assistant', content: res.reply || '' });
        } catch (e) {
            thinking.textContent = `Erreur : ${e.message}`;
        } finally {
            chatInput.disabled = false;
            chatSend.disabled = false;
            chatInput.focus();
        }
    };

    bg.querySelector('#ai-chat-form').onsubmit = (e) => {
        e.preventDefault();
        sendChatQuestion(chatInput.value);
    };
    bg.querySelectorAll('[data-q]').forEach(btn => {
        btn.onclick = () => sendChatQuestion(btn.dataset.q);
    });
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    document.body.appendChild(bg);

    // Load saved analysis history immediately
    api('/analyst/history?limit=10')
        .then(res => {
            analyses = res.analyses || [];
            currentAnalysis = analyses[0] || null;
            refreshHistoryDropdown();
            renderAnalysis(currentAnalysis);
        })
        .catch(e => {
            histSel.innerHTML = `<option value="">Historique indisponible</option>`;
            bodyEl.innerHTML = `<div class="ps-card" style="color:#FCA5A5;">Impossible de charger l'historique : ${esc(e.message)}</div>`;
        });
}
