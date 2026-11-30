/**
 * Online booking in the ERP (Calendar screen, client / lead cards, demo cards).
 *
 *   openBookingAdmin()        settings: each member's Google Agenda, hours and time zone; appointment types
 *   openBookingLink(ctx)      personal booking link for a prospect { leadId, clientId, demoId, quoteId, prefill, lang }
 *   showTeamEvent(event)      details of a team member's event in the calendar
 *
 * Public page: solutionsquasar.ca/rdv (rdv.html), API: /api/booking (erp/backend/booking).
 */
import { db, auth } from '../firebase-config.js';
import { collection, getDocs, doc, updateDoc, addDoc, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import '../services/uiService.js'; // the ERP's own dialogs (window.erpConfirm), never the browser's

const API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !['5002', '5003'].includes(location.port) ? 'http://localhost:5000' : '';
const SITE = 'https://solutionsquasar.ca';
const isEn = () => localStorage.getItem('erp_lang') === 'en';
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = () => [[1, L('Lundi', 'Monday')], [2, L('Mardi', 'Tuesday')], [3, L('Mercredi', 'Wednesday')], [4, L('Jeudi', 'Thursday')], [5, L('Vendredi', 'Friday')], [6, L('Samedi', 'Saturday')], [0, L('Dimanche', 'Sunday')]];
const ZONES = ['America/St_Johns', 'America/Halifax', 'America/Moncton', 'America/Toronto', 'America/Winnipeg', 'America/Regina', 'America/Edmonton', 'America/Vancouver', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/Paris'];

async function api(path, opts = {}) {
    const t = (await auth.currentUser?.getIdToken()) || localStorage.getItem('authToken');
    const res = await fetch(`${API}/api/booking${path}`, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}`, ...(opts.headers || {}) } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
}
const toast = (m, k = 'success') => window.showToast?.(m, k);

const CSS = `
.bk-ov { position:fixed; inset:0; z-index:10050; background:rgba(0,0,0,.72); display:flex; align-items:center; justify-content:center; padding:16px; }
.bk-dlg { width:min(980px,100%); max-height:92vh; display:flex; flex-direction:column; background:var(--bg-card,#121418); border:1px solid var(--border,#2d3139); border-radius:18px; color:var(--text-main,#fff); overflow:hidden; }
.bk-dlg.sm { width:min(560px,100%); }
.bk-head { display:flex; align-items:center; gap:12px; padding:16px 20px; border-bottom:1px solid var(--border,#2d3139); }
.bk-head h3 { margin:0; font-size:1.1rem; flex:1; }
.bk-tabs { display:flex; gap:4px; padding:10px 20px 0; border-bottom:1px solid var(--border,#2d3139); }
.bk-tabs button { border:0; background:none; color:var(--text-muted,#94a3b8); padding:10px 14px; font-weight:600; cursor:pointer; border-bottom:2px solid transparent; font:inherit; font-size:.88rem; }
.bk-tabs button.on { color:var(--gold,#dfa53a); border-bottom-color:var(--gold,#dfa53a); }
.bk-body { padding:18px 20px 22px; overflow-y:auto; }
.bk-x { border:0; background:none; color:var(--text-muted,#94a3b8); cursor:pointer; font-size:22px; line-height:1; }
.bk-card { border:1px solid var(--border,#2d3139); border-radius:14px; padding:16px; margin-bottom:12px; background:rgba(255,255,255,.015); }
.bk-row { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.bk-row .grow { flex:1; min-width:200px; }
.bk-av { width:40px; height:40px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-weight:700; color:#0b0d10; flex-shrink:0; }
.bk-pill { display:inline-flex; align-items:center; gap:6px; font-size:.75rem; font-weight:600; border-radius:999px; padding:3px 10px; border:1px solid; }
.bk-pill.ok { color:#3ecf8e; border-color:rgba(62,207,142,.4); background:rgba(62,207,142,.08); }
.bk-pill.no { color:#f5a524; border-color:rgba(245,165,36,.4); background:rgba(245,165,36,.08); }
.bk-btn { height:36px; border-radius:10px; border:1px solid var(--border,#2d3139); background:transparent; color:var(--text-main,#fff); padding:0 12px; font-weight:600; font-size:.82rem; display:inline-flex; align-items:center; gap:6px; cursor:pointer; white-space:nowrap; }
.bk-btn:hover { border-color:var(--gold,#dfa53a); }
a.bk-btn { text-decoration:none; }
.bk-dlg.sm .bk-grid { grid-template-columns:1fr 1fr; }
.bk-btn.main { background:var(--gold,#dfa53a); border-color:var(--gold,#dfa53a); color:#000; font-weight:800; }
.bk-btn.danger { color:#fca5a5; }
.bk-btn:disabled { opacity:.5; cursor:default; }
.bk-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin-top:12px; }
.bk-lbl { display:block; font-size:.72rem; color:var(--text-muted,#94a3b8); font-weight:600; margin-bottom:4px; }
.bk-in { width:100%; box-sizing:border-box; background:var(--bg-dark,#0d0f12); color:var(--text-main,#fff); border:1px solid var(--border,#2d3139); border-radius:9px; padding:8px 10px; font:inherit; font-size:.86rem; }
.bk-in:focus { outline:none; border-color:var(--gold,#dfa53a); }
select.bk-in option { background:#121418; }
.bk-week { display:grid; grid-template-columns:130px 1fr; gap:6px 12px; align-items:center; margin-top:12px; }
.bk-week label { display:flex; align-items:center; gap:8px; font-size:.85rem; }
.bk-note { font-size:.78rem; color:var(--text-muted,#94a3b8); line-height:1.5; }
.bk-link { display:flex; gap:8px; margin-top:14px; }
.bk-link input { flex:1; font-family:ui-monospace,Consolas,monospace; font-size:.82rem; }
details.bk-more > summary { cursor:pointer; color:var(--text-muted,#94a3b8); font-size:.82rem; margin-top:12px; }
@media (max-width:640px) { .bk-week { grid-template-columns:1fr; } }
`;
function ensureCss() { if (!document.getElementById('bk-css')) { const s = document.createElement('style'); s.id = 'bk-css'; s.textContent = CSS; document.head.appendChild(s); } }

function dialog(html, { small = false } = {}) {
    ensureCss();
    const ov = document.createElement('div');
    ov.className = 'bk-ov';
    ov.innerHTML = `<div class="bk-dlg ${small ? 'sm' : ''}">${html}</div>`;
    document.body.appendChild(ov);
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    ov.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    return { ov, close };
}

// ---------- Settings: team + appointment types ----------

const rangesText = (r) => (r || []).map(([a, b]) => `${a}-${b}`).join(', ');
const parseRanges = (txt) => String(txt || '').split(/[,;]+/).map(s => s.trim()).filter(Boolean).map(s => s.replace(/h/gi, ':').split(/\s*-\s*/).map(x => { const [h, m = '00'] = x.split(':'); return `${String(Number(h)).padStart(2, '0')}:${String(m).padStart(2, '0').slice(0, 2)}`; })).filter(r => r.length === 2 && /^\d\d:\d\d$/.test(r[0]) && /^\d\d:\d\d$/.test(r[1]) && r[0] < r[1]);

export async function openBookingAdmin(tab = 'team') {
    const { ov, close } = dialog(`<div class="bk-head"><span class="material-icons" style="color:var(--gold,#dfa53a)">event_available</span><h3>${L('Réservation en ligne', 'Online booking')}</h3>
        <button class="bk-btn" data-act="public"><span class="material-icons" style="font-size:16px">open_in_new</span>${L('Voir la page', 'View the page')}</button><button class="bk-x" data-close>×</button></div>
        <div class="bk-tabs"><button data-tab="team">${L('Équipe et disponibilités', 'Team and availability')}</button><button data-tab="types">${L('Types de rendez-vous', 'Appointment types')}</button></div>
        <div class="bk-body"><div style="color:var(--text-muted)">${L('Chargement…', 'Loading…')}</div></div>`);
    const body = ov.querySelector('.bk-body');
    let members = [], types = [];
    ov.querySelector('[data-act=public]').onclick = () => window.open(`${SITE}/rdv`, '_blank');

    async function load() {
        const [m, t] = await Promise.all([api('/admin'), getDocs(collection(db, 'booking_types'))]);
        members = m.members;
        if (t.empty) { await api('/seed', { method: 'POST' }); return load(); }
        types = t.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order ?? 9) - (b.order ?? 9));
    }
    function show(which) {
        tab = which;
        ov.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
        body.innerHTML = tab === 'team' ? teamHtml() : typesHtml();
        bind();
    }

    function teamHtml() {
        const team = members.filter(m => m.id !== 'master'), master = members.find(m => m.id === 'master');
        return `<p class="bk-note" style="margin-top:0">${L('Chaque membre connecte son propre Google Agenda : la page de réservation ne propose que ses heures libres et y ajoute les rendez-vous (avec Google Meet). Un membre qui utilise la même adresse que le calendrier Quasar n\'a rien à connecter.', 'Each member connects their own Google Calendar: the booking page only offers their free time and adds the meetings to it (with Google Meet). A member using the same address as the Quasar calendar has nothing to connect.')}</p>
        ${master ? `<div class="bk-card"><div class="bk-row"><div class="bk-av" style="background:#DFA53A">Q</div><div class="grow"><b>${L('Calendrier Quasar', 'Quasar calendar')}</b> <span class="bk-note">(${esc(master.email)})</span><div class="bk-note">${L('Aucun membre de l\'équipe n\'a cette adresse : ce calendrier reçoit les réservations avec les « Horaires réservables ». Ajoutez cette adresse à votre fiche d\'équipe pour régler vos propres horaires ici.', 'No team member has this address: this calendar takes bookings with the "Bookable hours". Add this address to your team card to set your own hours here.')}</div></div><span class="bk-pill ok">${L('Connecté', 'Connected')}</span></div></div>` : ''}
        ${team.map(m => {
            const b = m.booking, ini = String(m.name || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
            return `<div class="bk-card" data-m="${m.id}">
                <div class="bk-row">
                    <div class="bk-av" style="background:${esc(b.color)}">${esc(ini)}</div>
                    <div class="grow"><b>${esc(m.name)}</b><div class="bk-note">${esc(m.email || L('pas de courriel', 'no email'))}</div></div>
                    ${m.connected ? `<span class="bk-pill ok"><span class="material-icons" style="font-size:14px">check_circle</span>Google Agenda</span>` : `<span class="bk-pill no">${L('Agenda non connecté', 'Calendar not connected')}</span>`}
                    <button class="bk-btn ${m.connected ? '' : 'main'}" data-act="connect">${m.connected ? L('Reconnecter', 'Reconnect') : L('Connecter son Google Agenda', 'Connect Google Calendar')}</button>
                    ${m.connected ? `<button class="bk-btn danger" data-act="disconnect" title="${L('Déconnecter', 'Disconnect')}"><span class="material-icons" style="font-size:16px">link_off</span></button>` : ''}
                </div>
                <div class="bk-grid">
                    <label><span class="bk-lbl">${L('Réservable en ligne', 'Bookable online')}</span><select class="bk-in" data-f="enabled"><option value="1" ${b.enabled ? 'selected' : ''}>${L('Oui', 'Yes')}</option><option value="0" ${b.enabled ? '' : 'selected'}>${L('Non', 'No')}</option></select></label>
                    <label><span class="bk-lbl">${L('Fuseau horaire', 'Time zone')}</span><select class="bk-in" data-f="timeZone">${ZONES.map(z => `<option ${z === b.timeZone ? 'selected' : ''}>${z}</option>`).join('')}</select></label>
                    <label><span class="bk-lbl">${L('Lien perso', 'Personal link')} (/rdv/…/<b>${esc(b.slug)}</b>)</span><input class="bk-in" data-f="slug" value="${esc(b.slug)}"></label>
                    <label><span class="bk-lbl">${L('Couleur dans le calendrier', 'Calendar color')}</span><input class="bk-in" type="color" data-f="color" value="${esc(b.color)}" style="height:37px;padding:3px"></label>
                </div>
                <div class="bk-week">${DAYS().map(([d, n]) => `<label><input type="checkbox" data-day="${d}" ${b.weekly[d] ? 'checked' : ''}>${n}</label><input class="bk-in" data-hours="${d}" value="${esc(rangesText(b.weekly[d]) || '09:00-12:00, 13:00-17:00')}" ${b.weekly[d] ? '' : 'disabled'} placeholder="09:00-12:00, 13:00-17:00">`).join('')}</div>
                <details class="bk-more"><summary>${L('Jours de congé', 'Days off')}</summary><input class="bk-in" data-f="daysOff" style="margin-top:8px" placeholder="2026-12-24, 2026-12-25" value="${esc((b.daysOff || []).join(', '))}"></details>
                <div style="display:flex; justify-content:flex-end; margin-top:12px"><button class="bk-btn main" data-act="saveMember">${L('Enregistrer', 'Save')}</button></div>
            </div>`;
        }).join('') || `<div class="bk-note">${L('Aucun membre : ajoutez l\'équipe dans « Team ».', 'No member: add the team in "Team".')}</div>`}`;
    }

    function typesHtml() {
        const team = members.filter(m => m.id !== 'master' || members.length === 1);
        return `<p class="bk-note" style="margin-top:0">${L('Chaque type a sa propre page : ', 'Each type has its own page: ')}<b>${SITE.replace('https://', '')}/rdv/&lt;lien&gt;</b>. ${L('« Rotation » donne le rendez-vous au membre le moins chargé parmi ceux qui sont libres.', '"Rotation" gives the meeting to the least busy member among those who are free.')}</p>
        ${types.map(t => `<div class="bk-card" data-t="${t.id}">
            <div class="bk-row"><div class="grow"><b>${esc(t.name_fr)}</b> <span class="bk-note">· ${t.duration} min · /rdv/${esc(t.slug)}</span></div>
                <button class="bk-btn" data-act="copyType"><span class="material-icons" style="font-size:16px">link</span>${L('Copier le lien', 'Copy link')}</button>
                <button class="bk-btn danger" data-act="delType" title="${L('Supprimer', 'Delete')}"><span class="material-icons" style="font-size:16px">delete_outline</span></button></div>
            <div class="bk-grid">
                <label><span class="bk-lbl">Nom (FR)</span><input class="bk-in" data-f="name_fr" value="${esc(t.name_fr)}"></label>
                <label><span class="bk-lbl">Name (EN)</span><input class="bk-in" data-f="name_en" value="${esc(t.name_en)}"></label>
                <label><span class="bk-lbl">${L('Lien', 'Link')} (/rdv/…)</span><input class="bk-in" data-f="slug" value="${esc(t.slug)}"></label>
                <label><span class="bk-lbl">${L('Actif', 'Active')}</span><select class="bk-in" data-f="active"><option value="1" ${t.active !== false ? 'selected' : ''}>${L('Oui', 'Yes')}</option><option value="0" ${t.active === false ? 'selected' : ''}>${L('Non', 'No')}</option></select></label>
                <label><span class="bk-lbl">${L('Durée (min)', 'Duration (min)')}</span><input class="bk-in" type="number" data-f="duration" value="${t.duration}"></label>
                <label><span class="bk-lbl">${L('Format', 'Format')}</span><select class="bk-in" data-f="location"><option value="meet" ${t.location !== 'phone' ? 'selected' : ''}>Google Meet</option><option value="phone" ${t.location === 'phone' ? 'selected' : ''}>${L('Téléphone', 'Phone')}</option></select></label>
                <label><span class="bk-lbl">${L('Qui le reçoit', 'Who takes it')}</span><select class="bk-in" data-f="assignment"><option value="round_robin" ${t.assignment !== 'fixed' ? 'selected' : ''}>${L('Rotation', 'Rotation')}</option><option value="fixed" ${t.assignment === 'fixed' ? 'selected' : ''}>${L('Membres choisis', 'Chosen members')}</option></select></label>
                <label><span class="bk-lbl">${L('Préavis minimum (h)', 'Minimum notice (h)')}</span><input class="bk-in" type="number" data-f="minNoticeHours" value="${t.minNoticeHours}"></label>
                <label><span class="bk-lbl">${L('Réservable sur (jours)', 'Bookable over (days)')}</span><input class="bk-in" type="number" data-f="maxDaysAhead" value="${t.maxDaysAhead}"></label>
                <label><span class="bk-lbl">${L('Max par jour et par membre', 'Max per day per member')}</span><input class="bk-in" type="number" data-f="maxPerDay" value="${t.maxPerDay}"></label>
                <label><span class="bk-lbl">${L('Pause après (min)', 'Break after (min)')}</span><input class="bk-in" type="number" data-f="bufferAfter" value="${t.bufferAfter}"></label>
                <label><span class="bk-lbl">${L('Créneaux toutes les (min)', 'Slots every (min)')}</span><input class="bk-in" type="number" data-f="step" value="${t.step}"></label>
            </div>
            <div style="margin-top:12px"><span class="bk-lbl">${L('Membres (aucun coché = toute l\'équipe)', 'Members (none checked = whole team)')}</span>
                <div class="bk-row" style="gap:14px">${team.map(m => `<label style="display:flex;align-items:center;gap:6px;font-size:.85rem"><input type="checkbox" data-member="${m.id}" ${(t.memberIds || []).includes(m.id) ? 'checked' : ''}>${esc(m.name)}</label>`).join('')}</div></div>
            <div class="bk-grid" style="grid-template-columns:1fr 1fr">
                <label><span class="bk-lbl">Description (FR)</span><textarea class="bk-in" rows="2" data-f="desc_fr">${esc(t.desc_fr || '')}</textarea></label>
                <label><span class="bk-lbl">Description (EN)</span><textarea class="bk-in" rows="2" data-f="desc_en">${esc(t.desc_en || '')}</textarea></label>
            </div>
            <div style="display:flex; justify-content:flex-end; margin-top:12px"><button class="bk-btn main" data-act="saveType">${L('Enregistrer', 'Save')}</button></div>
        </div>`).join('')}
        <button class="bk-btn" data-act="addType"><span class="material-icons" style="font-size:16px">add</span>${L('Nouveau type de rendez-vous', 'New appointment type')}</button>`;
    }

    function bind() {
        body.querySelectorAll('[data-day]').forEach(cb => cb.onchange = () => { cb.closest('.bk-card').querySelector(`[data-hours="${cb.dataset.day}"]`).disabled = !cb.checked; });
        body.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
            const card = b.closest('[data-m],[data-t]');
            const val = (f) => card.querySelector(`[data-f="${f}"]`)?.value;
            try {
                switch (b.dataset.act) {
                    case 'connect': {
                        const r = await api(`/members/${card.dataset.m}/connect?returnTo=${encodeURIComponent(location.href.split('?')[0])}`);
                        location.href = r.url; return;
                    }
                    case 'disconnect':
                        if (!(await window.erpConfirm(L('Déconnecter ce Google Agenda ? Ce membre ne sera plus réservable.', 'Disconnect this Google Calendar? This member will no longer be bookable.')))) return;
                        await api(`/members/${card.dataset.m}/disconnect`, { method: 'POST' }); await load(); return show('team');
                    case 'saveMember': {
                        const weekly = {};
                        card.querySelectorAll('[data-day]').forEach(cb => { if (cb.checked) { const r = parseRanges(card.querySelector(`[data-hours="${cb.dataset.day}"]`).value); if (r.length) weekly[cb.dataset.day] = r; } });
                        const booking = { enabled: val('enabled') === '1', timeZone: val('timeZone'), slug: val('slug'), color: val('color'), weekly, daysOff: String(val('daysOff') || '').split(/[,\s]+/).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)) };
                        await updateDoc(doc(db, 'team', card.dataset.m), { booking });
                        toast(L('Disponibilités enregistrées.', 'Availability saved.')); await load(); return show('team');
                    }
                    case 'saveType': {
                        const num = (f) => Number(val(f)) || 0;
                        const data = {
                            name_fr: val('name_fr'), name_en: val('name_en'), slug: val('slug'), active: val('active') === '1', duration: num('duration'), location: val('location'), assignment: val('assignment'),
                            minNoticeHours: num('minNoticeHours'), maxDaysAhead: num('maxDaysAhead'), maxPerDay: num('maxPerDay'), bufferAfter: num('bufferAfter'), step: num('step'),
                            desc_fr: val('desc_fr'), desc_en: val('desc_en'), memberIds: [...card.querySelectorAll('[data-member]:checked')].map(x => x.dataset.member), updatedAt: new Date().toISOString()
                        };
                        await updateDoc(doc(db, 'booking_types', card.dataset.t), data);
                        toast(L('Type enregistré.', 'Type saved.')); await load(); return show('types');
                    }
                    case 'copyType': {
                        const t = types.find(x => x.id === card.dataset.t);
                        await navigator.clipboard.writeText(`${SITE}/rdv/${t.slug}`).catch(() => { });
                        return toast(L('Lien copié.', 'Link copied.'));
                    }
                    case 'delType':
                        if (!(await window.erpConfirm(L('Supprimer ce type de rendez-vous ? Les liens vers sa page ne fonctionneront plus.', 'Delete this appointment type? Links to its page will stop working.')))) return;
                        await deleteDoc(doc(db, 'booking_types', card.dataset.t)); await load(); return show('types');
                    case 'addType':
                        await addDoc(collection(db, 'booking_types'), { slug: `rdv-${Date.now().toString(36).slice(-4)}`, active: false, order: types.length + 1, name_fr: 'Nouveau rendez-vous', name_en: 'New meeting', desc_fr: '', desc_en: '', duration: 30, step: 30, bufferBefore: 0, bufferAfter: 10, minNoticeHours: 4, maxDaysAhead: 21, maxPerDay: 6, location: 'meet', assignment: 'round_robin', memberIds: [], createdAt: new Date().toISOString() });
                        await load(); return show('types');
                }
            } catch (e) { toast(e.message, 'error'); }
        });
    }

    ov.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
    try { await load(); show(tab); } catch (e) { body.innerHTML = `<div style="color:#fca5a5">${esc(e.message)}</div>`; }
    return close;
}

// ---------- Personal booking link ----------

/**
 * @param {{ leadId?, clientId?, demoId?, quoteId?, prefill?: { name, company, email, phone }, lang?: 'fr'|'en' }} ctx
 */
export async function openBookingLink(ctx = {}) {
    const p = ctx.prefill || {};
    const { ov, close } = dialog(`<div class="bk-head"><span class="material-icons" style="color:var(--gold,#dfa53a)">link</span><h3>${L('Lien de réservation', 'Booking link')}${p.company || p.name ? ` · ${esc(p.company || p.name)}` : ''}</h3><button class="bk-x" data-close>×</button></div>
        <div class="bk-body"><div style="color:var(--text-muted)">${L('Chargement…', 'Loading…')}</div></div>`, { small: true });
    const body = ov.querySelector('.bk-body');
    let types = [], members = [];
    try {
        const [t, m] = await Promise.all([getDocs(collection(db, 'booking_types')), api('/admin')]);
        if (t.empty) { await api('/seed', { method: 'POST' }); return (close(), openBookingLink(ctx)); }
        types = t.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.active !== false).sort((a, b) => (a.order ?? 9) - (b.order ?? 9));
        members = m.members.filter(x => x.connected && x.booking.enabled);
    } catch (e) { body.innerHTML = `<div style="color:#fca5a5">${esc(e.message)}</div>`; return; }
    const defType = types.find(t => t.slug === (ctx.demoId ? 'demo' : 'decouverte')) || types[0];
    const lang = ctx.lang === 'en' ? 'en' : 'fr';
    body.innerHTML = `
        <div class="bk-grid" style="margin-top:0">
            <label style="grid-column:1/-1"><span class="bk-lbl">${L('Type de rendez-vous', 'Appointment type')}</span><select class="bk-in" id="bk-type">${types.map(t => `<option value="${t.id}" ${t === defType ? 'selected' : ''}>${esc(t.name_fr)} · ${t.duration} min</option>`).join('')}</select></label>
            <label><span class="bk-lbl">${L('Avec', 'With')}</span><select class="bk-in" id="bk-member"><option value="">${L('Selon le type (rotation)', 'Per the type (rotation)')}</option>${members.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label>
            <label><span class="bk-lbl">${L('Langue de la page', 'Page language')}</span><select class="bk-in" id="bk-lang"><option value="fr" ${lang === 'fr' ? 'selected' : ''}>Français</option><option value="en" ${lang === 'en' ? 'selected' : ''}>English</option></select></label>
        </div>
        <p class="bk-note">${L('Le lien est personnel : la page est préremplie (nom, entreprise, courriel) et le rendez-vous sera relié à cette fiche.', 'The link is personal: the page is prefilled (name, company, email) and the meeting will be linked to this record.')}</p>
        <button class="bk-btn main" id="bk-make" style="width:100%; justify-content:center; height:42px">${L('Créer le lien', 'Create the link')}</button>
        <div id="bk-out"></div>`;
    body.querySelector('#bk-make').onclick = async (e) => {
        e.currentTarget.disabled = true;
        try {
            const l = body.querySelector('#bk-lang').value;
            const r = await api('/links', { method: 'POST', body: JSON.stringify({ typeId: body.querySelector('#bk-type').value, memberId: body.querySelector('#bk-member').value || null, leadId: ctx.leadId, clientId: ctx.clientId, demoId: ctx.demoId, quoteId: ctx.quoteId, prefill: p, lang: l }) });
            const first = String(p.name || '').split(/\s+/)[0];
            const msg = l === 'en'
                ? `Hi${first ? ` ${first}` : ''}, here is the link to pick the time that suits you best for our call: ${r.url}\nTalk soon!`
                : `Bonjour${first ? ` ${first}` : ''}, voici le lien pour choisir le moment qui vous convient le mieux pour notre appel : ${r.url}\nAu plaisir de vous parler !`;
            body.querySelector('#bk-out').innerHTML = `
                <div class="bk-link"><input class="bk-in" readonly value="${esc(r.url)}"><button class="bk-btn main" data-copy="url"><span class="material-icons" style="font-size:16px">content_copy</span>${L('Copier', 'Copy')}</button></div>
                <label style="display:block; margin-top:12px"><span class="bk-lbl">${L('Message prêt à envoyer', 'Ready-to-send message')}</span><textarea class="bk-in" rows="3" id="bk-msg">${esc(msg)}</textarea></label>
                <div class="bk-row" style="margin-top:10px; justify-content:flex-end">
                    <button class="bk-btn" data-copy="msg"><span class="material-icons" style="font-size:16px">sms</span>${L('Copier le message', 'Copy the message')}</button>
                    ${p.email ? `<a class="bk-btn" href="mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(l === 'en' ? 'Let\'s book our call' : 'Réservons notre appel')}&body=${encodeURIComponent(msg)}"><span class="material-icons" style="font-size:16px">mail</span>${L('Courriel', 'Email')}</a>` : ''}
                </div>`;
            body.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
                await navigator.clipboard.writeText(b.dataset.copy === 'url' ? r.url : body.querySelector('#bk-msg').value).catch(() => { });
                toast(L('Copié.', 'Copied.'));
            });
        } catch (err) { toast(err.message, 'error'); e.currentTarget.disabled = false; }
    };
}

// ---------- Team member's event (calendar) ----------
export function showTeamEvent(ev) {
    const x = ev.extendedProps || {};
    const f = (d) => (d ? d.toLocaleString(isEn() ? 'en-CA' : 'fr-CA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
    dialog(`<div class="bk-head"><span class="bk-av" style="width:12px;height:12px;background:${esc(ev.backgroundColor || '#DFA53A')}"></span><h3>${esc(ev.title)}</h3><button class="bk-x" data-close>×</button></div>
        <div class="bk-body"><p style="margin-top:0">${esc(f(ev.start))}${ev.end ? ` → ${esc(f(ev.end))}` : ''}</p>
        <p class="bk-note">${L('Agenda de', 'Calendar of')} <b>${esc(x.memberName || '')}</b>. ${L('Modifiez-le dans Google Agenda.', 'Edit it in Google Calendar.')}</p>
        ${x.description ? `<p class="bk-note" style="white-space:pre-line">${esc(x.description).slice(0, 1200)}</p>` : ''}
        <div class="bk-row">${x.meetLink ? `<a class="bk-btn main" href="${esc(x.meetLink)}" target="_blank" rel="noopener">Google Meet</a>` : ''}${x.htmlLink ? `<a class="bk-btn" href="${esc(x.htmlLink)}" target="_blank" rel="noopener">Google Agenda</a>` : ''}</div></div>`, { small: true });
}

window.openBookingAdmin = openBookingAdmin;
window.openBookingLink = openBookingLink;
