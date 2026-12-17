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
    ko: {
        role: 'AI 상담원 · 즉시 답변', open: '문의하기', teaser: (n) => `안녕하세요! ${n}입니다 👋 궁금한 점이 있으신가요? 바로 답변드려요.`,
        hello: (n, b) => `안녕하세요! ${b}의 가상 상담원 ${n}입니다. 무엇을 도와드릴까요?`, ph: '메시지를 입력하세요…', send: '보내기', close: '닫기',
        chips: ['가격이 어떻게 되나요?', '예약하기', '위치가 어디인가요?'], chipService: (s) => `${s}에 대해 알려 주세요`,
        booked: '예약 완료', seeErp: 'ERP에서 보기 →', foot: '라이브 데모 · Solutions Quasar AI', reset: '새 대화',
        error: '죄송합니다. 답변하지 못했습니다. 다시 시도해 주세요.', daily_limit: '이 데모는 오늘 메시지 한도에 도달했습니다.', rate_limit: '짧은 시간에 메시지가 너무 많습니다. 몇 분 후 다시 시도해 주세요.'
    },
    es: {
        role: 'Asistente IA · responde al instante', open: 'Escríbanos', teaser: (n) => `¡Hola! Soy ${n} 👋 ¿Alguna pregunta? Respondo al instante.`,
        hello: (n, b) => `¡Hola! Soy ${n}, el asistente virtual de ${b}. ¿En qué puedo ayudarle?`, ph: 'Escriba un mensaje…', send: 'Enviar', close: 'Cerrar',
        chips: ['¿Cuáles son sus precios?', 'Reservar una cita', '¿Dónde están ubicados?'], chipService: (s) => `Hábleme de: ${s}`,
        booked: 'Cita confirmada', seeErp: 'Ver en su ERP →', foot: 'Demo en vivo · IA de Solutions Quasar', reset: 'Nueva conversación',
        error: 'Lo siento, no pude responder. Inténtelo de nuevo.', daily_limit: 'Esta demo alcanzó su límite de mensajes por hoy.', rate_limit: 'Demasiados mensajes en poco tiempo. Espere unos minutos.'
    },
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

// Website (customers): one entry point to write or call, no demo wording
const SITE = {
    ko: {
        launch: '궁금하신가요?', launchSub: '채팅 또는 전화 문의', call: '전화', write: '채팅',
        teaser: (n) => `안녕하세요! ${n}입니다 👋 메시지나 전화 주세요. 24시간 바로 답변드려요.`,
        foot: '24시간 즉시 답변', role: '온라인 · 즉시 답변',
        daily_limit: '지금은 상담원을 이용할 수 없습니다. 전화 또는 문의 양식을 이용해 주세요.'
    },
    es: {
        launch: '¿Preguntas?', launchSub: 'Escríbanos o llámenos', call: 'Llamar', write: 'Escribir',
        teaser: (n) => `¡Hola! Soy ${n} 👋 Escríbame o llámeme, respondo al instante, 24/7.`,
        foot: 'Respuestas inmediatas, 24/7', role: 'En línea · responde al instante',
        daily_limit: 'Nuestro asistente no está disponible en este momento. Llámenos o use el formulario de contacto.'
    },
    en: {
        launch: 'Questions?', launchSub: 'Chat or call us', call: 'Call', write: 'Write',
        teaser: (n) => `Hi! I'm ${n} 👋 Write to me or call me, I answer right away, 24/7.`,
        foot: 'Instant answers, 24/7', role: 'Online · replies instantly',
        daily_limit: 'Our assistant is not available right now. Please call us or use the contact form.'
    },
    fr: {
        launch: 'Des questions ?', launchSub: 'Écrivez-nous ou appelez-nous', call: 'Appeler', write: 'Écrire',
        teaser: (n) => `Bonjour ! Je suis ${n} 👋 Écrivez-moi ou appelez-moi, je réponds tout de suite, 24 h/24.`,
        foot: 'Réponses instantanées, 24 h/24', role: 'En ligne · répond instantanément',
        daily_limit: 'Notre assistant n\'est pas disponible pour le moment. Appelez-nous ou utilisez le formulaire de contact.'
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
            out.push({ id: localIso(s), label: s.toLocaleString(lang === 'fr' ? 'fr-CA' : lang === 'es' ? 'es-US' : lang === 'ko' ? 'ko-KR' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) });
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
    .qa-launch{position:fixed;right:22px;bottom:calc(22px + env(safe-area-inset-bottom));z-index:60;width:62px;height:62px;border-radius:50%;border:0;cursor:pointer;background:var(--qa-accent,var(--primary));color:var(--qa-on,var(--on-primary,#fff));box-shadow:0 14px 34px -10px rgba(0,0,0,.45);display:grid;place-items:center;transition:transform .2s}
    .qa-launch:hover{transform:scale(1.06)}
    .qa-launch .qa-ic{font-family:'Material Icons Round','Material Icons';font-size:28px;line-height:1}
    .qa-launch::after{content:'';position:absolute;top:4px;right:4px;width:13px;height:13px;border-radius:50%;background:#22c55e;border:2px solid #fff}
    .qa-teaser{position:fixed;right:22px;bottom:calc(96px + env(safe-area-inset-bottom));z-index:60;max-width:260px;background:#fff;color:#111;padding:12px 14px;border-radius:14px 14px 4px 14px;box-shadow:0 14px 34px -12px rgba(0,0,0,.35);font-size:.9rem;line-height:1.4;cursor:pointer;animation:qaIn .4s cubic-bezier(.2,.8,.2,1) both}
    .qa-panel{position:fixed;right:22px;bottom:calc(22px + env(safe-area-inset-bottom));z-index:70;width:min(390px,calc(100vw - 24px));height:min(620px,calc(100dvh - 44px));background:#fff;color:#111;border-radius:20px;box-shadow:0 30px 70px -20px rgba(0,0,0,.45);display:flex;flex-direction:column;overflow:hidden;font-family:inherit;animation:qaIn .3s cubic-bezier(.2,.8,.2,1) both}
    @keyframes qaIn{from{opacity:0;transform:translateY(14px) scale(.98)}}
    .qa-h{display:flex;align-items:center;gap:12px;padding:14px 14px 14px 16px;background:var(--qa-dark,var(--dark,#111827));color:#fff}
    .qa-av{width:42px;height:42px;border-radius:50%;background:var(--qa-accent,var(--primary));color:var(--qa-on,var(--on-primary,#fff));display:grid;place-items:center;font-weight:800;position:relative;flex-shrink:0}
    .qa-av::after{content:'';position:absolute;right:0;bottom:0;width:11px;height:11px;border-radius:50%;background:#22c55e;border:2px solid var(--qa-dark,var(--dark,#111827))}
    .qa-h b{display:block;font-size:.98rem}.qa-h small{opacity:.7;font-size:.75rem}
    .qa-x{margin-left:auto;width:36px;height:36px;border-radius:10px;border:0;background:rgba(255,255,255,.1);color:#fff;cursor:pointer;font-family:'Material Icons Round','Material Icons';font-size:20px}
    .qa-msgs{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:8px;background:#f6f7f9}
    .qa-m{max-width:84%;padding:10px 13px;border-radius:16px;line-height:1.45;font-size:.93rem;white-space:pre-wrap;word-wrap:break-word;animation:qaIn .25s ease both}
    .qa-m.ai{background:#fff;border:1px solid #eceef2;border-bottom-left-radius:4px;align-self:flex-start}
    .qa-m.client{background:var(--qa-accent,var(--primary));color:var(--qa-on,var(--on-primary,#fff));border-bottom-right-radius:4px;align-self:flex-end}
    .qa-typing{align-self:flex-start;background:#fff;border:1px solid #eceef2;border-radius:16px;padding:12px 14px;display:flex;gap:4px}
    .qa-typing i{width:7px;height:7px;border-radius:50%;background:#9ca3af;animation:qaDot 1s infinite}.qa-typing i:nth-child(2){animation-delay:.15s}.qa-typing i:nth-child(3){animation-delay:.3s}
    @keyframes qaDot{0%,60%,100%{opacity:.3;transform:none}30%{opacity:1;transform:translateY(-3px)}}
    .qa-book{align-self:stretch;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:14px;padding:12px 14px;font-size:.88rem}
    .qa-book b{display:block;margin-bottom:2px}.qa-book a{display:inline-block;margin-top:6px;font-weight:800;color:#047857}
    .qa-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px 10px;background:#f6f7f9}
    .qa-chips button{border:1px solid #e5e7eb;background:#fff;border-radius:999px;padding:7px 12px;font-size:.82rem;cursor:pointer;color:#111;font-family:inherit}
    .qa-chips button:hover{border-color:var(--qa-accent,var(--primary))}
    .qa-f{display:flex;gap:8px;padding:10px;border-top:1px solid #eceef2;background:#fff}
    .qa-f input{flex:1;height:44px;border-radius:12px;border:1px solid #e5e7eb;padding:0 14px;outline:0;font-size:16px;font-family:inherit;background:#f9fafb;color:#111}
    .qa-f input:focus{border-color:var(--qa-accent,var(--primary));background:#fff}
    .qa-f button{width:44px;height:44px;border-radius:12px;border:0;background:var(--qa-accent,var(--primary));color:var(--qa-on,var(--on-primary,#fff));cursor:pointer;font-family:'Material Icons Round','Material Icons';font-size:20px}
    .qa-f button:disabled{opacity:.5}
    .qa-foot{display:flex;justify-content:space-between;align-items:center;padding:6px 12px 8px;font-size:.7rem;color:#9ca3af;background:#fff}
    .qa-foot button{border:0;background:none;color:#6b7280;cursor:pointer;font-size:.7rem;font-family:inherit;padding:0}
    .qa-launch.qa-pill{width:auto;height:64px;border-radius:999px;padding:0 22px 0 7px;display:flex;align-items:center;gap:12px;background:var(--qa-dark,var(--dark,#111827));color:#fff;text-align:left;font-family:inherit}
    .qa-launch.qa-pill::after{display:none}
    .qa-pill .qa-pav{width:50px;height:50px;border-radius:50%;background:var(--qa-accent,var(--primary));color:var(--qa-on,var(--on-primary,#fff));display:grid;place-items:center;font-weight:800;font-size:1.15rem;position:relative;flex-shrink:0}
    .qa-pill .qa-pav::after{content:'';position:absolute;right:1px;bottom:1px;width:12px;height:12px;border-radius:50%;background:#22c55e;border:2px solid var(--qa-dark,var(--dark,#111827))}
    .qa-pill b{display:block;font-size:.98rem;line-height:1.2}.qa-pill small{display:block;font-size:.78rem;opacity:.75;margin-top:1px}
    .qa-pill .qa-pic{display:flex;gap:4px;margin-left:6px}
    .qa-pill .qa-pic span{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-family:'Material Icons Round','Material Icons';font-size:18px;background:rgba(255,255,255,.12)}
    .qa-pill .qa-pic span.c{background:#22c55e}
    .qa-teaser .qa-tacts{display:flex;gap:6px;margin-top:10px}
    .qa-teaser .qa-tacts button{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;height:36px;border-radius:999px;border:0;cursor:pointer;font:inherit;font-weight:700;font-size:.82rem}
    .qa-teaser .qa-tacts .ic{font-family:'Material Icons Round','Material Icons';font-size:17px;font-weight:normal}
    .qa-teaser .qa-tacts .w{background:var(--qa-accent,var(--primary));color:var(--qa-on,var(--on-primary,#fff))}.qa-teaser .qa-tacts .c{background:#22c55e;color:#fff}
    .qa-teaser.qa-t2{bottom:calc(100px + env(safe-area-inset-bottom));max-width:290px}
    .qa-call{margin-left:auto;display:flex;align-items:center;gap:6px;height:38px;padding:0 14px 0 11px;border-radius:999px;border:0;background:#22c55e;color:#fff;font:inherit;font-weight:800;font-size:.86rem;cursor:pointer;flex-shrink:0}
    .qa-call .ic{font-family:'Material Icons Round','Material Icons';font-size:18px;font-weight:normal}
    .qa-call+.qa-x{margin-left:6px}
    /* ---- Look of the site: font, corners, light / dark panel, position, launcher styles (theme() below) ---- */
    .qa-launch,.qa-panel,.qa-teaser{font-family:var(--qa-font,inherit)}
    .qa-panel{border-radius:var(--qa-r,20px)}.qa-teaser{border-radius:var(--qa-r,14px) var(--qa-r,14px) 4px var(--qa-r,14px)}
    .qa-m{border-radius:calc(var(--qa-r,20px) * .8)}.qa-f input,.qa-f button{border-radius:calc(var(--qa-r,20px) * .6)}
    html.qa-dark .qa-panel{background:#111318;color:#eef0f3}
    html.qa-dark .qa-msgs,html.qa-dark .qa-chips{background:#0b0c0f}
    html.qa-dark .qa-m.ai,html.qa-dark .qa-typing{background:#1a1d23;border-color:#2a2e36;color:#eef0f3}
    html.qa-dark .qa-chips button{background:#16191e;border-color:#2a2e36;color:#eef0f3}
    html.qa-dark .qa-f,html.qa-dark .qa-foot{background:#111318;border-color:#22262d}
    html.qa-dark .qa-f input{background:#0b0c0f;border-color:#2a2e36;color:#fff}
    html.qa-dark .qa-teaser{background:#15171c;color:#eef0f3}
    html.qa-dark .qa-h{background:#07080a}
    html.qa-left .qa-launch:not(.qa-s-tab),html.qa-left .qa-panel,html.qa-left .qa-teaser{right:auto;left:22px}
    html.qa-left .qa-teaser{border-radius:var(--qa-r,14px) var(--qa-r,14px) var(--qa-r,14px) 4px}
    .qa-pav.img,.qa-av.img,.qa-bav.img{background-color:#fff;background-position:center;background-size:cover;background-repeat:no-repeat}
    .qa-pav.logo,.qa-av.logo,.qa-bav.logo{background-size:74%}
    /* Glass: translucent over the photo */
    /* Dark tint, not white: the pill stays fixed while the page scrolls under it, and a white glass vanished on white sections */
    .qa-launch.qa-s-glass{background:rgba(14,16,21,.62);-webkit-backdrop-filter:blur(18px) saturate(1.5);backdrop-filter:blur(18px) saturate(1.5);border:1px solid rgba(255,255,255,.22);color:#fff;box-shadow:0 18px 40px -14px rgba(0,0,0,.55)}
    html:not(.qa-dark) .qa-launch.qa-s-glass{background:rgba(255,255,255,.72);color:#111;border-color:rgba(0,0,0,.08)}
    html:not(.qa-dark) .qa-launch.qa-s-glass .qa-pic span:not(.c){background:rgba(0,0,0,.07)}
    .qa-launch.qa-s-glass .qa-pav::after{border-color:transparent}
    /* Tab: a discreet tab on the edge of the screen */
    .qa-launch.qa-s-tab{top:50%;bottom:auto;right:0;transform:translateY(-50%);width:auto;height:auto;padding:16px 9px;border-radius:14px 0 0 14px;writing-mode:vertical-rl;display:flex;align-items:center;gap:8px;font-weight:700;font-size:.86rem;letter-spacing:.02em}
    .qa-launch.qa-s-tab:hover{transform:translateY(-50%) translateX(-3px)}
    .qa-launch.qa-s-tab .qa-ic{writing-mode:horizontal-tb;font-size:20px}
    .qa-launch.qa-s-tab::after{top:-4px;right:auto;left:-4px}
    html.qa-left .qa-launch.qa-s-tab{right:auto;left:0;border-radius:0 14px 14px 0}
    /* Avatar: the agent's photo or the logo, "online" */
    .qa-launch.qa-s-avatar{width:70px;height:70px;background:none;padding:0;box-shadow:none}
    .qa-launch.qa-s-avatar::after{display:none}
    .qa-s-avatar .qa-bav{width:70px;height:70px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:1.5rem;background-color:var(--qa-accent,var(--primary));color:var(--qa-on,#fff);border:3px solid #fff;box-shadow:0 14px 34px -10px rgba(0,0,0,.5);position:relative}
    .qa-s-avatar .qa-bav::after{content:'';position:absolute;right:2px;bottom:2px;width:15px;height:15px;border-radius:50%;background:#22c55e;border:3px solid #fff}
    .qa-s-avatar .qa-btip{position:absolute;right:82px;top:50%;transform:translateY(-50%);white-space:nowrap;background:#111;color:#fff;font-size:.82rem;font-weight:600;padding:7px 12px;border-radius:999px;opacity:0;pointer-events:none;transition:opacity .2s}
    html.qa-left .qa-s-avatar .qa-btip{right:auto;left:82px}
    .qa-s-avatar:hover .qa-btip{opacity:1}
    /* On the left, above the design switcher of the demo (bottom left) */
    html.qa-left body:has(.dswitch) .qa-launch:not(.qa-s-tab){bottom:calc(84px + env(safe-area-inset-bottom))}
    html.qa-left body:has(.dswitch) .qa-teaser{bottom:calc(160px + env(safe-area-inset-bottom))}
    /* Medium screens: the long launchers become a bubble (no overlap with the design switcher) */
    @media (max-width:980px){.qa-launch.qa-pill{width:62px;height:62px;padding:0;justify-content:center}.qa-launch.qa-pill>span:not(.qa-pav),.qa-launch.qa-pill .qa-pic{display:none}.qa-launch.qa-pill .qa-pav{width:62px;height:62px}}
    @media (max-width:680px){.qa-launch.qa-hide-mobile,.qa-teaser{display:none}.qa-panel{right:0!important;left:0!important;bottom:0;width:100vw;height:100dvh;border-radius:0}}`;
    const s = document.createElement('style'); s.textContent = css; document.head.append(s);
}

/**
 * mountAgent({ demo, lang, launcher: bool, erpUrl, onChange })
 * returns { open(), close() }
 */
export function mountAgent({ demo, lang = 'en', launcher = true, erpUrl = '', audience = 'owner', onCall = null, onChange = () => { } }) {
    injectStyle();
    const site = audience === 'customer';
    const T = { ...(TXT[lang] || TXT.en), ...(site ? SITE[lang] || SITE.en : {}) };
    if (site) erpUrl = '';
    const name = (demo.erp?.agentName || 'Alex').slice(0, 30);
    const biz = demo.clinicName || '';
    const initial = esc(name.charAt(0).toUpperCase());
    let panel = null, busy = false, launch = null, look = { dark: false };
    // Widget settings of the demo (ERP › Marque › Widget de discussion)
    const W = { style: 'auto', position: 'right', color: '', avatar: 'initial', photo: '', teaser: true, teaserDelay: 5, panel: 'auto', ...(demo.widget || {}) };
    const cssU = (u) => String(u || '').replace(/[\\'"\n\r]/g, '');
    const avatarUrl = () => (W.avatar === 'logo' && /^(https:\/\/|\/assets\/)/.test(demo.logoUrl || '') ? demo.logoUrl : W.avatar === 'photo' && /^(https:\/\/|\/assets\/)/.test(W.photo || '') ? W.photo : '');
    const av = (cls) => { const u = avatarUrl(); return u ? `<span class="${cls} img ${W.avatar === 'logo' ? 'logo' : ''}" style="background-image:url('${cssU(u)}')"></span>` : `<span class="${cls}">${initial}</span>`; };
    // Voice call from the chat (website): the call window opens on top of the chat
    const call = () => { document.querySelector('.qa-teaser')?.remove(); onCall?.(); };

    // The launcher's look: pill, bubble, glass, tab or avatar ("auto": glass on a dark design, pill on a light one)
    function skin() {
        if (!launch) return;
        const style = !onCall ? 'bubble' : W.style === 'auto' ? (look.dark ? 'glass' : 'pill') : W.style;
        const pill = style === 'pill' || style === 'glass';
        launch.className = `qa-launch qa-hide-mobile qa-s-${style}${pill ? ' qa-pill' : ''}`;
        launch.innerHTML = pill
            ? `${av('qa-pav')}<span><b>${esc(T.launch)}</b><small>${esc(T.launchSub)}</small></span><span class="qa-pic"><span>chat</span><span class="c">call</span></span>`
            : style === 'tab' ? `<span class="qa-ic">chat</span><span>${esc(T.launch || T.open)}</span>`
                : style === 'avatar' ? `${av('qa-bav')}<span class="qa-btip">${esc(T.launch || T.open)} ${esc(T.launchSub || '')}</span>`
                    : '<span class="qa-ic">chat</span>';
        const html = document.documentElement;
        html.classList.toggle('qa-dark', W.panel === 'dark' || (W.panel === 'auto' && !!look.dark));
        html.classList.toggle('qa-left', W.position === 'left');
        const r = html.style;
        if (/^#[0-9a-f]{6}$/i.test(W.color || '')) { r.setProperty('--qa-accent', W.color); const n = parseInt(W.color.slice(1), 16), lum = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; r.setProperty('--qa-on', lum > 0.62 ? '#111' : '#fff'); }
        else { r.removeProperty('--qa-accent'); r.removeProperty('--qa-on'); }
    }
    /** The site tells which design is shown (dark or light), its font and corners: the widget follows. */
    function theme(t = {}) {
        look = { ...look, ...t };
        const r = document.documentElement.style;
        if (t.font) r.setProperty('--qa-font', t.font);
        if (t.radius != null) r.setProperty('--qa-r', `${Math.max(6, Math.min(28, Number(t.radius) || 20))}px`);
        skin();
    }

    if (launcher) {
        launch = document.createElement('button');
        launch.setAttribute('aria-label', onCall ? `${T.launch} ${T.launchSub}` : T.open);
        skin();
        launch.onclick = () => open();
        document.body.append(launch);
        if (W.teaser !== false && !sessionStorage.getItem('qa-teased')) setTimeout(() => {
            if (panel || document.querySelector('.qv') || matchMedia('(max-width:680px)').matches) return;
            const tz = document.createElement('div'); tz.className = 'qa-teaser' + (onCall ? ' qa-t2' : '');
            tz.innerHTML = esc(T.teaser(name)) + (onCall ? `<div class="qa-tacts"><button type="button" class="w"><span class="ic">chat</span>${esc(T.write)}</button><button type="button" class="c"><span class="ic">call</span>${esc(T.call)}</button></div>` : '');
            tz.onclick = (e) => { tz.remove(); if (e.target.closest('.c')) call(); else open(); };
            document.body.append(tz); try { sessionStorage.setItem('qa-teased', '1'); } catch (_) { }
            setTimeout(() => tz.remove(), onCall ? 14000 : 9000);
        }, Math.max(1, Math.min(60, Number(W.teaserDelay) || 5)) * 1000);
    }

    const bubble = (m) => m.type === 'booking'
        ? `<div class="qa-book"><b>✓ ${esc(T.booked)}</b>${esc(m.label)} · ${esc(m.name)}${erpUrl ? `<br><a href="${esc(erpUrl)}" target="_blank" rel="noopener">${esc(T.seeErp)}</a>` : ''}</div>`
        : `<div class="qa-m ${m.from === 'client' ? 'client' : 'ai'}">${esc(m.text)}</div>`;

    function render() {
        const chat = loadChat(demo.id);
        const msgs = [{ from: 'ai', text: T.hello(name, biz) }, ...chat.messages];
        const services = (demo.services || []).map(s => (lang !== 'en' ? s.title_fr || s.title : s.title || s.title_fr)).filter(Boolean);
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
            <div class="qa-h">${av('qa-av')}<div style="min-width:0"><b>${esc(name)}</b><small>${esc(T.role)}</small></div>${onCall ? `<button type="button" class="qa-call" title="${esc(T.call)} ${esc(name)}"><span class="ic">call</span>${esc(T.call)}</button>` : ''}<button class="qa-x" aria-label="${esc(T.close)}">close</button></div>
            <div class="qa-msgs" aria-live="polite"></div>
            <div class="qa-chips"></div>
            <form class="qa-f"><input placeholder="${esc(T.ph)}" maxlength="800" autocomplete="off" enterkeyhint="send"><button aria-label="${esc(T.send)}">send</button></form>
            <div class="qa-foot"><span>${esc(T.foot)}</span><button type="button" class="qa-reset">${esc(T.reset)}</button></div>`;
        document.body.append(panel);
        panel.querySelector('.qa-x').onclick = close;
        if (onCall) panel.querySelector('.qa-call').onclick = call;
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
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.qv')) close(); };
    return { open, close, theme };
}
