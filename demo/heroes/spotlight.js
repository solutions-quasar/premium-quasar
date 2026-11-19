/**
 * 5 · Spotlight — the screen is almost black; a warm light follows the finger or the mouse and reveals the photo in
 * full colour, like a torch in a dark room. When nobody moves it wanders by itself. Grain and a soft halo.
 */
import { cssUrl, esc, font, lerp, prepare, preload, reduced, topBar, ui } from './common.js';

export async function mount(el, h0, opts = {}) {
    const { p: S, h } = await prepare('spotlight', h0, opts);
    const head = await font(h.font === 'instrument' || h.font === 'newsreader' ? 'instrument' : 'syne');
    const body = await font('inter');
    await preload(h.image);
    el.innerHTML = `
    <style>
      .hs{position:relative;height:100svh;min-height:560px;overflow:hidden;background:#030304;color:#fff;font-family:${body};cursor:none;touch-action:pan-y}
      .hs-dim,.hs-lit{position:absolute;inset:0;background:url('${cssUrl(h.image)}') ${h.pos}/cover}
      .hs-dim{filter:grayscale(1) brightness(${(1 - S.dark / 100).toFixed(2)}) contrast(1.1)}${S.halo ? '' : '.hs-halo{display:none}'}${S.grain ? '' : '.hs-grain{display:none}'}
      .hs-lit{-webkit-mask-image:radial-gradient(circle var(--r,230px) at var(--x,50%) var(--y,45%),#000 0%,#000 35%,transparent 100%);mask-image:radial-gradient(circle var(--r,230px) at var(--x,50%) var(--y,45%),#000 0%,#000 35%,transparent 100%);filter:saturate(1.15)}
      .hs-halo{position:absolute;inset:0;background:radial-gradient(circle calc(var(--r,230px) * 1.6) at var(--x,50%) var(--y,45%),${h.accent}2e,transparent 70%);mix-blend-mode:screen;pointer-events:none}
      .hs-grain{position:absolute;inset:-50%;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E");opacity:.09;animation:hs-g 1s steps(4) infinite;pointer-events:none}
      @keyframes hs-g{0%{transform:translate(0,0)}25%{transform:translate(-3%,2%)}50%{transform:translate(2%,-3%)}75%{transform:translate(-2%,-1%)}}
      .hs-in{position:absolute;left:0;right:0;bottom:0;padding:0 clamp(18px,5vw,64px) clamp(26px,7vh,70px);pointer-events:none}
      .hs-in a{pointer-events:auto;cursor:pointer}
      .hs h1{margin:0;font-family:${head};font-weight:${head.includes('Instrument') ? 400 : 800};font-size:calc(clamp(2.6rem,8vw,7.6rem) * ${h.ts});line-height:.92;letter-spacing:-.045em;max-width:13ch;mix-blend-mode:difference}
      .hs h1 span{display:inline-block;opacity:0;transform:translateY(40px);transition:all 1s cubic-bezier(.2,.8,.2,1)}
      .hs.go h1 span{opacity:1;transform:none}
      .hs-row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px 28px;margin-top:24px;opacity:0;transition:opacity 1s 1.1s}
      .hs.go .hs-row{opacity:1}
      .hs-sub{max-width:500px;margin:0;color:#ffffffc8;line-height:1.55;font-size:clamp(1rem,1.5vw,1.12rem)}
      .hs-cta{display:inline-flex;align-items:center;gap:10px;padding:16px 26px;border-radius:999px;background:${h.accent};color:#0a0b0d;font-weight:700;text-decoration:none}
      .hs-top{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:18px clamp(16px,4vw,48px);font-size:.82rem;color:#ffffffaa}
      .hs-top img{height:30px;max-width:130px;object-fit:contain;background:#fff;border-radius:6px;padding:3px 6px}
      .hs-dot{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#fff;box-shadow:0 0 20px 4px ${h.accent};left:var(--x,50%);top:var(--y,45%);pointer-events:none}
      .hs-hint{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);font-size:.78rem;letter-spacing:.24em;text-transform:uppercase;color:#ffffff99;transition:opacity .8s;pointer-events:none}
    </style>
    <section class="hs">
      <div class="hs-dim"></div><div class="hs-lit"></div><div class="hs-halo"></div><div class="hs-grain"></div><div class="hs-dot"></div>
      ${topBar(h, `<div class="hs-top">${h.logo ? `<img src="${esc(h.logo)}" alt="">` : `<b>${esc(h.name)}</b>`}<span>${h.rating ? ui.rating(h) : esc(h.place)}</span></div>`)}
      <div class="hs-hint">${h.t('Move to explore', 'Bougez pour explorer')}</div>
      <div class="hs-in">
        <h1>${h.headline.split(/\s+/).map((w, i) => `<span style="transition-delay:${0.3 + i * 0.08}s">${esc(w)}</span>`).join(' ')}</h1>
        <div class="hs-row">${h.sub ? `<p class="hs-sub">${esc(h.sub)}</p>` : `<span>${h.embedded && h.rating ? ui.rating(h) : ''}</span>`}<a class="hs-cta" href="#contact">${esc(h.cta)} ${ui.arrow}</a></div>
      </div>
    </section>`;
    const root = el.querySelector('.hs'), hint = el.querySelector('.hs-hint');
    requestAnimationFrame(() => root.classList.add('go'));
    let tx = 0.5, ty = 0.42, x = 0.5, y = 0.42, last = -1e9, r = 0;
    const set = (cx, cy) => { const b = root.getBoundingClientRect(); tx = (cx - b.left) / b.width; ty = (cy - b.top) / b.height; last = performance.now(); hint.style.opacity = '0'; };
    const mv = (e) => { const q = e.touches ? e.touches[0] : e; if (q) set(q.clientX, q.clientY); };
    root.addEventListener('pointermove', mv, { passive: true }); root.addEventListener('touchmove', mv, { passive: true }); root.addEventListener('pointerdown', mv);
    const big = Math.max(root.clientWidth, root.clientHeight);
    let raf = 0;
    const t0 = performance.now();
    const loop = (t) => {
        const s = (t - t0) / 1000 * h.sp;
        if (t - last > 2200 && !reduced()) { tx = 0.5 + Math.sin(s * 0.45) * 0.32; ty = 0.4 + Math.sin(s * 0.7) * 0.18; }
        x = lerp(x, tx, 0.09); y = lerp(y, ty, 0.09);
        // The light opens up at the start, then breathes
        const open = reduced() ? 1 : Math.min(1, s / 1.6);
        r = (innerWidth < 640 ? 150 : 240) * (S.size / 100) * (0.4 + 0.6 * open) + Math.sin(s * 1.6) * 8;
        root.style.setProperty('--x', `${x * 100}%`); root.style.setProperty('--y', `${y * 100}%`); root.style.setProperty('--r', `${r}px`);
        raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    setTimeout(() => { hint.style.opacity = '0'; }, 4000);
    void big;
    return { destroy() { cancelAnimationFrame(raf); } };
}
