/**
 * Calendar screen of the client portal ("Agenda").
 *   - Google Calendar connection (top)
 *   - the calendar itself: week / month / list, read LIVE from Google on every view (nothing stored on our side)
 *   - booking hours used by the AI assistants (phone and messages)
 *   - appointment reminders (reminders_ui.js)
 * API: /api/voice/projects/:id/calendar (GET events, POST connect, POST disconnect), PUT /api/voice/projects/:id/settings
 */
import { STYLES } from './billing_ui.js?v=20261111';
import '../services/uiService.js'; // the ERP's own dialogs (window.erpConfirm), never the browser's

const isEn = () => { if (window.MP_LANG) return window.MP_LANG !== 'fr'; try { return (localStorage.getItem('erp_lang') || 'en') !== 'fr'; } catch (_) { return true; } };
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const loc = () => (isEn() ? 'en-CA' : 'fr-CA');
const TIME_ZONES = ['America/St_Johns', 'America/Halifax', 'America/Moncton', 'America/Toronto', 'America/Winnipeg', 'America/Regina', 'America/Edmonton', 'America/Vancouver', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/Paris'];
const DAYS = () => [[1, L('Lun', 'Mon')], [2, L('Mar', 'Tue')], [3, L('Mer', 'Wed')], [4, L('Jeu', 'Thu')], [5, L('Ven', 'Fri')], [6, L('Sam', 'Sat')], [0, L('Dim', 'Sun')]];
const HOUR_PX = 46;

// ---------- dates in the business time zone ----------
const pad = (n) => String(n).padStart(2, '0');
function parts(date, tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date).map(x => [x.type, x.value]));
    return { key: `${p.year}-${p.month}-${p.day}`, h: +p.hour % 24, min: +p.minute };
}
const keyToUTC = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (key, n) => { const t = keyToUTC(key); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dow = (key) => keyToUTC(key).getUTCDay();
const mondayOf = (key) => addDays(key, -((dow(key) + 6) % 7));
function tzOffset(ts, tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ts;
}
/** UTC instant of local midnight of a day key in tz. */
function midnight(key, tz) {
    const [y, m, d] = key.split('-').map(Number);
    const guess = Date.UTC(y, m - 1, d);
    let t = guess - tzOffset(guess, tz);
    const t2 = guess - tzOffset(t, tz);
    return new Date(t2 !== t ? t2 : t);
}
const dayLabel = (key, opts) => keyToUTC(key).toLocaleDateString(loc(), { timeZone: 'UTC', ...opts });
const timeLabel = (iso, tz) => new Date(iso).toLocaleTimeString(loc(), { timeZone: tz, hour: '2-digit', minute: '2-digit' });

const CSS = `
.ag-head { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.ag-gcal { width:34px; height:34px; }
.ag-tools { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:14px; }
.ag-tools h3 { margin:0 8px; font-size:1.05rem; flex:1; min-width:160px; text-transform:capitalize; }
.ag-nav { width:36px; height:36px; border-radius:10px; border:1px solid var(--border, #2d3139); background:none; color:var(--text-main, #fff); cursor:pointer; display:inline-flex; align-items:center; justify-content:center; }
.ag-nav:hover { border-color:var(--gold, #dfa53a); }
.ag-seg { display:inline-flex; border:1px solid var(--border, #2d3139); border-radius:10px; overflow:hidden; }
.ag-seg button { background:none; border:0; color:var(--text-dim, #94a3b8); padding:8px 12px; font-weight:600; font-size:.82rem; cursor:pointer; }
.ag-seg button.on { background:var(--gold, #dfa53a); color:#000; }
.ag-week { display:grid; grid-template-columns:52px repeat(7, minmax(0, 1fr)); border:1px solid var(--border, #2d3139); border-radius:12px; overflow:hidden; }
.ag-dh { padding:8px 4px; text-align:center; font-size:.75rem; color:var(--text-dim, #94a3b8); border-bottom:1px solid var(--border, #2d3139); border-left:1px solid var(--border, #2d3139); }
.ag-dh b { display:block; font-size:1.1rem; color:var(--text-main, #fff); }
.ag-dh.today b { color:#000; background:var(--gold, #dfa53a); border-radius:50%; width:30px; height:30px; line-height:30px; margin:2px auto 0; }
.ag-allday { grid-column:1/-1; display:grid; grid-template-columns:52px repeat(7, minmax(0, 1fr)); border-bottom:1px solid var(--border, #2d3139); }
.ag-allday > div { border-left:1px solid var(--border, #2d3139); padding:3px; min-height:24px; display:flex; flex-direction:column; gap:2px; }
.ag-allday > div:first-child { border-left:0; font-size:.65rem; color:var(--text-dim, #94a3b8); display:flex; align-items:center; justify-content:center; }
.ag-hours { position:relative; }
.ag-hour { height:${HOUR_PX}px; font-size:.68rem; color:var(--text-dim, #94a3b8); text-align:right; padding-right:6px; transform:translateY(-7px); }
.ag-col { position:relative; border-left:1px solid var(--border, #2d3139); }
.ag-slot { height:${HOUR_PX}px; border-top:1px solid rgba(255,255,255,.05); }
.ag-slot.closed { background:repeating-linear-gradient(135deg, rgba(255,255,255,.025) 0 6px, transparent 6px 12px); }
.ag-ev { position:absolute; border-radius:8px; padding:3px 6px; font-size:.72rem; line-height:1.25; overflow:hidden; cursor:pointer; background:rgba(56,132,255,.22); border-left:3px solid #3b82f6; color:#dbeafe; text-align:left; border-top:0; border-right:0; border-bottom:0; }
.ag-ev.q { background:rgba(223,165,58,.22); border-left-color:var(--gold, #dfa53a); color:#fde9c2; }
.ag-ev.free { opacity:.6; }
.ag-ev b { display:block; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ag-ev:hover { filter:brightness(1.2); }
.ag-chipev { font-size:.7rem; border-radius:6px; padding:2px 6px; background:rgba(56,132,255,.22); color:#dbeafe; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer; border:0; text-align:left; }
.ag-chipev.q { background:rgba(223,165,58,.25); color:#fde9c2; }
.ag-now { position:absolute; left:0; right:0; height:2px; background:#ef4444; z-index:2; }
.ag-now::before { content:''; position:absolute; left:-4px; top:-3px; width:8px; height:8px; border-radius:50%; background:#ef4444; }
.ag-month { display:grid; grid-template-columns:repeat(7, minmax(0, 1fr)); border:1px solid var(--border, #2d3139); border-radius:12px; overflow:hidden; }
.ag-mh { padding:6px; text-align:center; font-size:.72rem; color:var(--text-dim, #94a3b8); border-bottom:1px solid var(--border, #2d3139); }
.ag-mc { min-height:96px; border-top:1px solid var(--border, #2d3139); border-left:1px solid var(--border, #2d3139); padding:4px; display:flex; flex-direction:column; gap:2px; cursor:pointer; }
.ag-mc:nth-child(7n+1) { border-left:0; }
.ag-mc.out { opacity:.4; }
.ag-mc .n { font-size:.75rem; font-weight:700; width:24px; height:24px; line-height:24px; text-align:center; border-radius:50%; }
.ag-mc.today .n { background:var(--gold, #dfa53a); color:#000; }
.ag-more { font-size:.68rem; color:var(--text-dim, #94a3b8); padding-left:4px; }
.ag-list .day { font-size:.78rem; text-transform:uppercase; letter-spacing:.06em; color:var(--text-dim, #94a3b8); font-weight:700; margin:14px 0 6px; }
.ag-list .day.today { color:var(--gold, #dfa53a); }
.ag-li { display:flex; gap:12px; align-items:flex-start; padding:10px 12px; border-radius:12px; background:rgba(255,255,255,.03); border:1px solid var(--border, #2d3139); margin-bottom:6px; cursor:pointer; width:100%; text-align:left; color:inherit; font:inherit; }
.ag-li .t { width:92px; flex-shrink:0; font-size:.8rem; color:var(--text-dim, #94a3b8); }
.ag-li .bar { width:3px; align-self:stretch; border-radius:2px; background:#3b82f6; }
.ag-li.q .bar { background:var(--gold, #dfa53a); }
.ag-legend { display:flex; gap:14px; flex-wrap:wrap; font-size:.75rem; color:var(--text-dim, #94a3b8); margin-top:10px; }
.ag-legend i { display:inline-block; width:10px; height:10px; border-radius:3px; margin-right:5px; vertical-align:-1px; }
.ag-pop { position:fixed; inset:0; z-index:10050; background:rgba(0,0,0,.6); display:flex; align-items:center; justify-content:center; padding:16px; }
.ag-pop > div { width:min(440px, 100%); background:var(--bg-card, #121418); border:1px solid var(--border, #2d3139); border-radius:16px; padding:18px; }
.ag-loading { position:relative; }
.ag-loading::after { content:''; position:absolute; inset:0; background:rgba(13,15,18,.45); border-radius:12px; }
.ag-scroll { overflow-x:auto; }
.ag-scroll .ag-week { min-width:640px; }
`;

/**
 * @param {HTMLElement} container
 * @param {{ projectId: string, apiBase: string, getToken: () => Promise<string>, renderReminders?: (el) => void }} opts
 */
export function renderAgenda(container, opts) {
    const call = async (path, { method = 'GET', body } = {}) => {
        const res = await fetch(`${opts.apiBase}/api/voice/projects/${opts.projectId}${path}`, {
            method, headers: { Authorization: `Bearer ${await opts.getToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
            body: body ? JSON.stringify(body) : undefined
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    };
    let view = (() => { try { return localStorage.getItem('agenda_view') || (window.innerWidth < 700 ? 'list' : 'week'); } catch (_) { return 'week'; } })();
    let tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let cursor = parts(new Date(), tz).key;
    let data = null, loading = false, error = '', reqId = 0;

    container.innerHTML = `<style>${STYLES}${CSS}</style><div class="bl" style="max-width:none;">
        <div id="ag-notice"></div>
        <div class="bl-card" id="ag-conn"><div class="bl-dim">${L('Chargement…', 'Loading…')}</div></div>
        <div class="bl-card" id="ag-cal"></div>
        <div class="bl-card" id="ag-hours"></div>
        <div id="ag-reminders"></div>
    </div>`;
    const $ = (s) => container.querySelector(s);
    const notice = (type, html) => { $('#ag-notice').innerHTML = html ? `<div class="bl-note ${type}">${html}</div>` : ''; };

    // Back from Google: ?google=connected
    const qs = new URLSearchParams(location.search);
    if (qs.get('google') === 'connected') {
        notice('ok', L('Google Agenda connecté. Vos assistants peuvent maintenant réserver dans votre agenda.', 'Google Calendar connected. Your assistants can now book in your calendar.'));
        qs.delete('google');
        history.replaceState(null, '', `${location.pathname}${qs.toString() ? `?${qs}` : ''}${location.hash}`);
    }

    function range() {
        if (view === 'month') {
            const [y, m] = cursor.split('-').map(Number);
            const first = `${y}-${pad(m)}-01`;
            const start = mondayOf(first);
            return { start, days: 42 };
        }
        if (view === 'list') return { start: parts(new Date(), tz).key === cursor ? cursor : cursor, days: 14 };
        return { start: mondayOf(cursor), days: 7 };
    }

    async function load() {
        const { start, days } = range();
        const id = ++reqId;
        loading = true; paintCal();
        try {
            const d = await call(`/calendar?from=${encodeURIComponent(midnight(start, tz).toISOString())}&to=${encodeURIComponent(midnight(addDays(start, days), tz).toISOString())}`);
            if (id !== reqId) return;
            const tzChanged = d.settings?.timeZone && d.settings.timeZone !== tz;
            data = d; error = '';
            if (tzChanged) { tz = d.settings.timeZone; loading = false; paintConn(); paintHours(); return load(); }
        } catch (e) { if (id !== reqId) return; error = e.message; }
        loading = false;
        paintConn(); paintCal(); if (!$('#ag-hours').dataset.done) paintHours();
    }

    // ---------- connection ----------
    function paintConn() {
        const el = $('#ag-conn');
        if (!data) return;
        const logo = `<img class="ag-gcal" src="https://upload.wikimedia.org/wikipedia/commons/a/a5/Google_Calendar_icon_%282020%29.svg" alt="">`;
        if (data.connected) {
            el.innerHTML = `<div class="ag-head">${logo}<div style="flex:1; min-width:180px;"><div class="bl-title" style="font-size:1rem;">Google Agenda</div><div class="bl-dim">${esc(data.email || '')}</div></div>
                <span class="bl-chip ok">${L('Connecté', 'Connected')}</span>
                <button class="bl-btn ghost" id="ag-disc" style="min-height:36px;"><span class="material-icons">link_off</span> ${L('Déconnecter', 'Disconnect')}</button></div>`;
        } else {
            el.innerHTML = `<div class="ag-head">${logo}<div style="flex:1; min-width:220px;"><div class="bl-title" style="font-size:1rem;">${data.expired ? L('Reconnectez votre Google Agenda', 'Reconnect your Google Calendar') : L('Connectez votre Google Agenda', 'Connect your Google Calendar')}</div>
                <div class="bl-dim">${data.expired ? L('L\'accès a expiré ou a été retiré : vos assistants ne peuvent plus réserver.', 'Access expired or was removed: your assistants can no longer book.') : L('Vos assistants (téléphone et messages) pourront voir vos disponibilités et réserver directement. Vous verrez votre agenda ici.', 'Your assistants (phone and messages) will see your availability and book directly. You will see your calendar here.')}</div></div>
                <button class="bl-btn" id="ag-connect"><span class="material-icons">event_available</span> ${L('Connecter Google Agenda', 'Connect Google Calendar')}</button></div>`;
        }
        el.querySelector('#ag-connect')?.addEventListener('click', async (e) => {
            e.currentTarget.disabled = true;
            try { const r = await call('/calendar/connect', { method: 'POST', body: { returnTo: `${location.origin}${location.pathname}#agenda` } }); location.href = r.url; }
            catch (err) { notice('err', esc(err.message)); e.currentTarget.disabled = false; }
        });
        el.querySelector('#ag-disc')?.addEventListener('click', async (e) => {
            if (!(await window.erpConfirm(L('Déconnecter Google Agenda ? Vos assistants ne pourront plus réserver de rendez-vous : ils prendront un message à la place.', 'Disconnect Google Calendar? Your assistants will no longer book appointments: they will take a message instead.')))) return;
            e.currentTarget.disabled = true;
            try { await call('/calendar/disconnect', { method: 'POST', body: {} }); notice('ok', L('Google Agenda déconnecté.', 'Google Calendar disconnected.')); await load(); }
            catch (err) { notice('err', esc(err.message)); e.currentTarget.disabled = false; }
        });
    }

    // ---------- calendar ----------
    const today = () => parts(new Date(), tz).key;
    /** Events split per day: { [dayKey]: { allDay: [], timed: [{ev, startMin, endMin}] } } */
    function byDay(events) {
        const out = {};
        const slot = (k) => (out[k] = out[k] || { allDay: [], timed: [] });
        for (const ev of events) {
            if (ev.allDay) {
                let k = ev.start.slice(0, 10);
                const end = (ev.end || ev.start).slice(0, 10);
                for (let i = 0; i < 60 && (k < end || i === 0); i++, k = addDays(k, 1)) slot(k).allDay.push(ev);
                continue;
            }
            const s = new Date(ev.start), e = new Date(ev.end || ev.start);
            let k = parts(s, tz).key;
            const lastKey = parts(new Date(e.getTime() - 1), tz).key;
            for (let i = 0; i < 14; i++) {
                const dayStart = midnight(k, tz).getTime(), dayEnd = midnight(addDays(k, 1), tz).getTime();
                const a = Math.max(s.getTime(), dayStart), b = Math.min(e.getTime(), dayEnd);
                if (b > a || s.getTime() === e.getTime()) slot(k).timed.push({ ev, startMin: (a - dayStart) / 60000, endMin: Math.max((b - dayStart) / 60000, (a - dayStart) / 60000 + 20) });
                if (k >= lastKey) break;
                k = addDays(k, 1);
            }
        }
        return out;
    }
    /** Side-by-side columns for overlapping events. */
    function layout(items) {
        items.sort((x, y) => x.startMin - y.startMin || y.endMin - x.endMin);
        const groups = [];
        let cur = [], curEnd = -1;
        for (const it of items) {
            if (it.startMin >= curEnd && cur.length) { groups.push(cur); cur = []; }
            cur.push(it); curEnd = Math.max(curEnd, it.endMin);
        }
        if (cur.length) groups.push(cur);
        for (const g of groups) {
            const cols = [];
            for (const it of g) {
                let c = cols.findIndex(end => end <= it.startMin);
                if (c === -1) { c = cols.length; cols.push(0); }
                cols[c] = it.endMin; it.col = c;
            }
            g.forEach(it => { it.cols = cols.length; });
        }
        return items;
    }
    const evClass = (ev) => `${ev.quasar ? 'q' : ''} ${ev.busy === false ? 'free' : ''}`;
    const evTime = (ev) => ev.allDay ? L('Toute la journée', 'All day') : `${timeLabel(ev.start, tz)} – ${timeLabel(ev.end, tz)}`;

    function weekHtml(map) {
        const { start } = range();
        const keys = Array.from({ length: 7 }, (_, i) => addDays(start, i));
        const s = data?.settings || { startHour: 9, endHour: 17, days: [1, 2, 3, 4, 5] };
        let hMin = Math.min(s.startHour, 8), hMax = Math.max(s.endHour, 18);
        keys.forEach(k => (map[k]?.timed || []).forEach(t => { hMin = Math.min(hMin, Math.floor(t.startMin / 60)); hMax = Math.max(hMax, Math.ceil(t.endMin / 60)); }));
        hMax = Math.min(24, hMax);
        const hours = Array.from({ length: hMax - hMin }, (_, i) => hMin + i);
        const nowP = parts(new Date(), tz);
        const anyAllDay = keys.some(k => map[k]?.allDay.length);
        return `<div class="ag-scroll"><div class="ag-week">
            <div style="border-bottom:1px solid var(--border, #2d3139);"></div>
            ${keys.map(k => `<div class="ag-dh ${k === nowP.key ? 'today' : ''}">${dayLabel(k, { weekday: 'short' })}<b>${Number(k.slice(8))}</b></div>`).join('')}
            ${anyAllDay ? `<div class="ag-allday"><div>${L('Journée', 'All day')}</div>${keys.map(k => `<div>${(map[k]?.allDay || []).map(ev => `<button class="ag-chipev ${evClass(ev)}" data-ev="${esc(ev.id)}">${esc(ev.title || L('(Sans titre)', '(No title)'))}</button>`).join('')}</div>`).join('')}</div>` : ''}
            <div class="ag-hours">${hours.map(h => `<div class="ag-hour">${h ? `${pad(h)}:00` : ''}</div>`).join('')}</div>
            ${keys.map(k => {
                const open = s.days.includes(dow(k));
                const items = layout([...(map[k]?.timed || [])]);
                return `<div class="ag-col">
                    ${hours.map(h => `<div class="ag-slot ${open && h >= s.startHour && h < s.endHour ? '' : 'closed'}"></div>`).join('')}
                    ${items.map(it => {
                        const top = (it.startMin / 60 - hMin) * HOUR_PX, height = Math.max(20, (it.endMin - it.startMin) / 60 * HOUR_PX - 2);
                        const w = 100 / it.cols;
                        return `<button class="ag-ev ${evClass(it.ev)}" data-ev="${esc(it.ev.id)}" style="top:${top}px; height:${height}px; left:calc(${it.col * w}% + 2px); width:calc(${w}% - 4px);"><b>${esc(it.ev.title || L('(Sans titre)', '(No title)'))}</b>${height > 30 ? esc(timeLabel(it.ev.start, tz)) : ''}</button>`;
                    }).join('')}
                    ${k === nowP.key && nowP.h >= hMin && nowP.h < hMax ? `<div class="ag-now" style="top:${(nowP.h + nowP.min / 60 - hMin) * HOUR_PX}px;"></div>` : ''}
                </div>`;
            }).join('')}
        </div></div>`;
    }
    function monthHtml(map) {
        const { start } = range();
        const month = cursor.slice(0, 7);
        const t = today();
        return `<div class="ag-month">
            ${DAYS().map(([, l]) => `<div class="ag-mh">${l}</div>`).join('')}
            ${Array.from({ length: 42 }, (_, i) => addDays(start, i)).map(k => {
                const evs = [...(map[k]?.allDay || []).map(ev => ({ ev })), ...(map[k]?.timed || []).sort((a, b) => a.startMin - b.startMin)];
                return `<div class="ag-mc ${k.slice(0, 7) !== month ? 'out' : ''} ${k === t ? 'today' : ''}" data-day="${k}">
                    <span class="n">${Number(k.slice(8))}</span>
                    ${evs.slice(0, 3).map(({ ev }) => `<button class="ag-chipev ${evClass(ev)}" data-ev="${esc(ev.id)}">${ev.allDay ? '' : `${timeLabel(ev.start, tz)} `}${esc(ev.title || L('(Sans titre)', '(No title)'))}</button>`).join('')}
                    ${evs.length > 3 ? `<span class="ag-more">+ ${evs.length - 3}</span>` : ''}
                </div>`;
            }).join('')}
        </div>`;
    }
    function listHtml(map) {
        const { start, days } = range();
        const t = today();
        const keys = Array.from({ length: days }, (_, i) => addDays(start, i)).filter(k => map[k]?.allDay.length || map[k]?.timed.length);
        if (!keys.length) return `<div class="bl-dim" style="padding:20px 0; text-align:center;">${L('Rien de prévu dans les 14 prochains jours.', 'Nothing planned in the next 14 days.')}</div>`;
        return `<div class="ag-list">${keys.map(k => `
            <div class="day ${k === t ? 'today' : ''}">${k === t ? L('Aujourd\'hui', 'Today') + ' · ' : ''}${dayLabel(k, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
            ${[...(map[k].allDay || []).map(ev => ({ ev })), ...(map[k].timed || []).sort((a, b) => a.startMin - b.startMin)].map(({ ev }) => `
                <button class="ag-li ${evClass(ev)}" data-ev="${esc(ev.id)}"><span class="bar"></span><span class="t">${esc(evTime(ev))}</span>
                    <span style="flex:1; min-width:0;"><strong>${esc(ev.title || L('(Sans titre)', '(No title)'))}</strong>${ev.quasar ? ` <span class="bl-chip ok" style="font-size:.65rem;">${L('Réservé par votre assistant', 'Booked by your assistant')}</span>` : ''}${ev.location ? `<br><span class="bl-dim">${esc(ev.location)}</span>` : ''}</span></button>`).join('')}`).join('')}</div>`;
    }
    function title() {
        const { start } = range();
        if (view === 'month') return keyToUTC(`${cursor.slice(0, 7)}-01`).toLocaleDateString(loc(), { timeZone: 'UTC', month: 'long', year: 'numeric' });
        if (view === 'list') return L('Prochains 14 jours', 'Next 14 days');
        const end = addDays(start, 6);
        return `${dayLabel(start, { day: 'numeric', month: 'short' })} – ${dayLabel(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    function paintCal() {
        const el = $('#ag-cal');
        if (data && !data.connected) { el.style.display = 'none'; return; }
        el.style.display = '';
        const map = byDay(data?.events || []);
        const body = view === 'month' ? monthHtml(map) : view === 'list' ? listHtml(map) : weekHtml(map);
        el.innerHTML = `
            <div class="ag-tools">
                ${view === 'list' ? '' : `<button class="ag-nav" data-nav="-1" title="${L('Précédent', 'Previous')}"><span class="material-icons">chevron_left</span></button>
                <button class="ag-nav" data-nav="1" title="${L('Suivant', 'Next')}"><span class="material-icons">chevron_right</span></button>
                <button class="bl-btn ghost" data-nav="0" style="min-height:36px;">${L('Aujourd\'hui', 'Today')}</button>`}
                <h3>${esc(title())}</h3>
                <button class="ag-nav" data-refresh title="${L('Actualiser', 'Refresh')}"><span class="material-icons">refresh</span></button>
                <div class="ag-seg">${[['week', L('Semaine', 'Week')], ['month', L('Mois', 'Month')], ['list', L('Liste', 'List')]].map(([v, l]) => `<button data-view="${v}" class="${view === v ? 'on' : ''}">${l}</button>`).join('')}</div>
            </div>
            ${error ? `<div class="bl-note err" style="margin-bottom:10px;">${esc(error)}</div>` : ''}
            <div class="${loading ? 'ag-loading' : ''}">${body}</div>
            <div class="ag-legend"><span><i style="background:var(--gold, #dfa53a);"></i>${L('Réservé par votre assistant IA', 'Booked by your AI assistant')}</span><span><i style="background:#3b82f6;"></i>${L('Autres événements', 'Other events')}</span>${view === 'week' ? `<span><i style="background:repeating-linear-gradient(135deg, rgba(255,255,255,.25) 0 2px, transparent 2px 4px);"></i>${L('Hors des heures de réservation', 'Outside booking hours')}</span>` : ''}<span style="margin-left:auto;">${L('Lu en direct depuis Google Agenda', 'Read live from Google Calendar')} · ${esc(tz)}</span></div>`;
        el.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => {
            const n = Number(b.dataset.nav);
            if (n === 0) cursor = today();
            else if (view === 'month') { const [y, m] = cursor.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); cursor = d.toISOString().slice(0, 10); }
            else cursor = addDays(cursor, 7 * n);
            load();
        }));
        el.querySelector('[data-refresh]').addEventListener('click', load);
        el.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
            view = b.dataset.view; if (view === 'list') cursor = today();
            try { localStorage.setItem('agenda_view', view); } catch (_) { }
            load();
        }));
        el.querySelectorAll('[data-ev]').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); openEvent((data?.events || []).find(x => x.id === b.dataset.ev)); }));
        el.querySelectorAll('[data-day]').forEach(c => c.addEventListener('click', () => { cursor = c.dataset.day; view = 'week'; load(); }));
    }
    function openEvent(ev) {
        if (!ev) return;
        const day = ev.allDay ? dayLabel(ev.start.slice(0, 10), { weekday: 'long', day: 'numeric', month: 'long' }) : new Date(ev.start).toLocaleDateString(loc(), { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' });
        const ov = document.createElement('div');
        ov.className = 'ag-pop';
        ov.innerHTML = `<div>
            <div style="display:flex; gap:10px; align-items:flex-start;"><span class="material-icons" style="color:${ev.quasar ? 'var(--gold, #dfa53a)' : '#3b82f6'};">event</span>
                <div style="flex:1; min-width:0;"><div style="font-weight:800; font-size:1.05rem;">${esc(ev.title || L('(Sans titre)', '(No title)'))}</div>
                <div class="bl-dim" style="margin-top:2px; text-transform:capitalize;">${esc(day)}</div><div class="bl-dim">${esc(evTime(ev))}</div></div>
                <button class="ag-nav" data-x style="width:32px; height:32px;"><span class="material-icons">close</span></button></div>
            ${ev.quasar ? `<div class="bl-chip ok" style="margin-top:12px; display:inline-block;">${L('Réservé par votre assistant IA', 'Booked by your AI assistant')}</div>` : ''}
            ${ev.location ? `<div style="margin-top:12px; font-size:.88rem;"><span class="material-icons" style="font-size:1rem; vertical-align:-3px; color:var(--text-dim, #94a3b8);">place</span> ${esc(ev.location)}</div>` : ''}
            ${ev.description ? `<div style="margin-top:12px; font-size:.85rem; white-space:pre-line; color:#cbd5e1; max-height:200px; overflow-y:auto;">${esc(ev.description)}</div>` : ''}
            ${ev.link ? `<a class="bl-btn ghost" href="${esc(ev.link)}" target="_blank" rel="noopener" style="margin-top:16px; text-decoration:none; width:100%;"><span class="material-icons">open_in_new</span> ${L('Ouvrir dans Google Agenda', 'Open in Google Calendar')}</a>` : ''}
        </div>`;
        document.body.appendChild(ov);
        const close = () => ov.remove();
        ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-x]')) close(); });
    }

    // ---------- booking hours ----------
    function paintHours() {
        const el = $('#ag-hours');
        const s = data?.settings;
        if (!s) return;
        el.dataset.done = '1';
        el.innerHTML = `<form id="ag-form">
            <div class="bl-title" style="margin-bottom:4px;">${L('Prise de rendez-vous', 'Booking')}</div>
            <div class="bl-dim" style="margin-bottom:12px;">${L('Vos assistants IA (téléphone et messages) ne proposent que des créneaux libres dans votre agenda, pendant ces heures.', 'Your AI assistants (phone and messages) only offer free slots in your calendar, during these hours.')}</div>
            <div class="bl-grid">
                <label class="bl-field">${L('Fuseau horaire', 'Time zone')}<select class="bl-input" name="timeZone">${[...new Set([s.timeZone, ...TIME_ZONES])].map(z => `<option ${z === s.timeZone ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></label>
                <label class="bl-field">${L('Durée d\'un rendez-vous (min)', 'Appointment length (min)')}<input class="bl-input" name="slotMinutes" type="number" min="10" max="240" step="5" value="${esc(s.slotMinutes)}"></label>
                <label class="bl-field">${L('Ouverture (heure)', 'Opens (hour)')}<input class="bl-input" name="startHour" type="number" min="0" max="23" value="${esc(s.startHour)}"></label>
                <label class="bl-field">${L('Fermeture (heure)', 'Closes (hour)')}<input class="bl-input" name="endHour" type="number" min="1" max="24" value="${esc(s.endHour)}"></label>
                <label class="bl-field">${L('Délai minimum (heures)', 'Minimum notice (hours)')}<input class="bl-input" name="minNoticeHours" type="number" min="0" max="168" value="${esc(s.minNoticeHours)}"></label>
            </div>
            <div class="bl-row" style="margin-top:12px;">${DAYS().map(([n, l]) => `<label class="bl-chip ${s.days.includes(n) ? 'ok' : 'off'}" style="cursor:pointer; padding:6px 12px;"><input type="checkbox" name="day" value="${n}" ${s.days.includes(n) ? 'checked' : ''} style="display:none;">${l}</label>`).join('')}</div>
            <div class="bl-row" style="margin-top:14px;"><button type="submit" class="bl-btn"><span class="material-icons">save</span> ${L('Enregistrer', 'Save')}</button></div>
        </form>`;
        el.querySelectorAll('[name=day]').forEach(i => i.addEventListener('change', () => { i.parentElement.className = `bl-chip ${i.checked ? 'ok' : 'off'}`; }));
        el.querySelector('#ag-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const f = e.currentTarget, v = (n) => f.querySelector(`[name=${n}]`).value;
            const btn = e.submitter; if (btn) btn.disabled = true;
            try {
                const res = await fetch(`${opts.apiBase}/api/voice/projects/${opts.projectId}/settings`, {
                    method: 'PUT', headers: { Authorization: `Bearer ${await opts.getToken()}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ timeZone: v('timeZone'), slotMinutes: v('slotMinutes'), startHour: v('startHour'), endHour: v('endHour'), minNoticeHours: v('minNoticeHours'), days: [...f.querySelectorAll('[name=day]:checked')].map(i => Number(i.value)) })
                });
                const r = await res.json().catch(() => ({}));
                if (!res.ok || r.success === false) throw new Error(r.error || `HTTP ${res.status}`);
                notice('ok', L('Heures de réservation enregistrées.', 'Booking hours saved.'));
                delete el.dataset.done;
                await load();
            } catch (err) { notice('err', esc(err.message)); }
            if (btn) btn.disabled = false;
        });
    }

    opts.renderReminders?.($('#ag-reminders'));
    load();
    return { refresh: load };
}
