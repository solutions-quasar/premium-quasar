/**
 * Demo editor › Marque › "Logo": how the logo shows on the demo site (chip behind it, colour, size on computer and
 * phone, a version for dark backgrounds, the name beside it) + automatic cut-out of a logo's plain background.
 * Stored on the demo: logo = { … } (read by /demo/template-loader.js). Saved on the demo right away.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const LOGO_DEFAULTS = { bg: 'none', shape: 'rounded', pad: 6, color: 'original', h: 64, hm: 48, darkUrl: '', show: 'logo' };

const CSS = `
.dl{margin-top:18px;border-top:1px solid var(--border);padding-top:16px}
.dl-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px 14px;align-items:end;margin-top:10px}
.dl-f label{display:flex;justify-content:space-between;font-size:.74rem;color:var(--text-muted);margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em}
.dl-f select{width:100%;height:40px;margin:0;padding:0 10px}
.dl-f input[type=range]{width:100%;accent-color:var(--gold)}
.dl-pv{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}
.dl-pv div{flex:1;min-width:200px;min-height:92px;border-radius:12px;display:flex;align-items:center;justify-content:space-between;padding:12px 16px;box-sizing:border-box;border:1px solid var(--border)}
.dl-pv .dk{background:linear-gradient(135deg,#1b1d22,#0a0b0d)}.dl-pv .lt{background:#fff}
.dl-pv small{font-size:.7rem;opacity:.6}
.dl-chip{display:inline-flex;align-items:center;gap:8px;line-height:0}
.dl-chip img{width:auto;object-fit:contain}
.dl-chip b{font-size:.95rem;line-height:1}
.dl-status{font-size:.78rem;color:var(--text-muted);min-height:1.1em}.dl-status.ok{color:#3ecf8e}.dl-status.bad{color:#fca5a5}
.dl-crop-ov{position:fixed;inset:0;z-index:10000;background:rgba(5,7,10,.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:16px}
.dl-crop-card{width:min(760px,95vw);max-height:92vh;background:#12141a;border:1px solid var(--border,rgba(255,255,255,.12));border-radius:16px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.65);color:var(--text-main,#f4f4f6)}
.dl-crop-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid var(--border,rgba(255,255,255,.1))}
.dl-crop-head h3{margin:0;font-size:1rem;font-weight:700;display:flex;align-items:center;gap:8px}
.dl-crop-body{padding:16px 18px;overflow:auto;display:flex;flex-direction:column;gap:14px}
.dl-crop-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.dl-crop-stage{position:relative;display:flex;align-items:center;justify-content:center;min-height:240px;max-height:48vh;padding:18px;border-radius:12px;border:1px solid var(--border,rgba(255,255,255,.1));overflow:hidden;background-color:#15181f;background-image:linear-gradient(45deg,#1d212a 25%,transparent 25%),linear-gradient(-45deg,#1d212a 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#1d212a 75%),linear-gradient(-45deg,transparent 75%,#1d212a 75%);background-size:20px 20px;background-position:0 0,0 10px,10px -10px,-10px 0}
.dl-crop-wrap{position:relative;display:inline-block;line-height:0;user-select:none;touch-action:none;max-width:100%}
.dl-crop-wrap canvas{display:block;max-width:100%;max-height:42vh;width:auto;height:auto;pointer-events:none}
.dl-crop-box{position:absolute;border:2px solid var(--gold,#DFA53A);box-shadow:0 0 0 9999px rgba(0,0,0,.64);cursor:move;box-sizing:border-box;background:transparent}
.dl-crop-grid{position:absolute;inset:0;pointer-events:none}
.dl-crop-grid::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 33.2%,rgba(255,255,255,.22) 33.3%,rgba(255,255,255,.22) 33.6%,transparent 33.7%,transparent 66.5%,rgba(255,255,255,.22) 66.6%,rgba(255,255,255,.22) 66.9%,transparent 67%)}
.dl-crop-grid::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 33.2%,rgba(255,255,255,.22) 33.3%,rgba(255,255,255,.22) 33.6%,transparent 33.7%,transparent 66.5%,rgba(255,255,255,.22) 66.6%,rgba(255,255,255,.22) 66.9%,transparent 67%)}
.dl-crop-h{position:absolute;width:12px;height:12px;border-radius:3px;background:#fff;border:2px solid var(--gold,#DFA53A);box-shadow:0 1px 4px rgba(0,0,0,.5);transform:translate(-50%,-50%)}
.dl-crop-h[data-h=nw]{left:0;top:0;cursor:nwse-resize}
.dl-crop-h[data-h=n]{left:50%;top:0;cursor:ns-resize}
.dl-crop-h[data-h=ne]{left:100%;top:0;cursor:nesw-resize}
.dl-crop-h[data-h=e]{left:100%;top:50%;cursor:ew-resize}
.dl-crop-h[data-h=se]{left:100%;top:100%;cursor:nwse-resize}
.dl-crop-h[data-h=s]{left:50%;top:100%;cursor:ns-resize}
.dl-crop-h[data-h=sw]{left:0;top:100%;cursor:nesw-resize}
.dl-crop-h[data-h=w]{left:0;top:50%;cursor:ew-resize}
.dl-crop-pv{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.dl-crop-pvbox{flex:1;min-width:170px;height:68px;border-radius:10px;display:flex;align-items:center;justify-content:space-between;padding:8px 14px;border:1px solid var(--border,rgba(255,255,255,.1));box-sizing:border-box}
.dl-crop-pvbox.dk{background:linear-gradient(135deg,#1b1d22,#0a0b0d);color:#fff}
.dl-crop-pvbox.lt{background:#fff;color:#111}
.dl-crop-pvbox small{font-size:.7rem;opacity:.65}
.dl-crop-pvbox canvas{max-height:50px;max-width:160px;width:auto;height:auto;object-fit:contain}
.dl-crop-dims{font-size:.78rem;color:var(--text-muted);font-variant-numeric:tabular-nums}
.dl-crop-err{font-size:.82rem;color:#fca5a5;min-height:1em}
.dl-crop-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 18px;border-top:1px solid var(--border,rgba(255,255,255,.1));background:rgba(255,255,255,.02)}
`;

export function logoBlock() { return `<div class="dl" id="dl-root"></div>`; }

// ---------- image helpers: load via backend proxy, background removal, tight-bounds detection & crop ----------
async function fetchLogoCanvas(url, getToken, apiBase) {
    const res = /^data:image\//i.test(url)
        ? await fetch(url)
        : await fetch(`${apiBase}/api/demos/fetch-image?url=${encodeURIComponent(url)}`, { headers: { Authorization: `Bearer ${await getToken()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    const blob = await res.blob();
    let imgEl = null;
    try {
        imgEl = await createImageBitmap(blob);
    } catch (_) {
        const objUrl = URL.createObjectURL(blob);
        try {
            imgEl = await new Promise((ok, ko) => {
                const i = new Image();
                i.onload = () => ok(i);
                i.onerror = () => ko(new Error(L('Image illisible.', 'Unreadable image.')));
                i.src = objUrl;
            });
        } finally { URL.revokeObjectURL(objUrl); }
    }
    let W = imgEl.naturalWidth || imgEl.width;
    let H = imgEl.naturalHeight || imgEl.height;
    if (/svg/i.test(blob.type) && Math.max(W, H) > 0 && Math.max(W, H) < 600) {
        const sc = 600 / Math.max(W, H);
        W = Math.round(W * sc);
        H = Math.round(H * sc);
    }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    cv.getContext('2d', { willReadFrequently: true }).drawImage(imgEl, 0, 0, W, H);
    if (typeof imgEl.close === 'function') imgEl.close();
    return { cv, W, H };
}

function removePlainBackground(cv) {
    const W = cv.width, H = cv.height;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const im = g.getImageData(0, 0, W, H), p = im.data;
    const at = (x, y) => (y * W + x) * 4;
    const corners = [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]].map(([x, y]) => [p[at(x, y)], p[at(x, y) + 1], p[at(x, y) + 2], p[at(x, y) + 3]]);
    const alreadyTransparent = corners.every(c => c[3] < 20);
    if (!alreadyTransparent) {
        const bg = corners.sort((a, b) => corners.filter(c => Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) < 30).length - corners.filter(c => Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) < 30).length)[0];
        const dist = (i) => Math.hypot(p[i] - bg[0], p[i + 1] - bg[1], p[i + 2] - bg[2]);
        const TOL = 38, SOFT = 80;
        const seen = new Uint8Array(W * H), stack = [];
        for (let x = 0; x < W; x++) { stack.push(x, 0, x, H - 1); }
        for (let y = 0; y < H; y++) { stack.push(0, y, W - 1, y); }
        while (stack.length) {
            const y = stack.pop(), x = stack.pop();
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const k = y * W + x;
            if (seen[k]) continue;
            const i = k * 4, d = dist(i);
            if (d > SOFT) continue;
            seen[k] = 1;
            p[i + 3] = d <= TOL ? 0 : Math.round(p[i + 3] * (d - TOL) / (SOFT - TOL));
            if (d <= TOL) stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
        }
        g.putImageData(im, 0, 0);
    }
    return { alreadyTransparent, im, g };
}

function detectTightBounds(cv, padPct = 0.025) {
    const W = cv.width, H = cv.height;
    const p = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const at = (x, y) => (y * W + x) * 4;
    const step = Math.max(1, Math.floor(Math.max(W, H) / 64));
    const samples = [];
    for (let x = 0; x < W; x += step) {
        for (const y of [0, H - 1]) { const i = at(x, y); samples.push([p[i], p[i + 1], p[i + 2], p[i + 3]]); }
    }
    for (let y = step; y < H - 1; y += step) {
        for (const x of [0, W - 1]) { const i = at(x, y); samples.push([p[i], p[i + 1], p[i + 2], p[i + 3]]); }
    }
    const transpCount = samples.filter(c => c[3] < 24).length;
    let isFg;
    if (transpCount >= samples.length * 0.7) {
        isFg = (i) => p[i + 3] >= 20;
    } else {
        const opaque = samples.filter(c => c[3] >= 24);
        const bg = opaque.sort((a, b) => opaque.filter(c => Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) < 30).length - opaque.filter(c => Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) < 30).length)[0];
        if (!bg || opaque.filter(c => Math.hypot(c[0] - bg[0], c[1] - bg[1], c[2] - bg[2]) < 30).length < samples.length * 0.5) {
            return { x: 0, y: 0, w: W, h: H };
        }
        isFg = (i) => p[i + 3] >= 24 && Math.hypot(p[i] - bg[0], p[i + 1] - bg[1], p[i + 2] - bg[2]) > 26;
    }
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            if (isFg(at(x, y))) {
                if (x < x0) x0 = x; if (x > x1) x1 = x;
                if (y < y0) y0 = y; if (y > y1) y1 = y;
            }
        }
    }
    if (x1 < x0 || y1 < y0) return { x: 0, y: 0, w: W, h: H };
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    const pad = Math.max(2, Math.round(Math.max(cw, ch) * padPct));
    const nx = Math.max(0, x0 - pad), ny = Math.max(0, y0 - pad);
    const nx2 = Math.min(W, x1 + 1 + pad), ny2 = Math.min(H, y1 + 1 + pad);
    return { x: nx, y: ny, w: nx2 - nx, h: ny2 - ny };
}

export async function cutOut(url, getToken, apiBase) {
    const { cv, W, H } = await fetchLogoCanvas(url, getToken, apiBase);
    const { im } = removePlainBackground(cv);
    const p = im.data, at = (x, y) => (y * W + x) * 4;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (p[at(x, y) + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) throw new Error(L('Le détourage a tout effacé : logo trop proche de son fond.', 'The cut-out removed everything: the logo is too close to its background.'));
    const m = 4, sx = Math.max(0, x0 - m), sy = Math.max(0, y0 - m);
    const cw = Math.min(W, x1 + 1 + m) - sx, ch = Math.min(H, y1 + 1 + m) - sy;
    const out = document.createElement('canvas'); out.width = cw; out.height = ch;
    out.getContext('2d').drawImage(cv, sx, sy, cw, ch, 0, 0, cw, ch);
    return new Promise((ok) => out.toBlob(ok, 'image/png'));
}

function openCropModal({ url, getToken, apiBase, onApply }) {
    document.querySelector('.dl-crop-ov')?.remove();
    const ov = document.createElement('div');
    ov.className = 'dl-crop-ov';
    ov.innerHTML = `
        <div class="dl-crop-card" role="dialog" aria-modal="true" aria-label="${L('Recadrer le logo', 'Crop logo')}">
            <div class="dl-crop-head">
                <h3><span class="material-icons" style="font-size:20px;color:var(--gold,#DFA53A)">crop</span>${L('Recadrer le logo', 'Crop logo')}</h3>
                <button type="button" class="icon-btn" data-cx title="${L('Fermer', 'Close')}"><span class="material-icons">close</span></button>
            </div>
            <div class="dl-crop-body">
                <div class="text-muted" style="font-size:.82rem;line-height:1.45">${L('Glissez les poignées jaunes pour rogner l’espace inutile autour du logo, ou cliquez sur « Auto-ajuster au logo ».', 'Drag the yellow handles to trim empty space around the logo, or click "Auto-fit to logo".')}</div>
                <div class="dl-crop-tools">
                    <button type="button" class="btn btn-secondary btn-sm" data-cact="auto"><span class="material-icons" style="font-size:15px">auto_fix_high</span> ${L('Auto-ajuster au logo', 'Auto-fit to logo')}</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-cact="square">${L('Carré (1:1)', 'Square (1:1)')}</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-cact="wide">${L('Horizontal (2:1)', 'Wide (2:1)')}</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-cact="all">${L('Tout sélectionner', 'Select all')}</button>
                </div>
                <div class="dl-crop-stage">
                    <div class="dl-crop-wrap" hidden>
                        <div class="dl-crop-box">
                            <div class="dl-crop-grid"></div>
                            ${['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(h => `<div class="dl-crop-h" data-h="${h}"></div>`).join('')}
                        </div>
                    </div>
                    <div class="dl-crop-loading text-muted" style="font-size:.86rem">${L('Chargement du logo…', 'Loading logo…')}</div>
                </div>
                <div class="dl-crop-pv">
                    <div class="dl-crop-pvbox dk"><small>${L('Sur fond sombre', 'On dark')}</small><canvas data-pv="dk"></canvas></div>
                    <div class="dl-crop-pvbox lt"><small>${L('Sur fond clair', 'On light')}</small><canvas data-pv="lt"></canvas></div>
                </div>
                <label style="display:inline-flex;align-items:center;gap:8px;font-size:.84rem;cursor:pointer">
                    <input type="checkbox" id="dl-crop-rmbg"> ${L('Détourer aussi le fond uni (rendre le fond transparent)', 'Also remove plain background (make background transparent)')}
                </label>
                <div class="dl-crop-err"></div>
            </div>
            <div class="dl-crop-foot">
                <span class="dl-crop-dims">—</span>
                <div style="display:flex;gap:8px">
                    <button type="button" class="btn btn-secondary btn-sm" data-cx>${L('Annuler', 'Cancel')}</button>
                    <button type="button" class="btn btn-primary btn-sm" data-apply disabled style="display:inline-flex;align-items:center;gap:6px"><span class="material-icons" style="font-size:16px">check</span>${L('Appliquer le recadrage', 'Apply crop')}</button>
                </div>
            </div>
        </div>`;
    document.body.appendChild(ov);

    const wrap = ov.querySelector('.dl-crop-wrap');
    const cbox = ov.querySelector('.dl-crop-box');
    const loader = ov.querySelector('.dl-crop-loading');
    const dims = ov.querySelector('.dl-crop-dims');
    const errEl = ov.querySelector('.dl-crop-err');
    const applyBtn = ov.querySelector('[data-apply]');
    const pvCvs = [ov.querySelector('[data-pv="dk"]'), ov.querySelector('[data-pv="lt"]')];

    let srcCv = null, W = 0, H = 0;
    let box = { x: 0, y: 0, w: 0, h: 0 };
    const close = () => { removeEventListener('keydown', onKey); ov.remove(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', onKey);
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-cx]')) close(); });

    function syncUI() {
        if (!srcCv) return;
        cbox.style.left = `${(box.x / W * 100).toFixed(4)}%`;
        cbox.style.top = `${(box.y / H * 100).toFixed(4)}%`;
        cbox.style.width = `${(box.w / W * 100).toFixed(4)}%`;
        cbox.style.height = `${(box.h / H * 100).toFixed(4)}%`;
        const cw = Math.max(1, Math.round(box.w)), ch = Math.max(1, Math.round(box.h));
        dims.textContent = `${cw} × ${ch} px (${L('original', 'original')} : ${W} × ${H})`;
        const sc = Math.min(200 / cw, 50 / ch, 1);
        const pw = Math.max(1, Math.round(cw * sc)), ph = Math.max(1, Math.round(ch * sc));
        pvCvs.forEach(c => {
            c.width = pw; c.height = ph;
            c.getContext('2d').drawImage(srcCv, Math.round(box.x), Math.round(box.y), cw, ch, 0, 0, pw, ph);
        });
    }

    const fitAspect = (ratio) => {
        if (!srcCv) return;
        const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        let nw = box.w, nh = Math.round(nw / ratio);
        if (nh < box.h) { nh = box.h; nw = Math.round(nh * ratio); }
        const sc = Math.min(1, W / nw, H / nh);
        nw = Math.max(12, Math.round(nw * sc));
        nh = Math.max(12, Math.round(nh * sc));
        box = {
            x: Math.max(0, Math.min(W - nw, Math.round(cx - nw / 2))),
            y: Math.max(0, Math.min(H - nh, Math.round(cy - nh / 2))),
            w: nw, h: nh
        };
        syncUI();
    };

    ov.querySelectorAll('[data-cact]').forEach(btn => btn.addEventListener('click', () => {
        if (!srcCv) return;
        const a = btn.dataset.cact;
        if (a === 'auto') { box = detectTightBounds(srcCv, 0.025); syncUI(); }
        else if (a === 'all') { box = { x: 0, y: 0, w: W, h: H }; syncUI(); }
        else if (a === 'square') fitAspect(1);
        else if (a === 'wide') fitAspect(2);
    }));

    let drag = null;
    wrap.addEventListener('pointerdown', (e) => {
        if (!srcCv) return;
        const rect = srcCv.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const hEl = e.target.closest('.dl-crop-h');
        const mode = hEl ? hEl.dataset.h : e.target.closest('.dl-crop-box') ? 'move' : 'new';
        const ix = Math.max(0, Math.min(W, (e.clientX - rect.left) * (W / rect.width)));
        const iy = Math.max(0, Math.min(H, (e.clientY - rect.top) * (H / rect.height)));
        drag = { mode, sx: e.clientX, sy: e.clientY, start: { ...box }, rect, ix, iy };
        wrap.setPointerCapture(e.pointerId);
        e.preventDefault();
    });
    wrap.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const { mode, sx, sy, start, rect, ix, iy } = drag;
        const dx = (e.clientX - sx) * (W / rect.width);
        const dy = (e.clientY - sy) * (H / rect.height);
        const MIN = Math.min(20, W, H);
        if (mode === 'move') {
            box = {
                x: Math.max(0, Math.min(W - start.w, start.x + dx)),
                y: Math.max(0, Math.min(H - start.h, start.y + dy)),
                w: start.w, h: start.h
            };
        } else if (mode === 'new') {
            const cx = Math.max(0, Math.min(W, (e.clientX - rect.left) * (W / rect.width)));
            const cy = Math.max(0, Math.min(H, (e.clientY - rect.top) * (H / rect.height)));
            const x1 = Math.min(ix, cx), y1 = Math.min(iy, cy);
            const x2 = Math.max(ix, cx), y2 = Math.max(iy, cy);
            if (x2 - x1 >= MIN && y2 - y1 >= MIN) box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        } else {
            let l = start.x, t = start.y, r = start.x + start.w, b = start.y + start.h;
            if (mode.includes('w')) l = Math.max(0, Math.min(r - MIN, start.x + dx));
            if (mode.includes('e')) r = Math.min(W, Math.max(l + MIN, start.x + start.w + dx));
            if (mode.includes('n')) t = Math.max(0, Math.min(b - MIN, start.y + dy));
            if (mode.includes('s')) b = Math.min(H, Math.max(t + MIN, start.y + start.h + dy));
            box = { x: l, y: t, w: r - l, h: b - t };
        }
        syncUI();
    });
    const endDrag = () => { drag = null; };
    wrap.addEventListener('pointerup', endDrag);
    wrap.addEventListener('pointercancel', endDrag);

    applyBtn.addEventListener('click', async () => {
        if (!srcCv) return;
        errEl.textContent = '';
        applyBtn.disabled = true;
        try {
            const sx = Math.max(0, Math.round(box.x)), sy = Math.max(0, Math.round(box.y));
            const cw = Math.max(1, Math.min(W - sx, Math.round(box.w)));
            const ch = Math.max(1, Math.min(H - sy, Math.round(box.h)));
            const out = document.createElement('canvas'); out.width = cw; out.height = ch;
            out.getContext('2d', { willReadFrequently: true }).drawImage(srcCv, sx, sy, cw, ch, 0, 0, cw, ch);
            const rmbg = ov.querySelector('#dl-crop-rmbg')?.checked;
            if (rmbg) {
                const { im } = removePlainBackground(out);
                const p = im.data; let hasOpaque = false;
                for (let i = 3; i < p.length; i += 4) if (p[i] > 20) { hasOpaque = true; break; }
                if (!hasOpaque) throw new Error(L('Le détourage a tout effacé : décochez l’option ou élargissez la sélection.', 'Background removal cleared everything: uncheck the option or widen the selection.'));
            }
            const blob = await new Promise((ok) => out.toBlob(ok, 'image/png'));
            await onApply(blob, !!rmbg);
            close();
        } catch (e) {
            errEl.textContent = e.message;
            applyBtn.disabled = false;
        }
    });

    (async () => {
        try {
            const res = await fetchLogoCanvas(url, getToken, apiBase);
            srcCv = res.cv; W = res.W; H = res.H;
            wrap.prepend(srcCv);
            loader.remove();
            wrap.hidden = false;
            const tight = detectTightBounds(srcCv, 0.025);
            box = (tight.w < W * 0.92 || tight.h < H * 0.92) ? tight : { x: 0, y: 0, w: W, h: H };
            applyBtn.disabled = false;
            syncUI();
        } catch (e) {
            loader.remove();
            errEl.textContent = e.message;
        }
    })();
}

/**
 * state: { get(), set(logo) }, demo(): the form's demo, persist(logo), setLogoUrl(url): changes the demo's logo field,
 * upload(blob, name): stores a file and returns its URL, getToken, apiBase.
 */
/**
 * Light logo (white / very pale)? The demo site then shows it dark on its white menu bar (lg-tone-light), where it
 * would otherwise be invisible. Same rule as erp/backend/demos/logo-tone.js, which the server applies to PNG / SVG;
 * the browser also reads WebP (logos cut out here), so the ERP fills in what the server could not.
 */
function toneOfCanvas(cv) {
    const W = cv.width, H = cv.height, p = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const step = Math.max(1, Math.floor(Math.max(W, H) / 300));
    let edge = 0, solid = 0, sum = 0, n = 0;
    for (let x = 0; x < W; x += step) for (const y of [0, H - 1]) { edge++; if (p[(y * W + x) * 4 + 3] > 200) solid++; }
    for (let y = 0; y < H; y += step) for (const x of [0, W - 1]) { edge++; if (p[(y * W + x) * 4 + 3] > 200) solid++; }
    if (solid > edge * 0.6) return 'opaque';
    let light = 0, dark = 0;
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
        const o = (y * W + x) * 4;
        if (p[o + 3] < 128) continue;
        const L = (0.2126 * p[o] + 0.7152 * p[o + 1] + 0.0722 * p[o + 2]) / 255; n++;
        if (L > 0.72) light++; else if (L < 0.35) dark++;
    }
    if (n < 20) return null;
    const ls = light / n, ds = dark / n;   // light / mixed (own contrast, never recoloured) / dark
    return ls >= 0.8 && ds < 0.08 ? 'light' : ls >= 0.25 && ds >= 0.08 ? 'mixed' : 'dark';
}

export function mountLogo(root, { state, demo, persist, setLogoUrl, upload, getToken, apiBase, tone, saveTone }) {
    if (!root) return;
    if (!document.getElementById('dl-style')) document.head.insertAdjacentHTML('beforeend', `<style id="dl-style">${CSS}</style>`);
    let timer = null, status = '', cls = '', busy = false, before = '';
    const G = () => ({ ...LOGO_DEFAULTS, ...(state.get() || {}) });
    const show = () => { const s = root.querySelector('.dl-status'); if (s) { s.textContent = status; s.className = `dl-status ${cls}`; } };
    const save = () => {
        clearTimeout(timer); status = L('Enregistrement…', 'Saving…'); cls = ''; show();
        timer = setTimeout(async () => {
            try { const ok = await persist(G()); status = ok === false ? L('Sera enregistré avec la démo (bouton Enregistrer).', 'Will be saved with the demo (Save button).') : L('✓ Enregistré sur la démo', '✓ Saved on the demo'); cls = ok === false ? '' : 'ok'; }
            catch (e) { status = `${L('Non enregistré', 'Not saved')} : ${e.message}`; cls = 'bad'; }
            show();
        }, 600);
    };
    const set = (k, v) => { state.set({ ...G(), [k]: v }); save(); paint(); };
    // How the logo looks on a dark place and on a white one (same rules as the site)
    const look = (dark) => {
        const g = G(), d = demo();
        const src = dark && g.darkUrl ? g.darkUrl : d.logoUrl;
        const chip = g.bg === 'none' ? '' : g.bg === 'auto' ? (dark && !g.darkUrl ? '#fff' : '') : { white: '#fff', dark: '#101114', brand: d.primaryColor || '#DFA53A', glass: dark ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.04)' }[g.bg];
        const white = g.color === 'white' || (g.color === 'auto' && dark && !g.darkUrl && ['none', 'dark', 'glass'].includes(g.bg)) || (g.color === 'auto' && g.bg === 'dark');
        const filter = g.color === 'black' || (white && g.bg === 'white') ? 'brightness(0)' : white ? 'brightness(0) invert(1)' : 'none';
        const r = { rounded: 10, circle: 999, square: 0 }[g.shape] ?? 10;
        const name = g.show === 'name' || !d.logoUrl;
        return `<span class="dl-chip" style="${chip ? `background:${chip};padding:${g.pad}px ${Math.round(g.pad * 1.6)}px;border-radius:${r}px;` : ''}">${name ? `<b style="color:${dark ? '#fff' : '#111'}">${esc(d.clinicName || '')}</b>` : `<img src="${esc(src)}" alt="" style="height:${g.h}px;max-width:260px;filter:${filter}">${g.show === 'logo-name' ? `<b style="color:${dark ? '#fff' : '#111'}">${esc(d.clinicName || '')}</b>` : ''}`}</span>`;
    };
    function paint() {
        const g = G(), d = demo();
        const sel = (k, opts) => `<div class="dl-f"><label>${opts.label}</label><select class="form-input" data-k="${k}">${opts.list.map(([v, n]) => `<option value="${v}" ${g[k] === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`;
        const rng = (k, label, min, max) => `<div class="dl-f"><label><span>${label}</span><b data-v="${k}">${g[k]} px</b></label><input type="range" data-k="${k}" min="${min}" max="${max}" step="1" value="${g[k]}"></div>`;
        root.innerHTML = `
            <div class="dm-sub" style="margin-top:0">${L('Logo sur le site', 'Logo on the site')}</div>
            <div class="dl-pv"><div class="dk"><small style="color:#fff">${L('Sur fond sombre', 'On a dark background')}</small>${look(true)}</div><div class="lt"><small style="color:#111">${L('Sur fond clair', 'On a light background')}</small>${look(false)}</div></div>
            <div class="dl-row">
                ${sel('bg', { label: L('Fond derrière le logo', 'Background behind the logo'), list: [['auto', L('Auto (pastille blanche sur fond sombre)', 'Auto (white chip on dark)')], ['none', L('Aucun', 'None')], ['white', L('Pastille blanche', 'White chip')], ['dark', L('Pastille sombre', 'Dark chip')], ['glass', L('Verre', 'Glass')], ['brand', L('Couleur de la marque', 'Brand colour')]] })}
                ${sel('color', { label: L('Couleur du logo', 'Logo colour'), list: [['original', L('Couleurs d’origine', 'Original colours')], ['auto', L('Auto (blanc sur fond sombre)', 'Auto (white on dark)')], ['white', L('Tout blanc', 'All white')], ['black', L('Tout noir', 'All black')]] })}
                ${sel('shape', { label: L('Forme de la pastille', 'Chip shape'), list: [['rounded', L('Arrondie', 'Rounded')], ['circle', L('Cercle / pilule', 'Circle / pill')], ['square', L('Carrée', 'Square')]] })}
                ${sel('show', { label: L('Afficher', 'Show'), list: [['logo', L('Logo', 'Logo')], ['logo-name', L('Logo + nom', 'Logo + name')], ['name', L('Nom seulement', 'Name only')]] })}
                ${rng('h', L('Hauteur sur ordinateur', 'Height on computer'), 20, 160)}
                ${rng('hm', L('Hauteur sur téléphone', 'Height on phone'), 18, 110)}
                ${rng('pad', L('Marge dans la pastille', 'Padding in the chip'), 0, 24)}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px">
                ${d.logoUrl ? `<button type="button" class="btn btn-secondary btn-sm" data-act="crop" ${busy ? 'disabled' : ''} style="display:inline-flex;align-items:center;gap:6px"><span class="material-icons" style="font-size:16px">crop</span>${L('Recadrer le logo (rogner)', 'Crop logo')}</button>` : ''}
                ${d.logoUrl ? `<button type="button" class="btn btn-secondary btn-sm" data-act="cut" ${busy ? 'disabled' : ''} style="display:inline-flex;align-items:center;gap:6px"><span class="material-icons" style="font-size:16px">${busy ? 'autorenew' : 'content_cut'}</span>${L('Détourer le logo (fond transparent)', 'Cut out the logo (transparent background)')}</button>` : ''}
                <button type="button" class="btn btn-secondary btn-sm" data-act="dark" style="display:inline-flex;align-items:center;gap:6px"><span class="material-icons" style="font-size:16px">dark_mode</span>${g.darkUrl ? L('Changer la version pour fond sombre', 'Change the dark-background version') : L('Ajouter une version pour fond sombre', 'Add a dark-background version')}</button>
                ${before ? `<button type="button" class="btn btn-secondary btn-sm" data-act="undo">${L('Revenir au logo d’origine', 'Back to the original logo')}</button>` : ''}
                ${g.darkUrl ? `<button type="button" class="btn btn-secondary btn-sm" data-act="nodark">${L('Retirer la version sombre', 'Remove the dark version')}</button>` : ''}
                ${d.slug || d.id ? `<a class="btn btn-secondary btn-sm" data-site-logo target="_blank" rel="noopener" href="${esc(siteUrl())}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none"><span class="material-icons" style="font-size:16px">language</span>${L('Voir sur le site', 'See on the site')}</a>` : ''}
                <span class="dl-status ${cls}">${esc(status)}</span>
            </div>`;
    }
    const siteUrl = () => {
        const d = demo();
        const q = `logo=${b64(G())}${d.nav ? `&nav=${b64(d.nav)}` : ''}${Array.isArray(d.designs) && d.designs.length ? `&designs=${b64(d.designs)}` : ''}${d.widget ? `&widget=${b64(d.widget)}` : ''}`;
        return /^localhost$|^127\./.test(location.hostname) && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}` : `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || '')}?${q}`;
    };
    const syncLink = () => {
        const a = root.querySelector('[data-site-logo]');
        if (a) a.href = siteUrl();
    };
    root.addEventListener('input', (e) => {
        const k = e.target.dataset.k; if (!k || e.target.type !== 'range') return;
        const b = root.querySelector(`[data-v="${k}"]`); if (b) b.textContent = `${e.target.value} px`;
        state.set({ ...G(), [k]: Number(e.target.value) }); save();
        root.querySelectorAll('.dl-pv > div').forEach((el, i) => { el.querySelector('.dl-chip').outerHTML = look(i === 0); });
        syncLink();
    });
    root.addEventListener('mousedown', (e) => { if (e.target.closest('[data-site-logo]')) syncLink(); });
    root.addEventListener('focusin', (e) => { if (e.target.closest('[data-site-logo]')) syncLink(); });
    root.addEventListener('change', (e) => { const k = e.target.dataset.k; if (k && e.target.tagName === 'SELECT') set(k, e.target.value); });
    const runCrop = () => {
        const orig = demo().logoUrl;
        if (!orig) { status = L('Aucun logo à recadrer.', 'No logo to crop.'); cls = 'bad'; return show(); }
        openCropModal({
            url: orig, getToken, apiBase,
            onApply: async (blob, removedBg) => {
                busy = true; status = L('Envoi du logo recadré…', 'Uploading cropped logo…'); cls = ''; paint();
                try {
                    const url = await upload(blob, `logo-crop-${Date.now()}.png`);
                    setLogoUrl(url); before = orig;
                    if (removedBg) {
                        state.set({ ...G(), bg: G().bg === 'auto' ? 'none' : G().bg });
                        save();
                    }
                    busy = false; status = L('✓ Logo recadré : vérifiez l’aperçu, puis enregistrez la démo.', '✓ Logo cropped: check the preview, then save the demo.'); cls = 'ok';
                } catch (x) { busy = false; status = x.message; cls = 'bad'; }
                paint();
            }
        });
    };
    root.addEventListener('click', async (e) => {
        const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
        if (a === 'nodark') return set('darkUrl', '');
        if (a === 'undo') { setLogoUrl(before); before = ''; status = L('Logo d’origine remis.', 'Original logo back.'); cls = ''; return paint(); }
        if (a === 'dark') {
            const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*';
            f.onchange = async () => {
                if (!f.files[0]) return;
                status = L('Envoi…', 'Uploading…'); cls = ''; show();
                try { set('darkUrl', await upload(f.files[0], `logo-dark-${f.files[0].name}`)); } catch (x) { status = x.message; cls = 'bad'; show(); }
            };
            return f.click();
        }
        if (a === 'crop') return runCrop();
        if (a === 'cut') {
            busy = true; status = L('Détourage…', 'Cutting out…'); cls = ''; paint();
            try {
                const orig = demo().logoUrl;
                const blob = await cutOut(orig, getToken, apiBase);
                const url = await upload(blob, `logo-cutout-${Date.now()}.png`);
                setLogoUrl(url); before = orig;
                busy = false; status = L('✓ Logo détouré : vérifiez l’aperçu, puis enregistrez la démo.', '✓ Logo cut out: check the preview, then save the demo.'); cls = 'ok';
                // A transparent logo usually looks best without a chip (colours stay original)
                state.set({ ...G(), bg: G().bg === 'auto' ? 'none' : G().bg }); save();
            } catch (x) { busy = false; status = x.message; cls = 'bad'; }
            paint();
        }
    });
    window.openDemoLogoCrop = () => {
        if (!document.contains(root)) return;
        if (!demo().logoUrl) { window.showToast?.(L('Ajoutez d’abord un logo.', 'Add a logo first.'), 'error'); return; }
        runCrop();
    };
    // Mobile logo (ERP › Marque › Logo mobile): same crop, written back to its own field
    window.openDemoMobileLogoCrop = () => {
        if (!document.contains(root)) return;
        const input = document.getElementById('demo-logo-mobile');
        const orig = (input?.value || '').trim();
        if (!orig) { window.showToast?.(L('Ajoutez d’abord un logo mobile.', 'Add a mobile logo first.'), 'error'); return; }
        openCropModal({
            url: orig, getToken, apiBase,
            onApply: async (blob) => {
                try {
                    const url = await upload(blob, `logo-mobile-crop-${Date.now()}.png`);
                    input.value = url;
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    window.showToast?.(L('Logo mobile recadré : vérifiez l’aperçu Mobile, puis enregistrez.', 'Mobile logo cropped: check the Mobile preview, then save.'), 'success');
                } catch (x) { window.showToast?.(x.message, 'error'); }
            }
        });
    };
    paint();
    // Tone of the logo, measured once per logo URL (on opening the demo and after a crop / cut-out / new logo)
    let toneFor = '';
    const ensureTone = async () => {
        const url = demo().logoUrl || '', t = tone?.();
        if (!saveTone || !url || url === toneFor || (t?.url === url && t.tone)) return;
        toneFor = url;
        try {
            const { cv } = await fetchLogoCanvas(url, getToken, apiBase);
            const v = { url, tone: toneOfCanvas(cv), at: new Date().toISOString() };
            if ((demo().logoUrl || '') === url) await saveTone(v);
        } catch (e) { console.warn('[Logo tone]', e.message); }
    };
    ensureTone();
    document.getElementById('demo-logo')?.addEventListener('change', () => setTimeout(ensureTone, 300));
}
