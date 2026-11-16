// Live AI agent chat of a demo — shared by the website demo (bubble) and the demo ERP ("Test the agent").
// The conversation and the bookings live in the visitor's browser (localStorage), so the website chat
// shows up live in the demo ERP inbox and calendar (same origin), without writing to the database.

export const demoLang = (d) => (d.lang === 'fr' || d.lang === 'en' ? d.lang : (d.erp?.lang === 'fr' || /\b(QC|Québec|Quebec)\b/i.test(d.address || '') ? 'fr' : 'en'));
export const chatKey = (id) => `qdemo-chat-${id}`;
export const erpKey = (id) => `qdemo-erp-${id}`;
const read = (k, fb) => { try { return JSON.parse(localStorage.getItem(k) || '') || fb; } catch (_) { return fb; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { } };
export const loadChat = (id) => read(chatKey(id), { messages: [], bookings: [] });

const TXT = {
    en: {
        role: 'AI assistant · replies instantly', open: 'Chat with us', teaser: (n) => `Hi! I'm ${n} 👋 Any question? I answer instantly.`,
        hello: (n, b) => `Hi! I'm ${n}, the virtual assistant of ${b}. How can I help you today?`, ph: 'Write a message…', send: 'Send', close: 'Close',
        chips: ['What are your prices?', 'Book an appointment', 'Where are you located?'], chipService: (s) => `Tell me about ${s}`,
        booked: 'Appointment booked', seeErp: 'See it in your ERP →', foot: 'Live demo · AI by Solutions Quasar', reset: 'New conversation',
        error: 'Sorry, I could not answer. Please try again.', daily_limit: 'This demo reached its message limit for today. Contact Solutions Quasar to keep testing.', rate_limit: 'Too many messages in a short time. Please wait a few minutes.'
    },
    fr: {
        role: 'Assistant IA · répond instantanément', open: 'Écrivez-nous', teaser: (n) => `Bonjour ! Je suis ${n} 👋 Une question ? Je réponds tout de suite.`,
        hello: (n, b) => `Bonjour ! Je suis ${n}, l'assistant virtuel de ${b}. Comment puis-je vous aider ?`, ph: 'Écrivez un message…', send: 'Envoyer', close: 'Fermer',
        chips: ['Quels sont vos tarifs ?', 'Prendre rendez-vous', 'Où êtes-vous situés ?'], chipService: (s) => `Parlez-moi de : ${s}`,
        booked: 'Rendez-vous confirmé', seeErp: 'Le voir dans votre ERP →', foot: 'Démo en direct · IA par Solutions Quasar', reset: 'Nouvelle conversation',
        error: 'Désolé, je n\'ai pas pu répondre. Réessayez.', daily_limit: 'Cette démo a atteint sa limite de messages pour aujourd\'hui. Contactez Solutions Quasar pour continuer.', rate_limit: 'Trop de messages en peu de temps. Patientez quelques minutes.'
    }
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const localIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Free slots: next 5 business days, 9:00–16:00 every hour, minus the demo ERP calendar
export function freeSlots(demo, lang) {
    const busy = [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    (demo.erp?.events || []).forEach(e => { const [h, m] = (e.start || '09:00').split(':').map(Number); const s = new Date(today.getTime() + e.dayOffset * 86400e3); s.setHours(h, m, 0, 0); busy.push([s, new Date(s.getTime() + (e.duration || 60) * 60000)]); });
    (read(erpKey(demo.id), {}).events || []).forEach(e => { const s = new Date(e.start); busy.push([s, new Date(s.getTime() + (e.duration || 60) * 60000)]); });
    const out = [];
    const day = new Date(today);
    while (out.length < 15) {
        day.setDate(day.getDate() + 1);
        if (day.getDay() === 0 || day.getDay() === 6) continue;
        let perDay = 0;
        for (const h of [9, 10, 11, 13, 14, 15, 16]) {
            const s = new Date(day); s.setHours(h, 0, 0, 0);
            const e = new Date(s.getTime() + 3600e3);
            if (busy.some(([a, b]) => s < b && e > a)) continue;
            out.push({ id: localIso(s), label: s.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) });
            if (++perDay >= 3) break;
        }
        if (day - today > 20 * 86400e3) break;
    }
    return out;
}

// Booking → sandbox ERP (contact + calendar event), read by erp-app.js
export function saveBooking(demo, b, linkChat = true) {
    const store = read(erpKey(demo.id), {});
    store.contacts ||= []; store.events ||= [];
    const id = `n${Date.now()}`;
    store.contacts.push({ id, name: b.name, company: '', email: b.email || '', phone: b.phone, city: '', source: 'website', stage: '', value: 0, service: b.service || '', tags: ['AI'], notes: '', createdAt: new Date().toISOString(), owner: 0, live: true });
    store.events.push({ id: `ne${Date.now()}`, title: `${b.service || 'Appointment'} – ${b.name}`, contactId: id, start: new Date(b.slot).toISOString(), duration: 60, type: 'appointment', owner: 0, ai: true });
    write(erpKey(demo.id), store);
    if (linkChat) {
        const chat = loadChat(demo.id);
        chat.contactId = id; chat.name = b.name;
        chat.bookings = [...(chat.bookings || []), b];
        write(chatKey(demo.id), chat);
    }
    return id;
}

let styled = false;
function injectStyle() {
    if (styled) return; styled = true;
    const css = `
    .qa-launch{position:fixed;right:22px;bottom:calc(22px + env(safe-area-inset-bottom));z-index:60;width:62px;height:62px;border-radius:50%;border:0;cursor:pointer;background:var(--primary);color:var(--on-primary,#fff);box-shadow:0 14px 34px -10px rgba(0,0,0,.45);display:grid;place-items:center;transition:transform .2s}
    .qa-launch:hover{transform:scale(1.06)}
    .qa-launch .qa-ic{font-family:'Material Icons Round','Material Icons';font-size:28px;line-height:1}
    .qa-launch::after{content:'';position:absolute;top:4px;right:4px;width:13px;height:13px;border-radius:50%;background:#22c55e;border:2px solid #fff}
    .qa-teaser{position:fixed;right:22px;bottom:calc(96px + env(safe-area-inset-bottom));z-index:60;max-width:260px;background:#fff;color:#111;padding:12px 14px;border-radius:14px 14px 4px 14px;box-shadow:0 14px 34px -12px rgba(0,0,0,.35);font-size:.9rem;line-height:1.4;cursor:pointer;animation:qaIn .4s cubic-bezier(.2,.8,.2,1) both}
    .qa-panel{position:fixed;right:22px;bottom:calc(22px + env(safe-area-inset-bottom));z-index:70;width:min(390px,calc(100vw - 24px));height:min(620px,calc(100dvh - 44px));background:#fff;color:#111;border-radius:20px;box-shadow:0 30px 70px -20px rgba(0,0,0,.45);display:flex;flex-direction:column;overflow:hidden;font-family:inherit;animation:qaIn .3s cubic-bezier(.2,.8,.2,1) both}
    @keyframes qaIn{from{opacity:0;transform:translateY(14px) scale(.98)}}
    .qa-h{display:flex;align-items:center;gap:12px;padding:14px 14px 14px 16px;background:var(--qa-dark,var(--dark,#111827));color:#fff}
    .qa-av{width:42px;height:42px;border-radius:50%;background:var(--primary);color:var(--on-primary,#fff);display:grid;place-items:center;font-weight:800;position:relative;flex-shrink:0}
    .qa-av::after{content:'';position:absolute;right:0;bottom:0;width:11px;height:11px;border-radius:50%;background:#22c55e;border:2px solid var(--qa-dark,var(--dark,#111827))}
    .qa-h b{display:block;font-size:.98rem}.qa-h small{opacity:.7;font-size:.75rem}
    .qa-x{margin-left:auto;width:36px;height:36px;border-radius:10px;border:0;background:rgba(255,255,255,.1);color:#fff;cursor:pointer;font-family:'Material Icons Round','Material Icons';font-size:20px}
    .qa-msgs{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:8px;background:#f6f7f9}
    .qa-m{max-width:84%;padding:10px 13px;border-radius:16px;line-height:1.45;font-size:.93rem;white-space:pre-wrap;word-wrap:break-word;animation:qaIn .25s ease both}
    .qa-m.ai{background:#fff;border:1px solid #eceef2;border-bottom-left-radius:4px;align-self:flex-start}
    .qa-m.client{background:var(--primary);color:var(--on-primary,#fff);border-bottom-right-radius:4px;align-self:flex-end}
    .qa-typing{align-self:flex-start;background:#fff;border:1px solid #eceef2;border-radius:16px;padding:12px 14px;display:flex;gap:4px}
    .qa-typing i{width:7px;height:7px;border-radius:50%;background:#9ca3af;animation:qaDot 1s infinite}.qa-typing i:nth-child(2){animation-delay:.15s}.qa-typing i:nth-child(3){animation-delay:.3s}
    @keyframes qaDot{0%,60%,100%{opacity:.3;transform:none}30%{opacity:1;transform:translateY(-3px)}}
    .qa-book{align-self:stretch;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:14px;padding:12px 14px;font-size:.88rem}
    .qa-book b{display:block;margin-bottom:2px}.qa-book a{display:inline-block;margin-top:6px;font-weight:800;color:#047857}
    .qa-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px 10px;background:#f6f7f9}
    .qa-chips button{border:1px solid #e5e7eb;background:#fff;border-radius:999px;padding:7px 12px;font-size:.82rem;cursor:pointer;color:#111;font-family:inherit}
    .qa-chips button:hover{border-color:var(--primary)}
    .qa-f{display:flex;gap:8px;padding:10px;border-top:1px solid #eceef2;background:#fff}
    .qa-f input{flex:1;height:44px;border-radius:12px;border:1px solid #e5e7eb;padding:0 14px;outline:0;font-size:16px;font-family:inherit;background:#f9fafb;color:#111}
    .qa-f input:focus{border-color:var(--primary);background:#fff}
    .qa-f button{width:44px;height:44px;border-radius:12px;border:0;background:var(--primary);color:var(--on-primary,#fff);cursor:pointer;font-family:'Material Icons Round','Material Icons';font-size:20px}
    .qa-f button:disabled{opacity:.5}
    .qa-foot{display:flex;justify-content:space-between;align-items:center;padding:6px 12px 8px;font-size:.7rem;color:#9ca3af;background:#fff}
    .qa-foot button{border:0;background:none;color:#6b7280;cursor:pointer;font-size:.7rem;font-family:inherit;padding:0}
    @media (max-width:680px){.qa-launch.qa-hide-mobile,.qa-teaser{display:none}.qa-panel{right:0;bottom:0;width:100vw;height:100dvh;border-radius:0}}`;
    const s = document.createElement('style'); s.textContent = css; document.head.append(s);
}

/**
 * mountAgent({ demo, lang, launcher: bool, erpUrl, onChange })
 * returns { open(), close() }
 */
export function mountAgent({ demo, lang = 'en', launcher = true, erpUrl = '', onChange = () => { } }) {
    injectStyle();
    const T = TXT[lang] || TXT.en;
    const name = (demo.erp?.agentName || 'Alex').slice(0, 30);
    const biz = demo.clinicName || '';
    let panel = null, busy = false, launch = null;

    if (launcher) {
        launch = document.createElement('button');
        launch.className = 'qa-launch qa-hide-mobile'; launch.setAttribute('aria-label', T.open);
        launch.innerHTML = '<span class="qa-ic">chat</span>';
        launch.onclick = () => open();
        document.body.append(launch);
        if (!sessionStorage.getItem('qa-teased')) setTimeout(() => {
            if (panel || matchMedia('(max-width:680px)').matches) return;
            const tz = document.createElement('div'); tz.className = 'qa-teaser'; tz.textContent = T.teaser(name);
            tz.onclick = () => { tz.remove(); open(); };
            document.body.append(tz); try { sessionStorage.setItem('qa-teased', '1'); } catch (_) { }
            setTimeout(() => tz.remove(), 9000);
        }, 5000);
    }

    const bubble = (m) => m.type === 'booking'
        ? `<div class="qa-book"><b>✓ ${esc(T.booked)}</b>${esc(m.label)} · ${esc(m.name)}${erpUrl ? `<br><a href="${esc(erpUrl)}" target="_blank" rel="noopener">${esc(T.seeErp)}</a>` : ''}</div>`
        : `<div class="qa-m ${m.from === 'client' ? 'client' : 'ai'}">${esc(m.text)}</div>`;

    function render() {
        const chat = loadChat(demo.id);
        const msgs = [{ from: 'ai', text: T.hello(name, biz) }, ...chat.messages];
        const services = (demo.services || []).map(s => (lang === 'fr' ? s.title_fr || s.title : s.title || s.title_fr)).filter(Boolean);
        const chips = chat.messages.length ? [] : [T.chips[0], services[0] ? T.chipService(services[0]) : '', T.chips[1], demo.address ? T.chips[2] : ''].filter(Boolean);
        panel.querySelector('.qa-msgs').innerHTML = msgs.map(bubble).join('') + (busy ? '<div class="qa-typing"><i></i><i></i><i></i></div>' : '');
        panel.querySelector('.qa-chips').innerHTML = chips.map(c => `<button type="button">${esc(c)}</button>`).join('');
        panel.querySelectorAll('.qa-chips button').forEach(b => b.onclick = () => send(b.textContent));
        const box = panel.querySelector('.qa-msgs'); box.scrollTop = box.scrollHeight;
    }

    async function send(text) {
        text = String(text || '').trim().slice(0, 800);
        if (!text || busy) return;
        const chat = loadChat(demo.id);
        chat.messages.push({ from: 'client', text, at: new Date().toISOString() });
        write(chatKey(demo.id), chat); onChange();
        busy = true; render();
        panel.querySelector('.qa-f button').disabled = true;
        let reply = T.error, booking = null;
        try {
            const res = await fetch(`/api/demos/${encodeURIComponent(demo.id)}/agent`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lang, messages: chat.messages.filter(m => !m.type).slice(-12), slots: freeSlots(demo, lang) })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) { reply = data.reply; booking = data.booking; }
            else if (data.error === 'daily_limit' || data.error === 'rate_limit') reply = T[data.error];
        } catch (_) { }
        const after = loadChat(demo.id);
        after.messages.push({ from: 'ai', text: reply, at: new Date().toISOString() });
        write(chatKey(demo.id), after);
        if (booking) {
            saveBooking(demo, booking);
            const c = loadChat(demo.id);
            c.messages.push({ type: 'booking', from: 'ai', label: booking.label, name: booking.name, text: `${T.booked}: ${booking.label}`, at: new Date().toISOString() });
            write(chatKey(demo.id), c);
        }
        busy = false; onChange();
        if (panel) { render(); panel.querySelector('.qa-f button').disabled = false; panel.querySelector('.qa-f input').focus(); }
    }

    function open() {
        if (panel) return;
        document.querySelector('.qa-teaser')?.remove();
        if (launch) launch.style.display = 'none';
        panel = document.createElement('div');
        panel.className = 'qa-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', name);
        panel.innerHTML = `
            <div class="qa-h"><div class="qa-av">${esc(name.charAt(0).toUpperCase())}</div><div><b>${esc(name)}</b><small>${esc(T.role)}</small></div><button class="qa-x" aria-label="${esc(T.close)}">close</button></div>
            <div class="qa-msgs" aria-live="polite"></div>
            <div class="qa-chips"></div>
            <form class="qa-f"><input placeholder="${esc(T.ph)}" maxlength="800" autocomplete="off" enterkeyhint="send"><button aria-label="${esc(T.send)}">send</button></form>
            <div class="qa-foot"><span>${esc(T.foot)}</span><button type="button" class="qa-reset">${esc(T.reset)}</button></div>`;
        document.body.append(panel);
        panel.querySelector('.qa-x').onclick = close;
        panel.querySelector('.qa-reset').onclick = () => { const c = loadChat(demo.id); write(chatKey(demo.id), { messages: [], bookings: c.bookings || [] }); onChange(); render(); };
        panel.querySelector('.qa-f').onsubmit = (e) => { e.preventDefault(); const i = panel.querySelector('.qa-f input'); const v = i.value; i.value = ''; send(v); };
        document.addEventListener('keydown', onKey);
        render();
        if (!matchMedia('(max-width:680px)').matches) panel.querySelector('.qa-f input').focus();
    }
    function close() {
        panel?.remove(); panel = null;
        if (launch) launch.style.display = '';
        document.removeEventListener('keydown', onKey);
    }
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    return { open, close };
}
