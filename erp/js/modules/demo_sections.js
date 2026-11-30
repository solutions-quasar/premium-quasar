/**
 * Demo editor › Sections: the sections coded by the AI assistant (backend demos/sections.js, shown by /demo/sections.js).
 * Live preview of the draft site, texts FR/EN, photos, position, order, hide, delete, previous versions.
 * Kept in the form (customSections, sectionHistory) and saved with the demo.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const MAX_VERSIONS = 4, MAX_HISTORY = 250000;   // the demo document is limited to 1 MB

const PLACES = () => [['hero', L('Après l’accueil', 'After the hero')], ['services', L('Après Services', 'After Services')], ['about', L('Après À propos', 'After About')], ['gallery', L('Après Galerie', 'After Gallery')], ['reviews', L('Après Avis (avant Contact)', 'After Reviews (before Contact)')]];
const TONES = () => [['plain', L('Fond blanc', 'White')], ['tinted', L('Fond teinté', 'Tinted')], ['dark', L('Fond foncé', 'Dark')]];

/** Keeps the current version of a section before it changes. → new history (newest first, limited in size). */
export function pushVersion(history, section) {
    const h = clone(history || {});
    h[section.id] = [{ at: new Date().toISOString(), section: clone(section) }, ...(h[section.id] || [])].slice(0, MAX_VERSIONS);
    while (JSON.stringify(h).length > MAX_HISTORY) {
        const oldest = Object.keys(h).filter(k => h[k].length).sort((a, b) => h[a][h[a].length - 1].at.localeCompare(h[b][h[b].length - 1].at))[0];
        if (!oldest) break;
        h[oldest].pop();
        if (!h[oldest].length) delete h[oldest];
    }
    return h;
}

/** Operations from the assistant → { customSections, sectionHistory } for the form. */
export function applySectionOps(demo, ops) {
    let list = clone(demo.customSections || []), history = clone(demo.sectionHistory || {});
    for (const op of ops || []) {
        const id = op.op === 'delete' ? op.id : op.section?.id;
        const i = list.findIndex(s => s.id === id);
        if (i >= 0) history = pushVersion(history, list[i]);
        if (op.op === 'delete') list = list.filter(s => s.id !== id);
        else if (op.section) { if (i >= 0) list[i] = op.section; else list.push(op.section); }
    }
    return { customSections: list, sectionHistory: history };
}

const CSS = `
.ds-pv{border:1px solid var(--border);border-radius:12px;overflow:hidden;margin:0 0 16px;background:#fff}
.ds-pv[hidden],.ds-empty[hidden]{display:none}
.ds-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 10px;background:var(--bg-dark,#0d0f12);border-bottom:1px solid var(--border);font-size:.8rem;color:var(--text-muted)}
.ds-bar b{flex:1;font-weight:600;color:var(--text-main)}
.ds-frame{position:relative;overflow:hidden;height:460px;background:#e9ebee}
.ds-frame iframe{position:absolute;top:0;left:50%;border:0;background:#fff;transform-origin:top left}
.ds-tog{display:inline-flex;border:1px solid var(--border);border-radius:8px;overflow:hidden}
.ds-tog button{border:0;background:none;color:var(--text-muted);padding:5px 10px;cursor:pointer;font-size:.76rem;display:inline-flex;align-items:center}
.ds-tog button.on{background:rgba(223,165,58,.16);color:var(--gold)}
.ds-tog .material-icons{font-size:16px}
.ds-card{border:1px solid var(--border);border-radius:12px;margin-bottom:10px}
.ds-card.on{border-color:var(--gold)}
.ds-card.off .ds-name{opacity:.5}
.ds-h{display:flex;align-items:center;gap:6px;padding:10px 12px;flex-wrap:wrap}
.ds-name{flex:1;min-width:140px;background:none;border:0;color:var(--text-main);font:inherit;font-weight:600;text-align:left;cursor:pointer;padding:4px}
.ds-h select{height:34px;margin:0;width:auto;padding:0 8px;font-size:.8rem}
.ds-i{width:34px;height:34px;border:1px solid var(--border);border-radius:8px;background:none;color:var(--text-muted);display:grid;place-items:center;cursor:pointer}
.ds-i:hover:not(:disabled){color:var(--gold);border-color:var(--gold)}.ds-i:disabled{opacity:.3;cursor:default}
.ds-i .material-icons{font-size:18px}
.ds-b{border-top:1px solid var(--border);padding:12px}
.ds-g{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ds-g textarea,.ds-g input,.ds-im input{width:100%;margin:0;font-size:.85rem}
.ds-k{grid-column:1/-1;font-size:.7rem;color:var(--text-muted);margin-top:4px}
.ds-im{display:grid;grid-template-columns:56px 1fr auto;gap:8px;align-items:center;margin-bottom:8px}
.ds-im .ds-th{width:56px;height:44px;object-fit:cover;border-radius:7px;background:rgba(255,255,255,.06);display:block}
.ds-v{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:12px;font-size:.78rem;color:var(--text-muted)}
.ds-v button{border:1px solid var(--border);background:none;color:var(--text-main);border-radius:99px;padding:3px 10px;cursor:pointer;font-size:.75rem}
.ds-empty{color:var(--text-muted);font-size:.86rem;line-height:1.6}
.ds-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
@media(max-width:700px){.ds-g{grid-template-columns:1fr}.ds-frame{height:380px}}
`;

export const sectionsBlock = () => '<div id="ds-root"><div class="ds-pv" hidden></div><div id="sections-list-container"></div><div class="ds-empty"></div><div class="ds-acts"></div></div>';

let offMessages = null;

export function mountSectionsEditor(root, { state, history, demo, ask, upload, onCount }) {
    if (!root) return;
    if (!document.getElementById('ds-style')) document.head.insertAdjacentHTML('beforeend', `<style id="ds-style">${CSS}</style>`);
    const pv = root.querySelector('.ds-pv'), box = root.querySelector('#sections-list-container'), empty = root.querySelector('.ds-empty'), acts = root.querySelector('.ds-acts');
    // Last section changed first in the preview
    let focus = [...state.get()].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0]?.id || '';
    let open = '', device = 'desktop', lang = L('fr', 'en'), frame = null, ready = false, timer = null;

    // ---------- preview ----------
    const send = () => {
        if (!frame || !ready || !frame.isConnected) return;
        // Plain JSON: Firestore timestamps of the saved demo cannot be posted as they are
        const d = demo(); delete d.sectionHistory;
        frame.contentWindow.postMessage({ type: 'quasar-demo-preview', demo: clone({ ...d, customSections: state.get() }), focus, lang }, location.origin);
    };
    const refresh = (ms = 250) => { clearTimeout(timer); timer = setTimeout(send, ms); };
    const fit = () => {
        if (!frame) return;
        const b = frame.parentElement, w = device === 'desktop' ? 1280 : 390, k = Math.min(1, b.clientWidth / w);
        frame.style.width = `${w}px`; frame.style.height = `${b.clientHeight / k}px`;
        frame.style.transform = `scale(${k}) translateX(-50%)`;
    };
    const preview = () => {
        pv.hidden = !state.get().length;
        if (pv.hidden || frame) return;
        pv.innerHTML = `<div class="ds-bar"><b>${L('Aperçu du site (brouillon)', 'Site preview (draft)')}</b>
            <span class="ds-tog"><button type="button" data-dev="desktop" class="on" title="${L('Ordinateur', 'Computer')}"><span class="material-icons">computer</span></button><button type="button" data-dev="phone" title="${L('Téléphone', 'Phone')}"><span class="material-icons">smartphone</span></button></span>
            <span class="ds-tog"><button type="button" data-pl="fr" class="${lang === 'fr' ? 'on' : ''}">FR</button><button type="button" data-pl="en" class="${lang === 'en' ? 'on' : ''}">EN</button></span></div>
            <div class="ds-frame"><iframe title="${L('Aperçu', 'Preview')}" src="/demo/index.html?preview=1"></iframe></div>`;
        frame = pv.querySelector('iframe');
        if ('ResizeObserver' in window) new ResizeObserver(fit).observe(frame.parentElement);
        fit();
    };
    offMessages?.abort();
    offMessages = new AbortController();
    addEventListener('message', (e) => {
        if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow || e.data?.type !== 'quasar-demo-preview-ready') return;
        ready = true; send();
    }, { signal: offMessages.signal });
    pv.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.dev) device = b.dataset.dev; else if (b.dataset.pl) lang = b.dataset.pl;
        b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        fit(); refresh(50);
    });

    // ---------- list ----------
    const opts = (list, cur) => list.map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
    const card = (s, i, all) => {
        const keys = [...new Set([...Object.keys(s.texts?.fr || {}), ...Object.keys(s.texts?.en || {})])];
        const versions = history.get()[s.id] || [];
        return `<div class="ds-card ${s.id === open ? 'on' : ''} ${s.hidden ? 'off' : ''}" data-id="${esc(s.id)}">
            <div class="ds-h"><button type="button" class="ds-name" data-a="open">${esc(s.name)}${s.hidden ? ` (${L('masquée', 'hidden')})` : ''}</button>
                <select data-f="after">${opts(PLACES(), s.after)}</select><select data-f="tone">${opts(TONES(), s.tone)}</select>
                <button type="button" class="ds-i" data-a="up" title="${L('Monter', 'Move up')}" ${i ? '' : 'disabled'}><span class="material-icons">arrow_upward</span></button>
                <button type="button" class="ds-i" data-a="down" title="${L('Descendre', 'Move down')}" ${i < all.length - 1 ? '' : 'disabled'}><span class="material-icons">arrow_downward</span></button>
                <button type="button" class="ds-i" data-a="hide" title="${s.hidden ? L('Afficher', 'Show') : L('Masquer', 'Hide')}"><span class="material-icons">${s.hidden ? 'visibility_off' : 'visibility'}</span></button>
                <button type="button" class="ds-i" data-a="ask" title="${L('Modifier avec l’IA', 'Edit with the AI')}"><span class="material-icons">auto_awesome</span></button>
                <button type="button" class="ds-i" data-a="del" title="${L('Supprimer', 'Delete')}"><span class="material-icons">delete</span></button></div>
            ${s.id === open ? `<div class="ds-b">
                ${Object.entries(s.images || {}).map(([k, u]) => `<div class="ds-im">${/^https:\/\//.test(u) ? `<img class="ds-th" src="${esc(u)}" alt="">` : '<span class="ds-th"></span>'}<input data-img="${esc(k)}" value="${esc(u)}" placeholder="${esc(k)} : https://…"><label class="ds-i" title="${L('Téléverser', 'Upload')}"><span class="material-icons">upload</span><input type="file" accept="image/*" data-up="${esc(k)}" hidden></label></div>`).join('')}
                <div class="ds-g"><div class="ds-k">${L('Lien de menu (vide : aucun)', 'Menu link (empty: none)')}</div><input data-nav="fr" value="${esc(s.nav?.fr)}" placeholder="FR"><input data-nav="en" value="${esc(s.nav?.en)}" placeholder="EN">
                ${keys.map(k => `<div class="ds-k">${esc(k)}</div>${['fr', 'en'].map(l => `<textarea rows="${String(s.texts?.[l]?.[k] || '').length > 90 ? 3 : 1}" data-l="${l}" data-k="${esc(k)}" placeholder="${l.toUpperCase()}">${esc(s.texts?.[l]?.[k])}</textarea>`).join('')}`).join('')}</div>
                ${versions.length ? `<div class="ds-v">${L('Versions précédentes :', 'Previous versions:')} ${versions.map((v, n) => `<button type="button" data-a="restore" data-n="${n}">${esc(new Date(v.at).toLocaleString(L('fr-CA', 'en-CA'), { dateStyle: 'short', timeStyle: 'short' }))}</button>`).join('')}</div>` : ''}
            </div>` : ''}</div>`;
    };
    const render = () => {
        const list = state.get();
        box.innerHTML = list.map(card).join('');
        empty.hidden = !!list.length;
        empty.textContent = L('Aucune section sur mesure. Demandez-en une à l’assistant, en mots simples.', 'No custom section yet. Ask the assistant for one, in plain words.');
        // Deleted sections stay recoverable while a version is kept
        const gone = Object.entries(history.get()).filter(([id, v]) => v.length && !list.some(s => s.id === id));
        acts.innerHTML = `<button type="button" class="btn btn-sm btn-secondary" data-a="new"><span class="material-icons" style="font-size:16px;">auto_awesome</span> ${L('Créer une section avec l’IA', 'Create a section with the AI')}</button>
            ${gone.map(([id, v]) => `<button type="button" class="btn btn-sm btn-secondary" data-a="undelete" data-id="${esc(id)}"><span class="material-icons" style="font-size:16px;">restore</span> ${L('Récupérer', 'Restore')} « ${esc(v[0].section.name)} »</button>`).join('')}`;
        onCount?.(list.length);
        preview(); refresh(60);
    };
    const change = (id, fn) => { state.set(state.get().map(s => { if (s.id !== id) return s; const c = clone(s); fn(c); return c; })); };
    const keep = (id) => { const s = state.get().find(x => x.id === id); if (s) history.set(pushVersion(history.get(), s)); };

    root.addEventListener('click', (e) => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        const id = b.closest('.ds-card')?.dataset.id || b.dataset.id, a = b.dataset.a;
        const list = [...state.get()], i = list.findIndex(s => s.id === id);
        if (a === 'new') return ask(L('Crée une section ', 'Create a section '));
        if (a === 'ask') return ask(L(`Dans la section « ${list[i].name} », `, `In the “${list[i].name}” section, `));
        if (a === 'open') { open = open === id ? '' : id; focus = id; }
        else if (a === 'hide') change(id, s => { s.hidden = !s.hidden; });
        else if (a === 'up' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; state.set(list); }
        else if (a === 'down' && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; state.set(list); }
        else if (a === 'del') { keep(id); state.set(list.filter(s => s.id !== id)); }
        else if (a === 'restore') { const v = history.get()[id]?.[+b.dataset.n]; if (v) { const s = clone(v.section); keep(id); change(id, x => { Object.keys(x).forEach(k => delete x[k]); Object.assign(x, s); }); focus = id; } }
        else if (a === 'undelete') { const h = clone(history.get()), v = h[id]?.shift(); if (v && list.length < 8) { if (!h[id].length) delete h[id]; history.set(h); state.set([...list, v.section]); focus = id; } }
        render();
    });
    root.addEventListener('change', async (e) => {
        const t = e.target, id = t.closest('.ds-card')?.dataset.id;
        if (!id) return;
        if (t.dataset.f) { change(id, s => { s[t.dataset.f] = t.value; }); refresh(); }
        if (t.dataset.up && t.files?.[0]) {
            try { const url = await upload(t.files[0]); change(id, s => { s.images[t.dataset.up] = url; }); render(); }
            catch (err) { window.showToast?.(err.message, 'error'); }
        }
    });
    root.addEventListener('input', (e) => {
        const t = e.target, id = t.closest('.ds-card')?.dataset.id;
        if (!id || t.type === 'file') return;
        if (t.dataset.k) change(id, s => { s.texts = s.texts || {}; s.texts[t.dataset.l] = { ...(s.texts[t.dataset.l] || {}), [t.dataset.k]: t.value }; });
        else if (t.dataset.img) change(id, s => { s.images[t.dataset.img] = t.value.trim(); });
        else if (t.dataset.nav) change(id, s => { s.nav = { ...(s.nav || {}), [t.dataset.nav]: t.value }; });
        else return;
        refresh(400);
    });
    // Enter in a field must not save the whole demo
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); });

    render();
}
