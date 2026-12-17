// --- ERP calendar: FullCalendar + live Google Calendar (Quasar calendar and team calendars) ---
// Layout: toolbar (navigation, views, booking link, "more" menu), side panel (mini month, upcoming, filters),
// week grid with event cards colored by kind, detail drawer on click.
import { db, auth } from '../firebase-config.js';
import { collection, getDocs, query } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import '../services/uiService.js'; // the ERP's own dialogs (window.erpConfirm), never the browser's
import { openUnifiedCallModal } from './lead_call_workspace.js?v=2';

// Google Calendar routes require the signed-in staff token
const gFetch = async (url, opts = {}) => fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${(await auth.currentUser?.getIdToken()) || localStorage.getItem('authToken')}` } });

const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1')
    ? 'http://localhost:5000'
    : '';

// Event text comes from Google (invitations from anyone): always escaped
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeHref = (u) => /^https:\/\//i.test(String(u || '')) ? esc(u) : '';

// Kind of an event, for its color: online booking (page /rdv), demo, team member, other Google event
const KINDS = {
    booked: { label: 'Réservé en ligne', color: '#DFA53A' },
    demo: { label: 'Démo', color: '#8B5CF6' },
    google: { label: 'Google Agenda', color: '#3B82F6' },
    team: { label: 'Équipe', color: '#10B981' }
};
const kindOf = (title, props = {}) => props.isTeam ? 'team' : /×\s*Solutions Quasar/i.test(title) ? 'booked' : /d[ée]mo/i.test(title) ? 'demo' : 'google';
const cleanTitle = (title) => String(title || '').replace(/\s*×\s*Solutions Quasar\s*$/i, '');

const fr = (d, o) => new Intl.DateTimeFormat('fr-CA', o).format(d);
const hm = (d) => fr(d, { hour: 'numeric', minute: '2-digit' }).replace(':', ' h ').replace(/ h 00$/, ' h');
const dayLabel = (d) => {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const x = new Date(d); x.setHours(0, 0, 0, 0);
    const diff = Math.round((x - t) / 86400e3);
    if (diff === 0) return 'Aujourd\'hui';
    if (diff === 1) return 'Demain';
    const s = fr(d, { weekday: 'short', day: 'numeric', month: 'short' });
    return s.charAt(0).toUpperCase() + s.slice(1);
};

const STYLE = `
.qcal{display:flex;flex-direction:column;height:100%;min-height:0;gap:14px;color:var(--text-main)}
.qcal button{font-family:inherit}
.qc-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.qc-ib{width:36px;height:36px;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;border:1px solid var(--border);background:var(--bg-card);color:var(--text-main);cursor:pointer}
.qc-ib:hover,.qc-btn:hover{background:var(--bg-card-hover);border-color:rgba(255,255,255,.16)}
.qc-ib .material-icons{font-size:20px}
.qc-btn{height:36px;padding:0 14px;display:inline-flex;align-items:center;gap:6px;border-radius:10px;border:1px solid var(--border);background:var(--bg-card);color:var(--text-main);font-size:.85rem;font-weight:600;cursor:pointer;white-space:nowrap}
.qc-btn .material-icons{font-size:18px}
.qc-btn.gold{background:var(--gold);border-color:var(--gold);color:#0B0D10}
.qc-btn.gold:hover{background:#e9b552;border-color:#e9b552}
.qc-title{font-size:1.35rem;font-weight:700;margin:0 6px;letter-spacing:-.01em;white-space:nowrap}
.qc-status{display:inline-flex;align-items:center;gap:6px;font-size:.75rem;color:var(--text-muted);padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.04);cursor:default}
.qc-status i{width:7px;height:7px;border-radius:50%;background:#64748B}
.qc-status.ok i{background:#10B981}.qc-status.warn{color:#FBBF24;background:rgba(245,158,11,.1)}.qc-status.warn i{background:#F59E0B}
.qc-spacer{flex:1}
.qc-seg{display:inline-flex;padding:3px;border-radius:12px;background:var(--bg-card);border:1px solid var(--border)}
.qc-seg button{border:0;background:none;color:var(--text-muted);padding:6px 12px;border-radius:9px;font-size:.82rem;font-weight:600;cursor:pointer}
.qc-seg button.on{background:rgba(255,255,255,.08);color:var(--text-main)}
.qc-more{position:relative}
.qc-menu{position:absolute;right:0;top:42px;z-index:50;min-width:250px;padding:6px;border-radius:12px;background:#1A1D24;border:1px solid rgba(255,255,255,.1);box-shadow:0 12px 32px rgba(0,0,0,.45);display:none}
.qc-menu.open{display:block}
.qc-menu button{width:100%;display:flex;align-items:center;gap:10px;padding:9px 10px;border:0;background:none;color:var(--text-main);font-size:.85rem;border-radius:8px;cursor:pointer;text-align:left}
.qc-menu button:hover{background:rgba(255,255,255,.06)}
.qc-menu button .material-icons{font-size:18px;color:var(--text-muted)}
.qc-menu hr{border:0;border-top:1px solid var(--border);margin:6px 4px}
.qc-menu .danger,.qc-menu .danger .material-icons{color:#F87171}
.qc-banner{display:none;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-radius:12px;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.25);color:#FBBF24;font-size:.85rem}
.qc-body{flex:1;min-height:0;display:grid;grid-template-columns:232px minmax(0,1fr);gap:14px}
.qc-side{display:flex;flex-direction:column;gap:12px;min-height:0;overflow:auto}
.qc-card{background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:14px}
.qc-card h4{margin:0 0 10px;font-size:.8rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em}
.qc-mini-h{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-weight:700;font-size:.9rem;text-transform:capitalize}
.qc-mini-h button{border:0;background:none;color:var(--text-muted);cursor:pointer;padding:2px;border-radius:6px;display:inline-flex}
.qc-mini-h button:hover{color:var(--text-main);background:rgba(255,255,255,.06)}
.qc-mini{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center;font-size:.72rem}
.qc-mini span{color:var(--text-muted);padding:4px 0;font-weight:600}
.qc-mini button{border:0;background:none;color:var(--text-main);font-size:.75rem;height:26px;border-radius:8px;cursor:pointer;position:relative}
.qc-mini button:hover{background:rgba(255,255,255,.06)}
.qc-mini button.out{color:#4B5563}
.qc-mini button.inview{background:rgba(223,165,58,.1)}
.qc-mini button.today{background:var(--gold);color:#0B0D10;font-weight:700;border-radius:50%;width:26px;justify-self:center}
.qc-mini button.has:after{content:"";position:absolute;bottom:2px;left:50%;width:3px;height:3px;margin-left:-1.5px;border-radius:50%;background:var(--gold)}
.qc-mini button.today.has:after{background:#0B0D10}
.qc-up{display:flex;flex-direction:column}
.qc-up a{display:flex;gap:10px;padding:9px 6px;border-radius:10px;color:inherit;text-decoration:none;cursor:pointer}
.qc-up a:hover{background:rgba(255,255,255,.04)}
.qc-up .bar{width:3px;border-radius:3px;flex:none}
.qc-up b{display:block;font-size:.84rem;font-weight:600;line-height:1.3;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.qc-up small{display:flex;align-items:center;gap:4px;color:var(--text-muted);font-size:.74rem;margin-top:2px}
.qc-up small .material-icons{font-size:14px}
.qc-empty{color:var(--text-muted);font-size:.8rem;padding:4px 6px}
.qc-filter{display:flex;align-items:center;gap:9px;padding:6px;border-radius:8px;font-size:.84rem;cursor:pointer;user-select:none}
.qc-filter:hover{background:rgba(255,255,255,.04)}
.qc-filter i{width:12px;height:12px;border-radius:4px;flex:none;border:2px solid var(--c);background:var(--c)}
.qc-filter.off{color:var(--text-muted)}.qc-filter.off i{background:transparent}
.qc-main{min-height:0;background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:8px 10px 10px;display:flex}
.qcal #calendar-wrapper{flex:1;min-height:600px;height:auto;background:none;border:0;padding:0;border-radius:0}
.qcal .fc{--fc-border-color:rgba(255,255,255,.06);--fc-today-bg-color:rgba(223,165,58,.045);--fc-page-bg-color:transparent;--fc-neutral-bg-color:rgba(255,255,255,.02);--fc-now-indicator-color:#EF4444;font-size:.85rem}
.qcal .fc-theme-standard .fc-scrollgrid{border:0!important}
.qcal .fc-theme-standard th{border:0!important;border-bottom:1px solid rgba(255,255,255,.06)!important}
.qcal .fc-col-header-cell-cushion{padding:8px 4px 10px!important;display:flex!important;flex-direction:column;align-items:center;gap:2px;color:var(--text-main)!important}
.qcal .qc-wd{font-size:.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em}
.qcal .qc-dn{font-size:1.25rem;font-weight:700;width:36px;height:36px;line-height:36px;border-radius:50%;text-align:center}
.qcal .fc-day-today .qc-dn{background:var(--gold);color:#0B0D10}
.qcal .fc-timegrid-slot{height:26px!important}
.qcal .fc-timegrid-slot-minor{border-top-style:dotted!important;border-top-color:rgba(255,255,255,.035)!important}
.qcal .fc-timegrid-slot-label-cushion{font-size:.72rem;color:var(--text-muted);padding-right:10px!important}
.qcal .fc-timegrid-axis-cushion{font-size:.7rem;color:var(--text-muted)}
.qcal .fc-timegrid-now-indicator-line{border-width:2px 0 0!important}
.qcal .fc-timegrid-now-indicator-line:before{content:"";position:absolute;left:-5px;top:-6px;width:10px;height:10px;border-radius:50%;background:#EF4444}
.qcal .fc-timegrid-now-indicator-arrow{display:none}
.qcal .fc-highlight{background:rgba(223,165,58,.12)!important;border-radius:8px}
.qcal .fc-timegrid-event-harness-inset .fc-timegrid-event,.qcal .fc-timegrid-event{box-shadow:none}
.qcal .fc-event.qc-ev{border:0!important;border-radius:9px;background:var(--qc-bg)!important;color:var(--qc-fg)!important;box-shadow:inset 3px 0 0 var(--qc-c);overflow:hidden;cursor:pointer;transition:filter .12s}
.qcal .fc-event.qc-ev:hover{filter:brightness(1.18)}
.qcal .fc-timegrid-event .fc-event-main{padding:4px 7px 4px 9px;color:inherit}
.qcal .qc-ei b{display:block;font-weight:700;font-size:.78rem;line-height:1.25;color:var(--qc-fg)}
.qcal .qc-ei span{display:flex;align-items:center;gap:3px;font-size:.7rem;opacity:.85;margin-top:1px}
.qcal .qc-ei .material-icons{font-size:13px}
.qcal .fc-daygrid-event.qc-ev{padding:2px 6px;margin:1px 3px!important;box-shadow:none;font-size:.74rem}
.qcal .fc-daygrid-event .qc-ei{display:flex;align-items:center;gap:5px;overflow:hidden;white-space:nowrap}
.qcal .fc-daygrid-event .qc-ei b{display:inline;font-weight:600;overflow:hidden;text-overflow:ellipsis}
.qcal .fc-daygrid-event .qc-ei span{margin:0;opacity:.75}
.qcal .fc-daygrid-day-number{font-size:.8rem;font-weight:600;padding:6px 8px!important}
.qcal .fc-day-today .fc-daygrid-day-number{background:var(--gold);color:#0B0D10!important;border-radius:999px;margin:4px;padding:2px 8px!important}
.qcal .fc-daygrid-more-link{color:var(--gold);font-size:.74rem}
.qcal .fc-list{border:0!important}
.qcal .fc-list-day-cushion{background:transparent!important;padding:14px 10px 6px!important}
.qcal .fc-list-day-text,.qcal .fc-list-day-side-text{color:var(--text-main);font-weight:700;text-decoration:none;text-transform:capitalize}
.qcal .fc-list-event td{border:0!important;padding:10px!important}
.qcal .fc-list-event:hover td{background:rgba(255,255,255,.03)!important}
.qcal .fc-list-event-dot{border-color:var(--qc-c)!important}
.qcal .fc-list-event-time{color:var(--text-muted)}
.qcal .fc-list-empty{background:transparent!important;color:var(--text-muted)}
.qcal .fc-scroller::-webkit-scrollbar{width:8px}.qcal .fc-scroller::-webkit-scrollbar-thumb{background:rgba(255,255,255,.08);border-radius:8px}
.qc-drawer-bg{position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.45);display:flex;justify-content:flex-end}
.qc-drawer{width:min(420px,100%);height:100%;background:#15171C;border-left:1px solid var(--border);display:flex;flex-direction:column;animation:qcIn .18s ease-out}
@keyframes qcIn{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}
.qc-dh{padding:18px 20px 14px;border-bottom:1px solid var(--border);display:flex;gap:12px;align-items:flex-start}
.qc-dh h3{margin:6px 0 0;font-size:1.15rem;font-weight:700;line-height:1.3;word-break:break-word}
.qc-chip{display:inline-flex;align-items:center;gap:6px;font-size:.72rem;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--qc-bg);color:var(--qc-fg)}
.qc-chip i{width:6px;height:6px;border-radius:50%;background:var(--qc-c)}
.qc-db{flex:1;overflow:auto;padding:16px 20px;display:flex;flex-direction:column;gap:16px}
.qc-row{display:flex;gap:12px;font-size:.88rem;color:#CBD5E1}
.qc-row .material-icons{font-size:20px;color:var(--text-muted)}
.qc-row small{display:block;color:var(--text-muted);font-size:.76rem}
.qc-desc{white-space:pre-wrap;color:#94A3B8;font-size:.84rem;line-height:1.5;word-break:break-word}
.qc-df{padding:14px 20px;border-top:1px solid var(--border);display:flex;gap:8px;flex-wrap:wrap}
.qc-confirm{display:none;padding:12px;border-radius:12px;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.3);color:#FCA5A5;font-size:.84rem}
@media (max-width:1100px){.qc-body{grid-template-columns:minmax(0,1fr)}.qc-side{display:none}}
@media (max-width:640px){.qc-title{font-size:1.05rem;width:100%;order:-1;margin:0}.qc-status{display:none}.qc-seg button{padding:6px 9px}.qc-btn.gold .lbl{display:none}.qc-main{padding:4px}}
`;

const CAL_STATE = { hidden: new Set(), members: new Map(), events: [] };

export async function initCalendar() {
    const container = document.getElementById('view-calendar');
    if (!document.getElementById('qcal-style')) document.head.insertAdjacentHTML('beforeend', `<style id="qcal-style">${STYLE}</style>`);
    container.innerHTML = `
    <div class="qcal">
        <div class="qc-top">
            <button class="qc-ib" data-nav="prev" title="Précédent"><span class="material-icons">chevron_left</span></button>
            <button class="qc-ib" data-nav="next" title="Suivant"><span class="material-icons">chevron_right</span></button>
            <button class="qc-btn" data-nav="today">Aujourd'hui</button>
            <h2 class="qc-title" id="qc-title"></h2>
            <span class="qc-status" id="cal-google-badge"><i></i><span id="cal-google-text">Google Agenda…</span></span>
            <span class="qc-spacer"></span>
            <div class="qc-seg" id="qc-views">
                <button data-view="timeGridDay">Jour</button><button data-view="timeGridWeek">Semaine</button><button data-view="dayGridMonth">Mois</button><button data-view="listWeek">Liste</button>
            </div>
            <button class="qc-btn gold" onclick="window.bookingUi('link')" title="Lien personnel à envoyer à un prospect"><span class="material-icons">link</span><span class="lbl">Lien de réservation</span></button>
            <div class="qc-more">
                <button class="qc-ib" id="qc-more-btn" title="Plus d'actions"><span class="material-icons">more_horiz</span></button>
                <div class="qc-menu" id="qc-menu">
                    <button onclick="window.bookingUi('admin')"><span class="material-icons">event_available</span>Réservation en ligne (page /rdv)</button>
                    <button id="cal-btn-settings" onclick="window.openBookingSettingsModal()"><span class="material-icons">schedule</span>Horaires réservables</button>
                    <button id="cal-btn-sync" onclick="window.refreshAllCalendarEvents()"><span class="material-icons">sync</span><span>Synchroniser</span></button>
                    <hr>
                    <button id="cal-btn-google-connect" onclick="window.connectGoogleCalendar()" style="display:none"><span class="material-icons">link</span>Connecter Google Agenda</button>
                    <button id="cal-btn-google-disconnect" class="danger" onclick="window.disconnectGoogleCalendar()" style="display:none"><span class="material-icons">link_off</span>Déconnecter Google Agenda</button>
                </div>
            </div>
        </div>
        <div class="qc-banner" id="cal-unconnected-banner">
            <div><strong>Google Agenda non connecté.</strong> Connectez-le pour voir et synchroniser vos rendez-vous.</div>
            <button class="qc-btn" onclick="window.connectGoogleCalendar()">Connecter</button>
        </div>
        <div class="qc-body">
            <aside class="qc-side">
                <div class="qc-card"><div class="qc-mini-h"><span id="qc-mini-t"></span><span><button data-mini="-1" title="Mois précédent"><span class="material-icons" style="font-size:18px">chevron_left</span></button><button data-mini="1" title="Mois suivant"><span class="material-icons" style="font-size:18px">chevron_right</span></button></span></div><div class="qc-mini" id="qc-mini"></div></div>
                <div class="qc-card"><h4>À venir</h4><div class="qc-up" id="qc-up"><div class="qc-empty">Chargement…</div></div></div>
                <div class="qc-card"><h4>Afficher</h4><div id="qc-filters"></div></div>
            </aside>
            <div class="qc-main"><div id="calendar-wrapper"></div></div>
        </div>
    </div>`;

    window.isGoogleCalendarConnected = false;

    // Online booking screens (booking_admin.js), loaded on first use
    window.bookingUi = async (what, arg) => {
        const m = await import('./booking_admin.js?v=2');
        return what === 'admin' ? m.openBookingAdmin() : what === 'event' ? m.showTeamEvent(arg) : m.openBookingLink(arg || {});
    };

    if (window.location.search.includes('google=connected') || window.location.hash.includes('google=connected')) {
        setTimeout(() => window.showToast?.('Google Agenda connecté.', 'success'), 500);
    }

    // Clients for the "new appointment" selector
    window.allClients = [];
    try {
        const clSnap = await getDocs(query(collection(db, 'clients')));
        clSnap.forEach(doc => window.allClients.push({ id: doc.id, ...doc.data() }));
    } catch (_) { }

    // Google connection state
    gFetch(`${API_BASE}/api/integrations/google/status`).then(r => r.json()).then(data => {
        const badge = document.getElementById('cal-google-badge');
        const text = document.getElementById('cal-google-text');
        const show = (id, on) => { const el = document.getElementById(id); if (el) el.style.display = on ? '' : 'none'; };
        window.isGoogleCalendarConnected = !!data.connected;
        badge?.classList.toggle('ok', !!data.connected);
        badge?.classList.toggle('warn', !data.connected);
        if (badge) badge.title = data.email || '';
        if (text) text.textContent = data.connected ? 'Google Agenda synchronisé' : data.expired ? 'Connexion Google expirée' : 'Google Agenda non connecté';
        show('cal-btn-google-disconnect', data.connected);
        show('cal-btn-google-connect', !data.connected);
        const banner = document.getElementById('cal-unconnected-banner');
        if (banner) banner.style.display = data.connected ? 'none' : 'flex';
        if (data.connected) { window.currentCalendar?.refetchEvents(); loadUpcoming(); }
    }).catch(() => { });

    const calendarEl = document.getElementById('calendar-wrapper');
    if (typeof FullCalendar === 'undefined') {
        container.innerHTML = `<div class="text-danger">Le calendrier n'a pas pu se charger. Rechargez la page.</div>`;
        return;
    }

    const mobile = window.matchMedia('(max-width: 640px)').matches;
    const headerDay = (arg) => ({ html: `<span class="qc-wd">${esc(fr(arg.date, { weekday: 'short' }).replace('.', ''))}</span><span class="qc-dn">${arg.date.getDate()}</span>` });

    const calendar = new FullCalendar.Calendar(calendarEl, {
        locale: 'fr',
        firstDay: 1,
        initialView: mobile ? 'listWeek' : 'timeGridWeek',
        headerToolbar: false,
        height: '100%',
        expandRows: true,
        editable: true,
        selectable: true,
        selectMirror: true,
        nowIndicator: true,
        dayMaxEvents: 3,
        slotMinTime: '07:00:00',
        slotMaxTime: '21:00:00',
        scrollTime: `${String(Math.max(7, new Date().getHours() - 1)).padStart(2, '0')}:00:00`,
        slotDuration: '00:30:00',
        slotLabelFormat: { hour: 'numeric', minute: '2-digit', omitZeroMinute: true },
        allDayText: 'Journée',
        noEventsText: 'Aucun rendez-vous cette semaine',
        views: {
            timeGridWeek: { dayHeaderContent: headerDay },
            timeGridDay: { dayHeaderContent: headerDay },
            dayGridMonth: { dayHeaderFormat: { weekday: 'short' } }
        },
        events: async function (fetchInfo, successCallback) {
            try {
                const range = `timeMin=${encodeURIComponent(fetchInfo.startStr)}&timeMax=${encodeURIComponent(fetchInfo.endStr)}`;
                const [main, team] = await Promise.all([
                    gFetch(`${API_BASE}/api/integrations/google/events?${range}`).then(r => r.json()).catch(() => ({})),
                    gFetch(`${API_BASE}/api/booking/team-events?${range}`).then(r => r.json()).catch(() => ({}))
                ]);
                const events = [...(main.success && Array.isArray(main.events) ? main.events : []), ...(team.success && Array.isArray(team.events) ? team.events : [])];
                successCallback(events);
            } catch (err) {
                console.warn('[Calendar] events:', err.message);
                successCallback([]);
            }
        },
        // Our own colors: by kind (team events keep their member's color)
        eventDataTransform: (e) => {
            const props = e.extendedProps || {};
            const kind = kindOf(e.title, props);
            const memberColor = kind === 'team' ? (e.color || KINDS.team.color) : null;
            if (kind === 'team' && props.memberId) CAL_STATE.members.set(props.memberId, { name: props.memberName || 'Équipe', color: memberColor });
            const hidden = CAL_STATE.hidden.has(kind) || (kind === 'team' && CAL_STATE.hidden.has(`m:${props.memberId}`));
            const { color, textColor, backgroundColor, borderColor, ...rest } = e;
            return { ...rest, display: hidden ? 'none' : 'auto', classNames: ['qc-ev', `qc-${kind}`], extendedProps: { ...props, kind, memberColor } };
        },
        eventDidMount: (info) => paintEvent(info.el, info.event),
        eventContent: (arg) => {
            const e = arg.event, p = e.extendedProps || {};
            const title = esc(cleanTitle(e.title));
            const icon = p.meetLink ? '<span class="material-icons">videocam</span>' : p.prospectPhone ? '<span class="material-icons">call</span>' : '';
            if (arg.view.type.startsWith('list')) return { html: `${title}${p.memberName && p.kind === 'team' ? ` <span style="color:var(--text-muted)">· ${esc(p.memberName)}</span>` : ''}` };
            if (arg.view.type === 'dayGridMonth') return { html: `<div class="qc-ei">${e.allDay ? '' : `<span>${esc(hm(e.start))}</span>`}<b>${title}</b></div>` };
            const time = e.allDay ? '' : `${hm(e.start)}${e.end ? ` – ${hm(e.end)}` : ''}`;
            return { html: `<div class="qc-ei"><b>${title}</b><span>${icon}${esc(time)}</span></div>` };
        },
        datesSet: () => { paintTitle(); paintMini(); paintViews(); },
        eventsSet: (events) => { CAL_STATE.events = events; paintMini(); paintFilters(); },
        select: function (arg) {
            const modalHtml = `
            <div class="crm-modal-overlay" id="cal-modal-overlay" onclick="closeCalModal()">
                <div class="crm-modal-content" onclick="event.stopPropagation()">
                    <div class="crm-modal-header">
                        <div class="text-h">Nouveau rendez-vous</div>
                        <button class="icon-btn" onclick="closeCalModal()"><span class="material-icons">close</span></button>
                    </div>
                    <div class="crm-modal-body">
                        <div style="font-size:.85rem;color:var(--text-muted);margin-bottom:14px;">${esc(dayLabel(arg.start))} · ${arg.allDay ? 'Journée' : `${esc(hm(arg.start))} – ${esc(hm(arg.end))}`}</div>
                        <div class="form-group" style="margin-bottom:12px;">
                            <label class="form-label">Client / prospect</label>
                            <select id="cal-event-client" class="form-input">
                                <option value="">Aucun (facultatif)</option>
                                ${(window.allClients || []).map(c => `<option value="${esc(c.id)}">${esc(c.name || c.displayName || c.email || 'Client')}</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group" style="margin-bottom:12px;">
                            <label class="form-label">Titre</label>
                            <input type="text" id="cal-event-title" class="form-input" placeholder="Appel découverte">
                        </div>
                        <div class="form-group" style="margin-bottom:12px;">
                            <label class="form-label">Service / objet</label>
                            <input type="text" id="cal-event-service" class="form-input" placeholder="Site web, agent IA, ERP…">
                        </div>
                        <div class="form-group" style="margin-bottom:12px;">
                            <label class="form-label">Cellulaire du client (rappels texto)</label>
                            <input type="tel" id="cal-event-phone" class="form-input" placeholder="+15061234567">
                        </div>
                        <div class="form-group" style="margin-bottom:12px;">
                            <label class="form-label">Lien de visioconférence</label>
                            <input type="text" id="cal-event-meet" class="form-input" placeholder="Lien Google Meet (facultatif)">
                        </div>
                        <label style="display:flex;align-items:center;gap:10px;cursor:pointer;background:rgba(223,165,58,.08);padding:10px 12px;border-radius:10px;border:1px solid rgba(223,165,58,.2);">
                            <input type="checkbox" id="cal-event-reminders" checked style="accent-color:var(--gold);width:18px;height:18px;">
                            <span><span style="font-size:.85rem;font-weight:700;color:var(--gold);">Rappels par texto</span><br><span class="text-xs text-muted">24 h avant, 1 h avant et à l'heure (avec le lien Meet)</span></span>
                        </label>
                    </div>
                    <div class="crm-modal-footer">
                        <button class="btn btn-secondary" onclick="closeCalModal()">Annuler</button>
                        <button class="btn btn-primary" onclick="saveCalEvent('${arg.startStr}', '${arg.endStr}', ${arg.allDay})">Enregistrer</button>
                    </div>
                </div>
            </div>`;
            document.getElementById('cal-modal-host')?.remove();
            const host = document.createElement('div');
            host.id = 'cal-modal-host';
            host.innerHTML = modalHtml;
            document.body.appendChild(host);
            setTimeout(() => document.getElementById('cal-event-title')?.focus(), 50);
            calendar.unselect();
        },
        eventClick: (arg) => { arg.jsEvent.preventDefault(); openEventDrawer(arg.event); },
        eventDrop: (info) => moveEvent(info, true),
        eventResize: (info) => moveEvent(info, false)
    });

    window.currentCalendar = calendar; // before render: datesSet (title, mini month) runs during it
    calendar.render();

    // Toolbar
    container.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => { const a = b.dataset.nav; a === 'prev' ? calendar.prev() : a === 'next' ? calendar.next() : calendar.today(); });
    container.querySelectorAll('[data-view]').forEach(b => b.onclick = () => calendar.changeView(b.dataset.view));
    const menu = document.getElementById('qc-menu');
    document.getElementById('qc-more-btn').onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); };
    menu.onclick = () => menu.classList.remove('open');
    if (!window._qcMenuClose) { window._qcMenuClose = true; document.addEventListener('click', () => document.getElementById('qc-menu')?.classList.remove('open')); }
    container.querySelectorAll('[data-mini]').forEach(b => b.onclick = () => { miniMonth = new Date(miniMonth.getFullYear(), miniMonth.getMonth() + Number(b.dataset.mini), 1); paintMini(); });

    // Live sync: refetch every 30 s while visible, and when coming back to the tab
    if (window._calSyncInterval) clearInterval(window._calSyncInterval);
    window._calSyncInterval = setInterval(() => {
        if (window.currentCalendar && window.isGoogleCalendarConnected && !document.hidden && document.getElementById('qc-title')) {
            window.currentCalendar.refetchEvents();
            loadUpcoming();
        }
    }, 30000);
    if (!window._calFocusListenerAdded) {
        const triggerLiveSync = () => { if (window.currentCalendar && window.isGoogleCalendarConnected && document.getElementById('qc-title')) { window.currentCalendar.refetchEvents(); loadUpcoming(); } };
        window.addEventListener('focus', triggerLiveSync);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) triggerLiveSync(); });
        window._calFocusListenerAdded = true;
    }

    loadUpcoming();
    setTimeout(() => calendar.updateSize(), 200);
}

// ---------- Side panel and toolbar painting ----------
let miniMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

function paintEvent(el, event) {
    const p = event.extendedProps || {};
    const c = p.kind === 'team' ? (p.memberColor || KINDS.team.color) : (KINDS[p.kind] || KINDS.google).color;
    el.style.setProperty('--qc-c', c);
    el.style.setProperty('--qc-bg', `color-mix(in srgb, ${c} 20%, #15171C)`);
    el.style.setProperty('--qc-fg', `color-mix(in srgb, ${c} 45%, #FFFFFF)`);
    el.title = cleanTitle(event.title);
}

function paintTitle() {
    const cal = window.currentCalendar, el = document.getElementById('qc-title');
    if (!cal || !el) return;
    const v = cal.view, s = v.currentStart, e = new Date(v.currentEnd.getTime() - 86400e3);
    let t;
    if (v.type === 'dayGridMonth') t = fr(s, { month: 'long', year: 'numeric' });
    else if (v.type === 'timeGridDay') t = fr(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    else if (s.getMonth() === e.getMonth()) t = `${s.getDate()} – ${fr(e, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    else t = `${fr(s, { day: 'numeric', month: 'short' })} – ${fr(e, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    el.textContent = t.charAt(0).toUpperCase() + t.slice(1);
}

function paintViews() {
    const type = window.currentCalendar?.view.type;
    document.querySelectorAll('#qc-views [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === type));
}

function paintMini() {
    const box = document.getElementById('qc-mini'), head = document.getElementById('qc-mini-t'), cal = window.currentCalendar;
    if (!box || !cal) return;
    head.textContent = fr(miniMonth, { month: 'long', year: 'numeric' });
    const first = new Date(miniMonth), start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7)); // weeks start on Monday
    const today = new Date().toDateString();
    const vs = cal.view.currentStart.getTime(), ve = cal.view.currentEnd.getTime();
    const busy = new Set((CAL_STATE.events || []).filter(e => e.display !== 'none' && e.start).map(e => e.start.toDateString()));
    let html = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(d => `<span>${d}</span>`).join('');
    for (let i = 0; i < 42; i++) {
        const d = new Date(start); d.setDate(start.getDate() + i);
        const cls = [d.getMonth() !== miniMonth.getMonth() ? 'out' : '', d.toDateString() === today ? 'today' : '', d.getTime() >= vs && d.getTime() < ve && cal.view.type !== 'dayGridMonth' ? 'inview' : '', busy.has(d.toDateString()) ? 'has' : ''].filter(Boolean).join(' ');
        html += `<button class="${cls}" data-d="${d.toISOString()}">${d.getDate()}</button>`;
    }
    box.innerHTML = html;
    box.querySelectorAll('[data-d]').forEach(b => b.onclick = () => cal.gotoDate(new Date(b.dataset.d)));
}

function paintFilters() {
    const box = document.getElementById('qc-filters');
    if (!box) return;
    const rows = [['booked', KINDS.booked.label, KINDS.booked.color], ['demo', KINDS.demo.label, KINDS.demo.color], ['google', KINDS.google.label, KINDS.google.color]];
    for (const [id, m] of CAL_STATE.members) rows.push([`m:${id}`, m.name, m.color || KINDS.team.color]);
    box.innerHTML = rows.map(([k, label, c]) => `<div class="qc-filter ${CAL_STATE.hidden.has(k) ? 'off' : ''}" data-k="${esc(k)}" style="--c:${esc(c)}"><i></i>${esc(label)}</div>`).join('');
    box.querySelectorAll('[data-k]').forEach(el => el.onclick = () => {
        const k = el.dataset.k;
        CAL_STATE.hidden.has(k) ? CAL_STATE.hidden.delete(k) : CAL_STATE.hidden.add(k);
        for (const e of window.currentCalendar.getEvents()) {
            const p = e.extendedProps || {};
            const off = CAL_STATE.hidden.has(p.kind) || (p.kind === 'team' && CAL_STATE.hidden.has(`m:${p.memberId}`));
            e.setProp('display', off ? 'none' : 'auto');
        }
        paintFilters(); paintMini();
    });
}

async function loadUpcoming() {
    const box = document.getElementById('qc-up');
    if (!box) return;
    const from = new Date(), to = new Date(Date.now() + 14 * 86400e3);
    const range = `timeMin=${encodeURIComponent(from.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}`;
    try {
        const [main, team] = await Promise.all([
            gFetch(`${API_BASE}/api/integrations/google/events?${range}`).then(r => r.json()).catch(() => ({})),
            gFetch(`${API_BASE}/api/booking/team-events?${range}`).then(r => r.json()).catch(() => ({}))
        ]);
        const list = [...(main.events || []), ...(team.events || [])]
            .filter(e => e.start && !e.allDay && new Date(e.end || e.start) > from)
            .sort((a, b) => new Date(a.start) - new Date(b.start)).slice(0, 6);
        if (!document.getElementById('qc-up')) return;
        if (!list.length) { box.innerHTML = '<div class="qc-empty">Rien de prévu dans les 2 prochaines semaines.</div>'; return; }
        box.innerHTML = list.map((e, i) => {
            const p = e.extendedProps || {}, kind = kindOf(e.title, p);
            const c = kind === 'team' ? (e.color || KINDS.team.color) : KINDS[kind].color;
            const s = new Date(e.start);
            return `<a data-i="${i}"><span class="bar" style="background:${esc(c)}"></span><span style="min-width:0"><b>${esc(cleanTitle(e.title))}</b><small>${esc(dayLabel(s))} · ${esc(hm(s))}${p.meetLink ? ' · <span class="material-icons">videocam</span>Meet' : ''}</small></span></a>`;
        }).join('');
        box.querySelectorAll('[data-i]').forEach(a => a.onclick = () => {
            const e = list[+a.dataset.i];
            window.currentCalendar?.gotoDate(new Date(e.start));
            // The new week may still be loading: try now, then once its events are in
            const open = () => { const ev = window.currentCalendar?.getEventById(e.id); if (ev) openEventDrawer(ev); return !!ev; };
            if (!open()) setTimeout(open, 900);
        });
    } catch (_) { box.innerHTML = '<div class="qc-empty">Rendez-vous indisponibles.</div>'; }
}

// ---------- Detail drawer ----------
function openEventDrawer(event) {
    const p = event.extendedProps || {};
    const kind = p.kind || kindOf(event.title, p);
    const c = kind === 'team' ? (p.memberColor || KINDS.team.color) : KINDS[kind].color;
    const eventId = event.id || p.googleEventId;
    const editable = kind !== 'team' && !!eventId;
    const when = event.allDay ? `${dayLabel(event.start)} · journée` : `${dayLabel(event.start)} · ${hm(event.start)}${event.end ? ` – ${hm(event.end)}` : ''}`;
    const dateLong = fr(event.start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const meet = safeHref(p.meetLink), gl = safeHref(p.htmlLink);
    closeCalModal();
    const host = document.createElement('div');
    host.id = 'cal-modal-host';
    host.innerHTML = `
    <div class="qc-drawer-bg" id="cal-modal-overlay">
        <div class="qc-drawer" style="--qc-c:${esc(c)};--qc-bg:color-mix(in srgb, ${esc(c)} 20%, #15171C);--qc-fg:color-mix(in srgb, ${esc(c)} 45%, #FFFFFF)">
            <div class="qc-dh">
                <div style="flex:1;min-width:0">
                    <span class="qc-chip"><i></i>${esc(kind === 'team' ? (p.memberName || 'Équipe') : KINDS[kind].label)}</span>
                    <h3>${esc(cleanTitle(event.title))}</h3>
                </div>
                <button class="qc-ib" data-x title="Fermer"><span class="material-icons">close</span></button>
            </div>
            <div class="qc-db">
                <div class="qc-row"><span class="material-icons">schedule</span><div>${esc(when)}<small>${esc(dateLong)}</small></div></div>
                ${p.prospectName ? `<div class="qc-row"><span class="material-icons">person</span><div>${esc(p.prospectName)}</div></div>` : ''}
                ${p.prospectPhone ? `<div class="qc-row"><span class="material-icons">call</span><div><button type="button" data-call-prospect style="background:none;border:none;padding:0;color:var(--gold);font:inherit;font-weight:600;cursor:pointer;text-decoration:underline;" title="Appeler depuis l'ERP (Twilio WebRTC)">${esc(p.prospectPhone)}</button></div></div>` : ''}
                ${p.location ? `<div class="qc-row"><span class="material-icons">place</span><div>${esc(p.location)}</div></div>` : ''}
                ${p.remindersActive ? `<div class="qc-row"><span class="material-icons" style="color:var(--gold)">notifications_active</span><div>Rappels texto actifs<small>24 h avant, 1 h avant et à l'heure</small></div></div>` : ''}
                ${meet ? `<a class="qc-btn gold" href="${meet}" target="_blank" rel="noopener" style="align-self:flex-start;text-decoration:none"><span class="material-icons">videocam</span>Rejoindre Google Meet</a>` : ''}
                ${p.description ? `<div><div style="font-size:.76rem;color:var(--text-muted);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Notes</div><div class="qc-desc">${esc(p.description)}</div></div>` : ''}
                ${gl ? `<a href="${gl}" target="_blank" rel="noopener" style="color:#93C5FD;font-size:.84rem">Ouvrir dans Google Agenda ↗</a>` : ''}
                <div class="qc-confirm" id="cal-delete-confirm-box">
                    Supprimer ce rendez-vous de Google Agenda et annuler ses rappels ?
                    <div style="display:flex;gap:8px;margin-top:10px">
                        <button class="btn btn-xs btn-danger" data-del-ok>Supprimer</button>
                        <button class="btn btn-xs btn-secondary" data-del-no>Annuler</button>
                    </div>
                </div>
            </div>
            ${editable ? `<div class="qc-df">
                <button class="qc-btn" data-edit><span class="material-icons">edit</span>Modifier</button>
                <span style="flex:1"></span>
                <button class="qc-btn" data-del style="color:#F87171"><span class="material-icons">delete_outline</span>Supprimer</button>
            </div>` : ''}
        </div>
    </div>`;
    document.body.appendChild(host);
    const bg = host.querySelector('.qc-drawer-bg');
    bg.onclick = (e) => { if (e.target === bg) closeCalModal(); };
    host.querySelector('[data-x]').onclick = closeCalModal;
    const onKey = (e) => { if (e.key === 'Escape') { closeCalModal(); document.removeEventListener('keydown', onKey); } };
    document.addEventListener('keydown', onKey);
    host.querySelector('[data-call-prospect]')?.addEventListener('click', () => openUnifiedCallModal({
        id: p.leadId || null,
        phone: p.prospectPhone,
        business_name: p.prospectName || cleanTitle(event.title),
        dm_name: p.prospectName || '',
        email: p.prospectEmail || ''
    }));
    host.querySelector('[data-edit]')?.addEventListener('click', () => window.openEditEventModal(eventId));
    host.querySelector('[data-del]')?.addEventListener('click', () => { host.querySelector('#cal-delete-confirm-box').style.display = 'block'; });
    host.querySelector('[data-del-no]')?.addEventListener('click', () => { host.querySelector('#cal-delete-confirm-box').style.display = 'none'; });
    host.querySelector('[data-del-ok]')?.addEventListener('click', () => window.confirmDeleteGoogleCalEvent(eventId));
}

async function moveEvent(info, withStart) {
    const eventId = info.event.id || info.event.extendedProps?.googleEventId;
    if (!eventId || info.event.extendedProps?.kind === 'team') { info.revert(); return; }
    try {
        const body = withStart ? { start: info.event.start.toISOString(), end: info.event.end ? info.event.end.toISOString() : null } : { end: info.event.end ? info.event.end.toISOString() : null };
        const res = await gFetch(`${API_BASE}/api/integrations/google/events/${encodeURIComponent(eventId)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Échec');
        window.showToast?.(withStart ? 'Rendez-vous déplacé.' : 'Durée modifiée.', 'success');
        window.currentCalendar?.refetchEvents();
        loadUpcoming();
    } catch (err) {
        info.revert();
        window.showToast?.(`Google Agenda : ${err.message}`, 'error');
    }
}

// --- GLOBAL HELPERS FOR CALENDAR MODAL ---
window.closeCalModal = () => {
    const host = document.getElementById('cal-modal-host');
    if (host) host.remove();
};

window.saveCalEvent = async (start, end, allDay) => {
    const title = document.getElementById('cal-event-title')?.value.trim();
    const clientId = document.getElementById('cal-event-client')?.value || "";
    const service = document.getElementById('cal-event-service')?.value.trim() || "";
    const phone = document.getElementById('cal-event-phone')?.value.trim() || "";
    const meetLink = document.getElementById('cal-event-meet')?.value.trim() || "";
    const remindersEnabled = document.getElementById('cal-event-reminders')?.checked || false;

    if (!title) {
        window.showToast?.("Veuillez saisir un titre.", "warning");
        return;
    }

    let finalTitle = title;
    let prospectName = title;
    if (clientId && window.allClients) {
        const cl = window.allClients.find(c => c.id === clientId);
        if (cl) {
            prospectName = cl.name || cl.displayName || 'Client';
            finalTitle = `${title} (${prospectName})`;
        }
    }

    const eventPayload = {
        title: finalTitle,
        start: start,
        end: end || new Date(new Date(start).getTime() + 45 * 60 * 1000).toISOString(),
        service: service,
        phone: phone,
        meetLink: meetLink
    };

    try {
        window.showToast?.("Envoi du rendez-vous à Google Calendar...", "info");

        // 1. If reminders enabled, schedule through backend reminder engine
        if (remindersEnabled && phone) {
            const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
            await gFetch(`${API_BASE}/api/appointments/schedule`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    leadId: clientId || null,
                    prospectName: prospectName,
                    prospectPhone: phone,
                    appointmentTime: start,
                    meetLink: meetLink,
                    notes: service
                })
            });
            window.showToast?.("✓ RDV créé dans Google Calendar ! Rappels SMS et alerte mobile activés.", "success");
        } else {
            // Direct insert into Google Calendar
            const resp = await gFetch(`${API_BASE}/api/integrations/google/sync-event`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ event: eventPayload })
            });
            const data = await resp.json();
            if (data.success) {
                window.showToast?.("✓ Événement enregistré dans Google Calendar avec succès !", "success");
            } else {
                throw new Error(data.error || "Échec d'enregistrement Google");
            }
        }

        // Live real-time refetch from Google Calendar
        if (window.currentCalendar) {
            window.currentCalendar.refetchEvents();
        }
    } catch (err) {
        console.error("Error creating Google Calendar event:", err);
        window.showToast?.(`Erreur Google Calendar : ${err.message}`, "error");
    }

    closeCalModal();
};

window.confirmDeleteGoogleCalEvent = async (eventId) => {
    if (!eventId) return;

    try {
        window.showToast?.("Suppression dans Google Calendar...", "info");
        const resp = await gFetch(`${API_BASE}/api/integrations/google/events/${encodeURIComponent(eventId)}`, {
            method: 'DELETE'
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast?.("✓ Événement supprimé de Google Calendar avec succès.", "success");
            if (window.currentCalendar) {
                window.currentCalendar.refetchEvents();
            }
        } else {
            throw new Error(data.error || "Erreur de suppression");
        }
    } catch (e) {
        console.error("Error deleting event:", e);
        window.showToast?.(`Erreur de suppression : ${e.message}`, "error");
    }
    closeCalModal();
};

window.openEditEventModal = (eventId) => {
    if (!window.currentCalendar || !eventId) return;
    const event = window.currentCalendar.getEventById(eventId) || 
                  window.currentCalendar.getEvents().find(e => e.id === eventId || e.extendedProps?.googleEventId === eventId);
    if (!event) {
        window.showToast?.("Impossible de charger les données de cet événement.", "warning");
        return;
    }

    const extended = event.extendedProps || {};
    const pad = n => String(n).padStart(2, '0');
    const toDatetimeLocal = (d) => {
        if (!d) return '';
        const dt = new Date(d);
        return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
    };

    const startVal = toDatetimeLocal(event.start);
    const endVal = toDatetimeLocal(event.end || new Date(event.start.getTime() + 45 * 60 * 1000));

    const editHtml = `
    <div class="crm-modal-overlay" id="cal-modal-overlay" onclick="closeCalModal()">
        <div class="crm-modal-content" onclick="event.stopPropagation()" style="max-width:540px;">
            <div class="crm-modal-header">
                <div class="text-h">✏️ Modifier le Rendez-vous</div>
                <button class="icon-btn" onclick="closeCalModal()"><span class="material-icons">close</span></button>
            </div>
            <div class="crm-modal-body">
                <div class="form-group" style="margin-bottom:12px;">
                    <label class="form-label" style="font-weight:600; color:#F8FAFC;">Titre de l'événement</label>
                    <input type="text" id="cal-edit-title" class="form-input" value="${(event.title || '').replace(/"/g, '&quot;')}" autofocus>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
                    <div class="form-group">
                        <label class="form-label" style="font-weight:600; color:#F8FAFC;">Début</label>
                        <input type="datetime-local" id="cal-edit-start" class="form-input" value="${startVal}">
                    </div>
                    <div class="form-group">
                        <label class="form-label" style="font-weight:600; color:#F8FAFC;">Fin</label>
                        <input type="datetime-local" id="cal-edit-end" class="form-input" value="${endVal}">
                    </div>
                </div>
                <div class="form-group" style="margin-bottom:12px;">
                    <label class="form-label" style="font-weight:600; color:#F8FAFC;">Numéro Mobile du Prospect (pour Rappels SMS)</label>
                    <input type="tel" id="cal-edit-phone" class="form-input" value="${(extended.prospectPhone || '').replace(/"/g, '&quot;')}" placeholder="+15061234567">
                </div>
                <div class="form-group" style="margin-bottom:12px;">
                    <label class="form-label" style="font-weight:600; color:#F8FAFC;">Description / Notes</label>
                    <textarea id="cal-edit-desc" class="form-input" rows="3" placeholder="Notes, service ou sujet...">${(extended.description || '').replace(/</g, '&lt;')}</textarea>
                </div>
                ${extended.meetLink ? `
                <div style="margin-bottom:12px; background:rgba(59,130,246,0.08); padding:8px 12px; border-radius:6px; border:1px solid rgba(59,130,246,0.2); font-size:0.8rem; color:#93C5FD;">
                    📹 <strong>Google Meet :</strong> ${extended.meetLink}
                </div>` : ''}
            </div>
            <div class="crm-modal-footer">
                <button class="btn btn-secondary" onclick="closeCalModal()">Annuler</button>
                <button class="btn btn-primary" onclick="updateGoogleCalEvent('${eventId}')">Enregistrer dans Google Calendar</button>
            </div>
        </div>
    </div>`;

    const existing = document.getElementById('cal-modal-host');
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = 'cal-modal-host';
    host.innerHTML = editHtml;
    document.body.appendChild(host);
};

window.updateGoogleCalEvent = async (eventId) => {
    if (!eventId) return;
    const title = document.getElementById('cal-edit-title')?.value.trim();
    const start = document.getElementById('cal-edit-start')?.value;
    const end = document.getElementById('cal-edit-end')?.value;
    const phone = document.getElementById('cal-edit-phone')?.value.trim();
    const description = document.getElementById('cal-edit-desc')?.value.trim();

    if (!title) {
        window.showToast?.("Veuillez saisir un titre.", "warning");
        return;
    }
    if (!start) {
        window.showToast?.("Veuillez choisir une heure de début.", "warning");
        return;
    }

    try {
        window.showToast?.("Mise à jour dans Google Calendar en cours...", "info");
        const resp = await gFetch(`${API_BASE}/api/integrations/google/events/${encodeURIComponent(eventId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title,
                start: new Date(start).toISOString(),
                end: end ? new Date(end).toISOString() : null,
                phone: phone || undefined,
                description
            })
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast?.("✓ Rendez-vous synchronisé avec succès dans Google Agenda !", "success");
            if (window.currentCalendar) {
                window.currentCalendar.refetchEvents();
            }
        } else {
            throw new Error(data.error || "Erreur lors de la mise à jour");
        }
    } catch (err) {
        console.error("Error updating Google Calendar event:", err);
        window.showToast?.(`Erreur de mise à jour : ${err.message}`, "error");
    }

    closeCalModal();
};

window.refreshAllCalendarEvents = async () => {
    if (!window.currentCalendar) return;
    const btn = document.getElementById('cal-btn-sync');
    const lbl = btn?.querySelector('span:last-child'); if (lbl) lbl.textContent = 'Synchronisation…';

    try {
        await window.currentCalendar.refetchEvents();
        window.showToast?.('Calendrier synchronisé.', 'success');
    } catch (e) {
        console.error("Error refreshing calendar events:", e);
    } finally {
        if (lbl) lbl.textContent = 'Synchroniser';
    }
};

window.connectGoogleCalendar = async () => {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const returnUrl = encodeURIComponent(window.location.href);
        const resp = await gFetch(`${API_BASE}/api/integrations/google/auth-url?projectId=master_admin&returnTo=${returnUrl}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (data.url) {
            window.location.href = data.url;
        } else {
            throw new Error(data.error || "Impossible de générer le lien de connexion Google.");
        }
    } catch (e) {
        window.showToast?.(`Erreur Google Auth : ${e.message}`, "error");
    }
};

window.disconnectGoogleCalendar = async () => {
    if (!(await window.erpConfirm('Déconnecter Google Agenda ? La page de réservation en ligne n\'aura plus de créneaux.'))) return;
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await gFetch(`${API_BASE}/api/integrations/google/disconnect`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast?.("Google Calendar déconnecté avec succès.", "info");
            initCalendar();
        }
    } catch (e) {
        window.showToast?.(`Erreur déconnexion : ${e.message}`, "error");
    }
};

window.openBookingSettingsModal = async () => {
    let settings = {
        startHour: 11,
        endHour: 18,
        daysOfWeek: [1, 2, 3, 4, 5],
        slotDurationMinutes: 45,
        minNoticeHours: 2,
        timeZone: 'America/Moncton'
    };

    try {
        const resp = await gFetch(`${API_BASE}/api/calendar/settings`);
        const data = await resp.json();
        if (data.success && data.settings) {
            settings = { ...settings, ...data.settings };
        }
    } catch (_) {}

    const daysList = [
        { id: 1, label: 'Lundi' },
        { id: 2, label: 'Mardi' },
        { id: 3, label: 'Mercredi' },
        { id: 4, label: 'Jeudi' },
        { id: 5, label: 'Vendredi' },
        { id: 6, label: 'Samedi' },
        { id: 0, label: 'Dimanche' }
    ];

    const daysHtml = daysList.map(d => `
        <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer; background:rgba(255,255,255,0.04); padding:6px 10px; border-radius:6px; border:1px solid rgba(255,255,255,0.08); font-size:0.8rem; color:#CBD5E1;">
            <input type="checkbox" class="cal-setting-day" value="${d.id}" ${settings.daysOfWeek.includes(d.id) ? 'checked' : ''} style="accent-color:var(--gold); width:15px; height:15px;">
            <span>${d.label}</span>
        </label>
    `).join('');

    const modalHtml = `
    <div class="crm-modal-overlay" id="cal-modal-overlay" onclick="closeCalModal()">
        <div class="crm-modal-content" onclick="event.stopPropagation()" style="max-width:540px;">
            <div class="crm-modal-header">
                <div class="text-h">⚙️ Configuration des Horaires Réservables</div>
                <button class="icon-btn" onclick="closeCalModal()"><span class="material-icons">close</span></button>
            </div>
            <div class="crm-modal-body">
                <div class="text-xs text-muted" style="margin-bottom:16px; color:#94A3B8; line-height:1.4;">
                    Définissez les créneaux où l'IA SMS a l'autorisation de planifier des rendez-vous. L'IA consultera votre Google Calendar et ne proposera que des créneaux libres à l'intérieur de ces horaires.
                </div>

                <div class="form-group" style="margin-bottom:14px;">
                    <label class="form-label" style="font-weight:600; color:#F8FAFC;">Jours ouvrables réservables</label>
                    <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:6px;">
                        ${daysHtml}
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px;">
                    <div class="form-group">
                        <label class="form-label" style="font-weight:600; color:#F8FAFC;">Heure de début</label>
                        <select id="cal-setting-start" class="form-input">
                            ${[7, 8, 9, 10, 11, 12, 13, 14].map(h => `<option value="${h}" ${settings.startHour === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label" style="font-weight:600; color:#F8FAFC;">Heure de fin</label>
                        <select id="cal-setting-end" class="form-input">
                            ${[14, 15, 16, 17, 18, 19, 20, 21].map(h => `<option value="${h}" ${settings.endHour === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}
                        </select>
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px;">
                    <div class="form-group">
                        <label class="form-label" style="font-weight:600; color:#F8FAFC;">Durée des rendez-vous</label>
                        <select id="cal-setting-duration" class="form-input">
                            <option value="15" ${settings.slotDurationMinutes === 15 ? 'selected' : ''}>15 minutes</option>
                            <option value="30" ${settings.slotDurationMinutes === 30 ? 'selected' : ''}>30 minutes</option>
                            <option value="45" ${settings.slotDurationMinutes === 45 ? 'selected' : ''}>45 minutes (Recommandé)</option>
                            <option value="60" ${settings.slotDurationMinutes === 60 ? 'selected' : ''}>60 minutes</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label" style="font-weight:600; color:#F8FAFC;">Délai minimum de préavis</label>
                        <select id="cal-setting-notice" class="form-input">
                            <option value="1" ${settings.minNoticeHours === 1 ? 'selected' : ''}>1 heure à l'avance</option>
                            <option value="2" ${settings.minNoticeHours === 2 ? 'selected' : ''}>2 heures à l'avance</option>
                            <option value="4" ${settings.minNoticeHours === 4 ? 'selected' : ''}>4 heures à l'avance</option>
                            <option value="24" ${settings.minNoticeHours === 24 ? 'selected' : ''}>24 heures à l'avance</option>
                        </select>
                    </div>
                </div>

                <div class="form-group" style="margin-bottom:10px;">
                    <label class="form-label" style="font-weight:600; color:#F8FAFC;">Fuseau horaire</label>
                    <select id="cal-setting-tz" class="form-input">
                        <option value="America/Moncton" ${settings.timeZone === 'America/Moncton' || !settings.timeZone ? 'selected' : ''}>Heure de l'Atlantique (Moncton, N.-B. - AST/ADT)</option>
                        <option value="America/Halifax" ${settings.timeZone === 'America/Halifax' ? 'selected' : ''}>Heure de l'Atlantique (Halifax, N.-É. - AST/ADT)</option>
                        <option value="America/Montreal" ${settings.timeZone === 'America/Montreal' ? 'selected' : ''}>Heure de l'Est (Québec / Montréal - EST/EDT)</option>
                        <option value="America/Toronto" ${settings.timeZone === 'America/Toronto' ? 'selected' : ''}>Heure de l'Est (Toronto / Ontario)</option>
                        <option value="America/Vancouver" ${settings.timeZone === 'America/Vancouver' ? 'selected' : ''}>Heure du Pacifique (Vancouver - PST/PDT)</option>
                    </select>
                    <div class="text-xs text-muted" style="margin-top:3px; font-size:0.7rem; color:#64748B;">Votre fuseau horaire de référence pour les rendez-vous et l'agent IA.</div>
                </div>
            </div>
            <div class="crm-modal-footer">
                <button class="btn btn-secondary" onclick="closeCalModal()">Annuler</button>
                <button class="btn btn-primary" onclick="saveBookingSettingsFromModal()">Enregistrer mes horaires</button>
            </div>
        </div>
    </div>`;

    const existing = document.getElementById('cal-modal-host');
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = 'cal-modal-host';
    host.innerHTML = modalHtml;
    document.body.appendChild(host);
};

window.saveBookingSettingsFromModal = async () => {
    const dayCheckboxes = document.querySelectorAll('.cal-setting-day:checked');
    const daysOfWeek = Array.from(dayCheckboxes).map(cb => parseInt(cb.value, 10));
    const startHour = parseInt(document.getElementById('cal-setting-start')?.value || 11, 10);
    const endHour = parseInt(document.getElementById('cal-setting-end')?.value || 18, 10);
    const slotDurationMinutes = parseInt(document.getElementById('cal-setting-duration')?.value || 45, 10);
    const minNoticeHours = parseInt(document.getElementById('cal-setting-notice')?.value || 2, 10);
    const timeZone = document.getElementById('cal-setting-tz')?.value || 'America/Moncton';

    if (daysOfWeek.length === 0) {
        window.showToast?.("Veuillez sélectionner au moins un jour ouvrable.", "warning");
        return;
    }
    if (startHour >= endHour) {
        window.showToast?.("L'heure de début doit être inférieure à l'heure de fin.", "warning");
        return;
    }

    try {
        const resp = await gFetch(`${API_BASE}/api/calendar/settings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                daysOfWeek,
                startHour,
                endHour,
                slotDurationMinutes,
                minNoticeHours,
                timeZone
            })
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast?.("✓ Horaires réservables enregistrés avec succès !", "success");
            closeCalModal();
        } else {
            throw new Error(data.error || "Erreur de sauvegarde");
        }
    } catch (e) {
        window.showToast?.(`Erreur : ${e.message}`, "error");
    }
};

