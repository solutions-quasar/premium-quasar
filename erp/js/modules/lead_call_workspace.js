/**
 * Solutions Quasar ERP — Unified Call Workspace Modal
 * Unifies ERP calling (#leads, etc.) with Twilio Voice WebRTC (Espace Vendeur),
 * Twilio CA / Telnyx US SMS thread, Demo Web actions, Quick Discovery Booking,
 * call outcomes, callback scheduling, and timestamped notes.
 */
import { db, auth } from '../firebase-config.js';
import { doc, getDoc, setDoc, collection, query, where, limit, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { startWebRtcCall, hangupCall, toggleMute, sendDtmf, isCallActive, detectVoiceProvider } from '../services/twilioDialerService.js?v=4';
import { loadDemosByLeadIndex, getDemoViewsTotal } from '../services/demoStageService.js?v=2';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const PUBLIC_URL = 'https://solutionsquasar.ca';
const MODAL_ID = 'ucw-call-modal';

const CALL_STATUS_META = {
    TO_CALL:        { label: 'À appeler',     color: '#FBBF24', bg: 'rgba(251,191,36,.12)',  bd: 'rgba(251,191,36,.35)',  pipeline: null },
    NO_ANSWER:      { label: 'Sans réponse',  color: '#94A3B8', bg: 'rgba(148,163,184,.12)', bd: 'rgba(148,163,184,.32)', pipeline: 'CONTACTED' },
    CALLBACK:       { label: 'À rappeler',    color: '#FB923C', bg: 'rgba(251,146,60,.14)',  bd: 'rgba(251,146,60,.38)',  pipeline: 'INTERESTED' },
    BOOKED:         { label: 'RDV fixé',      color: '#4ADE80', bg: 'rgba(74,222,128,.14)',  bd: 'rgba(74,222,128,.38)',  pipeline: 'MEETING_SCHEDULED' },
    NOT_INTERESTED: { label: 'Pas intéressé', color: '#F87171', bg: 'rgba(248,113,113,.12)', bd: 'rgba(248,113,113,.35)', pipeline: 'ARCHIVED' }
};

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg, type = 'success') {
    if (window.showToast) window.showToast(msg, type);
}

function fmtTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function toLocalDatetimeValue(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function apiFetch(path, body = undefined) {
    const token = await (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(localStorage.getItem('authToken')));
    const opts = {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
        }
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(`${API_BASE}/api/seller${path}`, opts);
    const data = await res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
    if (!res.ok || data.success === false) throw new Error(data.error || `Erreur serveur (${res.status})`);
    return data;
}

function normalizeDemo(demo) {
    if (!demo) return null;
    const tr = demo.tracking || {};
    const v = demo.video || {};
    return {
        id: demo.id,
        slug: demo.slug || '',
        url: demo.slug ? `${PUBLIC_URL}/d/${demo.slug}` : `${PUBLIC_URL}/demo/index.html?id=${demo.id}`,
        videoUrl: v.status === 'done' && v.url ? v.url : null,
        views: getDemoViewsTotal(demo),
        bestPct: Number(tr.bestPct || 0),
        sentCount: Number(tr.sends || 0)
    };
}

async function resolveDemoForLead(leadId, passedDemo) {
    if (passedDemo) return normalizeDemo(passedDemo);
    if (!leadId) return null;
    try {
        const idx = await loadDemosByLeadIndex();
        if (idx?.byLeadId?.[leadId]) return normalizeDemo(idx.byLeadId[leadId]);
    } catch (_) { /* fallback below */ }
    try {
        const snap = await getDocs(query(collection(db, 'demos'), where('leadId', '==', String(leadId)), limit(1)));
        if (!snap.empty) {
            const d = snap.docs[0];
            return normalizeDemo({ id: d.id, ...d.data() });
        }
    } catch (_) { /* ignore */ }
    return null;
}

const LANG_STORAGE_KEY = 'quasar_call_workspace_lang';
const SCRIPTS_STORAGE_KEY = 'quasar_call_scripts_v1';

function getSavedLang() {
    try {
        const v = localStorage.getItem(LANG_STORAGE_KEY);
        return (v === 'fr' || v === 'en') ? v : null;
    } catch (_) { return null; }
}

function savePreferredLang(lang) {
    if (lang !== 'fr' && lang !== 'en') return;
    try { localStorage.setItem(LANG_STORAGE_KEY, lang); } catch (_) {}
}

function loadLocalCustomScripts() {
    try {
        const raw = localStorage.getItem(SCRIPTS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) { return {}; }
}

function saveLocalCustomScripts(map) {
    try { localStorage.setItem(SCRIPTS_STORAGE_KEY, JSON.stringify(map || {})); } catch (_) {}
}

let customScriptsCache = loadLocalCustomScripts();
let customScriptsSynced = false;

async function syncCustomScriptsFromFirestore() {
    if (customScriptsSynced) return customScriptsCache;
    try {
        const snap = await getDoc(doc(db, 'settings', 'call_workspace_scripts'));
        if (snap.exists()) {
            const data = snap.data()?.scripts;
            if (data && typeof data === 'object') {
                customScriptsCache = { ...data, ...customScriptsCache };
                saveLocalCustomScripts(customScriptsCache);
            }
        }
        customScriptsSynced = true;
    } catch (_) { /* keep localStorage fallback */ }
    return customScriptsCache;
}

async function persistCustomScript(key, textOrNull) {
    const next = { ...customScriptsCache };
    if (textOrNull && textOrNull.trim()) next[key] = textOrNull.trim();
    else delete next[key];
    customScriptsCache = next;
    saveLocalCustomScripts(next);
    try {
        await setDoc(doc(db, 'settings', 'call_workspace_scripts'), {
            scripts: next,
            updatedAt: new Date().toISOString()
        }, { merge: true });
    } catch (_) { /* localStorage already saved */ }
}

function detectLang(lead, demo) {
    const raw = lead?.preferredLanguage || lead?.language || lead?.lang || demo?.lang || '';
    if (raw) return String(raw).toLowerCase().startsWith('fr') ? 'fr' : 'en';
    return String(lead?.state || '').toUpperCase() === 'QC' ? 'fr' : 'en';
}

function getScriptKey(demo, lang) {
    return `${demo ? 'demo' : 'cold'}_${lang === 'fr' ? 'fr' : 'en'}`;
}

function getDefaultScriptTemplate(lead, demo, lang) {
    const isFr = lang === 'fr';
    if (demo) {
        return isFr
            ? `« Bonjour {{name}}, je vous ai préparé et envoyé une démo web personnalisée pour {{business}}, l'avez-vous bien reçue ? »`
            : `“Hi {{name}}, I put together and sent over a custom web demo for {{business}}—did you get a chance to see it?”`;
    }
    const noSite = !lead.website || lead.leadCategory === 'no_website';
    return isFr
        ? `« Bonjour {{name}}, j'ai vu votre fiche Google {{rating}} à {{city}} pour {{business}}. ${noSite ? 'Comme vous n\'avez pas encore de site web relié à votre fiche,' : 'Votre site actuel perd des clients sur mobile :'} on a préparé une maquette moderne avec prise de RDV auto. Est-ce que je peux vous l'envoyer par texto maintenant ? »`
        : `“Hi {{name}}, I saw your Google profile {{rating}} in {{city}} for {{business}}. ${noSite ? 'Since there’s no website linked yet,' : 'Your current site is losing mobile leads:'} we build modern sites with instant booking in 48h. Can I text you a quick preview?”`;
}

function interpolateScript(tpl, lead, lang) {
    const dm = (lead.dm_name || lead.contactName || lead.owner_name || '').trim();
    const biz = lead.business_name || lead.name || (lang === 'fr' ? 'votre entreprise' : 'your business');
    const city = lead.city || (lang === 'fr' ? 'votre région' : 'your area');
    const rating = lead.google_rating ? `(${lead.google_rating}★)` : '';
    return String(tpl || '')
        .replace(/\{\{\s*name\s*\}\}/gi, dm)
        .replace(/\{\{\s*business\s*\}\}/gi, biz)
        .replace(/\{\{\s*city\s*\}\}/gi, city)
        .replace(/\{\{\s*rating\s*\}\}/gi, rating)
        .replace(/\s+([,.:;?!»”])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function buildPitchScript(lead, demo, lang) {
    const key = getScriptKey(demo, lang);
    const hasCustom = Boolean(customScriptsCache[key]);
    const template = hasCustom ? customScriptsCache[key] : getDefaultScriptTemplate(lead, demo, lang);
    const isFr = lang === 'fr';
    return {
        key,
        hasCustom,
        template,
        headline: interpolateScript(template, lead, lang),
        sub: demo
            ? (isFr
                ? 'Objectif : confirmer la réception de la démo → proposer un appel de découverte de 15 min et réserver directement le créneau à droite.'
                : 'Goal: confirm they saw the demo → suggest a 15-min discovery call and book a live slot on the right.')
            : (isFr
                ? 'Objectif : obtenir le feu vert pour envoyer la démo / fixer un appel de découverte de 15 min.'
                : 'Goal: get permission to text a custom preview or book a 15-min discovery call.')
    };
}

function injectStyles() {
    if (document.getElementById('ucw-styles')) return;
    const style = document.createElement('style');
    style.id = 'ucw-styles';
    style.textContent = `
        #${MODAL_ID} {
            position: fixed; inset: 0; z-index: 2300;
            background: rgba(8, 10, 14, 0.84); backdrop-filter: blur(8px);
            display: flex; align-items: center; justify-content: center;
            padding: 16px; box-sizing: border-box;
        }
        .ucw-shell {
            width: 980px; max-width: 96vw; max-height: 92vh;
            background: #12151C; border: 1px solid rgba(255,255,255,0.1);
            border-radius: 16px; box-shadow: 0 28px 70px rgba(0,0,0,0.85);
            display: flex; flex-direction: column; overflow: hidden; color: #E2E8F0;
        }
        .ucw-head {
            background: #171B24; padding: 14px 18px;
            border-bottom: 1px solid rgba(255,255,255,0.08);
            display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
        }
        .ucw-pill {
            display: inline-flex; align-items: center; gap: 5px;
            padding: 3px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700;
            border: 1px solid rgba(255,255,255,0.14);
        }
        .ucw-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: 6px;
            height: 36px; padding: 0 13px; border-radius: 9px; font-size: 0.8rem; font-weight: 650;
            border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.05);
            color: #E2E8F0; cursor: pointer; text-decoration: none; transition: all .15s; white-space: nowrap;
        }
        .ucw-btn:hover:not(:disabled) { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.24); }
        .ucw-btn:disabled { opacity: .45; cursor: not-allowed; }
        .ucw-btn.call {
            background: linear-gradient(135deg, #16A34A, #15803D); border-color: rgba(74,222,128,0.65);
            color: #FFFFFF; font-weight: 800; box-shadow: 0 4px 16px rgba(34,197,94,0.32);
        }
        .ucw-btn.call:hover:not(:disabled) { filter: brightness(1.06); }
        .ucw-btn.hangup {
            background: linear-gradient(135deg, #DC2626, #EF4444); border-color: rgba(248,113,113,0.6);
            color: #FFF; font-weight: 800; box-shadow: 0 4px 16px rgba(239,68,68,0.35);
        }
        .ucw-btn.gold {
            background: rgba(223,165,58,0.14); border-color: rgba(223,165,58,0.5); color: var(--gold, #DFA53A);
        }
        .ucw-btn.gold:hover:not(:disabled) { background: rgba(223,165,58,0.22); }
        .ucw-btn.sm { height: 31px; padding: 0 10px; font-size: 0.75rem; }
        .ucw-dialbar {
            background: linear-gradient(90deg, rgba(22,163,74,0.16), rgba(15,23,42,0.9));
            border-bottom: 1px solid rgba(74,222,128,0.28);
            padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
        }
        .ucw-dot {
            width: 9px; height: 9px; border-radius: 50%; background: #4ADE80;
            box-shadow: 0 0 0 0 rgba(74,222,128,0.7); animation: ucwPulse 1.4s infinite;
            display: inline-block;
        }
        @keyframes ucwPulse { 0% { box-shadow: 0 0 0 0 rgba(74,222,128,0.7); } 70% { box-shadow: 0 0 0 8px rgba(74,222,128,0); } 100% { box-shadow: 0 0 0 0 rgba(74,222,128,0); } }
        .ucw-keypad {
            display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px;
            padding: 10px 18px; background: #0E1117; border-bottom: 1px solid rgba(255,255,255,0.07);
        }
        .ucw-keypad button {
            height: 36px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12);
            background: #171B24; color: #F8FAFC; font-weight: 700; font-size: 0.92rem; cursor: pointer;
        }
        .ucw-keypad button:hover { background: rgba(223,165,58,0.18); border-color: rgba(223,165,58,0.5); color: var(--gold, #DFA53A); }
        .ucw-body {
            flex: 1; overflow-y: auto; padding: 16px 18px;
            display: grid; grid-template-columns: 1.12fr 0.88fr; gap: 16px; align-items: start;
        }
        @media (max-width: 840px) { .ucw-body { grid-template-columns: 1fr; } }
        @media (max-width: 768px) {
            #${MODAL_ID} { padding: 0; }
            .ucw-shell {
                width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh;
                border-radius: 0; border: none;
            }
            .ucw-head { padding: max(12px, env(safe-area-inset-top)) 10px 10px; }
            .ucw-body { padding: 10px 4px; gap: 10px; }
            .ucw-card { padding: 12px 10px; border-radius: 10px; }
            .ucw-foot { padding: 10px 10px max(10px, env(safe-area-inset-bottom)); }
        }
        .ucw-col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
        .ucw-card {
            background: #171B24; border: 1px solid rgba(255,255,255,0.08);
            border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px;
        }
        .ucw-kicker {
            font-size: 0.7rem; font-weight: 800; text-transform: uppercase;
            letter-spacing: 0.06em; color: #94A3B8;
        }
        .ucw-status-row { display: flex; flex-wrap: wrap; gap: 6px; }
        .ucw-st-btn {
            height: 30px; padding: 0 10px; border-radius: 999px; font-size: 0.74rem; font-weight: 650;
            border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.03);
            color: #CBD5E1; cursor: pointer; transition: all .15s;
        }
        .ucw-st-btn:hover { background: rgba(255,255,255,0.08); }
        .ucw-st-btn.active { border-color: var(--gold, #DFA53A); background: rgba(223,165,58,0.16); color: var(--gold, #DFA53A); }
        .ucw-lang-seg {
            display: inline-flex; border-radius: 7px; overflow: hidden;
            border: 1px solid rgba(223,165,58,0.35); background: rgba(0,0,0,0.28);
        }
        .ucw-lang-seg button {
            height: 24px; padding: 0 9px; border: none; background: transparent;
            color: #94A3B8; font-size: 0.7rem; font-weight: 800; cursor: pointer; transition: all .15s;
        }
        .ucw-lang-seg button.on {
            background: rgba(223,165,58,0.24); color: var(--gold, #DFA53A);
        }
        .ucw-tabs { display: flex; gap: 6px; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 10px; }
        .ucw-tab {
            flex: 1; height: 34px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1);
            background: rgba(255,255,255,0.03); color: #94A3B8; font-size: 0.78rem; font-weight: 700;
            cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        }
        .ucw-tab.active { background: rgba(223,165,58,0.15); border-color: rgba(223,165,58,0.5); color: var(--gold, #DFA53A); }
        .ucw-slots {
            display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px;
            max-height: 190px; overflow-y: auto; padding-right: 2px;
        }
        .ucw-slot {
            padding: 7px 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1);
            background: #0D1016; color: #CBD5E1; font-size: 0.75rem; font-weight: 600;
            cursor: pointer; text-align: left;
        }
        .ucw-slot.on { border-color: #4ADE80; background: rgba(74,222,128,0.15); color: #DCFCE7; }
        .ucw-sms-log {
            display: flex; flex-direction: column; gap: 8px;
            max-height: 260px; overflow-y: auto; padding: 8px;
            background: #0C0F15; border-radius: 10px; border: 1px solid rgba(255,255,255,0.06);
        }
        .ucw-sms-b { max-width: 88%; padding: 8px 10px; border-radius: 10px; font-size: 0.8rem; line-height: 1.4; }
        .ucw-sms-b.prospect { align-self: flex-start; background: #1E2430; color: #F1F5F9; border: 1px solid rgba(255,255,255,0.08); }
        .ucw-sms-b.quasar { align-self: flex-end; background: rgba(223,165,58,0.16); color: #FEF3C7; border: 1px solid rgba(223,165,58,0.32); }
        .ucw-note { background: #0D1016; border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 8px 10px; font-size: 0.79rem; line-height: 1.4; }
        .ucw-confirm-bar {
            background: rgba(239,68,68,0.14); border-bottom: 1px solid rgba(248,113,113,0.4);
            padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        }
        .ucw-foot {
            background: #171B24; padding: 11px 18px;
            border-top: 1px solid rgba(255,255,255,0.08);
            display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        }
    `;
    document.head.appendChild(style);
}

let activeSession = null;

function cleanupSession() {
    if (!activeSession) return;
    if (activeSession.timerInt) clearInterval(activeSession.timerInt);
    if (activeSession.escHandler) document.removeEventListener('keydown', activeSession.escHandler);
    document.getElementById(MODAL_ID)?.remove();
    activeSession = null;
}

/**
 * Opens the unified ERP Call Workspace modal for a lead.
 * @param {string|object} leadIdOrObj - Lead ID string or lead object
 * @param {object} [options] - Optional { demo, onLeadUpdated }
 */
export async function openUnifiedCallModal(leadIdOrObj, options = {}) {
    injectStyles();

    if (isCallActive()) {
        toast('Un appel WebRTC est déjà en cours. Raccrochez d\'abord ou terminez l\'appel actif.', 'warning');
        return;
    }

    let lead = null;
    if (typeof leadIdOrObj === 'string') {
        lead = window.allLeadsCache?.find(l => l.id === leadIdOrObj) || null;
        try {
            const snap = await getDoc(doc(db, 'leads', leadIdOrObj));
            if (snap.exists()) lead = { id: snap.id, ...snap.data() };
        } catch (_) { /* keep cache fallback */ }
    } else if (leadIdOrObj && typeof leadIdOrObj === 'object') {
        lead = { ...leadIdOrObj };
        if (lead.id) {
            try {
                const snap = await getDoc(doc(db, 'leads', lead.id));
                if (snap.exists()) lead = { id: snap.id, ...snap.data() };
            } catch (_) { /* keep object */ }
        }
    }

    if (!lead) {
        toast('Prospect introuvable.', 'error');
        return;
    }

    cleanupSession();

    const demo = await resolveDemoForLead(lead.id, options.demo || null);
    const lang = getSavedLang() || detectLang(lead, demo);

    const state = {
        lead,
        demo,
        lang,
        editingScript: false,
        onLeadUpdated: typeof options.onLeadUpdated === 'function' ? options.onLeadUpdated : null,
        callState: 'idle',
        callLabel: '',
        callTimerSec: 0,
        callMuted: false,
        showKeypad: false,
        webrtcError: null,
        confirmClose: false,
        rightTab: 'booking', // 'booking' | 'sms'
        slots: null,
        slotsLoading: false,
        slotsError: null,
        pickedSlot: null,
        smsMessages: null,
        smsLoading: false,
        smsError: null,
        timerInt: null,
        escHandler: null
    };
    activeSession = state;

    const overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    document.body.appendChild(overlay);

    function syncLeadCache(patch) {
        Object.assign(state.lead, patch);
        if (Array.isArray(window.allLeadsCache) && state.lead.id) {
            const cached = window.allLeadsCache.find(x => x.id === state.lead.id);
            if (cached) Object.assign(cached, patch);
        }
        state.onLeadUpdated?.(state.lead, patch);
    }

    function requestClose() {
        if (isCallActive()) {
            state.confirmClose = true;
            render();
            return;
        }
        cleanupSession();
    }

    state.escHandler = (e) => {
        if (e.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', state.escHandler);

    async function loadSlots() {
        if (state.slotsLoading) return;
        state.slotsLoading = true;
        state.slotsError = null;
        renderRightPanel();
        try {
            const r = await fetch(`${API_BASE}/api/booking/slots?type=decouverte`);
            const data = await r.json();
            state.slots = (data.slots || []).slice(0, 24);
            state.pickedSlot = state.slots[0] || null;
        } catch (err) {
            state.slotsError = err.message;
        } finally {
            state.slotsLoading = false;
            renderRightPanel();
        }
    }

    async function loadSms() {
        if (!state.lead.id || state.smsLoading) return;
        state.smsLoading = true;
        state.smsError = null;
        renderRightPanel();
        try {
            const res = await apiFetch(`/leads/${encodeURIComponent(state.lead.id)}/sms`);
            state.smsMessages = res.messages || [];
        } catch (err) {
            state.smsError = err.message;
        } finally {
            state.smsLoading = false;
            renderRightPanel();
            updateSmsBadge();
        }
    }

    function updateSmsBadge() {
        const badge = overlay.querySelector('#ucw-sms-cnt');
        if (badge && Array.isArray(state.smsMessages)) {
            badge.textContent = state.smsMessages.length ? `(${state.smsMessages.length})` : '';
        }
    }

    function renderRightPanel() {
        const host = overlay.querySelector('#ucw-right-body');
        if (!host) return;
        const l = state.lead;

        if (state.rightTab === 'booking') {
            let slotsHtml = '';
            if (state.slotsLoading) {
                slotsHtml = `<div style="font-size:.82rem;color:#94A3B8;padding:12px 0;">Chargement des créneaux libres Quasar…</div>`;
            } else if (state.slotsError) {
                slotsHtml = `<div style="font-size:.82rem;color:#FCA5A5;">Impossible de charger les créneaux : ${esc(state.slotsError)}</div>`;
            } else if (!state.slots || !state.slots.length) {
                slotsHtml = `<div style="font-size:.82rem;color:#FCA5A5;">Aucun créneau libre trouvé pour le moment.</div>`;
            } else {
                slotsHtml = `
                    <div style="font-size:.76rem;color:#CBD5E1;font-weight:700;margin-bottom:6px;">1. Choisissez un créneau (heure locale) :</div>
                    <div class="ucw-slots">
                        ${state.slots.map(iso => `<button type="button" class="ucw-slot ${state.pickedSlot === iso ? 'on' : ''}" data-slot="${esc(iso)}">${esc(new Date(iso).toLocaleString('fr-CA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</button>`).join('')}
                    </div>
                    <div style="font-size:.76rem;color:#CBD5E1;font-weight:700;margin:12px 0 6px;">2. Coordonnées du prospect :</div>
                    <div style="display:flex;flex-direction:column;gap:7px;">
                        <input id="ucw-bk-name" class="form-input" placeholder="Nom du prospect" value="${esc(l.dm_name || l.contactName || l.business_name || '')}" style="background:#0C0F15;color:#fff;height:36px;font-size:.82rem;">
                        <input id="ucw-bk-email" class="form-input" placeholder="Courriel du prospect" value="${esc(l.email || '')}" style="background:#0C0F15;color:#fff;height:36px;font-size:.82rem;">
                        <input id="ucw-bk-phone" class="form-input" placeholder="Téléphone" value="${esc(l.phone || l.phone_number || '')}" style="background:#0C0F15;color:#fff;height:36px;font-size:.82rem;">
                    </div>
                    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
                        <button type="button" class="ucw-btn call" id="ucw-bk-confirm" style="flex:1;">✓ Confirmer le RDV découverte</button>
                        ${typeof window.bookCallFor === 'function' ? `<button type="button" class="ucw-btn gold" id="ucw-bk-link" title="Générer un lien /rdv pré-rempli">🔗 Lien /rdv</button>` : ''}
                    </div>
                `;
            }

            host.innerHTML = `
                ${l.sellerBookedAt ? `<div style="background:rgba(74,222,128,.12);border:1px solid rgba(74,222,128,.35);border-radius:9px;padding:8px 10px;font-size:.8rem;color:#4ADE80;font-weight:700;margin-bottom:10px;">✓ RDV déjà fixé : ${esc(new Date(l.sellerBookedAt).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' }))}</div>` : ''}
                ${slotsHtml}
            `;

            host.querySelectorAll('[data-slot]').forEach(b => {
                b.onclick = () => {
                    state.pickedSlot = b.dataset.slot;
                    host.querySelectorAll('[data-slot]').forEach(x => x.classList.toggle('on', x === b));
                };
            });

            host.querySelector('#ucw-bk-link')?.addEventListener('click', () => {
                window.bookCallFor(JSON.stringify({
                    leadId: l.id,
                    lang: state.lang,
                    prefill: {
                        name: host.querySelector('#ucw-bk-name')?.value?.trim() || l.dm_name || '',
                        company: l.business_name || l.name || '',
                        email: host.querySelector('#ucw-bk-email')?.value?.trim() || l.email || '',
                        phone: host.querySelector('#ucw-bk-phone')?.value?.trim() || l.phone || ''
                    }
                }));
            });

            host.querySelector('#ucw-bk-confirm')?.addEventListener('click', async (e) => {
                const btn = e.currentTarget;
                const name = host.querySelector('#ucw-bk-name')?.value.trim() || l.business_name || 'Prospect';
                const email = host.querySelector('#ucw-bk-email')?.value.trim() || '';
                const phone = host.querySelector('#ucw-bk-phone')?.value.trim() || l.phone || '';
                if (!state.pickedSlot) return toast('Sélectionnez un créneau.', 'warning');
                if (!email || !email.includes('@')) return toast('Entrez un courriel valide pour envoyer l\'invitation RDV.', 'warning');
                btn.disabled = true;
                btn.textContent = 'Réservation en cours…';
                try {
                    const br = await fetch(`${API_BASE}/api/booking/book`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            type: 'decouverte',
                            start: state.pickedSlot,
                            name,
                            email,
                            phone,
                            company: l.business_name || l.name || '',
                            lang: state.lang,
                            tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Moncton',
                            message: `Réservé depuis l'ERP — Lead ${l.id || ''}`
                        })
                    });
                    const bData = await br.json();
                    if (!bData.success && !bData.appointment) throw new Error(bData.error || 'Échec réservation');
                    if (l.id) {
                        const upd = await apiFetch(`/leads/${encodeURIComponent(l.id)}/booked`, {
                            start: state.pickedSlot,
                            appointmentId: bData.appointment?.id || bData.id || null
                        });
                        syncLeadCache({
                            status: 'MEETING_SCHEDULED',
                            sellerCallStatus: 'BOOKED',
                            sellerBookedAt: state.pickedSlot,
                            sellerNotes: upd.sellerNotes || l.sellerNotes
                        });
                    }
                    toast('🎉 RDV appel de découverte confirmé et synchronisé !');
                    render();
                } catch (err) {
                    toast(`Erreur réservation : ${err.message}`, 'error');
                    btn.disabled = false;
                    btn.textContent = '✓ Confirmer le RDV découverte';
                }
            });
            return;
        }

        // SMS Tab
        const phone = (l.phone || l.phone_number || '').trim();
        const msgs = state.smsMessages || [];
        host.innerHTML = `
            <div class="ucw-sms-log" id="ucw-sms-log">
                ${state.smsLoading
                    ? `<div style="font-size:.8rem;color:#94A3B8;">Chargement de la conversation SMS…</div>`
                    : state.smsError
                        ? `<div style="font-size:.8rem;color:#FCA5A5;">${esc(state.smsError)}</div>`
                        : !msgs.length
                            ? `<div style="font-size:.8rem;color:#64748B;">Aucun échange SMS enregistré pour ce prospect.</div>`
                            : msgs.map(m => {
                                const dt = m.timestamp ? new Date(m.timestamp).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' }) : '';
                                return `<div class="ucw-sms-b ${m.role === 'prospect' ? 'prospect' : 'quasar'}">
                                    <div style="font-size:.66rem;color:#94A3B8;margin-bottom:3px;">${m.role === 'prospect' ? 'Prospect' : 'Quasar / IA'}${dt ? ` · ${esc(dt)}` : ''}</div>
                                    <div>${esc(m.text)}</div>
                                </div>`;
                            }).join('')}
            </div>
            <form id="ucw-sms-form" style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
                <textarea id="ucw-sms-input" rows="3" class="form-input" placeholder="${phone ? 'Écrire un SMS (routé auto Twilio CA / Telnyx US)…' : 'Aucun numéro disponible'}" ${phone && l.id ? '' : 'disabled'} style="background:#0C0F15;color:#F8FAFC;font-size:.82rem;resize:vertical;"></textarea>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <span style="font-size:.7rem;color:#64748B;">Routage auto : Twilio (CA) / Telnyx (US)</span>
                    <button type="submit" id="ucw-sms-send" class="ucw-btn gold sm" ${phone && l.id ? '' : 'disabled'}>Envoyer SMS</button>
                </div>
            </form>
        `;
        const logEl = host.querySelector('#ucw-sms-log');
        if (logEl) logEl.scrollTop = logEl.scrollHeight;

        host.querySelector('#ucw-sms-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const inp = host.querySelector('#ucw-sms-input');
            const btn = host.querySelector('#ucw-sms-send');
            const text = (inp?.value || '').trim();
            if (!text || !l.id) return;
            btn.disabled = true;
            btn.textContent = 'Envoi…';
            try {
                const res = await apiFetch(`/leads/${encodeURIComponent(l.id)}/sms`, { text });
                state.smsMessages = [...(state.smsMessages || []), res.message || { role: 'quasar', text, timestamp: new Date().toISOString() }];
                inp.value = '';
                toast('SMS envoyé !');
                renderRightPanel();
                updateSmsBadge();
            } catch (err) {
                toast(`Erreur SMS : ${err.message}`, 'error');
                btn.disabled = false;
                btn.textContent = 'Envoyer SMS';
            }
        });
    }

    function render() {
        const l = state.lead;
        const phone = (l.phone || l.phone_number || '').trim();
        const stKey = l.sellerCallStatus || 'TO_CALL';
        const st = CALL_STATUS_META[stKey] || CALL_STATUS_META.TO_CALL;
        const isCalling = ['connecting', 'ringing', 'connected'].includes(state.callState);
        const pitch = buildPitchScript(l, state.demo, state.lang);
        const notes = Array.isArray(l.sellerNotes) ? [...l.sellerNotes].reverse() : [];
        const callLogsCount = Array.isArray(l.sellerCallLogs) ? l.sellerCallLogs.length : 0;
        const recordings = (Array.isArray(l.sellerCallLogs) ? [...l.sellerCallLogs] : []).filter(c => c.recordingUrl).reverse();
        const voiceProvider = phone ? detectVoiceProvider(phone) : null;
        const voiceBadge = voiceProvider === 'telnyx'
            ? { label: '🇺🇸 Telnyx US', color: '#38BDF8', bg: 'rgba(56,189,248,.12)', bd: 'rgba(56,189,248,.35)' }
            : voiceProvider === 'twilio'
                ? { label: '🇨🇦 Twilio CA', color: '#A78BFA', bg: 'rgba(167,139,250,.12)', bd: 'rgba(167,139,250,.35)' }
                : null;

        overlay.innerHTML = `
            <div class="ucw-shell">
                <!-- HEADER -->
                <div class="ucw-head">
                    <div style="min-width:0;flex:1;">
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <span class="material-icons" style="color:var(--gold,#DFA53A);font-size:20px;">support_agent</span>
                            <h3 style="margin:0;font-size:1.08rem;font-weight:750;color:#F8FAFC;">${esc(l.business_name || l.name || 'Prospect')}</h3>
                            <span class="ucw-pill" style="color:${st.color};background:${st.bg};border-color:${st.bd};">${st.label}</span>
                            <span class="ucw-pill" style="color:#CBD5E1;background:rgba(255,255,255,.06);">${state.lang.toUpperCase()}</span>
                            ${voiceBadge ? `<span class="ucw-pill" style="color:${voiceBadge.color};background:${voiceBadge.bg};border-color:${voiceBadge.bd};">${voiceBadge.label}</span>` : ''}
                            ${callLogsCount ? `<span class="ucw-pill" style="color:#94A3B8;background:rgba(255,255,255,.04);">${callLogsCount} appel${callLogsCount > 1 ? 's' : ''}</span>` : ''}
                        </div>
                        <div style="font-size:.8rem;color:#94A3B8;margin-top:4px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                            ${l.dm_name ? `<span>Contact : <strong style="color:#E2E8F0;">${esc(l.dm_name)}</strong></span>` : ''}
                            <span>${esc([l.city, l.state].filter(Boolean).join(', ') || 'Localisation non précisée')}</span>
                            <span style="font-family:monospace;font-weight:800;color:var(--gold,#DFA53A);font-size:.92rem;">${esc(phone || 'Aucun téléphone')}</span>
                        </div>
                    </div>

                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        ${phone ? (isCalling ? `
                            <button type="button" class="ucw-btn hangup" id="ucw-hangup"><span class="material-icons" style="font-size:18px;">call_end</span> Raccrocher</button>
                        ` : `
                            <button type="button" class="ucw-btn call" id="ucw-call-webrtc"><span class="material-icons" style="font-size:18px;">call</span> Appeler depuis l'ERP</button>
                            ${state.webrtcError ? `<a href="tel:${esc(phone)}" class="ucw-btn sm" title="Secours téléphonie native">📱 Appel GSM</a>` : ''}
                        `) : `<span style="font-size:.78rem;color:#FCA5A5;">Numéro manquant</span>`}
                        <button type="button" class="ucw-btn sm" id="ucw-close" aria-label="Fermer" style="width:34px;padding:0;">✕</button>
                    </div>
                </div>

                <!-- APP-NATIVE CLOSE CONFIRMATION IF CALL ACTIVE -->
                ${state.confirmClose ? `
                    <div class="ucw-confirm-bar">
                        <span style="font-size:.82rem;color:#FECACA;font-weight:650;">⚠️ Un appel WebRTC est en cours. Voulez-vous raccrocher et fermer ?</span>
                        <div style="display:flex;gap:8px;">
                            <button type="button" class="ucw-btn sm" id="ucw-confirm-stay">Continuer l'appel</button>
                            <button type="button" class="ucw-btn hangup sm" id="ucw-confirm-end">Raccrocher &amp; fermer</button>
                        </div>
                    </div>
                ` : ''}

                <!-- LIVE WEBRTC DIALER BAR -->
                ${isCalling ? `
                    <div class="ucw-dialbar">
                        <div style="display:flex;align-items:center;gap:10px;">
                            <span class="ucw-dot"></span>
                            <strong style="color:#4ADE80;font-size:.86rem;">${esc(state.callLabel || 'Appel en cours')}</strong>
                            <span id="ucw-call-timer" style="font-family:monospace;font-size:.95rem;font-weight:800;color:#F8FAFC;">${fmtTimer(state.callTimerSec)}</span>
                        </div>
                        <div style="display:flex;gap:6px;">
                            <button type="button" class="ucw-btn sm" id="ucw-mute">${state.callMuted ? '🔇 Micro coupé' : '🎙️ Muet'}</button>
                            <button type="button" class="ucw-btn sm" id="ucw-toggle-pad">⌨️ Clavier</button>
                        </div>
                    </div>
                    ${state.showKeypad ? `
                        <div class="ucw-keypad">
                            ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map(d => `<button type="button" data-dtmf="${d}">${d}</button>`).join('')}
                        </div>
                    ` : ''}
                ` : ''}

                <!-- BODY (2 COLUMNS) -->
                <div class="ucw-body">
                    <!-- LEFT COLUMN -->
                    <div class="ucw-col">
                        <!-- Script d'accroche -->
                        <div class="ucw-card" style="background:rgba(223,165,58,.05);border-color:rgba(223,165,58,.28);">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                <div class="ucw-kicker" style="color:var(--gold,#DFA53A);display:flex;align-items:center;gap:6px;">
                                    <span>Script d'accroche</span>
                                    ${pitch.hasCustom ? `<span style="font-size:.64rem;padding:1px 6px;border-radius:999px;background:rgba(223,165,58,.18);color:#FDE68A;text-transform:none;letter-spacing:0;">Personnalisé</span>` : ''}
                                </div>
                                <div style="display:flex;align-items:center;gap:6px;">
                                    <div class="ucw-lang-seg" role="group" aria-label="Langue du script">
                                        <button type="button" class="${state.lang === 'fr' ? 'on' : ''}" data-lang-pick="fr">FR</button>
                                        <button type="button" class="${state.lang === 'en' ? 'on' : ''}" data-lang-pick="en">EN</button>
                                    </div>
                                    ${!state.editingScript ? `<button type="button" class="ucw-btn sm" id="ucw-edit-script" style="height:24px;padding:0 8px;font-size:.7rem;" title="Modifier le script d'accroche">✏️ Modifier</button>` : ''}
                                </div>
                            </div>
                            ${state.editingScript ? `
                                <textarea id="ucw-script-input" rows="4" class="form-input" style="background:#0C0F15;color:#FEF3C7;font-size:.84rem;line-height:1.45;resize:vertical;border-color:rgba(223,165,58,.4);">${esc(pitch.template)}</textarea>
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <span style="font-size:.69rem;color:#94A3B8;">Variables auto : <code>{{name}}</code> <code>{{business}}</code> <code>{{city}}</code> <code>{{rating}}</code></span>
                                    <div style="display:flex;gap:6px;">
                                        ${pitch.hasCustom ? `<button type="button" class="ucw-btn sm" id="ucw-script-reset" style="height:28px;font-size:.72rem;">↺ Défaut</button>` : ''}
                                        <button type="button" class="ucw-btn sm" id="ucw-script-cancel" style="height:28px;font-size:.72rem;">Annuler</button>
                                        <button type="button" class="ucw-btn gold sm" id="ucw-script-save" style="height:28px;font-size:.72rem;">Enregistrer</button>
                                    </div>
                                </div>
                            ` : `
                                <div id="ucw-script-text" title="Double-cliquez pour modifier" style="font-size:.9rem;font-weight:600;color:#FEF3C7;line-height:1.45;white-space:pre-line;cursor:text;">${esc(pitch.headline)}</div>
                                <div style="font-size:.76rem;color:#CBD5E1;">${esc(pitch.sub)}</div>
                            `}
                        </div>

                        <!-- Démo Web -->
                        <div class="ucw-card">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                <div class="ucw-kicker">Démo Web du prospect</div>
                                ${state.demo ? `<span style="font-size:.76rem;color:${state.demo.views > 0 ? '#4ADE80' : '#94A3B8'};font-weight:650;">${state.demo.views > 0 ? `👀 Visionnée ${state.demo.views}×${state.demo.bestPct ? ` · vidéo ${state.demo.bestPct}%` : ''}` : 'Prête (pas encore visionnée)'}</span>` : ''}
                            </div>
                            ${state.demo ? `
                                <div style="display:flex;gap:7px;flex-wrap:wrap;">
                                    <a href="${esc(state.demo.url)}" target="_blank" rel="noopener" class="ucw-btn gold sm"><span class="material-icons" style="font-size:15px;">open_in_new</span> Ouvrir la démo</a>
                                    <button type="button" class="ucw-btn sm" id="ucw-send-demo" ${phone && l.id ? '' : 'disabled'}><span class="material-icons" style="font-size:15px;">send</span> Envoyer par SMS</button>
                                    ${state.demo.videoUrl ? `<a href="${esc(state.demo.videoUrl)}" target="_blank" rel="noopener" class="ucw-btn sm"><span class="material-icons" style="font-size:15px;">movie</span> Vidéo</a>` : ''}
                                    <button type="button" class="ucw-btn sm" id="ucw-copy-demo"><span class="material-icons" style="font-size:15px;">content_copy</span> Copier lien</button>
                                </div>
                            ` : `
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                                    <span style="font-size:.8rem;color:#94A3B8;">Aucune démo web liée à ce prospect pour l'instant.</span>
                                    <button type="button" class="ucw-btn gold sm" id="ucw-open-demos"><span class="material-icons" style="font-size:15px;">auto_awesome</span> Ouvrir Démos Web</button>
                                </div>
                            `}
                        </div>

                        <!-- Résultat d'appel, Relance & Notes -->
                        <div class="ucw-card">
                            <div class="ucw-kicker">Résultat d'appel, Relance &amp; Notes</div>
                            <div class="ucw-status-row">
                                ${Object.entries(CALL_STATUS_META).map(([k, m]) => `
                                    <button type="button" class="ucw-st-btn ${stKey === k ? 'active' : ''}" data-set-status="${k}">${m.label}</button>
                                `).join('')}
                            </div>

                            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:#0D1016;padding:8px;border-radius:9px;border:1px solid rgba(255,255,255,.06);">
                                <span style="font-size:.75rem;font-weight:700;color:#FB923C;">⏰ Relance :</span>
                                <input type="datetime-local" id="ucw-cb-dt" class="form-input" value="${esc(toLocalDatetimeValue(l.sellerCallbackAt || new Date(Date.now() + 2 * 3600e3).toISOString()))}" style="background:#141821;color:#fff;height:31px;flex:1;min-width:155px;font-size:.76rem;">
                                <button type="button" class="ucw-btn sm" data-cb-quick="2h">+2 h</button>
                                <button type="button" class="ucw-btn sm" data-cb-quick="tomorrow">Demain 10h</button>
                                <button type="button" class="ucw-btn gold sm" id="ucw-cb-save">Planifier</button>
                                ${l.sellerCallbackAt ? `<button type="button" class="ucw-btn sm" id="ucw-cb-clear" title="Effacer la relance">✕</button>` : ''}
                            </div>
                            ${l.sellerCallbackAt ? `<div style="font-size:.75rem;color:#FB923C;font-weight:600;">✓ Relance prévue le ${esc(new Date(l.sellerCallbackAt).toLocaleString('fr-CA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</div>` : ''}

                            <div style="display:flex;flex-direction:column;gap:7px;">
                                <textarea id="ucw-note-input" rows="2" class="form-input" placeholder="Ajouter une note pendant ou après l'appel…" style="background:#0C0F15;color:#F8FAFC;font-size:.82rem;resize:vertical;"></textarea>
                                <div style="display:flex;justify-content:flex-end;">
                                    <button type="button" class="ucw-btn gold sm" id="ucw-save-note" ${l.id ? '' : 'disabled'}>Enregistrer la note</button>
                                </div>
                            </div>

                            ${notes.length ? `
                                <div style="display:flex;flex-direction:column;gap:6px;max-height:150px;overflow-y:auto;">
                                    ${notes.slice(0, 8).map(n => `
                                        <div class="ucw-note">
                                            <div style="font-size:.68rem;color:#64748B;margin-bottom:2px;">${esc(n.author || 'Équipe')} · ${esc(n.createdAt ? new Date(n.createdAt).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' }) : '')}</div>
                                            <div>${esc(n.text)}</div>
                                        </div>
                                    `).join('')}
                                </div>
                            ` : `<div style="font-size:.76rem;color:#64748B;">Aucune note enregistrée pour ce prospect.</div>`}
                        </div>

                        <!-- Enregistrements d'appels (faits dans le navigateur, gardés dans Firebase Storage) -->
                        <div class="ucw-card">
                            <div class="ucw-kicker">Enregistrements d'appels</div>
                            ${state.recUploading ? `<div style="font-size:.76rem;color:var(--gold,#DFA53A);">Envoi de l'enregistrement…</div>` : ''}
                            ${recordings.length ? recordings.slice(0, 6).map(c => `
                                <div style="display:flex;flex-direction:column;gap:4px;">
                                    <div style="font-size:.7rem;color:#94A3B8;">${esc(c.caller || 'Équipe')} · ${esc(c.createdAt ? new Date(c.createdAt).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' }) : '')} · ${fmtTimer(c.durationSec || 0)}</div>
                                    <audio controls preload="none" src="${esc(c.recordingUrl)}" style="width:100%;height:34px;"></audio>
                                </div>
                            `).join('') : `<div style="font-size:.76rem;color:#64748B;">Les appels passés depuis l'ERP sont enregistrés automatiquement (les deux voix). Gardez l'onglet ouvert jusqu'à la fin de l'appel.</div>`}
                        </div>
                    </div>

                    <!-- RIGHT COLUMN (BOOKING + SMS) -->
                    <div class="ucw-col">
                        <div class="ucw-card">
                            <div class="ucw-tabs">
                                <button type="button" class="ucw-tab ${state.rightTab === 'booking' ? 'active' : ''}" data-tab="booking">📅 Booking RDV</button>
                                <button type="button" class="ucw-tab ${state.rightTab === 'sms' ? 'active' : ''}" data-tab="sms">💬 Fil SMS <span id="ucw-sms-cnt">${Array.isArray(state.smsMessages) && state.smsMessages.length ? `(${state.smsMessages.length})` : ''}</span></button>
                            </div>
                            <div id="ucw-right-body"></div>
                        </div>
                    </div>
                </div>

                <!-- FOOTER -->
                <div class="ucw-foot">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <button type="button" class="ucw-btn sm" id="ucw-close-foot">Fermer</button>
                        <span style="font-size:.72rem;color:#64748B;">Routage auto Voix &amp; SMS : Twilio (CA) / Telnyx (US)</span>
                    </div>
                    <button type="button" class="ucw-btn gold sm" id="ucw-open-coldcall">Ouvrir Cold Call Dialer (IA) →</button>
                </div>
            </div>
        `;

        bindEvents();
        renderRightPanel();
    }

    function bindEvents() {
        const l = state.lead;
        const phone = (l.phone || l.phone_number || '').trim();

        overlay.onclick = (e) => {
            if (e.target === overlay) requestClose();
        };
        overlay.querySelector('#ucw-close')?.addEventListener('click', requestClose);
        overlay.querySelector('#ucw-close-foot')?.addEventListener('click', requestClose);
        overlay.querySelector('#ucw-confirm-stay')?.addEventListener('click', () => { state.confirmClose = false; render(); });
        overlay.querySelector('#ucw-confirm-end')?.addEventListener('click', () => { hangupCall(); cleanupSession(); });

        overlay.querySelector('#ucw-open-coldcall')?.addEventListener('click', () => {
            if (isCallActive()) { state.confirmClose = true; render(); return; }
            cleanupSession();
            window.location.hash = '#coldcall';
        });

        overlay.querySelector('#ucw-open-demos')?.addEventListener('click', () => {
            if (isCallActive()) { toast('Terminez l\'appel en cours avant de changer de vue.', 'warning'); return; }
            cleanupSession();
            window.location.hash = '#demos';
        });

        // FR / EN language toggle (memorized in localStorage)
        overlay.querySelectorAll('[data-lang-pick]').forEach(btn => {
            btn.onclick = () => {
                const nextLang = btn.dataset.langPick;
                if (nextLang !== 'fr' && nextLang !== 'en') return;
                if (state.lang === nextLang) return;
                state.lang = nextLang;
                savePreferredLang(nextLang);
                render();
            };
        });

        // Inline editable pitch script
        overlay.querySelector('#ucw-edit-script')?.addEventListener('click', () => {
            state.editingScript = true;
            render();
            setTimeout(() => overlay.querySelector('#ucw-script-input')?.focus(), 20);
        });
        overlay.querySelector('#ucw-script-text')?.addEventListener('dblclick', () => {
            state.editingScript = true;
            render();
            setTimeout(() => overlay.querySelector('#ucw-script-input')?.focus(), 20);
        });
        overlay.querySelector('#ucw-script-cancel')?.addEventListener('click', () => {
            state.editingScript = false;
            render();
        });
        overlay.querySelector('#ucw-script-save')?.addEventListener('click', async () => {
            const val = (overlay.querySelector('#ucw-script-input')?.value || '').trim();
            if (!val) return toast('Le script ne peut pas être vide.', 'warning');
            const key = getScriptKey(state.demo, state.lang);
            await persistCustomScript(key, val);
            state.editingScript = false;
            toast(`Script (${state.lang.toUpperCase()}) enregistré !`);
            render();
        });
        overlay.querySelector('#ucw-script-reset')?.addEventListener('click', async () => {
            const key = getScriptKey(state.demo, state.lang);
            await persistCustomScript(key, null);
            state.editingScript = false;
            toast(`Script (${state.lang.toUpperCase()}) réinitialisé par défaut.`);
            render();
        });

        // Right tabs
        overlay.querySelectorAll('[data-tab]').forEach(btn => {
            btn.onclick = () => {
                state.rightTab = btn.dataset.tab;
                render();
                if (state.rightTab === 'booking' && state.slots === null) loadSlots();
                if (state.rightTab === 'sms' && state.smsMessages === null) loadSms();
            };
        });

        // Twilio WebRTC Softphone
        overlay.querySelector('#ucw-call-webrtc')?.addEventListener('click', async () => {
            if (!phone) return;
            try {
                state.webrtcError = null;
                state.callTimerSec = 0;
                state.callMuted = false;
                state.showKeypad = false;
                await startWebRtcCall({
                    to: phone,
                    leadId: l.id || '',
                    record: true,
                    onStateChange: (st, lbl) => {
                        state.callState = st;
                        state.callLabel = lbl;
                        if (st === 'connected' && !state.timerInt) {
                            state.timerInt = setInterval(() => {
                                state.callTimerSec++;
                                const el = overlay.querySelector('#ucw-call-timer');
                                if (el) el.textContent = fmtTimer(state.callTimerSec);
                            }, 1000);
                        }
                        if (st === 'idle' || st === 'error') {
                            if (state.timerInt) { clearInterval(state.timerInt); state.timerInt = null; }
                            state.confirmClose = false;
                        }
                        render();
                    },
                    onEnded: async ({ durationSec, status, error, recording }) => {
                        if (state.timerInt) { clearInterval(state.timerInt); state.timerInt = null; }
                        // Recording made in the browser: wait for the upload, then it goes with the call log
                        let rec = null;
                        if (recording) {
                            state.recUploading = true; render();
                            rec = await recording;
                            state.recUploading = false;
                            if (rec?.error) toast(`Enregistrement non sauvegardé : ${rec.error}`, 'error');
                        }
                        if (error) {
                            state.webrtcError = error;
                            toast(`Erreur appel : ${error}`, 'error');
                        } else if (durationSec > 0) {
                            toast(`Appel terminé (${fmtTimer(durationSec)}) — journalisé.`);
                        }
                        if (l.id) {
                            try {
                                const res = await apiFetch(`/leads/${encodeURIComponent(l.id)}/call-log`, {
                                    durationSec, status,
                                    ...(rec?.url ? { recordingUrl: rec.url, recordingPath: rec.path, recordingKb: rec.sizeKb } : {})
                                });
                                syncLeadCache({
                                    sellerCallLogs: res.sellerCallLogs || l.sellerCallLogs,
                                    last_call_date: res.last_call_date || new Date().toISOString(),
                                    last_contact_channel: 'phone'
                                });
                            } catch (_) { /* ignore */ }
                        }
                        render();
                    }
                });
            } catch (err) {
                state.callState = 'idle';
                state.webrtcError = err.message;
                toast(err.message, 'error');
                render();
            }
        });

        overlay.querySelector('#ucw-hangup')?.addEventListener('click', () => hangupCall());
        overlay.querySelector('#ucw-mute')?.addEventListener('click', () => { state.callMuted = toggleMute(); render(); });
        overlay.querySelector('#ucw-toggle-pad')?.addEventListener('click', () => { state.showKeypad = !state.showKeypad; render(); });
        overlay.querySelectorAll('[data-dtmf]').forEach(b => { b.onclick = () => sendDtmf(b.dataset.dtmf); });

        // Demo actions
        overlay.querySelector('#ucw-copy-demo')?.addEventListener('click', () => {
            if (state.demo?.url) {
                navigator.clipboard?.writeText(state.demo.url);
                toast('Lien de la démo copié !');
            }
        });
        overlay.querySelector('#ucw-send-demo')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            if (!l.id) return;
            btn.disabled = true;
            btn.textContent = 'Envoi…';
            try {
                const res = await apiFetch(`/leads/${encodeURIComponent(l.id)}/send-demo`, {});
                syncLeadCache({ sellerNotes: res.sellerNotes || l.sellerNotes });
                toast('✓ Lien de la démo envoyé par SMS au prospect !');
                render();
            } catch (err) {
                toast(`Erreur SMS : ${err.message}`, 'error');
                btn.disabled = false;
                btn.innerHTML = '<span class="material-icons" style="font-size:15px;">send</span> Envoyer par SMS';
            }
        });

        // Call status pills (syncs sellerCallStatus + ERP pipeline status)
        overlay.querySelectorAll('[data-set-status]').forEach(btn => {
            btn.onclick = async () => {
                if (!l.id) return;
                const callStatus = btn.dataset.setStatus;
                const pipelineStatus = CALL_STATUS_META[callStatus]?.pipeline || undefined;
                try {
                    const res = await apiFetch(`/leads/${encodeURIComponent(l.id)}/note`, { callStatus, pipelineStatus });
                    syncLeadCache({
                        sellerCallStatus: res.sellerCallStatus,
                        ...(res.status ? { status: res.status } : {})
                    });
                    toast(`Statut mis à jour : ${CALL_STATUS_META[callStatus]?.label || callStatus}`);
                    render();
                } catch (err) {
                    toast(err.message, 'error');
                }
            };
        });

        // Callback shortcuts & save
        overlay.querySelectorAll('[data-cb-quick]').forEach(btn => {
            btn.onclick = () => {
                const inp = overlay.querySelector('#ucw-cb-dt');
                if (!inp) return;
                const d = new Date();
                if (btn.dataset.cbQuick === '2h') d.setHours(d.getHours() + 2);
                else if (btn.dataset.cbQuick === 'tomorrow') { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); }
                inp.value = toLocalDatetimeValue(d.toISOString());
            };
        });

        overlay.querySelector('#ucw-cb-save')?.addEventListener('click', async () => {
            if (!l.id) return;
            const dtVal = overlay.querySelector('#ucw-cb-dt')?.value;
            if (!dtVal) return toast('Choisissez une date et une heure.', 'warning');
            const iso = new Date(dtVal).toISOString();
            try {
                const res = await apiFetch(`/leads/${encodeURIComponent(l.id)}/note`, {
                    callStatus: 'CALLBACK',
                    pipelineStatus: 'INTERESTED',
                    callbackAt: iso,
                    note: `Appel de relance planifié pour le ${new Date(iso).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' })}.`
                });
                syncLeadCache({
                    sellerCallStatus: 'CALLBACK',
                    status: res.status || 'INTERESTED',
                    sellerCallbackAt: iso,
                    sellerNotes: res.sellerNotes || l.sellerNotes
                });
                toast('✓ Relance enregistrée !');
                render();
            } catch (err) {
                toast(err.message, 'error');
            }
        });

        overlay.querySelector('#ucw-cb-clear')?.addEventListener('click', async () => {
            if (!l.id) return;
            try {
                await apiFetch(`/leads/${encodeURIComponent(l.id)}/note`, { callbackAt: null });
                syncLeadCache({ sellerCallbackAt: null });
                toast('Relance retirée.');
                render();
            } catch (err) {
                toast(err.message, 'error');
            }
        });

        // Save note
        overlay.querySelector('#ucw-save-note')?.addEventListener('click', async () => {
            if (!l.id) return;
            const inp = overlay.querySelector('#ucw-note-input');
            const note = (inp?.value || '').trim();
            if (!note) return toast('Écrivez une note avant d\'enregistrer.', 'warning');
            try {
                const res = await apiFetch(`/leads/${encodeURIComponent(l.id)}/note`, { note });
                syncLeadCache({ sellerNotes: res.sellerNotes || l.sellerNotes });
                toast('Note enregistrée !');
                render();
            } catch (err) {
                toast(err.message, 'error');
            }
        });
    }

    render();
    // Sync custom scripts from Firestore in background if not yet loaded
    if (!customScriptsSynced) {
        syncCustomScriptsFromFirestore().then(() => {
            if (activeSession === state && !state.editingScript) render();
        });
    }
    // Preload live booking slots & SMS count in background for instant responsiveness
    loadSlots();
    if (lead.id) {
        apiFetch(`/leads/${encodeURIComponent(lead.id)}/sms`)
            .then(res => {
                state.smsMessages = res.messages || [];
                updateSmsBadge();
            })
            .catch(() => { /* silent preload */ });
    }
}

window.openUnifiedCallModal = openUnifiedCallModal;
