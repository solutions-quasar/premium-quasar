// ERP dashboard: the day (next meetings, follow-ups to do), quotes and demos activity, money.
// Each block loads on its own: one missing source never blanks the others.
import { db, auth } from '../firebase-config.js';
import { collection, query, where, limit, getDocs, addDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { t, getCurrentLanguage } from '../services/translationService.js';
import { usdCadRate } from '../services/fxService.js?v=1';
import { renderDashboardProspectionWidget } from './prospection_stats.js?v=3';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const L = (fr, en) => (getCurrentLanguage() === 'en' ? en : fr);
const loc = () => (getCurrentLanguage() === 'en' ? 'en-CA' : 'fr-CA');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => `${Math.round(Number(v) || 0).toLocaleString(loc())} $`;
const num = (v) => Number(v) || 0;
const ms = (v) => (v?.toMillis ? v.toMillis() : Date.parse(v || '')) || 0;
const DAY = 86400e3;
const ago = (t0) => {
    const d = Math.floor((Date.now() - t0) / DAY);
    if (d <= 0) return L('aujourd\'hui', 'today');
    if (d === 1) return L('hier', 'yesterday');
    return L(`il y a ${d} jours`, `${d} days ago`);
};
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));

// Actions of the rows (kept here, not in inline JSON)
const ACTIONS = new Map();
let actionSeq = 0;
const act = (fn) => { const id = `a${++actionSeq}`; ACTIONS.set(id, fn); return id; };

const STYLE = `
.qd{display:flex;flex-direction:column;gap:16px;max-width:1280px}
.qd-top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap}
.qd-top h1{margin:0;font-size:1.6rem;font-weight:700;letter-spacing:-.02em}
.qd-top p{margin:4px 0 0;color:var(--text-muted);font-size:.92rem}
.qd-btn{height:34px;padding:0 12px;display:inline-flex;align-items:center;gap:6px;border-radius:10px;border:1px solid var(--border);background:var(--bg-card);color:var(--text-main);font-size:.82rem;font-weight:600;cursor:pointer;font-family:inherit;white-space:nowrap;text-decoration:none}
.qd-btn:hover{background:var(--bg-card-hover);border-color:rgba(255,255,255,.16)}
.qd-btn .material-icons{font-size:17px}
.qd-btn.gold{background:rgba(223,165,58,.12);border-color:rgba(223,165,58,.4);color:#F2C46D}
.qd-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.qd-kpi{background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:16px 18px;text-decoration:none;color:inherit;display:block}
.qd-kpi:hover{border-color:rgba(255,255,255,.14)}
.qd-kpi small{display:block;color:var(--text-muted);font-size:.78rem;font-weight:600}
.qd-kpi b{display:block;font-size:1.65rem;font-weight:700;letter-spacing:-.02em;margin:6px 0 2px}
.qd-kpi span{font-size:.76rem;color:var(--text-muted)}
.qd-kpi span.up{color:#4ADE80}.qd-kpi span.down{color:#F87171}
.qd-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
.qd-card{background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:16px 18px;min-width:0}
.qd-card h3{margin:0 0 10px;font-size:.95rem;font-weight:700;display:flex;align-items:center;gap:8px}
.qd-card h3 .material-icons{font-size:19px;color:var(--gold)}
.qd-card h3 a{margin-left:auto;font-size:.78rem;font-weight:600;color:var(--text-muted);text-decoration:none}
.qd-card h3 a:hover{color:var(--gold)}
.qd-row{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid rgba(255,255,255,.05)}
.qd-row:first-of-type{border-top:0}
.qd-when{min-width:62px;font-size:.76rem;color:var(--text-muted);line-height:1.3}
.qd-when b{display:block;color:var(--text-main);font-size:.9rem}
.qd-x{flex:1;min-width:0}
.qd-x b{display:block;font-size:.88rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.qd-x span{display:block;font-size:.76rem;color:var(--text-muted);margin-top:1px}
.qd-dot{width:8px;height:8px;border-radius:50%;flex:none}
.qd-empty{color:var(--text-muted);font-size:.85rem;padding:6px 0}
.qd-skel{height:14px;border-radius:6px;background:rgba(255,255,255,.05);margin:10px 0}
.qd-fun{display:flex;gap:4px;margin:4px 0 10px}
.qd-fun div{min-width:0;height:34px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:.76rem;font-weight:700;white-space:nowrap;overflow:hidden;padding:0 6px}
.qd-legend{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:.8rem;color:var(--text-muted)}
.qd-legend b{color:var(--text-main)}
.qd-stat{display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-top:1px solid rgba(255,255,255,.05);font-size:.88rem}
.qd-stat:first-of-type{border-top:0}
.qd-stat b{font-size:1.05rem}
@media (max-width:1100px){.qd-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.qd-grid{grid-template-columns:minmax(0,1fr)}}
@media (max-width:520px){.qd-kpi{padding:12px 14px}.qd-kpi b{font-size:1.3rem}.qd-top h1{font-size:1.3rem}.qd-card{padding:14px}}
`;

const skel = (n = 3) => Array.from({ length: n }, () => '<div class="qd-skel"></div>').join('');

export async function initDashboard() {
    const container = document.getElementById('view-dashboard');
    if (!document.getElementById('qd-style')) document.head.insertAdjacentHTML('beforeend', `<style id="qd-style">${STYLE}</style>`);
    const who = (auth.currentUser?.displayName || localStorage.getItem('erp_user_display_name') || '').split(/\s+/)[0];
    const today = new Date().toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' });
    container.innerHTML = `
    <div class="qd">
        <div class="qd-top">
            <div><h1>${esc(L('Bonjour', 'Hello'))}${who ? ` ${esc(who)}` : ''}</h1><p id="qd-sum">${esc(today.charAt(0).toUpperCase() + today.slice(1))}</p></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button class="qd-btn" onclick="openQuickRevenueModal()"><span class="material-icons">add</span>${L('Revenu', 'Revenue')}</button>
                <button class="qd-btn" onclick="openQuickExpenseModal()"><span class="material-icons">remove</span>${L('Dépense', 'Expense')}</button>
            </div>
        </div>
        <div class="qd-kpis" id="qd-kpis">
            <a class="qd-kpi" href="#cashflow"><small>${L('Revenus du mois', 'Revenue this month')}</small><b id="k-month">…</b><span id="k-month-d"></span></a>
            <a class="qd-kpi" href="#sales"><small>${L('Soumissions en attente', 'Quotes awaiting answer')}</small><b id="k-pending">…</b><span id="k-pending-d"></span></a>
            <a class="qd-kpi" href="#sales"><small>${L('Récurrent signé', 'Signed recurring')}</small><b id="k-mrr">…</b><span id="k-mrr-d">${L('par mois, soumissions acceptées', 'per month, accepted quotes')}</span></a>
            <a class="qd-kpi" href="#cashflow"><small>${L('Trésorerie nette', 'Net cashflow')}</small><b id="k-net">…</b><span id="k-net-d"></span></a>
        </div>
        <div class="qd-card"><h3><span class="material-icons">insights</span>${L('Prospection Quasar — Aperçu KPI', 'Quasar Prospecting — KPI Overview')}</h3><div id="qd-prospection-kpis">${skel(2)}</div></div>
        <div class="qd-grid">
            <div class="qd-card"><h3><span class="material-icons">event</span>${L('Prochains rendez-vous', 'Next meetings')}<a href="#calendar">${L('Calendrier', 'Calendar')} →</a></h3><div id="qd-meet">${skel()}</div></div>
            <div class="qd-card"><h3><span class="material-icons">notifications_active</span>${L('À relancer', 'To follow up')}</h3><div id="qd-todo">${skel()}</div></div>
        </div>
        <div class="qd-grid">
            <div class="qd-card"><h3><span class="material-icons">request_quote</span>${L('Soumissions (30 jours)', 'Quotes (30 days)')}<a href="#sales">${L('Voir', 'View')} →</a></h3><div id="qd-quotes">${skel(2)}</div></div>
            <div class="qd-card"><h3><span class="material-icons">web</span>${L('Démos web (7 jours)', 'Web demos (7 days)')}<a href="#demos">${L('Voir', 'View')} →</a></h3><div id="qd-demos">${skel(2)}</div></div>
        </div>
        <div class="qd-card"><h3><span class="material-icons">receipt_long</span>${L('Factures à encaisser', 'Invoices to collect')}<a href="#sales">${L('Gérer', 'Manage')} →</a></h3><div id="qd-inv">${skel(2)}</div></div>
        <div id="dashboard-modal-host"></div>
    </div>`;

    container.onclick = (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        e.preventDefault();
        ACTIONS.get(b.dataset.act)?.();
    };
    refreshDashboardData();
}

// Open a quote in the editor (Ventes)
function openQuote(id, data) {
    if (location.hash.split('?')[0] !== '#sales') location.hash = '#sales';
    let n = 0;
    const tick = () => {
        if (typeof window.openSalesEditor === 'function' && typeof window.switchSalesTab === 'function' && document.querySelector('#view-sales.active #btn-sales-main-action')) {
            window.switchSalesTab('quotes');
            window.openSalesEditor(encodeURIComponent(JSON.stringify({ ...data, id })).replace(/'/g, '%27'));
        } else if (n++ < 40) setTimeout(tick, 100);
    };
    setTimeout(tick, 150);
}

const summary = { meetings: null, todo: null };
function paintSummary() {
    const el = document.getElementById('qd-sum');
    if (!el || summary.meetings == null || summary.todo == null) return;
    const today = new Date().toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' });
    const parts = [today.charAt(0).toUpperCase() + today.slice(1)];
    parts.push(summary.meetings ? L(`${summary.meetings} rendez-vous aujourd'hui`, `${summary.meetings} meeting(s) today`) : L('aucun rendez-vous aujourd\'hui', 'no meeting today'));
    if (summary.todo) parts.push(L(`${summary.todo} relance(s) à faire`, `${summary.todo} follow-up(s) to do`));
    el.textContent = parts.join(' · ');
}

async function refreshDashboardData() {
    ACTIONS.clear();
    await Promise.allSettled([
        loadMoney(),
        loadMeetings(),
        loadSales(),
        renderDashboardProspectionWidget(document.getElementById('qd-prospection-kpis'))
    ]);
}

// ---------- Money: revenue this month (vs last), net cashflow, invoices to collect ----------
async function loadMoney() {
    try {
        const now = new Date();
        const m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), p0 = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
        const [inv, manual, exp, rec] = await Promise.all(['invoices', 'manual_revenue', 'expenses', 'recurring_transactions'].map(c => getDocs(collection(db, c)).catch(() => ({ docs: [] }))));
        // USD invoices are added up in CAD, at the day's rate (left out, and said so, when the rate is unavailable)
        const hasUsd = inv.docs.some(d => d.data().currency === 'USD');
        const fx = hasUsd ? await usdCadRate() : 1;
        const inCad = (x) => num(x.total) * (x.currency === 'USD' ? fx || 0 : 1);
        const usdNote = !hasUsd ? '' : fx ? L(` · USD à ${fx.toFixed(2)}`, ` · USD at ${fx.toFixed(2)}`) : L(' · USD non comptés', ' · USD not counted');
        let total = 0, month = 0, prev = 0, expenses = 0;
        const due = [];
        inv.docs.forEach(d => {
            const x = d.data(), a = inCad(x), t0 = ms(x.paidAt || x.createdAt);
            if (x.status === 'Paid') { total += a; if (t0 >= m0) month += a; else if (t0 >= p0) prev += a; }
            else if (x.status === 'Sent' || x.status === 'Draft' || x.status === 'Overdue') due.push({ id: d.id, ...x });
        });
        manual.docs.forEach(d => { const x = d.data(), a = num(x.amount), t0 = ms(x.date || x.createdAt); total += a; if (t0 >= m0) month += a; else if (t0 >= p0) prev += a; });
        exp.docs.forEach(d => { expenses += num(d.data().amount); });
        rec.docs.forEach(d => {
            const x = d.data(), a = num(x.amount), s = new Date(x.startDate || x.createdAt);
            const n = (now.getFullYear() - s.getFullYear()) * 12 + (now.getMonth() - s.getMonth());
            if (n < 0) return;
            if (x.type === 'income') { total += a * (n + 1); month += a; if (n >= 1) prev += a; } else expenses += a * (n + 1);
        });
        const net = total - expenses;
        set('k-month', money(month));
        const d = document.getElementById('k-month-d');
        if (d) {
            if (prev > 0) { const pct = Math.round((month - prev) / prev * 100); d.className = pct >= 0 ? 'up' : 'down'; d.textContent = L(`${pct >= 0 ? '+' : ''}${pct} % vs le mois dernier`, `${pct >= 0 ? '+' : ''}${pct}% vs last month`); }
            else d.textContent = L(`mois dernier : ${money(prev)}`, `last month: ${money(prev)}`);
        }
        set('k-net', money(net));
        const kn = document.getElementById('k-net'); if (kn) kn.style.color = net < 0 ? '#F87171' : '';
        set('k-net-d', L(`revenus ${money(total)} · dépenses ${money(expenses)}`, `revenue ${money(total)} · expenses ${money(expenses)}`) + usdNote);

        const box = document.getElementById('qd-inv');
        if (box) {
            due.sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
            const sumDue = due.reduce((s, x) => s + inCad(x), 0);
            box.innerHTML = due.length ? due.slice(0, 5).map(x => {
                const st = x.status === 'Draft' ? L('Brouillon', 'Draft') : x.status === 'Overdue' ? L('En retard', 'Overdue') : L('Envoyée', 'Sent');
                return `<div class="qd-row"><span class="qd-dot" style="background:${x.status === 'Draft' ? '#64748B' : x.status === 'Overdue' ? '#F87171' : '#F59E0B'}"></span><div class="qd-x"><b>#${esc(x.number || 'INV')} · ${esc(x.clientCompany || x.clientName || '')}</b><span>${esc(st)} · ${esc(ago(ms(x.createdAt)))}</span></div><b>${money(x.total)}${x.currency === 'USD' ? ' US' : ''}</b></div>`;
            }).join('') + (due.length > 5 ? `<div class="qd-empty">${L(`+ ${due.length - 5} autres · total ${money(sumDue)}`, `+ ${due.length - 5} more · total ${money(sumDue)}`)}</div>` : '')
                : `<div class="qd-empty">${L('Aucune facture à encaisser.', 'No invoice to collect.')}</div>`;
        }
    } catch (e) { console.error('[Dashboard] money', e); }
}
const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

// ---------- Next meetings (Google calendars) ----------
async function loadMeetings() {
    const box = document.getElementById('qd-meet');
    try {
        const now = new Date(), to = new Date(Date.now() + 7 * DAY), endToday = new Date(); endToday.setHours(23, 59, 59, 999);
        const range = `timeMin=${encodeURIComponent(now.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}`;
        const h = { Authorization: `Bearer ${await token()}` };
        const [a, b] = await Promise.all([
            fetch(`${API_BASE}/api/integrations/google/events?${range}`, { headers: h }).then(r => r.json()).catch(() => ({})),
            fetch(`${API_BASE}/api/booking/team-events?${range}`, { headers: h }).then(r => r.json()).catch(() => ({}))
        ]);
        const list = [...(a.events || []), ...(b.events || [])].filter(e => e.start && !e.allDay && new Date(e.end || e.start) > now).sort((x, y) => new Date(x.start) - new Date(y.start));
        summary.meetings = list.filter(e => new Date(e.start) <= endToday).length; paintSummary();
        if (!box) return;
        if (a.success === false && !list.length) { box.innerHTML = `<div class="qd-empty">${L('Google Agenda non connecté.', 'Google Calendar not connected.')} <a href="#calendar" style="color:var(--gold)">${L('Connecter', 'Connect')}</a></div>`; return; }
        if (!list.length) { box.innerHTML = `<div class="qd-empty">${L('Rien de prévu dans les 7 prochains jours.', 'Nothing planned in the next 7 days.')}</div>`; return; }
        box.innerHTML = list.slice(0, 5).map(e => {
            const s = new Date(e.start), p = e.extendedProps || {};
            const booked = /×\s*Solutions Quasar/i.test(e.title || '');
            const dayTxt = s.toDateString() === now.toDateString() ? L('Auj.', 'Today') : s.toDateString() === new Date(Date.now() + DAY).toDateString() ? L('Demain', 'Tomorrow') : s.toLocaleDateString(loc(), { weekday: 'short', day: 'numeric' });
            const time = s.toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' });
            const meet = /^https:\/\//.test(p.meetLink || '') ? p.meetLink : '';
            const sub = p.isTeam ? (p.memberName || L('Équipe', 'Team')) : booked ? L('Réservé en ligne', 'Booked online') : 'Google Agenda';
            return `<div class="qd-row"><div class="qd-when">${esc(dayTxt)}<b>${esc(time)}</b></div><div class="qd-x"><b>${esc(String(e.title || '').replace(/\s*×\s*Solutions Quasar\s*$/i, ''))}</b><span>${esc(sub)}</span></div>${meet ? `<a class="qd-btn gold" href="${esc(meet)}" target="_blank" rel="noopener"><span class="material-icons">videocam</span>Meet</a>` : ''}</div>`;
        }).join('');
    } catch (e) {
        summary.meetings = 0; paintSummary();
        if (box) box.innerHTML = `<div class="qd-empty">${L('Rendez-vous indisponibles.', 'Meetings unavailable.')}</div>`;
    }
}

// ---------- Quotes, demos, leads: KPIs, funnel, demo activity, follow-ups ----------
async function loadSales() {
    const todo = [];
    try {
        const [qs, ds, ls, ap] = await Promise.all([
            getDocs(collection(db, 'quotes')).catch(() => ({ docs: [] })),
            getDocs(collection(db, 'demos')).catch(() => ({ docs: [] })),
            getDocs(query(collection(db, 'leads'), where('status', '==', 'NEW'), limit(50))).catch(() => ({ docs: [] })),
            getDocs(query(collection(db, 'appointments'), where('source', '==', 'booking_page'))).catch(() => ({ docs: [] }))
        ]);
        const now = Date.now();
        const quotes = qs.docs.map(d => ({ id: d.id, ...d.data() }));
        const monthlyOf = (q) => {
            const keep = new Set(q.acceptance?.selected || []);
            return (q.items || []).reduce((s, it, i) => s + (it.monthly && (!it.optional || keep.has(i)) ? num(it.qty) * num(it.price) : 0), 0);
        };
        // KPIs
        const pending = quotes.filter(q => q.status === 'Sent');
        set('k-pending', money(pending.reduce((s, q) => s + num(q.subtotal), 0)));
        set('k-pending-d', L(`${pending.length} soumission(s) envoyée(s)`, `${pending.length} quote(s) sent`));
        const accepted = quotes.filter(q => q.status === 'Accepted');
        set('k-mrr', money(accepted.reduce((s, q) => s + monthlyOf(q), 0)));

        // Funnel, last 30 days (by creation date)
        const recent = quotes.filter(q => ms(q.createdAt) >= now - 30 * DAY);
        const c = { draft: 0, sent: 0, opened: 0, accepted: 0, rejected: 0 };
        recent.forEach(q => {
            if (q.status === 'Draft' || !q.status) c.draft++;
            else if (q.status === 'Accepted') c.accepted++;
            else if (q.status === 'Rejected') c.rejected++;
            else { c.sent++; if (num(q.views?.count) > 0) c.opened++; }
        });
        const decided = c.accepted + c.rejected, out = c.sent + decided;
        const accAmount = recent.filter(q => q.status === 'Accepted').reduce((s, q) => s + num(q.acceptance?.total ?? q.subtotal), 0);
        const seg = (n, label, bg, fg) => n ? `<div style="flex:${n};background:${bg};color:${fg}" title="${esc(label)}">${n} ${esc(label)}</div>` : '';
        const qBox = document.getElementById('qd-quotes');
        if (qBox) qBox.innerHTML = recent.length ? `
            <div class="qd-fun">
                ${seg(c.draft, L('brouillon(s)', 'draft(s)'), 'rgba(255,255,255,.06)', '#A9AFBB')}
                ${seg(c.sent - c.opened, L('envoyée(s)', 'sent'), 'rgba(59,130,246,.18)', '#BFDBFE')}
                ${seg(c.opened, L('ouverte(s)', 'opened'), 'rgba(223,165,58,.2)', '#F5D08A')}
                ${seg(c.accepted, L('acceptée(s)', 'accepted'), 'rgba(74,222,128,.18)', '#BBF7D0')}
                ${seg(c.rejected, L('refusée(s)', 'declined'), 'rgba(248,113,113,.15)', '#FECACA')}
            </div>
            <div class="qd-legend"><span>${L('Taux d\'acceptation', 'Acceptance rate')} : <b>${decided ? Math.round(c.accepted / out * 100) + ' %' : '—'}</b></span><span>${L('Acceptées', 'Accepted')} : <b>${money(accAmount)}</b></span><span>${L('Créées', 'Created')} : <b>${recent.length}</b></span></div>`
            : `<div class="qd-empty">${L('Aucune soumission ces 30 derniers jours.', 'No quote in the last 30 days.')}</div>`;

        // Demo activity, last 7 days
        const demos = ds.docs.map(d => ({ id: d.id, ...d.data() }));
        const viewed = demos.filter(d => ms(d.video?.lastViewAt) >= now - 7 * DAY);
        const created = demos.filter(d => ms(d.createdAt) >= now - 7 * DAY).length;
        const booked = ap.docs.map(d => d.data()).filter(a => ms(a.at || a.createdAt) >= now - 7 * DAY && a.status !== 'cancelled').length;
        const dBox = document.getElementById('qd-demos');
        if (dBox) dBox.innerHTML = `
            <div class="qd-stat"><span>${L('Démos dont la vidéo a été regardée', 'Demos whose video was watched')}</span><b>${viewed.length}</b></div>
            <div class="qd-stat"><span>${L('Rendez-vous pris en ligne', 'Meetings booked online')}</span><b>${booked}</b></div>
            <div class="qd-stat"><span>${L('Nouvelles démos créées', 'New demos created')}</span><b>${created}</b></div>`;

        // Follow-ups
        pending.forEach(q => {
            const views = num(q.views?.count), sent = ms(q.sentAt);
            const name = q.clientCompany || q.clientName || q.number;
            if (views > 0) todo.push({ w: 3, html: `<b>${esc(name)} · ${money(q.subtotal)}</b><span>${L(`Soumission ouverte ${views} fois, dernière fois ${ago(ms(q.views?.lastAt))}, sans réponse`, `Quote opened ${views} time(s), last ${ago(ms(q.views?.lastAt))}, no answer yet`)}</span>`, label: L('Ouvrir', 'Open'), fn: () => openQuote(q.id, q) });
            else if (sent && now - sent > 3 * DAY) todo.push({ w: 2, html: `<b>${esc(name)} · ${money(q.subtotal)}</b><span>${L(`Envoyée ${ago(sent)}, pas encore ouverte`, `Sent ${ago(sent)}, not opened yet`)}</span>`, label: L('Ouvrir', 'Open'), fn: () => openQuote(q.id, q) });
        });
        viewed.forEach(d => todo.push({
            w: 2, html: `<b>${esc(d.clinicName || L('Démo', 'Demo'))}</b><span>${L(`A regardé sa vidéo de démo ${ago(ms(d.video.lastViewAt))}`, `Watched their demo video ${ago(ms(d.video.lastViewAt))}`)}</span>`,
            label: L('Lien de RDV', 'Booking link'), fn: () => window.bookCallFor?.({ demoId: d.id, lang: d.lang === 'en' ? 'en' : 'fr', prefill: { company: d.clinicName || '', email: d.email || '' } })
        }));
        if (ls.docs.length) todo.push({ w: 1, html: `<b>${L(`${ls.docs.length} nouveau(x) prospect(s)`, `${ls.docs.length} new lead(s)`)}</b><span>${L('Pas encore contactés', 'Not contacted yet')}</span>`, label: L('Voir', 'View'), fn: () => { location.hash = '#leads'; } });
    } catch (e) { console.error('[Dashboard] sales', e); }

    summary.todo = todo.length; paintSummary();
    const box = document.getElementById('qd-todo');
    if (!box) return;
    todo.sort((a, b) => b.w - a.w);
    box.innerHTML = todo.length ? todo.slice(0, 6).map(x => `<div class="qd-row"><div class="qd-x">${x.html}</div><button class="qd-btn" data-act="${act(x.fn)}">${esc(x.label)}</button></div>`).join('')
        + (todo.length > 6 ? `<div class="qd-empty">${L(`+ ${todo.length - 6} autres`, `+ ${todo.length - 6} more`)}</div>` : '')
        : `<div class="qd-empty">${L('Rien à relancer pour l\'instant.', 'Nothing to follow up right now.')}</div>`;
}

// ---------- Quick revenue / expense (unchanged) ----------
window.openQuickRevenueModal = () => {
    const host = document.getElementById('dashboard-modal-host');
    host.innerHTML = `
        <div class="crm-modal-overlay" onclick="document.getElementById('dashboard-modal-host').innerHTML=''">
            <div class="crm-modal-content" style="max-width:400px; border-top: 3px solid var(--success);" onclick="event.stopPropagation()">
                <div class="crm-modal-header">
                    <div class="text-h">${t('dash_record_revenue')}</div>
                    <button class="icon-btn" onclick="document.getElementById('dashboard-modal-host').innerHTML=''"><span class="material-icons">close</span></button>
                </div>
                <div class="crm-modal-body">
                    <div class="form-group">
                        <label class="form-label">${t('dash_description')}</label>
                        <input type="text" id="rev-desc" class="form-input" placeholder="${t('dash_description')}">
                    </div>
                    <div class="form-group">
                        <label class="form-label">${t('dash_amount')}</label>
                        <input type="number" id="rev-amount" class="form-input" placeholder="0.00">
                    </div>
                    <div class="form-group mt-2">
                        <label class="form-label-checkbox">
                            <input type="checkbox" id="rev-recurring" class="custom-checkbox"> Make Recurring Monthly
                        </label>
                    </div>
                    <button class="btn btn-primary btn-block mt-3" style="background: var(--success); color: white;" onclick="saveQuickRevenue()">Save Revenue</button>
                </div>
            </div>
        </div>
    `;
};

window.saveQuickRevenue = async () => {
    const description = document.getElementById('rev-desc').value;
    const amount = parseFloat(document.getElementById('rev-amount').value);
    const isRecurring = document.getElementById('rev-recurring').checked;

    if (!description || !amount) {
        if (window.showToast) window.showToast("Please fill in description and amount", "warning");
        return;
    }

    try {
        const collectionName = isRecurring ? "recurring_transactions" : "manual_revenue";
        await addDoc(collection(db, collectionName), {
            description,
            amount,
            type: 'income',
            date: new Date().toISOString(),
            startDate: new Date().toISOString(),
            createdAt: new Date().toISOString()
        });

        document.getElementById('dashboard-modal-host').innerHTML = '';
        if (window.showToast) window.showToast(isRecurring ? "Recurring revenue set" : "Revenue recorded", "success");
        refreshDashboardData();

    } catch (e) {
        console.error(e);
        if (window.showToast) window.showToast("Error saving revenue: " + e.message, "error");
    }
};

window.openQuickExpenseModal = () => {
    const host = document.getElementById('dashboard-modal-host');
    host.innerHTML = `
        <div class="crm-modal-overlay" onclick="document.getElementById('dashboard-modal-host').innerHTML=''">
            <div class="crm-modal-content" style="max-width:400px;" onclick="event.stopPropagation()">
                <div class="crm-modal-header">
                    <div class="text-h">Record Expense</div>
                    <button class="icon-btn" onclick="document.getElementById('dashboard-modal-host').innerHTML=''"><span class="material-icons">close</span></button>
                </div>
                <div class="crm-modal-body">
                    <div class="form-group">
                        <label class="form-label">Description</label>
                        <input type="text" id="exp-desc" class="form-input" placeholder="e.g. Server Hosting">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Amount ($)</label>
                        <input type="number" id="exp-amount" class="form-input" placeholder="0.00">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Category</label>
                        <select id="exp-cat" class="form-input" style="background:var(--bg-dark); color:white;">
                            <option value="Tools">Tools/Software</option>
                            <option value="Marketing">Marketing</option>
                            <option value="Salary">Salary</option>
                            <option value="Rent">Rent/Office</option>
                            <option value="Other">Other</option>
                        </select>
                    </div>
                    <div class="form-group mt-2">
                        <label class="form-label-checkbox">
                            <input type="checkbox" id="exp-recurring" class="custom-checkbox"> Make Recurring Monthly
                        </label>
                    </div>
                    <button class="btn btn-primary btn-block mt-3" onclick="saveQuickExpense()">Save Expense</button>
                </div>
            </div>
        </div>
    `;
};

window.saveQuickExpense = async () => {
    const description = document.getElementById('exp-desc').value;
    const amount = parseFloat(document.getElementById('exp-amount').value);
    const category = document.getElementById('exp-cat').value;
    const isRecurring = document.getElementById('exp-recurring').checked;

    if (!description || !amount) {
        if (window.showToast) window.showToast("Please fill in description and amount", "warning");
        return;
    }

    try {
        const collectionName = isRecurring ? "recurring_transactions" : "expenses";
        await addDoc(collection(db, collectionName), {
            description,
            amount,
            category,
            type: 'expense',
            date: new Date().toISOString(),
            startDate: new Date().toISOString(),
            createdAt: new Date().toISOString()
        });

        document.getElementById('dashboard-modal-host').innerHTML = ''; // Close
        if (window.showToast) window.showToast(isRecurring ? "Recurring expense set" : "Expense recorded", "success");
        refreshDashboardData(); // Reload stats

    } catch (e) {
        console.error(e);
        if (window.showToast) window.showToast("Error saving expense: " + e.message, "error");
    }
};
