/**
 * 8 · 3D carousel — the services turn on a 3D cylinder under the headline, each with its photo. It turns by itself;
 * a swipe or a drag spins it with inertia; the front card is lit and shows its description. A brand-coloured glow.
 */
import { esc, font, prepare, preload, reduced, topBar, ui } from './common.js';

export async function mount(el, h0, opts = {}) {
    const { p: S, h } = await prepare('carousel', h0, opts);
    const LIGHT = S.bg === 'light', BG = { dark: '#07080b', brand: h.secondary, light: '#f1efeb' }[S.bg] || '#07080b', INK = LIGHT ? '#111' : '#fff';
    const head = await font(h.font === 'instrument' || h.font === 'newsreader' ? 'instrument' : 'unbounded');
    const body = await font('inter');
    let items = h.services.map((s, i) => ({ ...s, image: s.image || h.images[i % Math.max(1, h.images.length)] || h.image })).filter(s => s.image);
    while (items.length && items.length < 6) items = [...items, ...items];
    while (items.length && items.length < S.cards) items = [...items, ...items];
    items = items.slice(0, S.cards);
    await Promise.all(items.slice(0, 4).map(s => preload(s.image)));
    const n = items.length, phone = innerWidth < 640;
    const cw = Math.round((phone ? innerWidth * 0.52 : 280) * S.size / 100);
    const radius = Math.round(cw / (2 * Math.tan(Math.PI / n)) * 1.12);
    el.innerHTML = `
    <style>
      .hc{position:relative;min-height:100svh;overflow:hidden;background:${BG};color:${INK};${h.embedded ? 'padding-top:70px;box-sizing:border-box;' : ''}font-family:${body};display:flex;flex-direction:column;align-items:center;text-align:center;touch-action:pan-y}
      .hc:before{content:'';position:absolute;left:50%;top:62%;width:120vmax;height:60vmax;transform:translate(-50%,-50%);background:radial-gradient(closest-side,${h.accent}40,transparent);pointer-events:none}
      .hc-top{width:100%;box-sizing:border-box;display:flex;justify-content:space-between;align-items:center;padding:18px clamp(16px,4vw,48px);font-size:.82rem;color:#ffffffaa;position:relative;z-index:2}
      .hc-top img{height:30px;max-width:130px;object-fit:contain;background:#fff;border-radius:6px;padding:3px 6px}
      .hc h1{position:relative;z-index:2;margin:clamp(8px,3vh,30px) 0 0;padding:0 16px;font-family:${head};font-weight:${head.includes('Instrument') ? 400 : 700};font-size:calc(clamp(2.1rem,6vw,5.4rem) * ${h.ts});line-height:1;letter-spacing:-.04em;max-width:16ch;opacity:0;transform:translateY(30px);transition:all 1s cubic-bezier(.2,.8,.2,1) .1s}
      .hc.go h1{opacity:1;transform:none}
      .hc-sub{position:relative;z-index:2;margin:16px 0 0;padding:0 18px;max-width:560px;color:${INK}b8;line-height:1.55;font-size:clamp(.95rem,1.4vw,1.1rem);opacity:0;transition:opacity 1s .4s}
      .hc.go .hc-sub{opacity:1}
      .hc-stage{position:relative;width:100%;height:${phone ? 320 : 460}px;perspective:${phone ? 900 : 1400}px;margin-top:clamp(10px,3vh,34px);cursor:grab}
      .hc-stage:active{cursor:grabbing}
      .hc-ring{position:absolute;left:50%;top:50%;transform-style:preserve-3d}
      .hc-card{position:absolute;width:${cw}px;height:${Math.round(cw * 1.2)}px;left:${-cw / 2}px;top:${-Math.round(cw * 0.6)}px;border-radius:18px;overflow:hidden;background:#111;box-shadow:0 30px 60px -25px #000;transition:filter .4s;backface-visibility:hidden}
      .hc-card img{width:100%;height:100%;object-fit:cover;pointer-events:none}
      .hc-card b{position:absolute;left:0;right:0;bottom:0;padding:40px 14px 14px;background:linear-gradient(transparent,#000d);font-size:${phone ? '.95rem' : '1.05rem'};text-align:left}
      .hc-info{position:relative;z-index:2;min-height:4.4em;max-width:560px;padding:0 18px;color:${INK}c8;line-height:1.5;font-size:.95rem;transition:opacity .3s}
      .hc-cta{position:relative;z-index:2;display:inline-flex;align-items:center;gap:10px;margin:8px 0 clamp(24px,5vh,48px);padding:16px 26px;border-radius:999px;background:${h.accent};color:#0a0b0d;font-weight:700;text-decoration:none}
    </style>
    <section class="hc">
      ${topBar(h, `<div class="hc-top">${h.logo ? `<img src="${esc(h.logo)}" alt="">` : `<b>${esc(h.name)}</b>`}<span>${h.rating ? ui.rating(h) : esc(h.place)}</span></div>`)}
      <h1>${esc(h.headline)}</h1>
      ${h.sub ? `<p class="hc-sub">${esc(h.sub)}</p>` : ''}${h.embedded && h.rating ? `<p class="hc-sub" style="font-size:.85rem">${ui.rating(h)}</p>` : ''}
      <div class="hc-stage"><div class="hc-ring">${items.map((s, i) => `<div class="hc-card" style="transform:rotateY(${i * 360 / n}deg) translateZ(${radius}px)"><img src="${esc(s.image)}" alt="" draggable="false"><b>${esc(s.title)}</b></div>`).join('')}</div></div>
      <div class="hc-info"></div>
      <a class="hc-cta" href="#contact">${esc(h.cta)} ${ui.arrow}</a>
    </section>`;
    const root = el.querySelector('.hc'), ring = el.querySelector('.hc-ring'), stage = el.querySelector('.hc-stage'), info = el.querySelector('.hc-info');
    const cards = [...el.querySelectorAll('.hc-card')];
    requestAnimationFrame(() => root.classList.add('go'));
    let a = -90, v = 0, drag = null, front = -1, raf = 0;
    stage.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, a, t: performance.now() }; v = 0; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointermove', (e) => { if (!drag) return; const na = drag.a + (e.clientX - drag.x) * 0.35; const dt = performance.now() - drag.t; v = (na - a) / Math.max(1, dt / 16); a = na; drag.t = performance.now(); });
    const up = () => { drag = null; };
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    const t0 = performance.now();
    const loop = (t) => {
        if (!drag) { v *= 0.95; a += v + (reduced() ? 0 : 0.12 * h.sp); }
        const intro = Math.min(1, (t - t0) / 1600), e = 1 - Math.pow(1 - intro, 3);
        ring.style.transform = `translateZ(${-radius - (1 - e) * 900}px) rotateX(${S.tiltX}deg) rotateY(${a + (1 - e) * 120}deg)`;
        // Front card: the one facing the viewer
        const step = 360 / n;
        const f = ((Math.round(-a / step) % n) + n) % n;
        if (f !== front) {
            front = f;
            cards.forEach((c, i) => { c.style.filter = i === f ? 'none' : 'brightness(.5) saturate(.7)'; });
            info.style.opacity = 0;
            setTimeout(() => { info.textContent = (items[f].desc || '').split(/(?<=\.)\s/)[0]; info.style.opacity = 1; }, 180);
        }
        raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return { destroy() { cancelAnimationFrame(raf); } };
}
