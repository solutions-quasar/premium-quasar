/**
 * Renders a demo presentation video (screen-share style), manual request only.
 *
 * 1. Narration per scene (script from video-script.js) with Telnyx TTS (voice of the demo's AI receptionist: Katie).
 * 2. Each scene is recorded in headless Chromium for exactly the length of its narration (+ short pauses):
 *    CDP screencast frames → ffmpeg at a constant 30 fps (the last frame is repeated while the page is still).
 * 3. Scenes are concatenated, the narration track is laid on top → MP4 (H.264 + AAC).
 *
 * Scenes: intro (card) · today (a customer on their current website) · site (the same visit on the demo) · agent (live chat) ·
 *         erp (the demo ERP) · compare (card: today vs with Quasar) · cta (card)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');

const FPS = 30;
const W = 1920, H = 1080;
// Formats: vertical (phone, the default: prospects open the video on their phone) or horizontal.
// Vertical shows the pages the way a phone shows them: 390×693 CSS px at ×2.77 = 1080×1920.
// Title cards are laid out straight at 1080×1920 (deviceScaleFactor 1).
const FORMATS = {
    vertical: { name: 'vertical', W: 1080, H: 1920, vw: 390, vh: 693, dsf: 1080 / 390, mobile: true },
    horizontal: { name: 'horizontal', W, H, vw: W, vh: H, dsf: 1, mobile: false }
};
const formatOf = (f) => FORMATS[f === 'horizontal' ? 'horizontal' : 'vertical'];
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const VOICE = process.env.DEMO_VIDEO_VOICE || 'Telnyx.Ultra.f786b574-daa5-4673-aa0c-cbe3e8534c02';   // Katie – Friendly Fixer
const PUBLIC_SITE = process.env.DEMO_PUBLIC_SITE || 'https://solutionsquasar.ca';
const LEAD_IN = 0.5, TAIL = 0.8;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function run(args, { input } = {}) {
    return new Promise((resolve, reject) => {
        const p = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
        let err = '';
        p.stderr.on('data', d => { err += d; if (err.length > 20000) err = err.slice(-10000); });
        p.on('close', code => (code === 0 ? resolve(err) : reject(new Error(`ffmpeg ${code}: ${err.slice(-600)}`))));
        if (input) p.stdin.end(input); else p.stdin.end();
    });
}
async function durationOf(file) {
    const out = await run(['-i', file, '-f', 'null', '-']).catch(e => e.message);
    const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(out);
    return m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 0;
}

// ---------- narration ----------
async function tts(text, file, voice = VOICE) {
    let last;
    for (let i = 0; i < 4; i++) {
        try {
            const r = await fetch('https://api.telnyx.com/v2/text-to-speech/speech', {
                method: 'POST', headers: { Authorization: `Bearer ${process.env.TELNYX_API_KEY}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ text, voice, language: 'en-US' })
            });
            if (!r.ok) throw new Error(`TTS ${r.status}: ${(await r.text()).slice(0, 200)}`);
            fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
            require('./cost').addTts(String(text || '').length);   // counted in the video's cost
            return;
        } catch (e) { last = e; await sleep(800 * (i + 1)); }
    }
    throw last;
}

// ---------- browser ----------
async function launch() {
    const { chromium } = require('playwright-core');
    const local = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
    if (local && !process.env.K_SERVICE) return chromium.launch({ executablePath: local, headless: true, args: ['--hide-scrollbars', '--force-color-profile=srgb'] });
    const sc = require('@sparticuz/chromium');
    return chromium.launch({ executablePath: await sc.executablePath(), headless: true, args: [...sc.args, '--hide-scrollbars', '--force-color-profile=srgb'] });
}

// Records `seconds` of the page while `actions(t)` runs; returns when the file is written
async function record(page, file, seconds, actions, F = FORMATS.horizontal) {
    const cdp = await page.context().newCDPSession(page);
    const ff = spawn(ffmpegPath, ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-vf', `scale=${F.W}:${F.H}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-r', String(FPS), file], { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffErr = ''; ff.stderr.on('data', d => { ffErr = (ffErr + d).slice(-4000); });
    const done = new Promise((res, rej) => ff.on('close', c => (c === 0 ? res() : rej(new Error('ffmpeg record: ' + ffErr.slice(-400))))));
    let last = null;
    cdp.on('Page.screencastFrame', (f) => { last = Buffer.from(f.data, 'base64'); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => { }); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: F.W, maxHeight: F.H, everyNthFrame: 1 });
    // A still page sends no frame: force one
    for (let i = 0; i < 40 && !last; i++) { await page.evaluate(() => { document.body.style.outline = document.body.style.outline ? '' : '0 solid transparent'; }); await sleep(50); }
    const total = Math.round(seconds * FPS);
    let written = 0;
    const t0 = Date.now();
    const pump = setInterval(() => {
        const due = Math.min(total, Math.floor((Date.now() - t0) / 1000 * FPS));
        while (written < due && last) { ff.stdin.write(last); written++; }
    }, 10);
    const act = Promise.resolve(actions ? actions(seconds * 1000) : null).catch(e => console.warn('[video] scene action:', e.message));
    while (written < total) await sleep(20);
    clearInterval(pump);
    ff.stdin.end();
    await cdp.send('Page.stopScreencast').catch(() => { });
    await Promise.race([act, sleep(500)]);
    await done;
}

/**
 * Frame-by-frame recording for scenes that scroll (their current site, the new demo site).
 * A full-page repaint at 1920×1080 without a GPU is too slow for real time (measured: 5–12 real frames per second
 * while scrolling, the rest duplicates → jerky video). Here the page runs on a virtual clock: for each of the 30
 * frames of a second, time moves forward by exactly 1/30 s (timers, requestAnimationFrame, CSS animations and
 * transitions), then the frame is captured. Slower to render, perfectly regular to watch.
 */
function installVirtualClock() {
    if (window.__qv) return;
    const base = performance.now(), dateBase = Date.now();
    let now = 0, nextId = 1e6, rid = 1, mutated = false, lastY = scrollY;
    const timers = new Map(), rafs = new Map(), seen = new WeakMap(), vids = new WeakMap(), imgs = new WeakMap();
    // Real timer kept for waiting on video seeks (the page's own timers run on the virtual clock)
    const realTimeout = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...a) => { const i = nextId++; timers.set(i, { fn, at: now + Math.max(0, +ms || 0), a }); return i; };
    window.setInterval = (fn, ms, ...a) => { const every = Math.max(4, +ms || 0); const i = nextId++; timers.set(i, { fn, at: now + every, every, a }); return i; };
    window.clearTimeout = window.clearInterval = (i) => { timers.delete(i); };
    window.requestAnimationFrame = (fn) => { const i = rid++; rafs.set(i, fn); return i; };
    window.cancelAnimationFrame = (i) => { rafs.delete(i); };
    performance.now = () => base + now;
    Date.now = () => dateBase + now;
    // Native smooth scrolling would run on the real clock
    document.documentElement.style.scrollBehavior = 'auto';
    if (document.body) document.body.style.scrollBehavior = 'auto';
    new MutationObserver(() => { mutated = true; }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    const call = (fn, a) => { try { typeof fn === 'function' ? fn(...a) : (0, eval)(String(fn)); } catch (_) { } };
    window.__qv = {
        /** Moves the page to time t (ms); true when something may have changed on screen since the last frame. */
        tick(t) {
            now = t;
            let ran = false;
            for (let guard = 0; guard < 60; guard++) {
                const due = [...timers.entries()].filter(([, x]) => x.at <= now).sort((a, b) => a[1].at - b[1].at);
                if (!due.length) break;
                for (const [i, x] of due) {
                    if (!timers.has(i)) continue;
                    if (x.every) x.at += x.every; else timers.delete(i);
                    ran = true; call(x.fn, x.a);
                }
            }
            const cbs = [...rafs.values()]; rafs.clear();
            cbs.forEach(f => call(f, [base + now]));
            let moving = false;
            for (const an of document.getAnimations()) {
                // Already finished before recording (page load effects): leave as is
                if (!seen.has(an)) { if (an.playState === 'finished') { seen.set(an, null); continue; } seen.set(an, now - (Number(an.currentTime) || 0)); }
                const start = seen.get(an);
                if (start === null) continue;
                an.pause(); an.currentTime = now - start;
                if (an.playState !== 'finished') moving = true;
            }
            // <video> of the page (hero background video…): paused and moved to the virtual time, so it plays at its
            // real speed in the recording (the page is recorded slower than real time; a playing video ran too fast)
            const seeks = [];
            const frameSets = window.__qvFrames || [];
            for (const v of document.querySelectorAll('video')) {
                if (!vids.has(v)) { vids.set(v, now - (Number(v.currentTime) || 0) * 1000); v.autoplay = false; }
                if (!v.paused) v.pause();
                // Frames decoded beforehand by ffmpeg (see videoFrames): shown as an image in place of the video.
                // Seeking the <video> once per frame depended on the decoder: on the server many seeks were not
                // painted in time and the hero video froze for up to 2 s, then jumped.
                const fr = frameSets.find(f => f.src === (v.currentSrc || v.src));
                if (fr) {
                    let im = imgs.get(v);
                    if (!im) {
                        im = document.createElement('img');
                        im.alt = ''; im.setAttribute('aria-hidden', 'true'); im.decoding = 'sync';
                        const cs = getComputedStyle(v);
                        for (const p of ['display', 'position', 'top', 'right', 'bottom', 'left', 'width', 'height', 'margin', 'box-sizing', 'object-fit', 'object-position',
                            'opacity', 'filter', 'transform', 'transform-origin', 'z-index', 'border-radius', 'clip-path', 'mask-image', 'mix-blend-mode', 'pointer-events', 'vertical-align']) im.style.setProperty(p, cs.getPropertyValue(p));
                        v.parentNode.insertBefore(im, v);
                        v.style.setProperty('display', 'none', 'important');
                        imgs.set(v, im);
                    }
                    const d = fr.n / fr.fps;
                    let at = (now - vids.get(v)) / 1000;
                    at = v.loop ? at % d : Math.min(at, d);
                    const url = fr.base + Math.max(0, Math.min(fr.n - 1, Math.floor(at * fr.fps + 1e-6))) + '.jpg';
                    if (im.dataset.qv !== url) {
                        im.dataset.qv = url; im.src = url; moving = true;
                        seeks.push(Promise.race([im.decode().catch(() => { }), new Promise(res => realTimeout(res, 3000))]));
                    }
                    continue;
                }
                const d = v.duration;
                if (!(d > 0) || !Number.isFinite(d)) continue;      // not loaded yet
                let at = (now - vids.get(v)) / 1000;
                at = v.loop ? at % d : Math.min(at, Math.max(0, d - 0.04));
                if (Math.abs(v.currentTime - at) > 0.002) {
                    moving = true;
                    seeks.push(new Promise(res => { const ok = () => { v.removeEventListener('seeked', ok); res(); }; v.addEventListener('seeked', ok); realTimeout(ok, 400); }));
                    v.currentTime = at;
                }
            }
            const scrolled = scrollY !== lastY; lastY = scrollY;
            const dirty = ran || cbs.length > 0 || moving || scrolled || mutated;
            mutated = false;
            // Wait for the video frames to be there before the screenshot
            return seeks.length ? Promise.all(seeks).then(() => dirty) : dirty;
        }
    };
}

// Decodes a video (http/https URL) into JPEG frames at FPS with ffmpeg: [Buffer, …] (at most 60 s, 1280 px wide)
async function decodeVideoFrames(src) {
    const res = await fetch(src, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`download ${res.status}`);
    if (Number(res.headers.get('content-length')) > 150e6) throw new Error('video too large');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qv-frames-'));
    try {
        const input = path.join(tmp, 'in.mp4');
        fs.writeFileSync(input, Buffer.from(await res.arrayBuffer()));
        await new Promise((ok, ko) => {
            const ff = spawn(ffmpegPath, ['-y', '-i', input, '-an', '-t', '60', '-vf', `fps=${FPS},scale='min(1280,iw)':-2`, '-q:v', '3', path.join(tmp, '%05d.jpg')], { stdio: ['ignore', 'ignore', 'pipe'] });
            let err = ''; ff.stderr.on('data', d => { err = (err + d).slice(-2000); });
            ff.on('error', ko);
            ff.on('close', c => (c === 0 ? ok() : ko(new Error('ffmpeg frames: ' + err.slice(-300)))));
        });
        return fs.readdirSync(tmp).filter(f => f.endsWith('.jpg')).sort().map(f => fs.readFileSync(path.join(tmp, f)));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/**
 * Videos of the page (the site's hero background video…) are recorded from frames decoded beforehand, not by
 * seeking the paused <video> each frame. Decoded once per video and browser context (the same hero shows in several
 * scenes); frames are served to the page from memory. Videos that cannot be decoded keep the seek fallback.
 */
const FRAME_HOST = 'https://qv-frames.invalid/';
async function useVideoFrames(page) {
    const srcs = await page.evaluate(() => [...new Set([...document.querySelectorAll('video')].map(v => v.currentSrc || v.src).filter(s => /^https?:/.test(s)))]).catch(() => []);
    if (!srcs.length) return 0;
    const ctx = page.context();
    if (!ctx.__qvFrames) {
        ctx.__qvFrames = { list: [], bySrc: new Map() };
        await ctx.route(FRAME_HOST + '**', (route) => {
            const m = route.request().url().slice(FRAME_HOST.length).match(/^(\d+)\/(\d+)\.jpg$/);
            const frame = m && ctx.__qvFrames.list[+m[1]]?.[+m[2]];
            return frame ? route.fulfill({ status: 200, contentType: 'image/jpeg', body: frame, headers: { 'Cache-Control': 'max-age=3600' } }) : route.fulfill({ status: 404, body: '' });
        });
    }
    const store = ctx.__qvFrames;
    const sets = [];
    for (const src of srcs) {
        if (!store.bySrc.has(src)) {
            store.bySrc.set(src, decodeVideoFrames(src).then(frames => {
                if (!frames.length) return null;
                store.list.push(frames);
                return { key: store.list.length - 1, n: frames.length };
            }).catch(e => { console.warn('[video] page video frames:', e.message); return null; }));
        }
        const s = await store.bySrc.get(src);
        if (s) sets.push({ src, base: `${FRAME_HOST}${s.key}/`, n: s.n, fps: FPS });
    }
    await page.evaluate((sets) => { window.__qvFrames = sets; }, sets).catch(() => { });
    return sets.length;
}

// Records `seconds` frame by frame; `actions(ms, clock)` runs on the virtual clock (clock.sleep, clock.now)
async function recordFrames(page, file, seconds, actions, F = FORMATS.horizontal) {
    const cdp = await page.context().newCDPSession(page);
    const ff = spawn(ffmpegPath, ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-vf', `scale=${F.W}:${F.H}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-r', String(FPS), file], { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffErr = ''; ff.stderr.on('data', d => { ffErr = (ffErr + d).slice(-4000); });
    const done = new Promise((res, rej) => ff.on('close', c => (c === 0 ? res() : rej(new Error('ffmpeg record: ' + ffErr.slice(-400))))));
    await useVideoFrames(page).catch(e => console.warn('[video] page video frames:', e.message));
    await page.evaluate(installVirtualClock).catch(e => console.warn('[video] virtual clock:', e.message));
    const clock = { t: 0, waits: [], now() { return this.t; }, sleep(ms) { return new Promise(r => this.waits.push({ at: this.t + Math.max(0, Number(ms) || 0), r })); } };
    const act = Promise.resolve(actions ? actions(seconds * 1000, clock) : null).catch(e => console.warn('[video] scene action:', e.message));
    await sleep(30);
    const total = Math.round(seconds * FPS);
    let last = null, shots = 0;
    for (let k = 0; k < total; k++) {
        clock.t = k * 1000 / FPS;
        const due = clock.waits.filter(w => w.at <= clock.t);
        if (due.length) {
            clock.waits = clock.waits.filter(w => w.at > clock.t);
            due.forEach(w => w.r());
            await sleep(25);   // the scene sends its page commands for this moment
        }
        const dirty = await page.evaluate((t) => (window.__qv ? window.__qv.tick(t) : true), clock.t).catch(() => true);
        // Nothing moved: the previous frame is still right (saves a capture)
        if (dirty || !last) {
            const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 86, optimizeForSpeed: true }).catch(() => cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 86 }).catch(() => null));
            if (r?.data) { last = Buffer.from(r.data, 'base64'); shots++; }
        }
        if (last && !ff.stdin.write(last)) await new Promise(r => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    clock.waits.splice(0).forEach(w => w.r());
    await Promise.race([act, sleep(500)]);
    await done;
    return { frames: total, shots };
}

// ---------- in-page helpers (cursor, smooth scroll, captions) ----------
const OVERLAY_CSS = `
#qv-cursor{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transition:transform .9s cubic-bezier(.45,.05,.2,1);filter:drop-shadow(0 3px 6px rgba(0,0,0,.35))}
#qv-cursor.click::after{content:'';position:absolute;left:-14px;top:-14px;width:40px;height:40px;border-radius:50%;border:3px solid rgba(255,255,255,.9);animation:qvc .5s ease-out forwards}
@keyframes qvc{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}
#qv-label{position:fixed;left:48px;bottom:44px;z-index:2147483646;background:rgba(10,12,14,.82);color:#fff;font:600 22px/1 'Inter',system-ui,sans-serif;padding:14px 22px;border-radius:999px;backdrop-filter:blur(10px);letter-spacing:-.01em;opacity:0;transform:translateY(8px);transition:all .6s ease}
#qv-label.on{opacity:1;transform:none}
#qv-facts{position:fixed;left:48px;bottom:124px;z-index:2147483646;display:flex;flex-direction:column;gap:14px;align-items:flex-start}
#qv-facts div{background:#fff;color:#111;font:600 30px/1.2 'Inter',system-ui,sans-serif;padding:20px 28px;border-radius:18px;box-shadow:0 20px 50px -16px rgba(0,0,0,.45);display:flex;gap:14px;align-items:center;opacity:0;transform:translateX(-30px);transition:all .7s cubic-bezier(.2,.7,.2,1)}
#qv-facts div.on{opacity:1;transform:none}
#qv-facts i{width:14px;height:14px;border-radius:50%;background:#f59e0b;flex-shrink:0;align-self:flex-start;margin-top:10px}
#qv-facts span{display:flex;flex-direction:column;gap:6px}#qv-facts small{font:500 22px/1.25 'Inter',system-ui,sans-serif;color:#b45309}
.qv{transform:translate(-50%,-50%) scale(1.5)!important;animation:none!important}
[class*="cookie" i],[id*="cookie" i],[class*="consent" i],[id*="consent" i],[class*="gdpr" i],[id*="gdpr" i],.dswitch,.qa-teaser,.demo-banner,.qcta-card,.qcta-btn{display:none!important}`;
// Phone (vertical) version of the overlays: a finger dot instead of the mouse, labels at the top, facts big and readable
const PHONE_OVERLAY_CSS = `
#qv-cursor{width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;background:rgba(255,255,255,.55);border:2px solid rgba(17,17,17,.55);box-shadow:0 4px 14px rgba(0,0,0,.35);filter:none}
#qv-cursor svg{display:none}
#qv-cursor.click::after{left:-9px;top:-9px;width:44px;height:44px;border-width:2px}
#qv-label{left:50%;bottom:auto;top:74px;transform:translate(-50%,-6px);font-size:13px;padding:9px 15px;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis}
#qv-label.on{transform:translate(-50%,0)}
#qv-facts{left:12px;right:12px;bottom:auto;top:122px;gap:9px;align-items:stretch}
#qv-facts div{font-size:16px;padding:12px 15px;border-radius:13px;gap:10px;transform:translateY(-14px)}
#qv-facts i{width:9px;height:9px;margin-top:6px}
#qv-facts span{gap:4px}#qv-facts small{font-size:13px}
.qv{transform:translate(-50%,-50%)!important}`;
async function prepare(page, F = FORMATS.horizontal) {
    await page.addStyleTag({ content: OVERLAY_CSS + (F.mobile ? PHONE_OVERLAY_CSS : '') }).catch(() => { });
    if (F.mobile) await page.evaluate(() => { window.__qvPhone = true; }).catch(() => { });
    await page.evaluate(() => {
        if (document.getElementById('qv-cursor')) return;
        const c = document.createElement('div'); c.id = 'qv-cursor';
        c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l16 9.5-7 1.6 4.2 7.4-3 1.6-4.2-7.5L4 19z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
        c.style.transform = `translate(${innerWidth * .62}px, ${innerHeight * .7}px)`;
        document.body.append(c);
    }).catch(() => { });
}

/**
 * Captions drawn in the picture (vertical videos: most people watch on a phone with the sound off).
 * chunks [{ start, end, text }] in seconds from the start of the scene; fontPx in CSS px of that page.
 * Timed with the page's own setTimeout: virtual on frame-by-frame scenes, real otherwise.
 */
const burnCaptions = (page, chunks, fontPx, bottom = '19%') => page.evaluate(([chunks, fontPx, bottom]) => {
    if (!chunks.length) return;
    const st = document.createElement('style');
    st.textContent = `#qv-cap{position:fixed;left:50%;bottom:${bottom};transform:translateX(-50%);z-index:2147483647;width:max-content;max-width:88%;text-align:center;font:700 ${fontPx}px/1.3 'Inter','Geist',system-ui,sans-serif;color:#fff;pointer-events:none;opacity:0;transition:opacity .12s}
        #qv-cap span{background:rgba(8,9,11,.8);padding:.18em .45em;border-radius:.35em;box-decoration-break:clone;-webkit-box-decoration-break:clone}
        #qv-cap.on{opacity:1}`;
    document.head.append(st);
    const el = document.createElement('div'); el.id = 'qv-cap'; el.innerHTML = '<span></span>'; document.body.append(el);
    const span = el.firstChild;
    chunks.forEach(c => {
        setTimeout(() => { span.textContent = c.text; el.classList.add('on'); }, Math.max(0, c.start * 1000));
        setTimeout(() => { if (span.textContent === c.text) el.classList.remove('on'); }, Math.max(0, c.end * 1000));
    });
}, [chunks, fontPx, bottom]).catch(() => { });
const label = (page, text) => page.evaluate((t) => { let l = document.getElementById('qv-label'); if (!l) { l = document.createElement('div'); l.id = 'qv-label'; document.body.append(l); } l.textContent = t; requestAnimationFrame(() => l.classList.add('on')); if (window.__qvPhone) setTimeout(() => l.classList.remove('on'), 3200); }, text).catch(() => { });
const scrollTo = (page, y, ms) => page.evaluate(([y, ms]) => new Promise(res => {
    const y0 = scrollY, t0 = performance.now(), ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now) => { const t = Math.min(1, (now - t0) / ms); scrollTo(0, y0 + (y - y0) * ease(t)); t < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
}), [y, ms]).catch(() => { });
async function clickOn(page, selector, clk = null) {
    const box = await page.locator(selector).first().boundingBox().catch(() => null);
    if (!box) return false;
    const x = box.x + Math.min(box.width / 2, 60), y = box.y + box.height / 2;
    await page.evaluate(([x, y]) => { const c = document.getElementById('qv-cursor'); if (c) c.style.transform = `translate(${x}px, ${y}px)`; }, [x, y]).catch(() => { });
    await (clk ? clk.sleep(1000) : sleep(1000));
    await page.evaluate(() => { const c = document.getElementById('qv-cursor'); if (c) { c.classList.remove('click'); void c.offsetWidth; c.classList.add('click'); } }).catch(() => { });
    await page.locator(selector).first().click({ timeout: 3000 }).catch(() => { });
    return true;
}
/** Cookie, privacy and language panels of a visited site: not part of it, taken off the picture. */
const clearPanels = (page) => page.evaluate(() => {
    const re = /cookie|your privacy|privacy (preferences|settings|choices)|consent|gdpr|preferred language/i;
    for (const e of document.querySelectorAll('body *')) {
        if (e.id.startsWith('qv-') || !e.isConnected) continue;
        const s = getComputedStyle(e);
        if (s.position !== 'fixed' && s.position !== 'sticky' && e.getAttribute('role') !== 'dialog') continue;
        const t = (e.innerText || '').slice(0, 1500);
        if (t.length < 1500 && re.test(t) && !e.querySelector('nav,h1')) e.remove();
    }
    // Veils left behind (full screen, no text) and blocked scrolling
    for (const e of document.querySelectorAll('body *')) {
        const s = getComputedStyle(e);
        if (s.position !== 'fixed' || e.id.startsWith('qv-') || (e.innerText || '').trim() || e.querySelector('img,video,svg,canvas')) continue;
        const q = e.getBoundingClientRect();
        if (q.width >= innerWidth * .95 && q.height >= innerHeight * .95 && s.backgroundImage === 'none' && /rgba\(/.test(s.backgroundColor)) e.remove();
    }
    const pics = (b) => [...b.querySelectorAll('*')].filter(e => e.tagName === 'IMG' || /url\(/.test(getComputedStyle(e).backgroundImage));
    for (const h of [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,div,span,strong')].filter(e => /^(recent |latest |current )?(obituar(y|ies)|avis de décès|in memoriam)( notices)?$/i.test((e.innerText || '').trim()))) {
        let box = h;
        for (let k = 0; k < 8 && box.parentElement && box.parentElement !== document.body && (box.getBoundingClientRect().height < 220 || !pics(box).length); k++) box = box.parentElement;
        if (box.getBoundingClientRect().height > innerHeight * 2.5) continue;
        const top = h.getBoundingClientRect().bottom;
        pics(box).filter(e => e.getBoundingClientRect().top >= top - 2).forEach(e => { if (e.getBoundingClientRect().width > 30) e.style.filter = 'blur(10px)'; });
        box.querySelectorAll('*').forEach(e => { if (!e.children.length && (e.innerText || '').trim() && e.getBoundingClientRect().top >= top && !/obituar|^\W*$/i.test(e.innerText) && !e.closest('button,input')) e.style.filter = 'blur(6px)'; });
    }
    document.documentElement.style.overflow = 'visible'; document.body.style.overflow = 'visible';
}).catch(() => { });
/** The button the video talks about: the call button for a call, else the demo's own main button on screen. */
async function mainButton(page, type, mobile) {
    const list = type === 'call' ? (mobile ? ['.mbar [data-call]'] : ['#top a[href^="tel:"]', '.qa-launch']) : ['#top a.btn-primary', '#top a[href="#contact"]'];
    for (const s of [...list, mobile ? '.mbar .btn-primary' : '.nav-acts .btn-primary']) {
        const b = await page.locator(s).first().boundingBox().catch(() => null);
        if (b && b.y > 0 && b.y + b.height < page.viewportSize().height) return s;
    }
    return mobile ? '.mbar .btn-primary' : '.nav-acts .btn-primary';
}
async function pointAt(page, selector, { ring = false } = {}) {
    const box = await page.locator(selector).first().boundingBox().catch(() => null);
    if (!box) return false;
    await page.evaluate(([x, y, ring]) => { const c = document.getElementById('qv-cursor'); if (!c) return; c.style.transform = `translate(${x}px, ${y}px)`; if (ring) setTimeout(() => { c.classList.remove('click'); void c.offsetWidth; c.classList.add('click'); }, 1000); }, [box.x + box.width / 2, box.y + box.height / 2, ring]).catch(() => { });
    return true;
}
const elementY = (page, selector, offset = 90) => page.evaluate(([s, o]) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top + scrollY - o : null; }, [selector, offset]).catch(() => null);

// ---------- cards (intro, compare, cta) ----------
function brandOf(d) {
    const hex = (c, fb) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : fb);
    return { accent: hex(d.secondaryColor && /^#[0-3]/i.test(d.secondaryColor) ? d.secondaryColor : d.primaryColor, '#1f4f5c'), deco: hex(d.primaryColor, '#c8b568'), logo: /^https?:/.test(d.logoUrl || '') ? d.logoUrl : '' };
}
const QUASAR = { bg: '#0B0D10', card: '#15171C', gold: '#DFA53A', goldLight: '#F0C468', text: '#F0F2F5', muted: '#A0A5B0', logo: `${PUBLIC_SITE}/logo.png` };
// 1080×1920 layout of the title cards (same design, stacked for a phone screen)
const VERTICAL_CARD_CSS = `
.star{right:-300px;top:auto;bottom:-160px;margin-top:0;width:980px;height:980px}
.brand{left:90px;top:120px;font-size:30px}.brand i{width:64px;height:64px}
.wrap{padding:250px 90px 420px}
.eyebrow{font-size:36px}
h1{font-size:118px;max-width:none}
p.sub{font-size:44px;max-width:none}
.for{margin-bottom:56px}.for .chip{border-radius:24px;padding:18px 26px}.for .chip img{height:100px;max-width:520px}
.foot{left:90px;right:90px;bottom:110px;font-size:28px;flex-direction:column;gap:10px}
.btn{font-size:46px;padding:36px 58px;margin-top:64px}
.url{font-size:34px;line-height:1.55}
.tiles{grid-template-columns:repeat(2,1fr);gap:18px;margin-top:48px}
.tile{padding:26px 26px;border-radius:26px;gap:8px}
.tile .mi{width:70px;height:70px;font-size:40px;margin-bottom:4px}
.tile b{font-size:35px}.tile small{font-size:26px}
.wrap:has(.tiles){justify-content:flex-start;padding-top:240px}
.logo{height:130px;max-width:620px}
table{font-size:36px}`;
function quasarCard(body, F = FORMATS.horizontal) {
    const q = QUASAR;
    return `<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap" rel="stylesheet"><link href="https://fonts.googleapis.com/icon?family=Material+Icons+Round" rel="stylesheet">
    <style>*{box-sizing:border-box;margin:0}body{width:${F.W}px;height:${F.H}px;overflow:hidden;font-family:'Geist',system-ui,sans-serif;color:${q.text};background:${q.bg};-webkit-font-smoothing:antialiased}
    .bg{position:absolute;inset:0;background:radial-gradient(50% 60% at 88% 8%,rgba(223,165,58,.20),transparent 62%),radial-gradient(45% 55% at 0% 100%,rgba(223,165,58,.10),transparent 60%)}
    .bg::after{content:'';position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.025) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.025) 1px,transparent 1px);background-size:80px 80px;mask-image:radial-gradient(70% 70% at 50% 40%,#000,transparent)}
    .star{position:absolute;right:-140px;top:50%;width:760px;height:760px;margin-top:-380px;background:url('${q.logo}') center/contain no-repeat;mix-blend-mode:lighten;opacity:.16;animation:spin 90s linear infinite}
    @keyframes spin{to{transform:rotate(360deg)}}
    .brand{position:absolute;left:160px;top:84px;display:flex;align-items:center;gap:18px;font-size:26px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:${q.text}}
    .brand i{width:58px;height:58px;background:url('${q.logo}') center/contain no-repeat;mix-blend-mode:lighten}
    .wrap{position:relative;height:100%;padding:150px 160px 120px;display:flex;flex-direction:column;justify-content:center}
    .in{opacity:0;transform:translateY(24px);animation:in .9s cubic-bezier(.2,.7,.2,1) forwards}
    @keyframes in{to{opacity:1;transform:none}}
    .eyebrow{font-size:28px;font-weight:600;color:${q.gold};display:flex;align-items:center;gap:14px;letter-spacing:.02em}.eyebrow::before{content:'';width:34px;height:2px;background:${q.gold}}
    h1{font-size:104px;line-height:1;letter-spacing:-.045em;font-weight:600;margin-top:30px;max-width:1350px;color:#fff}
    h1 em{font-style:normal;background:linear-gradient(90deg,${q.gold},${q.goldLight});-webkit-background-clip:text;background-clip:text;color:transparent}
    p.sub{font-size:34px;color:${q.muted};margin-top:32px;max-width:1200px}
    .for{display:inline-flex;align-items:center;gap:22px;margin-bottom:44px}
    .for .chip{background:#fff;border-radius:20px;padding:14px 22px;display:flex;align-items:center}
    .for .chip img{height:76px;max-width:300px;object-fit:contain}
    .foot{position:absolute;left:160px;right:160px;bottom:72px;display:flex;justify-content:space-between;font-size:24px;color:${q.muted}}
    .btn{display:inline-flex;align-items:center;gap:16px;background:linear-gradient(135deg,${q.gold},${q.goldLight});color:#0B0D10;font-size:38px;font-weight:700;padding:30px 52px;border-radius:999px;margin-top:56px;box-shadow:0 24px 60px -20px rgba(223,165,58,.6)}
    .url{font-size:30px;color:${q.muted};margin-top:34px}.url b{color:${q.text};font-weight:500}
    .tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:22px;margin-top:52px}
    .tile{background:${q.card};border:1px solid rgba(255,255,255,.08);border-radius:26px;padding:34px 30px;display:flex;flex-direction:column;gap:12px}
    .tile .mi{font-family:'Material Icons Round';font-size:42px;line-height:1;color:${q.gold};width:74px;height:74px;border-radius:20px;background:rgba(223,165,58,.12);border:1px solid rgba(223,165,58,.3);display:grid;place-items:center;margin-bottom:10px}
    .tile b{font-size:31px;letter-spacing:-.02em;line-height:1.15;color:#fff}.tile small{font-size:23px;color:${q.muted};line-height:1.35}${F.mobile ? VERTICAL_CARD_CSS : ''}</style></head>
    <body><div class="bg"></div><div class="star"></div><div class="brand in"><i></i>Solutions Quasar</div><div class="wrap">${body}</div></body></html>`;
}

function cardHtml(d, body, F = FORMATS.horizontal) {
    const b = brandOf(d);
    return `<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap" rel="stylesheet"><link href="https://fonts.googleapis.com/icon?family=Material+Icons+Round" rel="stylesheet">
    <style>*{box-sizing:border-box;margin:0}body{width:${F.W}px;height:${F.H}px;overflow:hidden;font-family:'Geist',system-ui,sans-serif;color:#0b1114;background:#fff;-webkit-font-smoothing:antialiased}
    .bg{position:absolute;inset:0;background:radial-gradient(60% 70% at 85% 10%,${b.deco}33,transparent 60%),radial-gradient(60% 70% at 10% 100%,${b.accent}26,transparent 60%)}
    .wrap{position:relative;height:100%;padding:120px 160px;display:flex;flex-direction:column;justify-content:center}
    .in{opacity:0;transform:translateY(24px);animation:in .9s cubic-bezier(.2,.7,.2,1) forwards}
    @keyframes in{to{opacity:1;transform:none}}
    .eyebrow{font-size:28px;font-weight:600;color:${b.accent};display:flex;align-items:center;gap:14px}.eyebrow::before{content:'';width:12px;height:12px;border-radius:50%;background:${b.deco}}
    h1{font-size:104px;line-height:1;letter-spacing:-.045em;font-weight:600;margin-top:30px;max-width:1400px}
    p.sub{font-size:34px;color:#5b6366;margin-top:32px}
    .logo{height:110px;max-width:420px;object-fit:contain;margin-bottom:48px}
    .foot{position:absolute;left:160px;right:160px;bottom:80px;display:flex;justify-content:space-between;font-size:24px;color:#8a9194}
    table{border-collapse:separate;border-spacing:0;width:100%;margin-top:50px;font-size:34px}
    th{text-align:left;font-size:24px;font-weight:600;color:#8a9194;padding:0 32px 20px}
    td{padding:28px 32px;border-top:1px solid #e9ecec}
    td.topic{font-weight:600;width:24%}td.today{color:#7a8285;width:36%}td.q{font-weight:600;color:${b.accent}}
    tr.in td.q::before{content:'✓  ';color:${b.accent}}
    .btn{display:inline-flex;align-items:center;gap:16px;background:${b.accent};color:#fff;font-size:38px;font-weight:600;padding:30px 52px;border-radius:999px;margin-top:56px}
    .url{font-size:30px;color:#5b6366;margin-top:34px}
    .tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:24px;margin-top:56px}
    .tile{background:#fff;border:1px solid #e9ecec;border-radius:28px;padding:36px 32px;box-shadow:0 24px 50px -30px rgba(0,0,0,.25);display:flex;flex-direction:column;gap:12px}
    .tile .mi{font-family:'Material Icons Round';font-size:44px;line-height:1;color:${b.accent};width:76px;height:76px;border-radius:22px;background:${b.accent}14;display:grid;place-items:center;margin-bottom:10px}
    .tile b{font-size:32px;letter-spacing:-.02em;line-height:1.15}.tile small{font-size:23px;color:#5b6366;line-height:1.35}${F.mobile ? VERTICAL_CARD_CSS : ''}</style></head><body><div class="bg"></div><div class="wrap">${body}</div></body></html>`;
}

// ---------- scenes ----------
function scenePlan(d, script, presence, F = FORMATS.horizontal) {
    // On a phone the demo site opens the chat and the call from its bottom bar, the ERP has bottom tabs
    const sel = F.mobile ? { chat: '.mbar [data-chat]', nav: '.tabs' } : { chat: '.qa-launch', nav: '.side' };
    const demoUrl = `${PUBLIC_SITE}/d/${d.slug}`;
    // How this trade calls the people it serves (family, patient…)
    const who = script.customerWord || 'customer', whos = who === 'family' ? 'families' : `${who}s`;
    const b = brandOf(d);
    const intro = quasarCard(`${b.logo ? `<div class="for in" style="animation-delay:.1s"><span class="chip"><img src="${esc(b.logo)}"></span></div>` : ''}
        <div class="eyebrow in" style="animation-delay:.3s">Prepared for ${esc(d.clinicName)}</div>
        <h1 class="in" style="animation-delay:.5s">${esc(script.title || `A new online presence for ${d.clinicName}`)}</h1>
        <p class="sub in" style="animation-delay:.8s">From the first screen to the request, the way your ${whos} live it</p>
        <div class="foot in" style="animation-delay:1.1s"><span>Custom digital systems, built for you</span><span>${esc(new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }))}</span></div>`, F);
    const compare = cardHtml(d, `<div class="eyebrow in">Today vs. with Quasar</div>
        <table><tr class="in" style="animation-delay:.2s"><th></th><th>Today</th><th>With Quasar</th></tr>
        ${(script.compare || []).map((r, i) => `<tr class="in" style="animation-delay:${0.6 + i * 0.7}s"><td class="topic">${esc(r.topic)}</td><td class="today">${esc(r.today)}</td><td class="q">${esc(r.withQuasar)}</td></tr>`).join('')}</table>`, F);
    // Benefits: only what Quasar delivers; anything else is offered as "built for you"
    const tiles = [
        ['visibility', 'Understood in seconds', 'What you do, for whom, on the first screen'],
        ['touch_app', 'One clear next step', 'Call, book or ask, with one thumb'],
        ['verified', 'Trust before deciding', 'Your real reviews, where it counts'],
        ['forum', 'Questions answered 24/7', `${esc(d.erp?.agentName || 'Alex')}, by chat and phone`],
        ['inbox', 'No request lost', 'All in one place, ready to follow up'],
        ['smartphone', 'Made for phones', 'Comfortable to read and use'],
        ['translate', 'Two languages', ({ es: 'English and Spanish', ko: 'English and Korean' })[d.lang2] || 'English and French'],
        ['key', 'Built for you, yours', 'Around how you work, not a rental']
    ];
    // Google, lightly: what the site does for it, never a ranking
    const search = quasarCard(`<div class="eyebrow in">And on Google</div>
        <h1 class="in" style="animation-delay:.3s">Easier to <em>find</em>, too.</h1>
        <div class="tiles" style="grid-template-columns:1fr">${[['article', 'Your main service, its own page', 'Written around what people look for'], ['place', 'Where you work, clearly stated', 'Your city and your services, readable by Google'], ['fact_check', 'Set up from launch', 'Search Console and Business Profile included']].map(([ic, t, s], i) => `<div class="tile in" style="animation-delay:${0.6 + i * 0.5}s;flex-direction:row;align-items:center;gap:26px"><span class="mi" style="flex:none;margin:0">${ic}</span><span style="display:flex;flex-direction:column;gap:6px"><b>${t}</b><small>${s}</small></span></div>`).join('')}</div>`, F);
    const benefits = quasarCard(`<div class="eyebrow in">What changes for your ${whos}</div>
        <div class="tiles">${tiles.map(([ic, t, s], i) => `<div class="tile in" style="animation-delay:${0.4 + i * 0.55}s"><span class="mi">${ic}</span><b>${t}</b><small>${s}</small></div>`).join('')}</div>`, F);
    const cta = quasarCard(`<div class="eyebrow in">Next step</div>
        <h1 class="in" style="animation-delay:.3s">Try it as <em>your ${whos}</em> would.</h1>
        <div class="in" style="animation-delay:.8s"><span class="btn">Book your call, right below ↓</span></div>
        <p class="url in" style="animation-delay:1.2s">Pick your time: <b>${esc(PUBLIC_SITE.replace(/^https?:\/\//, ''))}/rdv</b> · Your demo: <b>${esc(demoUrl.replace(/^https?:\/\//, ''))}</b></p>
        <div class="foot in" style="animation-delay:1.5s"><span>solutionsquasar.ca</span><span>100% custom · You own it</span></div>`, F);

    return {
        intro: { html: intro },
        compare: { html: compare },
        search: { html: search },
        cta: { html: cta },
        benefits: { html: benefits },
        today: presence?.website?.reachable ? {
            url: presence.website.url,
            frames: true,   // scrolls: recorded frame by frame (recordFrames)
            async act(page, ms, at, clk) {
                await clearPanels(page);
                await label(page, `A ${who} on your site today`);
                const facts = script.todayFacts || [];
                await page.evaluate((f) => { const box = document.createElement('div'); box.id = 'qv-facts'; const c = (t) => String(t || '').replace(/[<>&]/g, ''); box.innerHTML = f.map(x => (typeof x === 'string' ? `<div><i></i>${c(x)}</div>` : `<div><i></i><span>${c(x.fact)}${x.impact ? `<small>${c(x.impact)}</small>` : ''}</span></div>`)).join(''); document.body.append(box); }, facts).catch(() => { });
                const max = await page.evaluate(() => Math.max(0, Math.min(document.body.scrollHeight - innerHeight, innerHeight * 2.2))).catch(() => 0);
                scrollTo(page, max, ms * 0.9);
                // Each gap appears as Katie starts saying it
                for (let i = 0; i < facts.length; i++) {
                    if (!(await at(`fact${i + 1}`, 200))) await clk.sleep(ms * 0.18);
                    await page.evaluate((i) => document.querySelectorAll('#qv-facts div')[i]?.classList.add('on'), i).catch(() => { });
                }
            }
        } : { html: cardHtml(d, `<div class="eyebrow in">What your ${whos} look for</div><h1 class="in" style="animation-delay:.3s;font-size:80px">${(script.todayFacts || []).map(x => esc(typeof x === 'string' ? x : x.fact)).join('<br>')}</h1>`, F) },
        site: {
            url: `${demoUrl}?lang=en`,
            frames: true,
            async act(page, ms, at, clk) {
                await label(page, `The same ${who}, on your new site`);
                // Scroll to each section as the sentence about it starts (the scroll takes ~1.1 s)
                // A finger points at the main button (no click: the visitor is shown where to act)
                if (await at('action', 900)) await pointAt(page, await mainButton(page, script.mainAction?.type, F.mobile), { ring: true });
                for (const sec of ['services', 'reviews', 'contact']) {
                    if (!(await at(sec, 700))) continue;
                    const y = await elementY(page, `#${sec}`, F.mobile ? 64 : 90);
                    if (y !== null) await scrollTo(page, y, 1100);
                }
                // A visitor fills in the request (never sent: it would create a request in the demo)
                if (await at('form', 900)) {
                    const y = await elementY(page, '#lead-form', F.mobile ? 150 : 200);
                    if (y !== null) await scrollTo(page, y, 800);
                    for (const [name, text] of [['firstName', 'Maria'], ['lastName', 'Lopez'], ['phone', '555 0142']]) {
                        if (!(await clickOn(page, `#lead-form [name=${name}]`, clk))) break;
                        for (const ch of text) { await page.keyboard.type(ch).catch(() => { }); await clk.sleep(45); }
                    }
                }
            }
        },
        // Booking module on: the visitor picks one of the business's free times in the form (never sent: no slot is held)
        ...(d.booking?.enabled === true ? {
            booking: {
                url: `${demoUrl}?lang=en`,
                frames: true,
                async act(page, ms, at, clk) {
                    await label(page, 'Booking, built into your own site');
                    const y = await elementY(page, '#bk-field', F.mobile ? 170 : 220);
                    if (y !== null) await scrollTo(page, y, 1000);
                    // The free times are read from the demo: wait for them (they come from the database)
                    for (let k = 0; k < 40; k++) {
                        if (await page.evaluate(() => !!document.querySelector('#bk .bk-time')).catch(() => false)) break;
                        await clk.sleep(150);
                    }
                    if (!(await at('slot', 900))) await clk.sleep(ms * 0.35);
                    // Another day than the first, when there is one: shows that the visitor chooses
                    if (await page.evaluate(() => !!document.querySelector('#bk .bk-day[data-day="1"]')).catch(() => false)) {
                        await clickOn(page, '#bk .bk-day[data-day="1"]', clk);
                        await clk.sleep(500);
                    }
                    await clickOn(page, '#bk .bk-time', clk);
                }
            }
        } : {}),
        // Harper answers a visitor live (real agent); the conversation then shows up in the ERP inbox
        agent: {
            url: `${demoUrl}?lang=en`,
            async act(page, ms, at, clk) {
                await label(page, `${d.erp?.agentName || 'Alex'} · AI receptionist, 24/7`);
                await clk.sleep(700);
                await clickOn(page, sel.chat, clk);
                await clk.sleep(900);
                await clickOn(page, '.qa-f input', clk);
                // Typed at a human pace on the scene clock (42 ms a character)
                for (const ch of script.chatQuestion || 'Hi, how can I book an appointment?') { await page.keyboard.type(ch).catch(() => { }); await clk.sleep(42); }
                await clk.sleep(350);
                await page.keyboard.press('Enter').catch(() => { });
                for (let k = 0; k < 100; k++) {
                    if (await page.evaluate(() => !document.querySelector('.qa-typing') && document.querySelectorAll('.qa-m.ai').length >= 2).catch(() => true)) break;
                    await clk.sleep(150);
                }
            }
        },
        // Example phone call: the real voice window of the site, Harper's real voice and real answers (asked off camera),
        // captions and the pulsing orb follow the call audio. No real call is placed (the quota is untouched).
        call: {
            url: `${demoUrl}?lang=en`,
            timeline: [],
            async act(page, ms, at, clk) {
                const t0 = clk.now();
                await label(page, `${d.erp?.agentName || 'Alex'} answers the phone too · 24/7`);
                await clk.sleep(400);
                if (F.mobile) { await clickOn(page, '.mbar [data-call]', clk); await clk.sleep(700); }
                else {
                    await clickOn(page, '.qa-launch', clk);
                    await clk.sleep(500);
                    await clickOn(page, '.qa-call', clk);
                    await clk.sleep(600);
                }
                await page.evaluate(() => { const b = document.querySelector('.qv-go'); if (b) b.onclick = (e) => e.preventDefault(); }).catch(() => { });
                await clickOn(page, '.qv-go', clk);
                await page.evaluate(() => { const c = document.getElementById('qv-cursor'); if (c) c.style.transform = `translate(${innerWidth * .82}px, ${innerHeight * .86}px)`; }).catch(() => { });
                await page.evaluate(() => {
                    const ui = document.querySelector('.qv'); const role = ui?.querySelector('.qv-role');
                    if (!role) return;
                    while (role.nextSibling) role.nextSibling.remove();
                    role.insertAdjacentHTML('afterend', '<div class="qv-status"><span class="live"></span><span class="qv-who">Connecting…</span> · <span class="qv-timer">2:00</span></div><div class="qv-cap" aria-live="polite" style="max-height:220px"></div><div class="qv-acts"><button class="qv-btn qv-end"><span class="ic">call_end</span>Hang up</button></div>');
                }).catch(() => { });
                await page.evaluate(([tl, now]) => {
                    const ui = document.querySelector('.qv'); if (!ui) return;
                    const who = ui.querySelector('.qv-who'), cap = ui.querySelector('.qv-cap'), timer = ui.querySelector('.qv-timer');
                    const orbs = [...ui.querySelectorAll('.qv-orb i')]; let speaking = false; const start = performance.now();
                    setInterval(() => { const left = Math.max(0, 120 - Math.floor((performance.now() - start) / 1000)); timer.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; }, 250);
                    setInterval(() => { const v = speaking ? 0.12 + Math.random() * 0.5 : 0; orbs.forEach((el, i) => el.style.setProperty('--s', String(1 + Math.min(1, v * 3) * (i ? 0.18 : 0.32)))); }, 90);
                    who.textContent = 'Listening…';
                    tl.forEach((t) => setTimeout(() => {
                        speaking = t.role === 'assistant'; who.textContent = speaking ? 'Speaking…' : 'Listening…';
                        const p = document.createElement('p'); p.className = t.role; p.textContent = t.text; cap.append(p); cap.scrollTop = cap.scrollHeight;
                        setTimeout(() => { if (t.role === 'assistant') { speaking = false; who.textContent = 'Listening…'; } }, t.dur);
                    }, Math.max(0, t.at - now)));
                }, [this.timeline, clk.now() - t0]).catch(() => { });
            }
        },
        erp: {
            url: `${demoUrl}/erp?lang=en`,
            async act(page, ms, at, clk) {
                await label(page, 'Every request, in one place');
                // Click each module as the sentence about it starts (cursor travel ~1 s, then the click)
                for (const [cue, nav] of [['pipeline', 'crm'], ['calendar', 'calendar'], ['inbox', 'inbox']]) {
                    if (!(await at(cue, 1250))) continue;
                    await clickOn(page, `${sel.nav} [data-nav="${nav}"]`, clk);
                }
            }
        }
    };
}

async function renderVideo(d, script, presence, { out, onProgress = () => { }, format = 'vertical' } = {}) {
    const F = formatOf(format);
    // Vertical: captions drawn in the picture (watched on a phone, often muted)
    const burn = F.mobile;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qvid-'));
    const plan = scenePlan(d, script, presence, F);
    const scenes = script.scenes.filter(s => plan[s.id]);

    const audio = scenes.map((_, i) => path.join(dir, `a${i}.mp3`));
    const durs = [];
    const browser = await launch();
    try {
        // Pages as the viewer's screen shows them (a phone for vertical); title cards at the video's own size
        const ctx = await browser.newContext({ viewport: { width: F.vw, height: F.vh }, deviceScaleFactor: F.dsf, locale: 'en-US', ...(F.mobile ? { isMobile: true, hasTouch: true, userAgent: MOBILE_UA } : {}) });
        await ctx.addInitScript(() => { try { sessionStorage.setItem('qa-teased', '1'); } catch (_) { } });
        const cardCtx = F.mobile ? await browser.newContext({ viewport: { width: F.W, height: F.H }, deviceScaleFactor: 1, locale: 'en-US' }) : ctx;

        // Off camera: ask the demo's real agent (same chat as visitors) — its answers are replayed / spoken on camera
        const askAgent = async (questions) => {
            const replies = [];
            const warm = await ctx.newPage();
            try {
                warm.on('response', async (r) => { if (/\/api\/demos\/[^/]+\/agent$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST' && r.ok()) { try { replies.push(await r.text()); } catch (_) { } } });
                await warm.goto(plan.agent.url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
                await warm.waitForSelector(F.mobile ? '.mbar [data-chat]' : '.qa-launch', { timeout: 20000 });
                await warm.click(F.mobile ? '.mbar [data-chat]' : '.qa-launch');
                for (const q of questions) {
                    const n = replies.length;
                    await warm.fill('.qa-f input', q);
                    await warm.keyboard.press('Enter');
                    for (let k = 0; k < 70 && replies.length === n; k++) await sleep(500);
                    await sleep(400);
                }
                // The chat itself is not kept (bookings made on the call stay in the demo ERP calendar)
                await warm.evaluate((id) => { localStorage.removeItem(`qdemo-chat-${id}`); }, d.id);
            } catch (e) { console.warn('[video] agent warm-up:', e.message); }
            await warm.close().catch(() => { });
            return replies;
        };
        onProgress('agent');
        // Harper answers in ~8–10 s: ask the chat question first, then replay her real answer quickly on camera
        const agentAnswer = scenes.some(s => s.id === 'agent') ? (await askAgent([script.chatQuestion || 'Hi, how can I book an appointment?']))[0] || null : null;

        // Example call: the caller asks, then books the first time offered; Harper's answers are the agent's real ones
        const ci = scenes.findIndex(s => s.id === 'call');
        let callTurns = null;
        if (ci >= 0) {
            const male = require('./voice').isMale(d.erp?.agentName);
            // The narration follows one female customer ("she"): the caller is always that woman. Her voice is not
            // the female receptionist's (Katie), so the two still sound different.
            const caller = { voice: 'Telnyx.Ultra.2747b6cf-fa34-460c-97db-267566918881', name: 'Sarah Miller' };
            // One exchange keeps the video short: the caller asks and gives what Harper needs to book in the same breath
            const ask = `${(script.callQuestion || 'Hi, I would like to book an appointment.').replace(/\s*$/, '')} I'm ${caller.name}, 555-0142, your first opening works.`;
            const replies = (await askAgent([ask])).map(r => { try { return JSON.parse(r).reply || ''; } catch (_) { return ''; } });
            // Spoken reply: only the sentence that gives the time (the point of the call), ≤ ~150 characters
            const short = (t) => {
                const ss = (String(t).replace(/\b(\d+)\.(\d)/g, '$1,$2').match(/[^.!?]+[.!?]+/g) || [String(t)]).map(x => x.trim());
                const pick = ss.find(x => /\d/.test(x) && /book|confirm|schedul|set (you )?(up|for)|appointment|see you|reserved|opening|available/i.test(x)) || ss[0];
                if (pick.length <= 150) return pick;
                const cut = pick.slice(0, 150), k = Math.max(cut.lastIndexOf(', and'), cut.lastIndexOf(';'), cut.lastIndexOf(', '), cut.lastIndexOf(' and '));
                return `${(k > 60 ? cut.slice(0, k) : cut.slice(0, cut.lastIndexOf(' '))).replace(/[,;\s]+$/, '')}.`;
            };
            if (replies.length >= 1 && replies[0]) {
                callTurns = [
                    { role: 'assistant', text: `${String(d.clinicName || '').replace(/,?\s*(inc|ltd|llc|corp)\.?$/i, '')}, this is ${d.erp?.agentName || 'Alex'}, how can I help?` },
                    { role: 'user', text: ask },
                    { role: 'assistant', text: short(replies[0]) }
                ].map(t => ({ ...t, voice: t.role === 'assistant' ? (male ? 'Azure.en-US-AndrewNeural' : VOICE) : caller.voice }));
            }
        }

        onProgress('voice');
        const wav = async (src, dst) => run(['-y', '-i', src, '-ar', '48000', '-ac', '2', dst]);
        const silence = async (sec, dst) => run(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(sec), dst]);
        // One take per sentence: we know when each sentence starts, and its on-screen action fires right then
        const GAP = 0.3;
        await silence(GAP, path.join(dir, 'gap.wav'));
        const beatsOf = (s) => (s.beats && s.beats.length ? s.beats : [{ cue: 'none', text: s.text }]);
        await Promise.all(scenes.flatMap((s, i) => beatsOf(s).map((b, j) => tts(b.text, path.join(dir, `b${i}_${j}.mp3`)))));
        for (let i = 0; i < scenes.length; i++) {
            const parts = []; const at = {}; const lines = [];
            let t = LEAD_IN;
            const beats = beatsOf(scenes[i]);
            for (let j = 0; j < beats.length; j++) {
                const f = path.join(dir, `b${i}_${j}.wav`);
                await wav(path.join(dir, `b${i}_${j}.mp3`), f);
                if (beats[j].cue !== 'none' && at[beats[j].cue] === undefined) at[beats[j].cue] = Math.round(t * 1000);
                const bd = await durationOf(f);
                lines.push({ start: t, end: t + bd, text: beats[j].text });
                parts.push(f); t += bd;
                if (j < beats.length - 1) { parts.push(path.join(dir, 'gap.wav')); t += GAP; }
            }
            fs.writeFileSync(path.join(dir, `n${i}.txt`), parts.map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
            audio[i] = path.join(dir, `a${i}.wav`);
            await run(['-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, `n${i}.txt`), '-c', 'copy', audio[i]]);
            scenes[i] = { ...scenes[i], cues: at, lines };
        }
        if (callTurns) {
            // Narration, a short pause, then the call: one track for the scene, with the moment each line starts
            await Promise.all(callTurns.map((t, k) => tts(t.text, path.join(dir, `c${k}.mp3`), t.voice).catch(() => tts(t.text, path.join(dir, `c${k}.mp3`), 'Telnyx.Ultra.79f8b5fb-2cc8-479a-80df-29f7a7cf1a3e'))));
            const pieces = [];
            let t = LEAD_IN + await durationOf(audio[ci]);
            await wav(audio[ci], path.join(dir, 'cn.wav')); pieces.push(path.join(dir, 'cn.wav'));
            await silence(1.1, path.join(dir, 's0.wav')); pieces.push(path.join(dir, 's0.wav')); t += 1.1;
            await silence(0.45, path.join(dir, 'sg.wav'));
            const timeline = [];
            for (let k = 0; k < callTurns.length; k++) {
                const f = path.join(dir, `c${k}.wav`);
                await wav(path.join(dir, `c${k}.mp3`), f);
                const dur = await durationOf(f);
                timeline.push({ at: Math.round(t * 1000), dur: Math.round(dur * 1000), role: callTurns[k].role, text: callTurns[k].text });
                scenes[ci].lines.push({ start: t, end: t + dur, text: callTurns[k].text, who: callTurns[k].role === 'assistant' ? (d.erp?.agentName || 'Alex') : 'Caller' });
                pieces.push(f); t += dur;
                if (k < callTurns.length - 1) { pieces.push(path.join(dir, 'sg.wav')); t += 0.45; }
            }
            fs.writeFileSync(path.join(dir, 'call.txt'), pieces.map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
            audio[ci] = path.join(dir, 'call.wav');
            await run(['-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'call.txt'), '-c', 'copy', audio[ci]]);
            plan.call.timeline = timeline;
        }
        // The chat scene lasts as long as its action, not a fixed time (a fixed 17 s left ~8 s of still screen):
        // open the chat and the field (~3.6 s with the finger moves), type the question (~45 ms a character),
        // the answer (replayed after 0.9 s), then ~3.5 s to read it
        const chatMin = 9.6 + String(script.chatQuestion || 'Hi, how can I book an appointment?').length * 0.045;
        for (let i = 0; i < scenes.length; i++) durs.push(Math.max(scenes[i].id === 'agent' ? chatMin : 0, LEAD_IN + await durationOf(audio[i]) + TAIL));
        if (ci >= 0 && !callTurns) { durs.splice(ci, 1); audio.splice(ci, 1); scenes.splice(ci, 1); }   // no answers: skip the call scene

        onProgress('recording');
        // Every scene is recorded frame by frame on its own clock (real-time capture gave 2–20 frames per second on
        // the server). Scenes are independent: several are recorded at once to keep the render time down.
        let finished = 0;
        // The ERP inbox shows the chat the agent scene just had (same browser storage): ERP waits for it
        let chatDone; const chatGate = new Promise(r => { chatDone = r; });
        if (!scenes.some(s => s.id === 'agent')) chatDone();
        const recordScene = async (i) => {
            const sc = plan[scenes[i].id];
            if (scenes[i].id === 'erp') await chatGate;
            const page = await (sc.html ? cardCtx : ctx).newPage();
            if (scenes[i].id === 'agent' && agentAnswer) await page.route('**/api/demos/*/agent', async (route) => { await sleep(900); await route.fulfill({ status: 200, contentType: 'application/json', body: agentAnswer }); });
            // Never place a real call from the renderer (it would use one of the demo's 5 calls)
            await page.route('**/api/demos/*/voice/**', (route) => route.abort());
            if (sc.html) { await page.setContent(sc.html, { waitUntil: 'networkidle' }).catch(() => { }); await page.evaluate(() => document.fonts.ready).catch(() => { }); }
            else {
                // Pages with a map or live data never reach "network idle": wait for the content itself, retry a failed load
                const ready = { site: '#top h1', agent: '#top h1', call: '#top h1', erp: F.mobile ? '.tabs [data-nav]' : '.side .nav-item' }[scenes[i].id] || 'body';
                for (let k = 0; k < 3; k++) {
                    await page.goto(sc.url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
                    const ok = await page.waitForSelector(ready, { timeout: 20000 }).then(() => true).catch(() => false);
                    if (ok && !(await page.$('.notfound'))) break;
                    await sleep(1500);
                }
                await page.waitForLoadState('load', { timeout: 15000 }).catch(() => { });
                await sleep(1800);
                await prepare(page, F);
                await page.evaluate(() => document.querySelectorAll('.reveal').forEach(e => e.classList.add('in'))).catch(() => { });
            }
            if (sc.html) await page.evaluate(() => document.querySelectorAll('.in').forEach(e => { e.style.animationPlayState = 'paused'; })).catch(() => { });
            const t1 = Date.now();
            const stats = await recordFrames(page, path.join(dir, `v${i}.mp4`), durs[i], async (ms, vclock) => {
                if (burn) await burnCaptions(page, cueChunks((scenes[i].lines || []).filter(l => !l.who), 40), sc.html ? 50 : 18, sc.html ? '9%' : ['site', 'booking'].includes(scenes[i].id) ? '12%' : '19%');
                if (sc.html) return page.evaluate(() => document.querySelectorAll('.in').forEach(e => { e.style.animationPlayState = 'running'; })).catch(() => { });
                const clk = vclock;
                // at(cue, lead): waits until `lead` ms before the sentence with that cue starts (false when the script has no such cue)
                const cues = scenes[i].cues || {};
                const at = async (cue, lead = 0) => { if (cues[cue] === undefined) return false; const wait = cues[cue] - lead - clk.now(); if (wait > 0) await clk.sleep(wait); return true; };
                await sc.act(page, ms, at, clk);
            }, F);
            if (stats) console.log(`[video] ${scenes[i].id}: ${stats.frames} frames, ${stats.shots} captures, ${((Date.now() - t1) / 1000).toFixed(1)} s`);
            await page.close();
            if (scenes[i].id === 'agent') chatDone();
            onProgress(`scene ${++finished}/${scenes.length}`);
        };
        const PARALLEL = Math.max(1, Number(process.env.DEMO_VIDEO_PARALLEL) || 3);
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(PARALLEL, scenes.length) }, async () => { while (next < scenes.length) await recordScene(next++); }));
    } finally { await browser.close().catch(() => { }); }

    onProgress('editing');
    // Narration: each scene's audio delayed by LEAD_IN and padded to the scene length
    const aParts = [];
    for (let i = 0; i < scenes.length; i++) {
        const f = path.join(dir, `p${i}.wav`);
        await run(['-y', '-i', audio[i], '-af', `adelay=${LEAD_IN * 1000}:all=1,apad=whole_dur=${durs[i].toFixed(3)},atrim=0:${durs[i].toFixed(3)}`, '-ar', '48000', '-ac', '2', f]);
        aParts.push(f);
    }
    fs.writeFileSync(path.join(dir, 'v.txt'), scenes.map((_, i) => `file '${path.join(dir, `v${i}.mp4`).replace(/\\/g, '/')}'`).join('\n'));
    fs.writeFileSync(path.join(dir, 'a.txt'), aParts.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
    await run(['-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'a.txt'), '-c:a', 'aac', '-b:a', '160k', path.join(dir, 'voice.m4a')]);
    await run(['-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'v.txt'), '-i', path.join(dir, 'voice.m4a'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'copy', '-movflags', '+faststart', '-shortest', out]);
    const total = durs.reduce((a, b) => a + b, 0);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { }
    // Closed captions: every spoken line at its exact time (scene start + its offset in the scene's narration)
    const cues = [];
    let offset = 0;
    scenes.forEach((s, i) => { (s.lines || []).forEach(l => cues.push({ ...l, start: offset + l.start, end: Math.min(offset + l.end, offset + durs[i]) })); offset += durs[i]; });
    const vtt = toVtt(cues);
    return { out, vtt, format: F.name, burned: burn, seconds: Math.round(total), scenes: scenes.map((s, i) => ({ id: s.id, seconds: +durs[i].toFixed(1), cues: s.cues || {} })) };
}

/** Spoken lines → caption chunks of about `perCue` characters, timed by their share of the characters. */
function cueChunks(lines, perCue = 80) {
    const out = [];
    for (const l of lines) {
        const text = String(l.text || '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const full = l.who ? `${l.who}: ${text}` : text;
        const words = full.split(' ');
        const k = Math.max(1, Math.ceil(full.length / perCue));
        const target = full.length / k;
        const groups = [[]];
        let len = 0;
        for (const w of words) {
            if (len > 0 && len + w.length / 2 > target * groups.length && groups.length < k) groups.push([]);
            groups[groups.length - 1].push(w); len += w.length + 1;
        }
        const total = groups.reduce((a, g) => a + g.join(' ').length, 0) || 1;
        let t = l.start;
        for (const g of groups) {
            const txt = g.join(' ');
            const d = (l.end - l.start) * (txt.length / total);
            out.push({ start: t, end: t + d, text: txt });
            t += d;
        }
    }
    return out;
}

/** WebVTT: long sentences are cut into cues of 2 short lines, timed by their share of the characters. */
function toVtt(lines) {
    const ts = (s) => { const ms = Math.max(0, Math.round(s * 1000)); const h = Math.floor(ms / 3600e3), m = Math.floor(ms / 60e3) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`; };
    const wrap = (txt, max = 42) => { const out = []; let cur = ''; for (const w of txt.split(/\s+/)) { if (cur && (cur + ' ' + w).length > max) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w; } if (cur) out.push(cur); return out; };
    const out = ['WEBVTT', ''];
    let n = 1;
    for (const l of lines) {
        const text = String(l.text || '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        // Same amount of text in every cue (no orphan "your business." at the end)
        const full = l.who ? `${l.who}: ${text}` : text;
        const words = full.split(' ');
        const k = Math.max(1, Math.ceil(full.length / 80));
        const target = full.length / k;
        const groups = [[]];
        let len = 0;
        for (const w of words) {
            if (len > 0 && len + w.length / 2 > target * groups.length && groups.length < k) groups.push([]);
            groups[groups.length - 1].push(w); len += w.length + 1;
        }
        const chunks = groups.map(g => wrap(g.join(' '), Math.max(24, Math.ceil(g.join(' ').length / 2) + 6)));
        const total = chunks.reduce((a, c) => a + c.join(' ').length, 0) || 1;
        let t = l.start;
        for (const c of chunks) {
            const len = (l.end - l.start) * (c.join(' ').length / total);
            out.push(String(n++), `${ts(t)} --> ${ts(t + len)}`, ...c, '');
            t += len;
        }
    }
    return out.join('\n');
}

/**
 * Their current home page as a customer sees it on a phone: 3 screens + what the page offers on the first one.
 * Only what is plainly there (the script may not say something is missing from the site). Null when it cannot be shown.
 */
async function lookAtSite(url) {
    if (!/^https?:\/\//i.test(url || '')) return null;
    const F = FORMATS.vertical;
    const browser = await launch();
    try {
        const ctx = await browser.newContext({ viewport: { width: F.vw, height: F.vh }, deviceScaleFactor: 1.5, locale: 'en-US', isMobile: true, hasTouch: true, userAgent: MOBILE_UA, ignoreHTTPSErrors: true });
        const page = await ctx.newPage();
        const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null);
        if (!res || res.status() >= 400) return null;
        await page.waitForLoadState('load', { timeout: 15000 }).catch(() => { });
        await sleep(3500);
        await page.addStyleTag({ content: '[class*="cookie" i],[id*="cookie" i],[class*="consent" i],[id*="consent" i],[class*="gdpr" i],[id*="gdpr" i]{display:none!important}' }).catch(() => { });
        await clearPanels(page);
        const observed = await page.evaluate(() => {
            const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 8 && r.height > 8 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > .1 ? r : null; };
            const txt = (e) => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
            const all = [...document.querySelectorAll('a,button,[role=button]')].map(e => [e, vis(e)]).filter(x => x[1]);
            const form = [...document.querySelectorAll('form')].map(f => [f, vis(f)]).find(([f, r]) => r && f.querySelector('input[type=email],input[type=tel],textarea'));
            return {
                headline: [...document.querySelectorAll('h1,h2')].filter(vis).map(txt).find(Boolean) || '',
                buttonsOnFirstScreen: [...new Set(all.filter(([, r]) => r.top >= 0 && r.bottom <= innerHeight && r.left >= 0).map(([e]) => txt(e)).filter(Boolean))].slice(0, 12),
                phoneTappableOnFirstScreen: all.some(([e, r]) => r.top >= 0 && r.bottom <= innerHeight && /^tel:/i.test(e.getAttribute('href') || '')),
                screensToScrollBeforeContactForm: form ? +(((form[1].top + scrollY) / innerHeight).toFixed(1)) : null,
                pageLengthInScreens: +((document.body.scrollHeight / innerHeight).toFixed(1)),
                pageWiderThanScreen: document.documentElement.scrollWidth > innerWidth + 20
            };
        }).catch(() => null);
        const shots = [];
        for (let k = 0; k < 3; k++) {
            if (k) { await page.evaluate((k) => scrollTo(0, innerHeight * k * .9), k).catch(() => { }); await sleep(1200); }
            const b = await page.screenshot({ type: 'jpeg', quality: 70, timeout: 15000 }).catch(() => null);
            if (b) shots.push(b.toString('base64'));
        }
        // A security check or an empty page is not their site
        const text = await page.evaluate(() => document.body.innerText.slice(0, 600)).catch(() => '');
        if (!observed || !shots.length || text.trim().length < 60 || /verify you are human|checking your browser|just a moment|access denied|attention required|captcha/i.test(text)) return null;
        return { observed, shots };
    } catch (e) { console.warn('[video] look at site:', e.message); return null; } finally { await browser.close().catch(() => { }); }
}

module.exports = { renderVideo, lookAtSite, FORMATS, _tts: tts, _toVtt: toVtt, _cueChunks: cueChunks, _recordFrames: recordFrames, _scenePlan: scenePlan, _prepare: prepare, _burnCaptions: burnCaptions };
