/**
 * 4 · Zero-gravity gallery — the business's photos float in 3D around the headline, some behind it, some in front,
 * each at its own depth: they drift slowly and swing with the finger, the mouse or the phone's tilt (near ones move
 * more: real depth). They fly in from the distance at the start.
 */
import { esc, font, pointer, prepare, preload, reduced, topBar, ui } from './common.js';

// Spots on a loose ring (x, y in % of the screen, z in px; negative = behind the text)
const SPOTS = [[-38, -30, -260], [36, -34, -120], [-44, 18, 80], [40, 26, -340], [-12, -44, -420], [16, 40, 140], [-30, 44, -180], [46, -4, 40], [-48, -6, -520], [8, -40, 60]];

export async function mount(el, h0, opts = {}) {
    const { p: S, h } = await prepare('float', h0, opts);
    const LIGHT = S.bg === 'light';
    const BG = S.bg === 'dark' ? '#050506' : LIGHT ? 'radial-gradient(70% 60% at 50% 50%,#ffffff,#e9e6e0)' : `radial-gradient(70% 60% at 50% 50%,${h.secondary},#050506)`;
    const dep = S.depth / 100, dri = reduced() ? 0 : S.drift / 100;
    const head = await font(h.font === 'instrument' || h.font === 'newsreader' ? 'instrument' : 'bricolage');
    const body = await font('inter');
    const imgs = (h.images.length >= 4 ? h.images : [...h.images, ...h.images, ...h.images]).slice(0, 10);
    await Promise.all(imgs.slice(0, 6).map(preload));
    const phone = innerWidth < 640;
    const PHONE = [[-30, -46, -160], [32, -50, -60], [-32, 50, -120], [30, 54, -200], [2, -60, -420], [-46, 0, -620], [46, 2, -620]];
    const cards = imgs.slice(0, Math.min(S.cards, phone ? 7 : 10)).map((src, i) => ({ src, x: phone ? PHONE[i][0] : SPOTS[i][0], y: phone ? PHONE[i][1] : SPOTS[i][1], z: phone ? PHONE[i][2] : SPOTS[i][2], w: phone ? 34 + (i % 3) * 6 : 15 + (i % 3) * 4, r: (i % 2 ? 1 : -1) * (3 + i % 4), ph: i * 1.7 }));
    el.innerHTML = `
    <style>
      .hf{position:relative;height:100svh;min-height:600px;overflow:hidden;background:${BG};color:${LIGHT ? '#111' : '#fff'};font-family:${body};perspective:1100px}
      .hf-sp{position:absolute;inset:0;transform-style:preserve-3d}
      .hf-c{position:absolute;left:50%;top:50%;transform-style:preserve-3d;will-change:transform}
      .hf-c img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:14px;box-shadow:0 30px 60px -20px #000c;transform:translate(-50%,-50%)}
      .hf-c.far img{filter:saturate(.8) brightness(.75) blur(.5px)}
      .hf-txt{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:0 18px;pointer-events:none;transform:translateZ(0)}
      .hf-txt:before{content:'';position:absolute;left:50%;top:50%;width:min(900px,120vw);height:min(560px,70vh);transform:translate(-50%,-50%);background:radial-gradient(closest-side,${LIGHT ? '#fffc' : '#000b'},transparent);pointer-events:none}
      .hf-txt>div{position:relative}
      .hf-txt>div{pointer-events:auto}
      .hf-eye{display:inline-flex;gap:8px;align-items:center;padding:8px 14px;border-radius:999px;background:#ffffff14;border:1px solid #ffffff26;backdrop-filter:blur(10px);font-size:.8rem;margin-bottom:22px}
      .hf h1{margin:0 auto;font-family:${head};font-weight:${head.includes('Instrument') ? 400 : 800};font-size:calc(clamp(2.7rem,8.5vw,8rem) * ${h.ts});line-height:.92;letter-spacing:-.045em;max-width:12ch;text-shadow:${LIGHT ? 'none' : '0 10px 60px #000'}}
      .hf h1 em{font-style:normal;color:${h.accent}}
      .hf-sub{max-width:520px;margin:20px auto 0;color:${LIGHT ? '#333' : '#ffffffcc'};line-height:1.55;font-size:clamp(1rem,1.5vw,1.15rem);text-shadow:${LIGHT ? 'none' : '0 2px 20px #000'}}
      .hf-cta{display:inline-flex;align-items:center;gap:10px;margin-top:26px;padding:16px 26px;border-radius:999px;background:${LIGHT ? '#111' : '#fff'};color:${LIGHT ? '#fff' : '#000'};font-weight:700;text-decoration:none}
      .hf-top{position:absolute;z-index:5;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:18px clamp(16px,4vw,48px);font-size:.82rem;color:#ffffffbb}
      .hf-top img{height:30px;max-width:130px;object-fit:contain;background:#fff;border-radius:6px;padding:3px 6px}
      .hf-txt h1,.hf-sub,.hf-cta,.hf-eye{opacity:0;transform:translateY(24px);transition:all 1s cubic-bezier(.2,.8,.2,1)}
      .hf.go .hf-txt h1,.hf.go .hf-sub,.hf.go .hf-cta,.hf.go .hf-eye{opacity:1;transform:none}
      .hf.go .hf-txt h1{transition-delay:.5s}.hf.go .hf-sub{transition-delay:.75s}.hf.go .hf-cta{transition-delay:.9s}.hf.go .hf-eye{transition-delay:.35s}
    </style>
    <section class="hf">
      ${topBar(h, `<div class="hf-top">${h.logo ? `<img src="${esc(h.logo)}" alt="">` : `<b>${esc(h.name)}</b>`}<span>${esc(h.place)}</span></div>`)}
      <div class="hf-sp">${cards.map((c, i) => `<div class="hf-c ${c.z < -250 ? 'far' : ''}" data-i="${i}" style="width:${c.w}vw;z-index:${c.z > 0 ? 3 : 1}"><img src="${esc(c.src)}" alt="" loading="eager"></div>`).join('')}</div>
      <div class="hf-txt"><div>
        ${h.rating || h.place ? `<div class="hf-eye">${h.rating ? ui.rating(h) : `${ui.pin} ${esc(h.place)}`}</div>` : ''}
        <h1>${(() => { const w = esc(h.headline).split(' '); const k = Math.max(0, w.length - 1); return w.map((x, i) => i === k ? `<em>${x}</em>` : x).join(' '); })()}</h1>
        ${h.sub ? `<p class="hf-sub">${esc(h.sub)}</p>` : ''}
        <a class="hf-cta" href="#contact">${esc(h.cta)} ${ui.arrow}</a>
      </div></div>
    </section>`;
    const root = el.querySelector('.hf');
    // Cards in front of the text go above it, the others behind: the text sits at depth 0
    const txt = el.querySelector('.hf-txt'); txt.style.zIndex = 2;
    el.querySelectorAll('.hf-c').forEach((n, i) => { n.style.zIndex = cards[i].z > 0 ? 3 : 1; });
    requestAnimationFrame(() => root.classList.add('go'));
    const p = pointer(root, { drift: reduced() ? 0 : 0.5 });
    const nodes = [...el.querySelectorAll('.hf-c')];
    const t0 = performance.now();
    let raf = 0;
    const loop = (t) => {
        const s = (t - t0) / 1000 * h.sp;
        const intro = reduced() ? 1 : Math.min(1, s / 1.8), e = 1 - Math.pow(1 - intro, 4);
        nodes.forEach((n, i) => {
            const c = cards[i];
            const depth = (c.z + 600) / 700 * dep;           // near cards swing more
            const fx = Math.sin(s * 0.35 + c.ph) * 10 * dri, fy = Math.cos(s * 0.3 + c.ph) * 12 * dri;
            const x = c.x / 100 * root.clientWidth + p.x * 70 * depth + fx;
            const y = c.y / 100 * root.clientHeight + p.y * 50 * depth + fy;
            const z = c.z * Math.max(0.15, dep) - (1 - e) * 1600;
            n.style.transform = `translate3d(${x}px,${y}px,${z}px) rotateY(${p.x * 14 * depth}deg) rotateX(${-p.y * 10 * depth}deg) rotateZ(${c.r}deg)`;
            n.style.opacity = String(Math.min(1, e * 1.3));
        });
        raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return { destroy() { cancelAnimationFrame(raf); p.stop(); } };
}
