/**
 * Quote editor (ERP › Sales › Quotes).
 *
 * The page shows the quote as the client will see it:
 *   top bar   : number + client, progress (draft → sent → opened → accepted → deposit paid),
 *               one main action that follows the step, settings (⚙), more actions (⋯), auto-save state
 *   centre    : client card, message to the client, lines as cards (option chip, reorder, duplicate),
 *               sections shown only when filled, totals with the province's taxes and the deposit
 *   right     : the AI quote assistant (open by default on an empty quote), collapsible
 * Saves itself (no Save button). Same Firestore document as before (`quotes/{id}`), so existing quotes,
 * the client page (quote.html), sending and the AI keep working.
 */
import { db, auth } from '../firebase-config.js';
import { collection, getDocs, doc, addDoc, updateDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { erpConfirm } from '../services/uiService.js';
import { mountDossier, DOSSIER_STYLES } from './quote_dossier.js?v=4';
import './quote_opens.js?v=1';

const isEn = () => localStorage.getItem('erp_lang') === 'en';
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round(n * 100) / 100;
// Currency of the open quote (one editor at a time). Old quotes without a currency are in CAD.
let CUR = 'CAD';
const curOf = (q) => (q?.currency === 'USD' ? 'USD' : 'CAD');
const money = (n) => new Intl.NumberFormat(isEn() ? 'en-CA' : 'fr-CA', { style: 'currency', currency: CUR }).format(num(n));
const cad = (n) => new Intl.NumberFormat(isEn() ? 'en-CA' : 'fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(num(n));
// Staff only: USD → CAD at the Bank of Canada daily rate (shown in the editor, never on the client page)
let FX = null; // { rate, date }
async function loadFx() {
    if (FX) return FX;
    try { const c = JSON.parse(sessionStorage.getItem('qe_fx_usdcad') || 'null'); if (c && Date.now() - c.at < 6 * 3600e3) return (FX = c); } catch (_) { }
    try {
        const r = await fetch('https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1');
        const o = (await r.json()).observations?.[0];
        const rate = Number(o?.FXUSDCAD?.v);
        if (!(rate > 0)) return null;
        FX = { rate, date: o.d, at: Date.now() };
        try { sessionStorage.setItem('qe_fx_usdcad', JSON.stringify(FX)); } catch (_) { }
        return FX;
    } catch (_) { return null; }
}
const day = (iso) => iso ? new Date(String(iso).length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short' }) : '';
const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const EXEMPT = 'EXEMPT';
// Payment plans (same rules as the backend, erp/backend/quotes/index.js, and the client page quote.html):
// simple interest on the project total taxes included, no deposit, equal monthly payments
const PAYMENT_PLANS = [{ months: 6, rate: 8 }, { months: 12, rate: 12 }];
const paymentPlansOf = (total) => total > 0 ? PAYMENT_PLANS.map(p => { const financed = r2(total * (1 + p.rate / 100)); return { ...p, financed, interest: r2(financed - total), monthly: r2(financed / p.months) }; }) : [];
// The open quote survives a page refresh: Sales and Demos reopen it on load (same browser tab only)
const OPEN_KEY = 'qe_open_quote';
export function lastOpenQuote() { try { return JSON.parse(sessionStorage.getItem(OPEN_KEY) || 'null'); } catch (_) { return null; } }
function rememberOpen(q) {
    if (!q.id) return;
    try { sessionStorage.setItem(OPEN_KEY, JSON.stringify({ id: q.id, view: location.hash.split('?')[0] || '#sales', demoId: q.demoId || null })); } catch (_) { }
}
function forgetOpen() { try { sessionStorage.removeItem(OPEN_KEY); } catch (_) { } }
// Fields written by the server or the client page: never overwritten by the editor's auto-save
const SERVER_FIELDS = ['publicToken', 'sentAt', 'validUntil', 'views', 'acceptance', 'acceptedAt', 'declined', 'depositPaidAt', 'depositAmount', 'depositSessionId', 'depositMethod', 'followup', 'followupsSent', 'lastEmailedAt', 'sentBy', 'lastSend', 'convertedTo', 'projectPlan', 'planPending'];

const STYLES = `
.qe { position:fixed; inset:0; z-index:10000; background:var(--bg-dark, #0d0f12); color:var(--text-main, #fff); display:flex; flex-direction:column; }
.qe-top { display:flex; align-items:center; gap:14px; padding:12px 18px; border-bottom:1px solid var(--border, #2d3139); background:var(--bg-card, #121418); flex-wrap:wrap; }
.qe-id { min-width:0; }
.qe-id .n { font-size:.72rem; letter-spacing:.1em; text-transform:uppercase; color:var(--gold, #dfa53a); font-weight:700; }
.qe-id .c { font-size:1.05rem; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:280px; }
.qe-toptot { display:flex; flex-direction:column; align-items:flex-end; line-height:1.15; padding:4px 12px; border:1px solid var(--border, #2d3139); border-radius:10px; background:rgba(223,165,58,.08); white-space:nowrap; }
.qe-toptot b { font-size:1.05rem; color:var(--gold, #dfa53a); }
.qe-toptot small { font-size:.72rem; color:var(--text-muted, #94a3b8); font-weight:600; }
.qe-steps { display:flex; align-items:center; gap:4px; flex:1; justify-content:center; min-width:0; }
.qe-step { display:flex; align-items:center; gap:6px; font-size:.75rem; color:var(--text-muted, #94a3b8); white-space:nowrap; }
.qe-step i { width:20px; height:20px; border-radius:50%; border:2px solid var(--border, #2d3139); display:flex; align-items:center; justify-content:center; font-style:normal; font-size:.7rem; }
.qe-step.done { color:var(--text-main, #fff); } .qe-step.done i { background:var(--gold, #dfa53a); border-color:var(--gold, #dfa53a); color:#000; }
.qe-step.bad { color:#fca5a5; } .qe-step.bad i { background:#ef4444; border-color:#ef4444; color:#fff; }
.qe-step small { color:var(--text-muted, #94a3b8); font-size:.68rem; }
.qe-bar { width:22px; height:2px; background:var(--border, #2d3139); flex-shrink:1; }
.qe-bar.done { background:var(--gold, #dfa53a); }
.qe-acts { display:flex; align-items:center; gap:8px; }
.qe-save { font-size:.72rem; color:var(--text-muted, #94a3b8); white-space:nowrap; min-width:90px; text-align:right; }
.qe-save.err { color:#fca5a5; cursor:pointer; }
.qe-btn { height:40px; border-radius:10px; border:1px solid var(--border, #2d3139); background:transparent; color:var(--text-main, #fff); padding:0 14px; font-weight:600; font-size:.85rem; display:inline-flex; align-items:center; gap:6px; cursor:pointer; white-space:nowrap; }
.qe-btn:hover { border-color:var(--gold, #dfa53a); }
.qe-btn .material-icons { font-size:1.15rem; }
.qe-btn.main { background:var(--gold, #dfa53a); border-color:var(--gold, #dfa53a); color:#000; font-weight:800; }
.qe-btn.ok { background:#21ba45; border-color:#21ba45; color:#fff; }
.qe-btn.icon { width:40px; padding:0; justify-content:center; }
.qe-btn.ai.on { border-color:var(--gold, #dfa53a); color:var(--gold, #dfa53a); background:rgba(223,165,58,.1); }
.qe-btn:disabled { opacity:.5; cursor:default; }
.qe-main { flex:1; display:flex; min-height:0; }
.qe-doc { flex:1; overflow-y:auto; padding:24px 20px 80px; min-width:0; }
.qe-paper { max-width:860px; margin:0 auto; display:flex; flex-direction:column; gap:16px; }
.qe-card { background:var(--bg-card, #121418); border:1px solid var(--border, #2d3139); border-radius:16px; padding:18px; }
.qe-h { font-size:.72rem; letter-spacing:.1em; text-transform:uppercase; color:var(--text-muted, #94a3b8); font-weight:700; margin-bottom:10px; display:flex; align-items:center; gap:8px; }
.qe-h span { flex:1; }
.qe-in, .qe-ta { width:100%; box-sizing:border-box; background:transparent; color:var(--text-main, #fff); border:1px solid transparent; border-radius:8px; padding:6px 8px; font:inherit; }
.qe-in:hover, .qe-ta:hover { border-color:var(--border, #2d3139); }
.qe-in:focus, .qe-ta:focus { outline:none; border-color:var(--gold, #dfa53a); background:rgba(255,255,255,.02); }
.qe-ta { resize:none; overflow:hidden; line-height:1.55; }
.qe-in::placeholder, .qe-ta::placeholder { color:#5b6270; }
.qe-field { background:var(--bg-dark, #0d0f12); border:1px solid var(--border, #2d3139); }
.qe-client { display:flex; gap:14px; align-items:flex-start; }
.qe-client .who { flex:1; min-width:0; }
.qe-client .who b { font-size:1.05rem; }
.qe-client .who div { color:var(--text-muted, #94a3b8); font-size:.85rem; margin-top:2px; }
.qe-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px; }
.qe-lbl { display:block; font-size:.72rem; color:var(--text-muted, #94a3b8); margin-bottom:4px; font-weight:600; }
.qe-search { position:relative; }
.qe-results { position:absolute; left:0; right:0; top:calc(100% + 4px); background:var(--bg-card, #121418); border:1px solid var(--border, #2d3139); border-radius:10px; z-index:5; max-height:260px; overflow-y:auto; box-shadow:0 12px 30px rgba(0,0,0,.5); }
.qe-results button { display:block; width:100%; text-align:left; background:none; border:0; border-bottom:1px solid var(--border, #2d3139); color:var(--text-main, #fff); padding:10px 12px; cursor:pointer; }
.qe-results button:hover { background:rgba(255,255,255,.04); }
.qe-results small { color:var(--text-muted, #94a3b8); }
.qe-line { display:flex; gap:10px; padding:12px 0; border-top:1px solid var(--border, #2d3139); }
.qe-line:first-child { border-top:0; padding-top:0; }
.qe-line.opt { background:linear-gradient(90deg, rgba(223,165,58,.05), transparent); border-radius:10px; }
.qe-line .body { flex:1; min-width:0; }
.qe-line .title { font-weight:700; font-size:.98rem; }
.qe-line .details { font-size:.86rem; color:#cbd5e1; }
.qe-line .nums { display:flex; flex-direction:column; align-items:flex-end; gap:6px; width:190px; flex-shrink:0; }
.qe-qp { display:flex; align-items:center; gap:4px; }
.qe-qp input { width:64px; text-align:right; }
.qe-qp input.p { width:96px; }
.qe-qp span { color:var(--text-muted, #94a3b8); font-size:.8rem; }
.qe-lt { font-weight:800; font-size:1rem; }
.qe-lp { display:flex; align-items:center; gap:4px; }
.qe-lp span { color:var(--text-muted, #94a3b8); font-size:.72rem; }
.qe-lp input { width:96px; text-align:right; font-size:.8rem; padding:3px 6px; color:var(--text-muted, #94a3b8); text-decoration:line-through; }
.qe-lp input:placeholder-shown { text-decoration:none; }
.qe-benefit { display:flex; align-items:center; gap:6px; margin:2px 0 0 8px; }
.qe-benefit .material-icons { font-size:16px; color:var(--gold, #dfa53a); }
.qe-benefit input { flex:1; font-size:.84rem; color:#e9d5a7; padding:4px 6px; }
.qe-lt.opt { color:var(--text-muted, #94a3b8); font-weight:600; }
.qe-tools { display:flex; gap:2px; opacity:.35; transition:opacity .15s; }
.qe-line:hover .qe-tools, .qe-line:focus-within .qe-tools { opacity:1; }
.qe-tools button { background:none; border:0; color:var(--text-muted, #94a3b8); width:28px; height:28px; border-radius:6px; cursor:pointer; display:flex; align-items:center; justify-content:center; }
.qe-tools button:hover { background:rgba(255,255,255,.06); color:var(--text-main, #fff); }
.qe-tools .material-icons { font-size:1.05rem; }
.qe-chip { border:1px solid var(--border, #2d3139); background:none; color:var(--text-muted, #94a3b8); border-radius:999px; padding:3px 10px; font-size:.72rem; font-weight:700; cursor:pointer; }
.qe-chip.on { border-color:rgba(223,165,58,.6); color:var(--gold, #dfa53a); background:rgba(223,165,58,.12); }
.qe-add { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; }
.qe-add button { border:1px dashed var(--border, #2d3139); background:none; color:var(--text-muted, #94a3b8); border-radius:10px; padding:8px 12px; font-size:.82rem; cursor:pointer; display:inline-flex; align-items:center; gap:6px; }
.qe-add button:hover { border-color:var(--gold, #dfa53a); color:var(--gold, #dfa53a); }
.qe-add .material-icons { font-size:1rem; }
.qe-x { background:none; border:0; color:var(--text-muted, #94a3b8); cursor:pointer; border-radius:6px; padding:2px; }
.qe-x:hover { color:var(--text-main, #fff); background:rgba(255,255,255,.06); }
.qe-tot { margin-left:auto; width:min(360px, 100%); }
.qe-tl { display:flex; justify-content:space-between; padding:4px 0; font-size:.9rem; }
.qe-tl.dim { color:var(--text-muted, #94a3b8); }
.qe-tl.big { border-top:1px solid var(--border, #2d3139); margin-top:8px; padding-top:12px; font-size:1.05rem; font-weight:800; }
.qe-tl.big b { color:var(--gold, #dfa53a); font-size:1.4rem; }
.qe-dep { margin-top:10px; padding:8px 12px; border-radius:10px; background:rgba(223,165,58,.08); border:1px solid rgba(223,165,58,.3); font-size:.84rem; display:flex; justify-content:space-between; }
.qe-link { background:none; border:0; color:var(--gold, #dfa53a); cursor:pointer; font-size:.78rem; padding:0; }
.qe-menu { position:fixed; z-index:10010; background:var(--bg-card, #121418); border:1px solid var(--border, #2d3139); border-radius:12px; box-shadow:0 16px 40px rgba(0,0,0,.6); padding:6px; min-width:240px; }
.qe-menu button { display:flex; align-items:center; gap:10px; width:100%; background:none; border:0; color:var(--text-main, #fff); padding:10px 12px; border-radius:8px; font-size:.86rem; cursor:pointer; text-align:left; }
.qe-menu button:hover { background:rgba(255,255,255,.05); }
.qe-menu button.danger { color:#fca5a5; }
.qe-menu .material-icons { font-size:1.1rem; color:var(--text-muted, #94a3b8); }
.qe-menu hr { border:0; border-top:1px solid var(--border, #2d3139); margin:4px 0; }
.qe-modal { position:fixed; inset:0; z-index:10020; background:rgba(0,0,0,.7); display:flex; align-items:center; justify-content:center; padding:16px; }
.qe-dlg { width:min(520px, 100%); max-height:90vh; overflow-y:auto; background:var(--bg-card, #121418); border:1px solid var(--border, #2d3139); border-radius:16px; padding:20px; }
.qe-dlg h3 { margin:0 0 14px; font-size:1.05rem; }
.qe-dlg .qe-in { border-color:var(--border, #2d3139); background:var(--bg-dark, #0d0f12); padding:9px 10px; }
.qe-dlg select.qe-in option { background:#121418; }
.qe-pick { display:flex; flex-direction:column; gap:6px; max-height:55vh; overflow-y:auto; }
.qe-pick button { text-align:left; background:rgba(255,255,255,.03); border:1px solid var(--border, #2d3139); color:var(--text-main, #fff); border-radius:10px; padding:10px 12px; cursor:pointer; font-size:.86rem; }
.qe-pick button:hover { border-color:var(--gold, #dfa53a); }
.qe-pick small { display:block; color:var(--text-muted, #94a3b8); margin-top:2px; }
.qe-ai-side { display:flex; }
@media (max-width: 1180px) { .qe-steps small { display:none; } }
@media (max-width: 980px) { .qe-steps { display:none; } .qe-main .qa { position:fixed; right:0; top:0; z-index:10005; box-shadow:-20px 0 40px rgba(0,0,0,.5); } }
@media (max-width: 640px) { .qe-line { flex-direction:column; } .qe-line .nums { width:auto; flex-direction:row; align-items:center; justify-content:space-between; } .qe-id .c { max-width:160px; } .qe-btn .lbl { display:none; } }
/* Phones: the top bar on two rows (back + client, then total + actions), thin margins, nothing wider than the screen */
@media (max-width: 640px) {
  .qe-top { padding:8px 10px; gap:8px; }
  .qe-id { flex:1 1 calc(100% - 52px); }
  .qe-id .c { max-width:none; font-size:1rem; }
  .qe-acts { flex:1 1 100%; justify-content:flex-end; gap:6px; min-width:0; }
  .qe-toptot { margin-right:auto; padding:3px 9px; }
  .qe-toptot b { font-size:.95rem; }
  .qe-save { min-width:0; font-size:.68rem; }
  .qe-line .nums { flex-wrap:wrap; gap:6px 10px; }
  .qe-lp { flex-wrap:wrap; }
  .qe-btn { height:36px; padding:0 10px; }
  .qe-btn.icon { width:36px; }
  .qe-doc { padding:10px 8px 80px; overflow-x:hidden; }
  .qe-paper { gap:10px; }
  .qe-card, .qd-card { padding:14px 12px; border-radius:14px; }
  .qe-grid { grid-template-columns:1fr; }
  .qe-client { gap:10px; }
  .qe-tot { width:100%; }
  .qe-benefit { margin-left:0; flex-wrap:wrap; }
  .qe-benefit select { max-width:100%; }
  .qe-main .qa { width:100vw; }
}
@media (max-width: 480px) { .qe-save { display:none; } }
`;

let open = null; // the editor currently on screen

/**
 * @param {object|null} item  the quote (with id) or null for a new one
 * @param {{ host: HTMLElement, onClose: () => void, onOpenInvoice?: (invoice) => void }} ctx
 */
/** A new quote starts with the currency question: US clients are quoted in USD, Canadian ones in CAD. */
function askCurrency(ctx, done) {
    const ov = document.createElement('div');
    ov.className = 'qe-modal';
    const where = [ctx.prefill?.clientCompany, ctx.prefill?.clientAddress].filter(Boolean).join(' · ');
    ov.innerHTML = `<div class="qe-dlg" style="max-width:420px;">
        <h3>${L('Devise de la soumission', 'Quote currency')}</h3>
        ${where ? `<div style="color:var(--text-muted, #94a3b8); font-size:.85rem; margin-bottom:10px;">${esc(where)}</div>` : ''}
        <p style="font-size:.88rem; line-height:1.5; margin:0 0 16px;">${L('Client aux États-Unis : USD. Client au Canada : CAD. Tous les prix, la page du client, les courriels et l’acompte Stripe seront dans cette devise.', 'Client in the United States: USD. Client in Canada: CAD. Every price, the client page, the emails and the Stripe deposit use this currency.')}</p>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <button class="qe-btn main" data-cur="CAD" style="justify-content:center; padding:14px;">🇨🇦 CAD</button>
            <button class="qe-btn main" data-cur="USD" style="justify-content:center; padding:14px;">🇺🇸 USD</button>
        </div>
        <div style="display:flex; justify-content:flex-end; margin-top:14px;"><button class="qe-btn" data-x>${L('Annuler', 'Cancel')}</button></div>
    </div>`;
    document.body.appendChild(ov);
    ov.querySelector('[data-x]').addEventListener('click', () => { ov.remove(); ctx.onClose?.(); });
    ov.querySelectorAll('[data-cur]').forEach(b => b.addEventListener('click', () => { ov.remove(); done(b.dataset.cur); }));
}

export function openQuoteEditor(item, ctx) {
    if (!document.getElementById('qe-styles')) {
        const s = document.createElement('style'); s.id = 'qe-styles'; s.textContent = STYLES + DOSSIER_STYLES; document.head.appendChild(s);
    }
    if (!item && !ctx.prefill?.currency) {
        // USD = client outside Canada: no Canadian taxes
        return askCurrency(ctx, (cur) => openQuoteEditor(null, { ...ctx, prefill: { ...(ctx.prefill || {}), currency: cur, ...(cur === 'USD' ? { taxProvince: EXEMPT, taxes: [] } : {}) } }));
    }
    open?.dispose?.();
    const rules = window.salesSettings?.taxRules || [];
    const q = item ? JSON.parse(JSON.stringify(item)) : {
        id: null, number: `Q-${Date.now().toString().slice(-6)}`, status: 'Draft',
        clientName: '', clientCompany: '', clientEmail: '', clientPhone: '', clientAddress: '', clientCity: '',
        clientLanguage: isEn() ? 'en' : 'fr', items: [], taxes: [], notes: '', intro: '',
        scope: { included: '', excluded: '', assumptions: '' }, timeline: '', depositPercent: 30, validDays: 30, followupsEnabled: true,
        aiChat: [], analysis: null, ai: {},
        ...(ctx.prefill || {})
    };
    q.currency = curOf(q); CUR = q.currency;
    const fxIfUsd = () => { if (curOf(q) === 'USD' && !FX) loadFx().then(r => { if (r && root.isConnected) paintTotals(); }); };
    q.items = (q.items || []).filter(i => String(i.desc || '').trim() !== 'Service / Product' || num(i.price) > 0); // old default line
    q.scope = q.scope || { included: '', excluded: '', assumptions: '' };
    q.aiChat = q.aiChat || []; q.ai = q.ai || {};
    // Province: saved one, else the rule whose taxes match the quote's taxes
    if (q.taxProvince === undefined) {
        const sig = (t) => (t || []).map(x => `${x.name}:${num(x.rate)}`).join('|');
        q.taxProvince = (q.taxes || []).length ? (rules.find(r => sig(r.taxes) === sig(q.taxes))?.province || '') : (item ? EXEMPT : '');
    }
    const extraSections = new Set(); // empty sections the user chose to show
    let aiOpen = !q.items.length;
    let autoAsk = !item && ctx.autoAsk ? ctx.autoAsk : null; // sent once to the assistant (quote started from a demo)
    let saveState = q.id ? 'saved' : 'new';
    let saveTimer = null, saving = null, unsub = null, clients = null, editingClient = !q.clientName;
    let dossierEl = null, dossierUi = null;

    const root = document.createElement('div');
    root.className = 'qe';
    ctx.host.innerHTML = '';
    ctx.host.appendChild(root);

    // ---------- computed ----------
    const lineTitle = (it) => String(it.desc || '').split('\n')[0];
    const lineDetails = (it) => String(it.desc || '').split('\n').slice(1).join('\n');
    const setDesc = (it, title, details) => { it.desc = [title, details].filter(s => s !== undefined && s !== '').join('\n'); };
    // One-time project lines, monthly and yearly services are totalled apart (deposit = one-time only), like the client page
    function totals() {
        const sum = (list) => r2(list.reduce((n, i) => n + num(i.qty) * num(i.price), 0));
        const tax = (amount) => (q.taxes || []).map(t => ({ ...t, amount: r2(amount * num(t.rate) / 100) }));
        const subtotal = sum(q.items.filter(i => !i.optional && !i.monthly && !i.yearly));
        const taxes = tax(subtotal);
        const total = r2(subtotal + taxes.reduce((n, t) => n + t.amount, 0));
        const mSub = sum(q.items.filter(i => !i.optional && i.monthly));
        const mTaxes = tax(mSub);
        const ySub = sum(q.items.filter(i => !i.optional && i.yearly));
        const yTaxes = tax(ySub);
        return {
            subtotal, taxes, total, deposit: r2(total * num(q.depositPercent) / 100),
            monthly: { subtotal: mSub, total: r2(mSub + mTaxes.reduce((n, t) => n + t.amount, 0)) },
            yearly: { subtotal: ySub, total: r2(ySub + yTaxes.reduce((n, t) => n + t.amount, 0)) },
            optionalYearly: sum(q.items.filter(i => i.optional && i.yearly)),
            optional: sum(q.items.filter(i => i.optional && !i.monthly && !i.yearly)), optionalMonthly: sum(q.items.filter(i => i.optional && i.monthly))
        };
    }
    const stage = () => q.declined ? 'declined' : q.depositPaidAt ? 'paid' : q.acceptance ? 'accepted' : q.views?.count ? 'opened' : q.sentAt ? 'sent' : 'draft';

    // ---------- saving ----------
    function payload() {
        const t = totals();
        const out = {
            clientName: q.clientName || '', clientCompany: q.clientCompany || '', clientEmail: (q.clientEmail || '').trim(), clientPhone: q.clientPhone || '',
            clientAddress: q.clientAddress || '', clientCity: q.clientCity || '', clientLanguage: q.clientLanguage === 'en' ? 'en' : 'fr',
            number: q.number, currency: curOf(q), status: q.status || 'Draft', notes: q.notes || '', intro: q.intro || '', scope: q.scope, timeline: q.timeline || '',
            items: q.items.map(i => ({ desc: i.desc || '', qty: num(i.qty), price: num(i.price), ...(i.optional ? { optional: true } : {}), ...(i.monthly ? { monthly: true } : i.yearly ? { yearly: true } : {}), ...(i.notes ? { notes: i.notes } : {}), ...(i.benefit ? { benefit: i.benefit } : {}), ...(Number.isInteger(i.phase) ? { phase: i.phase } : {}), ...(num(i.listPrice) > num(i.price) ? { listPrice: num(i.listPrice) } : {}) })),
            dossier: q.dossier || null,
            taxes: (q.taxes || []).map(x => ({ name: x.name, rate: num(x.rate), ...(x.number ? { number: x.number } : {}) })), taxProvince: q.taxProvince || '',
            subtotal: t.subtotal, total: t.total, depositPercent: num(q.depositPercent), paymentPlans: !!q.paymentPlans, validDays: Math.max(1, Math.round(num(q.validDays) || 30)),
            followupsEnabled: q.followupsEnabled !== false, ...(q.clientId !== undefined ? { clientId: q.clientId } : {}), ...(q.leadId ? { leadId: q.leadId } : {}), ...(q.demoId ? { demoId: q.demoId, demoLink: q.demoLink || null } : {}), commitmentMonths: Math.max(0, Math.round(num(q.commitmentMonths))), aiChat: (q.aiChat || []).slice(-60), analysis: q.analysis || null, ai: q.ai || {},
            updatedAt: new Date().toISOString()
        };
        return out;
    }
    const meaningful = () => q.clientName || q.clientCompany || q.items.length || q.intro;
    function changed() {
        if (!meaningful() && !q.id) return;
        saveState = 'pending'; paintSave();
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flush, 900);
    }
    async function flush() {
        clearTimeout(saveTimer); saveTimer = null;
        if (saving) await saving;
        if (saveState !== 'pending' && saveState !== 'error') return;
        if (!meaningful() && !q.id) return;
        saving = (async () => {
            saveState = 'saving'; paintSave();
            try {
                const data = payload();
                if (q.id) await updateDoc(doc(db, 'quotes', q.id), data);
                else { data.createdAt = new Date().toISOString(); q.createdAt = data.createdAt; const ref = await addDoc(collection(db, 'quotes'), data); q.id = ref.id; rememberOpen(q); listen(); }
                saveState = 'saved';
            } catch (e) { console.error('[Quote editor] save', e); saveState = 'error'; }
            paintSave();
        })();
        await saving; saving = null;
    }
    function paintSave() {
        const el = root.querySelector('.qe-save');
        if (!el) return;
        el.className = `qe-save ${saveState === 'error' ? 'err' : ''}`;
        el.textContent = { new: L('Nouveau brouillon', 'New draft'), pending: L('Modifications…', 'Editing…'), saving: L('Enregistrement…', 'Saving…'), saved: L('✓ Enregistré', '✓ Saved'), error: L('⚠ Non enregistré · réessayer', '⚠ Not saved · retry') }[saveState];
    }
    // Live tracking (opened, accepted, deposit…) while the editor is open
    function listen() {
        if (unsub || !q.id) return;
        unsub = onSnapshot(doc(db, 'quotes', q.id), (snap) => {
            if (!snap.exists()) return;
            const d = snap.data();
            let diff = false;
            for (const k of SERVER_FIELDS) if (JSON.stringify(d[k] ?? null) !== JSON.stringify(q[k] ?? null)) { q[k] = d[k]; diff = true; }
            if (d.status && d.status !== q.status && ['Accepted', 'Rejected', 'Sent'].includes(d.status)) { q.status = d.status; diff = true; }
            if (diff) paintTop();
        }, () => { });
    }

    // ---------- top bar ----------
    function stepsHtml() {
        const s = stage();
        const order = ['draft', 'sent', 'opened', 'accepted', 'paid'];
        const at = order.indexOf(s === 'declined' ? 'opened' : s);
        const steps = [
            ['draft', L('Brouillon', 'Draft'), ''],
            ['sent', L('Envoyée', 'Sent'), day(q.sentAt)],
            ['opened', L('Ouverte', 'Opened'), q.views?.count ? `${q.views.count}×` : ''],
            s === 'declined' ? ['declined', L('Refusée', 'Declined'), day(q.declined?.at)] : ['accepted', L('Acceptée', 'Accepted'), day(q.acceptance?.at)],
            ...(num(q.depositPercent) > 0 ? [['paid', L('Acompte payé', 'Deposit paid'), day(q.depositPaidAt)]] : [])
        ];
        return steps.map(([k, label, sub], i) => {
            const done = k === 'declined' ? true : order.indexOf(k) <= at;
            return `${i ? `<div class="qe-bar ${done && k !== 'declined' ? 'done' : ''}"></div>` : ''}<div class="qe-step ${k === 'declined' ? 'bad' : done ? 'done' : ''}" title="${esc(label)}"><i>${k === 'declined' ? '✕' : done ? '✓' : i + 1}</i><span>${label}${sub ? ` <small>${esc(sub)}</small>` : ''}</span></div>`;
        }).join('');
    }
    function mainAction() {
        const s = stage();
        // « Accepted » / « Paid » set by hand in the settings counts too
        const plan = q.id && !q.declined && (s === 'accepted' || s === 'paid' || ['Accepted', 'Paid'].includes(q.status))
            ? `<button class="qe-btn ${(s === 'accepted' || s === 'paid') && q.convertedTo ? 'main' : ''}" data-act="plan" title="${L('Tout ce que le client a accepté, planifié dans un prompt pour Claude Code ou Antigravity', 'Everything the client accepted, planned in a prompt for Claude Code or Antigravity')}"><span class="material-icons">terminal</span><span class="lbl">${L('Prompt de projet', 'Project prompt')}</span></button>` : '';
        if (s === 'accepted' || s === 'paid') return plan + (q.convertedTo
            ? `<button class="qe-btn" data-act="invoice"><span class="material-icons">receipt</span><span class="lbl">${L('Factures', 'Invoices')}</span></button>`
            : `<button class="qe-btn main" data-act="invoice"><span class="material-icons">receipt_long</span><span class="lbl">${L('Facturer', 'Invoice')}</span></button>`);
        if (s === 'draft') return plan + `<button class="qe-btn main" data-act="send"><span class="material-icons">send</span><span class="lbl">${L('Envoyer au client', 'Send to client')}</span></button>`;
        return plan + `<button class="qe-btn main" data-act="send"><span class="material-icons">forward_to_inbox</span><span class="lbl">${L('Renvoyer', 'Send again')}</span></button>`;
    }
    function paintTop() {
        const top = root.querySelector('.qe-top');
        top.innerHTML = `
            <button class="qe-btn icon" data-act="close" title="${L('Fermer', 'Close')} (Échap)"><span class="material-icons">arrow_back</span></button>
            <div class="qe-id"><div class="n">${L('Soumission', 'Quote')} ${esc(q.number)} · <span style="color:var(--gold, #dfa53a);">${curOf(q)}</span></div><div class="c">${esc(q.clientCompany || q.clientName || L('Nouveau client', 'New client'))}</div></div>
            <div class="qe-steps">${stepsHtml()}</div>
            <div class="qe-acts">
                <div class="qe-toptot" id="qe-toptot" title="${L('Total du projet, taxes incluses (options non cochées exclues)', 'Project total, taxes included (unselected options excluded)')}">${topTotalHtml()}</div>
                <span class="qe-save" data-act="retry"></span>
                <button class="qe-btn ai ${aiOpen ? 'on' : ''}" data-act="ai" title="${L('Assistant IA', 'AI assistant')}"><span class="material-icons">auto_awesome</span><span class="lbl">${L('Assistant IA', 'AI assistant')}</span></button>
                <button class="qe-btn icon" data-act="chat" title="${L('Discuter avec le client', 'Chat with the client')}"><span class="material-icons">forum</span></button>
                <button class="qe-btn icon" data-act="clientView" title="${L('Voir comme le client', 'View as the client')}"><span class="material-icons">visibility</span></button>
                <button class="qe-btn icon" data-act="settings" title="${L('Paramètres', 'Settings')}"><span class="material-icons">tune</span></button>
                <button class="qe-btn icon" data-act="more" title="${L('Plus d\'actions', 'More actions')}"><span class="material-icons">more_horiz</span></button>
                ${mainAction()}
            </div>`;
        paintSave();
    }

    // ---------- document ----------
    function clientHtml() {
        if (editingClient) {
            const f = (k, label, ph = '', type = 'text') => `<label><span class="qe-lbl">${label}</span><input class="qe-in qe-field" type="${type}" data-c="${k}" value="${esc(q[k] || '')}" placeholder="${esc(ph)}"></label>`;
            return `<div class="qe-card">
                <div class="qe-h"><span>${L('Client', 'Client')}</span>${q.clientName ? `<button class="qe-link" data-act="clientDone">${L('Terminé', 'Done')}</button>` : ''}</div>
                <div class="qe-search" style="margin-bottom:12px;">
                    <input class="qe-in qe-field" id="qe-find" placeholder="${L('Chercher dans le CRM (nom ou entreprise)…', 'Search the CRM (name or company)…')}" autocomplete="off">
                    <div class="qe-results" id="qe-found" style="display:none;"></div>
                </div>
                <div class="qe-grid">
                    ${f('clientName', L('Nom du contact', 'Contact name'))}${f('clientCompany', L('Entreprise', 'Company'))}
                    ${f('clientEmail', L('Courriel', 'Email'), '', 'email')}${f('clientPhone', L('Téléphone', 'Phone'), '', 'tel')}
                    ${f('clientAddress', L('Adresse', 'Address'))}${f('clientCity', L('Ville, province', 'City, province'))}
                </div>
            </div>`;
        }
        const lines = [q.clientCompany && q.clientName ? q.clientName : '', [q.clientEmail, q.clientPhone].filter(Boolean).join(' · '), [q.clientAddress, q.clientCity].filter(Boolean).join(', ')].filter(Boolean);
        return `<div class="qe-card qe-client">
            <span class="material-icons" style="color:var(--gold, #dfa53a); font-size:2rem;">storefront</span>
            <div class="who"><b>${esc(q.clientCompany || q.clientName)}</b>${lines.map(l => `<div>${esc(l)}</div>`).join('')}
                ${q.lastSend?.at ? `<div style="color:#3ecf8e;">✓ ${L('Dernier envoi', 'Last sent')} : ${esc(sendWhen(q.lastSend.at))} → ${esc(q.lastSend.to)}${q.lastSend.cc?.length ? ` · CC ${esc(q.lastSend.cc.join(', '))}` : ''}</div>` : ''}
                ${!q.clientEmail ? `<div style="color:#f5a524;">⚠ ${L('Pas de courriel : nécessaire pour envoyer la soumission', 'No email: needed to send the quote')}</div>` : ''}</div>
            <button class="qe-btn" data-act="editClient"><span class="material-icons">edit</span><span class="lbl">${L('Modifier', 'Edit')}</span></button>
        </div>`;
    }
    function lineHtml(it, i) {
        const total = r2(num(it.qty) * num(it.price));
        return `<div class="qe-line ${it.optional ? 'opt' : ''}" data-i="${i}">
            <div class="body">
                <input class="qe-in title" data-f="title" value="${esc(lineTitle(it))}" placeholder="${L('Titre de la ligne (ex. Site web 5 pages)', 'Line title (e.g. 5-page website)')}">
                <textarea class="qe-ta details" data-f="details" rows="1" placeholder="${L('Ce qui est inclus : une puce par ligne, commencez par « - »', 'What is included: one bullet per line, start with "- "')}">${esc(lineDetails(it))}</textarea>
                <div class="qe-benefit"><span class="material-icons">east</span><input class="qe-in" data-f="benefit" value="${esc(it.benefit || '')}" placeholder="${L('Ce que ça change pour le client (sans jargon)', 'What it changes for the client (no jargon)')}">
                    ${(q.dossier?.phases || []).length ? `<select data-f="phase" title="${L('Étape de la stratégie', 'Strategy step')}">${q.dossier.phases.map((ph, k) => `<option value="${k}" ${Number(it.phase) === k ? 'selected' : ''}>${k + 1}. ${esc(ph.title || L('Étape', 'Step'))}</option>`).join('')}</select>` : ''}</div>
                <div style="display:flex; align-items:center; gap:8px; margin-top:4px; padding-left:8px;">
                    <button class="qe-chip ${it.monthly ? 'on' : ''}" data-act="monthly" title="${L('Service mensuel : le prix est par mois, affiché à part du projet', 'Monthly service: the price is per month, shown apart from the project')}">${it.monthly ? L('✓ Mensuel', '✓ Monthly') : L('+ Mensuel', '+ Monthly')}</button>
                    <button class="qe-chip ${it.yearly ? 'on' : ''}" data-act="yearly" title="${L('Service annuel : le prix est par an (domaine, boîte courriel), affiché à part du projet', 'Yearly service: the price is per year (domain, mailbox), shown apart from the project')}">${it.yearly ? L('✓ Annuel', '✓ Yearly') : L('+ Annuel', '+ Yearly')}</button>
                    <button class="qe-chip ${it.optional ? 'on' : ''}" data-act="opt" title="${L('Option : hors du total, le client peut l\'ajouter sur sa page', 'Optional: not in the total, the client can add it on their page')}">${it.optional ? L('✓ Option', '✓ Optional') : L('+ Option', '+ Optional')}</button>
                    <div class="qe-tools">
                        <button data-act="up" title="${L('Monter', 'Move up')}" ${i === 0 ? 'disabled' : ''}><span class="material-icons">arrow_upward</span></button>
                        <button data-act="down" title="${L('Descendre', 'Move down')}" ${i === q.items.length - 1 ? 'disabled' : ''}><span class="material-icons">arrow_downward</span></button>
                        <button data-act="dup" title="${L('Dupliquer', 'Duplicate')}"><span class="material-icons">content_copy</span></button>
                        <button data-act="del" title="${L('Supprimer', 'Delete')}"><span class="material-icons">delete_outline</span></button>
                    </div>
                </div>
            </div>
            <div class="nums">
                <div class="qe-qp"><input class="qe-in qe-field" data-f="qty" type="number" step="any" min="0" value="${num(it.qty)}" title="${L('Quantité', 'Quantity')}"><span>×</span><input class="qe-in qe-field p" data-f="price" type="number" step="0.01" value="${num(it.price)}" title="${L('Prix unitaire avant taxes', 'Unit price before tax')}"><span>${curOf(q)}${it.monthly ? L(' / mois', ' / mo') : it.yearly ? L(' / an', ' / yr') : ''}</span></div>
                <div class="qe-lp" title="${L('Forfait : valeur à la carte d\u2019une unité. Le client voit ce prix barré et son économie.', 'Pack: à la carte value of one unit. The client sees it struck through with the savings.')}"><span>${L('Valeur à la carte', 'À la carte value')}</span><input class="qe-in" data-f="listPrice" type="number" step="0.01" min="0" value="${it.listPrice || ''}" placeholder="—"></div>
                <div class="qe-lt ${it.optional ? 'opt' : ''}" data-total><span>${money(total)}</span>${it.monthly || it.yearly ? `<small style="color:var(--text-muted, #94a3b8); font-weight:600;">${it.monthly ? L(' / mois', ' / month') : L(' / an', ' / year')}</small>` : ''}</div>
            </div>
        </div>`;
    }
    const SECTIONS = () => [
        ['included', L('Ce qui est inclus', 'What is included'), () => q.scope.included, (v) => { q.scope.included = v; }],
        ['excluded', L('Non inclus', 'Not included'), () => q.scope.excluded, (v) => { q.scope.excluded = v; }],
        ['assumptions', L('Hypothèses', 'Assumptions'), () => q.scope.assumptions, (v) => { q.scope.assumptions = v; }],
        ['timeline', L('Échéancier', 'Timeline'), () => q.timeline, (v) => { q.timeline = v; }],
        ['notes', L('Conditions (paiement, révisions…)', 'Conditions (payment, revisions…)'), () => q.notes, (v) => { q.notes = v; }]
    ];
    function sectionsHtml() {
        const all = SECTIONS();
        const shown = all.filter(([k, , get]) => (get() || '').trim() || extraSections.has(k));
        const hidden = all.filter(s => !shown.includes(s));
        return `${shown.length ? `<div class="qe-card"><div class="qe-grid" style="grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:16px;">${shown.map(([k, label, get]) => `
            <div><div class="qe-h"><span>${label}</span><button class="qe-x" data-act="hideSec" data-k="${k}" title="${L('Retirer', 'Remove')}"><span class="material-icons" style="font-size:16px;">close</span></button></div>
            <textarea class="qe-ta qe-field" data-s="${k}" rows="2">${esc(get() || '')}</textarea></div>`).join('')}</div></div>` : ''}
            ${hidden.length ? `<div class="qe-add" style="margin-top:0;">${hidden.map(([k, label]) => `<button data-act="addSec" data-k="${k}"><span class="material-icons">add</span>${label}</button>`).join('')}</div>` : ''}`;
    }
    function totalsHtml() {
        const t = totals();
        const prov = q.taxProvince === EXEMPT ? L('Aucune taxe', 'No tax') : q.taxProvince || L('Choisir la province', 'Pick the province');
        return `<div class="qe-tot">
            <div class="qe-tl"><span>${t.monthly.subtotal || t.yearly.subtotal ? L('Projet (paiement unique)', 'Project (one-time)') : L('Sous-total', 'Subtotal')}</span><b>${money(t.subtotal)}</b></div>
            ${t.taxes.map(x => `<div class="qe-tl dim"><span>${esc(x.name)} (${String(num(x.rate)).replace('.', isEn() ? '.' : ',')} %)</span><span>${money(x.amount)}</span></div>`).join('')}
            <div class="qe-tl dim"><span>${L('Devise', 'Currency')} : <b style="color:var(--gold, #dfa53a);">${curOf(q)}</b> · ${L('Taxes', 'Taxes')} : ${esc(prov)}</span><button class="qe-link" data-act="settings">${L('modifier', 'change')}</button></div>
            <div class="qe-tl big"><span>${L('Total', 'Total')}</span><b>${money(t.total)}</b></div>
            ${t.subtotal > 0 ? `<div class="qe-dep" style="align-items:center;"><span style="display:flex; align-items:center; gap:6px;">${L('Acompte', 'Deposit')}<input class="qe-in qe-field" id="qe-dep-pct" type="number" min="0" max="100" step="5" value="${num(q.depositPercent)}" title="${L('Pourcentage du projet payé à l’acceptation (0 = aucun acompte)', 'Share of the project paid on acceptance (0 = no deposit)')}" style="width:62px; padding:3px 6px; text-align:right;">%${L(' à l’acceptation', ' on acceptance')}</span><b data-dep>${t.deposit > 0 ? money(t.deposit) : L('Aucun', 'None')}</b></div>` : ''}
            ${plansHtml(t)}
            ${t.monthly.subtotal ? `<div class="qe-tl" style="margin-top:12px; padding:10px 12px; border-radius:10px; border:1px solid var(--border, #2d3139); background:rgba(255,255,255,.03);"><span>${L('Services mensuels', 'Monthly services')}${num(q.commitmentMonths) ? `<br><small style="color:var(--text-muted, #94a3b8);">${L(`engagement ${num(q.commitmentMonths)} mois`, `${num(q.commitmentMonths)}-month commitment`)}</small>` : ''}</span><span style="text-align:right;"><b>${money(t.monthly.subtotal)}${L(' / mois', ' / month')}</b><br><small style="color:var(--text-muted, #94a3b8);">${money(t.monthly.total)} ${L('taxes incl.', 'incl. taxes')}</small></span></div>` : ''}
            ${t.yearly.subtotal ? `<div class="qe-tl" style="margin-top:12px; padding:10px 12px; border-radius:10px; border:1px solid var(--border, #2d3139); background:rgba(255,255,255,.03);"><span>${L('Services annuels', 'Yearly services')}</span><span style="text-align:right;"><b>${money(t.yearly.subtotal)}${L(' / an', ' / year')}</b><br><small style="color:var(--text-muted, #94a3b8);">${money(t.yearly.total)} ${L('taxes incl.', 'incl. taxes')}</small></span></div>` : ''}
            ${fxHtml(t)}
            ${t.optional + t.optionalMonthly + t.optionalYearly > 0 ? `<div class="qe-tl dim" style="font-size:.78rem; margin-top:6px;"><span>${L('Options proposées (hors total)', 'Options offered (not in total)')}</span><span>${[t.optional ? `+ ${money(t.optional)}` : '', t.optionalMonthly ? `+ ${money(t.optionalMonthly)}${L(' / mois', ' / mo')}` : '', t.optionalYearly ? `+ ${money(t.optionalYearly)}${L(' / an', ' / yr')}` : ''].filter(Boolean).join(' · ')}</span></div>` : ''}
        </div>`;
    }
    // Cash vs. 6 / 12 monthly payments (interest on the total taxes included, no deposit with a plan)
    function plansHtml(t) {
        if (!(t.total > 0)) return '';
        const on = !!q.paymentPlans;
        const pct = (n) => String(n).replace('.', isEn() ? '.' : ',');
        const toggle = `<button class="qe-chip ${on ? 'on' : ''}" data-act="plans" title="${L('Proposer au client de payer le projet en 6 ou 12 mensualités', 'Offer the client to pay the project in 6 or 12 monthly payments')}">${on ? L('✓ Plans de paiement', '✓ Payment plans') : L('+ Plans de paiement', '+ Payment plans')}</button>`;
        if (!on) return `<div style="margin-top:10px; text-align:right;">${toggle}</div>`;
        const row = (label, sub, amount, small) => `<div class="qe-tl" style="margin:0; padding:7px 0; border-top:1px solid var(--border, #2d3139);"><span>${label}${sub ? `<br><small style="color:var(--text-muted, #94a3b8);">${sub}</small>` : ''}</span><span style="text-align:right;"><b>${amount}</b>${small ? `<br><small style="color:var(--text-muted, #94a3b8);">${small}</small>` : ''}</span></div>`;
        return `<div class="qe-plans" style="margin-top:12px; padding:10px 12px; border-radius:10px; border:1px solid var(--border, #2d3139); background:rgba(255,255,255,.03); font-size:.86rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;"><b>${L('Modes de paiement', 'Payment options')}</b>${toggle}</div>
            <div class="qe-tl" style="margin:0; padding:7px 0;"><span>${L('Comptant', 'Pay in full')}${t.deposit > 0 ? `<br><small style="color:var(--text-muted, #94a3b8);">${L(`acompte ${pct(num(q.depositPercent))} % à l’acceptation`, `${pct(num(q.depositPercent))}% deposit on acceptance`)}</small>` : ''}</span><b>${money(t.total)}</b></div>
            ${paymentPlansOf(t.total).map(p => row(L(`${p.months} mois · ${pct(p.rate)} %`, `${p.months} months · ${pct(p.rate)}%`), L(`Total financé ${money(p.financed)}`, `Total financed ${money(p.financed)}`), `${money(p.monthly)}${L(' / mois', ' / month')}`, L(`intérêts ${money(p.interest)}`, `interest ${money(p.interest)}`))).join('')}
            <div style="color:var(--text-muted, #94a3b8); font-size:.72rem; margin-top:6px;">${L('Intérêt simple sur le total taxes incluses, sans acompte. Services mensuels et annuels non inclus.', 'Simple interest on the total including taxes, no deposit. Monthly and yearly services not included.')}</div>
        </div>`;
    }
    function paintDoc() {
        const paper = root.querySelector('.qe-paper');
        const scroll = root.querySelector('.qe-doc').scrollTop;
        paper.innerHTML = `
            ${clientHtml()}
            <div class="qe-card">
                <div class="qe-h"><span>${L('Message au client', 'Message to the client')}</span></div>
                <textarea class="qe-ta" data-s="intro" rows="2" placeholder="${L('Quelques phrases chaleureuses qui reformulent le besoin du client et ce que vous proposez. (L\'assistant IA peut l\'écrire.)', 'A few warm sentences restating the client\'s need and what you propose. (The AI assistant can write it.)')}">${esc(q.intro || '')}</textarea>
            </div>
            <div id="qe-dossier-slot"></div>
            <div class="qe-card">
                <div class="qe-h"><span>${L('Ce que nous proposons', 'What we propose')}</span></div>
                <div class="qe-lines">${q.items.length ? q.items.map(lineHtml).join('') : `<div style="color:var(--text-muted, #94a3b8); font-size:.88rem; padding:6px 0;">${L('Aucune ligne pour l\'instant. Ajoutez-en une, partez d\'un modèle, ou décrivez le projet à l\'assistant IA.', 'No lines yet. Add one, start from a template, or describe the project to the AI assistant.')}</div>`}</div>
                <div class="qe-add">
                    <button data-act="addLine"><span class="material-icons">add</span>${L('Ligne', 'Line')}</button>
                    <button data-act="fromTemplate"><span class="material-icons">library_books</span>${L('Depuis un modèle', 'From a template')}</button>
                    <button data-act="fromSnippet"><span class="material-icons">short_text</span>${L('Texte réutilisable', 'Reusable text')}</button>
                    ${!aiOpen ? `<button data-act="ai"><span class="material-icons">auto_awesome</span>${L('Demander à l\'IA', 'Ask the AI')}</button>` : ''}
                </div>
                <div style="border-top:1px solid var(--border, #2d3139); margin-top:16px; padding-top:14px;" id="qe-totals">${totalsHtml()}</div>
            </div>
            ${sectionsHtml()}`;
        // The dossier panel is one element kept across repaints (it may be busy writing or generating images)
        if (!dossierEl) {
            dossierEl = document.createElement('div');
            dossierUi = mountDossier(dossierEl, q, {
                apiBase: API_BASE, getToken: token, flush: async () => { saveState = 'pending'; await flush(); },
                getQuote: () => ({ ...payload(), clientCity: q.clientCity }),
                onChange: changed, onLines: () => paintDoc()
            });
        } else dossierUi.paint();
        paper.querySelector('#qe-dossier-slot').replaceWith(dossierEl);
        root.querySelector('.qe-doc').scrollTop = scroll;
        paper.querySelectorAll('.qe-ta').forEach(autosize);
        paintTopTotal();
    }
    const autosize = (ta) => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; };
    // Always-visible total in the top bar: project total (taxes incl.) + monthly services
    function topTotalHtml() {
        const t = totals();
        // USD already reads "US$" / "$ US"; CAD gets its code so it is never mistaken for USD
        return `<b>${money(t.total)}${curOf(q) === 'CAD' ? ' <span style="font-size:.7rem; font-weight:700;">CAD</span>' : ''}</b>${t.monthly.subtotal || t.yearly.subtotal ? `<small>${[t.monthly.subtotal ? `+ ${money(t.monthly.total)}${L(' / mois', ' / mo')}` : '', t.yearly.subtotal ? `+ ${money(t.yearly.total)}${L(' / an', ' / yr')}` : ''].filter(Boolean).join(' ')}</small>` : `<small>${L('Total', 'Total')}${(q.taxes || []).length ? L(', taxes incl.', ', tax incl.') : ''}</small>`}${curOf(q) === 'USD' && FX ? `<small title="${L('Taux Banque du Canada', 'Bank of Canada rate')} ${FX.date}">≈ ${cad(t.total * FX.rate)} CAD</small>` : ''}`;
    }
    // CAD equivalent of a USD quote (for Benjamin only)
    function fxHtml(t) {
        if (curOf(q) !== 'USD') return '';
        if (!FX) return `<div class="qe-tl dim" style="font-size:.78rem; margin-top:10px;"><span>${L('Équivalent en CAD : taux en chargement…', 'CAD equivalent: loading rate…')}</span></div>`;
        const rate = String(FX.rate).replace('.', isEn() ? '.' : ',');
        return `<div style="margin-top:12px; padding:10px 12px; border-radius:10px; border:1px dashed var(--border, #2d3139); font-size:.82rem;">
            <div class="qe-tl" style="margin:0 0 4px;"><span><span class="material-icons" style="font-size:.95rem; vertical-align:-3px; color:var(--text-muted, #94a3b8);">lock</span> ${L('Pour vous : équivalent en CAD', 'For you: CAD equivalent')}</span><b>${cad(t.total * FX.rate)}</b></div>
            ${t.deposit > 0 ? `<div class="qe-tl dim" style="margin:0;"><span>${L('Acompte', 'Deposit')}</span><span>${cad(t.deposit * FX.rate)}</span></div>` : ''}
            ${t.monthly.subtotal ? `<div class="qe-tl dim" style="margin:0;"><span>${L('Mensuel', 'Monthly')}</span><span>${cad(t.monthly.total * FX.rate)}${L(' / mois', ' / mo')}</span></div>` : ''}
            ${t.yearly.subtotal ? `<div class="qe-tl dim" style="margin:0;"><span>${L('Annuel', 'Yearly')}</span><span>${cad(t.yearly.total * FX.rate)}${L(' / an', ' / yr')}</span></div>` : ''}
            <div style="color:var(--text-muted, #94a3b8); font-size:.72rem; margin-top:4px;">${L(`Taux Banque du Canada du ${FX.date} : 1 USD = ${rate} CAD. Non affiché au client.`, `Bank of Canada rate of ${FX.date}: 1 USD = ${rate} CAD. Not shown to the client.`)}</div>
        </div>`;
    }
    function paintTopTotal() { const el = root.querySelector('#qe-toptot'); if (el) el.innerHTML = topTotalHtml(); }
    const paintTotals = () => { const el = root.querySelector('#qe-totals'); if (el) el.innerHTML = totalsHtml(); paintTopTotal(); };

    // ---------- AI panel ----------
    async function paintAi() {
        root.querySelector('.qa')?.remove();
        const { openQuoteAssistant, closeQuoteAssistant } = await import('./quote_assistant.js?v=20261118a');
        closeQuoteAssistant();
        if (!aiOpen) return;
        openQuoteAssistant({
            host: root.querySelector('.qe-main'), apiBase: API_BASE, getToken: token,
            getQuote: () => ({ ...payload(), clientCity: q.clientCity }),
            applyPatch: applyAi, state: q, onChange: changed, onClose: () => { aiOpen = false; paintTop(); paintDoc(); },
            autoMessage: autoAsk
        });
        autoAsk = null;
    }
    function applyAi(p) {
        if (p.items) q.items = p.items.map((i, k) => {
            // The assistant may drop benefit / phase: keep the ones of the same line (same title) if it does
            const old = q.items.find(o => lineTitle(o) === String(i.desc || '').split('\n')[0]) || {};
            const benefit = i.benefit || old.benefit, phase = Number.isInteger(i.phase) ? i.phase : old.phase;
            return { desc: i.desc, qty: num(i.qty), price: num(i.price), ...(i.optional ? { optional: true } : {}), ...(i.monthly ? { monthly: true } : i.yearly ? { yearly: true } : {}), ...(benefit ? { benefit } : {}), ...(Number.isInteger(phase) ? { phase } : {}), ...(num(i.listPrice) > num(i.price) ? { listPrice: num(i.listPrice) } : {}) };
        });
        if ('commitmentMonths' in p) q.commitmentMonths = p.commitmentMonths;
        if ('intro' in p) q.intro = p.intro;
        if ('notes' in p) q.notes = p.notes;
        if ('timeline' in p) q.timeline = p.timeline;
        if (p.scope) q.scope = { ...q.scope, ...p.scope };
        if ('depositPercent' in p) q.depositPercent = p.depositPercent;
        if ('validDays' in p) q.validDays = p.validDays;
        if (p.client) {
            const c = p.client;
            const map = { name: 'clientName', company: 'clientCompany', email: 'clientEmail', phone: 'clientPhone', city: 'clientCity' };
            for (const [k, f] of Object.entries(map)) if (c[k]) q[f] = c[k];
            if (c.language) q.clientLanguage = c.language;
            if (c.province && rules.some(r => r.province === c.province)) setProvince(c.province);
            if (q.clientName) editingClient = false;
        }
        paintTop(); paintDoc(); changed();
    }

    // ---------- actions ----------
    function setProvince(p) {
        q.taxProvince = p;
        const rule = rules.find(r => r.province === p);
        q.taxes = p === EXEMPT || !rule ? [] : rule.taxes.map(t => ({ name: t.name, rate: num(t.rate), ...(t.number ? { number: t.number } : {}) }));
    }
    async function loadClients() {
        if (clients) return clients;
        const snap = await getDocs(collection(db, 'clients'));
        clients = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        return clients;
    }
    function pickClient(c) {
        q.clientName = c.name || ''; q.clientCompany = c.company || ''; q.clientEmail = c.email || ''; q.clientPhone = c.phone || '';
        q.clientAddress = c.address || ''; q.clientCity = [c.city, c.state].filter(Boolean).join(', ') + (c.zip ? ` ${c.zip}` : '');
        q.clientLanguage = c.preferredLanguage === 'en' ? 'en' : 'fr'; q.clientId = c.id;
        const prov = c.defaultTaxProvince || rules.find(r => `${c.state || ''} ${c.city || ''}`.toLowerCase().includes(String(r.province).toLowerCase()))?.province;
        if (prov && rules.some(r => r.province === prov)) setProvince(prov);
        editingClient = false;
        paintTop(); paintDoc(); changed();
    }
    function menu(anchor, items) {
        document.querySelector('.qe-menu')?.remove();
        const m = document.createElement('div');
        m.className = 'qe-menu';
        m.innerHTML = items.map(x => x === '-' ? '<hr>' : `<button class="${x.danger ? 'danger' : ''}" data-k="${x.k}"><span class="material-icons">${x.icon}</span>${x.label}</button>`).join('');
        document.body.appendChild(m);
        const r = anchor.getBoundingClientRect();
        m.style.top = `${r.bottom + 6}px`;
        m.style.left = `${Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth))}px`;
        const close = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', close, true); } };
        setTimeout(() => document.addEventListener('mousedown', close, true));
        m.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { m.remove(); document.removeEventListener('mousedown', close, true); items.find(x => x.k === b.dataset.k).run(); }));
    }
    function dialog(html, bind) {
        const ov = document.createElement('div');
        ov.className = 'qe-modal';
        ov.innerHTML = `<div class="qe-dlg">${html}</div>`;
        document.body.appendChild(ov);
        const close = () => ov.remove();
        ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
        ov.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', close));
        bind(ov, close);
        return close;
    }
    function settings(onDone) {
        const sel = (v, opts) => opts.map(([val, label]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(label)}</option>`).join('');
        dialog(`
            <h3>${L('Paramètres de la soumission', 'Quote settings')}</h3>
            <div class="qe-grid" style="grid-template-columns:1fr 1fr;">
                <label><span class="qe-lbl">${L('Numéro', 'Number')}</span><input class="qe-in" name="number" value="${esc(q.number)}"></label>
                <label><span class="qe-lbl">${L('Langue du document', 'Document language')}</span><select class="qe-in" name="lang">${sel(q.clientLanguage, [['fr', 'Français'], ['en', 'English']])}</select></label>
                <label style="grid-column:1/-1;"><span class="qe-lbl">${L('Devise (client aux États-Unis = USD)', 'Currency (client in the US = USD)')}</span><select class="qe-in" name="cur" ${q.acceptance || q.depositPaidAt ? 'disabled' : ''}>${sel(curOf(q), [['CAD', L('CAD, dollar canadien', 'CAD, Canadian dollar')], ['USD', L('USD, dollar américain', 'USD, US dollar')]])}</select></label>
                <label style="grid-column:1/-1;"><span class="qe-lbl">${L('Taxes (province du client)', 'Taxes (client province)')}</span><select class="qe-in" name="prov">${sel(q.taxProvince, [['', L('— Choisir —', '— Pick —')], ...rules.map(r => [r.province, `${r.province} · ${r.taxes.map(t => `${t.name} ${t.rate} %`).join(' + ')}`]), [EXEMPT, L('Aucune taxe (client hors Canada)', 'No tax (client outside Canada)')]])}</select></label>
                <label><span class="qe-lbl">${L('Acompte (%)', 'Deposit (%)')}</span><input class="qe-in" name="dep" type="number" min="0" max="100" step="5" value="${num(q.depositPercent)}"></label>
                <label><span class="qe-lbl">${L('Validité (jours)', 'Valid for (days)')}</span><input class="qe-in" name="valid" type="number" min="1" max="180" value="${num(q.validDays) || 30}"></label>
                <label style="grid-column:1/-1;"><span class="qe-lbl">${L('Engagement pour les services mensuels (mois, 0 = aucun)', 'Commitment for monthly services (months, 0 = none)')}</span><input class="qe-in" name="commit" type="number" min="0" max="60" value="${num(q.commitmentMonths)}"></label>
                <label style="grid-column:1/-1; display:flex; gap:10px; align-items:flex-start; font-size:.85rem; cursor:pointer;"><input type="checkbox" name="fu" ${q.followupsEnabled === false ? '' : 'checked'} style="margin-top:3px;"><span>${L('Relances automatiques au client après 3 et 7 jours sans réponse', 'Automatic follow-ups to the client after 3 and 7 days without answer')}</span></label>
                <label style="grid-column:1/-1;"><span class="qe-lbl">${L('Statut (si le client a répondu autrement qu\'en ligne)', 'Status (if the client answered outside the page)')}</span><select class="qe-in" name="status">${sel(q.status, [['Draft', L('Brouillon', 'Draft')], ['Sent', L('Envoyée', 'Sent')], ['Accepted', L('Acceptée', 'Accepted')], ['Rejected', L('Refusée', 'Declined')], ['Paid', L('Payée', 'Paid')]])}</select></label>
            </div>
            ${rules.length ? '' : `<div style="color:#f5a524; font-size:.8rem; margin-top:10px;">${L('Aucune règle de taxes : ajoutez-les dans Ventes › Paramètres.', 'No tax rules: add them in Sales › Settings.')}</div>`}
            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px;"><button class="qe-btn" data-x>${L('Annuler', 'Cancel')}</button><button class="qe-btn main" data-ok>${L('Appliquer', 'Apply')}</button></div>`,
            (ov, close) => ov.querySelector('[data-ok]').addEventListener('click', () => {
                const v = (n) => ov.querySelector(`[name=${n}]`);
                if (onDone && !v('prov').value) {
                    v('prov').style.outline = '2px solid #ef4444'; v('prov').focus();
                    return window.showToast?.(L('Choisissez la province pour les taxes (ou « Aucune taxe »).', 'Pick the tax province (or "No tax").'), 'error');
                }
                q.number = v('number').value.trim() || q.number;
                q.clientLanguage = v('lang').value;
                if (!v('cur').disabled && v('cur').value !== curOf(q)) {
                    // Only the label changes: the prices are not converted
                    q.currency = v('cur').value; CUR = q.currency; fxIfUsd();
                    window.showToast?.(L(`Devise : ${q.currency}. Les prix ne sont pas convertis : vérifiez-les.`, `Currency: ${q.currency}. Prices are not converted: check them.`), 'info');
                }
                if (v('prov').value !== q.taxProvince) setProvince(v('prov').value);
                q.depositPercent = Math.min(100, Math.max(0, num(v('dep').value)));
                q.validDays = Math.min(180, Math.max(1, Math.round(num(v('valid').value)) || 30));
                q.commitmentMonths = Math.min(60, Math.max(0, Math.round(num(v('commit').value))));
                q.followupsEnabled = v('fu').checked;
                q.status = v('status').value;
                close(); paintTop(); paintDoc(); changed();
                if (onDone && q.taxProvince) onDone();
            }));
    }
    async function fromTemplate() {
        const snap = await getDocs(collection(db, 'quote_templates'));
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        dialog(`<h3>${L('Ajouter depuis un modèle', 'Add from a template')}</h3>
            <div class="qe-pick">${list.length ? list.map(t => `<button data-t="${t.id}"><b>${esc(t.name)}</b><small>${(t.items || []).length} ${L('ligne(s)', 'line(s)')} · ${money((t.items || []).reduce((n, i) => n + num(i.qty) * num(i.price), 0))}</small></button>`).join('') : `<div style="color:var(--text-muted, #94a3b8);">${L('Aucun modèle. Enregistrez une soumission comme modèle depuis le menu ⋯.', 'No template. Save a quote as a template from the ⋯ menu.')}</div>`}</div>
            <div style="display:flex; justify-content:flex-end; margin-top:14px;"><button class="qe-btn" data-x>${L('Fermer', 'Close')}</button></div>`,
            (ov, close) => ov.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
                const t = list.find(x => x.id === b.dataset.t);
                q.items.push(...(t.items || []).map(i => ({ desc: i.desc || '', qty: num(i.qty) || 1, price: num(i.price), ...(i.optional ? { optional: true } : {}) })));
                if (t.notes && !q.notes) q.notes = t.notes;
                close(); paintDoc(); changed();
            })));
    }
    function fromSnippet() {
        const snippets = window.salesSettings?.snippets || {};
        const keys = Object.keys(snippets);
        dialog(`<h3>${L('Ajouter un texte réutilisable', 'Add a reusable text')}</h3>
            <input class="qe-in" id="qe-snf" placeholder="${L('Filtrer…', 'Filter…')}" style="margin-bottom:10px;">
            <div class="qe-pick">${keys.map(k => `<button data-k="${esc(k)}"><b>${esc(k)}</b><small>${esc(String(snippets[k]).slice(0, 120))}</small></button>`).join('') || `<div style="color:var(--text-muted, #94a3b8);">${L('Aucun texte : ajoutez-en dans Ventes › Paramètres.', 'No text: add some in Sales › Settings.')}</div>`}</div>
            <div style="display:flex; justify-content:flex-end; margin-top:14px;"><button class="qe-btn" data-x>${L('Fermer', 'Close')}</button></div>`,
            (ov, close) => {
                const f = ov.querySelector('#qe-snf');
                f.focus();
                f.addEventListener('input', () => ov.querySelectorAll('[data-k]').forEach(b => { b.style.display = b.textContent.toLowerCase().includes(f.value.toLowerCase()) ? '' : 'none'; }));
                ov.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => {
                    q.items.push({ desc: `${b.dataset.k}\n- ${snippets[b.dataset.k]}`, qty: 1, price: 0 });
                    close(); paintDoc(); changed();
                    root.querySelector(`.qe-line[data-i="${q.items.length - 1}"] [data-f=price]`)?.focus();
                }));
            });
    }
    /** Confirmation before sending, with the CC field. Resolves the list of copies, or null when cancelled. */
    function askSend(t, again) {
        const KEY = 'qe_send_cc';
        let saved = null;
        try { saved = localStorage.getItem(KEY); } catch (_) { }
        const val = saved ?? (auth.currentUser?.email || '');
        return new Promise(resolve => {
            let result = null;
            const close = dialog(`
                <h3>${again ? L('Renvoyer la soumission', 'Send the quote again') : L('Envoyer la soumission', 'Send the quote')}</h3>
                <div style="font-size:.9rem; line-height:1.6;">
                    <div>${L('À', 'To')} : <b>${esc(q.clientEmail)}</b></div>
                    <label style="display:block; margin:12px 0;"><span class="qe-lbl">${L('CC (adresses séparées par des virgules, visibles par le client)', 'CC (addresses separated by commas, visible to the client)')}</span>
                        <input class="qe-in" name="cc" value="${esc(val)}" placeholder="nom@exemple.com" autocomplete="off"></label>
                    <div data-err style="color:#ef4444; font-size:.82rem; display:none; margin-bottom:8px;"></div>
                    <div>${L(`Le client reçoit un courriel avec un lien pour la consulter, choisir les options, l'accepter en ligne${t.deposit > 0 ? ` et payer l'acompte de ${money(t.deposit)}` : ''}.`, `The client gets an email with a link to view it, pick options, accept it online${t.deposit > 0 ? ` and pay the ${money(t.deposit)} deposit` : ''}.`)}</div>
                    <div>${L('Total', 'Total')} : <b>${money(t.total)}</b>${t.monthly.subtotal ? ` + ${money(t.monthly.total)}${L(' / mois', ' / month')}` : ''}${t.yearly.subtotal ? ` + ${money(t.yearly.total)}${L(' / an', ' / year')}` : ''}</div>
                    <div style="margin-top:8px; color:var(--text-muted, #94a3b8);">${L(`Devise : ${curOf(q)}. Vérifiez : client aux États-Unis = USD, au Canada = CAD.`, `Currency: ${curOf(q)}. Check: client in the US = USD, in Canada = CAD.`)}</div>
                </div>
                <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px;"><button class="qe-btn" data-x>${L('Annuler', 'Cancel')}</button><button class="qe-btn main" data-ok><span class="material-icons">send</span>${L('Envoyer', 'Send')}</button></div>`,
            (ov, done) => {
                ov.querySelector('[data-ok]').addEventListener('click', () => {
                    const raw = ov.querySelector('[name=cc]').value;
                    const list = raw.split(/[,;\s]+/).filter(Boolean);
                    const bad = list.find(e => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) || (list.length > 5 && L('cinq adresses au maximum', 'five addresses at most'));
                    if (bad) { const er = ov.querySelector('[data-err]'); er.textContent = `${L('CC invalide', 'Invalid CC')} : ${bad}`; er.style.display = ''; return ov.querySelector('[name=cc]').focus(); }
                    try { localStorage.setItem(KEY, list.join(', ')); } catch (_) { }
                    result = list; done();
                });
                new MutationObserver((_, o) => { if (!ov.isConnected) { o.disconnect(); resolve(result); } }).observe(document.body, { childList: true });
            });
        });
    }
    const sendWhen = (iso) => new Date(iso).toLocaleString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    /** Confirmation after sending. Follows the delivery for about a minute while it stays open. */
    function sentDialog(s) {
        dialog(`
            <h3 style="color:#3ecf8e; display:flex; align-items:center; gap:8px;"><span class="material-icons">check_circle</span>${L('Soumission envoyée', 'Quote sent')}</h3>
            <div style="font-size:.92rem; line-height:1.7;">
                <div>${L('À', 'To')} : <b>${esc(s.to)}</b></div>
                <div>CC : <b>${s.cc?.length ? esc(s.cc.join(', ')) : L('aucune', 'none')}</b></div>
                <div>${L('Le', 'On')} ${esc(sendWhen(s.at))}</div>
                <div data-state style="margin-top:10px; color:var(--text-muted, #94a3b8);">${L('Acceptée par le service de courriel. Vérification de la livraison…', 'Accepted by the mail service. Checking delivery…')}</div>
            </div>
            <div style="display:flex; justify-content:flex-end; margin-top:18px;"><button class="qe-btn main" data-x>OK</button></div>`,
        async (ov) => {
            const set = (text, color) => { const el = ov.querySelector('[data-state]'); el.textContent = text; el.style.color = color || ''; };
            for (let n = 0; n < 12; n++) {
                await new Promise(r => setTimeout(r, 5000));
                if (!ov.isConnected) return;
                const d = await fetch(`${API_BASE}/api/quotes/${q.id}/send-status`, { headers: { Authorization: `Bearer ${await token()}` } }).then(r => r.json()).catch(() => ({}));
                if (['delivered', 'opened', 'clicked'].includes(d.event)) return set(L('✓ Courriel livré.', '✓ Email delivered.'), '#3ecf8e');
                if (['bounced', 'complained', 'failed', 'suppressed', 'canceled'].includes(d.event)) return set(L('⚠ Courriel rejeté : vérifiez l\'adresse du client et celles en CC.', '⚠ Email rejected: check the client and CC addresses.'), '#ef4444');
            }
            if (ov.isConnected) set(L('Acceptée par le service de courriel. Livraison non confirmée pour l\'instant.', 'Accepted by the mail service. Delivery not confirmed yet.'), '#f5a524');
        });
    }
    function failedDialog(message) {
        dialog(`
            <h3 style="color:#ef4444; display:flex; align-items:center; gap:8px;"><span class="material-icons">error</span>${L('Soumission non envoyée', 'Quote not sent')}</h3>
            <div style="font-size:.92rem; line-height:1.6;">${esc(message)}</div>
            <div style="display:flex; justify-content:flex-end; margin-top:18px;"><button class="qe-btn main" data-x>OK</button></div>`, () => { });
    }
    async function send() {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(q.clientEmail || '')) { editingClient = true; paintDoc(); window.showToast?.(L('Ajoutez le courriel du client.', 'Add the client email.'), 'error'); root.querySelector('[data-c=clientEmail]')?.focus(); return; }
        if (!q.items.length) return window.showToast?.(L('Ajoutez au moins une ligne.', 'Add at least one line.'), 'error');
        if (!q.taxProvince) { window.showToast?.(L('Choisissez la province pour les taxes.', 'Pick the province for taxes.'), 'error'); return settings(() => send()); }
        const t = totals();
        const again = !!q.sentAt;
        const cc = await askSend(t, again);
        if (!cc) return;
        const btn = root.querySelector('[data-act=send]');
        if (btn) { btn.disabled = true; btn.innerHTML = `<span class="material-icons rotating">refresh</span><span class="lbl">${L('Envoi…', 'Sending…')}</span>`; }
        try {
            saveState = 'pending'; await flush();
            if (!q.id || saveState === 'error') throw new Error(L('La soumission n\'a pas pu être enregistrée : rien n\'a été envoyé.', 'The quote could not be saved: nothing was sent.'));
            const res = await fetch(`${API_BASE}/api/quotes/${q.id}/send`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ cc }) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
            Object.assign(q, { status: 'Sent', sentAt: data.sentAt, validUntil: data.validUntil, lastSend: data.lastSend, declined: null });
            paintTop(); paintDoc();
            return sentDialog(data.lastSend);
        } catch (e) { failedDialog(e.message); }
        paintTop();
    }
    /** Invoices of this quote: the deposit already paid and the balance, or the ones that exist (invoice_from_quote.js). */
    async function invoice() {
        await flush();
        if (saveState === 'error' || !q.id) return window.showToast?.(L('La soumission n\'est pas enregistrée. Réessayez.', 'The quote is not saved. Try again.'), 'error');
        const { openInvoiceFromQuote } = await import('./invoice_from_quote.js?v=1');
        openInvoiceFromQuote(q.id, {
            onDone: (r) => { q.clientId = r.clientId || q.clientId; },
            onOpen: (id) => {
                dispose();
                if (ctx.onOpenInvoice) return ctx.onOpenInvoice({ id });
                // Quote opened from another page (Demos): go to Sales, then open the invoice there
                ctx.onClose?.(); location.hash = '#sales';
                let n = 0;
                const tick = () => {
                    if (typeof window.openSalesEditor === 'function' && document.querySelector('#view-sales.active #btn-sales-main-action')) { window.switchSalesTab('invoices'); window.openSalesEditor(encodeURIComponent(JSON.stringify({ id }))); }
                    else if (n++ < 40) setTimeout(tick, 100);
                };
                tick();
            }
        });
    }
    async function duplicate() {
        await flush();
        const copy = { ...payload(), number: `Q-${Date.now().toString().slice(-6)}`, status: 'Draft', createdAt: new Date().toISOString(), aiChat: [], ai: {} };
        const ref = await addDoc(collection(db, 'quotes'), copy);
        window.showToast?.(L('Copie créée.', 'Copy created.'), 'success');
        openQuoteEditor({ ...copy, id: ref.id }, ctx);
    }
    async function saveTemplate() {
        const name = await window.showPromptModal?.({ title: L('Enregistrer comme modèle', 'Save as template'), label: L('Nom du modèle', 'Template name'), placeholder: L('Site vitrine 5 pages', '5-page website') });
        if (!name) return;
        await addDoc(collection(db, 'quote_templates'), { name, items: payload().items, notes: q.notes || '', createdAt: new Date().toISOString() });
        window.showToast?.(L('Modèle enregistré.', 'Template saved.'), 'success');
    }
    function previewPdf() {
        const t = totals();
        localStorage.setItem('currentQuoteToPrint', JSON.stringify({
            type: 'quotes', date: q.sentAt || q.createdAt || new Date().toISOString(), clientName: q.clientName, clientCompany: q.clientCompany, clientAddress: q.clientAddress,
            clientCity: q.clientCity, clientEmail: q.clientEmail, clientPhone: q.clientPhone, number: q.number, status: q.status,
            notes: [q.notes, q.timeline && `${L('Échéancier', 'Timeline')} :\n${q.timeline}`].filter(Boolean).join('\n\n'),
            items: q.items.filter(i => !i.optional), taxes: q.taxes, total: t.total,
            paymentInfo: window.salesSettings?.paymentInfo, taxRules: rules, lang: q.clientLanguage
        }));
        window.open('quote_view.html', '_blank');
    }
    async function remove() {
        if (!await erpConfirm(L('Supprimer définitivement cette soumission ? Le lien envoyé au client ne fonctionnera plus.', 'Delete this quote for good? The link sent to the client will stop working.'))) return;
        clearTimeout(saveTimer); saveState = 'saved';
        if (q.id) await deleteDoc(doc(db, 'quotes', q.id));
        window.showToast?.(L('Soumission supprimée.', 'Quote deleted.'), 'normal');
        close();
    }
    // The client page as the client will see it (dossier, prices, options), also before sending.
    // The tab opens right away (a popup opened after an await is blocked), then gets its address.
    async function clientView() {
        const w = window.open('about:blank', '_blank');
        try {
            await flush();
            if (!q.id) throw new Error(L('Enregistrez d\'abord la soumission.', 'Save the quote first.'));
            if (!q.publicToken) {
                const res = await fetch(`${API_BASE}/api/quotes/${q.id}/preview-link`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}` } });
                const j = await res.json().catch(() => ({}));
                if (!res.ok || j.success === false) throw new Error(j.error || `HTTP ${res.status}`);
                q.publicToken = j.token;
            }
            const url = `${location.origin}/q/${q.number || q.publicToken}?preview=1`;
            if (w) w.location.href = url; else window.open(url, '_blank');
        } catch (e) {
            w?.close();
            window.showToast?.(e.message, 'error');
        }
    }
    /** Project prompt of the accepted quote: written by the server, copied or downloaded here. */
    function projectPlan() {
        dialog(`<h3 style="display:flex; align-items:center; gap:8px;"><span class="material-icons" style="color:var(--gold, #dfa53a);">terminal</span>${L('Prompt de projet', 'Project prompt')}</h3><div data-body></div>`, (ov) => {
            ov.querySelector('.qe-dlg').style.width = 'min(920px, 100%)';
            const body = ov.querySelector('[data-body]');
            let tool = 'claude', d = null;
            const call = async (method) => {
                const res = await fetch(`${API_BASE}/api/quotes/${q.id}/plan`, { method, headers: { Authorization: `Bearer ${await token()}` } });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
                return data;
            };
            const note = (text, color = '#f5a524') => `<div style="color:${color}; font-size:.84rem; margin-bottom:8px;">${text}</div>`;
            const busy = (text) => { body.innerHTML = `<div style="padding:28px 0; text-align:center; color:var(--text-muted, #94a3b8);"><span class="material-icons rotating">refresh</span><br>${text}</div>`; };
            const write = async () => {
                busy(L('Planification de tout ce que le client a accepté… (jusqu\'à une minute)', 'Planning everything the client accepted… (up to a minute)'));
                try { await flush(); if (saveState === 'error') throw new Error(L('La soumission n\'a pas pu être enregistrée.', 'The quote could not be saved.')); d = await call('POST'); } catch (e) { if (!ov.isConnected) return; body.innerHTML = note(esc(e.message), '#ef4444') + `<button class="qe-btn main" data-write>${L('Réessayer', 'Try again')}</button>`; body.querySelector('[data-write]').onclick = write; return; }
                if (ov.isConnected) paint();
            };
            function paint() {
                if (!d.prompts) {
                    body.innerHTML = (d.pending ? note(L('Le plan se prépare automatiquement depuis l\'acceptation. Vous pouvez aussi le créer maintenant.', 'The plan is being prepared since the acceptance. You can also create it now.'), 'var(--text-muted, #94a3b8)') : '') +
                        `<p style="font-size:.9rem; line-height:1.6;">${L('Toutes les lignes acceptées (et les options choisies) sont planifiées par phases, avec un contrôle final, dans un prompt à coller dans Claude Code ou Antigravity.', 'All accepted lines (and the options picked) are planned in phases, with a final check, in a prompt to paste in Claude Code or Antigravity.')}</p><button class="qe-btn main" data-write>${L('Créer le prompt', 'Create the prompt')}</button>`;
                    body.querySelector('[data-write]').onclick = write;
                    return;
                }
                body.innerHTML = `
                    ${d.stale ? note(L('⚠ La soumission a changé depuis ce plan : refaites-le.', '⚠ The quote changed since this plan: write it again.')) : ''}
                    ${d.noOptions ? note(L('Acceptée à la main : les options ne sont pas dans le prompt.', 'Accepted by hand: the options are not in the prompt.')) : ''}
                    ${d.depositDue ? note(L('L\'acompte n\'est pas encore payé.', 'The deposit is not paid yet.')) : ''}
                    <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:10px;">
                        <button class="qe-chip ${tool === 'claude' ? 'on' : ''}" data-t="claude">Claude Code</button>
                        <button class="qe-chip ${tool === 'antigravity' ? 'on' : ''}" data-t="antigravity">Antigravity</button>
                        <span style="font-size:.8rem; color:var(--text-muted, #94a3b8);">${d.plan.requirements} ${L('exigences', 'requirements')} · ${d.plan.phases} phases · ${d.plan.tasks} ${L('tâches', 'tasks')}${d.plan.questions ? ` · ${d.plan.questions} questions` : ''} · ${esc(sendWhen(d.plan.at))}</span>
                    </div>
                    <textarea class="qe-in" data-prompt spellcheck="false" style="width:100%; height:50vh; resize:vertical; font-family:ui-monospace, Consolas, monospace; font-size:.8rem; line-height:1.5;">${esc(d.prompts[tool])}</textarea>
                    <div style="display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; margin-top:14px;">
                        <button class="qe-btn" data-write><span class="material-icons">refresh</span>${L('Refaire le plan', 'Write again')}</button>
                        <button class="qe-btn" data-dl><span class="material-icons">download</span>.md</button>
                        <button class="qe-btn main" data-cp><span class="material-icons">content_copy</span>${L('Copier le prompt', 'Copy the prompt')}</button>
                    </div>`;
                const ta = body.querySelector('[data-prompt]');
                ta.oninput = () => { d.prompts[tool] = ta.value; };
                body.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { tool = b.dataset.t; paint(); }; });
                body.querySelector('[data-write]').onclick = write;
                body.querySelector('[data-cp]').onclick = async () => {
                    try { await navigator.clipboard.writeText(ta.value); window.showToast?.(L('Prompt copié.', 'Prompt copied.'), 'success'); } catch (_) { ta.select(); window.showToast?.(L('Copie bloquée : utilisez Ctrl+C.', 'Copy blocked: use Ctrl+C.'), 'error'); }
                };
                body.querySelector('[data-dl]').onclick = () => {
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(new Blob([ta.value], { type: 'text/markdown' }));
                    a.download = `${d.filename}-${tool}.md`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                };
            }
            (async () => {
                busy(L('Chargement…', 'Loading…'));
                try { d = await call('GET'); if (ov.isConnected) paint(); } catch (e) { if (ov.isConnected) body.innerHTML = note(esc(e.message), '#ef4444'); }
            })();
        });
    }
    function more(anchor) {
        const link = (q.publicToken || q.number) && q.sentAt ? `${location.origin}/q/${q.number || q.publicToken}` : null;
        menu(anchor, [
            { k: 'page', icon: 'visibility', label: L('Voir comme le client', 'View as the client'), run: clientView },
            { k: 'pdf', icon: 'picture_as_pdf', label: L('Aperçu PDF', 'PDF preview'), run: previewPdf },
            ...(link ? [
                { k: 'opens', icon: 'travel_explore', label: L('Qui l\'a ouverte ?', 'Who opened it?'), run: () => window.openQuoteOpens(q.id, { title: `#${q.number || ''} · ${q.clientName || ''}`, onChange: () => { q.views = { count: 0 }; paintTop(); } }) },
                { k: 'copy', icon: 'link', label: L('Copier le lien client', 'Copy the client link'), run: async () => { await navigator.clipboard.writeText(link).catch(() => { }); window.showToast?.(L('Lien copié.', 'Link copied.'), 'success'); } }
            ] : []),
            '-',
            { k: 'dup', icon: 'content_copy', label: L('Dupliquer la soumission', 'Duplicate the quote'), run: duplicate },
            { k: 'tpl', icon: 'library_add', label: L('Enregistrer comme modèle', 'Save as template'), run: saveTemplate },
            ...(stage() !== 'accepted' && stage() !== 'paid' && q.id ? [{ k: 'conv', icon: 'receipt_long', label: q.convertedTo ? L('Factures', 'Invoices') : L('Facturer', 'Invoice'), run: invoice }] : []),
            '-',
            { k: 'del', icon: 'delete_outline', label: L('Supprimer', 'Delete'), danger: true, run: remove }
        ]);
    }
    // fromHistory: the browser's Back button already left the editor's history step
    async function close(fromHistory = false) {
        await flush();
        dispose();
        ctx.onClose?.();
        if (!fromHistory && history.state?.quoteEditor === editorKey) history.back();
    }
    function dispose() {
        forgetOpen();
        clearTimeout(saveTimer);
        unsub?.(); unsub = null;
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('popstate', onPop);
        document.querySelector('.qe-menu')?.remove();
        import('./quote_assistant.js?v=20261118a').then(m => m.closeQuoteAssistant()).catch(() => { });
        root.remove();
        if (open?.root === root) open = null;
    }
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.qe-modal, .qe-menu, #app-native-prompt-modal, .erp-modal-overlay')) close(); };

    // ---------- events ----------
    root.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const act = b.dataset.act;
        const line = b.closest('.qe-line');
        const i = line ? +line.dataset.i : -1;
        const relines = () => { paintDoc(); changed(); };
        switch (act) {
            case 'close': return close();
            case 'retry': if (saveState === 'error') { saveState = 'pending'; flush(); } return;
            case 'chat': return import('./prospect_chat.js?v=1').then(m => m.openQuoteChat(q)).catch(e => window.showToast?.(e.message, 'error'));
            case 'ai': aiOpen = !aiOpen; paintTop(); paintDoc(); return paintAi();
            case 'settings': return settings();
            case 'plans': q.paymentPlans = !q.paymentPlans; paintTotals(); return changed();
            case 'more': return more(b);
            case 'clientView': return clientView();
            case 'plan': return projectPlan();
            case 'send': return send();
            case 'invoice': return invoice();
            case 'editClient': editingClient = true; paintDoc(); return root.querySelector('#qe-find')?.focus();
            case 'clientDone': editingClient = false; paintTop(); return paintDoc();
            case 'addLine': q.items.push({ desc: '', qty: 1, price: 0 }); relines(); return root.querySelector(`.qe-line[data-i="${q.items.length - 1}"] [data-f=title]`)?.focus();
            case 'fromTemplate': return fromTemplate();
            case 'fromSnippet': return fromSnippet();
            case 'opt': q.items[i].optional = !q.items[i].optional; return relines();
            case 'monthly': {
                const it = q.items[i];
                it.monthly = !it.monthly;
                delete it.yearly;
                // Old style "Agent IA / mois" x 12: becomes 349 $ / month, the 12 months become the commitment
                if (it.monthly && num(it.qty) > 1 && /\/\s*(mois|month)/i.test(lineTitle(it))) {
                    if (!num(q.commitmentMonths)) q.commitmentMonths = Math.round(num(it.qty));
                    it.qty = 1;
                    setDesc(it, lineTitle(it).replace(/\s*\/\s*(mois|month)\b/i, '').trim(), lineDetails(it));
                }
                if (!it.monthly) delete it.monthly;
                return relines();
            }
            case 'yearly': {
                const it = q.items[i];
                if (it.yearly) delete it.yearly; else { it.yearly = true; delete it.monthly; }
                return relines();
            }
            case 'up': if (i > 0) { [q.items[i - 1], q.items[i]] = [q.items[i], q.items[i - 1]]; relines(); } return;
            case 'down': if (i < q.items.length - 1) { [q.items[i + 1], q.items[i]] = [q.items[i], q.items[i + 1]]; relines(); } return;
            case 'dup': q.items.splice(i + 1, 0, JSON.parse(JSON.stringify(q.items[i]))); return relines();
            case 'del': q.items.splice(i, 1); return relines();
            case 'addSec': extraSections.add(b.dataset.k); paintDoc(); return root.querySelector(`[data-s="${b.dataset.k}"]`)?.focus();
            case 'hideSec': extraSections.delete(b.dataset.k); SECTIONS().find(s => s[0] === b.dataset.k)[3](''); return relines();
        }
    });
    root.addEventListener('input', (e) => {
        const el = e.target;
        if (el.matches('.qe-ta')) autosize(el);
        const line = el.closest('.qe-line');
        if (line && el.dataset.f) {
            const it = q.items[+line.dataset.i];
            if (el.dataset.f === 'title') setDesc(it, el.value, lineDetails(it));
            else if (el.dataset.f === 'benefit') it.benefit = el.value;
            else if (el.dataset.f === 'listPrice') { if (num(el.value) > 0) it.listPrice = num(el.value); else delete it.listPrice; }
            else if (el.dataset.f === 'phase') { it.phase = +el.value; dossierUi?.paint(); }
            else if (el.dataset.f === 'details') setDesc(it, lineTitle(it), el.value);
            else { it[el.dataset.f] = el.value; line.querySelector('[data-total] span').textContent = money(num(it.qty) * num(it.price)); paintTotals(); }
            return changed();
        }
        if (el.dataset.s) {
            if (el.dataset.s === 'intro') q.intro = el.value;
            else SECTIONS().find(s => s[0] === el.dataset.s)?.[3](el.value);
            return changed();
        }
        if (el.dataset.c) {
            q[el.dataset.c] = el.value;
            // Another name or email typed in: no longer the linked client file (found again by email or phone when invoicing)
            if (q.clientId && ['clientName', 'clientEmail'].includes(el.dataset.c)) q.clientId = null;
            return changed();
        }
        if (el.id === 'qe-dep-pct') {
            q.depositPercent = Math.min(100, Math.max(0, num(el.value)));
            const t = totals(), out = el.closest('.qe-dep')?.querySelector('[data-dep]');
            if (out) out.textContent = t.deposit > 0 ? money(t.deposit) : L('Aucun', 'None');
            paintTopTotal();
            return changed();
        }
        if (el.id === 'qe-find') {
            const term = el.value.trim().toLowerCase();
            const box = root.querySelector('#qe-found');
            if (term.length < 2) { box.style.display = 'none'; return; }
            loadClients().then(list => {
                const found = list.filter(c => `${c.name || ''} ${c.company || ''} ${c.email || ''}`.toLowerCase().includes(term)).slice(0, 8);
                box.innerHTML = found.length ? found.map(c => `<button data-pick="${c.id}"><b>${esc(c.name || '')}</b> <small>${esc([c.company, c.email, c.city].filter(Boolean).join(' · '))}</small></button>`).join('') : `<div style="padding:10px 12px; color:var(--text-muted, #94a3b8); font-size:.85rem;">${L('Aucun client trouvé : remplissez les champs ci-dessous.', 'No client found: fill in the fields below.')}</div>`;
                box.style.display = 'block';
                box.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => pickClient(list.find(c => c.id === b.dataset.pick))));
            });
        }
    });
    root.addEventListener('focusout', (e) => {
        if (e.target.id === 'qe-dep-pct') paintTotals(); // CAD deposit in the "for you" box

        if (e.target.dataset?.c === 'clientName' || e.target.dataset?.c === 'clientCompany') paintTopTitle();
        if (e.target.id === 'qe-find') setTimeout(() => { const box = root.querySelector('#qe-found'); if (box) box.style.display = 'none'; }, 200);
    });
    const paintTopTitle = () => { const c = root.querySelector('.qe-id .c'); if (c) c.textContent = q.clientCompany || q.clientName || L('Nouveau client', 'New client'); };
    document.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', () => { if (saveState === 'pending') flush(); }, { once: true });

    root.innerHTML = `<div class="qe-top"></div><div class="qe-main"><div class="qe-doc"><div class="qe-paper"></div></div></div>`;
    paintTop(); paintDoc(); paintAi(); listen(); fxIfUsd(); rememberOpen(q);
    open = { root, dispose };
    // Browser Back closes the editor (and saves) instead of leaving it on screen over another page
    const editorKey = `qe-${Date.now()}`;
    // After a refresh the entry of the previous editor is still there: take it over instead of adding one
    if (history.state?.quoteEditor) history.replaceState({ ...history.state, quoteEditor: editorKey }, '', location.href);
    else history.pushState({ ...(history.state || {}), quoteEditor: editorKey }, '', location.href);
    function onPop() { if (history.state?.quoteEditor !== editorKey) close(true); }
    window.addEventListener('popstate', onPop);
    return { close };
}
