// Live preview of the demo editor: the real demo site (same code as /d/<slug>) in an iframe, fed with the draft.
// Nothing is saved and nothing is sent from it (see PREVIEW in /demo/template-loader.js).
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const SIZE = { phone: { w: 390, h: 844, panel: 430 }, desktop: { w: 1440, h: 810, panel: 780 } };
const KEY = 'dmPreview';
const PARAMS = '/demo/index.html?preview=1&full=1';
// Site template chosen in Design › Modèle de site: the med spa page has its own preview mode (/demo/medspa/index.html)
const MEDSPA = '/demo/medspa/index.html?preview=1';
const srcOf = (d) => (d?.siteDesign === 'medspa' ? MEDSPA : PARAMS);
const clone = (o) => JSON.parse(JSON.stringify(o));
const NAV_W = 210, MIN_FORM = 470, MIN_PANEL = 320;

const CSS = `
.dm-aside.lp{position:relative;overflow:hidden;gap:10px;padding:14px 14px 14px 18px;min-width:0}
.lp-grip{position:absolute;left:0;top:0;bottom:0;width:9px;cursor:col-resize;touch-action:none;z-index:3}
.lp-grip::after{content:"";position:absolute;left:3px;top:50%;width:3px;height:44px;margin-top:-22px;border-radius:3px;background:var(--border)}
.lp-grip:hover::after,.lp-grip:focus-visible::after,.lp-drag .lp-grip::after{background:var(--gold)}
.lp-grip:focus{outline:0}
.lp-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lp-bar .dm-tog button{display:flex;align-items:center;gap:5px}
.lp-bar .dm-tog .material-icons{font-size:16px}
.lp-bar .lp-ic{margin-left:auto;display:flex;gap:4px}
.lp-ic button{border:0;background:none;color:var(--text-muted);cursor:pointer;width:28px;height:28px;border-radius:7px;display:grid;place-items:center}
.lp-ic button:hover{background:rgba(255,255,255,.07);color:var(--text-main)}
.lp-ic .material-icons{font-size:18px}
.lp-stage{flex:1;min-height:0;position:relative;overflow:hidden}
.lp-screen{position:absolute;left:50%;top:0;overflow:hidden;background:#fff;border-radius:10px;box-shadow:0 0 0 1px var(--border)}
.lp-screen.phone{border-radius:24px}
.lp-screen iframe{border:0;display:block;transform-origin:0 0;background:#fff}
.lp-drag,.lp-drag *{cursor:col-resize!important;user-select:none}
.lp-drag iframe{pointer-events:none}
.dm-main.dm-tight .dm-g,.dm-main.dm-tight .dm-g3,.dm-main.dm-tight .dm-svc-top,.dm-main.dm-tight .dm-rev-top{grid-template-columns:1fr}
.dm-main.dm-tight{padding-left:16px;padding-right:16px}
.dm-main.dm-tight .dm-sh{flex-wrap:wrap}
.dm-main.dm-tight{overflow-x:hidden}
.dm-toggle-wrap>:last-child{flex-shrink:0}
`;

export const livePreviewHtml = () => `
    <div class="lp-grip" role="separator" aria-orientation="vertical" tabindex="0" title="${L('Glisser pour agrandir (double clic : taille de base)', 'Drag to resize (double-click: default size)')}"></div>
    <div class="lp-bar">
        <div class="dm-tog lp-dev"><button type="button" data-dev="phone"><span class="material-icons">smartphone</span>Mobile</button><button type="button" data-dev="desktop"><span class="material-icons">computer</span>${L('Bureau', 'Desktop')}</button></div>
        <div class="dm-tog" id="dm-tog"><button type="button" data-l="en">EN</button><button type="button" data-l="fr">FR</button></div>
        <div class="lp-ic"><button type="button" data-a="reload" title="${L('Recharger l’aperçu', 'Reload the preview')}"><span class="material-icons">refresh</span></button></div>
    </div>
    <div class="lp-stage"></div>`;

let off = null;

/** aside: the editor's right column · body: the editor grid · main: the form column · demo(): the draft. */
export function mountLivePreview(aside, { body, main, demo, lang }) {
    off?.abort();
    off = new AbortController();
    const { signal } = off;
    if (!aside) return () => { };
    if (!document.getElementById('lp-style')) document.head.insertAdjacentHTML('beforeend', `<style id="lp-style">${CSS}</style>`);
    const stage = aside.querySelector('.lp-stage'), grip = aside.querySelector('.lp-grip');
    let cfg = {};
    try { cfg = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { }
    let device = cfg.device === 'desktop' ? 'desktop' : 'phone';
    const widths = { phone: Number(cfg.phone) || 0, desktop: Number(cfg.desktop) || 0 };
    const remember = () => { try { localStorage.setItem(KEY, JSON.stringify({ device, ...widths })); } catch (_) { } };
    let frame = null, screen = null, ready = false, sent = '', base = '', restore = null, timer = 0;

    // ---------- draft → site ----------
    // Widgets mounted once by the site (chat, price, invitation): a change there needs a fresh page
    const baseOf = (d) => JSON.stringify([d.siteDesign || '', lang, d.lang2, d.id, d.pricing, d.widget, d.clinicName, d.industry, d.primaryColor, d.secondaryColor, d.logoUrl, d.address, d.phone]);
    const draft = () => {
        const d = clone(demo());
        delete d.sectionHistory;
        // Same rule as Save: the alternative design is always the other layout
        if (d.altDesign) Object.assign(d.altDesign, d.theme === 'full' ? { style: 'editorial', theme: 'split' } : { style: 'immersive', theme: 'full' });
        return d;
    };
    const reload = () => {
        if (!frame) return;
        try { const w = frame.contentWindow; restore = { y: w.scrollY, ...(w.__quasarPreview || {}) }; } catch (_) { restore = null; }
        ready = false; sent = ''; base = '';
        frame.src = srcOf(draft());
    };
    const push = () => {
        if (!frame || !ready || !frame.isConnected) return;
        const d = draft(), sig = JSON.stringify(d) + lang, b = baseOf(d);
        if (sig === sent) return;
        if (base && b !== base) { base = b; return reload(); }
        base = b; sent = sig;
        frame.contentWindow.postMessage({ type: 'quasar-demo-preview', demo: d, lang, restore }, location.origin);
        restore = null;
    };
    // The same draft goes to the demo site open in other tabs of this browser (/d/<slug>): it redraws without a reload
    const bc = 'BroadcastChannel' in window ? new BroadcastChannel('quasar-demo-live') : null;
    let bsent = '', bid = '';
    const broadcast = () => {
        if (!bc) return;
        const d = draft();
        if (!d.id) return;
        const s = JSON.stringify(d);
        if (s === bsent) return;
        bsent = s; bid = d.id;
        bc.postMessage({ type: 'draft', id: d.id, demo: d });
    };
    signal.addEventListener('abort', () => { if (bc) { if (bid) bc.postMessage({ type: 'end', id: bid }); bc.close(); } });
    addEventListener('pagehide', () => { if (bc && bid) bc.postMessage({ type: 'end', id: bid }); }, { signal });
    const schedule = (ms = 500) => { clearTimeout(timer); timer = setTimeout(() => { push(); broadcast(); }, ms); };
    addEventListener('message', (e) => {
        if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return;
        if (e.data?.type === 'quasar-demo-preview-ready') { ready = true; sent = ''; push(); }
        if (e.data?.type === 'quasar-demo-preview-lang') setLang(e.data.lang);
    }, { signal });
    // The panels (designs, logo, menu, pages…) change the draft without an input event
    const tick = setInterval(() => { if (!aside.isConnected) { clearInterval(tick); clearTimeout(timer); off.signal === signal && off.abort(); return; } schedule(0); }, 1500);
    signal.addEventListener('abort', () => { clearInterval(tick); clearTimeout(timer); });

    // ---------- size ----------
    const overlayAi = () => body.parentElement?.closest('.dm-ai');
    const maxPanel = () => Math.max(MIN_PANEL, body.clientWidth - NAV_W - MIN_FORM);
    const clampW = (w) => Math.round(Math.max(MIN_PANEL, Math.min(maxPanel(), w)));
    const applyWidth = () => body.style.setProperty('--dm-w', `${clampW(widths[device] || SIZE[device].panel)}px`);
    const fit = () => {
        const W = stage.clientWidth, H = stage.clientHeight;
        if (W < 20 || H < 20) return;
        if (!frame) {
            stage.innerHTML = `<div class="lp-screen"><iframe title="${L('Aperçu de la démo', 'Demo preview')}" src="${srcOf(draft())}"></iframe></div>`;
            screen = stage.firstElementChild; frame = screen.firstElementChild;
        }
        const s = SIZE[device];
        const k = Math.min(1, W / s.w, H / s.h);
        // Desktop: a little taller screen when there is room, never an unreal one (100vh heroes would stretch)
        const h = device === 'desktop' ? Math.max(s.h, Math.min(1000, Math.floor(H / k))) : s.h;
        frame.style.width = `${s.w}px`; frame.style.height = `${h}px`; frame.style.transform = `scale(${k})`;
        screen.className = `lp-screen ${device}`;
        screen.style.width = `${s.w * k}px`; screen.style.height = `${h * k}px`; screen.style.marginLeft = `${-s.w * k / 2}px`;
    };
    const tight = () => main.classList.toggle('dm-tight', main.clientWidth < 620 && !overlayAi());
    const ro = new ResizeObserver(() => { fit(); tight(); });
    ro.observe(stage); ro.observe(main);
    signal.addEventListener('abort', () => ro.disconnect());
    addEventListener('resize', applyWidth, { signal });

    grip.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        document.body.classList.add('lp-drag');
        const x0 = e.clientX, w0 = aside.offsetWidth;
        const move = (ev) => { widths[device] = clampW(w0 + x0 - ev.clientX); applyWidth(); };
        const end = () => { document.body.classList.remove('lp-drag'); grip.removeEventListener('pointermove', move); grip.removeEventListener('lostpointercapture', end); remember(); };
        grip.addEventListener('pointermove', move);
        grip.addEventListener('lostpointercapture', end);
    });
    grip.addEventListener('dblclick', () => { widths[device] = 0; applyWidth(); remember(); });
    grip.addEventListener('keydown', (e) => {
        const d = { ArrowLeft: 40, ArrowRight: -40 }[e.key];
        if (!d) return;
        e.preventDefault(); widths[device] = clampW(aside.offsetWidth + d); applyWidth(); remember();
    });

    // ---------- buttons ----------
    const paint = () => {
        aside.querySelector('[data-l=fr]').textContent = ['es', 'ko'].includes(demo().lang2) ? demo().lang2.toUpperCase() : 'FR';
        aside.querySelectorAll('[data-dev]').forEach(b => b.classList.toggle('on', b.dataset.dev === device));
        aside.querySelectorAll('[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === lang));
    };
    const setLang = (l) => { if ((l !== 'fr' && l !== 'en') || l === lang) return; lang = l; paint(); push(); };
    aside.querySelector('.lp-bar').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.dev) { device = b.dataset.dev; applyWidth(); fit(); remember(); paint(); }
        if (b.dataset.l) setLang(b.dataset.l);
        if (b.dataset.a === 'reload') reload();
    });
    applyWidth(); fit(); tight(); paint();
    return schedule;
}
