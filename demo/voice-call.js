// Voice agent of a demo: Vapi web call from the browser (website demo + demo ERP).
// Server limits: 5 calls per demo (lifetime), 2 minutes per call. After the call, the transcript is
// summarized and saved in the visitor's sandbox ERP (Messages "Phone", calendar, CRM).
import { freeSlots, saveBooking } from '/demo/agent-chat.js?v=5';

export const callsKey = (id) => `qdemo-calls-${id}`;
const read = (k, fb) => { try { return JSON.parse(localStorage.getItem(k) || '') || fb; } catch (_) { return fb; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { } };
export const loadCalls = (id) => read(callsKey(id), []);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TXT = {
    ko: {
        talk: '통화하기', role: 'AI 전화 상담원', connecting: '연결 중…', live: '통화 중', speaking: '말하는 중…', listening: '듣는 중…',
        hang: '끊기', close: '닫기', mic: '상담원과 통화하려면 마이크를 허용해 주세요.', start: '통화 시작',
        intro: (n) => `AI 상담원 ${n}와(과) 소리 내어 대화해 보세요. 실제 고객처럼 질문하거나 예약해 보세요.`,
        left: (n) => `데모 통화 ${n}회 남음 · 최대 2분`, ending: '종료 중…', ended: '통화 종료',
        summarizing: '통화 요약 작성 중…', summary: '통화 요약', booked: '예약 완료', seeErp: 'ERP에서 보기 →',
        exhausted: '이 데모의 통화 횟수를 모두 사용했습니다. Solutions Quasar에 문의해 주세요.',
        contact: 'Solutions Quasar 문의', error: '통화를 시작하지 못했습니다. 다시 시도해 주세요.', rate: '시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.'
    },
    es: {
        talk: 'Hablar con', role: 'Recepcionista telefónico IA', connecting: 'Conectando…', live: 'En línea', speaking: 'Hablando…', listening: 'Escuchando…',
        hang: 'Colgar', close: 'Cerrar', mic: 'Permita el micrófono para hablar con el agente.', start: 'Iniciar la llamada',
        intro: (n) => `Hable en voz alta con ${n}, el recepcionista IA. Haga una pregunta o reserve una cita, como un cliente real.`,
        left: (n) => `${n} llamada${n > 1 ? 's' : ''} de demo · 2 min máx.`, ending: 'Finalizando…', ended: 'Llamada terminada',
        summarizing: 'Redactando el resumen…', summary: 'Resumen de la llamada', booked: 'Cita confirmada', seeErp: 'Ver en su ERP →',
        exhausted: 'Las llamadas de esta demo se agotaron. Contacte a Solutions Quasar.',
        contact: 'Contactar a Solutions Quasar', error: 'No se pudo iniciar la llamada. Inténtelo de nuevo.', rate: 'Demasiados intentos. Inténtelo más tarde.'
    },
    en: {
        talk: 'Talk to', role: 'AI phone receptionist', connecting: 'Connecting…', live: 'Live', speaking: 'Speaking…', listening: 'Listening…',
        hang: 'Hang up', close: 'Close', mic: 'Please allow the microphone to talk with the agent.', start: 'Start the call',
        intro: (n) => `Talk out loud with ${n}, the AI receptionist. Ask a question or book an appointment, like a real customer would.`,
        left: (n) => `${n} demo call${n > 1 ? 's' : ''} left · 2 min max`, ending: 'Wrapping up…', ended: 'Call ended',
        summarizing: 'Writing the call summary…', summary: 'Call summary', booked: 'Appointment booked', seeErp: 'See it in your ERP →',
        exhausted: 'The demo calls for this demo are used up. To hear more from your AI receptionist, contact Solutions Quasar.',
        contact: 'Contact Solutions Quasar', error: 'The call could not start. Please try again.', rate: 'Too many attempts. Please try again later.'
    },
    fr: {
        talk: 'Parler à', role: 'Réceptionniste téléphonique IA', connecting: 'Connexion…', live: 'En ligne', speaking: 'Parle…', listening: 'À l\'écoute…',
        hang: 'Raccrocher', close: 'Fermer', mic: 'Autorisez le micro pour parler avec l\'agent.', start: 'Lancer l\'appel',
        intro: (n) => `Parlez à voix haute avec ${n}, la réceptionniste IA. Posez une question ou prenez rendez-vous, comme un vrai client.`,
        left: (n) => `${n} appel${n > 1 ? 's' : ''} de démo restant${n > 1 ? 's' : ''} · 2 min max`, ending: 'Fin de l\'appel…', ended: 'Appel terminé',
        summarizing: 'Rédaction du résumé de l\'appel…', summary: 'Résumé de l\'appel', booked: 'Rendez-vous confirmé', seeErp: 'Le voir dans votre ERP →',
        exhausted: 'Les appels de cette démo sont épuisés. Pour entendre davantage votre réceptionniste IA, contactez Solutions Quasar.',
        contact: 'Contacter Solutions Quasar', error: 'L\'appel n\'a pas pu démarrer. Réessayez.', rate: 'Trop de tentatives. Réessayez plus tard.'
    }
};

// On the website the window speaks to the business's customers (no demo wording, no quota, no ERP)
const SITE = {
    ko: {
        fab: '전화 문의', role: '가상 안내원 · 24시간 이용 가능',
        intro: (n, biz) => `궁금한 점이 있거나 예약하고 싶으신가요? 전화 없이 브라우저에서 ${biz}의 ${n}와(과) 바로 통화하세요.`,
        start: '지금 통화', mic: '통화하려면 마이크를 허용해 주세요.',
        booked: '예약이 완료되었습니다', summary: '통화 내용',
        exhausted: '지금은 가상 안내원을 이용할 수 없습니다. 전화나 메시지를 남겨 주시면 빠르게 연락드리겠습니다.',
        callUs: '전화하기', write: '메시지 보내기', powered: 'Solutions Quasar 데모'
    },
    es: {
        fab: 'Llámenos', role: 'Recepción virtual · disponible 24/7',
        intro: (n, biz) => `¿Una pregunta o quiere reservar una cita? Hable con ${n}, de ${biz}, desde su navegador, sin teléfono.`,
        start: 'Llamar ahora', mic: 'Permita el micrófono para hablar con nosotros.',
        booked: 'Su cita está confirmada', summary: 'Su llamada',
        exhausted: 'Nuestra recepción virtual no está disponible en este momento. Llámenos o escríbanos, le responderemos rápidamente.',
        callUs: 'Llámenos', write: 'Enviar un mensaje', powered: 'Demo de Solutions Quasar'
    },
    en: {
        fab: 'Call us', role: 'Virtual receptionist · available 24/7',
        intro: (n, biz) => `Have a question or want to book an appointment? Talk with ${n} at ${biz} right from your browser, no phone needed.`,
        start: 'Call now', mic: 'Please allow the microphone to talk with us.',
        booked: 'Your appointment is booked', summary: 'Your call',
        exhausted: 'Our virtual receptionist is not available right now. Please call us or send us a message, we will get back to you quickly.',
        callUs: 'Call us', write: 'Send a message', powered: 'Demo by Solutions Quasar'
    },
    fr: {
        fab: 'Appelez-nous', role: 'Réception virtuelle · 24 h/24, 7 j/7',
        intro: (n, biz) => `Une question ou un rendez-vous à prendre ? Parlez à ${n}, chez ${biz}, directement depuis votre navigateur, sans téléphone.`,
        start: 'Appeler', mic: 'Autorisez le micro pour nous parler.',
        booked: 'Votre rendez-vous est confirmé', summary: 'Votre appel',
        exhausted: 'Notre réception virtuelle n\'est pas disponible pour le moment. Appelez-nous ou écrivez-nous, nous vous répondrons rapidement.',
        callUs: 'Nous appeler', write: 'Nous écrire', powered: 'Démo par Solutions Quasar'
    }
};

let styled = false;
function injectStyle() {
    if (styled) return; styled = true;
    const css = `
    .qv-fab{position:fixed;right:22px;bottom:calc(98px + env(safe-area-inset-bottom));z-index:60;display:flex;align-items:center;gap:10px;height:52px;padding:0 18px 0 8px;border-radius:999px;border:0;cursor:pointer;background:var(--qa-dark,var(--dark,#111827));color:#fff;font:inherit;font-weight:700;box-shadow:0 14px 34px -10px rgba(0,0,0,.45);transition:transform .2s}
    .qv-fab:hover{transform:translateY(-2px)}
    .qv-fab .qv-dot{width:38px;height:38px;border-radius:50%;background:var(--primary);color:var(--on-primary,#fff);display:grid;place-items:center;font-family:'Material Icons Round','Material Icons';font-size:21px;position:relative}
    .qv-fab .qv-dot::before{content:'';position:absolute;inset:-4px;border-radius:50%;border:2px solid var(--primary);opacity:.6;animation:qvRing 2s infinite}
    @keyframes qvRing{0%{transform:scale(.9);opacity:.7}100%{transform:scale(1.35);opacity:0}}
    .qv-scrim{position:fixed;inset:0;z-index:90;background:rgba(5,8,15,.6);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:qvFade .25s both}
    @keyframes qvFade{from{opacity:0}}
    .qv{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:91;width:min(400px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow-y:auto;border-radius:28px;padding:28px 24px 24px;color:#fff;text-align:center;font-family:inherit;
        background:radial-gradient(120% 80% at 50% 0%,color-mix(in srgb,var(--primary) 45%,var(--qa-dark,var(--dark,#111827))) 0%,var(--qa-dark,var(--dark,#111827)) 60%);box-shadow:0 40px 80px -20px rgba(0,0,0,.6);animation:qvPop .3s cubic-bezier(.2,.8,.2,1) both}
    @keyframes qvPop{from{opacity:0;transform:translate(-50%,-46%) scale(.97)}}
    .qv-x{position:absolute;top:14px;right:14px;width:38px;height:38px;border-radius:50%;border:0;background:rgba(255,255,255,.1);color:#fff;cursor:pointer;font-family:'Material Icons Round','Material Icons';font-size:20px}
    .qv-orb{position:relative;width:132px;height:132px;margin:10px auto 18px;display:grid;place-items:center}
    .qv-orb i{position:absolute;inset:0;border-radius:50%;background:var(--primary);opacity:.18;transform:scale(var(--s,1));transition:transform .12s ease}
    .qv-orb i:nth-child(2){inset:14px;opacity:.28}
    .qv-orb b{position:relative;width:84px;height:84px;border-radius:50%;background:var(--primary);color:var(--on-primary,#fff);display:grid;place-items:center;font-size:2rem;font-weight:800;box-shadow:0 10px 30px -8px var(--primary)}
    .qv h3{margin:0;font-size:1.35rem;color:#fff}
    .qv .qv-role{opacity:.7;font-size:.85rem;margin-top:2px}
    .qv .qv-status{display:inline-flex;align-items:center;gap:8px;margin-top:14px;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.1);font-weight:700;font-size:.85rem}
    .qv .qv-status .live{width:8px;height:8px;border-radius:50%;background:#22c55e}
    .qv .qv-timer{font-variant-numeric:tabular-nums;opacity:.85}
    .qv .qv-intro{opacity:.82;margin:14px 0 0;line-height:1.5;font-size:.95rem}
    .qv .qv-left{opacity:.6;font-size:.8rem;margin-top:10px}
    .qv .qv-cap{margin-top:16px;min-height:66px;max-height:140px;overflow-y:auto;text-align:left;display:flex;flex-direction:column;gap:6px;font-size:.88rem;line-height:1.4}
    .qv .qv-cap p{margin:0;padding:8px 12px;border-radius:12px;background:rgba(255,255,255,.08)}
    .qv .qv-cap p.user{background:rgba(255,255,255,.18);align-self:flex-end;max-width:85%}
    .qv .qv-cap p.assistant{align-self:flex-start;max-width:85%}
    .qv .qv-acts{display:flex;gap:10px;justify-content:center;margin-top:20px;flex-wrap:wrap}
    .qv .qv-btn{height:52px;padding:0 24px;border-radius:999px;border:0;font:inherit;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:8px;text-decoration:none}
    .qv .qv-btn .ic{font-family:'Material Icons Round','Material Icons';font-size:22px;font-weight:normal}
    .qv .qv-go{background:#22c55e;color:#fff}.qv .qv-end{background:#ef4444;color:#fff}.qv .qv-light{background:#fff;color:#111}
    .qv .qv-card{margin-top:16px;padding:14px;border-radius:16px;background:rgba(255,255,255,.1);text-align:left;font-size:.9rem;line-height:1.45}
    .qv .qv-card b{display:block;margin-bottom:4px}.qv .qv-card a{display:inline-block;margin-top:8px;color:#fff;font-weight:800}
    .qv .qv-book{background:rgba(34,197,94,.18)}
    .qv .qv-pw{display:block;margin-top:18px;font-size:.75rem;color:rgba(255,255,255,.55);text-decoration:none}.qv .qv-pw:hover{color:#fff}
    @media (max-width:680px){.qv-fab{right:16px;bottom:calc(132px + env(safe-area-inset-bottom));height:48px;padding:0 6px}.qv-fab .qv-lbl{display:none}.qv{width:100vw;max-height:100dvh;height:100dvh;border-radius:0;display:flex;flex-direction:column;justify-content:center}}
    @media (prefers-reduced-motion:reduce){.qv-fab .qv-dot::before{animation:none}}`;
    const s = document.createElement('style'); s.textContent = css; document.head.append(s);
}

let VapiClass = null;
async function loadVapi() {
    if (VapiClass) return VapiClass;
    const m = await import('https://esm.sh/@vapi-ai/web');
    VapiClass = m.default || m.Vapi;
    if (!VapiClass) throw new Error('Vapi SDK');
    return VapiClass;
}

/**
 * mountVoice({ demo, lang, fab: bool, erpUrl, onChange }) → { open() }
 */
export function mountVoice({ demo, lang = 'en', fab = true, erpUrl = '', audience = 'owner', onChange = () => { } }) {
    injectStyle();
    const site = audience === 'customer';
    const T = { ...(TXT[lang] || TXT.en), ...(site ? SITE[lang] || SITE.en : {}) };
    if (site) erpUrl = '';
    const name = (demo.erp?.agentName || 'Alex').slice(0, 30);
    let ui = null, scrim = null, vapi = null, active = false, transcript = [], timer = null, startedAt = 0, maxSeconds = 120, slots = [];

    if (fab) {
        const b = document.createElement('button');
        b.className = 'qv-fab'; b.setAttribute('aria-label', `${T.talk} ${name}`);
        b.innerHTML = `<span class="qv-dot">${site ? 'call' : 'mic'}</span><span class="qv-lbl">${site ? esc(T.fab) : `${esc(T.talk)} ${esc(name)}`}</span>`;
        b.onclick = () => open();
        document.body.append(b);
    }

    const contactUrl = 'https://solutionsquasar.ca/#contact';
    function frame(inner) {
        ui.innerHTML = `<button class="qv-x" aria-label="${esc(T.close)}">close</button>
            <div class="qv-orb"><i></i><i></i><b>${esc(name.charAt(0).toUpperCase())}</b></div>
            <h3>${esc(site ? demo.clinicName || name : name)}</h3><div class="qv-role">${site ? `${esc(name)} · ${esc(T.role)}` : `${esc(T.role)} · ${esc(demo.clinicName || '')}`}</div>${inner}`;
        ui.querySelector('.qv-x').onclick = close;
    }
    const setLevel = (v) => ui?.querySelectorAll('.qv-orb i').forEach((el, i) => el.style.setProperty('--s', String(1 + Math.min(1, v * 3) * (i ? .18 : .32))));

    function intro(remainingText = '') {
        frame(`<p class="qv-intro">${esc(T.intro(name, demo.clinicName || ''))}</p>${remainingText && !site ? `<div class="qv-left">${esc(remainingText)}</div>` : ''}
            <div class="qv-acts"><button class="qv-btn qv-go"><span class="ic">call</span>${esc(T.start)}</button></div>`);
        ui.querySelector('.qv-go').onclick = start;
    }
    function message(text, withContact = false) {
        // Website: the customer can still reach the business (phone, contact form); Quasar only as a small footnote
        const tel = String(demo.phone || '').replace(/[^\d+]/g, '');
        const acts = !withContact ? '' : site
            ? `${tel ? `<a class="qv-btn qv-go" href="tel:${esc(tel)}"><span class="ic">call</span>${esc(T.callUs)}</a>` : ''}<a class="qv-btn qv-light" href="#contact" data-close>${esc(T.write)}</a>`
            : `<a class="qv-btn qv-light" href="${contactUrl}" target="_blank" rel="noopener">${esc(T.contact)}</a>`;
        frame(`<p class="qv-intro">${esc(text)}</p><div class="qv-acts">${acts}${withContact && site ? '' : `<button class="qv-btn qv-light" data-close>${esc(T.close)}</button>`}</div>
            ${withContact && site ? `<a class="qv-pw" href="${contactUrl}" target="_blank" rel="noopener">${esc(T.powered)}</a>` : ''}`);
        ui.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    }

    // The call never started: give the slot back (the server checks with Vapi that no call exists)
    let releasing = false;
    const release = () => { if (releasing || active) return; releasing = true; fetch('/api/demos/' + encodeURIComponent(demo.id) + '/voice/release', { method: 'POST' }).then(r => r.json()).then(d => { if (d.released) demo.voice = { ...(demo.voice || {}), callsUsed: Math.max(0, (Number(demo.voice?.callsUsed) || 1) - 1) }; }).catch(() => { }); };

    async function start() {
        releasing = false;
        frame(`<div class="qv-status">${esc(T.connecting)}</div>`);
        let info;
        try {
            const res = await fetch(`/api/demos/${encodeURIComponent(demo.id)}/voice/start`, { method: 'POST' });
            info = await res.json().catch(() => ({}));
            if (!res.ok || !info.success) return message(info.error === 'exhausted' ? T.exhausted : info.error === 'rate_limit' ? T.rate : T.error, info.error === 'exhausted');
        } catch (_) { return message(T.error); }
        maxSeconds = info.maxSeconds || 120;
        demo.voice = { ...(demo.voice || {}), callsUsed: 5 - (Number(info.remaining) || 0) };
        if (info.provider === 'telnyx') return startTelnyx(info).catch((e) => { console.warn('Voice start failed', e); hangup(true); release(); message(T.error); });
        try {
            const Vapi = await loadVapi();
            hangup = () => { try { vapi?.stop(); } catch (_) { } };
            vapi = new Vapi(info.publicKey);
            transcript = []; slots = freeSlots(demo, lang);
            vapi.on('call-start', () => { active = true; startedAt = Date.now(); live(); });
            vapi.on('volume-level', setLevel);
            vapi.on('speech-start', () => { const s = ui?.querySelector('.qv-who'); if (s) s.textContent = T.speaking; });
            vapi.on('speech-end', () => { const s = ui?.querySelector('.qv-who'); if (s) s.textContent = T.listening; });
            vapi.on('message', (m) => {
                if (m?.type !== 'transcript' || m.transcriptType !== 'final' || !m.transcript) return;
                transcript.push({ role: m.role === 'user' ? 'user' : 'assistant', text: m.transcript });
                const cap = ui?.querySelector('.qv-cap');
                if (cap) { cap.insertAdjacentHTML('beforeend', `<p class="${m.role === 'user' ? 'user' : 'assistant'}">${esc(m.transcript)}</p>`); cap.scrollTop = cap.scrollHeight; }
            });
            vapi.on('call-end', ended);
            vapi.on('error', (e) => { console.warn('Vapi error', e); if (!active) { release(); message(/permission|NotAllowed|microphone/i.test(JSON.stringify(e?.error || e || '')) ? T.mic : T.error); } });
            await vapi.start(info.assistantId, { variableValues: { slots: slots.slice(0, 6).map(s => s.label).join('; ') || (lang === 'ko' ? '가능한 시간 없음: 회신 전화를 제안하세요' : lang === 'es' ? 'sin horarios: ofrezca devolver la llamada' : lang === 'fr' ? 'aucun créneau : proposez un rappel' : 'none: offer a call back') } });
        } catch (e) {
            console.warn('Voice start failed', e);
            release();
            message(/permission|NotAllowed|microphone/i.test(String(e?.message || e)) ? T.mic : T.error);
        }
    }

    // ---------- Telnyx: WebRTC straight to the assistant, offer relayed by our server ----------
    let hangup = () => { };
    const setWho = (txt) => { const s = ui?.querySelector('.qv-who'); if (s) s.textContent = txt; };
    const addLine = (role, text) => {
        transcript.push({ role, text });
        const cap = ui?.querySelector('.qv-cap');
        if (cap) { cap.insertAdjacentHTML('beforeend', `<p class="${role}">${esc(text)}</p>`); cap.scrollTop = cap.scrollHeight; }
    };

    async function startTelnyx(info) {
        transcript = []; slots = freeSlots(demo, lang);
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
        catch (_) { release(); return message(T.mic); }
        const pc = new RTCPeerConnection({ iceServers: info.iceServers, iceTransportPolicy: info.policy || 'relay' });
        const audioEl = new Audio(); audioEl.autoplay = true; audioEl.playsInline = true;
        let closed = false, actx = null, cut = null, guard = null;
        const dc = pc.createDataChannel('oai-events');
        hangup = (silent) => {
            if (closed) return; closed = true;
            clearTimeout(cut); clearTimeout(guard);
            stream.getTracks().forEach(tr => tr.stop());
            try { dc.close(); } catch (_) { } try { pc.close(); } catch (_) { }
            audioEl.srcObject = null; actx?.close().catch(() => { });
            if (!silent) ended();
        };
        stream.getTracks().forEach(tr => pc.addTrack(tr, stream));
        pc.ontrack = (e) => {
            const s = e.streams[0] || new MediaStream([e.track]);
            audioEl.srcObject = s; audioEl.play().catch(() => { });
            try {   // the orb follows the agent's voice
                actx = new AudioContext(); const an = actx.createAnalyser(); an.fftSize = 256;
                actx.createMediaStreamSource(s).connect(an);
                const buf = new Uint8Array(an.frequencyBinCount);
                const tick = () => { if (closed) return; an.getByteFrequencyData(buf); let sum = 0; for (const v of buf) sum += v; setLevel(sum / buf.length / 255 * 1.6); requestAnimationFrame(tick); };
                tick();
            } catch (_) { }
        };
        let said = '';
        dc.onopen = () => { if (!active) { active = true; startedAt = Date.now(); clearTimeout(guard); live(); cut = setTimeout(() => hangup(), (maxSeconds + 6) * 1000); } };
        dc.onmessage = (m) => {
            let j = {}; try { j = JSON.parse(m.data); } catch (_) { }
            if (j.type === 'response.created') setWho(T.speaking);
            else if (j.type === 'response.output_audio_transcript.delta') said += j.delta || '';
            else if (j.type === 'response.done') { if (said.trim()) addLine('assistant', said.trim()); said = ''; setWho(T.listening); }
            else if (j.type === 'conversation.item.input_audio_transcription.completed' && j.transcript) addLine('user', j.transcript);
            // The agent ended the call (hangup tool after its goodbye): let the last words play out
            else if ((j.type === 'response.tool_call.completed' && j.tool_call?.name === 'hangup') || j.error?.code === 'conversation_ended') setTimeout(() => hangup(), 700);
        };
        dc.onclose = () => hangup();
        // Telnyx ends the call (agent hung up, time limit): the connection drops
        let drop = null;
        pc.onconnectionstatechange = () => {
            const s = pc.connectionState;
            if (['failed', 'closed'].includes(s)) hangup();
            else if (s === 'disconnected') { clearTimeout(drop); drop = setTimeout(() => { if (pc.connectionState !== 'connected') hangup(); }, 1500); }
        };
        pc.oniceconnectionstatechange = () => { if (pc.iceConnectionState === 'closed') hangup(); };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await new Promise((r) => { if (pc.iceGatheringState === 'complete') return r(); pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && r()); setTimeout(r, 5000); });
        const res = await fetch(`/api/demos/${encodeURIComponent(demo.id)}/voice/offer`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sdp: pc.localDescription.sdp, token: info.token, slots: slots.slice(0, 6).map(s => s.label).join('; ') })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) { hangup(true); release(); return message(T.error); }
        await pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
        // Network blocked (no TURN, firewall…): give up after 20 s
        guard = setTimeout(() => { if (!active) { hangup(true); message(T.error); } }, 20000);
    }

    function live() {
        frame(`<div class="qv-status"><span class="live"></span><span class="qv-who">${esc(T.listening)}</span> · <span class="qv-timer">2:00</span></div>
            <div class="qv-cap" aria-live="polite"></div>
            <div class="qv-acts"><button class="qv-btn qv-end"><span class="ic">call_end</span>${esc(T.hang)}</button></div>`);
        ui.querySelector('.qv-end').onclick = () => hangup();
        ui.querySelector('.qv-x').onclick = () => hangup();
        clearInterval(timer);
        timer = setInterval(() => {
            const left = Math.max(0, maxSeconds - Math.round((Date.now() - startedAt) / 1000));
            const el = ui?.querySelector('.qv-timer'); if (el) el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
            if (!left) { const s = ui?.querySelector('.qv-who'); if (s) s.textContent = T.ending; }
        }, 500);
    }

    async function ended() {
        if (!active) return;
        active = false; clearInterval(timer);
        const duration = Math.round((Date.now() - startedAt) / 1000);
        if (!ui) return;
        frame(`<div class="qv-status">${esc(T.ended)} · ${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}</div><p class="qv-intro">${esc(T.summarizing)}</p>`);
        const call = { at: new Date(startedAt).toISOString(), duration, transcript, summary: '', name: '', phone: '', contactId: '' };
        try {
            if (transcript.length) {
                const res = await fetch(`/api/demos/${encodeURIComponent(demo.id)}/voice/summary`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang, transcript, slots }) });
                const s = await res.json().catch(() => ({}));
                if (res.ok && s.success) {
                    Object.assign(call, { summary: s.summary, name: s.name, phone: s.phone });
                    if (s.booking) { call.booking = s.booking; call.contactId = saveBooking(demo, s.booking, false); }
                }
            }
        } catch (_) { }
        write(callsKey(demo.id), [...loadCalls(demo.id), call]);
        onChange();
        if (!ui) return;
        frame(`<div class="qv-status">${esc(T.ended)} · ${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}</div>
            ${call.summary ? `<div class="qv-card"><b>${esc(T.summary)}</b>${esc(call.summary)}</div>` : ''}
            ${call.booking ? `<div class="qv-card qv-book"><b>✓ ${esc(T.booked)}</b>${esc(call.booking.label)} · ${esc(call.booking.name)}${erpUrl ? `<br><a href="${esc(erpUrl)}" target="_blank" rel="noopener">${esc(T.seeErp)}</a>` : ''}</div>` : ''}
            <div class="qv-acts"><button class="qv-btn qv-light" data-close>${esc(T.close)}</button></div>`);
        ui.querySelector('[data-close]').onclick = close;
    }

    function open() {
        if (ui) return;
        scrim = document.createElement('div'); scrim.className = 'qv-scrim';
        ui = document.createElement('div'); ui.className = 'qv'; ui.setAttribute('role', 'dialog'); ui.setAttribute('aria-label', `${T.talk} ${name}`);
        document.body.append(scrim, ui);
        scrim.onclick = () => { if (!active) close(); };
        const used = Number(demo.voice?.callsUsed) || 0;
        const remaining = Math.max(0, 5 - used);
        if (!remaining) return message(T.exhausted, true);
        intro(T.left(remaining));
    }
    function close() {
        if (active) hangup(); else hangup(true);   // also releases the microphone if still connecting
        clearInterval(timer);
        ui?.remove(); scrim?.remove(); ui = null; scrim = null;
    }
    return { open };
}
