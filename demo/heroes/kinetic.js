/**
 * 1 · Kinetic type — a giant headline whose letters rise one by one; the photo lives INSIDE the letters and moves
 * with the finger, the mouse or the phone's tilt. Then the subhead, the button and a band of services.
 */
import { cssUrl, esc, font, pointer, prepare, preload, reduced, topBar, ui } from './common.js';

export async function mount(el, h0, opts = {}) {
    const { p: S, h } = await prepare('kinetic', h0, opts);
    const display = await font(S.font);
    const BG = { dark: '#07080a', brand: h.secondary, light: '#f2efe9' }[S.bg] || '#07080a', LIGHT = S.bg === 'light';
    const FG = LIGHT ? '#111' : '#fff', DIM = LIGHT ? '#000000aa' : '#ffffffcc', sp = h.sp;
    const body = await font(h.font === 'instrument' ? 'inter' : h.font);
    const im = await preload(h.image);
    const words = h.headline.toUpperCase().split(/\s+/);
    // Lines: as many as give the biggest letters for this screen (wide screens: fewer, longer lines)
    const W0 = el.clientWidth || innerWidth, H0 = Math.max(innerHeight, 560) - 300;
    const group = (n) => { const out = []; const per = words.join(' ').length / n; let cur = []; for (const w of words) { if (cur.length && (cur.join(' ') + ' ' + w).length > per * 1.15 && out.length < n - 1) { out.push(cur.join(' ')); cur = []; } cur.push(w); } out.push(cur.join(' ')); return out; };
    let lines = [words.join(' ')], best = 0;
    for (let n = 1; n <= Math.min(5, words.length); n++) { const g = group(n), wide = Math.max(...g.map(x => x.length)); const size = Math.min(W0 * 0.92 / (wide * 0.47), H0 / (g.length * 0.88)); if (size > best * 1.04) { best = size; lines = g; } }
    el.innerHTML = `
    <style>
      .hk{position:relative;min-height:100svh;background:${BG};color:${FG};overflow:hidden;display:flex;flex-direction:column;justify-content:center;padding-top:76px;box-sizing:border-box;font-family:${body};isolation:isolate}
      .hk:before{content:'';position:absolute;inset:0;background:radial-gradient(60% 50% at 70% 20%,${h.accent}33,transparent 70%);z-index:-1}
      .hk-top{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:20px clamp(16px,4vw,48px);font-size:.82rem;letter-spacing:.14em;text-transform:uppercase;color:#ffffffaa}
      .hk-top img{height:30px;max-width:130px;object-fit:contain;background:#fff;border-radius:6px;padding:3px 6px}
      .hk-h{margin:0;padding:0 clamp(12px,3vw,40px);font-family:${display};font-weight:${S.font === 'anton' ? 400 : S.font === 'fraunces' ? 600 : 800};line-height:${S.font === 'anton' ? .86 : .95};letter-spacing:-.01em;text-transform:uppercase}
      .hk-h .w{display:block;width:max-content;max-width:100%;white-space:nowrap;overflow:hidden;padding-bottom:.04em}
      /* Each letter shows its own piece of one big photo (positions computed in JS), so the photo reads as one */
      .hk-h .c{display:inline-block;background-image:url('${cssUrl(h.image)}');background-size:var(--bw) var(--bh);background-position:calc(var(--px,0px) - var(--ox,0px)) calc(var(--py,0px) - var(--oy,0px));-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;transform:translateY(105%) rotate(8deg);transform-origin:0 100%}
      .hk-h .sp{display:inline-block;width:.22em}
      .hk-h.measure .c{transform:none!important;animation:none!important}
      .hk.go .hk-h .c{animation:hk-rise ${(0.9 / sp).toFixed(2)}s cubic-bezier(.2,.8,.2,1) forwards;animation-delay:calc(var(--i) * ${Math.round(28 / sp)}ms + .15s)}
      @keyframes hk-rise{to{transform:none}}
      .hk-foot{display:flex;flex-wrap:wrap;gap:18px 32px;align-items:flex-end;justify-content:space-between;padding:26px clamp(16px,4vw,48px) 0;opacity:0;transform:translateY(20px);transition:all .9s cubic-bezier(.2,.8,.2,1) ${(1.1 / sp).toFixed(2)}s}
      .hk.go .hk-foot{opacity:1;transform:none}
      .hk-sub{max-width:520px;font-size:clamp(1rem,1.6vw,1.2rem);line-height:1.55;color:${DIM};margin:0}
      .hk-cta{display:inline-flex;align-items:center;gap:10px;background:${h.accent};color:#0a0b0d;font-weight:700;padding:16px 26px;border-radius:999px;text-decoration:none;font-size:1rem;box-shadow:0 18px 50px -18px ${h.accent}}
      .hk-meta{display:flex;gap:16px;flex-wrap:wrap;font-size:.86rem;color:${DIM};margin-top:10px}
      .hk-band{margin-top:clamp(28px,6vh,60px);border-top:1px solid ${FG}1f;border-bottom:1px solid ${FG}1f;overflow:hidden;white-space:nowrap;opacity:0;transition:opacity 1s 1.5s}
      .hk.go .hk-band{opacity:1}
      .hk-band div{display:inline-block;padding:14px 0;animation:hk-band ${Math.round(38 / sp)}s linear infinite;font-size:clamp(.95rem,1.6vw,1.15rem);color:${DIM}}
      .hk-band span{margin:0 26px}.hk-band b{color:${h.accent};font-weight:400}
      @keyframes hk-band{to{transform:translateX(-50%)}}
      @media (prefers-reduced-motion:reduce){html:not(.force-motion) .hk .hk-h .c{transform:none;animation:none}html:not(.force-motion) .hk-band div{animation:none}}
    </style>
    <section class="hk">
      ${topBar(h, `<div class="hk-top">${h.logo ? `<img src="${esc(h.logo)}" alt="">` : `<span>${esc(h.name)}</span>`}<span>${esc(h.place)}</span></div>`)}
      <h1 class="hk-h" aria-label="${esc(h.headline)}">${lines.map(w => `<span class="w">${[...w].map(c => c === ' ' ? '<span class="sp"> </span>' : `<span class="c">${esc(c)}</span>`).join('')}</span>`).join('')}</h1>
      <div class="hk-foot">
        <div>${h.sub ? `<p class="hk-sub">${esc(h.sub)}</p>` : ''}<div class="hk-meta">${h.rating ? `<span>${ui.rating(h)}</span>` : ''}${h.place ? `<span>${ui.pin} ${esc(h.place)}</span>` : ''}</div></div>
        <a class="hk-cta" href="#contact">${esc(h.cta)} ${ui.arrow}</a>
      </div>
      ${S.band ? `<div class="hk-band"><div>${[0, 1].map(() => h.services.map(s => `<span>${esc(s.title)}</span><b>✦</b>`).join('')).join('')}</div></div>` : ''}
    </section>`;
    const root = el.querySelector('.hk'), title = el.querySelector('.hk-h');
    let i = 0; title.querySelectorAll('.c').forEach(c => c.style.setProperty('--i', i++));
    // Each line as wide as the screen allows: the longest word fills ~94% of the width
    const fit = () => {
        const w = root.clientWidth * 0.94, rows = [...title.querySelectorAll('.w')];
        title.style.fontSize = '100px';
        const widest = Math.max(...rows.map(r => r.scrollWidth));
        // Headline size setting: smaller, or bigger up to the full width
        const byWidth = 100 * w / widest, byHeight = (Math.max(innerHeight, 560) - 330) / rows.length / 0.88 * h.ts;
        const size = Math.min(byWidth, byHeight) * Math.min(1, h.ts);
        title.style.fontSize = `${Math.max(28, size)}px`;
    };
    // Photo pieces: the image covers the whole hero (a bit larger, to move), each letter shows the part under it
    const place = () => {
        const W = root.clientWidth, H = root.clientHeight, iw = im?.naturalWidth || 1600, ih = im?.naturalHeight || 1000;
        const k = Math.max(W / iw, H / ih) * (1 + 0.18 * Math.max(0.3, S.parallax / 100));
        root.style.setProperty('--bw', `${iw * k}px`); root.style.setProperty('--bh', `${ih * k}px`);
        root.dataset.mx = (iw * k - W) / 2; root.dataset.my = (ih * k - H) / 2;
        root.dataset.bx = -(iw * k - W) * h.fx; root.dataset.by = -(ih * k - H) * h.fy;
        title.classList.add('measure');
        const rb = root.getBoundingClientRect();
        title.querySelectorAll('.c').forEach(c => { const r = c.getBoundingClientRect(); c.style.setProperty('--ox', `${r.left - rb.left}px`); c.style.setProperty('--oy', `${r.top - rb.top}px`); });
        title.classList.remove('measure');
    };
    fit(); place();
    const onResize = () => { fit(); place(); };
    addEventListener('resize', onResize);
    root.style.setProperty('--px', `${+root.dataset.bx}px`); root.style.setProperty('--py', `${+root.dataset.by}px`);
    requestAnimationFrame(() => root.classList.add('go'));
    // The photo inside the letters follows the finger / mouse / tilt
    const p = pointer(root, { drift: reduced() ? 0 : 0.7 });
    let raf = 0;
    const amp = Math.min(1, 0.9 * S.parallax / 100);
    if (amp > 0) {
        const cl = (v, m) => Math.min(0, Math.max(-2 * m, v));
        const loop = () => { const mx = +root.dataset.mx, my = +root.dataset.my; root.style.setProperty('--px', `${cl(+root.dataset.bx + p.x * mx * amp, mx)}px`); root.style.setProperty('--py', `${cl(+root.dataset.by + p.y * my * amp, my)}px`); raf = requestAnimationFrame(loop); };
        loop();
    }
    return { destroy() { cancelAnimationFrame(raf); p.stop(); removeEventListener('resize', onResize); } };
}
