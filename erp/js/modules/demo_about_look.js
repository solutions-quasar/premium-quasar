/**
 * Demo editor › Marque › "À propos": layout of the about section — overlap (wide photo, text card over it; default),
 * refined classic (photo + text, glass badge with the Google rating or the town, offset frame), full width (photo
 * fills the left half of the screen), quote (first sentence as a large quote, arch-shaped photo).
 * Stored on the demo: aboutLook = { layout } (read by /demo/template-loader.js › applyAboutLook). Saved right away.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const ABOUT_LOOK_DEFAULTS = { layout: 'overlap' };
const LAYOUTS = [
    ['overlap', ['Superposé', 'Overlap'], ['Grande photo, la carte de texte la chevauche.', 'Wide photo, the text card over it.']],
    ['classic', ['Classique raffiné', 'Refined classic'], ['Photo + texte, badge (note Google ou ville), cadre décalé.', 'Photo + text, badge (Google rating or town), offset frame.']],
    ['bleed', ['Pleine largeur', 'Full width'], ['La photo remplit la moitié gauche de l’écran.', 'The photo fills the left half of the screen.']],
    ['quote', ['Citation', 'Quote'], ['La 1re phrase en grande citation, photo en arche.', 'First sentence as a large quote, arch-shaped photo.']]
];

const CSS = `
.dal{margin-top:18px;border-top:1px solid var(--border);padding-top:16px}
.dal-opts{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;margin-top:10px}
.dal-opts button{display:flex;flex-direction:column;gap:3px;text-align:left;border:1px solid var(--border);background:transparent;color:var(--text-main);border-radius:12px;padding:10px 12px;cursor:pointer}
.dal-opts button b{font-size:.88rem}.dal-opts button small{font-size:.75rem;color:var(--text-muted);line-height:1.35}
.dal-opts button.on,.dal-opts button:hover{border-color:var(--gold)}.dal-opts button.on b{color:var(--gold)}
.dal-status{font-size:.78rem;color:var(--text-muted);min-height:1.1em}.dal-status.ok{color:#3ecf8e}.dal-status.bad{color:#fca5a5}
`;

export function aboutLookBlock() { return `<div class="dal" id="dal-root"></div>`; }

/** state: { get(), set(look) }, demo(): the form's demo, persist(look): saves on Firestore. */
export function mountAboutLook(root, { state, demo, persist }) {
    if (!root) return;
    if (!document.getElementById('dal-style')) document.head.insertAdjacentHTML('beforeend', `<style id="dal-style">${CSS}</style>`);
    let timer = null, status = '', cls = '';
    const A = () => ({ ...ABOUT_LOOK_DEFAULTS, ...(state.get() || {}) });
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
        const d = demo(), q = `about=${b64(A())}`;
        return /^localhost$|^127\./.test(location.hostname) && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}#about` : `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || '')}?${q}#about`;
    };
    function paint() {
        const a = A(), d = demo();
        root.innerHTML = `
            <div class="dm-sub" style="margin-top:0">${L('Section « À propos »', 'About section')}</div>
            <div class="text-muted" style="font-size:.82rem;line-height:1.5">${L('Disposition de la photo et du texte. Sans photo « À propos », le texte s’affiche seul.', 'How the photo and text are laid out. Without an about photo, the text shows alone.')}</div>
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
