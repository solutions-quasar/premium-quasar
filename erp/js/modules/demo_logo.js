/**
 * Demo editor › Marque › "Logo": how the logo shows on the demo site (chip behind it, colour, size on computer and
 * phone, a version for dark backgrounds, the name beside it) + automatic cut-out of a logo's plain background.
 * Stored on the demo: logo = { … } (read by /demo/template-loader.js). Saved on the demo right away.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const LOGO_DEFAULTS = { bg: 'auto', shape: 'rounded', pad: 6, color: 'original', h: 40, hm: 34, darkUrl: '', show: 'logo' };

const CSS = `
.dl{margin-top:18px;border-top:1px solid var(--border);padding-top:16px}
.dl-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px 14px;align-items:end;margin-top:10px}
.dl-f label{display:flex;justify-content:space-between;font-size:.74rem;color:var(--text-muted);margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em}
.dl-f select{width:100%;height:40px;margin:0;padding:0 10px}
.dl-f input[type=range]{width:100%;accent-color:var(--gold)}
.dl-pv{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}
.dl-pv div{flex:1;min-width:200px;height:84px;border-radius:12px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;border:1px solid var(--border)}
.dl-pv .dk{background:linear-gradient(135deg,#1b1d22,#0a0b0d)}.dl-pv .lt{background:#fff}
.dl-pv small{font-size:.7rem;opacity:.6}
.dl-chip{display:inline-flex;align-items:center;gap:8px;line-height:0}
.dl-chip img{width:auto;object-fit:contain}
.dl-chip b{font-size:.95rem;line-height:1}
.dl-status{font-size:.78rem;color:var(--text-muted);min-height:1.1em}.dl-status.ok{color:#3ecf8e}.dl-status.bad{color:#fca5a5}
`;

export function logoBlock() { return `<div class="dl" id="dl-root"></div>`; }

// ---------- cut-out: the plain background touching the edges becomes transparent ----------
export async function cutOut(url, getToken, apiBase) {
    const res = await fetch(`${apiBase}/api/demos/fetch-image?url=${encodeURIComponent(url)}`, { headers: { Authorization: `Bearer ${await getToken()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    const bmp = await createImageBitmap(await res.blob());
    const W = bmp.width, H = bmp.height;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    const im = g.getImageData(0, 0, W, H), p = im.data;
    // Background colour: the most common colour of the four corners
    const at = (x, y) => (y * W + x) * 4;
    const corners = [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]].map(([x, y]) => [p[at(x, y)], p[at(x, y) + 1], p[at(x, y) + 2], p[at(x, y) + 3]]);
    if (corners.every(c => c[3] < 20)) throw new Error(L('Ce logo est déjà transparent.', 'This logo is already transparent.'));
    const bg = corners.sort((a, b) => corners.filter(c => Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) < 30).length - corners.filter(c => Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) < 30).length)[0];
    const dist = (i) => Math.hypot(p[i] - bg[0], p[i + 1] - bg[1], p[i + 2] - bg[2]);
    const TOL = 38, SOFT = 80;
    // Flood fill from the edges: only the background connected to the border goes (inner white stays: letters, holes)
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
        // Smooth edge: fully clear inside the tolerance, partly transparent on the anti-aliased border
        p[i + 3] = d <= TOL ? 0 : Math.round(p[i + 3] * (d - TOL) / (SOFT - TOL));
        if (d <= TOL) stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    // Trim the empty margins (a few pixels kept)
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (p[at(x, y) + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) throw new Error(L('Le détourage a tout effacé : logo trop proche de son fond.', 'The cut-out removed everything: the logo is too close to its background.'));
    g.putImageData(im, 0, 0);
    const m = 4, cw = Math.min(W, x1 - x0 + 1 + m * 2), ch = Math.min(H, y1 - y0 + 1 + m * 2);
    const out = document.createElement('canvas'); out.width = cw; out.height = ch;
    out.getContext('2d').drawImage(cv, Math.max(0, x0 - m), Math.max(0, y0 - m), cw, ch, 0, 0, cw, ch);
    return new Promise((ok) => out.toBlob(ok, 'image/png'));
}

/**
 * state: { get(), set(logo) }, demo(): the form's demo, persist(logo), setLogoUrl(url): changes the demo's logo field,
 * upload(blob, name): stores a file and returns its URL, getToken, apiBase.
 */
export function mountLogo(root, { state, demo, persist, setLogoUrl, upload, getToken, apiBase }) {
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
        return `<span class="dl-chip" style="${chip ? `background:${chip};padding:${g.pad}px ${Math.round(g.pad * 1.6)}px;border-radius:${r}px;` : ''}">${name ? `<b style="color:${dark ? '#fff' : '#111'}">${esc(d.clinicName || '')}</b>` : `<img src="${esc(src)}" alt="" style="height:${Math.min(56, g.h)}px;filter:${filter}">${g.show === 'logo-name' ? `<b style="color:${dark ? '#fff' : '#111'}">${esc(d.clinicName || '')}</b>` : ''}`}</span>`;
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
                ${rng('h', L('Hauteur sur ordinateur', 'Height on computer'), 20, 96)}
                ${rng('hm', L('Hauteur sur téléphone', 'Height on phone'), 18, 72)}
                ${rng('pad', L('Marge dans la pastille', 'Padding in the chip'), 0, 24)}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px">
                ${d.logoUrl ? `<button type="button" class="btn btn-secondary btn-sm" data-act="cut" ${busy ? 'disabled' : ''} style="display:inline-flex;align-items:center;gap:6px"><span class="material-icons" style="font-size:16px">${busy ? 'autorenew' : 'content_cut'}</span>${L('Détourer le logo (fond transparent)', 'Cut out the logo (transparent background)')}</button>` : ''}
                <button type="button" class="btn btn-secondary btn-sm" data-act="dark" style="display:inline-flex;align-items:center;gap:6px"><span class="material-icons" style="font-size:16px">dark_mode</span>${g.darkUrl ? L('Changer la version pour fond sombre', 'Change the dark-background version') : L('Ajouter une version pour fond sombre', 'Add a dark-background version')}</button>
                ${before ? `<button type="button" class="btn btn-secondary btn-sm" data-act="undo">${L('Revenir au logo d’origine', 'Back to the original logo')}</button>` : ''}
                ${g.darkUrl ? `<button type="button" class="btn btn-secondary btn-sm" data-act="nodark">${L('Retirer la version sombre', 'Remove the dark version')}</button>` : ''}
                ${d.slug || d.id ? `<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${esc(siteUrl())}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none"><span class="material-icons" style="font-size:16px">language</span>${L('Voir sur le site', 'See on the site')}</a>` : ''}
                <span class="dl-status ${cls}">${esc(status)}</span>
            </div>`;
    }
    const siteUrl = () => {
        const d = demo();
        const q = `logo=${b64(G())}${Array.isArray(d.designs) && d.designs.length ? `&designs=${b64(d.designs)}` : ''}${d.widget ? `&widget=${b64(d.widget)}` : ''}`;
        return /^localhost$|^127\./.test(location.hostname) && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}` : `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || '')}?${q}`;
    };
    root.addEventListener('input', (e) => {
        const k = e.target.dataset.k; if (!k || e.target.type !== 'range') return;
        const b = root.querySelector(`[data-v="${k}"]`); if (b) b.textContent = `${e.target.value} px`;
        state.set({ ...G(), [k]: Number(e.target.value) }); save();
        root.querySelectorAll('.dl-pv > div').forEach((el, i) => { el.querySelector('.dl-chip').outerHTML = look(i === 0); });
    });
    root.addEventListener('change', (e) => { const k = e.target.dataset.k; if (k && e.target.tagName === 'SELECT') set(k, e.target.value); });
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
        if (a === 'cut') {
            busy = true; status = L('Détourage…', 'Cutting out…'); cls = ''; paint();
            try {
                const orig = demo().logoUrl;
                const blob = await cutOut(orig, getToken, apiBase);
                const url = await upload(blob, `logo-cutout-${Date.now()}.png`);
                setLogoUrl(url); before = orig;
                busy = false; status = L('✓ Logo détouré : vérifiez l’aperçu, puis enregistrez la démo.', '✓ Logo cut out: check the preview, then save the demo.'); cls = 'ok';
                // A transparent logo usually looks best without a chip, white on dark designs
                state.set({ ...G(), bg: G().bg === 'auto' ? 'none' : G().bg, color: G().color === 'original' ? 'auto' : G().color }); save();
            } catch (x) { busy = false; status = x.message; cls = 'bad'; }
            paint();
        }
    });
    paint();
}
