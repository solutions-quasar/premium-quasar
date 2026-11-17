/**
 * Solutions Quasar call-to-action on a demo (prospect side, website and ERP demos).
 *
 *   - a "Book a call" button (the page places it: design switcher on the site, top bar in the ERP)
 *   - an invitation card, once the prospect has explored a bit ("Like what you see?"), at most every 3 days per demo
 *   - the booking page (/rdv, inside the demo) to pick a time with the team; a short "call me back" form
 *     (POST /api/demos/:id/discovery) stays available from it
 *
 * Quasar's own look (black + gold), whatever the demo's brand. Never shown to automated browsers (video renderer).
 *
 *   const cta = mountQuasarCta({ demo, getLang: () => LANG, page: 'site' | 'erp' });  cta.open();  cta.label()
 */
const API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && location.port !== '5002' ? 'http://localhost:5000' : '';
const LOGO = 'https://solutionsquasar.ca/logo.png';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TXT = {
    fr: {
        btn: 'Réserver un appel', btnShort: 'Appel Quasar', eyebrow: 'Solutions Quasar', title: 'Cette démo vous plaît ?',
        text: (b) => `Nous avons conçu ce site et son logiciel pour ${b}. Réservez un appel découverte : on vous le présente et on l'adapte à votre façon de travailler.`,
        perks: ['Gratuit', 'Sans engagement', '100 % sur mesure'],
        book: 'Réserver mon appel découverte', later: 'Continuer à explorer',
        mTitle: 'Réservons votre appel découverte', mSub: 'Laissez-nous vos coordonnées : l\'équipe Quasar vous rappelle au moment qui vous convient.',
        name: 'Votre nom', phone: 'Téléphone', email: 'Courriel', orHint: 'Un téléphone ou un courriel suffit.',
        when: 'Le meilleur moment pour vous appeler', whens: { asap: 'Dès que possible', morning: 'Le matin', afternoon: 'L\'après-midi', evening: 'En fin de journée' },
        msg: 'Un mot sur votre projet (facultatif)', msgPh: 'Ce que vous aimez dans la démo, ce que vous voudriez changer…',
        send: 'Envoyer ma demande', sending: 'Envoi…', close: 'Fermer',
        done: (n) => `Merci${n ? `, ${n}` : ''} !`, doneText: 'Votre demande est bien reçue. L\'équipe Quasar vous contacte très bientôt pour fixer l\'appel.',
        errName: 'Écrivez votre nom.', errContact: 'Ajoutez un téléphone ou un courriel.', errLimit: 'Trop de demandes pour l\'instant. Écrivez-nous : info@solutionsquasar.ca', errNet: 'Envoi impossible. Réessayez, ou écrivez-nous : info@solutionsquasar.ca',
        privacy: 'Vos coordonnées servent uniquement à vous rappeler.',
        callback: 'Vous préférez qu\'on vous rappelle ?', callbackBtn: 'Demander un rappel'
    },
    en: {
        btn: 'Book a call', btnShort: 'Call Quasar', eyebrow: 'Solutions Quasar', title: 'Like what you see?',
        text: (b) => `We built this website and its software for ${b}. Book a discovery call: we'll walk you through it and shape it to the way you work.`,
        perks: ['Free', 'No commitment', '100% custom'],
        book: 'Book my discovery call', later: 'Keep exploring',
        mTitle: 'Let\'s book your discovery call', mSub: 'Leave us your details: the Quasar team will call you back when it suits you.',
        name: 'Your name', phone: 'Phone', email: 'Email', orHint: 'A phone number or an email is enough.',
        when: 'Best time to call you', whens: { asap: 'As soon as possible', morning: 'Morning', afternoon: 'Afternoon', evening: 'Late afternoon' },
        msg: 'A word about your project (optional)', msgPh: 'What you like in the demo, what you would change…',
        send: 'Send my request', sending: 'Sending…', close: 'Close',
        done: (n) => `Thank you${n ? `, ${n}` : ''}!`, doneText: 'We received your request. The Quasar team will contact you very soon to set up the call.',
        errName: 'Type your name.', errContact: 'Add a phone number or an email.', errLimit: 'Too many requests right now. Write to us: info@solutionsquasar.ca', errNet: 'Could not send. Try again, or write to us: info@solutionsquasar.ca',
        privacy: 'Your details are only used to call you back.',
        callback: 'Rather have us call you back?', callbackBtn: 'Request a callback'
    }
};

const CSS = `
.qcta-btn { display:inline-flex; align-items:center; gap:7px; border:0; cursor:pointer; font:inherit; font-weight:700; white-space:nowrap; color:#0B0D10; background:linear-gradient(135deg,#DFA53A,#F0C468); border-radius:999px; padding:8px 14px; box-shadow:0 8px 22px -10px rgba(223,165,58,.8); }
.qcta-btn:hover { filter:brightness(1.06); }
.qcta-btn svg { width:16px; height:16px; flex-shrink:0; }
.qcta-btn .qcta-s { display:none; }
@media (max-width: 760px) { .ds-cta .qcta-l { display:none; } .ds-cta .qcta-s { display:inline; } }
.qcta-card, .qcta-modal { font-family:'Geist','Inter',system-ui,-apple-system,'Segoe UI',sans-serif; -webkit-font-smoothing:antialiased; }
.qcta-card { position:fixed; left:22px; bottom:calc(84px + env(safe-area-inset-bottom)); z-index:60; width:min(380px, calc(100vw - 32px)); color:#F0F2F5; background:radial-gradient(70% 90% at 100% 0%, rgba(223,165,58,.22), transparent 60%), #0B0D10; border:1px solid rgba(223,165,58,.35); border-radius:22px; padding:20px 20px 18px; box-shadow:0 30px 70px -20px rgba(0,0,0,.65); animation:qctaIn .55s cubic-bezier(.2,.7,.2,1) both; }
.qcta-card.out { animation:qctaOut .3s ease forwards; }
@keyframes qctaIn { from { opacity:0; transform:translateY(18px) scale(.98); } }
@keyframes qctaOut { to { opacity:0; transform:translateY(12px); } }
.qcta-x { position:absolute; top:12px; right:12px; width:30px; height:30px; border-radius:50%; border:0; background:rgba(255,255,255,.08); color:#A0A5B0; cursor:pointer; font-size:18px; line-height:30px; }
.qcta-x:hover { color:#fff; background:rgba(255,255,255,.14); }
.qcta-eye { display:flex; align-items:center; gap:9px; font-size:.72rem; letter-spacing:.14em; text-transform:uppercase; color:#DFA53A; font-weight:700; }
.qcta-eye i { width:22px; height:22px; background:url('${LOGO}') center/contain no-repeat; mix-blend-mode:lighten; }
.qcta-card h3 { margin:12px 0 0; font-size:1.45rem; line-height:1.15; letter-spacing:-.03em; font-weight:650; color:#fff; }
.qcta-card p { margin:8px 0 0; font-size:.92rem; line-height:1.55; color:#C9CDD4; }
.qcta-perks { display:flex; flex-wrap:wrap; gap:6px; margin-top:12px; }
.qcta-perks span { font-size:.72rem; font-weight:600; color:#F0C468; border:1px solid rgba(223,165,58,.35); background:rgba(223,165,58,.08); border-radius:999px; padding:3px 9px; }
.qcta-acts { display:flex; flex-direction:column; gap:6px; margin-top:16px; }
.qcta-acts .qcta-btn { justify-content:center; padding:13px 18px; font-size:.95rem; }
.qcta-later { border:0; background:none; color:#A0A5B0; font:inherit; font-size:.85rem; cursor:pointer; padding:6px; }
.qcta-later:hover { color:#fff; }
.qcta-modal { position:fixed; inset:0; z-index:300; background:rgba(5,6,8,.72); backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:16px; animation:qctaFade .25s ease both; }
@keyframes qctaFade { from { opacity:0; } }
.qcta-dlg { position:relative; width:min(480px, 100%); max-height:calc(100svh - 32px); overflow-y:auto; color:#F0F2F5; background:radial-gradient(60% 50% at 100% 0%, rgba(223,165,58,.18), transparent 60%), #0F1115; border:1px solid rgba(223,165,58,.3); border-radius:24px; padding:26px; box-shadow:0 40px 90px -20px rgba(0,0,0,.7); animation:qctaIn .4s cubic-bezier(.2,.7,.2,1) both; }
.qcta-dlg h3 { margin:12px 0 6px; font-size:1.5rem; letter-spacing:-.03em; line-height:1.15; color:#fff; font-weight:650; }
.qcta-dlg .sub { margin:0 0 16px; color:#A0A5B0; font-size:.92rem; line-height:1.5; }
.qcta-dlg label { display:block; font-size:.78rem; font-weight:600; color:#A0A5B0; margin:12px 0 6px; }
.qcta-dlg input, .qcta-dlg textarea { width:100%; box-sizing:border-box; background:#08090B; color:#fff; border:1px solid #2A2E36; border-radius:12px; padding:12px 13px; font:inherit; font-size:.95rem; }
.qcta-dlg input:focus, .qcta-dlg textarea:focus { outline:none; border-color:#DFA53A; }
.qcta-dlg textarea { resize:vertical; min-height:70px; }
.qcta-row { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.qcta-row label { margin-top:12px; }
.qcta-hint { font-size:.74rem; color:#6B7280; margin-top:6px; }
.qcta-chips { display:flex; flex-wrap:wrap; gap:6px; }
.qcta-chips button { border:1px solid #2A2E36; background:none; color:#C9CDD4; border-radius:999px; padding:8px 12px; font:inherit; font-size:.84rem; cursor:pointer; }
.qcta-chips button.on { border-color:#DFA53A; color:#0B0D10; background:#DFA53A; font-weight:600; }
.qcta-err { margin-top:12px; color:#fca5a5; font-size:.86rem; }
.qcta-dlg .qcta-btn { width:100%; justify-content:center; padding:14px 18px; font-size:1rem; margin-top:18px; }
.qcta-dlg .qcta-btn:disabled { opacity:.6; cursor:default; }
.qcta-priv { text-align:center; font-size:.74rem; color:#6B7280; margin-top:10px; }
.qcta-done { text-align:center; padding:20px 4px 6px; }
.qcta-done .ok { width:64px; height:64px; margin:0 auto; border-radius:50%; background:rgba(62,207,142,.12); border:1px solid rgba(62,207,142,.4); display:flex; align-items:center; justify-content:center; }
.qcta-done .ok svg { width:30px; height:30px; color:#3ecf8e; }
.qcta-done p { color:#C9CDD4; line-height:1.55; margin:10px 0 0; }
.qcta-book { position:relative; width:min(1080px, 100%); height:min(760px, calc(100svh - 32px)); display:flex; flex-direction:column; border-radius:24px; overflow:hidden; border:1px solid rgba(223,165,58,.3); background:#08090b; box-shadow:0 40px 90px -20px rgba(0,0,0,.7); animation:qctaIn .4s cubic-bezier(.2,.7,.2,1) both; }
.qcta-book iframe { flex:1; width:100%; border:0; background:#08090b; }
.qcta-book .qcta-x { top:14px; right:14px; z-index:2; }
.qcta-book .foot { display:flex; align-items:center; justify-content:center; gap:10px; padding:10px 14px; border-top:1px solid #1e2229; color:#A0A5B0; font-size:.85rem; background:#0B0D10; flex-wrap:wrap; }
.qcta-book .foot button { border:1px solid rgba(223,165,58,.4); background:none; color:#F0C468; border-radius:999px; padding:6px 12px; font:inherit; font-size:.82rem; cursor:pointer; }
@media (max-width: 760px) {
    .qcta-card { left:16px; right:16px; width:auto; bottom:calc(140px + env(safe-area-inset-bottom)); }
    .qcta-row { grid-template-columns:1fr; gap:0; }
    .qcta-dlg { padding:22px 18px; }
    .qcta-modal.full { padding:0; }
    .qcta-book { width:100%; height:100svh; border-radius:0; border:0; }
}`;

const PHONE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

export function mountQuasarCta({ demo, getLang = () => 'en', page = 'site', inviteAfter = page === 'erp' ? 60 : 40 }) {
    const bot = navigator.webdriver || /video=1/.test(location.search);
    if (!document.getElementById('qcta-css')) { const s = document.createElement('style'); s.id = 'qcta-css'; s.textContent = CSS; document.head.appendChild(s); }
    if (!document.querySelector('link[href*="family=Geist"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;650;700&display=swap'; document.head.appendChild(l); }
    const T = () => TXT[getLang() === 'fr' ? 'fr' : 'en'];
    const business = () => demo.clinicName || (getLang() === 'fr' ? 'votre entreprise' : 'your business');
    const KEY = `qcta-${demo.id}`;
    const seenRecently = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < 3 * 864e5; } catch (_) { return false; } };
    const remember = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch (_) { } };
    let card = null, sent = false;

    function closeCard() {
        if (!card) return;
        const c = card; card = null;
        c.classList.add('out'); setTimeout(() => c.remove(), 300);
    }
    function invite() {
        if (bot || card || sent || seenRecently() || document.querySelector('.qcta-modal')) return;
        // Not over a chat or a call the visitor is busy with
        if (document.querySelector('.qa-panel, .qv')) { setTimeout(invite, 15000); return; }
        remember();
        const t = T();
        card = document.createElement('div');
        card.className = 'qcta-card';
        card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', t.title);
        card.innerHTML = `<button class="qcta-x" aria-label="${esc(t.close)}">×</button>
            <div class="qcta-eye"><i></i>${esc(t.eyebrow)}</div>
            <h3>${esc(t.title)}</h3>
            <p>${esc(t.text(business()))}</p>
            <div class="qcta-perks">${t.perks.map(p => `<span>${esc(p)}</span>`).join('')}</div>
            <div class="qcta-acts"><button class="qcta-btn" data-book>${PHONE_SVG}${esc(t.book)}</button><button class="qcta-later">${esc(t.later)}</button></div>`;
        document.body.appendChild(card);
        card.querySelector('.qcta-x').onclick = closeCard;
        card.querySelector('.qcta-later').onclick = closeCard;
        card.querySelector('[data-book]').onclick = () => { closeCard(); open(); };
    }

    function open() {
        closeCard();
        if (document.querySelector('.qcta-modal')) return;
        const t = T();
        const ov = document.createElement('div');
        ov.className = 'qcta-modal full';
        const src = `/rdv/demo?demo=${encodeURIComponent(demo.id)}&lang=${getLang() === 'fr' ? 'fr' : 'en'}`;
        ov.innerHTML = `<div class="qcta-book" role="dialog" aria-modal="true" aria-label="${esc(t.btn)}"><button class="qcta-x" aria-label="${esc(t.close)}">×</button>
            <iframe src="${src}" title="${esc(t.btn)}"></iframe>
            <div class="foot">${esc(t.callback)} <button type="button" data-cb>${esc(t.callbackBtn)}</button></div></div>`;
        const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
        function close() { ov.remove(); document.removeEventListener('keydown', onKey, true); }
        ov.querySelector('.qcta-x').onclick = close;
        ov.querySelector('[data-cb]').onclick = () => { close(); openForm(); };
        ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(ov);
        remember();
    }

    function openForm() {
        closeCard();
        if (document.querySelector('.qcta-modal')) return;
        const t = T();
        let when = 'asap', busy = false;
        const ov = document.createElement('div');
        ov.className = 'qcta-modal';
        ov.innerHTML = `<div class="qcta-dlg" role="dialog" aria-modal="true" aria-label="${esc(t.mTitle)}"></div>`;
        const dlg = ov.firstElementChild;
        const paint = (state = 'form', error = '') => {
            const name = ov.querySelector('[name=name]')?.value ?? '', phone = ov.querySelector('[name=phone]')?.value ?? '', email = ov.querySelector('[name=email]')?.value ?? '', msg = ov.querySelector('[name=msg]')?.value ?? '';
            dlg.innerHTML = `<button class="qcta-x" aria-label="${esc(t.close)}">×</button>
                ${state === 'done' ? `<div class="qcta-done"><div class="ok">${CHECK_SVG}</div><h3>${esc(t.done(name.trim().split(/\s+/)[0]))}</h3><p>${esc(t.doneText)}</p>
                    <button class="qcta-btn" data-close style="margin-top:22px;">${esc(t.later)}</button></div>`
                : `<div class="qcta-eye"><i></i>${esc(t.eyebrow)}</div><h3>${esc(t.mTitle)}</h3><p class="sub">${esc(t.mSub)}</p>
                <form novalidate>
                    <label for="qcta-name">${esc(t.name)}</label><input id="qcta-name" name="name" autocomplete="name" value="${esc(name)}">
                    <div class="qcta-row"><div><label for="qcta-phone">${esc(t.phone)}</label><input id="qcta-phone" name="phone" type="tel" autocomplete="tel" value="${esc(phone)}"></div>
                        <div><label for="qcta-email">${esc(t.email)}</label><input id="qcta-email" name="email" type="email" autocomplete="email" value="${esc(email)}"></div></div>
                    <div class="qcta-hint">${esc(t.orHint)}</div>
                    <label>${esc(t.when)}</label><div class="qcta-chips">${Object.entries(t.whens).map(([k, v]) => `<button type="button" data-when="${k}" class="${k === when ? 'on' : ''}">${esc(v)}</button>`).join('')}</div>
                    <label for="qcta-msg">${esc(t.msg)}</label><textarea id="qcta-msg" name="msg" rows="2" placeholder="${esc(t.msgPh)}">${esc(msg)}</textarea>
                    ${error ? `<div class="qcta-err" role="alert">${esc(error)}</div>` : ''}
                    <button class="qcta-btn" type="submit" ${busy ? 'disabled' : ''}>${PHONE_SVG}${esc(busy ? t.sending : t.send)}</button>
                    <div class="qcta-priv">${esc(t.privacy)}</div>
                </form>`}`;
            ov.querySelector('.qcta-x').onclick = close;
            ov.querySelector('[data-close]')?.addEventListener('click', close);
            ov.querySelectorAll('[data-when]').forEach(b => b.onclick = () => { when = b.dataset.when; ov.querySelectorAll('[data-when]').forEach(x => x.classList.toggle('on', x === b)); });
            ov.querySelector('form')?.addEventListener('submit', submit);
        };
        async function submit(e) {
            e.preventDefault();
            if (busy) return;
            const v = (n) => ov.querySelector(`[name=${n}]`).value.trim();
            if (v('name').length < 2) return paint('form', t.errName);
            if (v('phone').replace(/\D/g, '').length < 7 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('email'))) return paint('form', t.errContact);
            busy = true; paint();
            try {
                const res = await fetch(`${API}/api/demos/${encodeURIComponent(demo.id)}/discovery`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: v('name'), phone: v('phone'), email: v('email'), when, message: v('msg'), lang: getLang(), page })
                });
                const data = await res.json().catch(() => ({}));
                busy = false;
                if (res.status === 429) return paint('form', t.errLimit);
                if (!res.ok || data.success === false) return paint('form', data.error === 'contact' ? t.errContact : data.error === 'name' ? t.errName : t.errNet);
                sent = true; remember();
                paint('done');
            } catch (_) { busy = false; paint('form', t.errNet); }
        }
        const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
        function close() { ov.remove(); document.removeEventListener('keydown', onKey, true); }
        ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
        document.addEventListener('keydown', onKey, true);
        paint();
        document.body.appendChild(ov);
        setTimeout(() => ov.querySelector('[name=name]')?.focus(), 50);
    }

    // Invitation: after some time on the page, or once the visitor reached the end of the site
    if (!bot && !seenRecently()) {
        let visible = 0;
        const tick = setInterval(() => { if (document.visibilityState === 'visible' && ++visible >= inviteAfter) { clearInterval(tick); invite(); } }, 1000);
        if (page === 'site') {
            const onScroll = () => {
                if (scrollY + innerHeight > document.documentElement.scrollHeight * 0.82 && visible >= 10) { removeEventListener('scroll', onScroll); clearInterval(tick); invite(); }
            };
            addEventListener('scroll', onScroll, { passive: true });
        }
    }

    return {
        open,
        label: () => T().btn,
        buttonHtml: (cls = '') => `<button type="button" class="qcta-btn ${cls}" data-qcta aria-label="${esc(T().btn)}">${PHONE_SVG}<span class="qcta-l">${esc(T().btn)}</span><span class="qcta-s">${esc(T().btnShort)}</span></button>`
    };
}
