// ERP sidebar behavior (markup in index.html #drawer.qnav, style in css/sidebar.css):
// FR/EN labels, "Create" menu, profile menu, collapse, Prospection group, counters.
import { db, auth } from './firebase-config.js';
import { collection, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { getCurrentLanguage } from './services/translationService.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ---------- Labels (FR/EN) and tooltips ----------
export function applyNavLanguage(lang = getCurrentLanguage()) {
    const en = lang === 'en';
    $$('[data-fr]').forEach(el => { el.textContent = en ? (el.dataset.en || el.dataset.fr) : el.dataset.fr; });
    // Collapsed menu: the name of each icon shows on hover
    $$('.qnav .qn-item, .qnav .qn-create').forEach(el => { const l = $('.qn-l', el); if (l) el.title = l.textContent; });
    $$('.qn-langs [data-lang]').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
}

// ---------- Popup menus ----------
function closePops(except) { $$('.qnav .qn-pop.open').forEach(p => { if (p !== except) p.classList.remove('open'); }); }
function bindPop(btnSel, popSel) {
    const btn = $(btnSel), pop = $(popSel);
    if (!btn || !pop) return;
    btn.onclick = (e) => { e.stopPropagation(); closePops(pop); pop.classList.toggle('open'); };
    pop.onclick = (e) => e.stopPropagation();
}

// Navigate, then run a module's action once its page is on screen
function goThen(hash, ready, run) {
    if (location.hash.split('?')[0] !== hash) location.hash = hash;
    let n = 0;
    const tick = () => { if (ready()) setTimeout(run, 150); else if (n++ < 40) setTimeout(tick, 100); };
    tick();
}

const CREATE = {
    quote: () => goThen('#sales', () => typeof window.openSalesEditor === 'function' && typeof window.switchSalesTab === 'function' && $('#view-sales.active #btn-sales-main-action'),
        () => { window.switchSalesTab('quotes'); window.openSalesEditor('new'); }),
    meeting: () => goThen('#calendar', () => window.currentCalendar && $('#view-calendar.active #qc-title'), () => {
        const s = new Date(); s.setMinutes(0, 0, 0); s.setHours(s.getHours() + 1);
        window.currentCalendar.select(s, new Date(s.getTime() + 45 * 60e3));
    }),
    client: () => goThen('#crm', () => typeof window.openNewClientModal === 'function' && $('#view-crm.active #btn-add-client'), () => window.openNewClientModal()),
    demo: () => goThen('#demos', () => typeof window.openDemoModal === 'function' && $('#view-demos.active'), () => window.openDemoModal()),
    link: () => window.bookCallFor?.({})
};

// ---------- Counters ----------
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
function setBadge(id, n, title) {
    const b = document.getElementById(id);
    if (!b) return;
    b.hidden = !n;
    b.textContent = n > 99 ? '99+' : String(n || '');
    b.title = n ? title : '';
}
async function countToday() {
    // Appointments still to come today (Quasar Google calendar + team calendars)
    const now = new Date(), end = new Date(); end.setHours(23, 59, 59, 999);
    const range = `timeMin=${encodeURIComponent(now.toISOString())}&timeMax=${encodeURIComponent(end.toISOString())}`;
    const h = { Authorization: `Bearer ${await token()}` };
    const [a, b] = await Promise.all([
        fetch(`${API_BASE}/api/integrations/google/events?${range}`, { headers: h }).then(r => r.json()).catch(() => ({})),
        fetch(`${API_BASE}/api/booking/team-events?${range}`, { headers: h }).then(r => r.json()).catch(() => ({}))
    ]);
    const n = [...(a.events || []), ...(b.events || [])].filter(e => !e.allDay && new Date(e.end || e.start) > now).length;
    setBadge('qn-badge-calendar', n, getCurrentLanguage() === 'en' ? `${n} more meeting(s) today` : `${n} rendez-vous encore aujourd'hui`);
}
async function countQuotes() {
    // Quotes the client opened but has not answered yet
    const s = await getDocs(query(collection(db, 'quotes'), where('status', '==', 'Sent')));
    const n = s.docs.filter(d => (d.data().views?.count || 0) > 0).length;
    setBadge('qn-badge-sales', n, getCurrentLanguage() === 'en' ? `${n} quote(s) opened by the client, awaiting an answer` : `${n} soumission(s) ouverte(s) par le client, en attente de réponse`);
}
function refreshCounters() {
    if (document.hidden) return;
    countToday().catch(() => { });
    countQuotes().catch(() => { });
}

// ---------- Init (after login) ----------
let started = false;
export function initNav() {
    applyNavLanguage();
    if (started) return;
    started = true;
    bindPop('#qn-create', '#qn-create-menu');
    bindPop('#qn-me', '#qn-me-menu');
    document.addEventListener('click', () => closePops());
    $$('#qn-create-menu [data-create]').forEach(b => b.onclick = () => { closePops(); CREATE[b.dataset.create]?.(); });
    $$('#qn-me-menu [data-go]').forEach(b => b.onclick = () => { closePops(); location.hash = b.dataset.go; });
    $$('.qn-langs [data-lang]').forEach(b => b.onclick = () => window.erpSetLanguage?.(b.dataset.lang));
    window.addEventListener('languageChanged', (e) => applyNavLanguage(e.detail));
    refreshCounters();
    setInterval(refreshCounters, 5 * 60e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCounters(); });
    window.refreshNavCounters = refreshCounters;
}
