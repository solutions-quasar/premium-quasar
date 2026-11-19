/**
 * 6 · Living bento — the hero is a grid of tiles that each say something true and alive about the business: the
 * headline, the photo (slow zoom), the Google rating counting up, where they are (pulsing pin), the services
 * scrolling, the AI assistant answering 24/7, the phone, the call to action. Tiles land one after the other and
 * tilt under the finger or the mouse.
 */
import { cssUrl, esc, font, prepare, preload, reduced, topBar, ui } from './common.js';

export async function mount(el, h0, opts = {}) {
    const { p: S, h } = await prepare('bento', h0, opts);
    const DARK = S.theme === 'dark', GAP = `calc(clamp(8px,1vw,14px) * ${S.gap / 100})`;
    const head = await font(h.font === 'instrument' || h.font === 'newsreader' ? 'instrument' : h.font === 'spacegrotesk' ? 'spacegrotesk' : 'bricolage');
    const body = await font('inter');
    await preload(h.image);
    const dark = '#0c0d10';
    const r = h.rating;
    el.innerHTML = `
    <style>
      .hb{min-height:100svh;background:${DARK ? '#08090b' : '#ecebe7'};color:${DARK ? '#fff' : '#111'};font-family:${body};padding:clamp(12px,2vw,22px);${h.embedded ? 'padding-top:84px;' : ''}box-sizing:border-box;display:flex;flex-direction:column;gap:${GAP}}
      .hb .t:not(.t-h):not(.t-r):not(.t-s):not(.t-c){${DARK ? 'background:#15171c;color:#fff' : ''}}
      ${DARK ? '.t-l{background:radial-gradient(#fff2 1px,transparent 1.5px) 0 0/14px 14px,#15171c!important}.t-l small{color:#aaa!important}' : ''}
      .hb-nav{display:flex;justify-content:space-between;align-items:center;padding:4px 6px}
      .hb-nav img{height:30px;max-width:140px;object-fit:contain}
      .hb-nav a{font-size:.85rem;color:#111;text-decoration:none;font-weight:600;border:1px solid #1112;padding:8px 14px;border-radius:999px}
      .hb-g{flex:1;display:grid;gap:${GAP};grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(3,minmax(140px,1fr));grid-template-areas:'h h p p' 'h h p p' 'r l s c'}
      .t{position:relative;border-radius:22px;overflow:hidden;padding:clamp(16px,2vw,26px);background:#fff;opacity:0;transform:translateY(30px) scale(.97);transition:opacity .8s cubic-bezier(.2,.8,.2,1),transform .8s cubic-bezier(.2,.8,.2,1);transition-delay:calc(var(--i) * 90ms);transform-style:preserve-3d}
      .hb.go .t{opacity:1;transform:none}
      .t-h{grid-area:h;background:${S.head === 'dark' ? dark : S.head === 'photo' ? `linear-gradient(0deg,#000c,#0004),url('${cssUrl(h.image)}') ${h.pos}/cover` : h.primary};color:#fff;display:flex;flex-direction:column;justify-content:space-between}
      .t-h small{font-size:.78rem;letter-spacing:.16em;text-transform:uppercase;opacity:.8}
      .t-h h1{margin:0;font-family:${head};font-weight:${head.includes('Instrument') ? 400 : 800};font-size:calc(clamp(2.2rem,4.6vw,4.8rem) * ${h.ts});line-height:.95;letter-spacing:-.045em}
      .t-h p{margin:0;max-width:440px;line-height:1.5;opacity:.88;font-size:clamp(.95rem,1.2vw,1.08rem)}
      .t-p{grid-area:p;padding:0}
      .t-p img{width:100%;height:100%;object-fit:cover;object-position:${h.pos};animation:hb-z 18s ease-in-out infinite alternate}
      @keyframes hb-z{to{transform:scale(1.12)}}
      .t-p span{position:absolute;left:14px;bottom:14px;background:#fffe;border-radius:999px;padding:7px 12px;font-size:.8rem;font-weight:600;display:flex;gap:6px;align-items:center}
      .t-r{grid-area:r;background:${dark};color:#fff;display:flex;flex-direction:column;justify-content:space-between}
      .t-r b{font-family:${head};font-size:clamp(2.4rem,4vw,3.6rem);letter-spacing:-.04em;line-height:1}
      .t-r .st{color:#f5c451;font-size:1.05rem;letter-spacing:2px}
      .t-r small{color:#ffffffaa;font-size:.8rem}
      .t-l{grid-area:l;background:radial-gradient(#1111 1px,transparent 1.5px) 0 0/14px 14px,#f6f5f2;display:flex;flex-direction:column;justify-content:flex-end}
      .t-l .pin{position:absolute;left:50%;top:42%;width:16px;height:16px;margin:-8px;border-radius:50%;background:${h.primary};box-shadow:0 0 0 0 ${h.primary}80;animation:hb-pulse 2s infinite}
      @keyframes hb-pulse{70%{box-shadow:0 0 0 22px transparent}100%{box-shadow:0 0 0 0 transparent}}
      .t-l b{font-size:1.05rem}.t-l small{color:#666;font-size:.8rem}
      .t-s{grid-area:s;background:${dark};color:#fff;padding:0}
      .t-s .lst{position:absolute;inset:0;padding:16px 20px;animation:hb-up 14s linear infinite}
      .t-s .lst div{padding:9px 0;border-bottom:1px solid #ffffff1c;font-size:.95rem;display:flex;gap:10px}
      .t-s .lst i{color:${h.accent};font-style:normal}
      .t-s:after{content:'';position:absolute;inset:0;background:linear-gradient(${dark},transparent 25%,transparent 75%,${dark});pointer-events:none}
      @keyframes hb-up{to{transform:translateY(-50%)}}
      .t-c{grid-area:c;background:${h.accent};color:#0a0b0d;display:flex;flex-direction:column;justify-content:space-between;text-decoration:none}
      .t-c b{font-family:${head};font-size:clamp(1.3rem,2vw,1.8rem);line-height:1.05;letter-spacing:-.03em}
      .t-c .ar{align-self:flex-end;width:52px;height:52px;border-radius:50%;background:#0a0b0d;color:#fff;display:grid;place-items:center;transition:transform .3s}
      .t-c:hover .ar{transform:rotate(-45deg)}
      .t-a{position:absolute;right:clamp(16px,2vw,26px);top:clamp(16px,2vw,26px);display:flex;gap:6px;align-items:center;font-size:.76rem;background:#ffffff1f;padding:6px 10px;border-radius:999px}
      .t-a i{width:7px;height:7px;border-radius:50%;background:#4ade80;box-shadow:0 0 8px #4ade80}
      @media (max-width:760px){
        .hb-g{grid-template-columns:1fr 1fr;grid-template-rows:auto;grid-template-areas:'h h' 'p p' 'r l' 's c'}
        .t-h{min-height:52svh}.t-p{min-height:30svh}.t{min-height:150px}
        .t-a{position:static;align-self:flex-start;margin:10px 0 4px}
      }
      @media (prefers-reduced-motion:reduce){html:not(.force-motion) .t-p img,html:not(.force-motion) .t-s .lst{animation:none}}
    </style>
    <section class="hb">
      ${topBar(h, `<div class="hb-nav">${h.logo ? `<img src="${esc(h.logo)}" alt="">` : `<b>${esc(h.name)}</b>`}${h.phone ? `<a href="tel:${esc(h.phone)}">${esc(h.phone)}</a>` : ''}</div>`)}
      <div class="hb-g">
        <div class="t t-h" style="--i:0"><small>${esc(h.place || h.name)}</small><div class="t-a"><i></i>${h.t('Assistant online 24/7', 'Assistant en ligne 24/7')}</div><h1>${esc(h.headline)}</h1>${h.sub ? `<p>${esc(h.sub)}</p>` : '<p></p>'}</div>
        <div class="t t-p" style="--i:1"><img src="${esc(h.image)}" alt=""><span>${ui.pin} ${esc(h.place || h.name)}</span></div>
        ${r ? `<div class="t t-r" style="--i:2"><span class="st">★★★★★</span><b data-count="${r.value.toFixed(1)}">0.0</b><small>${r.count} ${h.t('reviews', 'avis')}${r.source ? ` ${r.source}` : ''}</small></div>`
            // No real rating: never a made-up one; the AI assistant that answers day and night instead
            : `<div class="t t-r" style="--i:2"><span class="st" style="color:#4ade80">● ${h.t('Online', 'En ligne')}</span><b>24/7</b><small>${h.t('Answers in seconds, day and night', 'Répond en quelques secondes, jour et nuit')}</small></div>`}
        <div class="t t-l" style="--i:3"><span class="pin"></span><b>${esc(h.place || '—')}</b><small>${h.t('Local team', 'Équipe locale')}</small></div>
        <div class="t t-s" style="--i:4"><div class="lst">${[0, 1].map(() => h.services.map(s => `<div><i>✦</i>${esc(s.title)}</div>`).join('')).join('')}</div></div>
        <a class="t t-c" href="#contact" style="--i:5"><b>${esc(h.cta)}</b><span class="ar">${ui.arrow}</span></a>
      </div>
    </section>`;
    const root = el.querySelector('.hb');
    requestAnimationFrame(() => root.classList.add('go'));
    // Rating counts up
    const n = el.querySelector('[data-count]') || document.createElement('b'), target = Number(n.dataset.count || 0);
    const t0 = performance.now();
    const count = (t) => { const k = Math.min(1, (t - t0 - 500) / 1400); n.textContent = (Math.max(0, k) ** 0.6 * target).toFixed(1); if (k < 1) requestAnimationFrame(count); };
    requestAnimationFrame(count);
    // Tiles tilt toward the pointer
    const tiles = [...el.querySelectorAll('.t')];
    setTimeout(() => tiles.forEach(t => { t.style.transitionDelay = '0s'; t.style.transitionDuration = '.35s'; }), 1700);
    const tilt = (e) => tiles.forEach(t => { const b = t.getBoundingClientRect(); const dx = (e.clientX - b.left) / b.width - 0.5, dy = (e.clientY - b.top) / b.height - 0.5; const inside = Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5; t.style.transform = inside && !reduced() ? `perspective(800px) rotateY(${dx * 6}deg) rotateX(${-dy * 6}deg) scale(1.01)` : ''; });
    if (S.tilt && !matchMedia('(hover: none)').matches) root.addEventListener('pointermove', tilt);
    root.addEventListener('pointerleave', () => tiles.forEach(t => { t.style.transform = ''; }));
    return { destroy() { } };
}
