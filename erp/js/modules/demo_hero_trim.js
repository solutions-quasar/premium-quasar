// Demo editor › hero video: which part of the video the site plays (start and end handles).
// The full upload is kept as the source (up to 60 s); "Apply" cuts the chosen part into the light hero video.
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MIN = 1, MAX = 15;   // seconds of hero video
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

const CSS = `
.ht{margin-top:12px;border:1px solid var(--border);border-radius:12px;padding:12px;background:rgba(0,0,0,.18);display:flex;flex-direction:column;gap:10px}
.ht-h{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:.78rem;color:var(--text-muted)}
.ht-h b{color:var(--text-main);font-size:.82rem}
.ht video{width:100%;max-height:220px;object-fit:contain;background:#000;border-radius:8px;display:block}
.ht-bar{position:relative;height:34px;margin:0 9px}
.ht-track{position:absolute;left:0;right:0;top:15px;height:4px;border-radius:4px;background:rgba(255,255,255,.12)}
.ht-sel{position:absolute;top:13px;height:8px;border-radius:4px;background:var(--gold)}
.ht-play{position:absolute;top:8px;width:2px;height:18px;background:#fff;opacity:.8;pointer-events:none}
.ht-bar input{position:absolute;left:-9px;right:-9px;width:calc(100% + 18px);top:6px;margin:0;height:22px;background:none;pointer-events:none;-webkit-appearance:none;appearance:none}
.ht-bar input::-webkit-slider-runnable-track{background:none;height:22px}
.ht-bar input::-moz-range-track{background:none}
.ht-bar input::-webkit-slider-thumb{-webkit-appearance:none;pointer-events:auto;width:18px;height:22px;border-radius:5px;background:#fff;border:2px solid var(--gold);cursor:ew-resize}
.ht-bar input::-moz-range-thumb{pointer-events:auto;width:14px;height:18px;border-radius:5px;background:#fff;border:2px solid var(--gold);cursor:ew-resize}
.ht-bar input:focus-visible::-webkit-slider-thumb{outline:2px solid #fff;outline-offset:2px}
.ht-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:.8rem;color:var(--text-muted)}
.ht-row b{color:var(--text-main);font-variant-numeric:tabular-nums}
.ht-row .btn{margin-left:auto;display:flex;align-items:center;gap:6px}
`;

/**
 * host: element to fill · get(): { source, video, start, end } · apply({ start, end, source }): Promise (cuts and saves)
 */
export function mountHeroTrim(host, { get, apply }) {
    if (!host) return;
    if (!document.getElementById('ht-style')) document.head.insertAdjacentHTML('beforeend', `<style id="ht-style">${CSS}</style>`);
    const cur = get();
    const source = cur.source || cur.video;
    if (!/^https?:\/\//i.test(source || '')) { host.innerHTML = ''; return; }
    host.innerHTML = `<div class="ht">
        <div class="ht-h"><b>${L('Passage affiché sur le site', 'Part shown on the site')}</b><span class="ht-len"></span></div>
        <video src="${esc(source)}" muted playsinline preload="metadata"></video>
        <div class="ht-bar"><div class="ht-track"></div><div class="ht-sel"></div><div class="ht-play"></div>
            <input type="range" class="ht-a" step="0.1" min="0" aria-label="${L('Début', 'Start')}"><input type="range" class="ht-b" step="0.1" min="0" aria-label="${L('Fin', 'End')}"></div>
        <div class="ht-row">${L('Début', 'Start')} <b class="ht-ta"></b> · ${L('Fin', 'End')} <b class="ht-tb"></b>
            <button type="button" class="btn btn-secondary btn-sm ht-go" disabled><span class="material-icons" style="font-size:16px;">content_cut</span>${L('Appliquer ce passage', 'Apply this part')}</button></div>
        <small class="ht-note" style="color:var(--text-muted)">${cur.source ? L(`Glissez les poignées : de ${MIN} à ${MAX} secondes. Le site lit ce passage en boucle.`, `Drag the handles: ${MIN} to ${MAX} seconds. The site loops this part.`) : L('Cette vidéo a été coupée à 5 s avant cet outil : téléversez-la à nouveau pour choisir dans la vidéo entière.', 'This video was cut to 5 s before this tool: upload it again to choose from the whole video.')}</small>
    </div>`;
    const v = host.querySelector('video'), a = host.querySelector('.ht-a'), b = host.querySelector('.ht-b'), go = host.querySelector('.ht-go');
    const sel = host.querySelector('.ht-sel'), play = host.querySelector('.ht-play');
    let dur = 0, start = Number(cur.start) || 0, end = Number(cur.end) || 0, saved = '';
    const key = () => `${start.toFixed(1)}-${end.toFixed(1)}`;
    const paint = () => {
        if (!dur) return;
        a.value = start; b.value = end;
        sel.style.left = `${(start / dur) * 100}%`; sel.style.width = `${((end - start) / dur) * 100}%`;
        host.querySelector('.ht-ta').textContent = fmt(start); host.querySelector('.ht-tb').textContent = fmt(end);
        host.querySelector('.ht-len').textContent = L(`${(end - start).toFixed(1)} s sur ${dur.toFixed(1)} s`, `${(end - start).toFixed(1)} s of ${dur.toFixed(1)} s`);
        go.disabled = key() === saved;
    };
    v.addEventListener('loadedmetadata', () => {
        dur = Math.round(v.duration * 10) / 10 || 0;
        if (!dur) return;
        a.max = b.max = dur;
        // Without a saved range: the part the site plays today (the whole clip, or its first seconds)
        if (!(end > start)) { start = 0; end = Math.min(dur, cur.source ? 5 : dur); }
        end = Math.min(end, dur); start = Math.min(start, end - MIN);
        saved = cur.source && Number(cur.end) > Number(cur.start) ? key() : (cur.source ? '' : key());
        paint();
        v.currentTime = start; v.play().catch(() => { });
    });
    // Loops the chosen part, like the site
    v.addEventListener('timeupdate', () => {
        if (dur) play.style.left = `${(v.currentTime / dur) * 100}%`;
        if (v.currentTime >= end - 0.05 || v.currentTime < start - 0.3) v.currentTime = start;
    });
    const move = (which) => {
        let x = Number(which.value);
        if (which === a) { start = Math.max(0, Math.min(x, end - MIN)); if (end - start > MAX) end = start + MAX; v.currentTime = start; }
        else { end = Math.min(dur, Math.max(x, start + MIN)); if (end - start > MAX) start = end - MAX; v.currentTime = Math.max(start, end - 1.5); }
        paint();
        v.play().catch(() => { });
    };
    a.addEventListener('input', () => move(a));
    b.addEventListener('input', () => move(b));
    go.addEventListener('click', async () => {
        const html = go.innerHTML;
        go.disabled = true; go.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">sync</span>${L('Découpe…', 'Cutting…')}`;
        try { await apply({ start: Math.round(start * 10) / 10, end: Math.round(end * 10) / 10, source }); saved = key(); }
        catch (e) { window.showToast?.(e.message, 'error'); }
        go.innerHTML = html; paint();
    });
}
