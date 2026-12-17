/**
 * Marketing (ERP › Marketing): AI content studio.
 * Left: the assistant (backend marketing/index.js) proposes memes, motion graphic videos and posts as editable specs.
 * Right: the editor draws them live (marketing_render.js) and exports them: PNG for memes, video file for motion graphics
 * (recorded from the canvas in real time with MediaRecorder: MP4 where the browser can, otherwise WebM).
 * Library: specs saved in marketing_content/* through /api/marketing/items (images in Storage, never in the spec).
 * Every content is checked by the server (guard.js, live while editing) and goes draft → review → approved → published.
 * Tabs: Créer (guided batches, marketing_create.js) · Studio · Bibliothèque (statuses, approval) · Calendrier (manual publishing list) · Coûts (spend and caps, budget.js).
 */
import { auth } from '../firebase-config.js';
import { erpConfirm } from '../services/uiService.js';
import { drawMeme, drawVideo as drawMotion, memeSize, videoSize, videoDuration, sceneSeconds, isNarrated, voiceAt, GOLD, drawSafeZones } from './marketing_render.js?v=10';
import { drawCartoon, cartoonAudio, BEAT_LABEL, OWNERS, blankBeat, starterEpisode } from './marketing_cartoon.js?v=4';
import { CAST } from './marketing_cast.js?v=3';
import { playCues, music } from './marketing_sound.js?v=3';
import { drawSms, smsAudio, starterSms } from './marketing_sms.js?v=5';
import { renderCreate, newCreate } from './marketing_create.js?v=7';
import { encodeMp4 } from './marketing_mp4.js?v=2';
import { ART, suggestArt } from './marketing_art.js?v=4';
import { drawPixel, pixelAudio, starterPixel, ENEMIES, PFONT, PLACES, placesOf } from './marketing_pixel.js?v=4';
import { drawTale, taleAudio, starterTale, taleIssues, TALE_OWNERS, SHOT_LABEL, WHO_LABEL, EMOTION_LABEL, GESTURE_LABEL, PROP_LABEL, BG, BG_LABEL } from './marketing_tale.js?v=1';

const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1') ? 'http://localhost:5000' : '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, type = 'success') => (window.showToast ? window.showToast(esc(m), type) : console.log('[Marketing]', m));
const LS = 'erp_marketing_v1';
const root = () => document.getElementById('view-marketing');

async function api(path, opts = {}) {
    const token = await auth.currentUser?.getIdToken();
    const r = await fetch(`${API_BASE}/api/marketing${path}`, {
        method: opts.method || 'GET',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(opts.body ? { body: JSON.stringify(opts.body) } : {})
    });
    const d = await r.json().catch(() => ({ success: false, error: `HTTP ${r.status}` }));
    if (!d.success) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
}

// ---------- state ----------
const state = {
    tab: 'create',
    brand: { name: 'Solutions Quasar', about: '', accent: GOLD, site: 'solutionsquasar.ca', market: 'ca' },
    chat: [], responseId: null, busy: false,
    current: null,          // { id?, libId?, kind, title, caption, hashtags, meme, video, post }
    lib: null, libFilter: 'all', sel: null, calMonth: null, usage: null,
    playing: true, t: 0, raf: 0, recording: false, safe: localStorage.getItem('mk-safe') !== '0'
};
const images = new Map();   // Storage path or blob key → HTMLImageElement

function load() {
    try {
        const s = JSON.parse(localStorage.getItem(LS) || '{}');
        if (s.brand) state.brand = { ...state.brand, ...s.brand };
        if (Array.isArray(s.chat)) state.chat = s.chat.slice(-40);
        state.responseId = s.responseId || null;
        if (s.current) state.current = s.current;
    } catch (_) { }
}
function persist() {
    try { localStorage.setItem(LS, JSON.stringify({ brand: state.brand, chat: state.chat.slice(-40), responseId: state.responseId, current: state.current })); } catch (_) { }
}
function save() { persist(); scheduleCheck(); }

// ---------- automatic check (server guard.js, no AI) ----------
const STATUS_LABEL = { draft: 'Brouillon', review: 'À revoir', approved: 'Approuvé', rejected: 'Rejeté', published: 'Publié' };
const STATUS_COLOR = { draft: '#94a3b8', review: '#f59e0b', approved: '#22c55e', rejected: '#ef4444', published: '#60a5fa' };
const STATUS_ICON = { draft: 'edit_note', review: 'rate_review', approved: 'check_circle', rejected: 'block', published: 'public' };
const LANG_LABEL = { fr: 'FR', en: 'EN', es: 'ES' };
const CHANNEL_LABEL = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube', google: 'Fiche Google' };
const badge = (st) => `<span class="mk-badge" style="--c:${STATUS_COLOR[st] || STATUS_COLOR.draft}"><span class="material-icons">${STATUS_ICON[st] || 'edit_note'}</span>${STATUS_LABEL[st] || STATUS_LABEL.draft}</span>`;
const money = (v) => { v = Number(v) || 0; return `${v.toFixed(v > 0 && v < 0.1 ? 3 : 2).replace('.', ',')} $`; };
const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
const specOf = (c) => ({ caption: c.caption, hashtags: c.hashtags, ...(c.kind === 'meme' ? { meme: c.meme } : c.kind === 'video' ? { video: c.video } : { post: c.post }) });

function guardSummary(g) {
    if (!g) return '<span class="mk-note">Non vérifié</span>';
    if (!g.issues?.length) return '<span class="mk-gs ok"><span class="material-icons">verified</span>Contrôle OK</span>';
    return `<span class="mk-gs ${g.errors ? 'err' : 'warn'}"><span class="material-icons">${g.errors ? 'block' : 'warning'}</span>${[g.errors ? plural(g.errors, 'erreur') : '', g.warnings ? plural(g.warnings, 'alerte') : ''].filter(Boolean).join(', ')}</span>`;
}
function guardHtml(g) {
    if (!g) return '<p class="mk-note">Contrôle en cours…</p>';
    if (!g.issues?.length) return '<div class="mk-guard ok"><span class="material-icons">verified</span>Contrôle automatique : rien à signaler.</div>';
    return `<div class="mk-guard"><div class="mk-guard-h">${guardSummary(g)}<span class="mk-note">${g.errors ? 'Les erreurs bloquent l\'approbation.' : 'Les alertes se confirment à l\'approbation.'}</span></div>
        <ul>${g.issues.map(i => `<li class="${i.level}"><span class="material-icons">${i.level === 'error' ? 'block' : 'warning'}</span><span><b>${esc(i.field)}</b> · ${esc(i.message)}</span></li>`).join('')}</ul></div>`;
}
let checkTimer = 0, checkSeq = 0;
function scheduleCheck() { clearTimeout(checkTimer); checkTimer = setTimeout(runCheck, 700); }
async function runCheck() {
    const c = state.current; if (!c) return;
    const seq = ++checkSeq;
    try {
        const r = await api('/check', { method: 'POST', body: { kind: c.kind, spec: specOf(c), lang: c.lang, market: state.brand.market } });
        if (seq !== checkSeq || state.current !== c) return;
        c.guard = r.guard; persist(); renderGuard();
    } catch (_) { }
}
function renderGuard() { const el = document.getElementById('mk-guard'); if (el) el.innerHTML = guardHtml(state.current?.guard); }

// Character videos ("Vidéo personnages", marketing_cartoon.js) are videos with style 'cartoon'
const isCartoon = (v) => v?.style === 'cartoon';
// SMS conversation videos ("Conversation SMS", marketing_sms.js) are videos with style 'sms'
const isSms = (v) => v?.style === 'sms';
// Pixel-art levels ("Vidéo pixel art", marketing_pixel.js) are videos with style 'pixel'
const isPixel = (v) => v?.style === 'pixel';
// Illustrated stories ("Histoire illustrée", marketing_tale.js) are videos with style 'tale'
const isTale = (v) => v?.style === 'tale';
const styleOf = (v) => (isCartoon(v) ? 'cartoon' : isSms(v) ? 'sms' : isPixel(v) ? 'pixel' : isTale(v) ? 'tale' : 'motion');
const drawVideo = (ctx, v, t, o) => (isCartoon(v) ? drawCartoon(ctx, v, t, o) : isSms(v) ? drawSms(ctx, v, t, o) : isPixel(v) ? drawPixel(ctx, v, t, o) : isTale(v) ? drawTale(ctx, v, t) : drawMotion(ctx, v, t, o));

const blank = (kind) => ({
    kind, title: kind === 'video' ? 'Nouvelle vidéo' : kind === 'meme' ? 'Nouveau mème' : 'Nouvelle publication', caption: '', hashtags: [],
    meme: { template: 'classic', format: 'square', top: 'Quand un client appelle à 22 h', bottom: 'Et que l\'agent IA prend le rendez-vous', left: '', right: '', imagePrompt: '', imagePath: '' },
    video: { format: 'vertical', accent: GOLD, scenes: [
        { type: 'hook', title: 'Vous manquez des appels le soir ?', sub: '', items: [], value: '', seconds: 3 },
        { type: 'bullets', title: 'Notre agent IA', sub: '', items: ['Répond 24/7', 'Prend les rendez-vous', 'Vous résume chaque appel'], value: '', seconds: 4.5 },
        { type: 'cta', title: 'Essayez-le sur votre entreprise', sub: 'solutionsquasar.ca', items: [], value: '', seconds: 3.5 }
    ] },
    post: { platform: 'facebook', text: '' }
});

// ---------- styles ----------
function injectStyles() {
    if (!document.getElementById('mk-fonts')) {
        const l = document.createElement('link'); l.id = 'mk-fonts'; l.rel = 'stylesheet';
        l.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@500;600;700;800;900&display=swap';
        document.head.appendChild(l);
    }
    if (document.getElementById('mk-styles')) return;
    const s = document.createElement('style'); s.id = 'mk-styles';
    s.textContent = `
.mk { padding:24px clamp(14px,3vw,36px) 90px; max-width:1500px; margin:0 auto; }
.mk-top { display:flex; flex-wrap:wrap; gap:12px; align-items:flex-end; justify-content:space-between; margin-bottom:18px; }
.mk-title { font-size:1.7rem; font-weight:800; margin:0; }
.mk-sub { color:var(--text-muted,#94a3b8); margin:4px 0 0; font-size:.9rem; }
.mk-tabs { display:flex; gap:6px; background:rgba(255,255,255,.04); border:1px solid var(--border,#2d3139); border-radius:12px; padding:4px; }
.mk-tab { border:0; background:none; color:var(--text-muted,#94a3b8); padding:8px 14px; border-radius:9px; font:inherit; font-weight:600; font-size:.86rem; cursor:pointer; min-height:38px; }
.mk-tab.on { background:var(--gold,#dfa53a); color:#000; }
.mk-grid { display:grid; grid-template-columns:minmax(300px,400px) minmax(0,1fr); gap:18px; align-items:start; }
@media (max-width:1100px) { .mk-grid { grid-template-columns:minmax(0,1fr); } }
.mk-card { background:var(--bg-card,#121418); border:1px solid var(--border,#2d3139); border-radius:16px; }
.mk-chat { display:flex; flex-direction:column; height:calc(100vh - 170px); min-height:520px; position:sticky; top:16px; }
@media (max-width:1100px) { .mk-chat { height:auto; min-height:0; position:static; } .mk-msgs { max-height:460px; } }
.mk-brand { padding:12px 14px; border-bottom:1px solid var(--border,#2d3139); display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.mk-brand label { font-size:.75rem; color:var(--text-muted,#94a3b8); }
.mk-brand input[type=text] { flex:1; min-width:120px; }
.mk-in { background:var(--bg-dark,#0d0f12); color:var(--text-main,#fff); border:1px solid var(--border,#2d3139); border-radius:10px; padding:9px 11px; font:inherit; font-size:.88rem; width:100%; box-sizing:border-box; }
.mk-in:focus { outline:none; border-color:var(--gold,#dfa53a); }
textarea.mk-in { resize:vertical; min-height:70px; line-height:1.45; }
.mk-color { width:42px; height:38px; border:1px solid var(--border,#2d3139); border-radius:10px; background:none; padding:2px; cursor:pointer; }
.mk-msgs { flex:1; overflow-y:auto; padding:14px; display:flex; flex-direction:column; gap:10px; }
.mk-msg { max-width:94%; padding:10px 12px; border-radius:14px; font-size:.86rem; line-height:1.5; white-space:pre-wrap; word-wrap:break-word; }
.mk-msg.user { align-self:flex-end; background:rgba(223,165,58,.14); border:1px solid rgba(223,165,58,.35); border-bottom-right-radius:4px; }
.mk-msg.assistant { align-self:flex-start; background:rgba(255,255,255,.04); border:1px solid var(--border,#2d3139); border-bottom-left-radius:4px; }
.mk-msg.error { align-self:stretch; background:rgba(239,68,68,.1); border:1px solid rgba(239,68,68,.4); color:#fca5a5; }
.mk-items { display:flex; flex-direction:column; gap:6px; margin-top:10px; white-space:normal; }
.mk-item { display:flex; align-items:center; gap:10px; width:100%; text-align:left; border:1px solid var(--border,#2d3139); background:rgba(0,0,0,.25); color:var(--text-main,#fff); border-radius:10px; padding:8px 10px; cursor:pointer; font:inherit; font-size:.82rem; min-height:44px; }
.mk-item:hover, .mk-item.on { border-color:var(--gold,#dfa53a); }
.mk-item .material-icons { color:var(--gold,#dfa53a); font-size:20px; }
.mk-item small { display:block; color:var(--text-muted,#94a3b8); font-size:.72rem; }
.mk-empty { color:var(--text-muted,#94a3b8); font-size:.85rem; line-height:1.55; }
.mk-chips { display:flex; flex-wrap:wrap; gap:7px; margin-top:12px; }
.mk-chip { border:1px solid var(--border,#2d3139); background:rgba(255,255,255,.03); color:var(--text-main,#fff); border-radius:999px; padding:7px 12px; font:inherit; font-size:.78rem; cursor:pointer; text-align:left; }
.mk-chip:hover { border-color:var(--gold,#dfa53a); }
.mk-think { color:var(--text-muted,#94a3b8); font-size:.8rem; display:flex; gap:8px; align-items:center; }
.mk-foot { border-top:1px solid var(--border,#2d3139); padding:12px; display:flex; gap:8px; align-items:flex-end; }
.mk-foot textarea { min-height:44px; max-height:200px; resize:none; }
.mk-send { width:44px; height:44px; flex:none; border-radius:12px; border:0; background:var(--gold,#dfa53a); color:#000; cursor:pointer; display:flex; align-items:center; justify-content:center; }
.mk-send:disabled { opacity:.4; cursor:default; }
.mk-ed { padding:16px; }
.mk-edhead { display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-bottom:14px; }
.mk-edhead .mk-in { flex:1; min-width:180px; font-weight:700; font-size:1rem; }
.mk-seg { display:flex; gap:4px; background:rgba(255,255,255,.04); border:1px solid var(--border,#2d3139); border-radius:10px; padding:3px; }
.mk-seg button { border:0; background:none; color:var(--text-muted,#94a3b8); padding:7px 11px; border-radius:8px; font:inherit; font-size:.8rem; font-weight:600; cursor:pointer; display:flex; align-items:center; gap:5px; min-height:36px; }
.mk-seg button.on { background:rgba(223,165,58,.18); color:var(--gold,#dfa53a); }
.mk-seg .material-icons { font-size:17px; }
.mk-edgrid { display:grid; grid-template-columns:minmax(0,1.1fr) minmax(260px,.9fr); gap:18px; }
@media (max-width:760px) { .mk-edgrid { grid-template-columns:minmax(0,1fr); } }
.mk-stage { background:repeating-conic-gradient(#16181d 0 25%, #1b1e24 0 50%) 0 0/24px 24px; border-radius:14px; padding:14px; display:flex; flex-direction:column; align-items:center; gap:10px; }
.mk-stage canvas { max-width:100%; max-height:62vh; border-radius:10px; box-shadow:0 12px 40px rgba(0,0,0,.5); background:#000; }
.mk-player { display:flex; align-items:center; gap:10px; width:100%; }
.mk-player input[type=range] { flex:1; accent-color:var(--gold,#dfa53a); }
.mk-player span { font-size:.78rem; color:var(--text-muted,#94a3b8); font-variant-numeric:tabular-nums; white-space:nowrap; }
.mk-ibtn { width:40px; height:40px; border-radius:10px; border:1px solid var(--border,#2d3139); background:rgba(255,255,255,.04); color:var(--text-main,#fff); cursor:pointer; display:flex; align-items:center; justify-content:center; flex:none; }
.mk-fields { display:flex; flex-direction:column; gap:12px; }
.mk-f label { display:block; font-size:.75rem; color:var(--text-muted,#94a3b8); margin-bottom:5px; font-weight:600; }
.mk-row { display:flex; gap:8px; flex-wrap:wrap; }
.mk-row > * { flex:1; min-width:110px; }
.mk-btn { display:inline-flex; align-items:center; justify-content:center; gap:7px; border:1px solid var(--border,#2d3139); background:rgba(255,255,255,.04); color:var(--text-main,#fff); border-radius:10px; padding:9px 14px; font:inherit; font-size:.84rem; font-weight:600; cursor:pointer; min-height:42px; }
.mk-btn:hover { border-color:var(--gold,#dfa53a); }
.mk-btn.primary { background:var(--gold,#dfa53a); color:#000; border-color:var(--gold,#dfa53a); }
.mk-btn:disabled { opacity:.45; cursor:default; }
.mk-btn .material-icons { font-size:18px; }
.mk-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:16px; padding-top:14px; border-top:1px solid var(--border,#2d3139); }
.mk-scene { border:1px solid var(--border,#2d3139); border-radius:12px; padding:10px; display:flex; flex-direction:column; gap:8px; background:rgba(0,0,0,.18); }
.mk-scene.on { border-color:var(--gold,#dfa53a); }
.mk-scene-h { display:flex; gap:6px; align-items:center; }
.mk-scene-h select { flex:1; }
.mk-scene-h input { width:78px; flex:none; }
.mk-scene-h button { width:34px; height:34px; border-radius:8px; border:1px solid var(--border,#2d3139); background:none; color:var(--text-muted,#94a3b8); cursor:pointer; display:flex; align-items:center; justify-content:center; flex:none; }
.mk-scene-h .material-icons { font-size:17px; }
.mk-note { font-size:.76rem; color:var(--text-muted,#94a3b8); line-height:1.45; }
.mk-rec { width:100%; height:6px; border-radius:3px; background:rgba(255,255,255,.08); overflow:hidden; }
.mk-rec div { height:100%; background:#ef4444; width:0; }
.mk-lib { display:grid; grid-template-columns:repeat(auto-fill,minmax(210px,1fr)); gap:14px; }
.mk-libc { overflow:hidden; display:flex; flex-direction:column; }
.mk-libc canvas { width:100%; aspect-ratio:1; object-fit:contain; background:#0b0c0f; display:block; }
.mk-libc .mk-libb { padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
.mk-libc strong { font-size:.88rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mk-libc small { color:var(--text-muted,#94a3b8); font-size:.74rem; }
.mk-badge { display:inline-flex; align-items:center; gap:4px; font-size:.72rem; font-weight:700; padding:3px 9px 3px 6px; border-radius:999px; color:var(--c); background:color-mix(in srgb, var(--c) 14%, transparent); border:1px solid color-mix(in srgb, var(--c) 40%, transparent); white-space:nowrap; }
.mk-badge .material-icons { font-size:14px; }
.mk-gs { display:inline-flex; align-items:center; gap:4px; font-size:.74rem; font-weight:600; }
.mk-gs .material-icons { font-size:15px; }
.mk-gs.ok { color:#4ade80; } .mk-gs.warn { color:#fbbf24; } .mk-gs.err { color:#f87171; }
.mk-guard { border:1px solid var(--border,#2d3139); border-radius:12px; padding:10px 12px; background:rgba(0,0,0,.18); font-size:.8rem; }
.mk-guard.ok { display:flex; align-items:center; gap:6px; color:#4ade80; }
.mk-guard.ok .material-icons { font-size:18px; }
.mk-guard-h { display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; margin-bottom:6px; }
.mk-guard ul { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; }
.mk-guard li { display:flex; gap:7px; align-items:flex-start; line-height:1.45; }
.mk-guard li .material-icons { font-size:16px; margin-top:1px; }
.mk-guard li.error .material-icons { color:#f87171; } .mk-guard li.warn .material-icons { color:#fbbf24; }
.mk-filters { display:flex; flex-wrap:wrap; gap:7px; margin-bottom:14px; }
.mk-chip.on { border-color:var(--gold,#dfa53a); background:rgba(223,165,58,.14); }
.mk-libc .mk-meta { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.mk-libc.sel { border-color:var(--gold,#dfa53a); }
.mk-rev { padding:16px; margin-bottom:16px; display:grid; grid-template-columns:minmax(200px,300px) minmax(0,1fr); gap:18px; }
@media (max-width:820px) { .mk-rev { grid-template-columns:minmax(0,1fr); } }
.mk-rev canvas { width:100%; border-radius:10px; background:#0b0c0f; display:block; }
.mk-rev h2 { margin:0; font-size:1.15rem; }
.mk-revtxt { background:rgba(0,0,0,.2); border:1px solid var(--border,#2d3139); border-radius:10px; padding:10px 12px; font-size:.84rem; white-space:pre-wrap; line-height:1.5; max-height:160px; overflow:auto; }
.mk-ack { display:flex; gap:8px; align-items:flex-start; font-size:.82rem; line-height:1.45; cursor:pointer; }
.mk-ack input { width:18px; height:18px; margin-top:1px; accent-color:var(--gold,#dfa53a); flex:none; }
.mk-cal { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:6px; }
.mk-cal .dow { font-size:.72rem; color:var(--text-muted,#94a3b8); text-align:center; font-weight:700; padding:4px 0; }
.mk-day { min-height:96px; border:1px solid var(--border,#2d3139); border-radius:10px; padding:6px; display:flex; flex-direction:column; gap:4px; background:rgba(255,255,255,.02); min-width:0; }
.mk-day.out { opacity:.35; } .mk-day.today { border-color:var(--gold,#dfa53a); }
.mk-day > small { font-size:.72rem; color:var(--text-muted,#94a3b8); font-weight:700; }
.mk-ev { border:0; border-left:3px solid var(--c); background:rgba(255,255,255,.05); color:var(--text-main,#fff); border-radius:6px; padding:4px 6px; font:inherit; font-size:.72rem; text-align:left; cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mk-ev:hover { background:rgba(255,255,255,.1); }
@media (max-width:700px) { .mk-day { min-height:64px; } .mk-ev { font-size:0; padding:0; height:8px; } }
.mk-calhead { display:flex; align-items:center; gap:10px; margin-bottom:12px; }
.mk-calhead h2 { margin:0; font-size:1.1rem; flex:1; text-transform:capitalize; }
.mk-todo { display:flex; flex-direction:column; gap:8px; }
.mk-todo .mk-row { align-items:center; border:1px solid var(--border,#2d3139); border-radius:10px; padding:8px 10px; }
.mk-tiles { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:12px; margin-bottom:16px; }
.mk-tile { padding:14px 16px; }
.mk-tile small { color:var(--text-muted,#94a3b8); font-size:.76rem; font-weight:600; }
.mk-tile b { display:block; font-size:1.6rem; margin:4px 0 6px; font-variant-numeric:tabular-nums; }
.mk-meter { height:6px; border-radius:3px; background:rgba(255,255,255,.08); overflow:hidden; }
.mk-meter div { height:100%; border-radius:3px; background:var(--gold,#dfa53a); }
.mk-meter.hot div { background:#ef4444; }
.mk-bars { position:relative; display:flex; align-items:flex-end; gap:2px; height:160px; border-bottom:1px solid var(--border,#2d3139); padding-top:8px; }
.mk-bar { flex:1; min-width:3px; height:100%; display:flex; align-items:flex-end; cursor:default; }
.mk-bar i { display:block; width:100%; background:var(--gold,#dfa53a); border-radius:4px 4px 0 0; min-height:0; }
.mk-bar:hover i { filter:brightness(1.2); }
.mk-bar.zero i { background:transparent; }
.mk-tip { position:absolute; pointer-events:none; background:#0b0c0f; border:1px solid var(--border,#2d3139); border-radius:8px; padding:6px 9px; font-size:.75rem; white-space:nowrap; transform:translate(-50%,-110%); }
.mk-axis { display:flex; justify-content:space-between; font-size:.7rem; color:var(--text-muted,#94a3b8); margin-top:4px; }
.mk-table { width:100%; border-collapse:collapse; font-size:.82rem; }
.mk-table td, .mk-table th { padding:7px 6px; border-bottom:1px solid var(--border,#2d3139); text-align:left; }
.mk-table th { color:var(--text-muted,#94a3b8); font-weight:600; font-size:.74rem; }
.mk-table td.n { text-align:right; font-variant-numeric:tabular-nums; }
.mk-top .mk-btn.primary { align-self:center; }
.mk-wiz { padding:18px; }
.mk-steps { list-style:none; display:flex; gap:6px; margin:0 0 18px; padding:0; flex-wrap:wrap; }
.mk-steps button { display:flex; align-items:center; gap:8px; background:none; border:1px solid var(--border,#2d3139); color:var(--text-muted,#94a3b8); border-radius:999px; padding:6px 14px 6px 6px; font:inherit; font-size:.85rem; cursor:pointer; }
.mk-steps button b { display:grid; place-items:center; width:24px; height:24px; border-radius:50%; background:#22252c; font-size:.78rem; }
.mk-steps button b .material-icons { font-size:15px; }
.mk-steps button.on { color:var(--text-main,#fff); border-color:var(--gold,#dfa53a); }
.mk-steps button.on b, .mk-steps button.done b { background:var(--gold,#dfa53a); color:#111; }
.mk-steps button:disabled { opacity:.45; cursor:default; }
.mk-wh { margin:0 0 14px; font-size:1.15rem; } .mk-wh small { color:var(--text-muted,#94a3b8); font-weight:500; font-size:.85rem; margin-left:8px; }
.mk-h3 { margin:0 0 6px; font-size:.95rem; }
.mk-picks { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; }
.mk-pick { display:flex; flex-direction:column; align-items:flex-start; gap:6px; text-align:left; background:#15171c; border:1px solid var(--border,#2d3139); border-radius:14px; padding:16px; color:var(--text-main,#fff); font:inherit; cursor:pointer; }
.mk-pick .material-icons { font-size:30px; color:var(--gold,#dfa53a); }
.mk-pick small { color:var(--text-muted,#94a3b8); line-height:1.4; }
.mk-pick:hover:not(:disabled), .mk-pick.on { border-color:var(--gold,#dfa53a); }
.mk-pick:disabled { opacity:.45; cursor:not-allowed; } .mk-pick:disabled .material-icons { color:var(--text-muted,#94a3b8); }
.mk-wgrid { display:grid; grid-template-columns:minmax(280px,1fr) minmax(320px,1.4fr); gap:20px; align-items:start; }
@media (max-width:900px) { .mk-wgrid { grid-template-columns:1fr; } }
.mk-checks { display:flex; gap:12px; flex-wrap:wrap; padding:8px 0; } .mk-checks label { display:flex; align-items:center; gap:5px; font-size:.88rem; }
.mk-ideas { display:flex; flex-direction:column; gap:10px; }
.mk-ilist { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; max-height:520px; overflow:auto; }
.mk-ilist li { display:flex; gap:10px; align-items:flex-start; background:#15171c; border:1px solid var(--border,#2d3139); border-radius:10px; padding:8px 10px; }
.mk-ilist li.on { border-color:rgba(223,165,58,.6); }
.mk-ilist li > input { margin-top:7px; width:17px; height:17px; accent-color:var(--gold,#dfa53a); }
.mk-ilist li > div { flex:1; min-width:0; } .mk-ilist small { color:var(--text-muted,#94a3b8); font-size:.78rem; }
.mk-iin { width:100%; background:none; border:0; border-bottom:1px solid transparent; color:var(--text-main,#fff); font:inherit; font-weight:600; padding:3px 0; }
.mk-iin:focus { outline:none; border-bottom-color:var(--gold,#dfa53a); }
.mk-wfoot { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-top:16px; padding-top:14px; border-top:1px solid var(--border,#2d3139); font-size:.88rem; }
.mk-prog { height:10px; background:#22252c; border-radius:999px; overflow:hidden; margin-bottom:8px; }
.mk-prog > div { height:100%; background:var(--gold,#dfa53a); border-radius:999px; transition:width .4s; }
.mk-errs { list-style:none; padding:0; margin:8px 0; font-size:.82rem; color:#fca5a5; } .mk-errs li { display:flex; gap:6px; align-items:center; } .mk-errs .material-icons { font-size:16px; }
.mk-wiz .mk-lib { margin-top:16px; }
.mk-post { background:#15171c; border:1px solid var(--border,#2d3139); border-radius:14px; padding:16px; white-space:pre-wrap; line-height:1.55; font-size:.92rem; width:100%; box-sizing:border-box; min-height:200px; }
`;
    document.head.appendChild(s);
}

// ---------- images ----------
async function imageFor(path) {
    if (!path) return null;
    if (images.has(path)) return images.get(path);
    const p = (async () => {
        const token = await auth.currentUser?.getIdToken();
        const r = await fetch(`${API_BASE}/api/marketing/image?path=${encodeURIComponent(path)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!r.ok) throw new Error('image');
        return loadImg(URL.createObjectURL(await r.blob()));
    })().catch(() => { images.delete(path); return null; });
    images.set(path, p);
    return p;
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
/** For drawVideo (synchronous): the image when it is loaded, null meanwhile (the next frames pick it up). */
const readyImg = new Map();
function imgSync(path) {
    if (!path) return null;
    if (!readyImg.has(path)) { readyImg.set(path, null); imageFor(path).then(i => { if (i) readyImg.set(path, i); }); }
    return readyImg.get(path);
}

// ---------- sound: the voices (one MP3 per scene, at the scene's start + voiceAt), real-call recordings,
// and for character videos the sound effects and music beds (marketing_sound.js). One bus per play: stopping cuts it all.
let actx = null, voices = [], bus = null, playSeq = 0;
const buffers = new Map();   // Storage path → Promise<AudioBuffer|null>
function audioCtx() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); return actx; }
// what the Studio plays goes through one volume (the slider beside the player; 10 % by default). The export is not affected.
const VOL_KEY = 'mk-volume';
let volume = (() => { const v = parseFloat(localStorage.getItem(VOL_KEY)); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : .1; })(), master = null;
function speaker() {
    const c = audioCtx();
    if (!master || master.context !== c) { master = c.createGain(); master.connect(c.destination); }
    master.gain.value = volume; return master;
}
const volIcon = () => (volume === 0 ? 'volume_off' : volume < .5 ? 'volume_down' : 'volume_up');
function audioFor(path) {
    if (!path) return Promise.resolve(null);
    if (!buffers.has(path)) buffers.set(path, (async () => {
        const token = await auth.currentUser?.getIdToken();
        const r = await fetch(`${API_BASE}/api/marketing/audio?path=${encodeURIComponent(path)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!r.ok) throw new Error('audio');
        return audioCtx().decodeAudioData(await r.arrayBuffer());
    })().catch(() => { buffers.delete(path); return null; }));
    return buffers.get(path);
}
/** The audio files of a video and when each starts (seconds of the video). */
function clipsOf(v) {
    let start = 0; const out = [];
    for (const sc of v?.scenes || []) {
        if (sc.audioPath) out.push({ path: sc.audioPath, at: start + voiceAt(sc) });
        if (sc.beat === 'realcall' && sc.callPath) out.push({ path: sc.callPath, at: start + voiceAt(sc) });
        start += sceneSeconds(sc);
    }
    return out;
}
const loadVoices = (v) => Promise.all(clipsOf(v).map(c => audioFor(c.path)));
function stopVoices() {
    playSeq++;
    voices.forEach(x => { try { x.stop(); } catch (_) { } }); voices = [];
    if (bus) { try { bus.disconnect(); } catch (_) { } bus = null; }
}
/** Plays the voices from t0 (seconds of the video); dest = a MediaStreamDestination when recording. */
async function playVoices(v, t0, dest = null) {
    stopVoices();
    const my = playSeq;
    const ctx = audioCtx(); if (ctx.state === 'suspended') await ctx.resume().catch(() => { });
    const clips = clipsOf(v), bufs = await Promise.all(clips.map(c => audioFor(c.path)));
    if (my !== playSeq) return;   // paused or restarted while loading
    const out = ctx.createGain(); out.connect(dest || speaker()); bus = out;
    const now = ctx.currentTime;
    clips.forEach((c, i) => {
        const b = bufs[i];
        if (!b || t0 >= c.at + b.duration) return;
        const src = ctx.createBufferSource(); src.buffer = b; src.connect(out);
        if (t0 <= c.at) src.start(now + (c.at - t0)); else src.start(now, t0 - c.at);
        voices.push(src);
    });
    if (isCartoon(v) || isSms(v) || isPixel(v) || isTale(v)) {
        const { cues, beds } = soundOf(v), fx = ctx.createGain(); fx.gain.value = isTale(v) ? .5 : 1.4; fx.connect(out);
        playCues(ctx, fx, cues.filter(c => c.t >= t0 - .01).map(c => ({ ...c, t: c.t - t0 })), now);
        for (const [a, b, style] of beds) if (b > t0 + .1) music(ctx, fx, now + Math.max(0, a - t0), now + (b - t0), { style, gain: bedGain(v, style) });
    }
}
// the whole soundtrack rendered offline (voices, sound effects, music), for the frame-exact export
async function renderSoundtrack(v, seconds) {
    const sr = 48000, oc = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
    const clips = clipsOf(v), bufs = await Promise.all(clips.map(c => audioFor(c.path)));
    const out = oc.createGain(); out.connect(oc.destination);
    clips.forEach((c, i) => { const b = bufs[i]; if (!b) return; const src = oc.createBufferSource(); src.buffer = b; src.connect(out); src.start(c.at); });
    if (isCartoon(v) || isSms(v) || isPixel(v) || isTale(v)) {
        const { cues, beds } = soundOf(v), fx = oc.createGain(); fx.gain.value = isTale(v) ? .5 : 1.4; fx.connect(out);
        playCues(oc, fx, cues, 0);
        for (const [a, b, style] of beds) music(oc, fx, a, b, { style, gain: bedGain(v, style) });
    }
    return oc.startRendering();
}
const soundOf = (v) => (isCartoon(v) ? cartoonAudio(v) : isPixel(v) ? pixelAudio(v) : isTale(v) ? taleAudio(v) : smsAudio(v));
// illustrated stories: the effects bus is at .5, so the music sits at .2 under the voice
const bedGain = (v, style) => (isTale(v) ? .4 : style.startsWith('chip') ? .55 : .32);
// a voice is redone when its words change, or (character videos) when another character says them
const staleVoice = (sc) => !!sc.narration && (!sc.audioPath || sc.audioText !== sc.narration || (!!sc.beat && (sc.audioSpeaker || '') !== (sc.speaker || '')));

// ---------- entry ----------
export async function initMarketing() {
    injectStyles();
    load();
    if (!state.current) state.current = blank('video');
    try { await Promise.race([document.fonts.load('900 80px Inter'), new Promise(r => setTimeout(r, 1500))]); await document.fonts.load('80px Anton').catch(() => { }); await document.fonts.load('700 40px Fredoka').catch(() => { }); await document.fonts.load(`20px ${PFONT}`).catch(() => { }); } catch (_) { }
    render();
    const leave = () => { if (!location.hash.startsWith('#marketing')) { cancelAnimationFrame(state.raf); state.raf = 0; stopVoices(); window.removeEventListener('hashchange', leave); } };
    window.addEventListener('hashchange', leave);
}

const TABS = { create: 'Créer', studio: 'Studio', library: 'Bibliothèque', calendar: 'Calendrier', costs: 'Coûts' };
function render() {
    const el = root(); if (!el) return;
    cancelAnimationFrame(state.raf); state.raf = 0; stopVoices();
    el.innerHTML = `<div class="mk">
        <div class="mk-top"><div><h1 class="mk-title">Marketing</h1><p class="mk-sub">Choisissez le type et la plateforme, l'IA propose des idées, vous gardez les bonnes et elle produit le lot.</p></div>
            <button class="mk-btn primary" id="mk-newc"><span class="material-icons">add</span>Nouveau contenu</button>
            <div class="mk-tabs" role="tablist">${Object.entries(TABS).map(([k, l]) => `<button class="mk-tab ${state.tab === k ? 'on' : ''}" data-tab="${k}" role="tab" aria-selected="${state.tab === k}">${l}</button>`).join('')}</div></div>
        ${state.tab === 'create' ? '<div id="mk-create"></div>' : state.tab === 'studio' ? `<div class="mk-grid"><section class="mk-card mk-chat" id="mk-chat"></section><section class="mk-card mk-ed" id="mk-ed"></section></div>` : `<div id="mk-libwrap"><p class="mk-sub">Chargement…</p></div>`}
    </div>`;
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { if (state.recording) return; state.tab = b.dataset.tab; render(); });
    el.querySelector('#mk-newc').onclick = () => { if (state.recording) return; if (!newCreate()) return; state.tab = 'create'; render(); };
    if (state.tab === 'create') renderCreate(el.querySelector('#mk-create'), createHelpers());
    else if (state.tab === 'studio') { renderChat(); renderEditor(); }
    else if (state.tab === 'calendar') renderCalendar();
    else if (state.tab === 'costs') renderCosts();
    else renderLibrary();
}

/** What the Créer tab (marketing_create.js) uses from here. */
function createHelpers() {
    return {
        api, esc, toast, badge, guardSummary, money, plural, opt, fmtDate, slug, downloadBlob, drawThumb, openInStudio, state,
        confirm: (m) => erpConfirm(m), persistMain: persist, invalidateLib: () => { state.lib = null; },
        review: async (id) => { state.sel = id; state.tab = 'library'; state.libFilter = 'all'; state.lib = null; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
        goTab: (tab, date) => { state.tab = tab; if (date) state.calMonth = String(date).slice(0, 7); render(); },
        renderPng: async (it) => {   // full-size image of a meme, for the batch ZIP
            const cv = document.createElement('canvas'), { W, H } = memeSize(it.spec?.meme); cv.width = W; cv.height = H;
            const img = it.spec?.meme?.imagePath ? await imageFor(it.spec.meme.imagePath) : null;
            drawMeme(cv.getContext('2d'), it.spec?.meme || {}, { brand: { ...state.brand, ...(it.brand || {}) }, image: img });
            return new Promise(res => cv.toBlob(res, 'image/jpeg', 0.92));   // ZIP of a batch: ~10x lighter than PNG, text stays sharp
        }
    };
}

// ---------- assistant ----------
const KIND_ICON = { meme: 'sentiment_very_satisfied', video: 'movie', post: 'article' };
const KIND_LABEL = { meme: 'Mème', video: 'Vidéo', post: 'Publication' };
const CHIPS = [
    '3 mèmes sur les appels manqués des PME',
    'Une vidéo de 20 s qui présente notre agent IA téléphonique',
    'Une vidéo avant/après d\'un site web refait',
    'Une semaine de contenu Facebook pour Quasar (5 idées variées)'
];

function renderChat() {
    const box = document.getElementById('mk-chat'); if (!box) return;
    const b = state.brand;
    const msgs = state.chat.length ? state.chat.map((m, mi) => {
        if (m.role === 'user') return `<div class="mk-msg user">${esc(m.text)}</div>`;
        if (m.role === 'error') return `<div class="mk-msg error">${esc(m.text)}</div>`;
        const items = (m.items || []).map((it, ii) => `<button class="mk-item ${state.current?.id === it.id ? 'on' : ''}" data-open="${mi}:${ii}"><span class="material-icons">${KIND_ICON[it.kind] || 'article'}</span><span>${esc(it.title || KIND_LABEL[it.kind])}<small>${KIND_LABEL[it.kind] || ''}${it.kind === 'video' ? ` · ${Math.round(videoDuration(it.video))} s` : ''}</small></span></button>`).join('');
        return `<div class="mk-msg assistant">${esc(m.text || 'Voici mes propositions.')}${items ? `<div class="mk-items">${items}</div>` : ''}</div>`;
    }).join('') : `<div class="mk-empty"><b style="color:var(--text-main,#fff)">Dites ce que vous voulez publier.</b> L'assistant propose des idées prêtes à éditer : ouvrez-en une, elle s'affiche à droite.
        <div class="mk-chips">${CHIPS.map(c => `<button class="mk-chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>`;
    box.innerHTML = `
        <div class="mk-brand"><label for="mk-bname">Pour</label><input type="text" class="mk-in" id="mk-bname" value="${esc(b.name)}" placeholder="Solutions Quasar ou un client" style="padding:7px 10px;">
            <input type="color" class="mk-color" id="mk-baccent" value="${esc(b.accent || GOLD)}" title="Couleur de la marque" aria-label="Couleur de la marque">
            <select class="mk-in" id="mk-bmarket" aria-label="Marché visé" title="Marché visé" style="width:auto; padding:7px 10px;">${opt('ca', 'Canada', b.market || 'ca')}${opt('us', 'États-Unis (EN + ES)', b.market)}</select>
            <input type="text" class="mk-in" id="mk-babout" value="${esc(b.about)}" placeholder="Métier, ville, site (si c'est pour un client)" style="padding:7px 10px; flex-basis:100%;"></div>
        <div class="mk-msgs" id="mk-msgs">${msgs}${state.busy ? '<div class="mk-think"><span class="material-icons rotating" style="font-size:18px;color:var(--gold)">autorenew</span>L\'assistant prépare le contenu…</div>' : ''}</div>
        <div class="mk-foot"><textarea class="mk-in" id="mk-q" rows="1" placeholder="Ex. : un mème sur les soumissions faites à la main" ${state.busy ? 'disabled' : ''}></textarea>
            <button class="mk-send" id="mk-send" ${state.busy ? 'disabled' : ''} title="Envoyer" aria-label="Envoyer"><span class="material-icons">arrow_upward</span></button>
            ${state.chat.length ? '<button class="mk-ibtn" id="mk-reset" title="Nouvelle conversation" aria-label="Nouvelle conversation"><span class="material-icons">refresh</span></button>' : ''}</div>`;
    const list = box.querySelector('#mk-msgs'); list.scrollTop = list.scrollHeight;
    const q = box.querySelector('#mk-q');
    const grow = () => { q.style.height = 'auto'; q.style.height = Math.min(200, q.scrollHeight) + 'px'; };
    q.addEventListener('input', grow);
    q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(q.value); } });
    box.querySelector('#mk-send').onclick = () => send(q.value);
    box.querySelector('#mk-reset')?.addEventListener('click', () => { if (state.busy) return; state.chat = []; state.responseId = null; save(); renderChat(); });
    box.querySelectorAll('[data-chip]').forEach(c => c.onclick = () => send(c.dataset.chip));
    box.querySelectorAll('[data-open]').forEach(btn => btn.onclick = () => {
        const [mi, ii] = btn.dataset.open.split(':').map(Number);
        const it = state.chat[mi]?.items?.[ii]; if (!it) return;
        openItem(JSON.parse(JSON.stringify(it)));
    });
    const bname = box.querySelector('#mk-bname'), bacc = box.querySelector('#mk-baccent'), babout = box.querySelector('#mk-babout');
    bname.oninput = () => { state.brand.name = bname.value; state.brand.site = /quasar/i.test(bname.value) ? 'solutionsquasar.ca' : ''; save(); };
    babout.oninput = () => { state.brand.about = babout.value; save(); };
    bacc.oninput = () => { state.brand.accent = bacc.value; save(); };
    box.querySelector('#mk-bmarket').onchange = (e) => {
        state.brand.market = e.target.value;
        if (state.current && state.brand.market === 'us' && state.current.lang === 'fr') { state.current.lang = 'en'; renderEditor(); }
        save();
    };
    if (!state.busy && !state.recording) q.focus({ preventScroll: true });
}

async function send(text) {
    text = String(text || '').trim();
    if (!text || state.busy) return;
    state.busy = true;
    state.chat.push({ role: 'user', text });
    renderChat();
    try {
        const cur = state.current ? { kind: state.current.kind, title: state.current.title, meme: state.current.kind === 'meme' ? state.current.meme : undefined, video: state.current.kind === 'video' ? state.current.video : undefined, post: state.current.kind === 'post' ? state.current.post : undefined } : null;
        const r = await api('/assistant', { method: 'POST', body: { message: text, previousResponseId: state.responseId, brand: { name: state.brand.name, about: state.brand.about, accent: state.brand.accent, market: state.brand.market }, current: cur } });
        state.responseId = r.responseId;
        state.chat.push({ role: 'assistant', text: r.reply, items: r.items || [] });
        if (r.items?.length) openItem(JSON.parse(JSON.stringify(r.items[0])), { keepChat: true });
    } catch (e) {
        state.chat.push({ role: 'error', text: `Erreur : ${e.message}` });
        state.responseId = null;
    }
    state.busy = false; save();
    if (state.tab === 'studio') { renderChat(); }
}

function openItem(it, { keepChat = false } = {}) {
    if (state.recording) return toast('Attendez la fin de l\'enregistrement.', 'error');
    const base = blank(it.kind || 'post');
    state.current = { ...base, ...it, meme: { ...base.meme, ...(it.meme || {}) }, video: { ...base.video, ...(it.video || {}), scenes: it.video?.scenes?.length ? it.video.scenes : base.video.scenes }, post: { ...base.post, ...(it.post || {}) } };
    if (!state.current.lang) state.current.lang = state.brand.market === 'us' ? 'en' : 'fr';
    if (!state.current.cost) state.current.cost = { usd: 0 };
    state.t = 0; state.playing = true; state.sceneOpen = 0;
    save();
    if (state.tab !== 'studio') { state.tab = 'studio'; render(); return; }
    if (!keepChat) renderChat();
    renderEditor();
}

// ---------- editor ----------
function renderEditor() {
    const ed = document.getElementById('mk-ed'); if (!ed) return;
    cancelAnimationFrame(state.raf); state.raf = 0;
    const c = state.current;
    ed.innerHTML = `
        <div class="mk-edhead"><input class="mk-in" id="mk-title" value="${esc(c.title)}" aria-label="Titre">
            <select class="mk-in" id="mk-lang" aria-label="Langue du contenu" style="width:auto; flex:none;">${state.brand.market === 'us' ? '' : opt('fr', 'Français', c.lang)}${opt('en', 'English', c.lang)}${opt('es', 'Español', c.lang)}</select>
            <span id="mk-stbadge">${c.libId ? badge(c.status || 'draft') : ''}</span>
            <div class="mk-seg" role="tablist">${['meme', 'video', 'post'].map(k => `<button data-kind="${k}" class="${c.kind === k ? 'on' : ''}"><span class="material-icons">${KIND_ICON[k]}</span>${KIND_LABEL[k]}</button>`).join('')}</div></div>
        <div class="mk-edgrid"><div class="mk-stage" id="mk-stage"></div><div class="mk-fields" id="mk-fields"></div></div>
        <div class="mk-fields" style="margin-top:16px;">
            <div class="mk-f"><label for="mk-caption">Légende à publier</label><textarea class="mk-in" id="mk-caption" rows="3">${esc(c.caption)}</textarea></div>
            <div class="mk-f"><label for="mk-tags">Mots-clics</label><input class="mk-in" id="mk-tags" value="${esc((c.hashtags || []).map(h => '#' + h).join(' '))}" placeholder="#PME #Moncton"></div>
            <div class="mk-f"><label>Contrôle automatique</label><div id="mk-guard" aria-live="polite">${guardHtml(c.guard)}</div></div>
        </div>
        <div class="mk-actions" id="mk-actions"></div>`;
    ed.querySelector('#mk-title').oninput = (e) => { c.title = e.target.value; save(); };
    ed.querySelector('#mk-lang').onchange = (e) => { c.lang = e.target.value; save(); };
    if (state.brand.market === 'us' && c.lang === 'fr') { c.lang = 'en'; save(); }
    if (!c.guard) scheduleCheck();
    ed.querySelector('#mk-caption').oninput = (e) => { c.caption = e.target.value; save(); };
    ed.querySelector('#mk-tags').oninput = (e) => { c.hashtags = e.target.value.split(/[\s,]+/).map(h => h.replace(/^#/, '')).filter(Boolean); save(); };
    ed.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { if (state.recording) return; c.kind = b.dataset.kind; state.t = 0; save(); renderEditor(); });
    if (c.kind === 'meme') memeEditor(); else if (c.kind === 'video') videoEditor(); else postEditor();
    actions();
}

function actions() {
    const box = document.getElementById('mk-actions'); const c = state.current;
    box.innerHTML = `
        ${c.kind === 'meme' ? '<button class="mk-btn primary" id="mk-png"><span class="material-icons">download</span>Télécharger le PNG</button>' : ''}
        ${c.kind === 'video' ? `<button class="mk-btn primary" id="mk-rec" ${state.recording ? 'disabled' : ''}><span class="material-icons">fiber_manual_record</span>${state.recording ? 'Enregistrement…' : 'Exporter la vidéo'}</button>` : ''}
        <button class="mk-btn" id="mk-copy"><span class="material-icons">content_copy</span>Copier ${c.kind === 'post' ? 'le texte' : 'la légende'}</button>
        <button class="mk-btn" id="mk-save"><span class="material-icons">bookmark_add</span>${c.libId ? 'Mettre à jour' : 'Enregistrer'} dans la bibliothèque</button>
        ${!c.status || c.status === 'draft' ? '<button class="mk-btn" id="mk-toreview"><span class="material-icons">rate_review</span>Envoyer en revue</button>' : ''}
        <button class="mk-btn" id="mk-new"><span class="material-icons">add</span>Vide</button>
        <span class="mk-note" style="margin-left:auto; align-self:center;" title="Appels IA et images pour ce contenu">Coût IA : ${money(c.cost?.usd)}</span>`;
    box.querySelector('#mk-toreview')?.addEventListener('click', sendToReview);
    box.querySelector('#mk-png')?.addEventListener('click', exportPng);
    box.querySelector('#mk-rec')?.addEventListener('click', exportVideo);
    box.querySelector('#mk-copy').onclick = async () => {
        const txt = [c.kind === 'post' ? c.post.text : c.caption, (c.hashtags || []).map(h => '#' + h).join(' ')].filter(Boolean).join('\n\n');
        try { await navigator.clipboard.writeText(txt); toast('Copié.'); } catch (_) { toast('Copie refusée par le navigateur.', 'error'); }
    };
    box.querySelector('#mk-save').onclick = () => saveToLibrary();
    box.querySelector('#mk-new').onclick = () => openItem({ ...blank(c.kind), lang: c.lang });
}

const opt = (v, label, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;

// --- meme ---
const MEME_TPL = { classic: 'Classique (haut / bas)', pov: 'POV', twopanel: 'Non / Oui', expectation: 'Attente vs réalité', post: 'Publication', photo: 'Image + titre' };
const MEME_FIELDS = {
    classic: [['top', 'Texte du haut'], ['bottom', 'Texte du bas']],
    pov: [['top', 'Texte (POV : …)'], ['bottom', 'Chute (facultatif)']],
    twopanel: [['left', 'Ce qu\'on rejette (Non)'], ['right', 'Ce qu\'on choisit (Oui)']],
    expectation: [['top', 'Titre'], ['left', 'Ce qu\'on imagine'], ['right', 'La réalité']],
    post: [['top', 'Texte de la publication']],
    photo: [['top', 'Titre sur l\'image'], ['bottom', 'Précision (facultatif)']]
};
function memeEditor() {
    const m = state.current.meme;
    const { W, H } = memeSize(m);
    document.getElementById('mk-stage').innerHTML = `<canvas id="mk-cv" width="${W}" height="${H}"></canvas>`;
    const f = document.getElementById('mk-fields');
    f.innerHTML = `
        <div class="mk-row"><div class="mk-f"><label for="mk-tpl">Gabarit</label><select class="mk-in" id="mk-tpl">${Object.entries(MEME_TPL).map(([k, v]) => opt(k, v, m.template)).join('')}</select></div>
            <div class="mk-f"><label for="mk-fmt">Format</label><select class="mk-in" id="mk-fmt">${opt('square', 'Carré 1080×1080', m.format)}${opt('portrait', 'Portrait 1080×1350', m.format)}</select></div></div>
        ${(MEME_FIELDS[m.template] || MEME_FIELDS.classic).map(([k, label]) => `<div class="mk-f"><label for="mk-m-${k}">${label}</label><textarea class="mk-in" data-m="${k}" id="mk-m-${k}" rows="2">${esc(m[k])}</textarea></div>`).join('')}
        <div class="mk-f"><label for="mk-iprompt">Image de fond (IA)</label><textarea class="mk-in" id="mk-iprompt" rows="2" placeholder="Ex. : a tired small business owner at night in a cluttered office, cinematic">${esc(m.imagePrompt)}</textarea>
            <div class="mk-row" style="margin-top:8px;"><button class="mk-btn" id="mk-gen"><span class="material-icons">auto_awesome</span>Générer l'image</button>
            <label class="mk-btn" style="margin:0;"><span class="material-icons">upload</span>Importer<input type="file" accept="image/png,image/jpeg,image/webp" id="mk-up" hidden></label>
            ${m.imagePath ? '<button class="mk-btn" id="mk-noimg"><span class="material-icons">hide_image</span>Retirer</button>' : ''}</div>
            <p class="mk-note" id="mk-imgnote">${m.imagePath ? 'Image enregistrée avec le mème.' : 'Sans image : fond aux couleurs de la marque.'}</p></div>`;
    f.querySelector('#mk-tpl').onchange = (e) => {
        // the text follows the template: fields of the new one that are empty take the texts already written
        const texts = ['top', 'left', 'bottom', 'right'].map(k => m[k]).filter(Boolean);
        m.template = e.target.value;
        const keys = (MEME_FIELDS[m.template] || []).map(([k]) => k);
        if (keys.every(k => !m[k])) keys.forEach((k, i) => { m[k] = texts[i] || ''; });
        save(); memeEditor();
    };
    f.querySelector('#mk-fmt').onchange = (e) => { m.format = e.target.value; save(); memeEditor(); };
    f.querySelectorAll('[data-m]').forEach(t => t.oninput = () => { m[t.dataset.m] = t.value; save(); drawMemeNow(); });
    f.querySelector('#mk-iprompt').oninput = (e) => { m.imagePrompt = e.target.value; save(); };
    f.querySelector('#mk-noimg')?.addEventListener('click', () => { m.imagePath = ''; save(); memeEditor(); });
    f.querySelector('#mk-gen').onclick = async (ev) => {
        const btn = ev.currentTarget; if (!m.imagePrompt.trim()) return toast('Décrivez l\'image d\'abord.', 'error');
        btn.disabled = true; btn.innerHTML = '<span class="material-icons rotating">autorenew</span>Génération… (30 s)';
        try {
            const r = await api('/image', { method: 'POST', body: { prompt: m.imagePrompt, format: m.format === 'portrait' ? 'portrait' : 'square' } });
            images.set(r.path, loadImg(r.dataUrl));
            state.current.cost = { usd: Math.round(((Number(state.current.cost?.usd) || 0) + (Number(r.cost?.usd) || 0)) * 10000) / 10000 };
            m.imagePath = r.path; save(); memeEditor(); actions();
        } catch (e) { toast(`Image : ${e.message}`, 'error'); btn.disabled = false; btn.innerHTML = '<span class="material-icons">auto_awesome</span>Générer l\'image'; }
    };
    f.querySelector('#mk-up').onchange = async (e) => {
        const file = e.target.files?.[0]; if (!file) return;
        if (file.size > 8 * 1024 * 1024) return toast('Image trop lourde (8 Mo au plus).', 'error');
        const note = f.querySelector('#mk-imgnote'); note.textContent = 'Envoi de l\'image…';
        try {
            const dataUrl = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
            const r = await api('/upload', { method: 'POST', body: { dataUrl } });
            images.set(r.path, loadImg(dataUrl));
            m.imagePath = r.path; save(); memeEditor();
        } catch (err) { note.textContent = ''; toast(`Import : ${err.message}`, 'error'); }
    };
    drawMemeNow();
}
async function drawMemeNow() {
    const cv = document.getElementById('mk-cv'); if (!cv) return;
    const m = state.current.meme;
    const img = m.imagePath ? await imageFor(m.imagePath) : null;
    if (document.getElementById('mk-cv') !== cv) return;
    drawMeme(cv.getContext('2d'), m, { brand: state.brand, image: img });
}
function exportPng() {
    const cv = document.getElementById('mk-cv'); if (!cv) return;
    cv.toBlob(b => { if (b) downloadBlob(b, `${slug(state.current.title)}.png`); }, 'image/png');
}

// --- video ---
const SCENE_LABEL = { hook: 'Accroche', bullets: 'Liste', stat: 'Chiffre', compare: 'Avant / après', quote: 'Citation', cta: 'Appel à l\'action' };
const SCENE_FIELDS = {
    hook: [['title', 'Phrase'], ['sub', 'Sous-titre']],
    bullets: [['title', 'Titre'], ['items', 'Points (un par ligne)']],
    stat: [['value', 'Chiffre (ex. 24/7, 62 %)'], ['title', 'Ce qu\'il veut dire'], ['sub', 'Source ou précision']],
    compare: [['title', 'Titre (facultatif)'], ['items', 'Avant, puis après (2 lignes)']],
    quote: [['title', 'Citation'], ['sub', 'Qui le dit']],
    cta: [['title', 'Appel à l\'action'], ['sub', 'Bouton (site, téléphone…)']]
};
function videoEditor() {
    const v = state.current.video;
    const { W, H } = videoSize(v);
    const total = videoDuration(v);
    const narrated = isNarrated(v);
    if (narrated) { stopVoices(); if (!voices.length && (!actx || actx.state !== 'running')) state.playing = false; loadVoices(v); }
    document.getElementById('mk-stage').innerHTML = `<canvas id="mk-cv" width="${W}" height="${H}"></canvas>
        <div class="mk-player"><button class="mk-ibtn" id="mk-play" aria-label="Lecture / pause"><span class="material-icons">${state.playing ? 'pause' : 'play_arrow'}</span></button>
            <input type="range" id="mk-seek" min="0" max="${total}" step="0.01" value="${Math.min(state.t, total)}" aria-label="Position"><span id="mk-time">0,0 / ${total.toFixed(1).replace('.', ',')} s</span>
            <button class="mk-ibtn" id="mk-mute" title="Couper ou remettre le son (aperçu seulement, pas l'export)" aria-label="Couper le son"><span class="material-icons">${volIcon()}</span></button>
            <input type="range" id="mk-vol" min="0" max="1" step="0.01" value="${volume}" aria-label="Volume de l'aperçu" title="Volume de l'aperçu : ${Math.round(volume * 100)} %" style="flex:0 0 84px; width:84px;">${H > W ? `<button class="mk-ibtn" id="mk-safe" title="Montrer ce que Reels cache en haut et en bas (pas dans l'export)" aria-pressed="${state.safe}" style="${state.safe ? 'color:var(--gold,#dfa53a)' : ''}"><span class="material-icons">crop_free</span></button>` : ''}</div>
        <div class="mk-rec" id="mk-recbar" hidden><div></div></div>`;
    const f = document.getElementById('mk-fields');
    if (isCartoon(v)) cartoonFields(f, v); else if (isSms(v)) smsFields(f, v); else if (isPixel(v)) pixelFields(f, v); else if (isTale(v)) taleFields(f, v); else {
    f.innerHTML = `${styleRow(v)}
        <div class="mk-row"><div class="mk-f"><label for="mk-vfmt">Format</label><select class="mk-in" id="mk-vfmt">${opt('vertical', 'Vertical 9:16 (Reels, TikTok)', v.format)}${opt('square', 'Carré 1:1', v.format)}${opt('horizontal', 'Horizontal 16:9', v.format)}</select></div>
            <div class="mk-f" style="flex:0 0 auto; min-width:0;"><label for="mk-vacc">Accent</label><input type="color" class="mk-color" id="mk-vacc" value="${esc(v.accent || GOLD)}"></div></div>
        <div class="mk-f"><label>Scènes</label><div class="mk-fields" id="mk-scenes"></div>
            <div class="mk-row" style="margin-top:8px;"><select class="mk-in" id="mk-addtype">${Object.entries(SCENE_LABEL).map(([k, l]) => opt(k, l, 'bullets')).join('')}</select><button class="mk-btn" id="mk-add"><span class="material-icons">add</span>Ajouter une scène</button>
                <button class="mk-btn" id="mk-autoart" title="Choisit une illustration animée pour chaque scène d'après son texte (gratuit)"><span class="material-icons">auto_awesome</span>Illustrer automatiquement</button></div></div>
        <p class="mk-note">Export MP4 image par image, 30 images/s (${Math.ceil(total)} s de vidéo). ${narrated ? 'La voix off (Katie, anglais) et les sous-titres sont inclus ; chaque scène dure le temps de sa voix.' : 'Sans musique : ajoutez-la dans Instagram, TikTok ou CapCut.'}</p>
        ${narrated && v.scenes.some(staleVoice) ? `<div class="mk-row"><button class="mk-btn primary" id="mk-voiceall"><span class="material-icons">record_voice_over</span>Refaire la voix des scènes modifiées (${v.scenes.filter(staleVoice).length})</button></div>` : ''}`;
    f.querySelector('#mk-voiceall')?.addEventListener('click', (e) => makeVoices(v.scenes.filter(staleVoice), e.currentTarget));
    f.querySelector('#mk-vfmt').onchange = (e) => { v.format = e.target.value; save(); videoEditor(); };
    f.querySelector('#mk-vacc').oninput = (e) => { v.accent = e.target.value; save(); };
    f.querySelector('#mk-autoart')?.addEventListener('click', () => {
        let prev = '';
        for (const sc of v.scenes) { sc.art = suggestArt(sc, prev); prev = sc.art; }
        save(); renderScenes(); toast('Une illustration par scène : changez-la dans chaque scène au besoin.');
    });
    f.querySelector('#mk-add').onclick = () => {
        const type = f.querySelector('#mk-addtype').value;
        const at = Math.max(0, v.scenes.length - (v.scenes[v.scenes.length - 1]?.type === 'cta' ? 1 : 0));
        v.scenes.splice(at, 0, { type, title: SCENE_LABEL[type], sub: '', items: type === 'compare' ? ['Avant', 'Après'] : type === 'bullets' ? ['Premier point', 'Deuxième point'] : [], value: type === 'stat' ? '24/7' : '', seconds: 3.5 });
        state.sceneOpen = at; save(); videoEditor(); seekTo(sceneStart(at) + .01);
    };
    wireStyle(f, v);
    renderScenes();
    }
    document.getElementById('mk-safe')?.addEventListener('click', (e) => { state.safe = !state.safe; localStorage.setItem('mk-safe', state.safe ? '1' : '0'); e.currentTarget.setAttribute('aria-pressed', state.safe); e.currentTarget.style.color = state.safe ? 'var(--gold,#dfa53a)' : ''; });
    const vol = document.getElementById('mk-vol'), mute = document.getElementById('mk-mute');
    let before = volume || .1;
    const setVol = (x) => {
        volume = Math.min(1, Math.max(0, x)); if (volume > 0) before = volume;
        localStorage.setItem(VOL_KEY, String(volume)); if (master) master.gain.value = volume;
        if (vol) { vol.value = volume; vol.title = `Volume de l'aperçu : ${Math.round(volume * 100)} %`; }
        if (mute) mute.innerHTML = `<span class="material-icons">${volIcon()}</span>`;
    };
    if (vol) vol.oninput = () => setVol(Number(vol.value));
    if (mute) mute.onclick = () => setVol(volume > 0 ? 0 : before);
    const play = document.getElementById('mk-play'), seek = document.getElementById('mk-seek');
    play.onclick = () => {
        state.playing = !state.playing; if (state.playing && state.t >= videoDuration(v) - .05) state.t = 0;
        play.innerHTML = `<span class="material-icons">${state.playing ? 'pause' : 'play_arrow'}</span>`;
        if (narrated) { if (state.playing) playVoices(v, state.t); else stopVoices(); }
    };
    seek.oninput = () => { state.playing = false; stopVoices(); play.innerHTML = '<span class="material-icons">play_arrow</span>'; state.t = Number(seek.value); };
    loop();
}
// --- character video (style 'cartoon') ---
const styleRow = (v) => `<div class="mk-f"><label for="mk-vstyle">Style</label><select class="mk-in" id="mk-vstyle">${opt('motion', 'Motion graphic (texte animé)', styleOf(v))}${opt('cartoon', 'Personnages (dessin animé, anglais)', styleOf(v))}${opt('sms', 'Conversation SMS (client ↔ Q)', styleOf(v))}${opt('pixel', 'Pixel art (jeu de plateforme rétro)', styleOf(v))}${opt('tale', 'Histoire illustrée (personnages en gros plan, anglais)', styleOf(v))}</select></div>`;
function wireStyle(f, v) {
    f.querySelector('#mk-vstyle').onchange = async (e) => {
        const want = e.target.value;
        if (want === styleOf(v)) return;
        const msg = { cartoon: 'Passer en vidéo personnages ? Les scènes actuelles sont remplacées par un épisode de départ (Dave, Q et Ringo).', sms: 'Passer en conversation SMS ? Les scènes actuelles sont remplacées par une conversation de départ.', pixel: 'Passer en pixel art ? Les scènes actuelles sont remplacées par un niveau de départ (Dave contre le lundi).', tale: 'Passer en histoire illustrée ? Les scènes actuelles sont remplacées par une histoire de départ, à réécrire depuis votre script.', motion: 'Revenir au motion graphic ? Les scènes actuelles sont remplacées.' }[want];
        if (!(await erpConfirm(msg))) { e.target.value = styleOf(v); return; }
        stopVoices();
        const flat = v.format === 'horizontal' ? 'vertical' : v.format;
        if (want === 'cartoon') Object.assign(v, { style: 'cartoon', theme: v.theme === 'gold' ? 'gold' : 'light', owner: v.owner || 'dave', format: flat, scenes: starterEpisode(v.owner || 'dave') });
        else if (want === 'sms') Object.assign(v, { style: 'sms', theme: 'light', format: flat }, starterSms(state.current.lang));
        else if (want === 'tale') { const ow = TALE_OWNERS.includes(v.owner) ? v.owner : 'dave'; delete v.theme; Object.assign(v, starterTale(ow), { site: v.site || 'solutionsquasar.ca', narrated: true }); }
        else if (want === 'pixel') Object.assign(v, { style: 'pixel', theme: 'day', owner: OWNERS.includes(v.owner) ? v.owner : 'dave', format: flat }, starterPixel(state.current.lang, OWNERS.includes(v.owner) ? v.owner : 'dave'));
        else { delete v.style; v.scenes = blank('video').video.scenes; }
        if (want === 'cartoon' || want === 'tale') state.current.lang = 'en';
        state.t = 0; state.sceneOpen = 0; save(); renderEditor();
    };
}
// --- SMS conversation (style 'sms') ---
const SMS_LABEL = { intro: 'Accroche', in: 'Client', out: 'Q répond', end: 'Fin' };
function smsFields(f, v) {
    f.innerHTML = `${styleRow(v)}
        <div class="mk-row"><div class="mk-f"><label for="mk-vfmt">Format</label><select class="mk-in" id="mk-vfmt">${opt('vertical', 'Vertical 9:16 (Reels, TikTok)', v.format)}${opt('square', 'Carré 1:1', v.format)}</select></div>
            <div class="mk-f"><label for="mk-vtheme">Écran</label><select class="mk-in" id="mk-vtheme">${opt('light', 'Clair', v.theme)}${opt('dark', 'Sombre', v.theme)}</select></div></div>
        <div class="mk-f"><label for="mk-vcontact">Nom de l'entreprise (en haut de la conversation)</label><input class="mk-in" id="mk-vcontact" value="${esc(v.contact || '')}" placeholder="Ex. : Plomberie Leblanc"></div>
        <div class="mk-f"><label>Conversation</label><div class="mk-fields" id="mk-scenes"></div>
            <div class="mk-row" style="margin-top:8px;"><button class="mk-btn" data-add="in"><span class="material-icons">person</span>Message du client</button><button class="mk-btn" data-add="out"><span class="material-icons">smart_toy</span>Réponse de Q</button></div></div>
        <div class="mk-f"><label for="mk-vstarter">Repartir d'un exemple</label><div class="mk-row"><select class="mk-in" id="mk-vstarter">${opt('client', 'Un client écrit à une entreprise', 'client')}${opt('quasar', 'Un propriétaire écrit à Quasar (« je peux le faire avec l\'IA »)', 'client')}</select><button class="mk-btn" id="mk-vstartgo"><span class="material-icons">restart_alt</span>Charger</button></div></div>
        <p class="mk-note">La vidéo porte la mention « Exemple de conversation ». Q ne répond que ce que l'agent fait vraiment (répondre, renseigner avec les infos de l'entreprise, réserver, rappeler) : pas de prix ni de promesse inventés. Sons d'envoi et de réception inclus dans l'export (${Math.ceil(videoDuration(v))} s, MP4 image par image à 30 images/s).</p>`;
    wireStyle(f, v);
    f.querySelector('#mk-vfmt').onchange = (e) => { v.format = e.target.value; save(); videoEditor(); };
    f.querySelector('#mk-vtheme').onchange = (e) => { v.theme = e.target.value; save(); };
    f.querySelector('#mk-vcontact').oninput = (e) => { v.contact = e.target.value; save(); };
    f.querySelector('#mk-vstartgo').onclick = async () => {
        if (!(await erpConfirm('Remplacer la conversation par cet exemple ?'))) return;
        stopVoices(); Object.assign(v, starterSms(state.current.lang, f.querySelector('#mk-vstarter').value));
        state.t = 0; state.sceneOpen = 0; save(); videoEditor();
    };
    f.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
        const at = Math.max(0, v.scenes.length - (v.scenes[v.scenes.length - 1]?.sms === 'end' ? 1 : 0));
        v.scenes.splice(at, 0, { sms: b.dataset.add, text: '' });
        state.sceneOpen = at; save(); videoEditor(); seekTo(sceneStart(at + 1) - .05);
        document.querySelector(`#mk-scenes [data-i="${at}"] textarea`)?.focus();
    });
    renderSms();
}
function renderSms() {
    const v = state.current.video, box = document.getElementById('mk-scenes'); if (!box) return;
    box.innerHTML = v.scenes.map((s, i) => {
        const msg = s.sms === 'in' || s.sms === 'out';
        const head = `<div class="mk-scene-h">${msg ? `<select class="mk-in" data-k="sms" aria-label="Qui écrit">${opt('in', `${i}. Client`, s.sms)}${opt('out', `${i}. Q répond`, s.sms)}</select>` : `<b style="flex:1; align-self:center;">${SMS_LABEL[s.sms] || ''}</b>`}
            <span class="mk-note" style="align-self:center;" title="Durée (selon la longueur du texte)">${sceneSeconds(s).toFixed(1).replace('.', ',')} s</span>
            ${msg ? `<button data-act="up" title="Monter" aria-label="Monter"><span class="material-icons">arrow_upward</span></button>
            <button data-act="del" title="Supprimer" aria-label="Supprimer"><span class="material-icons">delete</span></button>` : ''}</div>`;
        const body = msg ? `<textarea class="mk-in" data-k="text" rows="2" placeholder="${s.sms === 'in' ? 'La question du client' : 'La réponse de Q'}">${esc(s.text || '')}</textarea>`
            : s.sms === 'intro' ? `<div class="mk-f"><label>Phrase d'accroche (sur l'écran au début)</label><textarea class="mk-in" data-k="title" rows="2">${esc(s.title || '')}</textarea></div>
                <div class="mk-f"><label>Heure du premier message</label><input class="mk-in" data-k="sub" value="${esc(s.sub || '')}" placeholder="23 h 42"></div>`
            : `<div class="mk-f"><label>Message de fin</label><textarea class="mk-in" data-k="title" rows="2">${esc(s.title || '')}</textarea></div>
                <div class="mk-f"><label>Bandeau (marque, site)</label><input class="mk-in" data-k="chip" value="${esc(s.chip || '')}"></div>`;
        return `<div class="mk-scene on" data-i="${i}" style="${s.sms === 'out' ? 'border-left:3px solid var(--gold,#dfa53a);' : s.sms === 'in' ? 'border-left:3px solid #0a84ff;' : ''}">${head}${body}</div>`;
    }).join('');
    box.querySelectorAll('.mk-scene').forEach(card => {
        const i = Number(card.dataset.i), s = v.scenes[i];
        const focus = () => { if (!state.playing) state.t = s.sms === 'intro' ? 1 : Math.max(0, sceneStart(i + 1) - .05); };
        card.querySelectorAll('[data-k]').forEach(inp => {
            const k = inp.dataset.k;
            inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
                s[k] = inp.value; save();
                const seek = document.getElementById('mk-seek'); if (seek) seek.max = videoDuration(v);
                if (k === 'sms') renderSms();
                focus();
            });
            inp.addEventListener('focus', focus);
        });
        card.querySelector('[data-act=up]')?.addEventListener('click', () => { const p = v.scenes[i - 1]; if (!p || (p.sms !== 'in' && p.sms !== 'out')) return; [v.scenes[i - 1], v.scenes[i]] = [v.scenes[i], v.scenes[i - 1]]; save(); renderSms(); });
        card.querySelector('[data-act=del]')?.addEventListener('click', () => { v.scenes.splice(i, 1); save(); videoEditor(); });
    });
}

// --- pixel-art level (style 'pixel') ---
const PX_LABEL = { select: 'Menu : choix du héros (les personnages défilent)', start: 'Écran de départ', run: 'Obstacle', powerup: 'Power-up : Q arrive', combo: 'Combo avec Q (appels → rendez-vous)', goal: 'Drapeau « week-end » (fin)' };
function pixelFields(f, v) {
    const owners = [...OWNERS, ...(v.owner && !OWNERS.includes(v.owner) ? [v.owner] : [])];
    f.innerHTML = `${styleRow(v)}
        <div class="mk-row"><div class="mk-f"><label for="mk-vfmt">Format</label><select class="mk-in" id="mk-vfmt">${opt('vertical', 'Vertical 9:16 (Reels, TikTok)', v.format)}${opt('square', 'Carré 1:1', v.format)}</select></div>
            <div class="mk-f"><label for="mk-vtheme">Moment</label><select class="mk-in" id="mk-vtheme">${opt('day', 'Jour', v.theme)}${opt('night', 'Nuit', v.theme)}</select></div></div>
        <div class="mk-row"><div class="mk-f" style="flex:2;"><label for="mk-vowner">Le héros (le patron)</label><select class="mk-in" id="mk-vowner">${owners.map(id => opt(id, `${charName(id)} · ${FAMILY_LABEL[CAST[id]?.family] || ''}`, v.owner || 'dave')).join('')}</select></div>
            <div class="mk-f"><label for="mk-vworld">Monde</label><input class="mk-in" id="mk-vworld" value="${esc(v.world || '1-1')}" maxlength="5"></div>
            <div class="mk-f"><label for="mk-vday">Jour</label><input class="mk-in" id="mk-vday" value="${esc(v.day || '')}" maxlength="12" placeholder="MONDAY"></div></div>
        <div class="mk-f"><label for="mk-vjob">Métier affiché (menu et écran de départ ; vide = celui du personnage)</label><input class="mk-in" id="mk-vjob" value="${esc(v.job || '')}" maxlength="28" placeholder="ROOFER, IMMIGRATION LAWYER…"></div>
        <div class="mk-f"><label>Le niveau</label><div class="mk-fields" id="mk-scenes"></div>
            <div class="mk-row" style="margin-top:8px;"><button class="mk-btn" data-add="run"><span class="material-icons">sports_martial_arts</span>Obstacle</button><button class="mk-btn" data-add="powerup"><span class="material-icons">star</span>Power-up Q</button><button class="mk-btn" data-add="combo"><span class="material-icons">paid</span>Combo</button></div></div>
        <div class="mk-row"><button class="mk-btn" id="mk-vstartgo"><span class="material-icons">restart_alt</span>Repartir du niveau de départ</button></div>
        <p class="mk-note">Un jeu de plateforme à nous (personnages, décor et sons originaux, jamais un jeu existant). Les obstacles sont les vrais défis du patron ; un obstacle « touché » lui fait perdre une vie (une blague, pas une statistique). Sons 8-bit et musique inclus dans l'export (MP4, ${Math.ceil(videoDuration(v))} s, image par image à 30 images/s).</p>`;
    wireStyle(f, v);
    f.querySelector('#mk-vfmt').onchange = (e) => { v.format = e.target.value; save(); videoEditor(); };
    f.querySelector('#mk-vtheme').onchange = (e) => { v.theme = e.target.value; save(); };
    f.querySelector('#mk-vworld').oninput = (e) => { v.world = e.target.value; save(); };
    f.querySelector('#mk-vday').oninput = (e) => { v.day = e.target.value.toUpperCase(); save(); };
    f.querySelector('#mk-vjob').oninput = (e) => { v.job = e.target.value.toUpperCase(); save(); };
    f.querySelector('#mk-vowner').onchange = (e) => {
        const old = v.owner || 'dave'; v.owner = e.target.value;
        for (const sc of v.scenes) for (const k of ['title', 'label']) if (sc[k]) sc[k] = sc[k].split(charName(old)).join(charName(v.owner));
        // the decor follows the new boss's trade
        const was = placesOf(old), now = placesOf(v.owner);
        for (const sc of v.scenes) if (sc.px !== 'select' && !now.includes(sc.place)) sc.place = now[Math.max(0, was.indexOf(sc.place)) % now.length];
        v.job = ''; const job = document.getElementById('mk-vjob'); if (job) job.value = '';
        save(); renderPixel();
    };
    f.querySelector('#mk-vstartgo').onclick = async () => {
        if (!(await erpConfirm('Remplacer le niveau par le niveau de départ ?'))) return;
        stopVoices(); Object.assign(v, starterPixel(state.current.lang, v.owner || 'dave')); state.t = 0; save(); videoEditor();
    };
    f.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
        const kind = b.dataset.add, at = Math.max(v.scenes.findIndex(x => x.px === 'start') + 1, v.scenes.length - (v.scenes[v.scenes.length - 1]?.px === 'goal' ? 1 : 0));
        const place = v.scenes[at - 1]?.place || placesOf(v.owner || 'dave')[0];
        v.scenes.splice(at, 0, kind === 'run' ? { px: 'run', place, title: '', label: '', enemy: 'phone', hit: false } : { px: kind, place, title: '' });
        save(); videoEditor(); seekTo(sceneStart(at) + 1);
        document.querySelector(`#mk-scenes [data-i="${at}"] [data-k=title]`)?.focus();
    });
    renderPixel();
}
function renderPixel() {
    const v = state.current.video, box = document.getElementById('mk-scenes'); if (!box) return;
    box.innerHTML = v.scenes.map((s, i) => {
        const mid = s.px !== 'start' && s.px !== 'goal', menu = s.px === 'select';
        const head = `<div class="mk-scene-h"><b style="flex:1; align-self:center;">${i}. ${PX_LABEL[s.px] || s.px}</b>
            <span class="mk-note" style="align-self:center;">${sceneSeconds(s).toFixed(1).replace('.', ',')} s</span>
            ${mid ? `<button data-act="up" title="Monter" aria-label="Monter"><span class="material-icons">arrow_upward</span></button>
            <button data-act="del" title="Supprimer" aria-label="Supprimer"><span class="material-icons">delete</span></button>` : ''}</div>`;
        const title = menu ? '<p class="mk-note">Les sept patrons défilent comme dans un jeu, le curseur s\'arrête sur le héros choisi plus haut, avec son nom et son métier.</p>' : `<div class="mk-f"><label>${s.px === 'start' ? 'Accroche (sous « MONDE 1-1 »)' : s.px === 'goal' ? 'Ce qu\'il faut retenir' : 'Texte en haut'}</label><textarea class="mk-in" data-k="title" rows="2">${esc(s.title || '')}</textarea></div>`;
        const extra = s.px === 'run' ? `<div class="mk-row"><div class="mk-f" style="flex:2;"><label>Nom de l'obstacle (au-dessus de lui)</label><input class="mk-in" data-k="label" value="${esc(s.label || '')}" maxlength="28"></div>
                <div class="mk-f"><label>Obstacle</label><select class="mk-in" data-k="enemy">${Object.entries(ENEMIES).map(([k, l]) => opt(k, l, s.enemy || 'phone')).join('')}</select></div></div>
                <label class="mk-ack"><input type="checkbox" data-k="hit" ${s.hit ? 'checked' : ''}><span>Le patron est touché (il perd une vie) ; sinon il saute par-dessus</span></label>`
            : s.px === 'goal' ? `<div class="mk-f"><label>Bandeau (marque, site)</label><input class="mk-in" data-k="chip" value="${esc(s.chip || '')}"></div>` : '';
        const own = placesOf(v.owner || 'dave'), list = [...own, ...Object.keys(PLACES).filter(k => !own.includes(k))];
        const where = menu ? '' : `<div class="mk-f"><label>Lieu</label><select class="mk-in" data-k="place">${list.map((k) => opt(k, PLACES[k] + (own.includes(k) ? '' : ' (hors métier)'), s.place || 'street')).join('')}</select></div>`;
        return `<div class="mk-scene on" data-i="${i}" style="${s.px === 'powerup' || s.px === 'combo' ? 'border-left:3px solid var(--gold,#dfa53a);' : s.px === 'run' ? 'border-left:3px solid #E63946;' : ''}">${head}${where}${title}${extra}</div>`;
    }).join('');
    box.querySelectorAll('.mk-scene').forEach(card => {
        const i = Number(card.dataset.i), s = v.scenes[i], menu = s.px === 'select';
        const focus = () => { if (!state.playing) state.t = sceneStart(i) + Math.min(sceneSeconds(s) - .1, s.px === 'select' ? 2.8 : s.px === 'goal' ? 2.6 : s.px === 'run' ? 1.4 : 1.6); };
        card.querySelectorAll('[data-k]').forEach(inp => {
            const k = inp.dataset.k;
            inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'checkbox' ? 'change' : 'input', () => {
                s[k] = inp.type === 'checkbox' ? inp.checked : inp.value; save();
                const seek = document.getElementById('mk-seek'); if (seek) seek.max = videoDuration(v);
                focus();
            });
            inp.addEventListener('focus', focus);
        });
        card.querySelector('[data-act=up]')?.addEventListener('click', () => { if (menu || i <= v.scenes.findIndex(x => x.px === 'start') + 1) return; [v.scenes[i - 1], v.scenes[i]] = [v.scenes[i], v.scenes[i - 1]]; save(); renderPixel(); });
        card.querySelector('[data-act=del]')?.addEventListener('click', () => { v.scenes.splice(i, 1); save(); videoEditor(); });
    });
}

// --- illustrated story (style 'tale') ---
const TALE_FOCUS = { person: 1.6, prop: 1.4, q: 1.6, end: 2.2 };
function taleFields(f, v) {
    const owners = [...TALE_OWNERS, ...(v.owner && !TALE_OWNERS.includes(v.owner) ? [v.owner] : [])];
    const stale = v.scenes.filter(staleVoice), issues = taleIssues(v);
    f.innerHTML = `${styleRow(v)}
        <div class="mk-f"><label for="mk-tscript">Votre script ou votre idée (français ou anglais) : l'IA le découpe en plans</label>
            <textarea class="mk-in" id="mk-tscript" rows="4" placeholder="Ex. : un plombier sous un évier rate l'appel d'une cliente dont le chauffe-eau fuit ; elle appelle un concurrent. Avec Q, elle a un rendez-vous pour le lendemain 8 h.">${esc(v.script || '')}</textarea>
            <div class="mk-row" style="margin-top:8px;"><button class="mk-btn primary" id="mk-twrite"><span class="material-icons">auto_awesome</span>Écrire les plans avec l'IA</button>
                <span class="mk-note" style="align-self:center;">Remplace les plans ci-dessous, puis fait les voix (quelques cents).</span></div></div>
        <div class="mk-row"><div class="mk-f" style="flex:2;"><label for="mk-vowner">Le patron</label><select class="mk-in" id="mk-vowner">${owners.map(id => opt(id, `${charName(id)} · ${FAMILY_LABEL[CAST[id]?.family] || ''}`, v.owner || 'dave')).join('')}</select></div>
            <div class="mk-f" style="flex:2;"><label for="mk-vsite">Site (plan de fin)</label><input class="mk-in" id="mk-vsite" value="${esc(v.site || 'solutionsquasar.ca')}" maxlength="26"></div></div>
        ${issues.length ? `<ul class="mk-errs">${issues.slice(0, 6).map(x => `<li><span class="material-icons">info</span>${esc(x)}</li>`).join('')}</ul>` : ''}
        <div class="mk-f"><label>Les plans</label><div class="mk-fields" id="mk-scenes"></div>
            <div class="mk-row" style="margin-top:8px;"><button class="mk-btn" data-add="person"><span class="material-icons">person</span>Personnage</button><button class="mk-btn" data-add="prop"><span class="material-icons">smartphone</span>Objet</button><button class="mk-btn" data-add="q"><span class="material-icons">smart_toy</span>Q répond</button></div></div>
        ${stale.length ? `<div class="mk-row"><button class="mk-btn primary" id="mk-voiceall"><span class="material-icons">record_voice_over</span>Faire la voix des plans modifiés (${stale.length})</button></div>` : ''}
        <p class="mk-note">Règle d'or : l'histoire se comprend sans le son (visage, geste, objet, titre court). Une phrase de Katie (anglais) par plan ; chaque plan dure le temps de sa phrase. Musique et bruitages inclus dans l'export (MP4 vertical, ${Math.ceil(videoDuration(v))} s, image par image à 30 images/s).</p>`;
    wireStyle(f, v);
    const script = f.querySelector('#mk-tscript');
    script.oninput = () => { v.script = script.value; persist(); };
    f.querySelector('#mk-voiceall')?.addEventListener('click', (e) => makeVoices(v.scenes.filter(staleVoice), e.currentTarget));
    f.querySelector('#mk-vsite').oninput = (e) => { v.site = e.target.value; save(); };
    f.querySelector('#mk-vowner').onchange = (e) => {
        const old = charName(v.owner || 'dave'); v.owner = e.target.value;
        for (const sc of v.scenes) for (const k of ['title', 'bubble', 'narration']) if (sc[k]) sc[k] = sc[k].split(old).join(charName(v.owner));
        save(); videoEditor();
    };
    f.querySelector('#mk-twrite').onclick = async (e) => {
        const btn = e.currentTarget, txt = script.value.trim();
        if (!txt) { toast('Écrivez d\'abord le script ou l\'idée.', 'error'); script.focus(); return; }
        if (!(await erpConfirm('Remplacer les plans actuels par ceux que l\'IA va écrire à partir de ce script ?'))) return;
        btn.disabled = true; btn.innerHTML = '<span class="material-icons rotating">autorenew</span>L\'IA découpe le script…';
        try {
            const r = await api('/tale', { method: 'POST', body: { script: txt, brand: state.brand, market: state.brand.market || 'ca' } });
            const it = r.item, c = state.current;
            stopVoices();
            Object.assign(v, it.video, { script: txt, site: v.site || it.video.site });
            c.lang = 'en';
            if (it.title) c.title = it.title;
            if (it.caption) c.caption = it.caption;
            if (it.hashtags?.length) c.hashtags = it.hashtags;
            c.cost = { usd: (c.cost?.usd || 0) + (r.cost?.usd || 0) };
            state.t = 0; state.sceneOpen = 0; save(); renderEditor();
            toast(`${v.scenes.length} plans écrits. Les voix suivent…`);
            await makeVoices(v.scenes.filter(staleVoice));
        } catch (err) { toast(`Script : ${err.message}`, 'error'); btn.disabled = false; btn.innerHTML = '<span class="material-icons">auto_awesome</span>Écrire les plans avec l\'IA'; }
    };
    f.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
        const st = b.dataset.add, at = Math.max(0, v.scenes.length - (v.scenes[v.scenes.length - 1]?.st === 'end' ? 1 : 0));
        const card = st === 'person' ? { st, who: 'owner', emotion: 'neutral', gesture: 'none', title: '', bubble: '', bg: 'sky', narration: '' }
            : st === 'prop' ? { st, prop: { kind: 'phone', state: 'ringing', text: '3' }, title: '', bubble: '', bg: 'sun', narration: '' }
            : { st, title: 'Q answers.', bubble: 'Hi! I can help.', bg: 'teal', narration: '' };
        v.scenes.splice(at, 0, card);
        state.sceneOpen = at; save(); videoEditor(); seekTo(sceneStart(at) + 1);
        document.querySelector(`#mk-scenes [data-i="${at}"] [data-k=title]`)?.focus();
    });
    renderTale();
}
function renderTale() {
    const v = state.current.video, box = document.getElementById('mk-scenes'); if (!box) return;
    box.innerHTML = v.scenes.map((s, i) => {
        const open = state.sceneOpen === i, last = s.st === 'end';
        const head = `<div class="mk-scene-h"><b style="flex:1; align-self:center;">${i + 1}. ${SHOT_LABEL[s.st] || s.st}</b>
            <span class="mk-note" style="align-self:center;">${sceneSeconds(s).toFixed(1).replace('.', ',')} s</span>
            ${last ? '' : `<button data-act="up" title="Monter" aria-label="Monter"><span class="material-icons">arrow_upward</span></button>
            <button data-act="del" title="Supprimer" aria-label="Supprimer"><span class="material-icons">delete</span></button>`}</div>`;
        const label = String(s.title || '').replace(/\n/g, ' ') || s.bubble || 'Modifier';
        if (!open) return `<div class="mk-scene" data-i="${i}">${head}<button class="mk-chip" data-act="open" style="align-self:flex-start;">${esc(label)}${staleVoice(s) ? ' · voix à faire' : ''}</button></div>`;
        const person = s.st === 'person', pr = s.prop || {};
        const who = person ? `<div class="mk-row"><div class="mk-f"><label>Qui</label><select class="mk-in" data-k="who">${Object.entries(WHO_LABEL).map(([k, l]) => opt(k, k === 'owner' || k === 'owner_off' ? `${l} (${charName(v.owner || 'dave')})` : l, s.who || 'owner')).join('')}</select></div>
                <div class="mk-f"><label>Émotion</label><select class="mk-in" data-k="emotion">${Object.entries(EMOTION_LABEL).map(([k, l]) => opt(k, l, s.emotion || 'neutral')).join('')}</select></div>
                <div class="mk-f"><label>Geste</label><select class="mk-in" data-k="gesture">${Object.entries(GESTURE_LABEL).map(([k, l]) => opt(k, l, s.gesture || 'none')).join('')}</select></div></div>`
            : last ? `<div class="mk-f"><label>Émotion du patron</label><select class="mk-in" data-k="emotion">${['relieved', 'happy', 'laugh'].map(k => opt(k, EMOTION_LABEL[k], s.emotion || 'relieved')).join('')}</select></div>` : '';
        const props = Object.entries(PROP_LABEL).filter(([k]) => s.st === 'person' || (s.st === 'prop' && k && k !== 'sun'));
        const prop = person || s.st === 'prop' ? `<div class="mk-row"><div class="mk-f"><label>Objet</label><select class="mk-in" data-p="kind">${props.map(([k, l]) => opt(k, l, pr.kind || '')).join('')}</select></div>
                ${pr.kind && pr.kind !== 'sun' && pr.kind !== 'leak' ? `<div class="mk-f"><label>${pr.kind === 'calendar' ? 'Heure ou jour' : pr.kind === 'phone' ? 'Appels manqués' : pr.kind === 'stars' ? 'Étoiles (1 à 5)' : 'Étiquette'}</label><input class="mk-in" data-p="text" value="${esc(pr.text || '')}" maxlength="10"></div>` : ''}
                ${pr.kind === 'phone' || pr.kind === 'calendar' ? `<div class="mk-f"><label>État</label><select class="mk-in" data-p="state">${opt('', 'Normal', pr.state || '')}${pr.kind === 'phone' ? opt('ringing', 'Sonne', pr.state || '') : ''}${opt('done', 'Coche verte', pr.state || '')}</select></div>` : ''}</div>
                ${person && pr.kind && pr.kind !== 'sun' ? `<label class="mk-ack"><input type="checkbox" data-p="big" ${pr.big ? 'checked' : ''}><span>Objet en grand (c'est lui, l'événement du plan)</span></label>` : ''}` : '';
        const words = `<div class="mk-row"><div class="mk-f"><label>Titre (1 ou 2 lignes courtes)</label><textarea class="mk-in" data-k="title" rows="2" maxlength="40">${esc(s.title || '')}</textarea></div>
                ${last ? '' : `<div class="mk-f"><label>${s.st === 'prop' ? 'Écriteau sous l\'objet' : 'Bulle (5 mots au plus)'}</label><input class="mk-in" data-k="bubble" value="${esc(s.bubble || '')}" maxlength="22"></div>`}</div>`;
        const look = `<div class="mk-row"><div class="mk-f"><label>Fond</label><select class="mk-in" data-k="bg">${Object.entries(BG_LABEL).map(([k, l]) => opt(k, l, s.bg || 'sky')).join('')}</select></div>
                ${s.st === 'person' || s.st === 'prop' ? `<label class="mk-ack" style="align-self:flex-end; padding-bottom:10px;"><input type="checkbox" data-k="accent" ${s.accent ? 'checked' : ''}><span>Bonne nouvelle (titre doré)</span></label>` : ''}</div>`;
        const voice = `<div class="mk-f"><label>Voix (une phrase en anglais, dite par Katie) ${s.audioPath && !staleVoice(s) ? `<small class="mk-note">· voix prête, ${Number(s.audioSec).toFixed(1).replace('.', ',')} s</small>` : s.narration ? '<small class="mk-note" style="color:#fbbf24;">· voix à faire</small>' : ''}</label>
                <textarea class="mk-in" data-k="narration" rows="2" maxlength="220">${esc(s.narration || '')}</textarea></div>`;
        return `<div class="mk-scene on" data-i="${i}" style="border-left:3px solid ${BG[s.bg] || BG.sky};">${head}${who}${prop}${words}${look}${voice}</div>`;
    }).join('');
    box.querySelectorAll('.mk-scene').forEach(card => {
        const i = Number(card.dataset.i), s = v.scenes[i];
        const focus = () => { if (!state.playing) state.t = sceneStart(i) + Math.min(sceneSeconds(s) - .1, TALE_FOCUS[s.st] || 1.6); };
        const changed = (redraw) => { save(); const seek = document.getElementById('mk-seek'); if (seek) seek.max = videoDuration(v); focus(); if (redraw) renderTale(); };
        card.querySelector('[data-act=open]')?.addEventListener('click', () => { state.sceneOpen = i; renderTale(); focus(); });
        card.querySelectorAll('[data-k]').forEach(inp => {
            const k = inp.dataset.k, sel = inp.tagName === 'SELECT' || inp.type === 'checkbox';
            inp.addEventListener(sel ? 'change' : 'input', () => {
                if (inp.type === 'checkbox') { if (inp.checked) s[k] = true; else delete s[k]; } else s[k] = inp.value;
                changed(false);
            });
            inp.addEventListener('focus', focus);
        });
        card.querySelectorAll('[data-p]').forEach(inp => {
            const k = inp.dataset.p, sel = inp.tagName === 'SELECT' || inp.type === 'checkbox';
            inp.addEventListener(sel ? 'change' : 'input', () => {
                const p = s.prop || (s.prop = { kind: '' });
                if (k === 'big') { if (inp.checked) p.big = true; else delete p.big; }
                else p[k] = inp.value;
                if (!p.kind) delete s.prop;
                changed(k === 'kind');
            });
            inp.addEventListener('focus', focus);
        });
        card.querySelector('[data-act=up]')?.addEventListener('click', () => { if (i < 1) return; [v.scenes[i - 1], v.scenes[i]] = [v.scenes[i], v.scenes[i - 1]]; state.sceneOpen = i - 1; save(); renderTale(); });
        card.querySelector('[data-act=del]')?.addEventListener('click', () => { v.scenes.splice(i, 1); state.sceneOpen = Math.max(0, i - 1); save(); videoEditor(); });
    });
}

const FAMILY_LABEL = { contractors: 'contracteurs', legal: 'avocats', aesthetics: 'med spa, esthétique', realestate: 'immobilier', mortgage: 'hypothèques', dental: 'dentistes', finance: 'comptables, CPA', care: 'soins (retiré)', food: 'restauration (retiré)', industry: 'garages (retiré)', funeral: 'funéraire (retiré)' };
const charName = (id) => CAST[id]?.name || id;
function cartoonFields(f, v) {
    const stale = v.scenes.filter(staleVoice).length;
    f.innerHTML = `${styleRow(v)}
        <div class="mk-row"><div class="mk-f"><label for="mk-vfmt">Format</label><select class="mk-in" id="mk-vfmt">${opt('vertical', 'Vertical 9:16 (Reels, TikTok)', v.format)}${opt('square', 'Carré 1:1', v.format)}</select></div>
            <div class="mk-f"><label for="mk-vtheme">Look</label><select class="mk-in" id="mk-vtheme">${opt('light', 'Clair', v.theme)}${opt('gold', 'Noir et or', v.theme)}</select></div></div>
        <div class="mk-f"><label for="mk-vowner">Le patron (un par famille de métiers)</label><select class="mk-in" id="mk-vowner">${[...OWNERS, ...(v.owner && !OWNERS.includes(v.owner) ? [v.owner] : [])].map(id => opt(id, `${charName(id)} · ${FAMILY_LABEL[CAST[id]?.family] || ''}`, v.owner || 'dave')).join('')}</select></div>
        <div class="mk-f"><label>Scènes</label><div class="mk-fields" id="mk-scenes"></div>
            <div class="mk-row" style="margin-top:8px;"><select class="mk-in" id="mk-addtype">${Object.entries(BEAT_LABEL).map(([k, l]) => opt(k, l, 'talk')).join('')}</select><button class="mk-btn" id="mk-add"><span class="material-icons">add</span>Ajouter une scène</button></div></div>
        <p class="mk-note">Tout est en anglais : chaque personnage a sa propre voix, les bruitages et la musique sont ajoutés tout seuls et inclus dans l'export (${Math.ceil(videoDuration(v))} s, MP4 image par image à 30 images/s). Le haut et le bas de l'image restent libres pour Reels.</p>
        ${stale ? `<div class="mk-row"><button class="mk-btn primary" id="mk-voiceall"><span class="material-icons">record_voice_over</span>Faire les voix des répliques (${stale})</button></div>` : ''}`;
    f.querySelector('#mk-voiceall')?.addEventListener('click', (e) => makeVoices(v.scenes.filter(staleVoice), e.currentTarget));
    wireStyle(f, v);
    f.querySelector('#mk-vfmt').onchange = (e) => { v.format = e.target.value; save(); videoEditor(); };
    f.querySelector('#mk-vtheme').onchange = (e) => { v.theme = e.target.value; save(); };
    f.querySelector('#mk-vowner').onchange = (e) => {
        const old = v.owner || 'dave'; v.owner = e.target.value;
        for (const sc of v.scenes) { if (sc.speaker === old) sc.speaker = v.owner; (sc.cast || []).forEach(c => { if (c.id === old) c.id = v.owner; }); for (const k of ['title', 'chip', 'narration']) if (sc[k]) sc[k] = sc[k].split(charName(old)).join(charName(v.owner)); }
        save(); videoEditor();
    };
    f.querySelector('#mk-add').onclick = () => {
        const beat = f.querySelector('#mk-addtype').value;
        const at = Math.max(0, v.scenes.length - (v.scenes[v.scenes.length - 1]?.beat === 'payoff' ? 1 : 0));
        v.scenes.splice(at, 0, blankBeat(beat, v.owner || 'dave'));
        state.sceneOpen = at; save(); videoEditor(); seekTo(sceneStart(at) + .01);
    };
    renderBeats();
}
const MOOD_FR = { happy: 'content', worried: 'inquiet', stressed: 'stressé', surprised: 'surpris', shocked: 'choqué', relieved: 'soulagé', chill: 'relax', sleep: 'dort', focused: 'concentré', proud: 'fier', cool: 'héros', calm: 'calme', ringing: 'sonne', sad: 'triste', ko: 'K.-O.', love: 'amoureux' };
const POSE_FR = { idle: 'debout', wave: 'salue', panic: 'panique', point: 'montre', cheer: 'bras en l\'air', phone: 'au téléphone', juggle: 'jongle', facepalm: 'découragé', hold: 'tient son objet' };
const BEAT_TEXTS = {
    hook: [['burst', 'Cri à l\'écran (ex. RING RING RING!)']],
    chaos: [['title', 'Titre'], ['sub', 'Petit texte au-dessus (ex. 6:07 p.m.)'], ['chip', 'Bandeau'], ['burst', 'Cri (ex. RING!)']],
    fail: [['title', 'Titre'], ['value', 'Compteur (facultatif, ex. 99+)'], ['burst', 'Cri (ex. NOOO!)']],
    rescue: [['title', 'Titre'], ['sub', 'Petit texte au-dessus']],
    magic: [['title', 'Titre'], ['chip', 'Bandeau'], ['burst', 'Réaction du patron (bulle)']],
    payoff: [['title', 'Titre'], ['chip', 'Bandeau de fin (marque, site)']],
    talk: [['title', 'Titre (facultatif)'], ['chip', 'Bandeau (facultatif)']],
    realcall: [['title', 'Titre'], ['sub', 'Petit texte (ex. Real call · shared with permission)']]
};
function renderBeats() {
    const v = state.current.video, box = document.getElementById('mk-scenes'); if (!box) return;
    const owner = v.owner || 'dave', people = [owner, 'q', 'ringo', ...OWNERS.filter(x => x !== owner)];
    box.innerHTML = v.scenes.map((s, i) => {
        const open = state.sceneOpen === i;
        const head = `<div class="mk-scene-h"><select class="mk-in" data-k="beat" aria-label="Type de scène">${Object.entries(BEAT_LABEL).map(([k, l]) => opt(k, `${i + 1}. ${l}`, s.beat)).join('')}</select>
            <input class="mk-in" type="number" min="1" max="12" step="0.5" data-k="seconds" value="${esc(sceneSeconds(s).toFixed(1))}" aria-label="Durée en secondes" title="Durée (au moins le temps de la réplique)">
            <button data-act="up" title="Monter" aria-label="Monter"><span class="material-icons">arrow_upward</span></button>
            <button data-act="del" title="Supprimer" aria-label="Supprimer"><span class="material-icons">delete</span></button></div>`;
        if (!open) return `<div class="mk-scene" data-i="${i}">${head}<button class="mk-chip" data-act="open" style="align-self:flex-start;">${esc(s.narration ? `${charName(s.speaker || 'q')} : « ${s.narration.slice(0, 40)} »` : s.title || s.burst || 'Modifier')}${staleVoice(s) ? ' · voix à faire' : ''}</button></div>`;
        const texts = (BEAT_TEXTS[s.beat] || []).map(([k, label]) => `<div class="mk-f"><label>${label}</label>${k === 'title' ? `<textarea class="mk-in" data-k="title" rows="2">${esc(s.title || '')}</textarea>` : `<input class="mk-in" data-k="${k}" value="${esc(s[k] || '')}">`}</div>`).join('');
        const cast = s.beat === 'talk' ? `<div class="mk-f"><label>Personnages (3 au plus)</label>${[0, 1, 2].map(j => { const c = (s.cast || [])[j] || {}; const moods = CAST[c.id]?.moods || [], poses = CAST[c.id]?.poses || []; return `<div class="mk-row" data-cast="${j}">
                <select class="mk-in" data-c="id"><option value="">—</option>${people.map(id => opt(id, charName(id), c.id)).join('')}</select>
                <select class="mk-in" data-c="mood" ${c.id ? '' : 'disabled'}>${moods.map(m => opt(m, MOOD_FR[m] || m, c.mood)).join('')}</select>
                <select class="mk-in" data-c="pose" ${c.id ? '' : 'disabled'}>${poses.map(p => opt(p, POSE_FR[p] || p, c.pose)).join('')}</select></div>`; }).join('')}</div>` : '';
        const call = s.beat === 'realcall' ? `<div class="mk-f"><label>Enregistrement de l'appel ${s.callPath ? `<small class="mk-note">· ${Number(s.callSec).toFixed(1).replace('.', ',')} s</small>` : ''}</label>
                <label class="mk-ack"><input type="checkbox" data-act="callok" ${s.callOk ? 'checked' : ''}><span>J'ai le droit de diffuser cet appel (accord de la personne, aucun nom, numéro ni renseignement personnel audible).</span></label>
                <input type="file" accept="audio/*" class="mk-in" data-act="callfile" ${s.callOk ? '' : 'disabled'}></div>
            <div class="mk-f"><label>Ce qui est dit (une ligne par réplique, ex. « Q: Thanks for calling! »)</label><textarea class="mk-in" data-k="items" rows="4">${esc((s.items || []).join('\n'))}</textarea></div>` : '';
        const line = s.beat === 'realcall' ? '' : `<div class="mk-row"><div class="mk-f"><label>Qui parle</label><select class="mk-in" data-k="speaker"><option value="">Personne</option>${people.map(id => opt(id, charName(id), s.speaker)).join('')}</select></div></div>
            <div class="mk-f"><label>Réplique (anglais, dite avec la voix du personnage) ${s.audioPath && !staleVoice(s) ? `<small class="mk-note">· voix prête, ${Number(s.audioSec).toFixed(1).replace('.', ',')} s</small>` : s.narration ? '<small class="mk-note" style="color:#fbbf24;">· voix à faire</small>' : ''}</label>
                <textarea class="mk-in" data-k="narration" rows="2">${esc(s.narration || '')}</textarea></div>
            <div class="mk-row"><button class="mk-btn" data-act="voice" ${s.narration && s.speaker ? '' : 'disabled'}><span class="material-icons">record_voice_over</span>${s.audioPath ? 'Refaire la voix' : 'Créer la voix'}</button>
                ${s.audioPath ? '<button class="mk-btn" data-act="listen"><span class="material-icons">play_arrow</span>Écouter</button>' : ''}</div>`;
        return `<div class="mk-scene on" data-i="${i}">${head}${texts}${cast}${call}${line}</div>`;
    }).join('');
    box.querySelectorAll('.mk-scene').forEach(card => {
        const i = Number(card.dataset.i), s = v.scenes[i];
        const focus = () => { if (!state.playing && (state.t < sceneStart(i) || state.t >= sceneStart(i + 1))) state.t = sceneStart(i) + Math.min(1.6, sceneSeconds(s) - .2); };
        card.querySelectorAll('[data-k]').forEach(inp => {
            const k = inp.dataset.k;
            inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
                if (k === 'items') s.items = inp.value.split('\n').map(x => x.trim()).filter(Boolean);
                else if (k === 'seconds') s.seconds = Math.min(12, Math.max(1, Number(inp.value) || 3));
                else if (k === 'beat') { const fresh = blankBeat(inp.value, v.owner || 'dave'); Object.assign(s, { ...fresh, title: s.title || fresh.title, narration: s.narration || fresh.narration, speaker: s.speaker || fresh.speaker, beat: inp.value }); }
                else s[k] = inp.value;
                save();
                const seek = document.getElementById('mk-seek'); if (seek) seek.max = videoDuration(v);
                if (k === 'beat' || k === 'speaker') renderBeats();
                focus();
            });
            inp.addEventListener('focus', focus);
        });
        card.querySelectorAll('[data-cast]').forEach(row => {
            const j = Number(row.dataset.cast);
            row.querySelectorAll('[data-c]').forEach(sel => sel.addEventListener('change', () => {
                s.cast = (s.cast || []).slice(0, 3);
                const c = s.cast[j] || {}; c[sel.dataset.c] = sel.value;
                if (sel.dataset.c === 'id') { if (!sel.value) { s.cast.splice(j, 1); } else { c.mood = CAST[sel.value].moods[0]; c.pose = 'idle'; s.cast[j] = c; } }
                s.cast = s.cast.filter(x => x && x.id);
                save(); renderBeats(); focus();
            }));
        });
        card.querySelector('[data-act=open]')?.addEventListener('click', () => { state.sceneOpen = i; renderBeats(); seekTo(sceneStart(i) + Math.min(1.6, sceneSeconds(s) - .2)); });
        card.querySelector('[data-act=voice]')?.addEventListener('click', (e) => makeVoices([s], e.currentTarget));
        card.querySelector('[data-act=listen]')?.addEventListener('click', async () => { stopVoices(); const b = await audioFor(s.audioPath); if (!b) return toast('Son introuvable.', 'error'); const ctx = audioCtx(); await ctx.resume().catch(() => { }); const src = ctx.createBufferSource(); src.buffer = b; src.connect(speaker()); src.start(); voices.push(src); });
        card.querySelector('[data-act=callok]')?.addEventListener('change', (e) => { s.callOk = e.target.checked; save(); renderBeats(); });
        card.querySelector('[data-act=callfile]')?.addEventListener('change', (e) => uploadCall(s, e.target));
        card.querySelector('[data-act=up]').onclick = () => { if (i === 0) return; [v.scenes[i - 1], v.scenes[i]] = [v.scenes[i], v.scenes[i - 1]]; state.sceneOpen = i - 1; save(); renderBeats(); };
        card.querySelector('[data-act=del]').onclick = () => { if (v.scenes.length <= 1) return; v.scenes.splice(i, 1); state.sceneOpen = Math.max(0, i - 1); save(); videoEditor(); };
    });
}
/** A real call recording: kept in Storage (POST /upload-audio), its waveform drawn from the file itself. */
async function uploadCall(s, input) {
    const file = input.files?.[0]; if (!file) return;
    if (file.size > 8 * 1024 * 1024) return toast('Fichier trop lourd (8 Mo au plus) : coupez l\'appel au passage utile.', 'error');
    input.disabled = true;
    try {
        const raw = await file.arrayBuffer();
        const buf = await audioCtx().decodeAudioData(raw.slice(0));
        if (buf.duration > 120) throw new Error('Appel trop long (2 min au plus) : gardez le passage utile.');
        const ch = buf.getChannelData(0), n = 48, step = Math.floor(ch.length / n), peaks = [];
        for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step; j += 32) m = Math.max(m, Math.abs(ch[j] || 0)); peaks.push(m); }
        const top = Math.max(...peaks, .01);
        const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
        const r = await api('/upload-audio', { method: 'POST', body: { dataUrl } });
        buffers.set(r.path, Promise.resolve(buf));
        Object.assign(s, { callPath: r.path, callSec: Math.round(buf.duration * 100) / 100, callPeaks: peaks.map(p => Math.round(p / top * 100) / 100) });
        save(); videoEditor(); toast('Enregistrement ajouté.');
    } catch (e) { toast(e.message || 'Fichier audio illisible.', 'error'); input.disabled = false; }
}

const sceneStart = (i) => state.current.video.scenes.slice(0, i).reduce((s, x) => s + sceneSeconds(x), 0);
function seekTo(t) { state.t = t; state.playing = false; stopVoices(); const p = document.getElementById('mk-play'); if (p) p.innerHTML = '<span class="material-icons">play_arrow</span>'; }

function renderScenes() {
    const v = state.current.video, box = document.getElementById('mk-scenes'); if (!box) return;
    box.innerHTML = v.scenes.map((s, i) => `<div class="mk-scene ${state.sceneOpen === i ? 'on' : ''}" data-i="${i}">
        <div class="mk-scene-h"><select class="mk-in" data-k="type" aria-label="Type de scène">${Object.entries(SCENE_LABEL).map(([k, l]) => opt(k, `${i + 1}. ${l}`, s.type)).join('')}</select>
            <input class="mk-in" type="number" min="1.5" max="${s.narration ? 30 : 8}" step="0.5" data-k="seconds" value="${esc(s.audioSec ? sceneSeconds(s).toFixed(1) : s.seconds)}" aria-label="Durée en secondes" title="${s.audioSec ? 'Durée de la voix' : 'Secondes'}" ${s.audioSec ? 'disabled' : ''}>
            <button data-act="up" title="Monter" aria-label="Monter"><span class="material-icons">arrow_upward</span></button>
            <button data-act="del" title="Supprimer" aria-label="Supprimer"><span class="material-icons">delete</span></button></div>
        ${state.sceneOpen === i ? (SCENE_FIELDS[s.type] || []).map(([k, label]) => `<div class="mk-f"><label>${label}</label>${k === 'items'
            ? `<textarea class="mk-in" data-k="items" rows="3">${esc((s.items || []).join('\n'))}</textarea>`
            : `<input class="mk-in" data-k="${k}" value="${esc(s[k])}">`}</div>`).join('') + `<div class="mk-f"><label>Illustration animée</label><select class="mk-in" data-k="art">${opt('', 'Aucune', s.art || '')}${Object.entries(ART).map(([k, l]) => opt(k, l, s.art || '')).join('')}</select></div>` + (isNarrated(v) ? `
            <div class="mk-f"><label>Voix off (ce qui est dit) ${s.audioPath && !staleVoice(s) ? `<small class="mk-note">· voix prête, ${Number(s.audioSec).toFixed(1).replace('.', ',')} s</small>` : s.narration ? '<small class="mk-note" style="color:#fbbf24;">· voix à refaire</small>' : ''}</label>
                <textarea class="mk-in" data-k="narration" rows="3">${esc(s.narration || '')}</textarea></div>
            <div class="mk-row"><button class="mk-btn" data-act="voice" ${s.narration ? '' : 'disabled'}><span class="material-icons">record_voice_over</span>${s.audioPath ? 'Refaire la voix' : 'Créer la voix'}</button>
                ${s.audioPath ? '<button class="mk-btn" data-act="listen"><span class="material-icons">play_arrow</span>Écouter</button>' : ''}</div>
            <div class="mk-f"><label>Image de la scène (IA, facultatif)</label><input class="mk-in" data-k="imagePrompt" value="${esc(s.imagePrompt || '')}" placeholder="Ex. : a plumber's van at night in the rain, cinematic"></div>
            <div class="mk-row"><button class="mk-btn" data-act="img" ${s.imagePrompt ? '' : 'disabled'}><span class="material-icons">image</span>${s.imagePath ? 'Nouvelle image' : 'Créer l\'image'}</button>
                ${s.imagePath ? '<button class="mk-btn" data-act="noimg"><span class="material-icons">hide_image</span>Retirer</button>' : ''}</div>` : '') : `<button class="mk-chip" data-act="open" style="align-self:flex-start;">${s.art && ART[s.art] ? '<span class="material-icons" style="font-size:16px;vertical-align:-3px;margin-right:4px;">image</span>' : ''}${esc(s.title || s.value || 'Modifier')}${s.narration && staleVoice(s) ? ' · voix à refaire' : ''}</button>`}
    </div>`).join('');
    box.querySelectorAll('.mk-scene').forEach(card => {
        const i = Number(card.dataset.i), s = v.scenes[i];
        card.querySelectorAll('[data-k]').forEach(inp => {
            const k = inp.dataset.k;
            const apply = () => {
                if (k === 'items') s.items = inp.value.split('\n').map(x => x.trim()).filter(Boolean);
                else if (k === 'seconds') s.seconds = Math.min(8, Math.max(1.5, Number(inp.value) || 3));
                else s[k] = inp.value;
                save();
                if (k === 'type' || k === 'seconds') { const r = videoDuration(v), seek = document.getElementById('mk-seek'); if (seek) seek.max = r; }
                if (k === 'type') { state.sceneOpen = i; renderScenes(); }
                if (!state.playing && (state.t < sceneStart(i) || state.t >= sceneStart(i + 1))) state.t = sceneStart(i) + 1.2;
            };
            inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', apply);
            inp.addEventListener('focus', () => { if (!state.playing && (state.t < sceneStart(i) || state.t >= sceneStart(i + 1))) state.t = sceneStart(i) + 1.2; });
        });
        card.querySelector('[data-act=open]')?.addEventListener('click', () => { state.sceneOpen = i; renderScenes(); seekTo(sceneStart(i) + 1.2); });
        card.querySelector('[data-act=voice]')?.addEventListener('click', (e) => makeVoices([s], e.currentTarget));
        card.querySelector('[data-act=listen]')?.addEventListener('click', async () => { stopVoices(); const b = await audioFor(s.audioPath); if (!b) return toast('Son introuvable.', 'error'); const ctx = audioCtx(); await ctx.resume().catch(() => { }); const src = ctx.createBufferSource(); src.buffer = b; src.connect(speaker()); src.start(); voices.push(src); });
        card.querySelector('[data-act=img]')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget; btn.disabled = true; btn.innerHTML = '<span class="material-icons rotating">autorenew</span>Image…';
            try {
                const r = await api('/image', { method: 'POST', body: { prompt: s.imagePrompt, format: 'portrait' } });
                const img = await loadImg(r.dataUrl); images.set(r.path, Promise.resolve(img)); readyImg.set(r.path, img);
                s.imagePath = r.path; state.current.cost = { usd: (state.current.cost?.usd || 0) + (r.cost?.usd || 0) }; save(); renderScenes(); actions();
            } catch (err2) { toast(err2.message, 'error'); btn.disabled = false; }
        });
        card.querySelector('[data-act=noimg]')?.addEventListener('click', () => { s.imagePath = ''; save(); renderScenes(); });
        card.querySelector('[data-act=up]').onclick = () => { if (i === 0) return; [v.scenes[i - 1], v.scenes[i]] = [v.scenes[i], v.scenes[i - 1]]; state.sceneOpen = i - 1; save(); renderScenes(); };
        card.querySelector('[data-act=del]').onclick = () => { if (v.scenes.length <= 1) return; v.scenes.splice(i, 1); state.sceneOpen = Math.max(0, i - 1); save(); videoEditor(); };
    });
}

/** (Re)makes the voice of the given scenes (POST /voice, one call per scene, a few seconds each). */
async function makeVoices(list, btn) {
    if (!list.length) return;
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="material-icons rotating">autorenew</span>Voix…'; }
    stopVoices();
    let usd = 0, fails = 0;
    await Promise.all(list.map(async sc => {
        try {
            const r = await api('/voice', { method: 'POST', body: { text: sc.narration, speaker: sc.beat ? (sc.speaker || '') : '' } });
            Object.assign(sc, { audioPath: r.path, audioSec: r.sec, audioText: sc.narration }); usd += r.cost?.usd || 0;
            if (sc.beat) sc.audioSpeaker = sc.speaker || '';
        } catch (e) { fails++; toast(`Voix : ${e.message}`, 'error'); }
    }));
    state.current.cost = { usd: (state.current.cost?.usd || 0) + usd };
    save(); videoEditor(); actions();
    if (!fails) toast(list.length > 1 ? `${list.length} voix refaites.` : 'Voix prête.');
}

function loop() {
    const cv = document.getElementById('mk-cv'); if (!cv || state.current.kind !== 'video') return;
    const ctx = cv.getContext('2d');
    let last = performance.now();
    const tick = (now) => {
        if (!document.body.contains(cv)) return;
        const v = state.current.video, total = videoDuration(v);
        if (state.playing && !state.recording) { state.t += (now - last) / 1000; if (state.t > total + .6) { state.t = 0; if (isNarrated(v)) playVoices(v, 0); } }
        last = now;
        if (!state.recording) {
            drawVideo(ctx, v, Math.min(state.t, total - .001), { brand: state.brand, image: imgSync, lang: state.current.lang });
            if (state.safe) drawSafeZones(ctx, cv.width, cv.height);
            const seek = document.getElementById('mk-seek'), time = document.getElementById('mk-time');
            if (seek && state.playing) seek.value = Math.min(state.t, total);
            if (time) time.textContent = `${Math.min(state.t, total).toFixed(1).replace('.', ',')} / ${total.toFixed(1).replace('.', ',')} s`;
        }
        state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
}

function pickMime(audio = false) {
    const list = [...(audio ? ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'] : []),
        'video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    return list.find(m => window.MediaRecorder?.isTypeSupported?.(m)) || '';
}

async function exportVideo() {
    if (state.recording) return;
    const cv = document.getElementById('mk-cv');
    if (!cv?.captureStream || !window.MediaRecorder) return toast('Ce navigateur ne peut pas enregistrer de vidéo (essayez Chrome ou Edge).', 'error');
    const v = state.current.video, total = videoDuration(v), narrated = isNarrated(v), mime = pickMime(narrated);
    if (narrated && v.scenes.some(staleVoice)) return toast('Des scènes n\'ont pas encore leur voix : cliquez « Refaire la voix » avant d\'exporter.', 'error');
    if (isCartoon(v)) await document.fonts.load('700 40px Fredoka').catch(() => { });
    if (isPixel(v)) await document.fonts.load(`20px ${PFONT}`).catch(() => { });
    if (isTale(v)) await document.fonts.load('700 40px Fredoka').catch(() => { });
    const ctx = cv.getContext('2d');
    state.playing = false; stopVoices();
    state.recording = true; actions();
    const dest = narrated ? audioCtx().createMediaStreamDestination() : null;
    if (narrated) { await audioCtx().resume().catch(() => { }); await loadVoices(v); }
    await Promise.all(v.scenes.filter(x => x.imagePath).map(x => imageFor(x.imagePath).then(i => { if (i) readyImg.set(x.imagePath, i); })));
    const bar = document.getElementById('mk-recbar'); bar.hidden = false; const fill = bar.firstElementChild;
    // 1) frame-exact: every frame drawn at t = i / 30 and encoded (smooth, faster than real time)
    try {
        const audio = narrated ? await renderSoundtrack(v, total + .25) : null;
        const blob = await encodeMp4({
            W: cv.width, H: cv.height, fps: 30, seconds: total + .25, audio,
            draw: (c, t) => { const cx = c.getContext('2d'); drawVideo(cx, v, Math.min(t, total - .001), { brand: state.brand, image: imgSync, lang: state.current.lang }); ctx.drawImage(c, 0, 0); },
            progress: (k) => { fill.style.width = `${Math.round(k * 100)}%`; }
        });
        state.recording = false; bar.hidden = true; fill.style.width = '0';
        downloadBlob(blob, `${slug(state.current.title)}.mp4`);
        toast('Vidéo MP4 téléchargée (30 images/s).'); state.t = 0; actions();
        return;
    } catch (e) {
        if (!e?.unsupported) { state.recording = false; bar.hidden = true; fill.style.width = '0'; actions(); return toast(`Export impossible : ${e?.message || e}`, 'error'); }
    }
    // 2) older browsers: record the canvas in real time
    const canvasStream = cv.captureStream(30);
    const stream = dest ? new MediaStream([...canvasStream.getVideoTracks(), ...dest.stream.getAudioTracks()]) : canvasStream;
    const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: v.format === 'horizontal' ? 12e6 : 10e6 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    const done = new Promise(res => { rec.onstop = res; });
    drawVideo(ctx, v, 0, { brand: state.brand, image: imgSync, lang: state.current.lang });
    rec.start(250);
    if (dest) playVoices(v, 0, dest);
    const t0 = performance.now();
    await new Promise(res => {
        const step = () => {
            const t = (performance.now() - t0) / 1000;
            drawVideo(ctx, v, Math.min(t, total - .001), { brand: state.brand, image: imgSync, lang: state.current.lang });
            fill.style.width = `${Math.min(100, t / total * 100)}%`;
            if (t < total + .25) requestAnimationFrame(step); else res();
        };
        requestAnimationFrame(step);
    });
    rec.stop(); await done;
    stopVoices(); canvasStream.getTracks().forEach(t => t.stop());
    state.recording = false; bar.hidden = true; fill.style.width = '0';
    const type = rec.mimeType || mime || 'video/webm';
    downloadBlob(new Blob(chunks, { type }), `${slug(state.current.title)}.${/mp4/.test(type) ? 'mp4' : 'webm'}`);
    if (!/mp4/.test(type)) toast('Vidéo WebM téléchargée. Instagram et TikTok l\'acceptent via CapCut ; Chrome récent exporte directement en MP4.');
    else toast('Vidéo MP4 téléchargée.');
    state.t = 0; actions();
}

// --- post ---
function postEditor() {
    const p = state.current.post;
    document.getElementById('mk-stage').innerHTML = `<div class="mk-post" id="mk-postprev"></div>`;
    const f = document.getElementById('mk-fields');
    f.innerHTML = `<div class="mk-f"><label for="mk-plat">Réseau</label><select class="mk-in" id="mk-plat">${['facebook', 'instagram', 'linkedin', 'tiktok', 'google'].map(k => opt(k, k === 'google' ? 'Fiche Google' : k[0].toUpperCase() + k.slice(1), p.platform)).join('')}</select></div>
        <div class="mk-f"><label for="mk-ptext">Texte</label><textarea class="mk-in" id="mk-ptext" rows="12">${esc(p.text)}</textarea></div>`;
    const prev = () => { document.getElementById('mk-postprev').textContent = [p.text || 'Écrivez ou demandez une publication à l\'assistant.', (state.current.hashtags || []).map(h => '#' + h).join(' ')].filter(Boolean).join('\n\n'); };
    f.querySelector('#mk-plat').onchange = (e) => { p.platform = e.target.value; save(); };
    f.querySelector('#mk-ptext').oninput = (e) => { p.text = e.target.value; save(); prev(); };
    prev();
}

// ---------- library ----------
async function saveToLibrary({ quiet = false } = {}) {
    const c = state.current;
    try {
        const was = c.libId ? c.status : null;
        const r = await api('/items', { method: 'POST', body: { id: c.libId, kind: c.kind, title: c.title, spec: specOf(c), lang: c.lang, market: state.brand.market, brand: { name: state.brand.name, accent: state.brand.accent }, cost: c.cost } });
        c.libId = r.id; c.status = r.status; c.guard = r.guard; state.lib = null; persist();
        actions(); renderGuard(); updateBadge();
        if (!quiet) toast((was === 'approved' || was === 'rejected') && r.status === 'draft' ? 'Modifié : le contenu repasse en brouillon et devra être réapprouvé.' : 'Enregistré dans la bibliothèque.');
        return true;
    } catch (e) { toast(`Enregistrement : ${e.message}`, 'error'); return false; }
}
function updateBadge() { const el = document.getElementById('mk-stbadge'); if (el) el.innerHTML = state.current?.libId ? badge(state.current.status || 'draft') : ''; }

async function sendToReview() {
    if (!(await saveToLibrary({ quiet: true }))) return;
    const c = state.current;
    try {
        await api(`/items/${encodeURIComponent(c.libId)}/status`, { method: 'POST', body: { status: 'review' } });
        c.status = 'review'; state.lib = null; persist(); actions(); updateBadge();
        toast('Envoyé en revue : à approuver dans la Bibliothèque.');
    } catch (e) { toast(e.message, 'error'); }
}

async function ensureLib(force = false) {
    if (force || !state.lib) state.lib = (await api('/items')).items || [];
    return state.lib;
}
const openInStudio = (it) => {
    if (it.market) state.brand.market = it.market;
    if (it.brand?.name) { state.brand.name = it.brand.name; if (it.brand.accent) state.brand.accent = it.brand.accent; }
    openItem({ libId: it.id, status: it.status, guard: it.guard, cost: it.cost, lang: it.lang, kind: it.kind, title: it.title, caption: it.spec?.caption || '', hashtags: it.spec?.hashtags || [], meme: it.spec?.meme, video: it.spec?.video, post: it.spec?.post });
};

/** Draws the first frame of a content in a canvas of size×size (letterboxed). */
async function drawThumb(cv, it, size = 540) {
    const off = document.createElement('canvas');
    if (it.kind === 'meme') {
        const { W, H } = memeSize(it.spec?.meme); off.width = W; off.height = H;
        const img = it.spec?.meme?.imagePath ? await imageFor(it.spec.meme.imagePath) : null;
        drawMeme(off.getContext('2d'), it.spec?.meme || {}, { brand: { ...state.brand, ...(it.brand || {}) }, image: img });
    } else {
        const { W, H } = videoSize(it.spec?.video); off.width = W; off.height = H;
        const s0 = it.spec?.video?.scenes?.[0];
        if (s0?.imagePath) await imageFor(s0.imagePath).then(i => { if (i) readyImg.set(s0.imagePath, i); });
        drawVideo(off.getContext('2d'), it.spec?.video || {}, Math.min(2, sceneSeconds(s0 || {})) - .2, { brand: { ...state.brand, ...(it.brand || {}) }, image: imgSync, lang: it.lang });
    }
    cv.width = size; cv.height = size;
    const g = cv.getContext('2d'), k = Math.min(size / off.width, size / off.height);
    g.fillStyle = '#0b0c0f'; g.fillRect(0, 0, size, size);
    g.drawImage(off, (size - off.width * k) / 2, (size - off.height * k) / 2, off.width * k, off.height * k);
}
const textOf = (it) => [it.kind === 'post' ? it.spec?.post?.text : it.spec?.caption, (it.spec?.hashtags || []).map(h => '#' + h).join(' ')].filter(Boolean).join('\n\n');
const fmtDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-CA', { weekday: 'short', day: 'numeric', month: 'short' });

async function setStatus(it, status, extra = {}) {
    try {
        await api(`/items/${encodeURIComponent(it.id)}/status`, { method: 'POST', body: { status, ...extra } });
        if (state.current?.libId === it.id) { state.current.status = status; persist(); }
        await ensureLib(true);
        toast({ review: 'Envoyé en revue.', approved: 'Approuvé.', rejected: 'Rejeté.', published: 'Marqué publié.', draft: 'Remis en brouillon.' }[status] || 'Fait.');
        render();
    } catch (e) { toast(e.message, 'error'); }
}
async function setSchedule(it, schedule) {
    try {
        await api(`/items/${encodeURIComponent(it.id)}/schedule`, { method: 'POST', body: { schedule } });
        await ensureLib(true);
        toast(schedule ? `Planifié : ${fmtDate(schedule.date)}` : 'Retiré du calendrier.');
        render();
    } catch (e) { toast(e.message, 'error'); }
}

/** The review panel of the selected content (Bibliothèque and Calendrier). */
function reviewPanel(host) {
    const it = (state.lib || []).find(x => x.id === state.sel);
    if (!it) { host.innerHTML = ''; return; }
    const g = it.guard, st = it.status, sch = it.schedule;
    host.innerHTML = `<section class="mk-card mk-rev" aria-label="Revue du contenu">
        <div>${it.kind === 'post' ? `<div class="mk-revtxt" style="max-height:300px;">${esc(it.spec?.post?.text || '')}</div>` : '<canvas id="mk-revcv"></canvas>'}</div>
        <div class="mk-fields">
            <div class="mk-row" style="align-items:center;"><h2 style="flex:3;">${esc(it.title)}</h2><span style="flex:none; min-width:0;">${badge(st)}</span><button class="mk-ibtn" id="mk-revclose" title="Fermer" aria-label="Fermer" style="flex:none; min-width:0;"><span class="material-icons">close</span></button></div>
            <div class="mk-libc"><div class="mk-meta"><small>${KIND_LABEL[it.kind] || ''} · ${LANG_LABEL[it.lang] || '?'} · ${it.market === 'us' ? 'États-Unis' : 'Canada'} · ${esc(it.brand?.name || 'Solutions Quasar')} · coût IA ${money(it.cost?.usd)}</small></div></div>
            ${it.kind !== 'post' && textOf(it) ? `<div class="mk-revtxt">${esc(textOf(it))}</div>` : ''}
            ${guardHtml(g)}
            ${st === 'rejected' && it.rejectReason ? `<p class="mk-note" style="color:#fca5a5;">Rejeté : ${esc(it.rejectReason)}</p>` : ''}
            ${st === 'approved' && it.approvedBy ? `<p class="mk-note">Approuvé par ${esc(it.approvedBy.split('@')[0])}${it.approvedAt ? ' le ' + new Date(it.approvedAt).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long' }) : ''}</p>` : ''}
            ${st === 'review' ? `
                ${g?.warnings && !g?.errors ? `<label class="mk-ack"><input type="checkbox" id="mk-ack"><span>J'ai vérifié les alertes : les chiffres sont vrais et je peux les montrer, la citation est réelle et autorisée, le texte est clair.</span></label>` : ''}
                <div class="mk-row"><button class="mk-btn primary" id="mk-approve" ${g?.errors ? 'disabled title="Corrigez les erreurs dans le Studio"' : ''}><span class="material-icons">check_circle</span>Approuver</button>
                    <button class="mk-btn" id="mk-todraft"><span class="material-icons">undo</span>Remettre en brouillon</button></div>
                <div class="mk-row"><input class="mk-in" id="mk-reason" placeholder="Raison du rejet (ex. trop vendeur)" style="flex:3;"><button class="mk-btn" id="mk-reject"><span class="material-icons">block</span>Rejeter</button></div>` : ''}
            ${st === 'draft' ? `<div class="mk-row"><button class="mk-btn primary" id="mk-toreview2" ${g?.errors ? 'disabled title="Corrigez les erreurs dans le Studio"' : ''}><span class="material-icons">rate_review</span>Envoyer en revue</button></div>` : ''}
            ${st === 'approved' ? `
                <div class="mk-row" style="align-items:flex-end;"><div class="mk-f"><label for="mk-sdate">Date de publication</label><input type="date" class="mk-in" id="mk-sdate" value="${esc(sch?.date || '')}"></div>
                    <div class="mk-f" style="flex:.7;"><label for="mk-stime">Heure</label><input type="time" class="mk-in" id="mk-stime" value="${esc(sch?.time || '')}"></div>
                    <div class="mk-f"><label for="mk-schan">Réseau</label><select class="mk-in" id="mk-schan">${Object.entries(CHANNEL_LABEL).map(([k, l]) => opt(k, l, sch?.channel || it.channel || (it.spec?.post?.platform) || 'facebook')).join('')}</select></div>
                    <button class="mk-btn" id="mk-sset"><span class="material-icons">event</span>${sch ? 'Changer' : 'Planifier'}</button>
                    ${sch ? '<button class="mk-btn" id="mk-sdel"><span class="material-icons">event_busy</span>Retirer</button>' : ''}</div>
                <div class="mk-row"><button class="mk-btn primary" id="mk-publish"><span class="material-icons">public</span>Marquer publié</button>
                    <button class="mk-btn" id="mk-todraft"><span class="material-icons">undo</span>Remettre en brouillon</button></div>
                <p class="mk-note">En V1, vous publiez vous-même sur le réseau, puis vous cliquez « Marquer publié ».</p>` : ''}
            ${st === 'published' ? `<p class="mk-note">Publié${it.publishedAt ? ' le ' + new Date(it.publishedAt).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long' }) : ''}${sch ? ` · ${CHANNEL_LABEL[sch.channel] || sch.channel}` : ''}</p><div class="mk-row"><button class="mk-btn" id="mk-unpublish"><span class="material-icons">undo</span>Annuler « publié »</button></div>` : ''}
            ${st === 'rejected' ? '<div class="mk-row"><button class="mk-btn" id="mk-todraft"><span class="material-icons">undo</span>Remettre en brouillon</button></div>' : ''}
            <div class="mk-row"><button class="mk-btn" id="mk-revopen"><span class="material-icons">edit</span>Ouvrir dans le Studio</button><button class="mk-btn" id="mk-revcopy"><span class="material-icons">content_copy</span>Copier le texte</button></div>
        </div></section>`;
    const cv = host.querySelector('#mk-revcv'); if (cv) drawThumb(cv, it, 600);
    const on = (id, fn) => host.querySelector(id)?.addEventListener('click', fn);
    on('#mk-revclose', () => { state.sel = null; render(); });
    on('#mk-revopen', () => openInStudio(it));
    on('#mk-revcopy', async () => { try { await navigator.clipboard.writeText(textOf(it)); toast('Copié.'); } catch (_) { toast('Copie refusée par le navigateur.', 'error'); } });
    on('#mk-approve', () => {
        const ack = host.querySelector('#mk-ack');
        if (ack && !ack.checked) { toast('Cochez « J\'ai vérifié les alertes » pour approuver.', 'error'); ack.focus(); return; }
        setStatus(it, 'approved', { ack: !!ack?.checked || !g?.warnings });
    });
    on('#mk-reject', () => {
        const reason = host.querySelector('#mk-reason').value.trim();
        if (!reason) { toast('Donnez la raison du rejet.', 'error'); host.querySelector('#mk-reason').focus(); return; }
        setStatus(it, 'rejected', { reason });
    });
    host.querySelectorAll('#mk-todraft').forEach(b => b.onclick = () => setStatus(it, 'draft'));
    on('#mk-toreview2', () => setStatus(it, 'review'));
    on('#mk-publish', () => setStatus(it, 'published'));
    on('#mk-unpublish', () => setStatus(it, 'approved'));
    on('#mk-sset', () => {
        const date = host.querySelector('#mk-sdate').value;
        if (!date) { toast('Choisissez une date.', 'error'); return; }
        setSchedule(it, { date, time: host.querySelector('#mk-stime').value, channel: host.querySelector('#mk-schan').value });
    });
    on('#mk-sdel', () => setSchedule(it, null));
}

const FILTERS = { all: 'Tous', review: 'À revoir', draft: 'Brouillons', approved: 'Approuvés', published: 'Publiés', rejected: 'Rejetés' };
async function renderLibrary() {
    const wrap = document.getElementById('mk-libwrap'); if (!wrap) return;
    try { await ensureLib(); }
    catch (e) { wrap.innerHTML = `<p class="mk-sub">Impossible de charger la bibliothèque : ${esc(e.message)}</p>`; return; }
    if (!state.lib.length) { wrap.innerHTML = '<div class="mk-card" style="padding:24px;"><p class="mk-empty">Rien encore. Dans le Studio, créez un contenu puis « Enregistrer dans la bibliothèque ».</p></div>'; return; }
    const count = (k) => (k === 'all' ? state.lib.length : state.lib.filter(x => x.status === k).length);
    const list = state.libFilter === 'all' ? state.lib : state.lib.filter(x => x.status === state.libFilter);
    wrap.innerHTML = `<div id="mk-revhost"></div>
        <div class="mk-filters" role="group" aria-label="Filtrer par statut">${Object.entries(FILTERS).map(([k, l]) => `<button class="mk-chip ${state.libFilter === k ? 'on' : ''}" data-f="${k}">${l} (${count(k)})</button>`).join('')}</div>
        ${list.length ? `<div class="mk-lib">${list.map(it => `<div class="mk-card mk-libc ${state.sel === it.id ? 'sel' : ''}">${it.kind === 'post' ? `<div class="mk-post" style="border:0;border-radius:0;aspect-ratio:1;overflow:hidden;font-size:.8rem;">${esc(it.spec?.post?.text || '')}</div>` : `<canvas data-thumb="${esc(it.id)}" width="540" height="540"></canvas>`}
        <div class="mk-libb"><strong title="${esc(it.title)}">${esc(it.title)}</strong>
            <div class="mk-meta">${badge(it.status)}${guardSummary(it.guard)}</div>
            <small>${KIND_LABEL[it.kind] || ''} · ${LANG_LABEL[it.lang] || '?'}${it.updatedAt ? ' · ' + new Date(it.updatedAt).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' }) : ''} · ${money(it.cost?.usd)}${it.schedule ? ` · <span class="material-icons" style="font-size:13px;vertical-align:-2px;">event</span> ${fmtDate(it.schedule.date)}` : ''}</small>
            <div class="mk-row"><button class="mk-btn" data-lrev="${esc(it.id)}"><span class="material-icons">rate_review</span>Revoir</button><button class="mk-ibtn" data-lopen="${esc(it.id)}" title="Ouvrir dans le Studio" aria-label="Ouvrir dans le Studio"><span class="material-icons">edit</span></button><button class="mk-ibtn" data-ldel="${esc(it.id)}" title="Supprimer" aria-label="Supprimer"><span class="material-icons">delete</span></button></div></div></div>`).join('')}</div>`
            : '<p class="mk-empty">Aucun contenu avec ce statut.</p>'}`;
    reviewPanel(wrap.querySelector('#mk-revhost'));
    const byId = (id) => state.lib.find(x => x.id === id);
    wrap.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { state.libFilter = b.dataset.f; renderLibrary(); });
    wrap.querySelectorAll('[data-thumb]').forEach(cv => { const it = byId(cv.dataset.thumb); if (it) drawThumb(cv, it); });
    wrap.querySelectorAll('[data-lrev]').forEach(b => b.onclick = () => { state.sel = b.dataset.lrev; renderLibrary(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    wrap.querySelectorAll('[data-lopen]').forEach(b => b.onclick = () => { const it = byId(b.dataset.lopen); if (it) openInStudio(it); });
    wrap.querySelectorAll('[data-ldel]').forEach(b => b.onclick = async () => {
        const it = byId(b.dataset.ldel); if (!it) return;
        if (!(await erpConfirm(`Supprimer « ${esc(it.title)} » de la bibliothèque ?`))) return;
        try {
            await api(`/items/${encodeURIComponent(it.id)}`, { method: 'DELETE' });
            state.lib = state.lib.filter(x => x.id !== it.id);
            if (state.sel === it.id) state.sel = null;
            if (state.current?.libId === it.id) { delete state.current.libId; delete state.current.status; }
            persist(); renderLibrary();
        } catch (e) { toast(`Suppression : ${e.message}`, 'error'); }
    });
}

// ---------- calendar ----------
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function renderCalendar() {
    const wrap = document.getElementById('mk-libwrap'); if (!wrap) return;
    try { await ensureLib(); }
    catch (e) { wrap.innerHTML = `<p class="mk-sub">Impossible de charger le calendrier : ${esc(e.message)}</p>`; return; }
    const today = new Date();
    if (!state.calMonth) state.calMonth = ymd(today).slice(0, 7);
    const [y, m] = state.calMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1), start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7));
    const planned = state.lib.filter(x => x.schedule?.date && x.status !== 'rejected');
    const byDay = {}; planned.forEach(x => (byDay[x.schedule.date] ||= []).push(x));
    Object.values(byDay).forEach(l => l.sort((a, b) => (a.schedule.time || '').localeCompare(b.schedule.time || '')));
    const days = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i); days.push(d); if (i >= 34 && d.getMonth() !== m - 1) break; }
    const todo = state.lib.filter(x => x.status === 'approved' && !x.schedule);
    const waiting = state.lib.filter(x => x.status === 'review').length;
    wrap.innerHTML = `<div id="mk-revhost"></div>
        <div class="mk-card" style="padding:16px; margin-bottom:16px;">
            <div class="mk-calhead"><button class="mk-ibtn" id="mk-prev" aria-label="Mois précédent"><span class="material-icons">chevron_left</span></button>
                <h2>${first.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })}</h2>
                <button class="mk-btn" id="mk-today">Aujourd'hui</button>
                <button class="mk-ibtn" id="mk-next" aria-label="Mois suivant"><span class="material-icons">chevron_right</span></button></div>
            <div class="mk-cal">${['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map(d => `<div class="dow">${d}</div>`).join('')}
                ${days.map(d => { const k = ymd(d); return `<div class="mk-day ${d.getMonth() !== m - 1 ? 'out' : ''} ${k === ymd(today) ? 'today' : ''}"><small>${d.getDate()}</small>
                    ${(byDay[k] || []).map(x => `<button class="mk-ev" style="--c:${STATUS_COLOR[x.status]}" data-ev="${esc(x.id)}" title="${esc(x.title)} · ${CHANNEL_LABEL[x.schedule.channel] || ''}${x.schedule.time ? ' · ' + x.schedule.time : ''} · ${STATUS_LABEL[x.status]}">${x.schedule.time ? esc(x.schedule.time.replace(':', ' h ')) + ' · ' : ''}${esc(x.title)}</button>`).join('')}</div>`; }).join('')}</div>
            <p class="mk-note" style="margin-top:10px;"><span style="color:${STATUS_COLOR.review}">■</span> À approuver · <span style="color:${STATUS_COLOR.approved}">■</span> Approuvé, à publier · <span style="color:${STATUS_COLOR.published}">■</span> Publié · <span style="color:${STATUS_COLOR.draft}">■</span> Brouillon. Le calendrier est votre liste de publication : vous publiez vous-même, puis « Marquer publié ».</p>
        </div>
        <div class="mk-card" style="padding:16px;"><h3 style="margin:0 0 10px; font-size:1rem;">À planifier (${todo.length})</h3>
            ${todo.length ? `<div class="mk-todo">${todo.map(x => `<div class="mk-row" data-todo="${esc(x.id)}"><strong style="flex:3; min-width:160px;">${esc(x.title)} <small class="mk-note">${KIND_LABEL[x.kind] || ''} · ${LANG_LABEL[x.lang] || '?'}</small></strong>
                <input type="date" class="mk-in" data-d aria-label="Date"><select class="mk-in" data-c aria-label="Réseau">${Object.entries(CHANNEL_LABEL).map(([k, l]) => opt(k, l, x.spec?.post?.platform || 'facebook')).join('')}</select>
                <button class="mk-btn" data-plan><span class="material-icons">event</span>Planifier</button></div>`).join('')}</div>`
            : `<p class="mk-empty">Aucun contenu approuvé en attente de date.${waiting ? ` ${plural(waiting, 'contenu')} à revoir dans la Bibliothèque.` : ''}</p>`}</div>`;
    reviewPanel(wrap.querySelector('#mk-revhost'));
    const shift = (n) => { const d = new Date(y, m - 1 + n, 1); state.calMonth = ymd(d).slice(0, 7); renderCalendar(); };
    wrap.querySelector('#mk-prev').onclick = () => shift(-1);
    wrap.querySelector('#mk-next').onclick = () => shift(1);
    wrap.querySelector('#mk-today').onclick = () => { state.calMonth = ymd(today).slice(0, 7); renderCalendar(); };
    wrap.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { state.sel = b.dataset.ev; renderCalendar(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    wrap.querySelectorAll('[data-todo]').forEach(row => row.querySelector('[data-plan]').onclick = () => {
        const it = state.lib.find(x => x.id === row.dataset.todo), date = row.querySelector('[data-d]').value;
        if (!date) { toast('Choisissez une date.', 'error'); return; }
        setSchedule(it, { date, channel: row.querySelector('[data-c]').value });
    });
}

// ---------- costs ----------
async function renderCosts() {
    const wrap = document.getElementById('mk-libwrap'); if (!wrap) return;
    let usage, settings;
    try { [{ usage, settings }] = await Promise.all([api('/usage'), ensureLib().catch(() => [])]); }
    catch (e) { wrap.innerHTML = `<p class="mk-sub">Impossible de charger les coûts : ${esc(e.message)}</p>`; return; }
    const pct = (v, cap) => (cap > 0 ? Math.min(100, v / cap * 100) : 100);
    const tile = (label, v, cap, note) => `<div class="mk-card mk-tile"><small>${label}</small><b>${money(v)}</b>
        <div class="mk-meter ${pct(v, cap) >= 90 ? 'hot' : ''}" role="meter" aria-valuemin="0" aria-valuemax="${cap}" aria-valuenow="${v}" aria-label="${label}"><div style="width:${pct(v, cap)}%"></div></div>
        <small>${note}</small></div>`;
    const max = Math.max(...usage.days.map(d => d.usd), 0.01);
    const top = (state.lib || []).filter(x => (x.cost?.usd || 0) > 0).sort((a, b) => b.cost.usd - a.cost.usd).slice(0, 10);
    const dlabel = (k) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' });
    wrap.innerHTML = `<div class="mk-tiles">
            ${tile('Aujourd\'hui', usage.day, settings.dailyBudgetUsd, `Plafond du jour : ${money(settings.dailyBudgetUsd)}`)}
            ${tile('Ce mois-ci', usage.month, settings.monthlyBudgetUsd, `Plafond du mois : ${money(settings.monthlyBudgetUsd)} · reste ${money(Math.max(0, settings.monthlyBudgetUsd - usage.month))}`)}
            <div class="mk-card mk-tile"><small>Ce mois-ci</small><b>${usage.monthCalls}</b><small>${plural(usage.monthCalls, 'appel')} à l'assistant · ${plural(usage.monthImages, 'image')} IA · ${usage.monthVoices || 0} voix</small></div>
        </div>
        <div class="mk-card" style="padding:16px; margin-bottom:16px;"><h3 style="margin:0 0 4px; font-size:1rem;">Dépense par jour, 31 derniers jours</h3><p class="mk-note" style="margin:0 0 10px;">Appels à l'assistant et images IA, en dollars US. Survolez une barre pour le détail.</p>
            <div class="mk-bars" id="mk-bars">${usage.days.map((d, i) => `<div class="mk-bar ${d.usd ? '' : 'zero'}" data-i="${i}"><i style="height:${d.usd ? Math.max(2, d.usd / max * 100) : 0}%"></i></div>`).join('')}</div>
            <div class="mk-axis"><span>${dlabel(usage.days[0].date)}</span><span>${dlabel(usage.days[15].date)}</span><span>${dlabel(usage.days[usage.days.length - 1].date)}</span></div>
            <details style="margin-top:10px;"><summary class="mk-note" style="cursor:pointer;">Voir le tableau</summary>
                <table class="mk-table"><thead><tr><th>Jour</th><th style="text-align:right">Coût</th><th style="text-align:right">Appels</th><th style="text-align:right">Images</th></tr></thead>
                <tbody>${usage.days.filter(d => d.usd || d.calls || d.images).reverse().map(d => `<tr><td>${dlabel(d.date)}</td><td class="n">${money(d.usd)}</td><td class="n">${d.calls}</td><td class="n">${d.images}</td></tr>`).join('') || '<tr><td colspan="4" class="mk-note">Aucune dépense sur la période.</td></tr>'}</tbody></table></details>
        </div>
        <div class="mk-grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));">
            <div class="mk-card" style="padding:16px;"><h3 style="margin:0 0 10px; font-size:1rem;">Plafonds et mots interdits</h3>
                <div class="mk-fields"><div class="mk-row"><div class="mk-f"><label for="mk-capm">Plafond du mois ($ US)</label><input type="number" min="0" step="1" class="mk-in" id="mk-capm" value="${settings.monthlyBudgetUsd}"></div>
                    <div class="mk-f"><label for="mk-capd">Plafond du jour ($ US)</label><input type="number" min="0" step="0.5" class="mk-in" id="mk-capd" value="${settings.dailyBudgetUsd}"></div></div>
                <div class="mk-f"><label for="mk-banned">Mots interdits en plus (un par ligne)</label><textarea class="mk-in" id="mk-banned" rows="4" placeholder="synergie&#10;disruptif">${esc((settings.bannedWords || []).join('\n'))}</textarea></div>
                <p class="mk-note">Au-delà d'un plafond, l'assistant et les images IA s'arrêtent jusqu'au lendemain ou au mois suivant. Le jargon courant (SEO, CTA, taux de conversion…) est déjà contrôlé.</p>
                <div><button class="mk-btn primary" id="mk-capsave"><span class="material-icons">save</span>Enregistrer</button></div></div></div>
            <div class="mk-card" style="padding:16px;"><h3 style="margin:0 0 10px; font-size:1rem;">Contenus qui ont coûté le plus</h3>
                ${top.length ? `<table class="mk-table"><tbody>${top.map(x => `<tr><td>${esc(x.title)}</td><td>${badge(x.status)}</td><td class="n">${money(x.cost.usd)}</td></tr>`).join('')}</tbody></table>` : '<p class="mk-empty">Les coûts s\'affichent ici une fois les contenus enregistrés.</p>'}</div>
        </div>`;
    const bars = wrap.querySelector('#mk-bars'), tip = document.createElement('div');
    tip.className = 'mk-tip'; tip.hidden = true; bars.appendChild(tip);
    bars.querySelectorAll('.mk-bar').forEach(b => {
        b.onmouseenter = () => {
            const d = usage.days[Number(b.dataset.i)];
            tip.innerHTML = `<b>${dlabel(d.date)}</b> · ${money(d.usd)}<br><span class="mk-note">${plural(d.calls, 'appel')} · ${plural(d.images, 'image')}</span>`;
            tip.style.left = `${b.offsetLeft + b.offsetWidth / 2}px`; tip.style.top = `${b.offsetTop + b.offsetHeight * (1 - Math.max(.02, d.usd / max))}px`; tip.hidden = false;
        };
        b.onmouseleave = () => { tip.hidden = true; };
    });
    wrap.querySelector('#mk-capsave').onclick = async (ev) => {
        const btn = ev.currentTarget; btn.disabled = true;
        try {
            await api('/settings', { method: 'PUT', body: { monthlyBudgetUsd: wrap.querySelector('#mk-capm').value, dailyBudgetUsd: wrap.querySelector('#mk-capd').value, bannedWords: wrap.querySelector('#mk-banned').value } });
            toast('Réglages enregistrés.'); renderCosts();
        } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
    };
}

// ---------- utils ----------
const slug = (s) => String(s || 'quasar').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'quasar';
function downloadBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
