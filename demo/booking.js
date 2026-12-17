// Automated booking of a demo site (ERP › Démos Web › Réservation): the visitor picks a free slot in the
// request form. Off unless demo.booking.enabled is true.
// A slot is held by demos/{id}/booked_slots/{YYYY-MM-DDTHH:MM}: the request and the hold are written in one
// batch, and the rules refuse a hold that already exists, so two visitors never get the same slot.
// Times are the business's opening hours read as local times (no time zone conversion).

export const BOOKING_DEFAULTS = { enabled: false, days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', duration: 60, horizon: 14, notice: 2 };
export const SLOT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const hm = (s, dflt) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : dflt; };
const clamp = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : dflt; };
const pad = (n) => String(n).padStart(2, '0');

/** The demo's booking settings, cleaned; null when booking is off. */
export function bookingConfig(raw) {
    const b = raw?.booking;
    if (!b || b.enabled !== true) return null;
    const days = (Array.isArray(b.days) ? b.days : BOOKING_DEFAULTS.days).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
    const start = hm(b.start, 9 * 60), end = hm(b.end, 17 * 60);
    return {
        days: [...new Set(days)].sort(),
        start, end: end > start ? end : start + 60,
        duration: clamp(b.duration, 15, 240, 60),
        horizon: clamp(b.horizon, 1, 60, 14),
        notice: clamp(b.notice, 0, 168, 2)
    };
}

export const slotKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const slotDate = (key) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(key || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; };

/** Free slots, grouped by day: [{ day: Date, slots: [key…] }] — only days that still have one. */
export function freeSlots(cfg, now = new Date(), taken = new Set()) {
    if (!cfg) return [];
    const out = [];
    const earliest = now.getTime() + cfg.notice * 3600e3;
    for (let i = 0; i <= cfg.horizon; i++) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
        if (!cfg.days.includes(day.getDay())) continue;
        const slots = [];
        for (let t = cfg.start; t + cfg.duration <= cfg.end; t += cfg.duration) {
            const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(t / 60), t % 60);
            const key = slotKey(at);
            if (at.getTime() >= earliest && !taken.has(key)) slots.push(key);
        }
        if (slots.length) out.push({ day, slots });
    }
    return out;
}

const TXT = {
    fr: { label: 'Choisissez votre rendez-vous', none: 'Aucune plage libre pour le moment. Envoyez votre demande, nous vous proposerons un moment.', pick: 'Choisissez une heure pour continuer.', taken: 'Cette plage vient d’être réservée. Choisissez-en une autre.', ok: 'Rendez-vous confirmé', at: 'à', loading: 'Recherche des disponibilités…' },
    en: { label: 'Choose your appointment', none: 'No open slot right now. Send your request and we will suggest a time.', pick: 'Choose a time to continue.', taken: 'This slot was just booked. Please choose another one.', ok: 'Appointment confirmed', at: 'at', loading: 'Checking availability…' },
    es: { label: 'Elija su cita', none: 'No hay horarios libres por ahora. Envíe su solicitud y le propondremos uno.', pick: 'Elija una hora para continuar.', taken: 'Este horario acaba de reservarse. Elija otro.', ok: 'Cita confirmada', at: 'a las', loading: 'Buscando disponibilidad…' },
    ko: { label: '예약 시간을 선택하세요', none: '현재 가능한 시간이 없습니다. 문의를 보내 주시면 시간을 제안해 드립니다.', pick: '계속하려면 시간을 선택하세요.', taken: '방금 예약된 시간입니다. 다른 시간을 선택해 주세요.', ok: '예약 확정', at: '', loading: '가능한 시간 확인 중…' }
};
const LOCALE = { fr: 'fr-CA', en: 'en-US', es: 'es-US', ko: 'ko-KR' };
export const bookingText = (lang) => TXT[lang] || TXT.en;

export function formatSlot(key, lang) {
    const d = slotDate(key); if (!d) return '';
    const loc = LOCALE[lang] || 'en-US';
    const day = d.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' });
    const time = d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
    return `${day} ${bookingText(lang).at} ${time}`.replace(/\s+/g, ' ').trim();
}

// min-width:0 — the form is a grid whose 1fr columns would otherwise widen to the row of days (which
// does not wrap) and push the whole page off the phone screen; the days scroll inside the card instead.
const CSS = `
#bk-field,.bk{min-width:0;max-width:100%}
.bk{display:flex;flex-direction:column;gap:10px}
.bk-days{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 6px;scrollbar-width:thin;min-width:0;max-width:100%;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch}
.bk-day,.bk-time{font:inherit;cursor:pointer;border:1px solid var(--line);background:var(--bg);color:var(--ink);transition:background .15s,border-color .15s,color .15s}
.bk-day{flex:0 0 auto;min-width:62px;padding:8px 10px;border-radius:12px;display:flex;flex-direction:column;align-items:center;line-height:1.15}
.bk-day small{font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.bk-day b{font-size:1.15rem;font-weight:600}
.bk-times{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:8px}
.bk-time{padding:9px 6px;border-radius:10px;font-size:.92rem;font-weight:500}
.bk-day:hover,.bk-time:hover{border-color:var(--accent)}
.bk-day[aria-pressed=true],.bk-time[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.bk-day[aria-pressed=true] small{color:inherit;opacity:.85}
.bk-msg{font-size:.85rem;color:var(--muted);margin:0}
.bk-msg.err{color:#b42318;font-weight:600}
.bk-ok{display:inline-flex;align-items:center;gap:8px;background:var(--accent-soft);color:var(--accent-ink);border-radius:12px;padding:10px 14px;font-weight:600;margin:6px 0 0}`;

/** Field placed in the request form (filled by mountBooking). */
export function bookingFieldHtml(lang) {
    if (!document.getElementById('bk-css')) { const s = document.createElement('style'); s.id = 'bk-css'; s.textContent = CSS; document.head.appendChild(s); }
    const t = bookingText(lang);
    return `<div class="field full" id="bk-field"><label>${t.label}</label><div class="bk" id="bk"><p class="bk-msg">${t.loading}</p></div><input type="hidden" name="slot" value=""></div>`;
}

/**
 * Draws the day / time picker in #bk. loadTaken() → Promise<Set<key>>.
 * Returns { value(), require() → bool, refresh(msg) }.
 */
export function mountBooking({ cfg, lang, loadTaken }) {
    const box = document.getElementById('bk'), input = document.querySelector('#bk-field input[name=slot]');
    if (!box || !input) return null;
    const t = bookingText(lang), loc = LOCALE[lang] || 'en-US';
    let groups = [], dayIdx = 0, note = '', noteErr = false;
    const draw = () => {
        if (!groups.length) { box.innerHTML = `<p class="bk-msg">${t.none}</p>`; input.value = ''; return; }
        dayIdx = Math.min(dayIdx, groups.length - 1);
        const g = groups[dayIdx];
        box.innerHTML = `<div class="bk-days" role="group">${groups.map((x, i) => `<button type="button" class="bk-day" data-day="${i}" aria-pressed="${i === dayIdx}"><small>${x.day.toLocaleDateString(loc, { weekday: 'short' })}</small><b>${x.day.getDate()}</b><small>${x.day.toLocaleDateString(loc, { month: 'short' })}</small></button>`).join('')}</div>
            <div class="bk-times" role="group">${g.slots.map(k => `<button type="button" class="bk-time" data-slot="${k}" aria-pressed="${k === input.value}">${slotDate(k).toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' })}</button>`).join('')}</div>
            ${note ? `<p class="bk-msg${noteErr ? ' err' : ''}" role="alert">${note}</p>` : ''}`;
    };
    box.addEventListener('click', (e) => {
        const d = e.target.closest('[data-day]'), s = e.target.closest('[data-slot]');
        if (d) { dayIdx = +d.dataset.day; }
        if (s) { input.value = s.dataset.slot; note = ''; }
        if (d || s) draw();
    });
    const refresh = async (msg = '', err = false) => {
        let taken = new Set();
        try { taken = await loadTaken(); } catch (e) { console.warn('Booking: free slots not loaded', e); }
        groups = freeSlots(cfg, new Date(), taken);
        if (input.value && !groups.some(g => g.slots.includes(input.value))) input.value = '';
        note = msg; noteErr = err;
        draw();
    };
    refresh();
    return {
        value: () => input.value,
        // A slot is asked for only when one is offered (none free: the request goes as an ordinary one)
        require: () => { if (!groups.length || input.value) return true; note = t.pick; noteErr = true; draw(); box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return false; },
        refresh,
        taken: () => refresh(t.taken, true)
    };
}
