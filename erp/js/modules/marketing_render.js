/**
 * Marketing studio drawing engine (no DOM besides the canvas): memes and motion graphic videos.
 * Pure functions of (spec, time): the preview and the exported video are the same frames.
 *
 *   drawMeme(ctx, spec, { brand, image })          → draws one image (W×H from memeSize(spec))
 *   drawVideo(ctx, spec, t, { brand, image, lang }) → draws the frame at t seconds (W×H from videoSize(spec));
 *                                                   image(path) → a loaded <img> or null (scene backgrounds of voice-over videos)
 *   Voice-over videos (spec.narrated): each scene lasts its voice (audioSec) + VOICE_LEAD before + VOICE_TAIL after,
 *   and the narration is shown as subtitles, timed on the words.
 *   videoDuration(spec)                            → seconds
 */
import { taleSeconds, TALE_VOICE_AT } from './marketing_tale.js?v=1';   // illustrated stories: each shot lasts its sentence

export const FONT_SANS = "'Inter', system-ui, sans-serif";
export const FONT_IMPACT = "'Anton', 'Impact', 'Arial Black', sans-serif";
import { drawArt, ART } from './marketing_art.js?v=4';
export const GOLD = '#dfa53a';

export function memeSize(spec) { return spec?.format === 'portrait' ? { W: 1080, H: 1350 } : { W: 1080, H: 1080 }; }
export function videoSize(spec) {
    if (spec?.format === 'horizontal') return { W: 1920, H: 1080 };
    if (spec?.format === 'square') return { W: 1080, H: 1080 };
    return { W: 1080, H: 1920 };
}
// Facebook / Instagram Reels (and Shorts) cover the top 14 % (header) and the bottom 35 % (caption, title, buttons)
// of a vertical video: text, faces and key elements stay between those lines, 6 % from the sides.
export const SAFE = { top: .14, bottom: .35, side: .06 };
export function safeArea(W, H) {
    if (H <= W) return { x: 0, y: 0, w: W, h: H, top: 0, bottom: H };
    const top = H * SAFE.top, bottom = H * (1 - SAFE.bottom), x = W * SAFE.side;
    return { x, y: top, w: W - x * 2, h: bottom - top, top, bottom };
}
/** Draws the zones a Reel covers (for the preview only, never exported). */
export function drawSafeZones(ctx, W, H) {
    if (H <= W) return;
    const a = safeArea(W, H), u = W / 1080;
    ctx.save();
    ctx.fillStyle = 'rgba(239,68,68,.22)'; ctx.fillRect(0, 0, W, a.top); ctx.fillRect(0, a.bottom, W, H - a.bottom);
    ctx.setLineDash([14 * u, 10 * u]); ctx.strokeStyle = 'rgba(239,68,68,.9)'; ctx.lineWidth = 3 * u;
    ctx.strokeRect(a.x, a.top, a.w, a.h);
    ctx.setLineDash([]); ctx.fillStyle = '#fff'; ctx.font = `700 ${30 * u}px ${FONT_SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Caché par Reels (en-tête)', W / 2, a.top / 2);
    ctx.fillText('Caché par Reels (titre, description, boutons)', W / 2, a.bottom + (H - a.bottom) / 2);
    ctx.restore();
}
export function videoDuration(spec) { return (spec?.scenes || []).reduce((s, x) => s + sceneSeconds(x), 0) || 1; }
export const VOICE_LEAD = .35, VOICE_TAIL = .35;
// Character videos (style 'cartoon', marketing_cartoon.js): each scene is a "beat" with its own choreography.
// min = shortest length, voice = when the spoken line starts, after = what still happens once it is said.
export const BEATS = {
    hook: { min: 1.3, voice: .35, after: .25 }, chaos: { min: 3.8, voice: .7, after: .5 }, fail: { min: 4.4, voice: .5, after: 1.9 },
    rescue: { min: 4, voice: 1.4, after: 1 }, magic: { min: 4, voice: .6, after: .6 }, payoff: { min: 3.6, voice: .6, after: 1.4 },
    talk: { min: 2.4, voice: .35, after: .5 }, realcall: { min: 3, voice: .6, after: .7 }
};
export const voiceAt = (s) => (s?.st ? TALE_VOICE_AT : s?.beat ? (BEATS[s.beat] || BEATS.talk).voice : VOICE_LEAD);
function beatSeconds(s) {
    const b = BEATS[s.beat] || BEATS.talk;
    let d = Math.max(b.min, Math.min(12, Number(s.seconds) || 0));
    const said = Number(s.audioSec) > 0 ? Number(s.audioSec) : s.narration ? String(s.narration).split(/\s+/).length / 2.6 : 0;
    if (said) d = Math.max(d, b.voice + said + b.after);
    if (s.beat === 'realcall' && Number(s.callSec) > 0) d = Math.max(d, b.voice + Number(s.callSec) + b.after);
    return Math.min(s.beat === 'realcall' ? 125 : 40, d);
}
// SMS conversation videos (style 'sms', marketing_sms.js): long enough to read each text; Q's answers show "typing…" first
function smsSeconds(s) {
    const n = String(s.text || '').length, own = Number(s.seconds) || 0;
    if (s.sms === 'intro') return Math.min(6, Math.max(2.2, own));
    if (s.sms === 'end') return Math.min(8, Math.max(3.4, own));
    if (s.sms === 'in') return Math.min(7, Math.max(1.7, .9 + n / 26, own));
    return Math.min(9, Math.max(2.4, 1.4 + n / 22, own));
}
// pixel-art levels (style 'pixel', marketing_pixel.js): each segment has its own choreography, a bit longer when the line is long
function pixelSeconds(s) {
    const n = String(s.title || '').split(/\s+/).filter(Boolean).length, read = 1.4 + n / 2.8;
    if (s.px === 'select') return 4.2;   // the character-select menu
    const base = { start: 3.4, run: 3.4, powerup: 3.2, combo: 4.2, goal: 4.8 }[s.px] || 3.4;
    return Math.min(9, Math.max(base, s.px === 'goal' ? read + 2.2 : read));
}
export const sceneSeconds = (s) => (s?.st ? taleSeconds(s) : s?.px ? pixelSeconds(s) : s?.sms ? smsSeconds(s) : s?.beat ? beatSeconds(s) : Number(s?.audioSec) > 0
    ? Math.min(40, Number(s.audioSec) + VOICE_LEAD + VOICE_TAIL)
    : Math.min(s?.narration ? 30 : 8, Math.max(1.5, Number(s?.seconds) || 3)));
export const isNarrated = (spec) => !!(spec?.narrated || spec?.style === 'cartoon' || spec?.style === 'sms' || spec?.style === 'pixel' || spec?.style === 'tale' || (spec?.scenes || []).some(x => x.narration));

/** Subtitle chunks of a scene: ≤ 7 words, cut at punctuation, timed on the share of characters of the voice. */
export function captionsOf(scene) {
    const text = String(scene?.narration || '').replace(/\s+/g, ' ').trim();
    if (!text) return [];
    const words = text.split(' '), chunks = [];
    let cur = [];
    words.forEach((w, i) => {
        cur.push(w);
        const end = /[.!?;:,]$/.test(w) && cur.length >= 3;
        if (cur.length >= 7 || end || i === words.length - 1) { chunks.push(cur.join(' ')); cur = []; }
    });
    const voice = Number(scene.audioSec) > 0 ? Number(scene.audioSec) : scene.beat ? words.length / 2.6 : sceneSeconds(scene) - VOICE_LEAD - VOICE_TAIL;
    const total = chunks.reduce((n, c) => n + c.length + 6, 0);   // +6: the pause at each cut
    let at = voiceAt(scene);
    return chunks.map(c => { const d = (c.length + 6) / total * voice; const out = { text: c, from: at, to: at + d }; at += d; return out; });
}

// ---------- helpers ----------
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeInOut = (x) => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const easeBack = (x) => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

function hexA(hex, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') || [0, 'dfa53a'];
    const n = parseInt(m[1], 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
function luminance(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') || [0, 'dfa53a'];
    const n = parseInt(m[1], 16);
    const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
}
const onAccent = (hex) => (luminance(hex) > .35 ? '#0b0c0f' : '#ffffff');

export function wrapLines(ctx, text, maxW) {
    const out = [];
    for (const para of String(text || '').split('\n')) {
        const words = para.split(/\s+/).filter(Boolean);
        let line = '';
        for (const w of words) {
            const test = line ? line + ' ' + w : w;
            if (ctx.measureText(test).width <= maxW || !line) line = test;
            else { out.push(line); line = w; }
        }
        if (line) out.push(line);
    }
    return out.length ? out : [''];
}

/** Biggest font size (≤ max) whose wrapped lines fit in maxW × maxH. */
export function fit(ctx, text, { family = FONT_SANS, weight = 800, maxW, maxH, max = 120, min = 20, lh = 1.08, upper = false }) {
    const t = upper ? String(text || '').toUpperCase() : String(text || '');
    for (let size = max; size >= min; size -= 2) {
        ctx.font = `${weight} ${size}px ${family}`;
        const lines = wrapLines(ctx, t, maxW);
        if (lines.length * size * lh <= maxH && lines.every(l => ctx.measureText(l).width <= maxW)) return { size, lines, lh, font: ctx.font };
    }
    ctx.font = `${weight} ${min}px ${family}`;
    return { size: min, lines: wrapLines(ctx, t, maxW), lh, font: ctx.font };
}

function drawLines(ctx, f, x, y, { align = 'center', color = '#fff', stroke = null, strokeW = 0, shadow = null } = {}) {
    ctx.font = f.font; ctx.textAlign = align; ctx.textBaseline = 'top';
    const step = f.size * f.lh;
    f.lines.forEach((l, i) => {
        const yy = y + i * step;
        if (shadow) { ctx.save(); ctx.shadowColor = shadow; ctx.shadowBlur = f.size * .35; ctx.fillStyle = color; ctx.fillText(l, x, yy); ctx.restore(); }
        if (stroke) { ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.strokeStyle = stroke; ctx.lineWidth = strokeW; ctx.strokeText(l, x, yy); }
        ctx.fillStyle = color; ctx.fillText(l, x, yy);
    });
    return f.lines.length * step;
}

function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Quasar star (same drawing as the ERP loader): 8 long + 8 short rays and a core. */
export function drawStar(ctx, cx, cy, r, color = GOLD, rot = 0) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
        const long = i % 2 === 0;
        ctx.save(); ctx.rotate(i * Math.PI / 8);
        ctx.lineWidth = r * (long ? .105 : .07);
        ctx.beginPath(); ctx.moveTo(0, -r * .21); ctx.lineTo(0, -r * (long ? 1 : .63)); ctx.stroke();
        ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, r * .16, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
}

function check(ctx, cx, cy, r, ok, accent) {
    ctx.save();
    ctx.fillStyle = ok ? accent : '#3a3f48';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ok ? onAccent(accent) : '#ff8a80'; ctx.lineWidth = r * .22; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (ok) { ctx.moveTo(cx - r * .42, cy + r * .02); ctx.lineTo(cx - r * .1, cy + r * .34); ctx.lineTo(cx + r * .45, cy - r * .3); }
    else { ctx.moveTo(cx - r * .35, cy - r * .35); ctx.lineTo(cx + r * .35, cy + r * .35); ctx.moveTo(cx + r * .35, cy - r * .35); ctx.lineTo(cx - r * .35, cy + r * .35); }
    ctx.stroke(); ctx.restore();
}

function cover(ctx, img, x, y, w, h) {
    const s = Math.max(w / img.width, h / img.height);
    const iw = img.width * s, ih = img.height * s;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    ctx.restore();
}

function brandBackground(ctx, W, H, accent, t = 0) {
    ctx.fillStyle = '#0b0c0f'; ctx.fillRect(0, 0, W, H);
    const m = Math.max(W, H);
    const g1 = ctx.createRadialGradient(W * (.2 + .06 * Math.sin(t * .5)), H * (.18 + .04 * Math.cos(t * .4)), 0, W * .2, H * .2, m * .75);
    g1.addColorStop(0, hexA(accent, .32)); g1.addColorStop(1, hexA(accent, 0));
    ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);
    const g2 = ctx.createRadialGradient(W * (.85 + .05 * Math.cos(t * .35)), H * (.9 + .03 * Math.sin(t * .45)), 0, W * .85, H * .9, m * .6);
    g2.addColorStop(0, 'rgba(90,110,255,.16)'); g2.addColorStop(1, 'rgba(90,110,255,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
}

function grid(ctx, W, H, t, u) {
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.045)'; ctx.lineWidth = 1.5 * u;
    const step = 90 * u, off = (t * 14 * u) % step;
    for (let x = -step + off; x < W + step; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = -step + off; y < H + step; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.restore();
}

function watermark(ctx, W, H, brand, color = 'rgba(255,255,255,.75)') {
    const u = W / 1080;
    ctx.save(); ctx.font = `600 ${24 * u}px ${FONT_SANS}`; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = color; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 8 * u;
    ctx.fillText(brand?.handle || brand?.name || 'solutionsquasar.ca', W - 28 * u, H - 22 * u);
    ctx.restore();
}

// ---------- memes ----------
export function drawMeme(ctx, spec = {}, { brand = {}, image = null } = {}) {
    const { W, H } = memeSize(spec);
    const accent = brand.accent || GOLD;
    const u = W / 1080, pad = 54 * u;
    ctx.clearRect(0, 0, W, H);
    const tpl = spec.template || 'classic';

    if (tpl === 'classic' || tpl === 'pov') {
        if (image) cover(ctx, image, 0, 0, W, H); else brandBackground(ctx, W, H, accent);
        if (tpl === 'classic') {
            const top = fit(ctx, spec.top, { family: FONT_IMPACT, weight: 400, maxW: W - pad * 2, maxH: H * .27, max: 118 * u, min: 40 * u, lh: 1.04, upper: true });
            drawLines(ctx, top, W / 2, pad * .8, { stroke: '#000', strokeW: top.size * .13 });
            const bot = fit(ctx, spec.bottom, { family: FONT_IMPACT, weight: 400, maxW: W - pad * 2, maxH: H * .27, max: 118 * u, min: 40 * u, lh: 1.04, upper: true });
            drawLines(ctx, bot, W / 2, H - pad * .8 - bot.lines.length * bot.size * bot.lh, { stroke: '#000', strokeW: bot.size * .13 });
        } else {
            const g = ctx.createLinearGradient(0, 0, 0, H * .55);
            g.addColorStop(0, 'rgba(0,0,0,.78)'); g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * .55);
            const top = fit(ctx, spec.top, { weight: 800, maxW: W - pad * 2, maxH: H * .3, max: 74 * u, min: 32 * u, lh: 1.15 });
            drawLines(ctx, top, pad, pad, { align: 'left' });
            if (spec.bottom) {
                const g2 = ctx.createLinearGradient(0, H * .6, 0, H);
                g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,.8)');
                ctx.fillStyle = g2; ctx.fillRect(0, H * .6, W, H * .4);
                const bot = fit(ctx, spec.bottom, { weight: 700, maxW: W - pad * 2, maxH: H * .2, max: 58 * u, min: 28 * u, lh: 1.15 });
                drawLines(ctx, bot, pad, H - pad * 1.5 - bot.lines.length * bot.size * bot.lh, { align: 'left', color: '#fff' });
            }
        }
        watermark(ctx, W, H, brand);
        return;
    }

    if (tpl === 'photo') {
        // an image post: the photo full frame, a short headline on a dark fade at the bottom
        if (image) cover(ctx, image, 0, 0, W, H); else brandBackground(ctx, W, H, accent);
        const head = fit(ctx, spec.top, { weight: 900, maxW: W - pad * 2, maxH: H * .24, max: 86 * u, min: 34 * u, lh: 1.08 });
        const sub = spec.bottom ? fit(ctx, spec.bottom, { weight: 600, maxW: W - pad * 2, maxH: H * .12, max: 40 * u, min: 24 * u, lh: 1.2 }) : null;
        const hH = head.lines.length * head.size * head.lh, sH = sub ? sub.lines.length * sub.size * sub.lh + 18 * u : 0;
        const y = H - pad * 1.7 - hH - sH;
        const g = ctx.createLinearGradient(0, Math.max(0, y - H * .22), 0, H);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.45, 'rgba(0,0,0,.62)'); g.addColorStop(1, 'rgba(0,0,0,.86)');
        ctx.fillStyle = g; ctx.fillRect(0, Math.max(0, y - H * .22), W, H);
        ctx.fillStyle = accent; ctx.fillRect(pad, y - 26 * u, 84 * u, 8 * u);
        drawLines(ctx, head, pad, y, { align: 'left', color: '#fff' });
        if (sub) drawLines(ctx, sub, pad, y + hH + 18 * u, { align: 'left', color: 'rgba(255,255,255,.85)' });
        watermark(ctx, W, H, brand);
        return;
    }

    if (tpl === 'twopanel') {
        ctx.fillStyle = '#f4f1ea'; ctx.fillRect(0, 0, W, H);
        const half = H / 2, colW = W * .36;
        if (image) { cover(ctx, image, 0, 0, colW, H); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, 0, colW, H); }
        else {
            ctx.fillStyle = '#2a2d34'; ctx.fillRect(0, 0, colW, half);
            ctx.fillStyle = accent; ctx.fillRect(0, half, colW, half);
        }
        check(ctx, colW / 2, half / 2, 92 * u, false, accent);
        check(ctx, colW / 2, half + half / 2, 92 * u, true, accent);
        ctx.fillStyle = '#e6e1d6'; ctx.fillRect(colW, half - 2 * u, W - colW, 4 * u);
        const tx = colW + pad, tw = W - colW - pad * 2;
        const l = fit(ctx, spec.left, { weight: 700, maxW: tw, maxH: half - pad * 2, max: 64 * u, min: 26 * u, lh: 1.18 });
        drawLines(ctx, l, tx, (half - l.lines.length * l.size * l.lh) / 2, { align: 'left', color: '#7a7468' });
        const r = fit(ctx, spec.right, { weight: 800, maxW: tw, maxH: half - pad * 2, max: 64 * u, min: 26 * u, lh: 1.18 });
        drawLines(ctx, r, tx, half + (half - r.lines.length * r.size * r.lh) / 2, { align: 'left', color: '#111' });
        watermark(ctx, W, H, brand, 'rgba(0,0,0,.45)');
        return;
    }

    if (tpl === 'expectation') {
        brandBackground(ctx, W, H, accent);
        const head = fit(ctx, spec.top || 'Attente vs réalité', { weight: 800, maxW: W - pad * 2, maxH: H * .16, max: 64 * u, min: 30 * u, lh: 1.1 });
        drawLines(ctx, head, W / 2, pad, { color: '#fff' });
        const y0 = pad * 1.6 + head.lines.length * head.size * head.lh, gap = 26 * u;
        const cw = (W - pad * 2 - gap) / 2, ch = H - y0 - pad * 1.6;
        [['Ce qu\'on imagine', spec.left, false], ['La réalité', spec.right, true]].forEach(([label, body, real], i) => {
            const x = pad + i * (cw + gap);
            ctx.save(); roundRect(ctx, x, y0, cw, ch, 28 * u);
            ctx.fillStyle = real ? '#fff' : 'rgba(255,255,255,.08)'; ctx.fill();
            if (real && image) { ctx.clip(); cover(ctx, image, x, y0 + ch * .45, cw, ch * .55); }
            ctx.restore();
            ctx.save(); roundRect(ctx, x + 22 * u, y0 + 22 * u, cw - 44 * u, 50 * u, 25 * u);
            ctx.fillStyle = real ? accent : 'rgba(255,255,255,.14)'; ctx.fill(); ctx.restore();
            ctx.font = `700 ${24 * u}px ${FONT_SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = real ? onAccent(accent) : '#fff'; ctx.fillText(label, x + cw / 2, y0 + 47 * u);
            const f = fit(ctx, body, { weight: 700, maxW: cw - 56 * u, maxH: (real && image ? ch * .45 : ch) - 130 * u, max: 52 * u, min: 22 * u, lh: 1.2 });
            drawLines(ctx, f, x + cw / 2, y0 + 110 * u, { color: real ? '#111' : 'rgba(255,255,255,.9)' });
        });
        watermark(ctx, W, H, brand);
        return;
    }

    // post: a publication card of the brand's own page
    if (image) { cover(ctx, image, 0, 0, W, H); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, H); }
    else brandBackground(ctx, W, H, accent);
    const cw = W - pad * 2;
    ctx.font = `600 ${50 * u}px ${FONT_SANS}`;
    const body = fit(ctx, spec.top, { weight: 600, maxW: cw - 80 * u, maxH: H * .55, max: 58 * u, min: 26 * u, lh: 1.3 });
    const ch = 140 * u + body.lines.length * body.size * body.lh + 120 * u;
    const cy = (H - ch) / 2;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 50 * u; ctx.shadowOffsetY = 18 * u;
    roundRect(ctx, pad, cy, cw, ch, 34 * u); ctx.fillStyle = '#15171c'; ctx.fill(); ctx.restore();
    ctx.save(); roundRect(ctx, pad, cy, cw, ch, 34 * u); ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 2 * u; ctx.stroke(); ctx.restore();
    const ax = pad + 40 * u + 38 * u, ay = cy + 40 * u + 38 * u;
    ctx.fillStyle = '#0b0c0f'; ctx.beginPath(); ctx.arc(ax, ay, 38 * u, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = hexA(accent, .6); ctx.lineWidth = 2 * u; ctx.stroke();
    drawStar(ctx, ax, ay, 30 * u, accent);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${34 * u}px ${FONT_SANS}`; ctx.fillStyle = '#fff'; ctx.fillText(brand.name || 'Solutions Quasar', ax + 58 * u, ay - 4 * u);
    ctx.font = `500 ${26 * u}px ${FONT_SANS}`; ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillText(brand.handle ? '@' + String(brand.handle).replace(/^@/, '') : 'À l\'instant', ax + 58 * u, ay + 30 * u);
    drawLines(ctx, body, pad + 40 * u, cy + 140 * u, { align: 'left', color: '#f2f2f2' });
    // action row (outline icons, no counters)
    const iy = cy + ch - 60 * u; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 3.5 * u; ctx.lineJoin = 'round';
    let ix = pad + 52 * u;
    // heart
    ctx.beginPath(); ctx.moveTo(ix + 18 * u, iy + 14 * u);
    ctx.bezierCurveTo(ix - 6 * u, iy - 2 * u, ix + 2 * u, iy - 22 * u, ix + 18 * u, iy - 10 * u);
    ctx.bezierCurveTo(ix + 34 * u, iy - 22 * u, ix + 42 * u, iy - 2 * u, ix + 18 * u, iy + 14 * u); ctx.stroke();
    ix += 90 * u; // bubble
    ctx.beginPath(); ctx.arc(ix + 18 * u, iy - 2 * u, 18 * u, Math.PI * .75, Math.PI * 2.55); ctx.lineTo(ix + 2 * u, iy + 18 * u); ctx.closePath(); ctx.stroke();
    ix += 90 * u; // share arrow
    ctx.beginPath(); ctx.moveTo(ix, iy + 14 * u); ctx.lineTo(ix + 36 * u, iy - 2 * u); ctx.lineTo(ix, iy - 18 * u); ctx.lineTo(ix + 6 * u, iy - 2 * u); ctx.closePath(); ctx.stroke();
}

// ---------- motion graphic video ----------
export function sceneAt(spec, t) {
    let start = 0;
    const scenes = spec?.scenes || [];
    for (let i = 0; i < scenes.length; i++) {
        const d = sceneSeconds(scenes[i]);
        if (t < start + d || i === scenes.length - 1) return { i, scene: scenes[i], local: t - start, dur: d, start };
        start += d;
    }
    return { i: -1, scene: null, local: 0, dur: 1, start: 0 };
}

export function drawVideo(ctx, spec = {}, t = 0, { brand = {}, image = null, lang = '' } = {}) {
    const { W, H } = videoSize(spec);
    const accent = spec.accent || brand.accent || GOLD;
    const u = Math.min(W, H) / 1080;
    const vertical = H > W;
    const total = videoDuration(spec);
    brandBackground(ctx, W, H, accent, t);
    const sc0 = sceneAt(spec, t);
    const img = image && sc0.scene?.imagePath ? image(sc0.scene.imagePath) : null;
    if (img) {
        // the scene's illustration: slow push-in, faded in, darkened so the text stays readable
        ctx.save();
        ctx.globalAlpha = clamp(sc0.local / .45);
        const z = 1.04 + .06 * clamp(sc0.local / Math.max(1, sc0.dur));
        ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
        cover(ctx, img, 0, 0, W, H);
        ctx.restore();
        ctx.save(); ctx.globalAlpha = clamp(sc0.local / .45);
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, 'rgba(8,9,12,.55)'); g.addColorStop(.5, 'rgba(8,9,12,.62)'); g.addColorStop(1, 'rgba(8,9,12,.85)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
    }
    grid(ctx, W, H, t, u);
    // big faint star turning in a corner
    ctx.save(); ctx.globalAlpha = .07; drawStar(ctx, W * .92, H * (vertical ? .1 : .14), 260 * u, accent, t * .15); ctx.restore();

    const sc = sceneAt(spec, t);
    if (sc.scene) {
        const last = sc.i === (spec.scenes.length - 1);
        const out = last ? 0 : clamp((sc.local - (sc.dur - .35)) / .35);
        ctx.save();
        ctx.globalAlpha = 1 - out;
        ctx.translate(0, -out * 60 * u);
        const narrated = isNarrated(spec);
        const safe = safeArea(W, H), capRoom = narrated ? 190 * u : 0;
        const box = vertical
            ? { x: Math.max(80 * u, safe.x), y: safe.top + 16 * u, w: W - Math.max(80 * u, safe.x) * 2, h: safe.bottom - capRoom - safe.top - 32 * u }
            : { x: 160 * u, y: H * .16, w: W - 320 * u, h: H * (narrated ? .6 : .68) };
        // the scene's illustration (scene.art): above the text, or on the right in landscape
        let tbox = box;
        if (ART[sc.scene.art]) {
            const small = sc.scene.type === 'bullets' || sc.scene.type === 'compare';
            if (W > H) {
                const aw = box.w * .36;
                drawArt(ctx, sc.scene.art, { x: box.x + box.w - aw, y: box.y, w: aw, h: box.h }, sc.local, accent);
                tbox = { ...box, w: box.w - aw - 40 * u };
            } else {
                const ah = box.h * (small ? .32 : vertical ? .5 : .42);
                drawArt(ctx, sc.scene.art, { x: box.x, y: box.y, w: box.w, h: ah }, sc.local, accent);
                tbox = { ...box, y: box.y + ah + 24 * u, h: box.h - ah - 24 * u };
            }
        }
        SCENES[sc.scene.type]?.(ctx, sc.scene, sc.local, sc.dur, { W, H, u, accent, box: tbox, vertical, brand, lang });
        ctx.restore();
        if (narrated) drawCaption(ctx, sc.scene, sc.local, { W, H, u, accent, vertical });
    }

    // story-style progress segments
    const scenes = spec.scenes || [];
    const segGap = 10 * u, top = 46 * u, side = 50 * u;
    const segW = (W - side * 2 - segGap * (scenes.length - 1)) / Math.max(1, scenes.length);
    let acc = 0;
    scenes.forEach((s, i) => {
        const d = sceneSeconds(s), x = side + i * (segW + segGap);
        const p = clamp((t - acc) / d); acc += d;
        roundRect(ctx, x, top, segW, 7 * u, 4 * u); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fill();
        if (p > 0) { roundRect(ctx, x, top, Math.max(7 * u, segW * p), 7 * u, 4 * u); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fill(); }
    });
    // brand tag
    ctx.save(); ctx.font = `700 ${30 * u}px ${FONT_SANS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    drawStar(ctx, side + 20 * u, top + 60 * u, 20 * u, accent, t * .6);
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(brand.name || 'Solutions Quasar', side + 52 * u, top + 61 * u);
    ctx.restore();
    void total;
}

function drawCaption(ctx, scene, local, { W, H, u, accent, vertical }) {
    const cue = captionsOf(scene).find(c => local >= c.from && local < c.to + .15);
    if (!cue) return;
    const maxW = W - (vertical ? Math.max(120 * u, W * SAFE.side * 2) : 360 * u);
    const f = fit(ctx, cue.text, { weight: 800, maxW: maxW - 56 * u, maxH: 150 * u, max: (vertical ? 54 : 46) * u, min: 30 * u, lh: 1.18 });
    const bh = f.lines.length * f.size * f.lh + 34 * u;
    const bw = Math.min(maxW, Math.max(...f.lines.map(l => { ctx.font = f.font; return ctx.measureText(l).width; })) + 56 * u);
    const y = vertical ? safeArea(W, H).bottom - bh - 14 * u : H * .8;
    const a = clamp((local - cue.from) / .12);
    ctx.save(); ctx.globalAlpha = a;
    roundRect(ctx, (W - bw) / 2, y, bw, bh, 18 * u); ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fill();
    ctx.fillStyle = accent; ctx.fillRect((W - bw) / 2 + 18 * u, y + bh - 7 * u, 46 * u, 4 * u);
    drawLines(ctx, f, W / 2, y + 17 * u, { color: '#fff' });
    ctx.restore();
}

const LABELS = { en: ['BEFORE', 'AFTER'], es: ['ANTES', 'DESPUÉS'] };
const SCENES = {
    hook(ctx, s, local, dur, { u, accent, box }) {
        const f = fit(ctx, s.title, { weight: 900, maxW: box.w, maxH: box.h * .62, max: 150 * u, min: 48 * u, lh: 1.04 });
        const blockH = f.lines.length * f.size * f.lh;
        const subF = s.sub ? fit(ctx, s.sub, { weight: 500, maxW: box.w, maxH: box.h * .2, max: 52 * u, min: 26 * u, lh: 1.25 }) : null;
        const subH = subF ? subF.lines.length * subF.size * subF.lh + 50 * u : 0;
        let y = box.y + (box.h - blockH - subH) / 2;
        ctx.font = f.font; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        let wi = 0;
        f.lines.forEach((line, li) => {
            const words = line.split(' ');
            let x = box.x;
            const yy = y + li * f.size * f.lh;
            words.forEach((w, k) => {
                const p = easeBack((local - .12 - wi * .09) / .45);
                ctx.save(); ctx.globalAlpha *= clamp(p * 1.4);
                ctx.translate(0, (1 - clamp(p)) * 70 * u);
                ctx.fillStyle = li === f.lines.length - 1 && k === words.length - 1 ? accent : '#fff';
                ctx.fillText(w, x, yy); ctx.restore();
                x += ctx.measureText(w + ' ').width; wi++;
            });
        });
        const lineP = easeInOut((local - .25 - wi * .09) / .6);
        ctx.fillStyle = accent; ctx.fillRect(box.x, y + blockH + 18 * u, box.w * .38 * lineP, 12 * u);
        if (subF) {
            ctx.save(); ctx.globalAlpha *= easeOut((local - .6 - wi * .09) / .5);
            drawLines(ctx, subF, box.x, y + blockH + 60 * u, { align: 'left', color: 'rgba(255,255,255,.72)' });
            ctx.restore();
        }
    },
    bullets(ctx, s, local, dur, { u, accent, box }) {
        const items = (s.items || []).filter(Boolean).slice(0, 5);
        const tf = fit(ctx, s.title, { weight: 900, maxW: box.w, maxH: box.h * .3, max: 100 * u, min: 40 * u, lh: 1.05 });
        const th = tf.lines.length * tf.size * tf.lh;
        const rowH = Math.min(150 * u, (box.h - th - 60 * u) / Math.max(1, items.length));
        const total = th + 60 * u + rowH * items.length;
        let y = box.y + (box.h - total) / 2;
        ctx.save(); ctx.globalAlpha *= easeOut(local / .4); ctx.translate(0, (1 - easeOut(local / .4)) * 40 * u);
        drawLines(ctx, tf, box.x, y, { align: 'left' }); ctx.restore();
        y += th + 60 * u;
        items.forEach((it, i) => {
            const p = easeOut((local - .35 - i * .28) / .45);
            const r = rowH * .26;
            ctx.save(); ctx.globalAlpha *= p; ctx.translate((1 - p) * -90 * u, 0);
            check(ctx, box.x + r, y + rowH / 2, r, true, accent);
            const f = fit(ctx, it, { weight: 700, maxW: box.w - r * 2 - 40 * u, maxH: rowH * .9, max: 64 * u, min: 26 * u, lh: 1.12 });
            drawLines(ctx, f, box.x + r * 2 + 36 * u, y + (rowH - f.lines.length * f.size * f.lh) / 2, { align: 'left', color: '#fff' });
            ctx.restore();
            y += rowH;
        });
    },
    stat(ctx, s, local, dur, { u, accent, box }) {
        const m = /^(\D*?)(\d[\d\s.,]*)(.*)$/.exec(String(s.value || '').trim());
        let shown = String(s.value || '');
        if (m) {
            const raw = m[2].replace(/\s/g, ''), decSep = /,\d{1,2}$/.test(raw) ? ',' : '.';
            const num = parseFloat(raw.replace(decSep === ',' ? /\./g : /,/g, '').replace(',', '.'));
            const decimals = (raw.split(decSep)[1] || '').length;
            if (isFinite(num) && !/[/:]/.test(m[3].slice(0, 1))) {
                const v = num * easeOut((local - .15) / 1.1);
                shown = m[1] + v.toFixed(decimals).replace('.', decSep) + m[3];
            }
        }
        const pop = easeBack((local - .05) / .5);
        const vf = fit(ctx, shown, { weight: 900, maxW: box.w, maxH: box.h * .42, max: 300 * u, min: 80 * u, lh: 1 });
        const tf = fit(ctx, s.title, { weight: 800, maxW: box.w, maxH: box.h * .3, max: 76 * u, min: 32 * u, lh: 1.12 });
        const sf = s.sub ? fit(ctx, s.sub, { weight: 500, maxW: box.w, maxH: box.h * .12, max: 38 * u, min: 22 * u, lh: 1.2 }) : null;
        const vh = vf.size, th = tf.lines.length * tf.size * tf.lh, sh = sf ? sf.lines.length * sf.size * sf.lh + 30 * u : 0;
        let y = box.y + (box.h - vh - 50 * u - th - sh) / 2;
        const cx = box.x + box.w / 2;
        ctx.save(); ctx.translate(cx, y + vh / 2); ctx.scale(.6 + .4 * pop, .6 + .4 * pop); ctx.globalAlpha *= clamp(pop * 1.5);
        ctx.font = vf.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = accent;
        ctx.shadowColor = hexA(accent, .55); ctx.shadowBlur = 60 * u; ctx.fillText(shown, 0, 0); ctx.restore();
        y += vh + 50 * u;
        ctx.save(); ctx.globalAlpha *= easeOut((local - .5) / .5);
        drawLines(ctx, tf, cx, y, { color: '#fff' });
        if (sf) drawLines(ctx, sf, cx, y + th + 30 * u, { color: 'rgba(255,255,255,.55)' });
        ctx.restore();
    },
    compare(ctx, s, local, dur, { u, accent, box, vertical, lang }) {
        const [before, after] = [s.items?.[0] || '', s.items?.[1] || ''];
        const head = s.title ? fit(ctx, s.title, { weight: 900, maxW: box.w, maxH: box.h * .18, max: 84 * u, min: 36 * u, lh: 1.05 }) : null;
        const hh = head ? head.lines.length * head.size * head.lh + 50 * u : 0;
        if (head) { ctx.save(); ctx.globalAlpha *= easeOut(local / .4); drawLines(ctx, head, box.x, box.y, { align: 'left' }); ctx.restore(); }
        const gap = 34 * u, area = { x: box.x, y: box.y + hh, w: box.w, h: box.h - hh };
        const cards = vertical
            ? [{ x: area.x, y: area.y, w: area.w, h: (area.h - gap) / 2 }, { x: area.x, y: area.y + (area.h + gap) / 2, w: area.w, h: (area.h - gap) / 2 }]
            : [{ x: area.x, y: area.y, w: (area.w - gap) / 2, h: area.h }, { x: area.x + (area.w + gap) / 2, y: area.y, w: (area.w - gap) / 2, h: area.h }];
        [[before, false, LABELS[lang]?.[0] || 'AVANT', .15], [after, true, LABELS[lang]?.[1] || 'APRÈS', .9]].forEach(([txt, ok, label, delay], i) => {
            const c = cards[i], p = easeBack((local - delay) / .5);
            ctx.save(); ctx.globalAlpha *= clamp(p * 1.5);
            ctx.translate(c.x + c.w / 2, c.y + c.h / 2); ctx.scale(.85 + .15 * p, .85 + .15 * p); ctx.translate(-(c.x + c.w / 2), -(c.y + c.h / 2));
            roundRect(ctx, c.x, c.y, c.w, c.h, 36 * u); ctx.fillStyle = ok ? accent : 'rgba(255,255,255,.07)'; ctx.fill();
            if (!ok) { ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2 * u; ctx.stroke(); }
            const ink = ok ? onAccent(accent) : 'rgba(255,255,255,.62)';
            ctx.font = `800 ${30 * u}px ${FONT_SANS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = ink;
            ctx.fillText(label, c.x + 44 * u, c.y + 40 * u);
            const f = fit(ctx, txt, { weight: ok ? 900 : 700, maxW: c.w - 88 * u, maxH: c.h - 150 * u, max: 80 * u, min: 28 * u, lh: 1.1 });
            drawLines(ctx, f, c.x + 44 * u, c.y + 100 * u + (c.h - 140 * u - f.lines.length * f.size * f.lh) / 2, { align: 'left', color: ok ? ink : 'rgba(255,255,255,.78)' });
            if (!ok) { // strike-through once the "after" card lands
                const sp = easeInOut((local - .7) / .4);
                ctx.strokeStyle = '#ff6b6b'; ctx.lineWidth = 8 * u; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(c.x + 40 * u, c.y + c.h * .62); ctx.lineTo(c.x + 40 * u + (c.w - 80 * u) * sp, c.y + c.h * .62 - 20 * u * sp); ctx.stroke();
            }
            ctx.restore();
        });
    },
    quote(ctx, s, local, dur, { u, accent, box }) {
        const full = String(s.title || '');
        const n = Math.floor(full.length * clamp((local - .2) / Math.max(.8, Math.min(dur * .55, full.length * .035))));
        const f = fit(ctx, full, { weight: 800, maxW: box.w, maxH: box.h * .6, max: 92 * u, min: 34 * u, lh: 1.18 });
        const blockH = f.lines.length * f.size * f.lh;
        let y = box.y + (box.h - blockH) / 2;
        ctx.save(); ctx.globalAlpha *= easeOut(local / .4);
        ctx.font = `900 ${260 * u}px Georgia, serif`; ctx.fillStyle = accent; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('“', box.x - 10 * u, y - 210 * u); ctx.restore();
        // typed text: draw each line up to n characters
        let left = n;
        ctx.font = f.font; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = '#fff';
        f.lines.forEach((l, i) => {
            if (left <= 0) return;
            ctx.fillText(l.slice(0, left), box.x, y + i * f.size * f.lh);
            left -= l.length + 1;
        });
        if (n < full.length && Math.floor(local * 3) % 2 === 0) {
            ctx.fillStyle = accent; ctx.fillRect(box.x, y + blockH + 10 * u, 40 * u, 8 * u);
        }
        if (s.sub) {
            ctx.save(); ctx.globalAlpha *= easeOut((local - dur * .6) / .5);
            ctx.font = `600 ${38 * u}px ${FONT_SANS}`; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
            ctx.fillText('— ' + s.sub, box.x, y + blockH + 50 * u); ctx.restore();
        }
    },
    cta(ctx, s, local, dur, { u, accent, box, brand }) {
        const cx = box.x + box.w / 2;
        const sp = easeBack(local / .7);
        const starR = 120 * u * (.4 + .6 * sp) * (1 + .04 * Math.sin(local * 4));
        const tf = fit(ctx, s.title, { weight: 900, maxW: box.w, maxH: box.h * .34, max: 110 * u, min: 40 * u, lh: 1.05 });
        const th = tf.lines.length * tf.size * tf.lh;
        const pill = s.sub || brand.site || 'solutionsquasar.ca';
        ctx.font = `800 ${46 * u}px ${FONT_SANS}`;
        const pw = Math.min(box.w, ctx.measureText(pill).width + 110 * u), ph = 104 * u;
        const total = starR * 2 + 60 * u + th + 70 * u + ph;
        let y = box.y + (box.h - total) / 2;
        ctx.save(); ctx.globalAlpha *= clamp(sp * 1.5);
        const glow = ctx.createRadialGradient(cx, y + starR, 0, cx, y + starR, starR * 2.2);
        glow.addColorStop(0, hexA(accent, .35)); glow.addColorStop(1, hexA(accent, 0));
        ctx.fillStyle = glow; ctx.fillRect(cx - starR * 2.2, y + starR - starR * 2.2, starR * 4.4, starR * 4.4);
        drawStar(ctx, cx, y + starR, starR, accent, local * .8);
        ctx.restore();
        y += starR * 2 + 60 * u;
        ctx.save(); ctx.globalAlpha *= easeOut((local - .3) / .5); ctx.translate(0, (1 - easeOut((local - .3) / .5)) * 40 * u);
        drawLines(ctx, tf, cx, y, { color: '#fff' }); ctx.restore();
        y += th + 70 * u;
        const pp = easeBack((local - .7) / .5), pulse = 1 + .035 * Math.sin(local * 5) * clamp(local - 1.2);
        ctx.save(); ctx.globalAlpha *= clamp(pp * 1.5); ctx.translate(cx, y + ph / 2); ctx.scale(pp * pulse, pp * pulse);
        roundRect(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2); ctx.fillStyle = accent;
        ctx.shadowColor = hexA(accent, .6); ctx.shadowBlur = 40 * u; ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = onAccent(accent); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${46 * u}px ${FONT_SANS}`;
        ctx.fillText(pill, 0, 2 * u, pw - 60 * u); ctx.restore();
    }
};
