/**
 * Custom sections of a demo site: HTML + CSS coded by the AI (ERP › demo assistant), stored on the demo:
 *   customSections: [{ id, name, after, tone, nav: { fr, en }, html, css, texts: { fr: {}, en: {} }, images: { key: url }, hidden }]
 *
 * The code is never trusted. HTML is parsed in an inert document and rebuilt node by node from an allowlist (nothing
 * is re-serialized); CSS is parsed by the browser, every rule is confined to the section, and url()/imports/escapes
 * are dropped. No generated JavaScript: interactions come from data-q="…" below.
 */
const ID = /^[a-z][a-z0-9-]{1,40}$/;
export const ANCHORS = ['hero', 'services', 'about', 'gallery', 'reviews'];
const TAGS = new Set('div p span h2 h3 h4 ul ol li dl dt dd a img figure figcaption blockquote strong em b i small br hr table thead tbody tr th td details summary article header footer time sup sub button'.split(' '));
const SVG_TAGS = new Set('svg g path circle rect line polyline polygon ellipse'.split(' '));
const SVG_ATTRS = new Set('viewBox fill stroke stroke-width stroke-linecap stroke-linejoin d cx cy r rx ry x y x1 y1 x2 y2 points width height opacity transform fill-rule clip-rule'.split(' '));
const DATA = new Set('data-t data-img data-q data-q-tab data-q-panel data-chat data-call'.split(' '));
const Q = new Set(['tabs', 'accordion', 'carousel', 'counter', 'before-after']);
const SVG_NS = 'http://www.w3.org/2000/svg';

export const validSection = (s) => !!s && ID.test(s.id || '') && typeof s.html === 'string' && !!s.html.trim();
const safeImg = (u) => (/^https:\/\//i.test(u || '') || /^\/assets\/[\w./-]+$/i.test(u || '') ? u : '');
const safeHref = (u) => (/^(https:\/\/|tel:[+\d() .-]+$|mailto:[^\s?]+$|#[\w-]+$)/i.test(String(u || '').trim()) ? String(u).trim() : '');

/** Text of a slot in the language shown (the other language when missing). */
const textOf = (s, key, lang) => {
    const has = (l) => (s.texts?.[l] && Object.prototype.hasOwnProperty.call(s.texts[l], key) ? String(s.texts[l][key] ?? '') : '');
    return has(lang) || has(lang === 'fr' ? 'en' : 'fr');
};
export const navLabel = (s, lang) => String(s?.nav?.[lang] || s?.nav?.[lang === 'fr' ? 'en' : 'fr'] || '').slice(0, 30);

// ---------- HTML ----------
function build(node, s, lang, depth = 0) {
    if (depth > 24) return null;
    if (node.nodeType === 3) return document.createTextNode(node.nodeValue);
    if (node.nodeType !== 1) return null;
    const svg = node.namespaceURI === SVG_NS;
    const tag = node.localName.toLowerCase();
    if (!(svg ? SVG_TAGS : TAGS).has(tag)) return null;             // unknown tag: dropped with its content
    const el = svg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    for (const { name, value } of [...node.attributes]) {
        if (name === 'class') el.setAttribute('class', value.slice(0, 300));
        else if (svg) { if (SVG_ATTRS.has(name) && !/url|[<>\\]/i.test(value)) el.setAttribute(name, value); }
        else if (DATA.has(name)) { if (name !== 'data-q' || Q.has(value)) el.setAttribute(name, value); }
        else if (name === 'role' || /^aria-(label|hidden)$/.test(name)) el.setAttribute(name, value);
        else if ((name === 'colspan' || name === 'rowspan') && /^\d{1,2}$/.test(value)) el.setAttribute(name, value);
        else if (name === 'open' && tag === 'details') el.setAttribute('open', '');
        else if (name === 'href' && tag === 'a') { const h = safeHref(value); if (h) el.setAttribute('href', h); }
    }
    if (tag === 'a' && /^https:/i.test(el.getAttribute('href') || '')) { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
    if (tag === 'button') el.type = 'button';
    if (tag === 'img') {
        const key = el.dataset.img || '';
        const src = safeImg(Object.prototype.hasOwnProperty.call(s.images || {}, key) ? s.images[key] : '');
        const alt = textOf(s, `${key}_alt`, lang);
        if (!src) {                                                  // photo to come
            const ph = document.createElement('div');
            ph.className = `${el.getAttribute('class') || ''} cs-ph`;
            ph.setAttribute('role', 'img'); ph.setAttribute('aria-label', alt || (document.documentElement.lang === 'ko' ? '사진 준비 중' : document.documentElement.lang === 'es' ? 'Foto próximamente' : lang === 'fr' ? 'Photo à venir' : 'Photo to come'));
            const ic = document.createElement('span'); ic.className = 'material-icons-round'; ic.textContent = 'add_a_photo'; ic.setAttribute('aria-hidden', 'true');
            const tx = document.createElement('small'); tx.textContent = document.documentElement.lang === 'ko' ? '사진 준비 중' : document.documentElement.lang === 'es' ? 'Foto próximamente' : lang === 'fr' ? 'Photo à venir' : 'Photo to come';
            ph.append(ic, tx);
            return ph;
        }
        el.src = src; el.alt = alt; el.loading = 'lazy'; el.decoding = 'async';
        return el;
    }
    const key = el.dataset?.t;
    if (key && !svg) { el.textContent = textOf(s, key, lang); return el; }
    for (const c of node.childNodes) { const k = build(c, s, lang, depth + 1); if (k) el.appendChild(k); }
    return el;
}

// ---------- CSS ----------
/** Splits on a separator at the top level only (not inside (), [], {} or quotes). */
function split(text, sep) {
    const out = []; let cur = '', depth = 0, quote = '';
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quote) { cur += c; if (c === '\\') cur += text[++i] || ''; else if (c === quote) quote = ''; continue; }
        if (c === '"' || c === '\'') quote = c;
        else if ('([{'.includes(c)) depth++;
        else if (')]}'.includes(c)) depth--;
        if (c === sep && depth === 0) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur);
    return out.map(x => x.trim()).filter(Boolean);
}
// On the section's own box: nothing that could move it over the rest of the page
const ROOT_DENY = /^(position|inset.*|top|right|bottom|left|margin.*|transform|translate|scale|rotate|z-index|contain.*|overflow.*|display|width|height|max-height|animation.*|visibility|opacity|pointer-events|content-visibility)$/;
function decls(css, isRoot, frames) {
    return split(css, ';').map(d => {
        const i = d.indexOf(':');
        const p = d.slice(0, i).trim();
        const val = d.slice(i + 1).trim();
        if (i < 1 || !/^(--[\w-]+|-?[a-z][a-z-]*)$/.test(p)) return '';
        // Custom properties keep their raw text: no escapes or braces (they could hide a url)
        if (/url\s*\(|image-set|\bsrc\s*\(|expression\s*\(|@import|javascript:|[<>]/i.test(val)) return '';
        if (p.startsWith('--') ? /[\\{}]/.test(val) : (/\\/.test(val) && p !== 'content')) return '';
        if (/^(behavior|-moz-binding)$/.test(p)) return '';
        if (p === 'position' && /fixed/i.test(val)) return '';
        if (isRoot && ROOT_DENY.test(p)) return '';
        let v = val;
        if (/^(-webkit-)?animation(-name)?$/.test(p)) for (const [from, to] of frames) v = v.replace(new RegExp(`(^|[\\s,])${from}(?=$|[\\s,!])`, 'g'), `$1${to}`);
        return `${p}:${v}`;
    }).filter(Boolean).join(';');
}
/** ".card" → "#cs-x .card"; ":scope" → the section itself; null when it could reach outside. */
function scopeSelector(sel, root) {
    let rest = sel.trim();
    if (rest.startsWith(':scope')) {
        rest = rest.slice(6);
        if (rest.includes(':scope')) return null;
        if (!rest.trim()) return { sel: root, root: true };
        if (/^::(before|after)$/.test(rest)) return { sel: root + rest, root: false };
        if (/^\s*>\s*/.test(rest)) return { sel: `${root} > ${rest.replace(/^\s*>\s*/, '')}`, root: false };
        if (!/^\s+[^~+]/.test(rest)) return null;
        return { sel: `${root} ${rest.trim()}`, root: false };
    }
    if (rest.includes(':scope') || /^[>~+&]/.test(rest) || /[&{}\\]/.test(rest)) return null;
    return { sel: `${root} ${rest}`, root: false };
}
function rulesOut(rules, root, frames, depth = 0) {
    let out = '';
    for (const r of rules) {
        if (r.selectorText !== undefined && r.style) {
            const parts = split(r.selectorText, ',').map(x => scopeSelector(x, root)).filter(Boolean);
            for (const p of parts) { const b = decls(r.style.cssText, p.root, frames); if (b) out += `${p.sel}{${b}}\n`; }
        } else if (typeof CSSKeyframesRule !== 'undefined' && r instanceof CSSKeyframesRule) {
            const to = frames.get(r.name);
            if (to) out += `@keyframes ${to}{${[...r.cssRules].map(k => `${k.keyText}{${decls(k.style.cssText, false, frames)}}`).join('')}}\n`;
        } else if (r.cssRules && depth < 3 && typeof r.conditionText === 'string' && !/[{}<;\\]/.test(r.conditionText)) {
            const at = r instanceof CSSMediaRule ? '@media' : r instanceof CSSSupportsRule ? '@supports' : (typeof CSSContainerRule !== 'undefined' && r instanceof CSSContainerRule) ? '@container' : '';
            if (at) { const b = rulesOut(r.cssRules, root, frames, depth + 1); if (b) out += `${at} ${r.conditionText}{\n${b}}\n`; }
        }
    }
    return out;
}
export function scopedCss(css, id) {
    try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(String(css || '').slice(0, 20000));
        const frames = new Map([...sheet.cssRules].filter(r => r instanceof CSSKeyframesRule && /^[a-zA-Z][\w-]*$/.test(r.name)).map(r => [r.name, `${id}-${r.name}`]));
        return rulesOut(sheet.cssRules, `#cs-${id}`, frames);
    } catch (e) { console.warn('[Section CSS]', e.message); return null; }
}

// ---------- interactions ----------
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mk = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
const BEHAVIOURS = {
    accordion(el) {
        el.addEventListener('toggle', (e) => { if (e.target.open) el.querySelectorAll('details[open]').forEach(d => { if (d !== e.target && !d.contains(e.target)) d.open = false; }); }, true);
    },
    tabs(el) {
        const tabs = [...el.querySelectorAll('[data-q-tab]')], panels = [...el.querySelectorAll('[data-q-panel]')];
        if (!tabs.length) return;
        const show = (k) => { tabs.forEach(t => { const on = t.dataset.qTab === k; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; }); panels.forEach(p => { p.hidden = p.dataset.qPanel !== k; }); };
        tabs.forEach((t, i) => {
            t.setAttribute('role', 'tab');
            t.addEventListener('click', () => show(t.dataset.qTab));
            t.addEventListener('keydown', (e) => { const n = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (n) { const x = tabs[(i + n + tabs.length) % tabs.length]; show(x.dataset.qTab); x.focus(); } });
        });
        panels.forEach(p => p.setAttribute('role', 'tabpanel'));
        show(tabs[0].dataset.qTab);
    },
    carousel(el, lang) {
        el.classList.add('cs-track');
        el.tabIndex = 0;
        const nav = mk('div', 'cs-arrows');
        [['chevron_left', -1, document.documentElement.lang === 'ko' ? '이전' : document.documentElement.lang === 'es' ? 'Anterior' : lang === 'fr' ? 'Précédent' : 'Previous'], ['chevron_right', 1, document.documentElement.lang === 'ko' ? '다음' : document.documentElement.lang === 'es' ? 'Siguiente' : lang === 'fr' ? 'Suivant' : 'Next']].forEach(([ic, dir, label]) => {
            const b = mk('button', 'cs-arrow'); b.append(mk('span', 'material-icons-round', ic)); b.setAttribute('aria-label', label);
            b.addEventListener('click', () => el.scrollBy({ left: dir * Math.max(240, el.clientWidth * .8), behavior: reduced() ? 'auto' : 'smooth' }));
            nav.append(b);
        });
        el.after(nav);
        const fit = () => { nav.hidden = el.scrollWidth <= el.clientWidth + 4; };
        if ('ResizeObserver' in window) new ResizeObserver(fit).observe(el); else fit();
    },
    counter(el) {
        const m = /^(\D*)(\d[\d\s.,]*)(.*)$/s.exec(el.textContent);
        // Plain whole numbers only: "4.9" or "1,200" would be distorted while counting
        if (!m || /[.,\s]\d/.test(m[2]) || reduced() || !('IntersectionObserver' in window)) return;
        const end = parseInt(m[2], 10), full = el.textContent;
        const io = new IntersectionObserver((es) => {
            if (!es[0].isIntersecting) return;
            io.disconnect();
            const t0 = performance.now();
            const step = (t) => { const k = Math.min(1, (t - t0) / 1200); el.textContent = k < 1 ? `${m[1]}${Math.round(end * (1 - (1 - k) ** 3))}${m[3]}` : full; if (k < 1) requestAnimationFrame(step); };
            requestAnimationFrame(step);
        }, { threshold: .4 });
        io.observe(el);
    },
    'before-after'(el, lang) {
        const pics = [...el.children].slice(0, 2);
        if (pics.length < 2) return;
        el.classList.add('cs-ba');
        pics[1].classList.add('cs-ba-top');
        const r = document.createElement('input');
        r.type = 'range'; r.min = 0; r.max = 100; r.value = 50; r.className = 'cs-ba-range';
        r.setAttribute('aria-label', document.documentElement.lang === 'ko' ? '전후 비교' : document.documentElement.lang === 'es' ? 'Comparar antes y después' : lang === 'fr' ? 'Comparer avant et après' : 'Compare before and after');
        const set = () => el.style.setProperty('--cs-cut', `${r.value}%`);
        r.addEventListener('input', set); set();
        el.append(r);
    }
};

const BASE = `
.cs{position:relative;contain:paint;isolation:isolate}
.cs[hidden],.cs [hidden]{display:none!important}
.cs-dark{background:var(--dark);color:var(--on-dark);--ink:var(--on-dark);--muted:rgba(255,255,255,.68);--line:rgba(255,255,255,.14);--tint:rgba(255,255,255,.06);--accent-ink:var(--on-dark);--bg:var(--dark)}
.cs button{cursor:pointer}
.cs summary{cursor:pointer}
.cs-ph{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:120px;background:var(--tint);color:var(--muted);border:1px dashed var(--line);text-align:center}
.cs-ph .material-icons-round{font-size:30px;opacity:.6}.cs-ph small{font-size:.75rem}
.cs-track{display:flex;overflow-x:auto;scroll-snap-type:x proximity;scrollbar-width:none}
.cs-track::-webkit-scrollbar{display:none}.cs-track>*{flex-shrink:0;scroll-snap-align:start}
.cs-arrows{display:flex;gap:10px;justify-content:flex-end;margin-top:18px}
.cs-arrow{width:46px;height:46px;border-radius:50%;border:1px solid var(--line);background:transparent;color:var(--ink);display:grid;place-items:center}
.cs-ba{position:relative;overflow:hidden}.cs-ba>.cs-ba-top{position:absolute;inset:0;width:100%;height:100%;clip-path:inset(0 0 0 var(--cs-cut,50%))}
.cs-ba::after{content:'';position:absolute;top:0;bottom:0;left:var(--cs-cut,50%);width:3px;margin-left:-1.5px;background:#fff;box-shadow:0 0 12px rgba(0,0,0,.35);pointer-events:none}
.cs-ba-range{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize}
@media (prefers-reduced-motion:reduce){.cs *,.cs *::before,.cs *::after{animation:none!important;transition:none!important}}
`;

/** One section → its <section> element (or null), ready to insert. */
export function sectionElement(s, lang) {
    if (!validSection(s)) return null;
    const css = scopedCss(s.css, s.id);
    if (css === null) return null;
    const el = document.createElement('section');
    el.id = `cs-${s.id}`;
    el.className = `section cs${s.tone === 'tinted' ? ' tinted' : s.tone === 'dark' ? ' cs-dark' : ''}`;
    el.style.setProperty('contain', 'paint', 'important');           // nothing is painted outside the section
    const inert = new DOMParser().parseFromString(String(s.html).slice(0, 30000), 'text/html');
    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    for (const c of inert.body.childNodes) { const k = build(c, s, lang); if (k) wrap.appendChild(k); }
    const style = document.createElement('style');
    style.textContent = css;
    el.append(style, wrap);
    el.querySelectorAll('[data-q]').forEach(x => { try { BEHAVIOURS[x.dataset.q]?.(x, lang); } catch (e) { console.warn('[Section]', e.message); } });
    return el;
}

/** Replaces the <div data-cs-slot="after-…"> placeholders of the page with the sections of the demo. */
export function mountSections(list, lang) {
    if (!document.getElementById('cs-base')) { const st = document.createElement('style'); st.id = 'cs-base'; st.textContent = BASE; document.head.append(st); }
    const slots = new Map([...document.querySelectorAll('[data-cs-slot]')].map(x => [x.dataset.csSlot, x]));
    const seen = new Set();
    for (const s of Array.isArray(list) ? list.slice(0, 8) : []) {
        if (!validSection(s) || s.hidden || seen.has(s.id)) continue;
        seen.add(s.id);
        try {
            const el = sectionElement(s, lang);
            if (el) (slots.get(ANCHORS.includes(s.after) ? s.after : 'about') || slots.get('reviews'))?.before(el);
        } catch (e) { console.error('[Section]', s.id, e); }         // a broken section never breaks the page
    }
    slots.forEach(x => x.remove());
}
