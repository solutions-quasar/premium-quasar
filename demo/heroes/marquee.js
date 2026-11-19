/**
 * 7 · Editorial XXL — magazine cover energy: two giant bands of words slide in opposite directions (faster when the
 * page scrolls), the photo rises inside an arch, and a round badge turns around the button with the rating and
 * the city. Light, elegant, very "studio".
 */
import { esc, font, prepare, preload, reduced, topBar, ui } from './common.js';

export async function mount(el, h0, opts = {}) {
    const { p: S, h } = await prepare('marquee', h0, opts);
    const DARK = S.bg === 'dark' || S.bg === 'brand', INK = DARK ? '#fff' : '#111';
    const R = { arch: '999px 999px 18px 18px', circle: '50%', rect: '18px' }[S.shape] || '999px 999px 18px 18px';
    const head = await font(h.font === 'spacegrotesk' || h.font === 'geist' ? 'syne' : 'fraunces');
    const body = await font('inter');
    await preload(h.image);
    const bg = { cream: '#f3efe8', white: '#ffffff', dark: '#0b0c0f', brand: h.secondary }[S.bg] || '#f3efe8';
    const words = h.headline.split(/\s+/);
    const band1 = [...words, '✦', ...words, '✦'].map((w, i) => `<span class="${i % 3 === 1 ? 'o' : ''}">${esc(w)}</span>`).join('');
    const svc = h.services.map(s => `<span>${esc(s.title)}</span><span class="o">✦</span>`).join('');
    const ring = `${h.rating ? `★ ${h.rating.value.toFixed(1)} ${h.rating.source || ''} · ` : ''}${h.place || h.name} · ${h.cta} · `.toUpperCase();
    el.innerHTML = `
    <style>
      .hm{position:relative;min-height:100svh;background:${bg};color:${INK};${h.embedded ? 'padding-top:64px;box-sizing:border-box;' : ''}font-family:${body};overflow:hidden;display:flex;flex-direction:column}
      .hm-top{display:flex;justify-content:space-between;align-items:center;padding:18px clamp(16px,4vw,48px);font-size:.82rem;position:relative;z-index:3}
      .hm-top img{height:30px;max-width:140px;object-fit:contain}
      .hm-band{white-space:nowrap;font-family:${head};font-weight:${head.includes('Fraunces') ? 300 : 800};font-size:calc(clamp(4rem,13vw,13rem) * ${h.ts});line-height:.9;letter-spacing:-.05em;position:relative;z-index:1}
      .hm-band>div{display:inline-block;will-change:transform}
      .hm-band span{margin-right:.28em}
      .hm-band .o{color:${S.outline ? 'transparent' : 'inherit'};-webkit-text-stroke:${S.outline ? `1.5px ${INK}` : '0'};font-style:${head.includes('Fraunces') ? 'italic' : 'normal'}}
      .hm-b2{font-size:calc(clamp(2rem,6vw,6rem) * ${h.ts});color:${DARK ? h.accent : h.primary}}
      .hm-b2 .o{-webkit-text-stroke:${S.outline ? `1.5px ${DARK ? h.accent : h.primary}` : '0'}}
      .hm-mid{position:relative;flex:1;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:clamp(16px,3vw,48px);padding:0 clamp(16px,4vw,48px);margin:-4vw 0;z-index:2}
      .hm-arch{width:calc(clamp(220px,28vw,420px) * ${S.photoSize / 100});aspect-ratio:${S.shape === 'circle' ? '1/1' : '3/4'};border-radius:${R};overflow:hidden;clip-path:inset(100% 0 0 0 round ${R});transition:clip-path 1.4s cubic-bezier(.7,0,.2,1) .2s;box-shadow:0 40px 80px -40px #0008}
      .hm.go .hm-arch{clip-path:inset(0 0 0 0 round ${R})}
      .hm-arch img{width:100%;height:100%;object-fit:cover;object-position:${h.pos};transform:scale(1.3);transition:transform 2.2s cubic-bezier(.2,.8,.2,1) .2s}
      .hm.go .hm-arch img{transform:scale(1)}
      .hm-sub{margin:0;max-width:340px;line-height:1.6;font-size:clamp(.95rem,1.3vw,1.08rem);color:${DARK ? '#ffffffcc' : '#333'};justify-self:start;text-align:left;opacity:0;transition:opacity 1s 1s}
      .hm.go .hm-sub{opacity:1}
      .hm-badge{position:relative;justify-self:end;width:clamp(130px,13vw,170px);aspect-ratio:1;display:grid;place-items:center;text-decoration:none;color:${INK}}
      .hm-badge svg.ring{position:absolute;inset:0;width:100%;height:100%;animation:hm-spin 16s linear infinite}
      .hm-badge text{font-size:9.6px;letter-spacing:2.2px;font-weight:700;fill:${INK}}
      .hm-badge .core{width:46%;aspect-ratio:1;border-radius:50%;background:${h.primary};color:#fff;display:grid;place-items:center;transition:transform .4s}
      .hm-badge:hover .core{transform:scale(1.1) rotate(-45deg)}
      @keyframes hm-spin{to{transform:rotate(360deg)}}
      .hm-bot{position:relative;z-index:1;padding-bottom:18px}
      @media (max-width:760px){
        .hm-mid{grid-template-columns:1fr;justify-items:center;text-align:center;margin:-6vw 0 0}
        .hm-sub{justify-self:center;text-align:center;order:3}
        .hm-badge{position:absolute;right:5vw;top:44%;width:112px}
        .hm-arch{width:calc(68vw * ${S.photoSize / 100})}
      }
      @media (prefers-reduced-motion:reduce){html:not(.force-motion) .hm-badge svg.ring{animation:none}}
    </style>
    <section class="hm">
      ${topBar(h, `<div class="hm-top">${h.logo ? `<img src="${esc(h.logo)}" alt="">` : `<b>${esc(h.name)}</b>`}<span>${esc(h.place)}</span></div>`)}
      <div class="hm-band" aria-hidden="true"><div class="b1">${band1}${band1}</div></div>
      <div class="hm-mid">
        <a class="hm-badge" href="#contact" aria-label="${esc(h.cta)}">
          <svg class="ring" viewBox="0 0 100 100"><defs><path id="hm-c" d="M50,50 m-40,0 a40,40 0 1,1 80,0 a40,40 0 1,1 -80,0"/></defs><text><textPath href="#hm-c">${esc(ring.repeat(Math.max(1, Math.ceil(70 / ring.length))).slice(0, 70))}</textPath></text></svg>
          <span class="core">${ui.arrow}</span></a>
        <div class="hm-arch"><img src="${esc(h.image)}" alt=""></div>
        <p class="hm-sub">${esc(h.sub || '')}</p>
      </div>
      <h1 style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">${esc(h.headline)}</h1>
      <div class="hm-bot"><div class="hm-band hm-b2" aria-hidden="true"><div class="b2">${svc}${svc}${svc}</div></div></div>
    </section>`;
    const root = el.querySelector('.hm');
    requestAnimationFrame(() => root.classList.add('go'));
    if (reduced()) return { destroy() { } };
    // Bands slide; scrolling speeds them up (and its direction flips them)
    const b1 = el.querySelector('.b1'), b2 = el.querySelector('.b2');
    let x1 = 0, x2 = 0, v = 0, lastY = scrollY, raf = 0;
    const onScroll = () => { v += (scrollY - lastY) * 0.4; lastY = scrollY; };
    addEventListener('scroll', onScroll, { passive: true });
    const loop = () => {
        v *= 0.92;
        const s = (0.6 + Math.abs(v) * 0.15) * h.sp, dir = v < -0.5 ? -1 : 1;
        x1 -= s * dir; x2 += s * 0.8 * dir;
        const w1 = b1.scrollWidth / 2, w2 = b2.scrollWidth / 3;
        if (-x1 > w1) x1 += w1; if (x1 > 0) x1 -= w1;
        if (x2 > 0) x2 -= w2; if (-x2 > w2) x2 += w2;
        b1.style.transform = `translateX(${x1}px)`; b2.style.transform = `translateX(${x2 - w2}px)`;
        raf = requestAnimationFrame(loop);
    };
    loop();
    return { destroy() { cancelAnimationFrame(raf); removeEventListener('scroll', onScroll); } };
}
