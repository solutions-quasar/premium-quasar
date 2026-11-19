/**
 * Shared tools of the hero sections (demo/heroes/*.js): the demo's data in one simple shape, fonts, libraries,
 * pointer / finger / phone tilt, motion preferences.
 *
 * Each hero module exports mount(el, h, opts) where h = heroData(demo, lang) and returns { destroy() }.
 */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The lab can force full motion (?motion=1) to judge the effects even on a computer set to reduce motion
const FORCE = /[?&]motion=1(&|$)/.test(location.search);
if (FORCE) document.documentElement.classList.add('force-motion');
export const reduced = () => !FORCE && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const touch = () => matchMedia('(hover: none)').matches;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const FONTS = {
    geist: ['Geist', 'family=Geist:wght@400;500;600;700;800'],
    intertight: ['Inter Tight', 'family=Inter+Tight:wght@500;600;700;800'],
    manrope: ['Manrope', 'family=Manrope:wght@400;500;600;700;800'],
    instrument: ['Instrument Serif', 'family=Instrument+Serif:ital@0;1'],
    newsreader: ['Newsreader', 'family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400'],
    bricolage: ['Bricolage Grotesque', 'family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800'],
    outfit: ['Outfit', 'family=Outfit:wght@400;500;600;700;800'],
    spacegrotesk: ['Space Grotesk', 'family=Space+Grotesk:wght@500;600;700'],
    // Display faces used by some heroes
    anton: ['Anton', 'family=Anton'],
    syne: ['Syne', 'family=Syne:wght@600;700;800'],
    fraunces: ['Fraunces', 'family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,600;1,9..144,300'],
    unbounded: ['Unbounded', 'family=Unbounded:wght@500;700;800'],
    inter: ['Inter', 'family=Inter:wght@400;500;600;700']
};
const loaded = new Set();
/** Loads a Google font and returns its CSS family ("'Anton', sans-serif"). Waits for it (max 1.5 s). */
export async function font(key, fallback = 'sans-serif') {
    const f = FONTS[key] || FONTS.inter;
    if (!loaded.has(key)) {
        loaded.add(key);
        document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${f[1]}&display=swap">`);
    }
    const fam = `'${f[0]}', ${fallback}`;
    try { await Promise.race([document.fonts.load(`700 40px '${f[0]}'`), new Promise(r => setTimeout(r, 1500))]); } catch (_) { }
    return fam;
}

const scripts = new Map();
/** Loads a script once (CDN libraries: GSAP…). */
export function script(src) {
    if (!scripts.has(src)) scripts.set(src, new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));
    return scripts.get(src);
}
export async function gsap({ scroll = false } = {}) {
    await script('https://cdnjs.cloudflare.com/ajax/libs/gsap/3.13.0/gsap.min.js');
    if (scroll) { await script('https://cdnjs.cloudflare.com/ajax/libs/gsap/3.13.0/ScrollTrigger.min.js'); window.gsap.registerPlugin(window.ScrollTrigger); }
    return window.gsap;
}

/** Image ready (and decoded) before an entrance animation. */
export function preload(src, { cors = false } = {}) {
    // CORS only for pixels read by WebGL: a plain load shares the browser cache with the page's own <img>
    return new Promise(res => { if (!src) return res(null); const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}

/**
 * Pointer position in -1..1 on both axes, smoothed. Mouse, finger, or the phone's tilt; drifts by itself when
 * nobody moves (so phones and the video renderer still see motion). Returns { x, y, active, stop() }.
 */
export function pointer(el, { idle = 1800, drift = 0.55, ease = 0.08 } = {}) {
    const p = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, active: false, last: 0, stop };
    const set = (cx, cy) => { const r = el.getBoundingClientRect(); p.tx = clamp(((cx - r.left) / r.width) * 2 - 1, -1, 1); p.ty = clamp(((cy - r.top) / r.height) * 2 - 1, -1, 1); p.last = performance.now(); p.active = true; };
    const move = (e) => { const t = e.touches ? e.touches[0] : e; if (t) set(t.clientX, t.clientY); };
    const tilt = (e) => { if (e.gamma == null) return; p.tx = clamp(e.gamma / 25, -1, 1); p.ty = clamp((e.beta - 45) / 25, -1, 1); p.last = performance.now(); };
    el.addEventListener('pointermove', move, { passive: true });
    el.addEventListener('touchmove', move, { passive: true });
    addEventListener('deviceorientation', tilt);
    let raf = 0;
    const loop = (t) => {
        if (t - p.last > idle) { p.active = false; p.tx = Math.sin(t / 2300) * drift; p.ty = Math.cos(t / 3100) * drift * 0.7; }
        p.x = lerp(p.x, p.tx, ease); p.y = lerp(p.y, p.ty, ease);
        raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    function stop() { cancelAnimationFrame(raf); el.removeEventListener('pointermove', move); el.removeEventListener('touchmove', move); removeEventListener('deviceorientation', tilt); }
    return p;
}

/** Splits a text into spans (words, and letters inside words) for letter-by-letter animations. */
export function split(text, { chars = true } = {}) {
    return String(text || '').trim().split(/\s+/).map(w => `<span class="w">${chars ? [...w].map(c => `<span class="c">${esc(c)}</span>`).join('') : esc(w)}</span>`).join(' ');
}

// ---------- The demo's data, in one shape ----------

const REGIONS = /^(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|PR|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]|AB|BC|MB|N[BLST]|NU|ON|PE|QC|SK|YT)$/;
export function placeOf(address) {
    const parts = String(address || '').split(',').map(x => x.trim()).filter(Boolean).filter(x => !/^(usa|us|united states|canada)$/i.test(x));
    for (let i = parts.length - 1; i >= 0; i--) {
        const m = /^(?:(.*?)\s+)?([A-Za-z]{2})\s*(\d{5}(?:-\d{4})?|[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d)?$/.exec(parts[i]);
        if (m && REGIONS.test(m[2].toUpperCase())) {
            let city = m[1] || (i > 0 ? parts[i - 1] : '');
            city = city.replace(/^.*\b(suite|ste\.?|unit|bureau|box)\s*[\w-]+\s+/i, '').replace(/^\d[\w-]*\s+/, '').trim();
            if (/^\d/.test(city) || /\b(st|street|ave|rd|road|blvd|dr|rue|way|hwy)\.?$/i.test(city)) city = '';
            return city ? `${city}, ${m[2].toUpperCase()}` : m[2].toUpperCase();
        }
    }
    return '';
}

const hexOk = (h) => /^#[0-9a-f]{6}$/i.test(h || '');
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const lum = (h) => { const c = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
export const isDark = (h) => hexOk(h) && lum(h) < 0.2;
/** A version of the brand color readable on a dark background. */
export function onDark(h) {
    if (!hexOk(h)) return '#F0C468';
    let [r, g, b] = rgb(h);
    for (let i = 0; i < 8 && lum('#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')) < 0.28; i++) { r = Math.round(r + (255 - r) * .22); g = Math.round(g + (255 - g) * .22); b = Math.round(b + (255 - b) * .22); }
    return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

export function heroData(d, lang = d.lang === 'fr' ? 'fr' : 'en') {
    const fr = lang === 'fr';
    const pick = (o, k) => (fr ? (o?.[`${k}_fr`] || o?.[k]) : (o?.[k] || o?.[`${k}_fr`])) || '';
    const ok = (u) => /^https:\/\/|^\/assets\//.test(u || '');
    const services = (d.services || []).filter(s => s && (s.title || s.title_fr)).map(s => ({ title: pick(s, 'title'), desc: pick(s, 'description'), image: ok(s.image) ? s.image : '' }));
    const images = [...new Set([d.heroImage, d.aboutImage, ...(d.gallery || []), ...services.map(s => s.image)].filter(ok))];
    const g = d.google || (d.presence?.google ? { rating: d.presence.google.rating, count: d.presence.google.reviews } : null);
    const reviews = (d.reviews || []).filter(r => r && r.quote);
    const rating = g && g.rating ? { value: Number(g.rating), count: Number(g.count) || 0, source: 'Google' }
        : reviews.length ? { value: reviews.reduce((n, r) => n + (Number(r.rating) || 5), 0) / reviews.length, count: reviews.length, source: '' } : null;
    const primary = hexOk(d.primaryColor) ? d.primaryColor : '#DFA53A';
    return {
        lang, fr, name: d.clinicName || '', slug: d.slug || '',
        headline: pick(d, 'heroHeadline') || d.clinicName || '', sub: pick(d, 'heroSubhead'), cta: pick(d, 'heroCta') || (fr ? 'Nous joindre' : 'Get in touch'),
        industry: d.industry || '', logo: ok(d.logoUrl) ? d.logoUrl : '', phone: d.phone || '', email: d.email || '',
        place: placeOf(d.address) || placeOf(g?.address || ''), image: images[0] || '', images, services,
        review: reviews[0] ? { quote: pick(reviews[0], 'quote'), author: reviews[0].author || '' } : null,
        rating, primary, accent: onDark(primary), secondary: hexOk(d.secondaryColor) ? d.secondaryColor : '#111318',
        font: d.headingFont || 'geist',
        t: (en, frText) => (fr ? frText : en)
    };
}

/** Small UI pieces reused by several heroes. */
export const ui = {
    stars: (v) => `<span style="letter-spacing:1px">${'★'.repeat(Math.round(v || 5))}</span>`,
    rating: (h) => h.rating ? `${ui.stars(h.rating.value)} ${h.rating.value.toFixed(1)}${h.rating.source ? ` ${h.rating.source}` : ''} · ${h.rating.count} ${h.t(h.rating.count > 1 ? 'reviews' : 'review', 'avis')}` : '',
    arrow: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>'
};

/** A URL inside CSS (style blocks are raw text: no HTML entities, only quotes and backslashes escaped). */
export const cssUrl = (u) => String(u || '').replace(/[\'"\n\r]/g, c => `\${c === '\n' ? 'a ' : c === '\r' ? 'd ' : c}`);

/**
 * A design's settings applied to the demo's data: the photo and accent colour it uses, the rating / subheading shown
 * or not. Returns { p, h } (p = clean settings, h = data for this design). opts.params = the design's settings,
 * opts.embedded = shown inside the demo site (its own header is above: the hero leaves room and has no top bar).
 */
export async function prepare(id, h, opts = {}) {
    const { settings } = await import('./catalog.js');
    const p = settings(id, opts.params || {}, { images: h.images });
    const x = { ...h };
    if (p.image) x.image = p.image;
    if (p.accent) x.accent = onDark(p.accent);
    if (p.showRating === false) x.rating = null;
    if (p.showSub === false) x.sub = '';
    x.ts = (p.titleScale || 100) / 100;
    // Focal point of the photo (kept in view when cropped): 0..1 and as a CSS position
    x.fx = (p.focus?.x ?? 50) / 100; x.fy = (p.focus?.y ?? 50) / 100; x.pos = `${p.focus?.x ?? 50}% ${p.focus?.y ?? 50}%`;
    x.sp = (p.speed || 100) / 100;
    x.embedded = !!opts.embedded;
    return { p, h: x };
}
/** The hero's own top bar (logo + place), only when shown alone (the lab); inside a site, the site header. */
export const topBar = (h, html) => (h.embedded ? '' : html);
