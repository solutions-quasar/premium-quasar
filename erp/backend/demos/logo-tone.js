/**
 * Is a demo's logo light (white / very pale, made for dark backgrounds)? Then the demo site shows it dark on the
 * white menu bar (after scrolling), where it would otherwise be invisible. See /demo/template-loader.js (lg-tone-light).
 *
 * logoTone(url) → 'light' | 'mixed' | 'dark' | 'opaque' (own background: never recoloured) | null (unknown).
 * Reads PNG (no extra library: zlib is enough) and SVG (its fill / stroke colours). JPG = 'opaque'. Others = null.
 * Stored on the demo as logoTone = { url, tone, at } by the Firestore trigger demoLogoTone (erp/backend/index.js),
 * so batch demos, AI demos and logos changed in the ERP all get it.
 */
const zlib = require('zlib');
const dns = require('dns').promises;
const net = require('net');

const MAX_BYTES = 6e6;
const LIGHT = 0.72;   // mean lightness of the logo's visible pixels above which it is "light" (white 1, #ccc .8, gold .66)

const lightness = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
/**
 * light: (almost) all white / pale → shown dark on light bars, as is on photos
 * mixed: clear AND dark parts (a white disc with dark letters…) → its own contrast, never recoloured
 * dark:  dark ink → shown white on photos (Auto colour), as is on light bars
 */
const classify = (lightShare, darkShare) => (lightShare >= 0.8 && darkShare < 0.08 ? 'light' : lightShare >= 0.25 && darkShare >= 0.08 ? 'mixed' : 'dark');

function privateIp(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
    }
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

async function download(url) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) throw new Error('bad protocol');
    const addrs = await dns.lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error('address not allowed');
    const r = await require('axios').get(url, { responseType: 'arraybuffer', timeout: 12000, maxContentLength: MAX_BYTES, maxRedirects: 3, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SolutionsQuasarDemoBot/1.0; +https://solutionsquasar.ca)' } });
    return { buf: Buffer.from(r.data), type: String(r.headers['content-type'] || '').split(';')[0].trim().toLowerCase() };
}

// ---------- PNG ----------
/** RGBA pixels of a PNG (8 / 16 bits, palette 1-8 bits, not interlaced). null when not supported. */
function decodePng(buf) {
    if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
    let pos = 8, w = 0, h = 0, depth = 0, ctype = 0, interlace = 0, palette = null, trns = null;
    const idat = [];
    while (pos + 8 <= buf.length) {
        const len = buf.readUInt32BE(pos), type = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
        if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; interlace = data[12]; }
        else if (type === 'PLTE') palette = data;
        else if (type === 'tRNS') trns = data;
        else if (type === 'IDAT') idat.push(data);
        else if (type === 'IEND') break;
        pos += 12 + len;
    }
    if (!w || !h || w * h > 25e6) return null;
    const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
    if (!ch || (ctype !== 3 && ctype !== 0 && depth < 8)) return null;
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const bitsPP = ch * depth, bpp = Math.max(1, Math.ceil(bitsPP / 8));
    const tGray = trns && ctype === 0 ? trns.readUInt16BE(0) : -1;
    const tRgb = trns && ctype === 2 ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)] : null;
    const hi = depth === 16 ? 8 : 0;
    const px = new Uint8Array(w * h * 4);
    let off = 0;
    /** One (sub-)image of pw x ph pixels from raw[off]: unfiltered, then written at (x0 + x * dx, y0 + y * dy). */
    const pass = (pw, ph, x0, y0, dx, dy) => {
        if (!pw || !ph) return;
        const stride = Math.ceil(pw * bitsPP / 8);
        let prev = Buffer.alloc(stride);
        const sample = (row, i) => {   // i-th sample of the row
            if (depth === 8) return row[i];
            if (depth === 16) return row[i * 2];
            const per = 8 / depth, byte = row[Math.floor(i / per)], shift = 8 - depth * (i % per + 1);
            return (byte >> shift) & ((1 << depth) - 1);
        };
        for (let y = 0; y < ph; y++) {
            const f = raw[off], line = raw.subarray(off + 1, off + 1 + stride), out = Buffer.alloc(stride);
            off += stride + 1;
            for (let x = 0; x < stride; x++) {
                const a = x >= bpp ? out[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
                let v = line[x];
                if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
                else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
                out[x] = v & 255;
            }
            prev = out;
            for (let x = 0; x < pw; x++) {
                const o = ((y0 + y * dy) * w + (x0 + x * dx)) * 4;
                if (ctype === 3) {
                    const k = sample(out, x);
                    px[o] = palette?.[k * 3] ?? 0; px[o + 1] = palette?.[k * 3 + 1] ?? 0; px[o + 2] = palette?.[k * 3 + 2] ?? 0; px[o + 3] = trns && k < trns.length ? trns[k] : 255;
                } else if (ctype === 0) {
                    const s = sample(out, x), v = depth >= 8 ? s : Math.round(s * 255 / ((1 << depth) - 1));
                    px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = s === tGray >> hi ? 0 : 255;
                } else if (ctype === 4) { px[o] = px[o + 1] = px[o + 2] = sample(out, x * 2); px[o + 3] = sample(out, x * 2 + 1); }
                else if (ctype === 2) {
                    const r = sample(out, x * 3), g = sample(out, x * 3 + 1), b = sample(out, x * 3 + 2);
                    px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = tRgb && r === tRgb[0] >> hi && g === tRgb[1] >> hi && b === tRgb[2] >> hi ? 0 : 255;
                } else { px[o] = sample(out, x * 4); px[o + 1] = sample(out, x * 4 + 1); px[o + 2] = sample(out, x * 4 + 2); px[o + 3] = sample(out, x * 4 + 3); }
            }
        }
    };
    if (!interlace) pass(w, h, 0, 0, 1, 1);
    else for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]])
        pass(Math.ceil((w - x0) / dx), Math.ceil((h - y0) / dy), x0, y0, dx, dy);
    return { w, h, px };
}

/** Tone of RGBA pixels: 'opaque' when the edges are mostly solid (own background), else light / dark by the visible pixels. */
function toneOfPixels({ w, h, px }) {
    const step = Math.max(1, Math.floor(Math.max(w, h) / 300));
    let edge = 0, edgeOpaque = 0;
    for (let x = 0; x < w; x += step) for (const y of [0, h - 1]) { edge++; if (px[(y * w + x) * 4 + 3] > 200) edgeOpaque++; }
    for (let y = 0; y < h; y += step) for (const x of [0, w - 1]) { edge++; if (px[(y * w + x) * 4 + 3] > 200) edgeOpaque++; }
    if (edgeOpaque > edge * 0.6) return 'opaque';
    let n = 0, light = 0, dark = 0;
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
        const o = (y * w + x) * 4, a = px[o + 3];
        if (a < 128) continue;
        const L = lightness(px[o], px[o + 1], px[o + 2]); n++;
        if (L > LIGHT) light++; else if (L < 0.35) dark++;
    }
    if (n < 20) return null;
    return classify(light / n, dark / n);
}

// ---------- SVG ----------
const NAMED = { white: '#ffffff', black: '#000000', none: '', transparent: '', ivory: '#fffff0', snow: '#fffafa', whitesmoke: '#f5f5f5', silver: '#c0c0c0', gold: '#ffd700' };
function cssColor(v) {
    v = String(v || '').trim().toLowerCase();
    if (v in NAMED) return NAMED[v];
    let m = v.match(/^#([0-9a-f]{3})$/); if (m) return '#' + m[1].split('').map(c => c + c).join('');
    if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(v)) return v.slice(0, 7);
    m = v.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/); if (m) return '#' + [m[1], m[2], m[3]].map(n => Math.min(255, +n).toString(16).padStart(2, '0')).join('');
    return null;   // url(#gradient), currentColor…: unknown
}
function toneOfSvg(text) {
    const vals = [...text.matchAll(/(?:fill|stroke|stop-color)\s*[:=]\s*["']?([^"';>}]+)/gi)].map(m => m[1].trim());
    // Gradients (fill="url(#g)") are judged by their stop colours; another unknown value (currentColor…) = unknown
    const cols = vals.filter(v => !/^url\(/i.test(v)).map(cssColor);
    if (cols.some(c => c === null)) return null;
    const real = cols.filter(Boolean);
    if (!real.length) return /\bfill\s*=\s*["']?none/i.test(text) ? null : 'dark';   // no colour at all: SVG default is black
    const L = real.map(c => lightness(parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)));
    return classify(L.filter(v => v > LIGHT).length / L.length, L.filter(v => v < 0.35).length / L.length);
}

async function logoTone(url) {
    if (!/^https?:\/\//i.test(url || '')) return null;
    const { buf, type } = await download(url);
    const head = buf.subarray(0, 512).toString('latin1');
    if (buf.readUInt32BE(0) === 0x89504e47) { const im = decodePng(buf); return im ? toneOfPixels(im) : null; }
    if (buf[0] === 0xff && buf[1] === 0xd8) return 'opaque';
    if (/svg/.test(type) || /<svg[\s>]/i.test(head) || /<\?xml/i.test(head) && /<svg/i.test(buf.toString('utf8', 0, 4000))) return toneOfSvg(buf.toString('utf8'));
    return null;
}

/** Firestore trigger body: (re)computes logoTone when the logo URL changed. Never throws. */
async function onDemoWrite(after, ref) {
    const url = after?.logoUrl || '';
    if (!url) return after?.logoTone ? ref.update({ logoTone: null }).catch(() => { }) : null;
    if (after.logoTone?.url === url) return null;
    let tone = null;
    try { tone = await logoTone(url); } catch (e) { console.warn('[Logo tone]', url, e.message); }
    await ref.update({ logoTone: { url, tone, at: new Date().toISOString() } }).catch(e => console.warn('[Logo tone] save:', e.message));
    return tone;
}

module.exports = { logoTone, onDemoWrite, classify, _decodePng: decodePng, _toneOfPixels: toneOfPixels, _toneOfSvg: toneOfSvg };
