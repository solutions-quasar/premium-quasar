/**
 * 2 · Liquid photo — the hero photo is rendered in WebGL and ripples like water where the finger or the mouse passes
 * (a trail of waves), with a slow living drift and a light colour split on the wave fronts. Headline blurs in word
 * by word. Without WebGL: the plain photo with a slow zoom.
 */
import { cssUrl, esc, font, prepare, preload, reduced, topBar, ui } from './common.js';

const VS = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
const FS = `precision highp float;
varying vec2 v;uniform sampler2D img;uniform vec2 res,ir;uniform float t,amp,prism,shade,amb;uniform vec2 foc;uniform vec3 trail[16];
vec2 cover(vec2 uv){float ra=res.x/res.y,ri=ir.x/ir.y;vec2 s=ra>ri?vec2(1.,ri/ra):vec2(ra/ri,1.);return (uv-.5)*s+.5+(foc-.5)*(1.-s);}
void main(){
  vec2 uv=v;uv.y=1.-uv.y;
  vec2 asp=vec2(res.x/res.y,1.);
  vec2 d=vec2(0.);float glow=0.;
  for(int i=0;i<16;i++){
    vec3 q=trail[i];if(q.z<=0.)continue;
    float age=t-q.z; if(age>2.4)continue;
    vec2 dv=(uv-q.xy)*asp;float r=length(dv);
    float front=age*.42;
    float w=exp(-pow((r-front)*14.,2.))*(1.-age/2.4);
    d+=normalize(dv+1e-5)*w*.035*amp;glow+=w;
  }
  d+=vec2(sin(uv.y*6.+t*.6),cos(uv.x*5.-t*.5))*.004*amb;
  vec2 c=cover(uv+d);
  float s=.006*prism*clamp(glow,0.,1.);
  vec3 col=vec3(texture2D(img,c+vec2(s,0.)).r,texture2D(img,c).g,texture2D(img,c-vec2(s,0.)).b);
  col*=1.-shade*smoothstep(.15,1.05,uv.y);
  col+=glow*.06;
  gl_FragColor=vec4(col,1.);
}`;

export async function mount(el, h0, opts = {}) {
    const { p: S, h } = await prepare('liquid', h0, opts);
    const C = S.align === 'center';
    const head = await font(h.font === 'geist' ? 'syne' : h.font);
    const body = await font('inter');
    // Its own URL for the texture: a copy cached without CORS (plain <img> or CSS) would block WebGL
    const im = await preload(h.image && `${h.image}${h.image.includes('?') ? '&' : '?'}gl=1`, { cors: true });
    el.innerHTML = `
    <style>
      .hl{position:relative;height:100svh;min-height:560px;overflow:hidden;background:#000;color:#fff;font-family:${body}}
      .hl canvas,.hl .hl-fb{position:absolute;inset:0;width:100%;height:100%}
      .hl .hl-fb{background:url('${cssUrl(h.image)}') ${h.pos}/cover;animation:hl-zoom 20s ease-out both}
      @keyframes hl-zoom{from{transform:scale(1.15)}to{transform:scale(1)}}
      .hl-shade{position:absolute;inset:0;background:linear-gradient(180deg,#0006 0%,transparent 30%,transparent 45%,rgba(0,0,0,${(0.3 + S.shade / 100 * 0.6).toFixed(2)}) 100%);pointer-events:none}
      .hl-in{position:absolute;left:0;right:0;bottom:0;padding:0 clamp(18px,5vw,64px) clamp(28px,7vh,72px);pointer-events:none}
      .hl-in a{pointer-events:auto}
      .hl-eye{display:inline-flex;flex-wrap:wrap;align-items:center;gap:8px 12px;font-size:.78rem;letter-spacing:.16em;text-transform:uppercase;color:#ffffffcc;margin-bottom:18px}
      .hl-eye i{width:28px;height:1px;background:${h.accent}}
      .hl h1{margin:0 ${C ? 'auto' : '0'};font-family:${head};font-weight:700;font-size:calc(clamp(2.6rem,8.2vw,7.4rem) * ${h.ts});line-height:.95;letter-spacing:-.04em;max-width:13ch}
      .hl-in{text-align:${C ? 'center' : 'left'}}.hl-row{justify-content:${C ? 'center' : 'space-between'}!important;flex-direction:${C ? 'column' : 'row'}}
      .hl-sub{${C ? 'margin:0 auto!important;' : ''}}
      .hl h1 span{display:inline-block;filter:blur(18px);opacity:0;transform:translateY(.3em);transition:all 1.1s cubic-bezier(.2,.8,.2,1)}
      .hl.go h1 span{filter:none;opacity:1;transform:none}
      .hl-row{display:flex;flex-wrap:wrap;gap:16px 28px;align-items:center;justify-content:space-between;margin-top:26px;opacity:0;transition:opacity 1s 1.2s}
      .hl.go .hl-row{opacity:1}
      .hl-sub{max-width:520px;margin:0;color:#ffffffd0;font-size:clamp(1rem,1.5vw,1.15rem);line-height:1.55}
      .hl-cta{display:inline-flex;align-items:center;gap:10px;padding:16px 26px;border-radius:999px;background:#fff;color:#000;font-weight:700;text-decoration:none}
      .hl-chip{position:absolute;top:clamp(16px,3vh,28px);right:clamp(16px,4vw,48px);display:flex;align-items:center;gap:8px;padding:9px 14px;border-radius:999px;background:#ffffff1a;border:1px solid #ffffff33;backdrop-filter:blur(12px);font-size:.82rem}
      .hl-logo{position:absolute;top:clamp(16px,3vh,28px);left:clamp(16px,4vw,48px);height:34px;background:#fff;border-radius:8px;padding:4px 8px}
      .hl-hint{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);font-size:.8rem;letter-spacing:.2em;text-transform:uppercase;color:#ffffffaa;transition:opacity .8s;pointer-events:none}
    </style>
    <section class="hl">
      <div class="hl-fb"></div>
      <div class="hl-shade"></div>
      ${topBar(h, h.logo ? `<img class="hl-logo" src="${esc(h.logo)}" alt="">` : '')}
      ${topBar(h, h.rating || h.place ? `<div class="hl-chip">${h.rating ? ui.rating(h) : `${ui.pin} ${esc(h.place)}`}</div>` : '')}
      <div class="hl-hint">${h.t('Touch the photo', 'Touchez la photo')}</div>
      <div class="hl-in">
        <div class="hl-eye"><i></i><span>${esc(h.name)}${h.place ? ` · ${esc(h.place)}` : ''}</span>${h.embedded && h.rating ? `<span style="letter-spacing:0;text-transform:none">${ui.rating(h)}</span>` : ''}</div>
        <h1>${h.headline.split(/\s+/).map((w, i) => `<span style="transition-delay:${0.2 + i * 0.09}s">${esc(w)}</span>`).join(' ')}</h1>
        <div class="hl-row">${h.sub ? `<p class="hl-sub">${esc(h.sub)}</p>` : ''}<a class="hl-cta" href="#contact">${esc(h.cta)} ${ui.arrow}</a></div>
      </div>
    </section>`;
    const root = el.querySelector('.hl');
    requestAnimationFrame(() => root.classList.add('go'));
    const hint = el.querySelector('.hl-hint');
    setTimeout(() => { hint.style.opacity = '0'; }, 3500);

    // WebGL water
    const cv = document.createElement('canvas');
    // Also with 'reduce motion': the water only moves under the finger / mouse then (no drift, no wandering drop)
    const calm = reduced();
    const gl = im && cv.getContext('webgl', { antialias: false, premultipliedAlpha: false });
    if (!gl) return { destroy() { } };
    root.insertBefore(cv, root.querySelector('.hl-shade'));
    el.querySelector('.hl-fb').style.display = 'none';
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    const U = (n) => gl.getUniformLocation(pr, n);
    gl.uniform2f(U('ir'), im.naturalWidth, im.naturalHeight);
    gl.uniform2f(U('foc'), h.fx, h.fy); gl.uniform1f(U('amb'), calm ? 0 : 1); gl.uniform1f(U('amp'), S.strength / 100); gl.uniform1f(U('prism'), S.prism / 100); gl.uniform1f(U('shade'), 0.2 + S.shade / 100 * 0.6);
    const trail = new Float32Array(48); let ti = 0, lastDrop = 0;
    const t0 = performance.now(), now = () => (performance.now() - t0) / 1000 * h.sp;
    const drop = (x, y) => { const t = now(); if (t - lastDrop < 0.05) return; lastDrop = t; trail.set([x, y, t], (ti++ % 16) * 3); };
    const at = (e) => { const r = cv.getBoundingClientRect(); const q = e.touches ? e.touches[0] : e; if (q) { drop((q.clientX - r.left) / r.width, (q.clientY - r.top) / r.height); hint.style.opacity = '0'; } };
    root.addEventListener('pointermove', at, { passive: true }); root.addEventListener('touchmove', at, { passive: true }); root.addEventListener('pointerdown', at);
    const size = () => { const d = Math.min(devicePixelRatio, 1.75); cv.width = root.clientWidth * d; cv.height = root.clientHeight * d; gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U('res'), cv.width, cv.height); };
    size(); addEventListener('resize', size);
    let raf = 0, idle = 0;
    const loop = () => {
        const t = now();
        // Nobody touching: a slow wandering drop keeps the water alive (phones, the video recording)
        if (!calm && t - lastDrop > 1.6 && t - idle > 0.35) { idle = t; drop(0.5 + Math.sin(t * 0.7) * 0.3, 0.42 + Math.cos(t * 0.5) * 0.18); }
        gl.uniform1f(U('t'), t); gl.uniform3fv(U('trail'), trail);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        raf = requestAnimationFrame(loop);
    };
    loop();
    return { destroy() { cancelAnimationFrame(raf); removeEventListener('resize', size); } };
}
