/**
 * Demo editor › Marque › "Avis": layout of the reviews section — space (cards floating in 3D, one after another in
 * front of the camera, click to open; default, 3 reviews or more) or grid (cards).
 * Stored on the demo: revLook = { layout } (read by /demo/template-loader.js › applyRevLook). Saved right away.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const REV_LOOK_DEFAULTS = { layout: 'space' };
const LAYOUTS = [
    ['space', ['Cartes flottantes en 3D', 'Floating 3D cards'], ['Un avis après l’autre vient devant ; clic pour agrandir (3 avis ou plus).', 'One review after another comes to the front; click to enlarge (3 reviews or more).']],
    ['grid', ['Grille de cartes', 'Card grid'], ['Tous les avis côte à côte.', 'All reviews side by side.']]
];

const CSS = `
.dal{margin-top:18px;border-top:1px solid var(--border);padding-top:16px}
.dal-opts{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;margin-top:10px}
.dal-opts button{display:flex;flex-direction:column;gap:3px;text-align:left;border:1px solid var(--border);background:transparent;color:var(--text-main);border-radius:12px;padding:10px 12px;cursor:pointer}
.dal-opts button b{font-size:.88rem}.dal-opts button small{font-size:.75rem;color:var(--text-muted);line-height:1.35}
.dal-opts button.on,.dal-opts button:hover{border-color:var(--gold)}.dal-opts button.on b{color:var(--gold)}
.dal-status{font-size:.78rem;color:var(--text-muted);min-height:1.1em}.dal-status.ok{color:#3ecf8e}.dal-status.bad{color:#fca5a5}
`;

export function revLookBlock() { return `<div class="dal" id="drl-root"></div>`; }

/** state: { get(), set(look) }, demo(): the form's demo, persist(look): saves on Firestore. */
export function mountRevLook(root, { state, demo, persist }) {
    if (!root) return;
    if (!document.getElementById('dal-style')) document.head.insertAdjacentHTML('beforeend', `<style id="dal-style">${CSS}</style>`);
    let timer = null, status = '', cls = '';
    const A = () => ({ ...REV_LOOK_DEFAULTS, ...(state.get() || {}) });
    const show = () => { const s = root.querySelector('.dal-status'); if (s) { s.textContent = status; s.className = `dal-status ${cls}`; } };
    const save = () => {
        clearTimeout(timer); status = L('Enregistrement…', 'Saving…'); cls = ''; show();
        timer = setTimeout(async () => {
            try { const ok = await persist(A()); status = ok === false ? L('Sera enregistré avec la démo (bouton Enregistrer).', 'Will be saved with the demo (Save button).') : L('✓ Enregistré sur la démo', '✓ Saved on the demo'); cls = ok === false ? '' : 'ok'; }
            catch (e) { status = `${L('Non enregistré', 'Not saved')} : ${e.message}`; cls = 'bad'; }
            show();
        }, 400);
    };
    const siteUrl = () => {
        const d = demo(), q = `rev=${b64(A())}`;
        return /^localhost$|^127\./.test(location.hostname) && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}#reviews` : `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || '')}?${q}#reviews`;
    };
    function paint() {
        const a = A(), d = demo();
        root.innerHTML = `
            <div class="dm-sub" style="margin-top:0">${L('Section « Avis »', 'Reviews section')}</div>
            <div class="text-muted" style="font-size:.82rem;line-height:1.5">${L('Comment les avis s’affichent. Les avis simulés gardent toujours la mention « Avis simulé ».', 'How the reviews show. Simulated reviews always keep their « Simulated review » tag.')}</div>
            <div class="dal-opts">${LAYOUTS.map(([k, n, t]) => `<button type="button" data-layout="${k}" class="${a.layout === k ? 'on' : ''}"><b>${esc(L(...n))}</b><small>${esc(L(...t))}</small></button>`).join('')}</div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px">
                ${d.slug || d.id ? `<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${esc(siteUrl())}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none"><span class="material-icons" style="font-size:16px">language</span>${L('Voir sur le site', 'See on the site')}</a>` : ''}
                <span class="dal-status ${cls}">${esc(status)}</span>
            </div>`;
    }
    root.addEventListener('click', (e) => {
        const k = e.target.closest('[data-layout]')?.dataset.layout; if (!k) return;
        state.set({ ...A(), layout: k }); save(); paint();
    });
    paint();
}
