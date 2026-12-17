/**
 * Solutions Quasar ERP — Espace Vendeur Externe (#seller)
 * Isolated, mobile-first & desktop portal for external salespeople:
 * - Shows ONLY leads assigned to this seller (sanitized, zero AI audit / SMS sequences)
 * - Built-in ERP WebRTC Dialer (Twilio Voice SDK) + FR/EN call script
 * - Demo preview link, timestamped notes, call outcomes, and inline Discovery Call booking
 */
import { auth } from '../firebase-config.js';
import { startWebRtcCall, hangupCall, toggleMute, sendDtmf } from '../services/twilioDialerService.js?v=4';
import { shouldAutoShowSellerTutorial, openSellerTutorialModal } from '../services/sellerTutorialService.js?v=3';
import { renderDemoHistoryHtml } from '../services/demoHistoryRenderer.js?v=1';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, type = 'success') => (window.showToast ? window.showToast(m, type) : console.log('[Seller]', m));

// Language (FR / EN): follows the ERP choice (erp_lang), otherwise the browser language
const spLang = () => {
    try { const s = localStorage.getItem('erp_lang'); if (s === 'fr' || s === 'en') return s; } catch (_) { }
    return /^fr/i.test(navigator.language || '') ? 'fr' : 'en';
};
const L = (fr, en) => (spLang() === 'en' ? en : fr);
const spLocale = () => (spLang() === 'en' ? "en-CA" : "fr-CA");
function setSellerLang(lang) {
    if (typeof window.erpSetLanguage === 'function') window.erpSetLanguage(lang); // fires 'languageChanged'
    else { try { localStorage.setItem('erp_lang', lang); } catch (_) { } renderSellerView(); }
}
// Dialer status labels come in French from the shared dialer service
function trCallLabel(lbl) {
    if (!lbl || spLang() !== 'en') return lbl;
    return String(lbl)
        .replace(/^Appel terminé$/, 'Call ended')
        .replace(/^Appel non répondu$/, 'No answer')
        .replace(/^Appel annulé$/, 'Call cancelled')
        .replace(/^Erreur audio$/, 'Audio error')
        .replace(/^Sonnerie en cours/, 'Ringing')
        .replace(/^En ligne/, 'Connected')
        .replace(/^Connexion (.+?) sécurisée…$/, 'Secure $1 connection…');
}

const CALL_STATUS_META = {
    TO_CALL: { label: 'À appeler', en: 'To call', color: '#38BDF8', bg: 'rgba(56,189,248,.13)', bd: 'rgba(56,189,248,.38)' },
    NO_ANSWER: { label: 'Sans réponse', en: 'No answer', color: '#FBBF24', bg: 'rgba(251,191,36,.13)', bd: 'rgba(251,191,36,.38)' },
    CALLBACK: { label: 'À rappeler', en: 'Call back', color: '#FB923C', bg: 'rgba(251,146,60,.14)', bd: 'rgba(251,146,60,.4)' },
    BOOKED: { label: 'RDV fixé', en: 'Meeting booked', color: '#4ADE80', bg: 'rgba(74,222,128,.13)', bd: 'rgba(74,222,128,.38)' },
    NOT_INTERESTED: { label: 'Pas intéressé', en: 'Not interested', color: '#94A3B8', bg: 'rgba(148,163,184,.12)', bd: 'rgba(148,163,184,.3)' }
};

let spState = {
    me: null,
    leads: [],
    tab: 'TO_CALL',
    search: '',
    page: 1,
    pageSize: 20,
    selectedId: null,
    subView: null,
    callState: 'idle',
    callLabel: '',
    callTimerSec: 0,
    callTimerInt: null,
    callMuted: false,
    showKeypad: false
};

async function sellerApi(path, body = null) {
    const token = await (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(localStorage.getItem('authToken')));
    const res = await fetch(`${API_BASE}/api/seller${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
    if (!data.success) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
}

function injectSellerStyles() {
    if (document.getElementById('seller-portal-styles')) return;
    const s = document.createElement('style');
    s.id = 'seller-portal-styles';
    s.textContent = `
    .sp { max-width:960px; margin:0 auto; display:flex; flex-direction:column; gap:14px; padding-bottom:40px; }
    .sp-top { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; padding-bottom:12px; border-bottom:1px solid rgba(255,255,255,.08); }
    .sp-brand { display:flex; align-items:center; gap:10px; }
    .sp-brand h1 { margin:0; font-size:1.25rem; color:var(--gold); font-weight:800; }
    .sp-tabs { display:flex; gap:7px; flex-wrap:wrap; }
    .sp-tab { display:inline-flex; align-items:center; gap:6px; padding:7px 12px; border-radius:999px; border:1px solid rgba(255,255,255,.1); background:#14171D; color:#CBD5E1; font-size:.8rem; font-weight:600; cursor:pointer; }
    .sp-tab.active { background:rgba(223,165,58,.16); border-color:rgba(223,165,58,.55); color:var(--gold); }
    .sp-cnt { font-size:.7rem; padding:1px 6px; border-radius:999px; background:rgba(255,255,255,.08); }
    .sp-card { background:#13171F; border:1px solid rgba(255,255,255,.08); border-radius:14px; padding:16px; }
    .sp-row { display:flex; justify-content:space-between; align-items:center; gap:12px; padding:12px 14px; border-radius:12px; background:#13171F; border:1px solid rgba(255,255,255,.07); cursor:pointer; transition:border-color .15s; }
    .sp-row:hover { border-color:rgba(223,165,58,.45); }
    .sp-pill { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; font-size:.72rem; font-weight:700; border:1px solid; }
    .sp-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; height:38px; padding:0 14px; border-radius:10px; border:1px solid rgba(255,255,255,.12); background:#171C26; color:#F8FAFC; font:600 .83rem inherit; cursor:pointer; text-decoration:none; }
    .sp-btn.gold { background:var(--gold); color:#0A0C10; border-color:var(--gold); }
    .sp-btn.call { background:linear-gradient(135deg,#16A34A,#22C55E); color:#052E16; border-color:#4ADE80; font-weight:800; height:44px; font-size:.92rem; }
    .sp-btn.hangup { background:#DC2626; color:#fff; border-color:#F87171; font-weight:800; height:44px; }
    .sp-dialer-bar { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:12px 14px; border-radius:12px; background:rgba(34,197,94,.12); border:1px solid rgba(74,222,128,.4); }
    .sp-keypad { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; max-width:210px; margin-top:8px; }
    .sp-keypad button { height:38px; border-radius:8px; border:1px solid rgba(255,255,255,.12); background:#0E1219; color:#F8FAFC; font-weight:700; font-size:.95rem; cursor:pointer; }
    .sp-slots { display:flex; flex-wrap:wrap; gap:7px; margin-top:8px; }
    .sp-slot { padding:6px 10px; border-radius:8px; border:1px solid rgba(255,255,255,.12); background:#0E1219; color:#E2E8F0; font-size:.78rem; font-weight:600; cursor:pointer; }
    .sp-slot.on { background:rgba(223,165,58,.2); border-color:var(--gold); color:var(--gold); }
    .sp-note { padding:9px 11px; border-radius:9px; background:#0D1017; border:1px solid rgba(255,255,255,.06); font-size:.81rem; color:#CBD5E1; }
    .sp-sms-log { max-height:260px; overflow:auto; display:flex; flex-direction:column; gap:7px; padding-right:2px; }
    .sp-sms-b { padding:8px 11px; border-radius:11px; font-size:.8rem; line-height:1.4; max-width:88%; word-break:break-word; }
    .sp-sms-b > div:last-child { white-space:pre-wrap; }
    .sp-sms-b.prospect { align-self:flex-start; background:#1A1F2B; border:1px solid rgba(255,255,255,.09); color:#F8FAFC; }
    .sp-sms-b.quasar { align-self:flex-end; background:rgba(223,165,58,.14); border:1px solid rgba(223,165,58,.32); color:#FEF3C7; }
    .sp-sms-meta { font-size:.66rem; color:#94A3B8; margin-bottom:3px; font-weight:600; }
    .sp.has-dock { padding-bottom:96px; }
    .sp-live-dot { display:inline-flex; align-items:center; gap:5px; font-size:.7rem; font-weight:700; color:#4ADE80; padding:2px 8px; border-radius:999px; background:rgba(74,222,128,.1); border:1px solid rgba(74,222,128,.28); }
    .sp-live-dot::before { content:''; width:6px; height:6px; border-radius:50%; background:#4ADE80; box-shadow:0 0 6px #4ADE80; }
    .sp-dock { position:fixed; left:0; right:0; bottom:0; z-index:260; background:rgba(13,16,23,.94); backdrop-filter:blur(12px); border-top:1px solid rgba(255,255,255,.1); padding:9px 12px max(10px, env(safe-area-inset-bottom)); }
    .sp-dock-in { max-width:960px; margin:0 auto; display:grid; grid-template-columns:repeat(5, minmax(0, 1fr)); gap:6px; }
    .sp-dock-btn { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; height:52px; border-radius:11px; border:1px solid rgba(255,255,255,.1); background:#171C26; color:#F8FAFC; font:700 .69rem/1 inherit; cursor:pointer; text-decoration:none; padding:0 2px; }
    .sp-dock-btn .material-icons { font-size:20px; }
    .sp-dock-btn.call { background:linear-gradient(135deg,#16A34A,#22C55E); border-color:#4ADE80; color:#052E16; }
    .sp-dock-btn.hangup { background:#DC2626; border-color:#F87171; color:#fff; }
    .sp-dock-btn.gold { background:rgba(223,165,58,.16); border-color:rgba(223,165,58,.45); color:var(--gold); }
    .sp-dock-btn:disabled { opacity:.35; cursor:not-allowed; }
    .sp-cal-wrap { background:#13171F; border:1px solid rgba(255,255,255,.08); border-radius:14px; padding:14px; }
    .sp-cal-wrap .fc { --fc-border-color:rgba(255,255,255,.08); --fc-page-bg-color:transparent; --fc-neutral-bg-color:rgba(255,255,255,.03); --fc-list-event-hover-bg-color:rgba(223,165,58,.12); --fc-today-bg-color:rgba(223,165,58,.08); color:#E2E8F0; font-size:.82rem; }
    .sp-cal-wrap .fc .fc-button-primary { background:#171C26; border-color:rgba(255,255,255,.12); color:#E2E8F0; font-size:.75rem; padding:4px 9px; }
    .sp-cal-wrap .fc .fc-button-primary.fc-button-active, .sp-cal-wrap .fc .fc-button-primary:hover { background:var(--gold); border-color:var(--gold); color:#0A0C10; }
    .sp-cal-wrap .fc-toolbar-title { font-size:1rem !important; color:var(--gold); font-weight:700; text-transform:capitalize; }
    .sp-cb-bar { display:flex; gap:7px; flex-wrap:wrap; align-items:center; padding:10px 12px; border-radius:10px; background:rgba(251,146,60,.08); border:1px solid rgba(251,146,60,.28); }
    .sp-views-list { display:flex; flex-direction:column; gap:7px; max-height:240px; overflow:auto; }
    .sp-view-item { display:flex; justify-content:space-between; align-items:center; gap:10px; padding:9px 11px; border-radius:10px; background:#0D1017; border:1px solid rgba(255,255,255,.06); font-size:.79rem; color:#CBD5E1; flex-wrap:wrap; }
    .sp-kpis4 { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:8px; }
    .sp-kpi-mini { background:#0F131A; border:1px solid rgba(255,255,255,.07); border-radius:11px; padding:10px 12px; }
    .sp-kpi-mini small { display:block; font-size:.67rem; text-transform:uppercase; letter-spacing:.04em; color:#94A3B8; font-weight:700; }
    .sp-kpi-mini b { display:block; font-size:1.3rem; font-weight:800; margin-top:3px; }
    @media (max-width:640px) { .sp-kpis4 { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
    .sp-sheet-bg { position:fixed; inset:0; z-index:2600; background:rgba(5,7,11,.74); backdrop-filter:blur(5px); display:flex; align-items:flex-end; justify-content:center; padding:12px; }
    .sp-sheet { width:100%; max-width:480px; background:#13171F; border:1px solid rgba(255,255,255,.12); border-radius:18px; padding:18px; display:flex; flex-direction:column; gap:10px; }
    @media (min-width:769px) { .sp-dock, .sp-mobile-only { display:none !important; } .sp.has-dock { padding-bottom:40px; } }
    @media (max-width:768px) { .sp-desktop-only, .sp-sms-widget { display:none !important; } }
    .sp-sms-widget { position:fixed; right:20px; bottom:20px; z-index:270; display:flex; flex-direction:column; align-items:flex-end; gap:10px; }
    .sp-sms-fab { display:inline-flex; align-items:center; gap:8px; height:44px; padding:0 16px; border-radius:999px; border:1px solid rgba(56,189,248,.45); background:#13171F; color:#F8FAFC; font:700 .84rem inherit; cursor:pointer; box-shadow:0 12px 32px rgba(0,0,0,.55); }
    .sp-sms-fab:hover { border-color:var(--gold); color:var(--gold); }
    .sp-sms-pop { width:370px; max-width:calc(100vw - 32px); background:#13171F; border:1px solid rgba(255,255,255,.14); border-radius:16px; box-shadow:0 20px 50px rgba(0,0,0,.7); overflow:hidden; display:flex; flex-direction:column; }
    .sp-sms-pop-h { padding:11px 14px; background:#0F131A; border-bottom:1px solid rgba(255,255,255,.08); display:flex; justify-content:space-between; align-items:center; gap:8px; }
    .sp-sms-pop-b { padding:12px; max-height:360px; overflow:auto; display:flex; flex-direction:column; gap:7px; }
    @media (max-width:640px) {
        .sp { gap:10px; }
        .sp-card, .sp-cal-wrap { padding:12px 10px; border-radius:11px; }
        .sp-row { flex-direction:column; align-items:stretch; padding:10px; }
        .sp-dock { padding:7px 6px max(8px, env(safe-area-inset-bottom)); }
        .sp-dock-in { gap:6px; }
    }
    `;
    document.head.appendChild(s);
}

let spLiveTimer = null;
let spLastSig = '';
let spFocusBound = false;
let spHistoryBound = false;

const VALID_SP_TABS = new Set(['TO_CALL', 'FOLLOWUP', 'CALENDAR', 'VIEWS', 'BOOKED', 'NOT_INTERESTED', 'ALL']);

function readSellerHashState() {
    const hashQ = window.location.hash.split('?')[1] || '';
    const params = new URLSearchParams(hashQ);
    const tabParam = params.get('tab');
    const leadParam = params.get('lead');
    const subParam = params.get('sub');
    const savedTab = localStorage.getItem('quasar_seller_tab');
    const tab = (tabParam && VALID_SP_TABS.has(tabParam))
        ? tabParam
        : ((savedTab && VALID_SP_TABS.has(savedTab)) ? savedTab : 'TO_CALL');
    return { tab, leadId: leadParam || null, subView: (subParam === 'book' || subParam === 'sms') ? subParam : null };
}

function buildSellerHash(tab, leadId, subView = null) {
    const p = new URLSearchParams();
    if (tab && tab !== 'TO_CALL') p.set('tab', tab);
    if (leadId) p.set('lead', leadId);
    if (leadId && (subView === 'book' || subView === 'sms')) p.set('sub', subView);
    const qs = p.toString();
    return qs ? `#seller?${qs}` : '#seller';
}

function navigateSellerState({ tab = spState.tab, leadId = spState.selectedId, subView = null, push = true } = {}) {
    spState.tab = VALID_SP_TABS.has(tab) ? tab : 'TO_CALL';
    spState.selectedId = leadId || null;
    spState.subView = (spState.selectedId && (subView === 'book' || subView === 'sms')) ? subView : null;
    try { localStorage.setItem('quasar_seller_tab', spState.tab); } catch (_) { }
    const nextHash = buildSellerHash(spState.tab, spState.selectedId, spState.subView);
    if (window.location.hash !== nextHash) {
        if (push) history.pushState({ seller: true, tab: spState.tab, leadId: spState.selectedId, subView: spState.subView }, '', nextHash);
        else history.replaceState({ seller: true, tab: spState.tab, leadId: spState.selectedId, subView: spState.subView }, '', nextHash);
    }
    renderSellerView();
}

function bindSellerHistoryEvents() {
    if (spHistoryBound) return;
    spHistoryBound = true;
    const onUrlChange = () => {
        if (!window.location.hash.startsWith('#seller')) {
            removeFloatingDock();
            return;
        }
        const { tab, leadId, subView } = readSellerHashState();
        if (tab !== spState.tab || leadId !== spState.selectedId || subView !== spState.subView) {
            spState.tab = tab;
            spState.selectedId = leadId;
            spState.subView = subView;
            renderSellerView();
        }
    };
    window.addEventListener('popstate', onUrlChange);
    window.addEventListener('languageChanged', () => {
        if (window.location.hash.startsWith('#seller') && spState.me) renderSellerView();
    });
    window.addEventListener('hashchange', onUrlChange);
}

async function syncSellerLeadsLive() {
    const view = document.getElementById('view-seller');
    if (!view || !view.classList.contains('active')) {
        stopSellerLiveSync();
        return;
    }
    if (document.visibilityState === 'hidden') return;
    // Never interrupt typing a note or active booking form
    const activeEl = document.activeElement;
    if (activeEl && (activeEl.id === 'sp-note-input' || activeEl.id === 'sp-search' || activeEl.closest?.('#sp-booking-box'))) return;
    try {
        const res = await sellerApi('/leads');
        const nextLeads = res.leads || [];
        const sig = JSON.stringify(nextLeads);
        if (sig !== spLastSig) {
            spLastSig = sig;
            spState.leads = nextLeads;
            renderSellerView();
        } else if (!spState.selectedId && spState.tab !== 'CALENDAR' && dueCallbacksSig() !== spDueSig) {
            // A reminder just came due (or went overdue): refresh the "Relances à faire" block
            renderSellerView();
        }
    } catch (_) { }
}

function startSellerLiveSync() {
    stopSellerLiveSync();
    spLiveTimer = setInterval(syncSellerLeadsLive, 12000);
    if (!spFocusBound) {
        spFocusBound = true;
        window.addEventListener('focus', syncSellerLeadsLive);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') syncSellerLeadsLive();
        });
    }
}

function removeFloatingDock() {
    const old = document.getElementById('sp-floating-dock');
    if (old) old.remove();
    const w = document.getElementById('sp-sms-widget');
    if (w) w.remove();
    const sh = document.getElementById('sp-sms-sheet');
    if (sh) sh.remove();
}

function mountDesktopSmsWidget(l) {
    const old = document.getElementById('sp-sms-widget');
    if (old) old.remove();
    const wrap = document.createElement('div');
    wrap.id = 'sp-sms-widget';
    wrap.className = 'sp-sms-widget';
    wrap.innerHTML = `
        <div class="sp-sms-pop" id="sp-sms-pop" style="display:none;">
            <div class="sp-sms-pop-h">
                <div>
                    <strong style="font-size:.84rem;color:#38BDF8;">💬 SMS · ${esc(l.business_name)}</strong>
                    <div id="sp-sms-w-sub" style="font-size:.69rem;color:#94A3B8;">${L('Conversation IA / Prospect', 'AI / prospect conversation')}</div>
                </div>
                <button type="button" class="sp-btn" id="sp-sms-pop-close" style="height:28px;padding:0 9px;font-size:.75rem;">✕</button>
            </div>
            <div class="sp-sms-pop-b" id="sp-sms-w-log">
                <div style="font-size:.78rem;color:#64748B;">${L('Chargement…', 'Loading…')}</div>
            </div>
            <form id="sp-sms-w-form" style="display:flex;gap:6px;align-items:flex-end;padding:8px 10px;border-top:1px solid rgba(255,255,255,.08);background:#0F131A;">
                <textarea id="sp-sms-w-input" rows="3" class="form-input" placeholder="${l.phone ? L('Écrire un SMS au prospect…', 'Write an SMS to the prospect…') : L('Aucun numéro', 'No number')}" ${l.phone ? '' : 'disabled'} style="flex:1;min-height:92px;padding:9px 10px;font-size:.84rem;line-height:1.4;background:#0A0D12;color:#fff;border-radius:10px;resize:none;"></textarea>
                <button type="submit" id="sp-sms-w-send" class="sp-btn gold" ${l.phone ? '' : 'disabled'} style="height:40px;padding:0 13px;font-size:.8rem;flex-shrink:0;">${L('Envoyer', 'Send')}</button>
            </form>
        </div>
        <button type="button" class="sp-sms-fab" id="sp-sms-fab">
            <span class="material-icons" style="font-size:19px;color:#38BDF8;">textsms</span>
            <span>${L('Conversation SMS', 'SMS conversation')}</span>
            <span id="sp-sms-fab-cnt" style="font-size:.72rem;padding:1px 7px;border-radius:999px;background:rgba(56,189,248,.16);color:#7DD3FC;">…</span>
        </button>
    `;
    document.body.appendChild(wrap);
    const pop = wrap.querySelector('#sp-sms-pop');
    const toggle = () => {
        const show = pop.style.display === 'none';
        pop.style.display = show ? 'flex' : 'none';
        if (show) {
            const log = wrap.querySelector('#sp-sms-w-log');
            if (log) log.scrollTop = log.scrollHeight;
        }
    };
    wrap.querySelector('#sp-sms-fab').onclick = toggle;
    wrap.querySelector('#sp-sms-pop-close').onclick = () => { pop.style.display = 'none'; };
    const wForm = wrap.querySelector('#sp-sms-w-form');
    if (wForm) {
        wForm.onsubmit = async (e) => {
            e.preventDefault();
            const inp = wrap.querySelector('#sp-sms-w-input');
            const btn = wrap.querySelector('#sp-sms-w-send');
            await sendSellerSmsMessage(l, inp, btn);
        };
    }
}

async function sendSellerSmsMessage(l, inputEl, btnEl) {
    const text = (inputEl?.value || '').trim();
    if (!text) return;
    inputEl.disabled = true;
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = '…'; }
    try {
        const res = await sellerApi(`/leads/${encodeURIComponent(l.id)}/sms`, { text });
        inputEl.value = '';
        const list = (lastLeadSmsCache.leadId === l.id && Array.isArray(lastLeadSmsCache.messages))
            ? [...lastLeadSmsCache.messages, res.message]
            : [res.message];
        lastLeadSmsCache = { leadId: l.id, messages: list };
        paintSmsLogs(list);
        toast(L('✓ SMS envoyé au prospect !', '✓ SMS sent to the prospect!'));
    } catch (err) {
        toast(`${L('Erreur SMS :', 'SMS error:')} ${err.message}`, 'error');
    } finally {
        inputEl.disabled = false;
        if (btnEl) { btnEl.disabled = false; btnEl.textContent = L('Envoyer', 'Send'); }
        inputEl.focus();
    }
}

function paintSmsLogs(msgs) {
    const wLogEl = document.getElementById('sp-sms-w-log');
    const wCntEl = document.getElementById('sp-sms-fab-cnt');
    const dockSmsLbl = document.getElementById('sp-dock-sms-lbl');
    const sheetLogEl = document.getElementById('sp-sms-sheet-log');
    if (wCntEl) wCntEl.textContent = String(msgs.length);
    if (dockSmsLbl) dockSmsLbl.textContent = msgs.length ? `SMS (${msgs.length})` : 'SMS';
    const html = !msgs.length
        ? `<div style="font-size:.78rem;color:#64748B;">${L('Aucun échange SMS trouvé pour ce prospect.', 'No SMS exchange found for this prospect.')}</div>`
        : msgs.map(m => {
            const dt = m.timestamp ? new Date(m.timestamp).toLocaleString(spLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '';
            return `<div class="sp-sms-b ${m.role === 'prospect' ? 'prospect' : 'quasar'}"><div class="sp-sms-meta">${m.role === 'prospect' ? 'Prospect' : L('Quasar / IA', 'Quasar / AI')}${dt ? ` · ${esc(dt)}` : ''}</div><div>${esc(m.text)}</div></div>`;
        }).join('');
    if (wLogEl) { wLogEl.innerHTML = html; wLogEl.scrollTop = wLogEl.scrollHeight; }
    if (sheetLogEl) { sheetLogEl.innerHTML = html; sheetLogEl.scrollTop = sheetLogEl.scrollHeight; }
}

function mountFloatingDock(l) {
    removeFloatingDock();
    const wrap = document.createElement('div');
    wrap.id = 'sp-floating-dock';
    wrap.className = 'sp-dock';
    wrap.setAttribute('role', 'toolbar');
    wrap.setAttribute('aria-label', L('Actions rapides', 'Quick actions'));
    wrap.innerHTML = renderFloatingDockInnerHtml(l);
    document.body.appendChild(wrap);
}

function stopSellerLiveSync() {
    if (spLiveTimer) { clearInterval(spLiveTimer); spLiveTimer = null; }
}

// Reminders ("Relance") that are overdue or due before the end of today, soonest first
function dueCallbacks() {
    const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
    return spState.leads
        .filter(l => l.sellerCallbackAt && Date.parse(l.sellerCallbackAt) <= endOfDay.getTime())
        .sort((a, b) => Date.parse(a.sellerCallbackAt) - Date.parse(b.sellerCallbackAt));
}
let spDueSig = '';
const dueCallbacksSig = () => dueCallbacks().map(l => `${l.id}@${Date.parse(l.sellerCallbackAt) <= Date.now() ? 'late' : 'today'}`).join('|');

function renderDueCallbacksHtml() {
    const due = dueCallbacks();
    spDueSig = dueCallbacksSig();
    const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
    const upcoming = spState.leads.filter(l => l.sellerCallbackAt && Date.parse(l.sellerCallbackAt) > endOfDay.getTime()).length;
    if (!due.length) {
        return upcoming ? `<div style="font-size:.78rem;color:#94A3B8;">⏰ ${L("Aucune relance aujourd'hui", 'No follow-ups today')} · ${upcoming} ${L('à venir', 'upcoming')} <button type="button" class="sp-btn" data-sp-tab="CALENDAR" style="height:26px;padding:0 8px;font-size:.72rem;margin-left:4px;">${L('Voir le calendrier', 'View calendar')}</button></div>` : '';
    }
    const now = Date.now();
    const late = due.filter(l => Date.parse(l.sellerCallbackAt) <= now).length;
    return `<div class="sp-card" id="sp-due-callbacks" style="display:flex;flex-direction:column;gap:8px;border-color:${late ? 'rgba(239,68,68,.45)' : 'rgba(251,146,60,.45)'};background:${late ? 'rgba(239,68,68,.06)' : 'rgba(251,146,60,.06)'};">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div style="font-size:.78rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:${late ? '#FCA5A5' : '#FB923C'};">⏰ ${L('Relances à faire', 'Follow-ups due')} (${due.length})${late ? ` · ${late} ${L('en retard', 'overdue')}` : ''}</div>
            ${upcoming ? `<button type="button" class="sp-btn" data-sp-tab="CALENDAR" style="height:28px;padding:0 9px;font-size:.74rem;">${upcoming} ${L('à venir · Calendrier', 'upcoming · Calendar')}</button>` : ''}
        </div>
        ${due.map(l => {
            const ts = Date.parse(l.sellerCallbackAt);
            const overdue = ts <= now;
            const sameDay = new Date(ts).toDateString() === new Date().toDateString();
            const fmt = new Date(ts).toLocaleString(spLocale(), sameDay ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
            return `<div class="sp-row" data-due-open="${esc(l.id)}">
                <div style="min-width:0;flex:1;">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <strong style="color:#F8FAFC;">${esc(l.business_name)}</strong>
                        <span class="sp-pill" style="color:${overdue ? '#FCA5A5' : '#FB923C'};background:${overdue ? 'rgba(239,68,68,.15)' : 'rgba(251,146,60,.14)'};border-color:${overdue ? 'rgba(239,68,68,.4)' : 'rgba(251,146,60,.4)'};">${overdue ? L('⚠ En retard · ', '⚠ Overdue · ') : L("Aujourd'hui · ", 'Today · ')}${esc(fmt)}</span>
                    </div>
                    <div style="font-size:.78rem;color:#94A3B8;margin-top:3px;">${l.phone ? `<span style="font-family:monospace;color:#E2E8F0;">${esc(l.phone)}</span>` : ''}${l.city ? ` · ${esc(l.city)}` : ''}</div>
                </div>
                <div style="display:flex;gap:6px;">
                    <button type="button" class="sp-btn gold" style="height:34px;" data-due-open="${esc(l.id)}">${L('Appeler →', 'Call →')}</button>
                    <button type="button" class="sp-btn" style="height:34px;" data-due-done="${esc(l.id)}" title="${L('Relance faite : la retirer', 'Follow-up done: remove it')}">✓ ${L('Fait', 'Done')}</button>
                </div>
            </div>`;
        }).join('')}
    </div>`;
}

// Quasar staff (not isolated external sellers) can switch back to the ERP
function canSwitchToErp() {
    return Boolean(spState.me?.isStaff) || window.__isExternalSeller === false;
}

function erpSwitchBtnHtml() {
    return `<a href="#dashboard" class="sp-btn" id="sp-to-erp" title="${L("Retour à l'ERP", 'Back to the ERP')}" style="height:36px;padding:0 12px;font-size:.8rem;font-weight:700;gap:6px;color:var(--gold);border-color:rgba(223,165,58,.45);background:rgba(223,165,58,.08);text-decoration:none;"><span class="material-icons" style="font-size:18px;">dashboard</span>${L("Retour à l'ERP", 'Back to the ERP')}</a>`;
}

export async function initSellerPortal() {
    injectSellerStyles();
    bindSellerHistoryEvents();
    const root = document.getElementById('view-seller');
    if (!root) return;

    const urlState = readSellerHashState();
    spState.tab = urlState.tab;
    spState.selectedId = urlState.leadId;
    spState.subView = urlState.subView;
    const canonical = buildSellerHash(spState.tab, spState.selectedId, spState.subView);
    if (window.location.hash !== canonical) {
        history.replaceState({ seller: true, tab: spState.tab, leadId: spState.selectedId, subView: spState.subView }, '', canonical);
    }

    root.innerHTML = `<div class="sp"><div class="sp-card"><p style="margin:0;color:#94A3B8;">${L('Chargement de votre Espace Vendeur…', 'Loading your Seller Portal…')}</p></div></div>`;

    try {
        const [me, leadsRes] = await Promise.all([
            sellerApi('/me'),
            sellerApi('/leads')
        ]);
        spState.me = me;
        spState.leads = leadsRes.leads || [];
        spLastSig = JSON.stringify(spState.leads);
        renderSellerView();
        startSellerLiveSync();
        if (shouldAutoShowSellerTutorial(me)) {
            openSellerTutorialModal(me);
        }
    } catch (e) {
        root.innerHTML = `<div class="sp">${canSwitchToErp() ? `<div class="sp-top" style="justify-content:flex-end;">${erpSwitchBtnHtml()}</div>` : ''}<div class="sp-card" style="color:#FCA5A5;">${L('Erreur Espace Vendeur :', 'Seller Portal error:')} ${esc(e.message)}</div></div>`;
    }
}

function fmtTimer(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
}

function renderSellerView() {
    const root = document.getElementById('view-seller');
    if (!root) return;

    const selected = spState.selectedId ? spState.leads.find(l => l.id === spState.selectedId) : null;

    const headerHtml = `
        <div class="sp-top">
            <div class="sp-brand">
                <img src="logo.png" alt="" style="width:32px;height:32px;border-radius:8px;">
                <div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <h1>${L('Espace Vendeur Quasar', 'Quasar Seller Portal')}</h1>
                        <span class="sp-live-dot" title="${L('Mise à jour automatique en temps réel', 'Live automatic updates')}">${L('En direct', 'Live')}</span>
                    </div>
                    <div style="font-size:.76rem;color:#94A3B8;">${esc(spState.me?.name || spState.me?.email || '')} · ${L('Mes démos attribuées', 'My assigned demos')}</div>
                </div>
            </div>
            <div style="display:flex;gap:6px;align-items:center;flex-shrink:0;">
                ${canSwitchToErp() ? erpSwitchBtnHtml() : ''}
                <button type="button" class="sp-btn" id="sp-lang" title="${L('Switch to English', 'Passer en français')}" aria-label="${L('Switch to English', 'Passer en français')}" style="height:36px;padding:0 10px;gap:4px;font-size:.78rem;font-weight:800;"><span class="material-icons" style="font-size:17px;">translate</span>${spLang() === 'en' ? 'FR' : 'EN'}</button>
                <button type="button" class="sp-btn" id="sp-help" title="${L('Guide de démarrage', 'Getting started guide')}" aria-label="${L('Guide de démarrage', 'Getting started guide')}" style="width:36px;height:36px;padding:0;color:var(--gold);border-color:rgba(223,165,58,.38);"><span class="material-icons" style="font-size:19px;">help_outline</span></button>
                <button type="button" class="sp-btn" id="sp-refresh" title="${L('Actualiser', 'Refresh')}" aria-label="${L('Actualiser', 'Refresh')}" style="width:36px;height:36px;padding:0;"><span class="material-icons" style="font-size:19px;">refresh</span></button>
                <button type="button" class="sp-btn" onclick="performLogout()" title="${L('Déconnexion', 'Log out')}" aria-label="${L('Déconnexion', 'Log out')}" style="width:36px;height:36px;padding:0;color:#FCA5A5;border-color:rgba(248,113,113,.3);"><span class="material-icons" style="font-size:19px;">logout</span></button>
            </div>
        </div>
    `;

    if (selected && spState.subView === 'book') {
        removeFloatingDock();
        root.innerHTML = `<div class="sp">${headerHtml}${renderSellerBookingPageHtml(selected)}</div>`;
        bindHeaderActions();
        bindSellerBookingPageEvents(selected);
        return;
    }

    if (selected) {
        root.innerHTML = `<div class="sp has-dock">${headerHtml}${renderLeadCardHtml(selected)}</div>`;
        mountFloatingDock(selected);
        mountDesktopSmsWidget(selected);
        bindHeaderActions();
        bindLeadCardEvents(selected);
        if (spState.subView === 'sms') openSmsSheet(selected);
        return;
    }
    removeFloatingDock();

    // Counts per tab
    const counts = { TO_CALL: 0, FOLLOWUP: 0, BOOKED: 0, NOT_INTERESTED: 0, ALL: spState.leads.length, CALENDAR: 0, VIEWS: 0 };
    spState.leads.forEach(l => {
        const st = l.sellerCallStatus || 'TO_CALL';
        if (st === 'TO_CALL') counts.TO_CALL++;
        else if (st === 'NO_ANSWER' || st === 'CALLBACK') counts.FOLLOWUP++;
        else if (st === 'BOOKED') counts.BOOKED++;
        else if (st === 'NOT_INTERESTED') counts.NOT_INTERESTED++;
        if (l.sellerCallbackAt || l.sellerBookedAt) counts.CALENDAR++;
        counts.VIEWS += Number(l.demo?.views || 0);
    });

    const tabs = [
        ['TO_CALL', L('À appeler', 'To call')],
        ['FOLLOWUP', L('À rappeler / Sans rép.', 'Call back / No answer')],
        ['CALENDAR', L('📅 Calendrier', '📅 Calendar')],
        ['VIEWS', L('👀 Visionnages', '👀 Views')],
        ['BOOKED', L('RDV fixé', 'Meeting booked')],
        ['NOT_INTERESTED', L('Pas intéressé', 'Not interested')],
        ['ALL', L('Tous', 'All')]
    ];

    if (spState.tab === 'VIEWS') {
        root.innerHTML = `<div class="sp">
            ${headerHtml}
            <div class="sp-tabs">
                ${tabs.map(([k, lbl]) => `<button type="button" class="sp-tab ${spState.tab === k ? 'active' : ''}" data-sp-tab="${k}"><span>${lbl}</span><span class="sp-cnt">${counts[k]}</span></button>`).join('')}
            </div>
            <div id="sp-views-history-host" class="sp-card"><div style="font-size:.82rem;color:#94A3B8;">${L('Chargement de l\'historique des visionnages…', 'Loading viewing history…')}</div></div>
        </div>`;
        bindHeaderActions();
        root.querySelectorAll('[data-sp-tab]').forEach(b => b.onclick = () => { spState.page = 1; navigateSellerState({ tab: b.dataset.spTab, leadId: null, push: true }); });
        loadAndRenderSellerViewsHistory();
        return;
    }

    if (spState.tab === 'CALENDAR') {
        root.innerHTML = `<div class="sp">
            ${headerHtml}
            <div class="sp-tabs">
                ${tabs.map(([k, lbl]) => `<button type="button" class="sp-tab ${spState.tab === k ? 'active' : ''}" data-sp-tab="${k}"><span>${lbl}</span><span class="sp-cnt">${counts[k]}</span></button>`).join('')}
            </div>
            ${renderSellerCalendarHtml()}
        </div>`;
        bindHeaderActions();
        root.querySelectorAll('[data-sp-tab]').forEach(b => b.onclick = () => { spState.page = 1; navigateSellerState({ tab: b.dataset.spTab, leadId: null, push: true }); });
        mountSellerCalendar();
        return;
    }

    const term = spState.search.toLowerCase().trim();
    const filtered = spState.leads.filter(l => {
        const st = l.sellerCallStatus || 'TO_CALL';
        if (spState.tab === 'TO_CALL' && st !== 'TO_CALL') return false;
        if (spState.tab === 'FOLLOWUP' && st !== 'NO_ANSWER' && st !== 'CALLBACK') return false;
        if (spState.tab === 'BOOKED' && st !== 'BOOKED') return false;
        if (spState.tab === 'NOT_INTERESTED' && st !== 'NOT_INTERESTED') return false;
        if (term) {
            const hay = `${l.business_name} ${l.dm_name} ${l.city} ${l.phone}`.toLowerCase();
            if (!hay.includes(term)) return false;
        }
        return true;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / spState.pageSize));
    if (spState.page > totalPages) spState.page = totalPages;
    const paged = filtered.slice((spState.page - 1) * spState.pageSize, spState.page * spState.pageSize);

    root.innerHTML = `<div class="sp">
        ${headerHtml}
        <div class="sp-tabs">
            ${tabs.map(([k, lbl]) => `<button type="button" class="sp-tab ${spState.tab === k ? 'active' : ''}" data-sp-tab="${k}"><span>${lbl}</span><span class="sp-cnt">${counts[k]}</span></button>`).join('')}
        </div>
        ${renderDueCallbacksHtml()}
        <input type="text" id="sp-search" class="form-input" value="${esc(spState.search)}" placeholder="${L('Rechercher entreprise, ville, téléphone…', 'Search business, city, phone…')}" style="height:40px;background:#13171F;">
        <div style="display:flex;flex-direction:column;gap:9px;">
            ${paged.length ? paged.map(l => {
        const st = CALL_STATUS_META[l.sellerCallStatus || 'TO_CALL'] || CALL_STATUS_META.TO_CALL;
        const demoBadge = l.demo
            ? `<span class="sp-pill" style="color:${l.demo.views ? '#4ADE80' : '#A78BFA'};background:${l.demo.views ? 'rgba(74,222,128,.12)' : 'rgba(167,139,250,.12)'};border-color:${l.demo.views ? 'rgba(74,222,128,.35)' : 'rgba(167,139,250,.35)'};">${l.demo.views ? `${L('Démo vue', 'Demo viewed')} ${l.demo.views}×` : L('Démo envoyée', 'Demo sent')}</span>`
            : '';
        return `<div class="sp-row" data-open-lead="${esc(l.id)}">
                    <div style="min-width:0;flex:1;">
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <strong style="font-size:.96rem;color:#F8FAFC;">${esc(l.business_name)}</strong>
                            <span class="sp-pill" style="color:${st.color};background:${st.bg};border-color:${st.bd};">${L(st.label, st.en)}</span>
                            ${demoBadge}
                        </div>
                        <div style="font-size:.8rem;color:#94A3B8;margin-top:4px;">
                            ${esc(l.city || L('Ville non précisée', 'City not specified'))} ${l.phone ? `· <span style="font-family:monospace;color:#E2E8F0;">${esc(l.phone)}</span>` : ''} · ${(l.lang || 'en').toUpperCase()}
                        </div>
                    </div>
                    <button type="button" class="sp-btn gold" style="height:36px;">${L('Ouvrir &amp; Appeler →', 'Open &amp; Call →')}</button>
                </div>`;
    }).join('') : `<div class="sp-card" style="text-align:center;color:#94A3B8;padding:32px;">${spState.me?.unlinked ? L("Votre compte n'est relié à aucune fiche Équipe (même courriel) : aucun prospect ne peut vous être montré. Demandez à l'administrateur de vérifier votre fiche dans Équipe.", "Your account isn't linked to any Team record (same email), so no prospects can be shown. Ask the administrator to check your record in Team.") : L('Aucun prospect attribué dans cet onglet.', 'No prospects assigned in this tab.')}</div>`}
        </div>
        ${filtered.length > spState.pageSize ? `<div style="display:flex;justify-content:space-between;align-items:center;font-size:.8rem;color:#94A3B8;">
            <span>Page ${spState.page} / ${totalPages} (${filtered.length} prospects)</span>
            <div style="display:flex;gap:6px;">
                <button type="button" class="sp-btn" id="sp-prev" ${spState.page <= 1 ? 'disabled' : ''}>${L('‹ Précédent', '‹ Previous')}</button>
                <button type="button" class="sp-btn" id="sp-next" ${spState.page >= totalPages ? 'disabled' : ''}>${L('Suivant ›', 'Next ›')}</button>
            </div>
        </div>` : ''}
    </div>`;

    bindHeaderActions();
    root.querySelectorAll('[data-sp-tab]').forEach(b => b.onclick = () => { spState.page = 1; navigateSellerState({ tab: b.dataset.spTab, leadId: null, push: true }); });
    root.querySelector('#sp-search')?.addEventListener('input', (e) => { spState.search = e.target.value || ''; spState.page = 1; renderSellerView(); });
    root.querySelectorAll('[data-open-lead]').forEach(r => r.onclick = () => navigateSellerState({ leadId: r.dataset.openLead, push: true }));
    root.querySelectorAll('[data-due-open]').forEach(r => r.onclick = (e) => { e.stopPropagation(); navigateSellerState({ leadId: r.dataset.dueOpen, push: true }); });
    root.querySelectorAll('[data-due-done]').forEach(btn => btn.onclick = async (e) => {
        e.stopPropagation();
        const lid = btn.dataset.dueDone;
        btn.disabled = true;
        try {
            await sellerApi(`/leads/${encodeURIComponent(lid)}/note`, { callbackAt: null });
            const lead = spState.leads.find(x => x.id === lid);
            if (lead) lead.sellerCallbackAt = null;
            spLastSig = JSON.stringify(spState.leads);
            toast(L('Relance marquée comme faite.', 'Follow-up marked as done.'));
            renderSellerView();
        } catch (err) { btn.disabled = false; toast(err.message, 'error'); }
    });
    root.querySelector('#sp-prev')?.addEventListener('click', () => { if (spState.page > 1) { spState.page--; renderSellerView(); } });
    root.querySelector('#sp-next')?.addEventListener('click', () => { if (spState.page < totalPages) { spState.page++; renderSellerView(); } });
}

function toLocalDatetimeValue(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderSellerCalendarHtml() {
    const callbacks = spState.leads
        .filter(l => l.sellerCallbackAt)
        .sort((a, b) => Date.parse(a.sellerCallbackAt) - Date.parse(b.sellerCallbackAt));
    const now = Date.now();
    const defaultDt = toLocalDatetimeValue(new Date(now + 2 * 3600e3).toISOString());

    return `
        <div class="sp-card" style="display:flex;flex-direction:column;gap:10px;">
            <div style="font-size:.76rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:var(--gold);">${L('+ Planifier un appel de relance', '+ Schedule a follow-up call')}</div>
            <div style="display:grid;grid-template-columns:minmax(180px,1.5fr) minmax(170px,1fr) auto;gap:8px;align-items:center;">
                <select id="sp-cal-lead" class="form-input" style="background:#0C0F15;color:#fff;height:38px;">
                    ${spState.leads.length
            ? spState.leads.map(l => `<option value="${esc(l.id)}">${esc(l.business_name)}${l.city ? ` (${esc(l.city)})` : ''}</option>`).join('')
            : `<option value="">${L('Aucun prospect attribué', 'No assigned prospects')}</option>`}
                </select>
                <input type="datetime-local" id="sp-cal-dt" class="form-input" value="${esc(defaultDt)}" style="background:#0C0F15;color:#fff;height:38px;">
                <button type="button" class="sp-btn gold" id="sp-cal-add" ${spState.leads.length ? '' : 'disabled'}>${L('Ajouter', 'Add')}</button>
            </div>
        </div>

        <div class="sp-cal-wrap">
            <div id="sp-fullcalendar"></div>
        </div>

        <div class="sp-card" style="display:flex;flex-direction:column;gap:8px;">
            <div style="font-size:.76rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#FB923C;">${L('Appels de relance planifiés', 'Scheduled follow-up calls')} (${callbacks.length})</div>
            ${callbacks.length ? callbacks.map(l => {
                const ts = Date.parse(l.sellerCallbackAt);
                const overdue = ts && ts < now;
                const fmt = ts ? new Date(ts).toLocaleString(spLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : l.sellerCallbackAt;
                return `<div class="sp-row" data-cal-open="${esc(l.id)}">
                    <div>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <strong style="color:#F8FAFC;">${esc(l.business_name)}</strong>
                            <span class="sp-pill" style="color:${overdue ? '#FCA5A5' : '#FB923C'};background:${overdue ? 'rgba(239,68,68,.15)' : 'rgba(251,146,60,.14)'};border-color:${overdue ? 'rgba(239,68,68,.4)' : 'rgba(251,146,60,.4)'};">${overdue ? L('⚠ En retard · ', '⚠ Overdue · ') : '⏰ '}${esc(fmt)}</span>
                        </div>
                        <div style="font-size:.78rem;color:#94A3B8;margin-top:3px;">${esc(l.phone || '')} ${l.city ? `· ${esc(l.city)}` : ''}</div>
                    </div>
                    <div style="display:flex;gap:6px;" onclick="event.stopPropagation()">
                        <button type="button" class="sp-btn gold" style="height:34px;" data-cal-open="${esc(l.id)}">${L('Appeler →', 'Call →')}</button>
                        <button type="button" class="sp-btn" style="height:34px;" data-cal-clear="${esc(l.id)}" title="${L('Retirer du calendrier', 'Remove from calendar')}">✓</button>
                    </div>
                </div>`;
            }).join('') : `<div style="font-size:.8rem;color:#64748B;">${L("Aucun appel de relance planifié. Ajoutez-en un ci-dessus ou depuis la fiche d'un prospect.", 'No follow-up calls scheduled. Add one above or from a prospect card.')}</div>`}
        </div>
    `;
}

let sellerCalendarInst = null;
function mountSellerCalendar() {
    const calEl = document.getElementById('sp-fullcalendar');
    if (calEl && window.FullCalendar) {
        if (sellerCalendarInst) { try { sellerCalendarInst.destroy(); } catch (_) { } sellerCalendarInst = null; }
        const events = [];
        spState.leads.forEach(l => {
            if (l.sellerCallbackAt) {
                events.push({
                    id: `cb_${l.id}`,
                    title: `📞 ${L('Relance :', 'Follow-up:')} ${l.business_name}`,
                    start: l.sellerCallbackAt,
                    backgroundColor: '#FB923C',
                    borderColor: '#FB923C',
                    textColor: '#0A0C10',
                    extendedProps: { leadId: l.id }
                });
            }
            if (l.sellerBookedAt) {
                events.push({
                    id: `bk_${l.id}`,
                    title: `✓ ${L('RDV :', 'Meeting:')} ${l.business_name}`,
                    start: l.sellerBookedAt,
                    backgroundColor: '#22C55E',
                    borderColor: '#22C55E',
                    textColor: '#052E16',
                    extendedProps: { leadId: l.id }
                });
            }
        });
        const isMobile = window.innerWidth < 700;
        sellerCalendarInst = new window.FullCalendar.Calendar(calEl, {
            locale: spLang(),
            initialView: isMobile ? 'listWeek' : 'dayGridMonth',
            height: 'auto',
            headerToolbar: {
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek,listWeek'
            },
            events,
            eventClick: (info) => {
                const lid = info.event.extendedProps?.leadId;
                if (lid) navigateSellerState({ leadId: lid, push: true });
            }
        });
        sellerCalendarInst.render();
    }

    document.getElementById('sp-cal-add')?.addEventListener('click', async () => {
        const lid = document.getElementById('sp-cal-lead')?.value;
        const dtVal = document.getElementById('sp-cal-dt')?.value;
        if (!lid || !dtVal) return toast(L('Choisissez un prospect et une date/heure.', 'Pick a prospect and a date/time.'), 'warning');
        const iso = new Date(dtVal).toISOString();
        try {
            const res = await sellerApi(`/leads/${encodeURIComponent(lid)}/note`, {
                callStatus: 'CALLBACK',
                callbackAt: iso,
                note: `${L('Appel de relance planifié pour le', 'Follow-up call scheduled for')} ${new Date(iso).toLocaleString(spLocale(), { dateStyle: 'short', timeStyle: 'short' })}.`
            });
            const lead = spState.leads.find(x => x.id === lid);
            if (lead) {
                lead.sellerCallStatus = 'CALLBACK';
                lead.sellerCallbackAt = iso;
                lead.sellerNotes = res.sellerNotes || lead.sellerNotes;
            }
            spLastSig = JSON.stringify(spState.leads);
            toast(L('✓ Appel de relance ajouté au calendrier !', '✓ Follow-up call added to the calendar!'));
            renderSellerView();
        } catch (e) { toast(e.message, 'error'); }
    });

    document.querySelectorAll('[data-cal-open]').forEach(el => {
        el.onclick = () => navigateSellerState({ leadId: el.dataset.calOpen, push: true });
    });
    document.querySelectorAll('[data-cal-clear]').forEach(btn => {
        btn.onclick = async () => {
            const lid = btn.dataset.calClear;
            try {
                await sellerApi(`/leads/${encodeURIComponent(lid)}/note`, { callbackAt: null });
                const lead = spState.leads.find(x => x.id === lid);
                if (lead) lead.sellerCallbackAt = null;
                spLastSig = JSON.stringify(spState.leads);
                toast(L('Relance marquée comme terminée.', 'Follow-up marked as completed.'));
                renderSellerView();
            } catch (e) { toast(e.message, 'error'); }
        };
    });
}

async function loadAndRenderSellerViewsHistory(selectedDemoId = '') {
    const host = document.getElementById('sp-views-history-host');
    if (!host) return;
    const isEn = L('fr', 'en') === 'en';
    host.innerHTML = `<div style="font-size:.82rem;color:#94A3B8;text-align:center;padding:24px;">${L('Chargement de l\'historique des démos…', 'Loading demo history…')}</div>`;
    try {
        const qs = selectedDemoId ? `?demo=${encodeURIComponent(selectedDemoId)}` : '';
        const res = await sellerApi(`/views-history${qs}`);
        const items = res.items || [];
        const demos = res.demos || [];
        host.innerHTML = `
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap;">
                <select id="sp-vh-demo-sel" class="form-input" style="width:auto;flex:1;min-width:190px;height:36px;margin:0;background:#0C0F15;color:#fff;">
                    <option value="">${L('Toutes mes démos attribuées', 'All my assigned demos')}</option>
                    ${demos.map(d => `<option value="${esc(d.id)}" ${d.id === selectedDemoId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
                </select>
                <button type="button" class="sp-btn" id="sp-vh-reload" style="height:36px;"><span class="material-icons" style="font-size:16px;">refresh</span>${L('Actualiser', 'Refresh')}</button>
            </div>
            <div id="sp-vh-list">${renderDemoHistoryHtml(items, { singleDemo: Boolean(selectedDemoId), isEn, clickableLead: true })}</div>
        `;
        host.querySelector('#sp-vh-demo-sel')?.addEventListener('change', (e) => loadAndRenderSellerViewsHistory(e.target.value));
        host.querySelector('#sp-vh-reload')?.addEventListener('click', () => loadAndRenderSellerViewsHistory(selectedDemoId));
        host.querySelectorAll('[data-vh-open]').forEach(el => {
            el.onclick = () => navigateSellerState({ leadId: el.dataset.vhOpen, push: true });
        });
    } catch (e) {
        host.innerHTML = `<div style="color:#FCA5A5;font-size:.82rem;">${esc(e.message)}</div>`;
    }
}

function bindHeaderActions() {
    const refBtn = document.getElementById('sp-refresh');
    if (refBtn) refBtn.onclick = () => initSellerPortal();
    const langBtn = document.getElementById('sp-lang');
    if (langBtn) langBtn.onclick = () => setSellerLang(spLang() === 'en' ? 'fr' : 'en');
    const helpBtn = document.getElementById('sp-help');
    if (helpBtn) helpBtn.onclick = () => openSellerTutorialModal(spState.me);
}

function renderLeadCardHtml(l) {
    const st = CALL_STATUS_META[l.sellerCallStatus || 'TO_CALL'] || CALL_STATUS_META.TO_CALL;
    const isFr = l.lang === 'fr';
    const scriptText = isFr
        ? `« Salut${l.dm_name ? ' ' + l.dm_name : ''}, je vous ai envoyé une démo web pour ${l.business_name}, l'avez-vous reçue ? »`
        : `“Hi${l.dm_name ? ' ' + l.dm_name : ''}, I sent you a custom web demo for ${l.business_name}, did you get a chance to see it?”`;
    const isCalling = ['connecting', 'ringing', 'connected'].includes(spState.callState);

    return `
        <div>
            <button type="button" class="sp-btn" id="sp-back">← ${L('Retour à mes démos attribuées', 'Back to my assigned demos')}</button>
        </div>

        <!-- Bloc 1: Infos essentielles + Dialer ERP -->
        <div class="sp-card" style="display:flex;flex-direction:column;gap:12px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
                <div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <h2 style="margin:0;font-size:1.25rem;color:#F8FAFC;">${esc(l.business_name)}</h2>
                        <span class="sp-pill" style="color:${st.color};background:${st.bg};border-color:${st.bd};">${L(st.label, st.en)}</span>
                        <span class="sp-pill" style="color:#CBD5E1;background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.15);">${(l.lang || 'en').toUpperCase()}</span>
                    </div>
                    <div style="font-size:.85rem;color:#94A3B8;margin-top:5px;">
                        ${l.dm_name ? `${L('Contact :', 'Contact:')} <strong style="color:#E2E8F0;">${esc(l.dm_name)}</strong> · ` : ''}
                        ${esc([l.city, l.state].filter(Boolean).join(', ') || L('Ville non précisée', 'City not specified'))}
                        ${l.email ? ` · ${esc(l.email)}` : ''}
                    </div>
                    <div style="font-size:1.1rem;font-weight:800;font-family:monospace;color:var(--gold);margin-top:6px;">
                        ${esc(l.phone || L('Aucun téléphone', 'No phone'))}
                    </div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                    ${l.phone ? (isCalling ? `
                        <button type="button" class="sp-btn hangup" id="sp-hangup"><span class="material-icons">call_end</span> ${L('Raccrocher', 'Hang up')}</button>
                    ` : `
                        <button type="button" class="sp-btn call" id="sp-call-webrtc"><span class="material-icons">call</span> ${L("Appeler depuis l'ERP", 'Call from the ERP')}</button>
                        ${!spState.me?.voiceReady ? `<a href="tel:${esc(l.phone)}" class="sp-btn" title="${L('Appel téléphonique natif (si WebRTC non configuré)', 'Native phone call (if WebRTC is not set up)')}">📱 ${L('Appel GSM', 'Mobile call')}</a>` : ''}
                    `) : ''}
                </div>
            </div>

            ${isCalling ? `
                <div class="sp-dialer-bar">
                    <div>
                        <strong style="color:#4ADE80;">● ${esc(spState.callLabel || L('Appel en cours', 'Call in progress'))}</strong>
                        <span id="sp-call-timer" style="font-family:monospace;margin-left:10px;color:#F8FAFC;font-weight:700;">${fmtTimer(spState.callTimerSec)}</span>
                    </div>
                    <div style="display:flex;gap:6px;">
                        <button type="button" class="sp-btn" id="sp-mute" style="height:34px;">${spState.callMuted ? L('🔇 Micro coupé', '🔇 Muted') : L('🎙️ Muet', '🎙️ Mute')}</button>
                        <button type="button" class="sp-btn" id="sp-toggle-pad" style="height:34px;">⌨️ ${L('Clavier', 'Keypad')}</button>
                    </div>
                </div>
                ${spState.showKeypad ? `<div class="sp-keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map(d => `<button type="button" data-dtmf="${d}">${d}</button>`).join('')}</div>` : ''}
            ` : ''}
        </div>

        <!-- Bloc 2: Script d'appel -->
        <div class="sp-card" style="background:rgba(223,165,58,.06);border-color:rgba(223,165,58,.28);">
            <div style="font-size:.74rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:var(--gold);margin-bottom:6px;">${L("Script d'accroche", 'Opening script')} (${isFr ? 'Français' : 'English'})</div>
            <div style="font-size:.98rem;font-weight:600;color:#FEF3C7;line-height:1.45;">${esc(scriptText)}</div>
            <div style="font-size:.78rem;color:#CBD5E1;margin-top:6px;">${L('Objectif : confirmer la réception de la démo → proposer un appel de découverte de 15 min et réserver directement le créneau ci-dessous.', 'Goal: confirm the demo was received → offer a 15-min discovery call and book the slot right below.')}</div>
        </div>

        <!-- Bloc 3: Démo Web (desktop uniquement — sur mobile, accessible via Quick Action Démo) -->
        <div class="sp-card sp-desktop-only" id="sp-demo-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <div>
                    <div style="font-size:.74rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#94A3B8;">${L('Démo Web du prospect', "Prospect's web demo")}</div>
                    <div style="font-size:.86rem;color:#E2E8F0;margin-top:4px;">
                        ${l.demo
            ? (l.demo.views > 0 ? `👀 ${L('Déjà visionnée', 'Already viewed')} <strong>${l.demo.views}×</strong>${l.demo.bestPct ? ` (${L('vidéo vue à', 'video watched')} ${l.demo.bestPct} %)` : ''}` : L('Démo prête / envoyée (pas encore visionnée)', 'Demo ready / sent (not viewed yet)'))
            : L('Aucune démo web liée pour ce prospect.', 'No web demo linked to this prospect.')}
                    </div>
                </div>
                ${l.demo ? `<div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <a href="${esc(l.demo.url)}" target="_blank" class="sp-btn gold"><span class="material-icons" style="font-size:17px;">open_in_new</span> ${L('Ouvrir la démo', 'Open demo')}</a>
                    <button type="button" class="sp-btn" id="sp-send-demo-desktop" ${l.phone ? '' : 'disabled'}><span class="material-icons" style="font-size:17px;">send</span> ${L('Envoyer par SMS', 'Send by SMS')}</button>
                    ${l.demo.videoUrl ? `<a href="${esc(l.demo.videoUrl)}" target="_blank" class="sp-btn"><span class="material-icons" style="font-size:17px;">movie</span> ${L('Vidéo', 'Video')}</a>` : ''}
                    <button type="button" class="sp-btn" id="sp-copy-demo">${L('Copier lien', 'Copy link')}</button>
                </div>` : ''}
            </div>
        </div>

        <!-- Bloc 3C: Historique de visionnage du prospect (Desktop & Mobile) -->
        <div class="sp-card" id="sp-views-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
                <div style="font-size:.74rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#4ADE80;">👀 ${L('Historique de visionnage', 'Viewing history')}</div>
                <span id="sp-views-summary" style="font-size:.72rem;color:#94A3B8;">${L('Chargement…', 'Loading…')}</span>
            </div>
            <div id="sp-views-list" class="sp-views-list">
                <div style="font-size:.78rem;color:#64748B;">${L('Chargement des visionnages du prospect…', 'Loading prospect views…')}</div>
            </div>
        </div>

        <!-- Bloc 4: Booking Appel Découverte (desktop uniquement — sur mobile, page dédiée via Quick Action Booker) -->
        <div class="sp-card sp-desktop-only" id="sp-booking-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                <div>
                    <div style="font-size:.74rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#4ADE80;">${L('Booking — Appel de découverte', 'Booking — Discovery call')}</div>
                    ${l.sellerBookedAt ? `<div style="font-size:.84rem;color:#4ADE80;font-weight:700;margin-top:3px;">✓ ${L('RDV déjà fixé :', 'Meeting already booked:')} ${esc(new Date(l.sellerBookedAt).toLocaleString(spLocale(), { dateStyle: 'medium', timeStyle: 'short' }))}</div>` : `<div style="font-size:.8rem;color:#94A3B8;margin-top:2px;">${L("Choisissez un créneau libre dans l'agenda Quasar pour booker le prospect immédiatement.", "Pick a free slot in Quasar's calendar to book the prospect right away.")}</div>`}
                </div>
                <button type="button" class="sp-btn" id="sp-load-slots">📅 ${L('Charger les créneaux disponibles', 'Load available slots')}</button>
            </div>
            <div id="sp-booking-box" style="display:none;margin-top:10px;border-top:1px solid rgba(255,255,255,.07);padding-top:12px;"></div>
        </div>

        <!-- Bloc 5: Résultat d'appel & Notes -->
        <div class="sp-card" id="sp-notes-card" style="display:flex;flex-direction:column;gap:12px;">
            <div style="font-size:.74rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#94A3B8;">${L("Résultat d'appel &amp; Notes", 'Call outcome &amp; Notes')}</div>
            <div style="display:flex;gap:7px;flex-wrap:wrap;">
                ${['TO_CALL', 'NO_ANSWER', 'CALLBACK', 'NOT_INTERESTED'].map(k => [k, L(CALL_STATUS_META[k].label, CALL_STATUS_META[k].en)]).map(([k, lbl]) => `
                    <button type="button" class="sp-tab ${l.sellerCallStatus === k ? 'active' : ''}" data-set-status="${k}">${lbl}</button>
                `).join('')}
            </div>
            <div class="sp-cb-bar">
                <span style="font-size:.78rem;font-weight:700;color:#FB923C;">⏰ ${L('Relance :', 'Follow-up:')}</span>
                <input type="datetime-local" id="sp-cb-dt" class="form-input" value="${esc(toLocalDatetimeValue(l.sellerCallbackAt || new Date(Date.now() + 2 * 3600e3).toISOString()))}" style="background:#0C0F15;color:#fff;height:34px;flex:1;min-width:170px;font-size:.8rem;">
                <button type="button" class="sp-btn" data-cb-quick="2h" style="height:32px;padding:0 9px;font-size:.75rem;">+2 h</button>
                <button type="button" class="sp-btn" data-cb-quick="tomorrow" style="height:32px;padding:0 9px;font-size:.75rem;">${L('Demain 10h', 'Tomorrow 10am')}</button>
                <button type="button" class="sp-btn gold" id="sp-cb-save" style="height:34px;font-size:.78rem;">${L('Inscrire au calendrier', 'Add to calendar')}</button>
                ${l.sellerCallbackAt ? `<button type="button" class="sp-btn" id="sp-cb-clear" style="height:34px;padding:0 9px;font-size:.75rem;" title="${L('Effacer la relance', 'Clear follow-up')}">✕</button>` : ''}
            </div>
            ${l.sellerCallbackAt ? `<div style="font-size:.78rem;color:#FB923C;font-weight:600;">✓ ${L('Appel de relance inscrit pour le', 'Follow-up call set for')} ${esc(new Date(l.sellerCallbackAt).toLocaleString(spLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</div>` : ''}
            <div style="display:flex;gap:8px;flex-direction:column;">
                <textarea id="sp-note-input" class="form-input" rows="3" placeholder="${L("Prendre des notes pendant ou après l'appel…", 'Take notes during or after the call…')}" style="background:#0C0F15;color:#F8FAFC;"></textarea>
                <div style="display:flex;justify-content:flex-end;">
                    <button type="button" class="sp-btn gold" id="sp-save-note">${L('Enregistrer la note', 'Save note')}</button>
                </div>
            </div>
            ${(l.sellerNotes || []).length ? `<div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;">
                ${[...l.sellerNotes].reverse().map(n => `<div class="sp-note">
                    <div style="font-size:.7rem;color:#64748B;margin-bottom:3px;">${esc(n.author || L('Vendeur', 'Seller'))} · ${esc(n.createdAt ? new Date(n.createdAt).toLocaleString(spLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '')}</div>
                    <div>${esc(n.text)}</div>
                </div>`).join('')}
            </div>` : `<div style="font-size:.78rem;color:#64748B;">${L('Aucune note enregistrée pour ce prospect.', 'No notes saved for this prospect.')}</div>`}
        </div>
    `;
}

function renderFloatingDockInnerHtml(l) {
    const isCalling = ['connecting', 'ringing', 'connected'].includes(spState.callState);
    return `<div class="sp-dock-in">
            ${isCalling
            ? `<button type="button" class="sp-dock-btn hangup" id="sp-dock-hangup"><span class="material-icons">call_end</span><span>${L('Raccrocher', 'Hang up')}</span></button>`
            : `<button type="button" class="sp-dock-btn call" id="sp-dock-call" ${l.phone ? '' : 'disabled'}><span class="material-icons">call</span><span>${L('Appeler', 'Call')}</span></button>`}
            <button type="button" class="sp-dock-btn" id="sp-dock-sms" style="border-color:rgba(56,189,248,.35);color:#7DD3FC;"><span class="material-icons">textsms</span><span id="sp-dock-sms-lbl">SMS</span></button>
            <button type="button" class="sp-dock-btn ${l.demo ? 'gold' : ''}" id="sp-dock-demo" ${l.demo ? '' : 'disabled'}><span class="material-icons">${l.demo ? 'web' : 'web_asset_off'}</span><span>${L('Démo', 'Demo')}</span></button>
            <button type="button" class="sp-dock-btn" id="sp-dock-book"><span class="material-icons">event_available</span><span>${L('Booker', 'Book')}</span></button>
            <button type="button" class="sp-dock-btn" id="sp-dock-note"><span class="material-icons">edit_note</span><span>Note</span></button>
        </div>`;
}

let lastLeadSmsCache = { leadId: null, messages: null };

function openSmsSheet(l) {
    const old = document.getElementById('sp-sms-sheet');
    if (old) old.remove();
    const bg = document.createElement('div');
    bg.id = 'sp-sms-sheet';
    bg.setAttribute('role', 'dialog');
    bg.setAttribute('aria-modal', 'true');
    bg.style.cssText = 'position:fixed;inset:0;z-index:2600;background:#0B0E14;display:flex;flex-direction:column;width:100vw;height:100dvh;overflow:hidden;';
    bg.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;padding:max(12px, env(safe-area-inset-top)) 12px 12px;background:#11151D;border-bottom:1px solid rgba(255,255,255,.09);flex-shrink:0;">
            <button type="button" class="sp-btn" data-close style="height:36px;width:36px;padding:0;" aria-label="${L('Retour', 'Back')}"><span class="material-icons">arrow_back</span></button>
            <div style="min-width:0;flex:1;">
                <div style="color:#F8FAFC;font-size:.96rem;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(l.business_name)}</div>
                <div style="font-size:.72rem;color:#94A3B8;font-family:monospace;">${esc(l.phone || 'SMS')}</div>
            </div>
        </div>
        <div id="sp-sms-sheet-log" class="sp-sms-log" style="flex:1;max-height:none;padding:12px 10px;-webkit-overflow-scrolling:touch;">
            <div style="font-size:.82rem;color:#94A3B8;">${L('Chargement…', 'Loading…')}</div>
        </div>
        <form id="sp-sms-sheet-form" style="display:flex;gap:8px;align-items:flex-end;padding:10px 10px max(12px, env(safe-area-inset-bottom));border-top:1px solid rgba(255,255,255,.09);background:#11151D;flex-shrink:0;">
            <textarea id="sp-sms-sheet-input" rows="3" class="form-input" placeholder="${l.phone ? L('Écrire un SMS au prospect…', 'Write an SMS to the prospect…') : L('Aucun numéro', 'No number')}" ${l.phone ? '' : 'disabled'} style="flex:1;min-height:112px;padding:10px 12px;font-size:.9rem;line-height:1.42;background:#0A0D12;color:#fff;border-radius:11px;resize:none;"></textarea>
            <button type="submit" id="sp-sms-sheet-send" class="sp-btn gold" ${l.phone ? '' : 'disabled'} style="height:44px;padding:0 16px;flex-shrink:0;">${L('Envoyer', 'Send')}</button>
        </form>
    `;
    bg.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) {
            if (history.state?.seller && history.state?.subView === 'sms') history.back();
            else navigateSellerState({ leadId: l.id, subView: null, push: false });
        }
    });
    document.body.appendChild(bg);

    bg.querySelector('#sp-sms-sheet-form').onsubmit = async (e) => {
        e.preventDefault();
        await sendSellerSmsMessage(l, bg.querySelector('#sp-sms-sheet-input'), bg.querySelector('#sp-sms-sheet-send'));
    };

    const logEl = bg.querySelector('#sp-sms-sheet-log');
    if (lastLeadSmsCache.leadId === l.id && Array.isArray(lastLeadSmsCache.messages)) {
        paintSmsLogs(lastLeadSmsCache.messages);
    } else {
        sellerApi(`/leads/${encodeURIComponent(l.id)}/sms`)
            .then(res => {
                const msgs = res.messages || [];
                lastLeadSmsCache = { leadId: l.id, messages: msgs };
                paintSmsLogs(msgs);
            })
            .catch(e => { logEl.innerHTML = `<div style="font-size:.8rem;color:#FCA5A5;">${esc(e.message)}</div>`; });
    }
}

function openDemoActionSheet(l) {
    if (!l?.demo) return;
    const old = document.getElementById('sp-demo-sheet');
    if (old) old.remove();
    const bg = document.createElement('div');
    bg.id = 'sp-demo-sheet';
    bg.className = 'sp-sheet-bg';
    bg.innerHTML = `<div class="sp-sheet" role="dialog" aria-modal="true">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div>
                <strong style="color:var(--gold);font-size:1rem;">${L('Démo Web', 'Web demo')} · ${esc(l.business_name)}</strong>
                <div style="font-size:.76rem;color:#94A3B8;margin-top:2px;">${l.demo.views > 0 ? `👀 ${L('Déjà visionnée', 'Already viewed')} ${l.demo.views}×${l.demo.bestPct ? ` · ${L('vidéo', 'video')} ${l.demo.bestPct}%` : ''}` : L('Pas encore visionnée', 'Not viewed yet')}</div>
            </div>
            <button type="button" class="sp-btn" data-close style="height:32px;padding:0 10px;">✕</button>
        </div>
        <a href="${esc(l.demo.url)}" target="_blank" class="sp-btn gold" style="height:44px;font-size:.9rem;"><span class="material-icons">open_in_new</span> ${L('Ouvrir la démo', 'Open demo')}</a>
        <button type="button" class="sp-btn call" id="sp-sheet-send-demo" ${l.phone ? '' : 'disabled'}><span class="material-icons">send</span> ${L('Envoyer le lien au prospect (SMS)', 'Send the link to the prospect (SMS)')}</button>
        ${l.demo.videoUrl ? `<a href="${esc(l.demo.videoUrl)}" target="_blank" class="sp-btn" style="height:40px;"><span class="material-icons">movie</span> ${L('Voir la vidéo de présentation', 'Watch the presentation video')}</a>` : ''}
        <button type="button" class="sp-btn" id="sp-sheet-copy" style="height:38px;"><span class="material-icons" style="font-size:17px;">content_copy</span> ${L('Copier le lien', 'Copy the link')}</button>
    </div>`;

    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    bg.querySelector('#sp-sheet-copy').onclick = () => {
        navigator.clipboard?.writeText(l.demo.url);
        toast(L('Lien de la démo copié !', 'Demo link copied!'));
        bg.remove();
    };
    bg.querySelector('#sp-sheet-send-demo').onclick = async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = L('Envoi du SMS…', 'Sending SMS…');
        try {
            const res = await sellerApi(`/leads/${encodeURIComponent(l.id)}/send-demo`, {});
            l.sellerNotes = res.sellerNotes || l.sellerNotes;
            spLastSig = JSON.stringify(spState.leads);
            bg.remove();
            toast(L('✓ Lien de la démo envoyé par SMS au prospect !', '✓ Demo link sent to the prospect by SMS!'));
            renderSellerView();
        } catch (err) {
            toast(`${L('Erreur SMS :', 'SMS error:')} ${err.message}`, 'error');
            btn.disabled = false;
            btn.innerHTML = '<span class="material-icons">send</span> ' + L('Envoyer le lien au prospect (SMS)', 'Send the link to the prospect (SMS)');
        }
    };
    document.body.appendChild(bg);
}

function renderSellerBookingPageHtml(l) {
    return `
        <div>
            <button type="button" class="sp-btn" id="sp-bk-back">← ${L('Retour à', 'Back to')} ${esc(l.business_name)}</button>
        </div>
        <div class="sp-card" style="display:flex;flex-direction:column;gap:14px;">
            <div>
                <div style="font-size:.74rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#4ADE80;">${L('Booking — Appel de découverte (30 min)', 'Booking — Discovery call (30 min)')}</div>
                <h2 style="margin:4px 0 2px;font-size:1.18rem;color:#F8FAFC;">${esc(l.business_name)}</h2>
                <div style="font-size:.8rem;color:#94A3B8;">${L("Choisissez un créneau libre dans l'agenda Quasar pour confirmer le RDV.", "Pick a free slot in Quasar's calendar to confirm the meeting.")}</div>
                ${l.sellerBookedAt ? `<div style="font-size:.82rem;color:#4ADE80;font-weight:700;margin-top:6px;">✓ ${L('RDV actuel :', 'Current meeting:')} ${esc(new Date(l.sellerBookedAt).toLocaleString(spLocale(), { dateStyle: 'medium', timeStyle: 'short' }))}</div>` : ''}
            </div>
            <div id="sp-booking-page-body">
                <div style="font-size:.84rem;color:#94A3B8;">${L('Chargement des créneaux disponibles…', 'Loading available slots…')}</div>
            </div>
        </div>
    `;
}

async function bindSellerBookingPageEvents(l) {
    document.getElementById('sp-bk-back').onclick = () => {
        if (history.state?.seller && history.state?.subView === 'book') history.back();
        else navigateSellerState({ leadId: l.id, subView: null, push: false });
    };

    const box = document.getElementById('sp-booking-page-body');
    if (!box) return;
    try {
        const r = await fetch(`${API_BASE}/api/booking/slots?type=decouverte`);
        const data = await r.json();
        const slots = (data.slots || []).slice(0, 32);
        if (!slots.length) {
            box.innerHTML = `<div style="font-size:.84rem;color:#FCA5A5;">${L('Aucun créneau libre trouvé pour le moment.', 'No free slots found right now.')}</div>`;
            return;
        }
        let pickedSlot = slots[0];
        box.innerHTML = `
            <div style="font-size:.8rem;color:#CBD5E1;font-weight:700;margin-bottom:6px;">${L('1. Sélectionnez un créneau :', '1. Pick a slot:')}</div>
            <div class="sp-slots" id="sp-slots-list">
                ${slots.map((iso, i) => `<button type="button" class="sp-slot ${i === 0 ? 'on' : ''}" data-slot="${esc(iso)}">${esc(new Date(iso).toLocaleString(spLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</button>`).join('')}
            </div>
            <div style="font-size:.8rem;color:#CBD5E1;font-weight:700;margin:14px 0 6px;">${L('2. Coordonnées du prospect :', '2. Prospect details:')}</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;">
                <input id="sp-bk-name" class="form-input" placeholder="${L('Nom du prospect', 'Prospect name')}" value="${esc(l.dm_name || l.business_name)}" style="background:#0C0F15;color:#fff;height:40px;">
                <input id="sp-bk-email" class="form-input" placeholder="${L('Courriel du prospect', 'Prospect email')}" value="${esc(l.email || '')}" style="background:#0C0F15;color:#fff;height:40px;">
                <input id="sp-bk-phone" class="form-input" placeholder="${L('Téléphone', 'Phone')}" value="${esc(l.phone || '')}" style="background:#0C0F15;color:#fff;height:40px;">
            </div>
            <button type="button" class="sp-btn call" id="sp-bk-confirm" style="width:100%;margin-top:16px;">✓ ${L('Confirmer le RDV découverte', 'Confirm discovery meeting')}</button>
        `;
        box.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => {
            pickedSlot = b.dataset.slot;
            box.querySelectorAll('[data-slot]').forEach(x => x.classList.toggle('on', x === b));
        });
        box.querySelector('#sp-bk-confirm').onclick = async (e) => {
            const btn = e.currentTarget;
            const name = box.querySelector('#sp-bk-name').value.trim() || l.business_name;
            const email = box.querySelector('#sp-bk-email').value.trim();
            const phone = box.querySelector('#sp-bk-phone').value.trim() || l.phone;
            if (!email || !email.includes('@')) return toast(L('Entrez un courriel valide pour envoyer l\'invitation RDV.', 'Enter a valid email to send the meeting invite.'), 'warning');
            btn.disabled = true;
            btn.textContent = L('Réservation en cours…', 'Booking…');
            try {
                const br = await fetch(`${API_BASE}/api/booking/book`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        type: 'decouverte',
                        start: pickedSlot,
                        name,
                        email,
                        phone,
                        company: l.business_name,
                        lang: l.lang || 'fr',
                        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Moncton',
                        message: `Réservé par vendeur externe (${spState.me?.name || ''}) — Lead ${l.id}`
                    })
                });
                const bData = await br.json();
                if (!bData.success && !bData.appointment) throw new Error(bData.error || L('Échec réservation', 'Booking failed'));
                const upd = await sellerApi(`/leads/${encodeURIComponent(l.id)}/booked`, {
                    start: pickedSlot,
                    appointmentId: bData.appointment?.id || bData.id || null
                });
                l.sellerCallStatus = 'BOOKED';
                l.sellerBookedAt = pickedSlot;
                l.sellerNotes = upd.sellerNotes || l.sellerNotes;
                spLastSig = JSON.stringify(spState.leads);
                toast(L('🎉 RDV appel de découverte confirmé et synchronisé !', '🎉 Discovery call meeting confirmed and synced!'));
                navigateSellerState({ leadId: l.id, subView: null, push: false });
            } catch (err) {
                toast(`${L('Erreur réservation :', 'Booking error:')} ${err.message}`, 'error');
                btn.disabled = false;
                btn.textContent = L('✓ Confirmer le RDV découverte', '✓ Confirm discovery meeting');
            }
        };
    } catch (err) {
        box.innerHTML = `<div style="font-size:.84rem;color:#FCA5A5;">${L('Impossible de charger les créneaux :', 'Could not load slots:')} ${esc(err.message)}</div>`;
    }
}

function bindLeadCardEvents(l) {
    document.getElementById('sp-dock-call')?.addEventListener('click', () => document.getElementById('sp-call-webrtc')?.click());
    document.getElementById('sp-dock-hangup')?.addEventListener('click', () => hangupCall());
    document.getElementById('sp-dock-sms')?.addEventListener('click', () => navigateSellerState({ leadId: l.id, subView: 'sms', push: true }));
    document.getElementById('sp-dock-demo')?.addEventListener('click', () => openDemoActionSheet(l));
    document.getElementById('sp-dock-book')?.addEventListener('click', () => navigateSellerState({ leadId: l.id, subView: 'book', push: true }));
    document.getElementById('sp-open-booking-inline')?.addEventListener('click', () => navigateSellerState({ leadId: l.id, subView: 'book', push: true }));
    document.getElementById('sp-dock-note')?.addEventListener('click', () => {
        document.getElementById('sp-notes-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => document.getElementById('sp-note-input')?.focus(), 250);
    });
    document.getElementById('sp-back').onclick = () => {
        if (history.state?.seller && history.state?.leadId) {
            history.back();
        } else {
            navigateSellerState({ leadId: null, push: false });
        }
    };

    document.getElementById('sp-copy-demo')?.addEventListener('click', () => {
        if (l.demo?.url) {
            navigator.clipboard?.writeText(l.demo.url);
            toast(L('Lien de la démo copié !', 'Demo link copied!'));
        }
    });
    document.getElementById('sp-send-demo-desktop')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = L('Envoi…', 'Sending…');
        try {
            const res = await sellerApi(`/leads/${encodeURIComponent(l.id)}/send-demo`, {});
            l.sellerNotes = res.sellerNotes || l.sellerNotes;
            spLastSig = JSON.stringify(spState.leads);
            toast(L('✓ Lien de la démo envoyé par SMS au prospect !', '✓ Demo link sent to the prospect by SMS!'));
            renderSellerView();
        } catch (err) {
            toast(`${L('Erreur SMS :', 'SMS error:')} ${err.message}`, 'error');
            btn.disabled = false;
            btn.innerHTML = '<span class="material-icons" style="font-size:17px;">send</span> ' + L('Envoyer par SMS', 'Send by SMS');
        }
    });

    // Load prospect demo viewing history (reuses exact Web Demos history renderer: devices + daily timeline)
    const viewsListEl = document.getElementById('sp-views-list');
    const viewsSumEl = document.getElementById('sp-views-summary');
    if (viewsListEl) {
        const isEn = L('fr', 'en') === 'en';
        sellerApi(`/leads/${encodeURIComponent(l.id)}/views`)
            .then(res => {
                const items = res.items || [];
                const visits = items.filter(i => i.type === 'visit').length;
                if (viewsSumEl) viewsSumEl.textContent = `${visits} ${L('visite(s)', 'visit(s)')}`;
                viewsListEl.innerHTML = renderDemoHistoryHtml(items, { singleDemo: true, isEn, clickableLead: false });
            })
            .catch(e => {
                if (viewsSumEl) viewsSumEl.textContent = L('Erreur', 'Error');
                viewsListEl.innerHTML = `<div style="font-size:.78rem;color:#FCA5A5;">${esc(e.message)}</div>`;
            });
    }

    // Load read-only SMS conversation between AI/Quasar and this prospect (desktop floating widget + mobile dock badge/cache)
    const wLogEl = document.getElementById('sp-sms-w-log');
    const wCntEl = document.getElementById('sp-sms-fab-cnt');
    const dockSmsLbl = document.getElementById('sp-dock-sms-lbl');
    lastLeadSmsCache = { leadId: null, messages: null };
    sellerApi(`/leads/${encodeURIComponent(l.id)}/sms`)
        .then(res => {
            const msgs = res.messages || [];
            lastLeadSmsCache = { leadId: l.id, messages: msgs };
            if (wCntEl) wCntEl.textContent = String(msgs.length);
            if (dockSmsLbl) dockSmsLbl.textContent = msgs.length ? `SMS (${msgs.length})` : 'SMS';
            if (wLogEl) {
                wLogEl.innerHTML = !msgs.length
                    ? `<div style="font-size:.78rem;color:#64748B;">${L('Aucun échange SMS trouvé pour ce prospect.', 'No SMS exchange found for this prospect.')}</div>`
                    : msgs.map(m => {
                        const dt = m.timestamp ? new Date(m.timestamp).toLocaleString(spLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '';
                        return `<div class="sp-sms-b ${m.role === 'prospect' ? 'prospect' : 'quasar'}"><div class="sp-sms-meta">${m.role === 'prospect' ? 'Prospect' : L('Quasar / IA', 'Quasar / AI')}${dt ? ` · ${esc(dt)}` : ''}</div><div>${esc(m.text)}</div></div>`;
                    }).join('');
                wLogEl.scrollTop = wLogEl.scrollHeight;
            }
        })
        .catch(e => {
            if (wCntEl) wCntEl.textContent = '!';
            if (wLogEl) wLogEl.innerHTML = `<div style="font-size:.78rem;color:#FCA5A5;">${esc(e.message)}</div>`;
        });

    // Twilio WebRTC Call controls
    document.getElementById('sp-call-webrtc')?.addEventListener('click', async () => {
        try {
            spState.callTimerSec = 0;
            spState.callMuted = false;
            spState.showKeypad = false;
            await startWebRtcCall({
                to: l.phone,
                leadId: l.id,
                record: true,
                onStateChange: (st, lbl) => {
                    spState.callState = st;
                    spState.callLabel = trCallLabel(lbl);
                    if (st === 'connected' && !spState.callTimerInt) {
                        spState.callTimerInt = setInterval(() => {
                            spState.callTimerSec++;
                            const el = document.getElementById('sp-call-timer');
                            if (el) el.textContent = fmtTimer(spState.callTimerSec);
                        }, 1000);
                    }
                    if (st === 'idle' || st === 'error') {
                        if (spState.callTimerInt) { clearInterval(spState.callTimerInt); spState.callTimerInt = null; }
                    }
                    renderSellerView();
                },
                onEnded: async ({ durationSec, status, recording }) => {
                    if (spState.callTimerInt) { clearInterval(spState.callTimerInt); spState.callTimerInt = null; }
                    // Browser recording of the call: sent to the server, then linked to the call log
                    const rec = recording ? await recording : null;
                    try {
                        const res = await sellerApi(`/leads/${encodeURIComponent(l.id)}/call-log`, {
                            durationSec, status,
                            ...(rec?.url ? { recordingUrl: rec.url, recordingPath: rec.path, recordingKb: rec.sizeKb } : {})
                        });
                        l.sellerCallLogs = res.sellerCallLogs || l.sellerCallLogs;
                    } catch (_) { }
                }
            });
        } catch (err) {
            spState.callState = 'idle';
            toast(err.message, 'error');
            renderSellerView();
        }
    });

    document.getElementById('sp-hangup')?.addEventListener('click', () => hangupCall());
    document.getElementById('sp-mute')?.addEventListener('click', () => { spState.callMuted = toggleMute(); renderSellerView(); });
    document.getElementById('sp-toggle-pad')?.addEventListener('click', () => { spState.showKeypad = !spState.showKeypad; renderSellerView(); });
    document.querySelectorAll('[data-dtmf]').forEach(b => b.onclick = () => sendDtmf(b.dataset.dtmf));

    // Quick call status buttons
    document.querySelectorAll('[data-set-status]').forEach(btn => {
        btn.onclick = async () => {
            const callStatus = btn.dataset.setStatus;
            try {
                const res = await sellerApi(`/leads/${encodeURIComponent(l.id)}/note`, { callStatus });
                l.sellerCallStatus = res.sellerCallStatus;
                toast(L('Statut d\'appel mis à jour', 'Call status updated'));
                renderSellerView();
            } catch (e) { toast(e.message, 'error'); }
        };
    });

    // Quick callback scheduling inside lead card
    document.querySelectorAll('[data-cb-quick]').forEach(btn => {
        btn.onclick = () => {
            const inp = document.getElementById('sp-cb-dt');
            if (!inp) return;
            const d = new Date();
            if (btn.dataset.cbQuick === '2h') d.setHours(d.getHours() + 2);
            else if (btn.dataset.cbQuick === 'tomorrow') { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); }
            inp.value = toLocalDatetimeValue(d.toISOString());
        };
    });
    document.getElementById('sp-cb-save')?.addEventListener('click', async () => {
        const dtVal = document.getElementById('sp-cb-dt')?.value;
        if (!dtVal) return toast(L('Choisissez une date et une heure.', 'Pick a date and time.'), 'warning');
        const iso = new Date(dtVal).toISOString();
        try {
            const res = await sellerApi(`/leads/${encodeURIComponent(l.id)}/note`, {
                callStatus: 'CALLBACK',
                callbackAt: iso,
                note: `${L('Appel de relance planifié pour le', 'Follow-up call scheduled for')} ${new Date(iso).toLocaleString(spLocale(), { dateStyle: 'short', timeStyle: 'short' })}.`
            });
            l.sellerCallStatus = 'CALLBACK';
            l.sellerCallbackAt = iso;
            l.sellerNotes = res.sellerNotes || l.sellerNotes;
            spLastSig = JSON.stringify(spState.leads);
            toast(L('✓ Appel de relance inscrit au calendrier !', '✓ Follow-up call added to the calendar!'));
            renderSellerView();
        } catch (e) { toast(e.message, 'error'); }
    });
    document.getElementById('sp-cb-clear')?.addEventListener('click', async () => {
        try {
            await sellerApi(`/leads/${encodeURIComponent(l.id)}/note`, { callbackAt: null });
            l.sellerCallbackAt = null;
            spLastSig = JSON.stringify(spState.leads);
            toast(L('Relance retirée du calendrier.', 'Follow-up removed from the calendar.'));
            renderSellerView();
        } catch (e) { toast(e.message, 'error'); }
    });

    // Save note
    document.getElementById('sp-save-note')?.addEventListener('click', async () => {
        const inp = document.getElementById('sp-note-input');
        const note = (inp?.value || '').trim();
        if (!note) return toast(L('Écrivez une note avant d\'enregistrer.', 'Write a note before saving.'), 'warning');
        try {
            const res = await sellerApi(`/leads/${encodeURIComponent(l.id)}/note`, { note });
            l.sellerNotes = res.sellerNotes;
            toast(L('Note enregistrée !', 'Note saved!'));
            renderSellerView();
        } catch (e) { toast(e.message, 'error'); }
    });

    // Inline Discovery Call Booking
    document.getElementById('sp-load-slots')?.addEventListener('click', async () => {
        const box = document.getElementById('sp-booking-box');
        if (!box) return;
        box.style.display = 'block';
        box.innerHTML = `<div style="font-size:.82rem;color:#94A3B8;">${L('Chargement des créneaux libres Quasar…', 'Loading Quasar free slots…')}</div>`;
        try {
            const r = await fetch(`${API_BASE}/api/booking/slots?type=decouverte`);
            const data = await r.json();
            const slots = (data.slots || []).slice(0, 24);
            if (!slots.length) {
                box.innerHTML = `<div style="font-size:.82rem;color:#FCA5A5;">${L('Aucun créneau libre trouvé pour le moment.', 'No free slots found right now.')}</div>`;
                return;
            }
            let pickedSlot = slots[0];
            box.innerHTML = `
                <div style="font-size:.78rem;color:#CBD5E1;font-weight:600;">${L('1. Choisissez un créneau (heure locale) :', '1. Pick a slot (local time):')}</div>
                <div class="sp-slots" id="sp-slots-list">
                    ${slots.map((iso, i) => `<button type="button" class="sp-slot ${i === 0 ? 'on' : ''}" data-slot="${esc(iso)}">${esc(new Date(iso).toLocaleString(spLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</button>`).join('')}
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-top:12px;">
                    <input id="sp-bk-name" class="form-input" placeholder="${L('Nom du prospect', 'Prospect name')}" value="${esc(l.dm_name || l.business_name)}" style="background:#0C0F15;color:#fff;">
                    <input id="sp-bk-email" class="form-input" placeholder="${L('Courriel du prospect', 'Prospect email')}" value="${esc(l.email || '')}" style="background:#0C0F15;color:#fff;">
                    <input id="sp-bk-phone" class="form-input" placeholder="${L('Téléphone', 'Phone')}" value="${esc(l.phone || '')}" style="background:#0C0F15;color:#fff;">
                </div>
                <div style="display:flex;justify-content:flex-end;margin-top:12px;">
                    <button type="button" class="sp-btn call" id="sp-bk-confirm" style="height:38px;font-size:.84rem;">✓ ${L('Confirmer le RDV découverte', 'Confirm discovery meeting')}</button>
                </div>
            `;
            box.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => {
                pickedSlot = b.dataset.slot;
                box.querySelectorAll('[data-slot]').forEach(x => x.classList.toggle('on', x === b));
            });
            box.querySelector('#sp-bk-confirm').onclick = async (e) => {
                const btn = e.currentTarget;
                const name = box.querySelector('#sp-bk-name').value.trim() || l.business_name;
                const email = box.querySelector('#sp-bk-email').value.trim();
                const phone = box.querySelector('#sp-bk-phone').value.trim() || l.phone;
                if (!email || !email.includes('@')) return toast(L('Entrez un courriel valide pour envoyer l\'invitation RDV.', 'Enter a valid email to send the meeting invite.'), 'warning');
                btn.disabled = true;
                btn.textContent = L('Réservation…', 'Booking…');
                try {
                    const br = await fetch(`${API_BASE}/api/booking/book`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            type: 'decouverte',
                            start: pickedSlot,
                            name,
                            email,
                            phone,
                            company: l.business_name,
                            lang: l.lang || 'fr',
                            tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Moncton',
                            message: `Réservé par vendeur externe (${spState.me?.name || ''}) — Lead ${l.id}`
                        })
                    });
                    const bData = await br.json();
                    if (!bData.success && !bData.appointment) throw new Error(bData.error || L('Échec réservation', 'Booking failed'));
                    const upd = await sellerApi(`/leads/${encodeURIComponent(l.id)}/booked`, {
                        start: pickedSlot,
                        appointmentId: bData.appointment?.id || bData.id || null
                    });
                    l.sellerCallStatus = 'BOOKED';
                    l.sellerBookedAt = pickedSlot;
                    l.sellerNotes = upd.sellerNotes || l.sellerNotes;
                    toast(L('🎉 RDV appel de découverte confirmé et synchronisé !', '🎉 Discovery call meeting confirmed and synced!'));
                    renderSellerView();
                } catch (err) {
                    toast(`${L('Erreur réservation :', 'Booking error:')} ${err.message}`, 'error');
                    btn.disabled = false;
                    btn.textContent = L('✓ Confirmer le RDV découverte', '✓ Confirm discovery meeting');
                }
            };
        } catch (err) {
            box.innerHTML = `<div style="font-size:.82rem;color:#FCA5A5;">${L('Impossible de charger les créneaux :', 'Could not load slots:')} ${esc(err.message)}</div>`;
        }
    });
}
