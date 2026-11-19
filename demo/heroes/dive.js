/**
 * 3 · The dive — a scroll story. The photo starts as a small framed window under a huge headline; scrolling opens
 * it to the full screen while the headline parts, then the services rise one by one over the photo.
 */
import { esc, font, gsap, prepare, preload, reduced, topBar, ui } from './common.js';

export async function mount(el, h0, opts = {}) {
    const { p: S, h } = await prepare('dive', h0, opts);
    const BG = { light: '#f4f1ec', dark: '#0b0c0f', brand: h.secondary }[S.bg] || '#f4f1ec', FG = S.bg === 'light' ? '#111' : '#fff';
    const head = await font(h.font === 'instrument' || h.font === 'newsreader' ? 'fraunces' : 'unbounded');
    const body = await font('inter');
    await preload(h.image);
    const words = h.headline.split(/\s+/);
    const half = Math.ceil(words.length / 2);
    const svcs = h.services.slice(0, S.services);
    el.innerHTML = `
    <style>
      .hd{position:relative;height:${reduced() ? '100svh' : `${Math.round(S.length * 100)}svh`};background:${BG};color:${FG};font-family:${body}}
      .hd-pin{position:sticky;top:0;height:100svh;overflow:hidden}
      .hd-top{position:absolute;z-index:4;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:18px clamp(16px,4vw,48px);font-size:.82rem}
      .hd-top img{height:30px;max-width:130px;object-fit:contain}
      .hd-top b{font-weight:600}
      .hd-h{position:absolute;z-index:3;left:0;right:0;top:15svh;text-align:center;margin:0;font-family:${head};font-weight:700;font-size:calc(clamp(2.3rem,7.4vw,7rem) * ${h.ts});line-height:.98;letter-spacing:-.045em;padding:0 16px}
      .hd-h div{will-change:transform}
      .hd-win{position:absolute;z-index:2;inset:0;clip-path:inset(var(--t,52%) var(--s,30%) var(--b,9%) var(--s,30%) round var(--r,28px));will-change:clip-path}
      .hd-win img{width:100%;height:100%;object-fit:cover;object-position:${h.pos};transform:scale(var(--z,1.25))}
      .hd-win:after{content:'';position:absolute;inset:0;background:linear-gradient(0deg,#000c,#0003 60%);opacity:var(--dark,0)}
      .hd-svcs{position:absolute;z-index:3;left:0;right:0;bottom:12svh;padding:0 clamp(18px,6vw,80px);color:#fff}
      .hd-svc{position:absolute;left:clamp(18px,6vw,80px);right:clamp(18px,6vw,80px);bottom:0;opacity:0;transform:translateY(40px)}
      .hd-svc small{display:block;font-size:.78rem;letter-spacing:.16em;text-transform:uppercase;color:${h.accent};margin-bottom:10px}
      .hd-svc b{display:block;font-family:${head};font-size:clamp(1.8rem,5vw,4rem);line-height:1;letter-spacing:-.04em;font-weight:700}
      .hd-svc p{max-width:560px;color:#ffffffcc;line-height:1.55;margin:12px 0 0;font-size:clamp(.95rem,1.4vw,1.1rem)}
      .hd-cue{position:absolute;z-index:3;left:50%;bottom:3svh;transform:translateX(-50%);font-size:.75rem;letter-spacing:.2em;text-transform:uppercase;color:${FG}99;display:flex;flex-direction:column;align-items:center;gap:6px}
      .hd-cue i{width:1px;height:28px;background:currentColor;animation:hd-cue 1.6s ease-in-out infinite;transform-origin:top}
      @keyframes hd-cue{0%{transform:scaleY(0)}50%{transform:scaleY(1)}100%{transform:scaleY(0);transform-origin:bottom}}
      .hd-end{position:absolute;z-index:3;left:0;right:0;bottom:12svh;text-align:center;color:#fff;opacity:0}
      .hd-end a{display:inline-flex;align-items:center;gap:10px;padding:17px 28px;border-radius:999px;background:${h.accent};color:#0a0b0d;font-weight:700;text-decoration:none;margin-top:16px}
      .hd-end div{font-size:.9rem;color:#ffffffcc}
      @media (max-width:640px){.hd-h{top:13svh}}
    </style>
    <section class="hd">
      <div class="hd-pin">
        ${topBar(h, `<div class="hd-top">${h.logo ? `<img src="${esc(h.logo)}" alt="">` : `<b>${esc(h.name)}</b>`}<span>${esc(h.place)}</span></div>`)}
        <h1 class="hd-h"><div class="hd-a">${esc(words.slice(0, half).join(' '))}</div><div class="hd-b">${esc(words.slice(half).join(' '))}</div></h1>
        <div class="hd-win"><img src="${esc(h.image)}" alt=""></div>
        <div class="hd-svcs">${svcs.map((s, i) => `<div class="hd-svc"><small>${String(i + 1).padStart(2, '0')} / ${String(svcs.length).padStart(2, '0')}</small><b>${esc(s.title)}</b><p>${esc((s.desc || '').split(/(?<=\.)\s/)[0])}</p></div>`).join('')}</div>
        <div class="hd-end"><div>${h.rating ? ui.rating(h) : esc(h.sub || '')}</div><a href="#contact">${esc(h.cta)} ${ui.arrow}</a></div>
        <div class="hd-cue">${h.t('Scroll', 'Défilez')}<i></i></div>
      </div>
    </section>`;
    const root = el.querySelector('.hd');
    if (reduced()) { const w = el.querySelector('.hd-win'); w.style.cssText = '--t:0%;--s:0%;--b:0%;--r:0px;--dark:.6;--z:1'; el.querySelector('.hd-end').style.opacity = 1; el.querySelector('.hd-h').style.color = '#fff'; return { destroy() { } }; }
    const g = await gsap({ scroll: true });
    // The page itself scrolls (lab: the hero page; site: the window)
    const tl = g.timeline({ scrollTrigger: { trigger: root, start: 'top top', end: 'bottom bottom', scrub: 0.6 } });
    const win = el.querySelector('.hd-win');
    // Start values on the element itself (GSAP tweens custom properties from their current inline value)
    const phone = innerWidth < 640;
    // Starting window: its width setting (% of the screen), under the headline
    const side = `${Math.max(2, (100 - S.window * (phone ? 1.8 : 1)) / 2).toFixed(1)}%`;
    Object.entries({ '--t': phone ? '46%' : '52%', '--s': side, '--b': '9%', '--r': '28px', '--z': 1.25, '--dark': 0 }).forEach(([k, v]) => win.style.setProperty(k, v));
    tl.to(win, { '--t': '0%', '--s': '0%', '--b': '0%', '--r': '0px', '--z': 1, ease: 'power2.inOut', duration: 1 }, 0)
        .to(el.querySelector('.hd-a'), { xPercent: -70, opacity: 0, ease: 'power2.in', duration: 0.8 }, 0.05)
        .to(el.querySelector('.hd-b'), { xPercent: 70, opacity: 0, ease: 'power2.in', duration: 0.8 }, 0.05)
        .to(el.querySelector('.hd-cue'), { opacity: 0, duration: 0.2 }, 0)
        .to(win, { '--dark': 1, duration: 0.4 }, 0.7);
    el.querySelectorAll('.hd-svc').forEach((s, i) => {
        const at = 1.05 + i * 0.55;
        tl.to(s, { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out' }, at);
        if (i < svcs.length - 1) tl.to(s, { opacity: 0, y: -40, duration: 0.2, ease: 'power2.in' }, at + 0.42);
    });
    const last = el.querySelectorAll('.hd-svc');
    tl.to(last[last.length - 1] || {}, { opacity: 0, y: -40, duration: 0.2 }, 1.05 + svcs.length * 0.55)
        .to(el.querySelector('.hd-end'), { opacity: 1, duration: 0.3 }, 1.15 + svcs.length * 0.55)
        .to({}, { duration: 0.3 });
    // Intro: the headline rises in, the window opens slightly
    g.from(el.querySelectorAll('.hd-h div'), { yPercent: 60, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.12 });
    g.from(win, { opacity: 0, y: 60, duration: 1.4, ease: 'expo.out', delay: 0.2 });
    return { destroy() { tl.scrollTrigger?.kill(); tl.kill(); } };
}
