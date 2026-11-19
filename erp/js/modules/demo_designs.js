/**
 * Demo editor › "Designs du prospect": which hero designs the prospect can switch between on the demo site, in which
 * order (the first one is recommended), and the settings of each, with a live preview.
 *
 * Catalogue + settings: /demo/heroes/catalog.js (shared with the demo site and the Hero Lab).
 * Stored on the demo: designs = [{ hero, params }]; the Quasar AI assistant can change them too.
 */
const PUBLIC_SITE = 'https://solutionsquasar.ca';
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Same site as the demos when the ERP runs on solutionsquasar.ca (live preview by messages); the public site otherwise
const SITE = /solutionsquasar\.ca$|^localhost$|^127\./.test(location.hostname) ? '' : PUBLIC_SITE;
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let CAT = null;
export async function catalog() {
    if (!CAT) CAT = await import(`${SITE || ''}/demo/heroes/catalog.js`).catch(() => import(`${PUBLIC_SITE}/demo/heroes/catalog.js`));
    return CAT;
}

const CSS = `
.dd-wrap{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:18px;align-items:start}
.dd-list{display:flex;flex-direction:column;gap:8px}
.dd-row{border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,.02)}
.dd-row.on{border-color:rgba(223,165,58,.55)}
.dd-rh{display:flex;align-items:center;gap:8px;padding:10px 12px;cursor:pointer}
.dd-n{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:rgba(255,255,255,.06);font-weight:700;font-size:.82rem;flex-shrink:0}
.dd-row.on .dd-n{background:var(--gold);color:#111}
.dd-rh b{font-size:.92rem}.dd-rh em{font-style:normal;font-size:.72rem;color:var(--gold);margin-left:6px}
.dd-rh .sp{flex:1}
.dd-rh .icon-btn{width:30px;height:30px}
.dd-set{padding:4px 14px 14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px 16px;border-top:1px solid var(--border)}
.dd-f label{display:flex;justify-content:space-between;font-size:.74rem;color:var(--text-muted);margin:8px 0 4px;text-transform:uppercase;letter-spacing:.04em}
.dd-f input[type=range]{width:100%;accent-color:var(--gold)}
.dd-f select{width:100%;height:38px;padding:0 10px}
.dd-imgs{display:flex;gap:6px;flex-wrap:wrap}
.dd-imgs button{width:44px;height:44px;border-radius:8px;border:2px solid transparent;padding:0;overflow:hidden;background:#222;cursor:pointer}
.dd-imgs button.on{border-color:var(--gold)}
.dd-imgs img{width:100%;height:100%;object-fit:cover}
.dd-imgs .def{font-size:.62rem;color:var(--text-muted)}
.dd-cat{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;margin-top:14px}
.dd-card{position:relative;border:1px solid var(--border);border-radius:12px;padding:12px 12px 12px;cursor:pointer;background:rgba(255,255,255,.02)}
.dd-card:hover{border-color:rgba(223,165,58,.4)}
.dd-card.dd-sel{outline:1px dashed rgba(223,165,58,.55);outline-offset:2px}
.dd-card.dd-on{border-color:var(--gold);background:rgba(223,165,58,.09)}
.dd-badge{display:inline-flex;align-items:center;gap:4px;margin-top:8px;font-size:.72rem;font-weight:700;color:#111;background:var(--gold);border-radius:999px;padding:2px 9px}
.dd-add{display:inline-flex;align-items:center;gap:4px;margin-top:8px;font-size:.72rem;font-weight:600;color:var(--gold)}
.dd-status{font-size:.78rem;color:var(--text-muted);margin:0 0 10px;min-height:1.1em}
.dd-status.ok{color:#3ecf8e}.dd-status.bad{color:#fca5a5}
.dd-card b{display:block;font-size:.9rem;padding-right:28px}
.dd-card small{display:block;color:var(--text-muted);font-size:.76rem;line-height:1.4;margin-top:4px}
.dd-heart{position:absolute;top:8px;right:8px;border:0;background:none;font-size:1.15rem;cursor:pointer;filter:grayscale(1) opacity(.4);padding:2px}
.dd-heart.on{filter:none}
.dd-pv{position:sticky;top:10px;display:flex;flex-direction:column;gap:8px;align-items:center}
.dd-phone{width:254px;height:540px;border-radius:30px;border:7px solid #1d2026;overflow:hidden;position:relative;background:#000;box-shadow:0 20px 50px -25px #000}
.dd-phone iframe{position:absolute;left:0;top:0;width:390px;height:829px;border:0;transform:scale(.6205);transform-origin:0 0}
.dd-pv small{color:var(--text-muted);font-size:.76rem;text-align:center}
.dd-pv .row{display:flex;gap:6px}
.dd-focus{display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap}
.dd-fimg{position:relative;width:300px;max-width:100%;cursor:crosshair;touch-action:none;border-radius:8px;overflow:hidden;background:#111;line-height:0}
.dd-fimg img{width:100%;height:auto;display:block;pointer-events:none}
.dd-fimg i{position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;border:2px solid #fff;background:rgba(223,165,58,.85);box-shadow:0 0 0 3px rgba(0,0,0,.35);pointer-events:none}
.dd-fgrid{display:grid;grid-template-columns:repeat(3,30px);gap:4px}
.dd-fgrid button{width:30px;height:30px;border-radius:6px;border:1px solid var(--border);background:rgba(255,255,255,.04);color:var(--text-muted);cursor:pointer;font-size:.8rem;padding:0}
.dd-fgrid button.on{background:var(--gold);color:#111;border-color:var(--gold)}
.dd-fxy{display:grid;grid-template-columns:auto 1fr 74px auto;gap:6px 8px;align-items:center;width:100%;max-width:520px;margin-top:6px;font-size:.78rem;color:var(--text-muted)}
.dd-fxy input[type=range]{width:100%;accent-color:var(--gold)}
.dd-fxy input[type=number]{width:74px;height:30px;padding:0 6px;margin:0}
.dd-fxy .nud{display:flex;gap:3px}
.dd-fxy .nud button{width:26px;height:26px;border-radius:6px;border:1px solid var(--border);background:rgba(255,255,255,.04);color:var(--text-main);cursor:pointer;padding:0;font-size:.75rem}
.dd-fhint{font-size:.74rem;color:var(--text-muted);max-width:180px;line-height:1.4}
.dd-empty{padding:14px;border:1px dashed var(--border);border-radius:12px;color:var(--text-muted);font-size:.86rem}
@media(max-width:1100px){.dd-wrap{grid-template-columns:1fr}.dd-pv{position:static}}
`;

export function designsSection(secHead) {
    return `<section class="dm-sec" id="dm-designs">
        ${secHead('auto_awesome_mosaic', L('Designs du prospect', 'Prospect designs'), L('Cliquez sur les designs que le prospect pourra essayer sur sa démo (il passe de l’un à l’autre) ; cliquez à nouveau pour en retirer un. Le premier est recommandé. Le choix est enregistré sur la démo aussitôt. Chaque design a ses réglages, que l’assistant IA peut aussi changer (« agrandis le titre du design 2 »).', 'Click the designs the prospect can try on the demo (they switch between them); click again to remove one. The first is recommended. The choice is saved on the demo right away. Each design has its settings, which the AI assistant can change too (“make the headline of design 2 bigger”).'))}
        <div id="dd-root"><div class="dd-empty">${L('Chargement du catalogue…', 'Loading the catalogue…')}</div></div>
    </section>`;
}

/**
 * state: { get(): designs[], set(designs) }, demo(): the demo as in the form (slug, lang, images),
 * persist(designs): saves the selection on the demo right away (saved demos), returns a promise.
 */
export async function mountDesigns(root, { state, demo, persist }) {
    // Every change of the selection or of a setting is saved on the demo (a moment after the last change)
    let saveTimer = null, status = '', statusCls = '';
    const showStatus = () => { const el = root.querySelector('.dd-status'); if (el) { el.textContent = status; el.className = `dd-status ${statusCls}`; } };
    const save = () => {
        if (!persist) return;
        clearTimeout(saveTimer);
        status = L('Enregistrement…', 'Saving…'); statusCls = ''; showStatus();
        saveTimer = setTimeout(async () => {
            try { const done = await persist(state.get()); status = done === false ? L('Sera enregistré avec la démo (bouton Enregistrer).', 'Will be saved with the demo (Save button).') : L('✓ Enregistré sur la démo', '✓ Saved on the demo'); statusCls = done === false ? '' : 'ok'; }
            catch (e) { status = `${L('Non enregistré', 'Not saved')} : ${e.message}`; statusCls = 'bad'; }
            showStatus();
        }, 700);
    };
    if (!document.getElementById('dd-style')) document.head.insertAdjacentHTML('beforeend', `<style id="dd-style">${CSS}</style>`);
    let C;
    try { C = await catalog(); } catch (e) { root.innerHTML = `<div class="dd-empty">${L('Catalogue indisponible', 'Catalogue unavailable')} : ${esc(e.message)}</div>`; return; }
    let open = -1, view = state.get()[0]?.hero || 'kinetic', viewIdx = state.get().length ? 0 : -1;
    const name = (H) => L(H.fr, H.en);
    const imagesOf = () => { const d = demo(); return [...new Set([d.heroImage, d.aboutImage, ...(d.gallery || []), ...(d.services || []).map(s => s.image)].filter(u => /^https:\/\//.test(u || '')))]; };
    // The whole demo site with this selection, even before saving (?designs=…)
    const siteUrl = () => { const d = demo(); const q = `designs=${b64(state.get())}`; return /^localhost$|^127\./.test(location.hostname) && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}` : `${PUBLIC_SITE}/d/${encodeURIComponent(d.slug)}?${q}`; };
    const previewUrl = () => {
        const d = demo();
        if (!d.slug) return '';
        const list = state.get();
        const params = viewIdx >= 0 && list[viewIdx]?.hero === view ? list[viewIdx].params : {};
        return `${SITE}/demo/lab/hero.html?h=${view}&demo=${encodeURIComponent(d.slug)}&lang=${d.lang === 'fr' ? 'fr' : 'en'}&motion=1&p=${b64(params || {})}`;
    };

    function control(p, val, i) {
        const id = `dd-${i}-${p.key}`;
        const lab = `<label for="${id}"><span>${esc(L(p.fr, p.en))}</span>${p.type === 'range' ? `<b data-v="${id}">${val}${esc(p.unit || '')}</b>` : ''}</label>`;
        if (p.type === 'range') return `<div class="dd-f">${lab}<input type="range" id="${id}" data-i="${i}" data-k="${p.key}" min="${p.min}" max="${p.max}" step="${p.step}" value="${val}"></div>`;
        if (p.type === 'select') return `<div class="dd-f">${lab}<select class="form-input" id="${id}" data-i="${i}" data-k="${p.key}">${p.options.map(o => `<option value="${esc(o[0])}" ${o[0] === val ? 'selected' : ''}>${esc(L(o[1], o[2]))}</option>`).join('')}</select></div>`;
        if (p.type === 'bool') return `<div class="dd-f"><label style="text-transform:none;letter-spacing:0;font-size:.86rem;color:var(--text-main);justify-content:flex-start;gap:8px;cursor:pointer;"><input type="checkbox" data-i="${i}" data-k="${p.key}" ${val ? 'checked' : ''}> ${esc(L(p.fr, p.en))}</label></div>`;
        if (p.type === 'color') return `<div class="dd-f">${lab}<div style="display:flex;gap:6px;align-items:center;"><input type="color" data-i="${i}" data-k="${p.key}" value="${val || '#DFA53A'}" style="width:44px;height:32px;border:0;background:none;padding:0;"><button type="button" class="btn btn-secondary btn-sm" data-reset="${i}:${p.key}">${L('Couleur de la marque', 'Brand colour')}</button>${val ? '' : `<span class="text-muted" style="font-size:.75rem;">${L('(marque)', '(brand)')}</span>`}</div></div>`;
        if (p.type === 'focus') {
            // Click on the photo (or a preset): that point stays visible when the photo is cropped (phones)
            const x = state.get()[i], photo = x?.params?.image || demo().heroImage || '';
            const v = val || { x: 50, y: 50 };
            const pre = [[0, 0, '↖'], [50, 0, '↑'], [100, 0, '↗'], [0, 50, '←'], [50, 50, '•'], [100, 50, '→'], [0, 100, '↙'], [50, 100, '↓'], [100, 100, '↘']];
            return `<div class="dd-f" style="grid-column:1/-1">${lab}<div class="dd-focus">
                ${photo ? `<div class="dd-fimg" data-focus="${i}" title="${L('Cliquez sur ce qui doit rester visible', 'Click what must stay visible')}"><img src="${esc(photo)}" alt=""><i style="left:${v.x}%;top:${v.y}%"></i></div>` : ''}
                <div class="dd-fgrid">${pre.map(([px, py, ic]) => `<button type="button" data-fpre="${i}:${px},${py}" class="${v.x === px && v.y === py ? 'on' : ''}" title="${px}% ${py}%">${ic}</button>`).join('')}</div>
                <div class="dd-fhint">${L('Cliquez ou glissez le point sur la photo, puis ajustez finement ci-dessous (au dixième de %). L’aperçu suit en direct.', 'Click or drag the point on the photo, then fine-tune below (to a tenth of a %). The preview follows live.')}</div>
                <div class="dd-fxy">${[['x', L('Horizontal', 'Horizontal')], ['y', L('Vertical', 'Vertical')]].map(([ax, lb]) => `
                    <span>${lb}</span>
                    <input type="range" min="0" max="100" step="0.1" value="${v[ax]}" data-fax="${i}:${ax}">
                    <input type="number" class="form-input" min="0" max="100" step="0.1" value="${v[ax]}" data-fax="${i}:${ax}">
                    <span class="nud"><button type="button" data-fnud="${i}:${ax}:-1">−1</button><button type="button" data-fnud="${i}:${ax}:-0.1">−.1</button><button type="button" data-fnud="${i}:${ax}:0.1">+.1</button><button type="button" data-fnud="${i}:${ax}:1">+1</button></span>`).join('')}
                </div>
            </div></div>`;
        }
        if (p.type === 'image') return `<div class="dd-f" style="grid-column:1/-1">${lab}<div class="dd-imgs"><button type="button" class="${val ? '' : 'on'}" data-img="${i}" data-u=""><span class="def">${L('Accueil', 'Hero')}</span></button>${imagesOf().slice(0, 18).map(u => `<button type="button" class="${val === u ? 'on' : ''}" data-img="${i}" data-u="${esc(u)}"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div></div>`;
        return '';
    }

    function paint() {
        const list = state.get();
        const chosen = new Set(list.map(x => x.hero));
        const d = demo();
        root.innerHTML = `<div class="dd-wrap"><div>
            <div class="dd-status ${statusCls}">${esc(status)}</div>
            <div class="dd-list">${list.length ? list.map((x, i) => {
                const H = C.heroOf(x.hero), S = C.settings(x.hero, x.params);
                return `<div class="dd-row ${open === i ? 'on' : ''}">
                    <div class="dd-rh" data-open="${i}"><span class="dd-n">${i + 1}</span><b>${esc(name(H))}</b>${i === 0 ? `<em>★ ${L('Recommandé', 'Recommended')}</em>` : ''}<span class="sp"></span>
                        <button type="button" class="icon-btn" data-up="${i}" title="${L('Monter', 'Move up')}" ${i ? '' : 'disabled'}><span class="material-icons">arrow_upward</span></button>
                        <button type="button" class="icon-btn" data-down="${i}" title="${L('Descendre', 'Move down')}" ${i < list.length - 1 ? '' : 'disabled'}><span class="material-icons">arrow_downward</span></button>
                        ${H.params.length ? `<button type="button" class="icon-btn" title="${L('Réglages', 'Settings')}"><span class="material-icons">${open === i ? 'expand_less' : 'tune'}</span></button>` : ''}
                        <button type="button" class="icon-btn" data-del="${i}" title="${L('Retirer', 'Remove')}"><span class="material-icons">close</span></button></div>
                    ${open === i && H.params.length ? `<div class="dd-set">${H.params.map(p => control(p, S[p.key], i)).join('')}
                        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;"><button type="button" class="btn btn-secondary btn-sm" data-defaults="${i}">${L('Réglages par défaut', 'Default settings')}</button></div></div>` : ''}
                </div>`;
            }).join('') : `<div class="dd-empty">${L('Aucun design choisi : le prospect voit les deux designs classiques (immersif et éditorial). Cochez ❤️ ci-dessous pour composer sa sélection.', 'No design chosen: the prospect sees the two classic designs (immersive and editorial). Tick ❤️ below to build the selection.')}</div>`}</div>
            <div class="dd-cat">${C.HEROES.map(H => { const k = list.findIndex(x => x.hero === H.id); return `<div class="dd-card ${k >= 0 ? 'dd-on' : ''} ${view === H.id ? 'dd-sel' : ''}" data-heart="${H.id}" title="${k >= 0 ? L('Cliquer pour retirer de la démo', 'Click to remove from the demo') : L('Cliquer pour proposer au prospect', 'Click to offer to the prospect')}"><span class="dd-heart ${k >= 0 ? 'on' : ''}">❤️</span><b>${esc(name(H))}</b><small>${esc(L(H.dfr, H.den))}</small>${k >= 0 ? `<span class="dd-badge">✓ Design ${k + 1}${k === 0 ? ` · ${L('recommandé', 'recommended')}` : ''}</span>` : `<span class="dd-add">+ ${L('Proposer', 'Offer')}</span>`}</div>`; }).join('')}</div>
        </div>
        <div class="dd-pv">
            ${d.slug ? `<div class="dd-phone"><iframe id="dd-frame" title="Aperçu" src="${esc(previewUrl())}"></iframe></div>
                <small>${esc(name(C.heroOf(view)))}${viewIdx >= 0 && state.get()[viewIdx]?.hero === view ? ` · Design ${viewIdx + 1}` : ` · ${L('aperçu', 'preview')}`}</small>
                <div class="row"><a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${esc(previewUrl())}" id="dd-full"><span class="material-icons" style="font-size:16px;">open_in_new</span> ${L('Plein écran', 'Full screen')}</a>
                <button type="button" class="btn btn-secondary btn-sm" id="dd-replay"><span class="material-icons" style="font-size:16px;">replay</span></button></div>
                ${state.get().length ? `<a class="btn btn-primary btn-sm" target="_blank" rel="noopener" id="dd-site" href="${esc(siteUrl())}"><span class="material-icons" style="font-size:16px;">language</span> ${L('Voir le site avec ces designs', 'See the site with these designs')}</a>` : ''}`
            : `<div class="dd-empty">${L('Enregistrez la démo une première fois pour voir l’aperçu en direct.', 'Save the demo once to see the live preview.')}</div>`}
        </div></div>`;
    }

    const frame = () => root.querySelector('#dd-frame');
    const refreshSite = () => { const a = root.querySelector('#dd-site'); if (a) a.href = siteUrl(); };
    const reload = () => { const f = frame(); if (f) f.src = previewUrl(); const a = root.querySelector('#dd-full'); if (a) a.href = previewUrl(); };
    // Live: the preview redraws with the new settings without reloading (same site)
    const push = (i) => {
        const f = frame(), x = state.get()[i];
        if (!f || !x) return;
        if (SITE) return reload();
        f.contentWindow?.postMessage({ heroParams: x.params }, location.origin);
        const a = root.querySelector('#dd-full'); if (a) a.href = previewUrl();
    };
    const setParam = (i, k, v) => {
        const list = state.get().map(x => ({ ...x, params: { ...(x.params || {}) } }));
        list[i].params[k] = v;
        state.set(list); save();
        if (viewIdx !== i || view !== list[i].hero) { viewIdx = i; view = list[i].hero; paint(); reload(); } else push(i);
        refreshSite();
    };

    const focusOf = (i) => C.settings(state.get()[i].hero, state.get()[i].params).focus || { x: 50, y: 50 };
    const r1 = (n) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
    function setFocus(i, f) {
        f = { x: r1(f.x), y: r1(f.y) };
        setParam(i, 'focus', f);
        const box = root.querySelector(`.dd-fimg[data-focus="${i}"] i`);
        if (box) { box.style.left = `${f.x}%`; box.style.top = `${f.y}%`; }
        root.querySelectorAll(`[data-fax^="${i}:"]`).forEach(inp => { const ax = inp.dataset.fax.split(':')[1]; if (document.activeElement !== inp) inp.value = f[ax]; });
        root.querySelectorAll(`[data-fpre^="${i}:"]`).forEach(bt => { const [bx, by] = bt.dataset.fpre.split(':')[1].split(',').map(Number); bt.classList.toggle('on', bx === f.x && by === f.y); });
    }
    // Drag the point on the photo
    let drag = null;
    const at = (el, e) => { const r = el.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 }; };
    root.addEventListener('pointerdown', (e) => { const el = e.target.closest('.dd-fimg'); if (!el) return; drag = { el, i: Number(el.dataset.focus) }; el.setPointerCapture(e.pointerId); setFocus(drag.i, at(el, e)); e.preventDefault(); });
    root.addEventListener('pointermove', (e) => { if (drag) setFocus(drag.i, at(drag.el, e)); });
    const endDrag = () => { drag = null; };
    root.addEventListener('pointerup', endDrag); root.addEventListener('pointercancel', endDrag);
    root.addEventListener('click', (e) => {
        const t = e.target.closest('[data-heart],[data-up],[data-down],[data-del],[data-defaults],[data-img],[data-reset],[data-view],[data-open],[data-focus],[data-fpre],[data-fnud],#dd-replay');
        if (!t || !root.contains(t)) return;
        const list = state.get().map(x => ({ ...x }));
        if (t.id === 'dd-replay') return reload();
        if (t.dataset.heart) {
            e.stopPropagation();
            const k = list.findIndex(x => x.hero === t.dataset.heart);
            if (k >= 0) { list.splice(k, 1); if (open === k) open = -1; } else { list.push({ hero: t.dataset.heart, params: {} }); view = t.dataset.heart; viewIdx = list.length - 1; }
            state.set(list); save(); paint(); reload(); return;
        }
        if (t.dataset.up || t.dataset.down) {
            e.stopPropagation();
            const i = Number(t.dataset.up ?? t.dataset.down), j = t.dataset.up ? i - 1 : i + 1;
            if (j < 0 || j >= list.length) return;
            [list[i], list[j]] = [list[j], list[i]];
            if (open === i) open = j; else if (open === j) open = i;
            state.set(list); save(); viewIdx = list.findIndex(x => x.hero === view); paint(); return;
        }
        if (t.dataset.del) { e.stopPropagation(); list.splice(Number(t.dataset.del), 1); open = -1; state.set(list); save(); viewIdx = list.findIndex(x => x.hero === view); paint(); reload(); return; }
        if (t.dataset.defaults) { const i = Number(t.dataset.defaults); list[i] = { ...list[i], params: {} }; state.set(list); save(); paint(); push(i); return; }
        if (t.dataset.focus !== undefined) return;            // set by the drag (pointerdown)
        if (t.dataset.fpre) { const [i, xy] = t.dataset.fpre.split(':'); const [fx, fy] = xy.split(',').map(Number); return setFocus(Number(i), { x: fx, y: fy }); }
        if (t.dataset.fnud) { const [i, ax, d] = t.dataset.fnud.split(':'); const f = { ...focusOf(Number(i)) }; f[ax] += Number(d); return setFocus(Number(i), f); }
        if (t.dataset.img) return setParam(Number(t.dataset.img), 'image', t.dataset.u), paint();
        if (t.dataset.reset) { const [i, k] = t.dataset.reset.split(':'); setParam(Number(i), k, ''); return paint(); }
        if (t.dataset.view) { view = t.dataset.view; viewIdx = list.findIndex(x => x.hero === view); paint(); reload(); return; }
        if (t.dataset.open) { const i = Number(t.dataset.open); open = open === i ? -1 : i; view = list[i].hero; viewIdx = i; paint(); reload(); }
    });
    root.addEventListener('input', (e) => {
        const t = e.target;
        if (t.dataset.fax) { const [i, ax] = t.dataset.fax.split(':'); const n = Number(t.value); if (!Number.isFinite(n)) return; const f = { ...focusOf(Number(i)) }; f[ax] = n; return setFocus(Number(i), f); }
        if (!t.dataset.k) return;
        const i = Number(t.dataset.i);
        const v = t.type === 'range' ? Number(t.value) : t.type === 'checkbox' ? t.checked : t.value;
        const b = root.querySelector(`[data-v="${t.id}"]`);
        if (b) { const H = C.heroOf(state.get()[i].hero); b.textContent = `${v}${H.params.find(p => p.key === t.dataset.k)?.unit || ''}`; }
        setParam(i, t.dataset.k, v);
    });
    paint();
}
