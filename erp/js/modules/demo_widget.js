/**
 * Demo editor › Marque › "Widget de discussion": the look of the chat / call widget on the demo site
 * (style, side, colour, avatar, greeting bubble, light / dark panel). Stored on the demo: widget = { … };
 * read by /demo/agent-chat.js, which also follows the design shown ("auto"). Saved on the demo right away.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const WIDGET_DEFAULTS = { style: 'auto', position: 'right', color: '', avatar: 'initial', photo: '', teaser: true, teaserDelay: 5, panel: 'auto' };

const STYLES = () => [
    ['auto', L('Automatique (suit le design)', 'Automatic (follows the design)'), L('Verre sur un design sombre, pastille sur un design clair.', 'Glass on a dark design, pill on a light one.')],
    ['pill', L('Pastille', 'Pill'), L('Avatar + « Des questions ? » + écrire / appeler.', 'Avatar + “Questions?” + write / call.')],
    ['bubble', L('Bulle', 'Bubble'), L('Un rond discret avec l’icône.', 'A discreet round icon.')],
    ['glass', L('Verre', 'Glass'), L('Translucide et flouté, très premium sur une photo.', 'Translucent and blurred, premium over a photo.')],
    ['tab', L('Onglet', 'Tab'), L('Une languette sur le bord de l’écran.', 'A tab on the edge of the screen.')],
    ['avatar', L('Avatar', 'Avatar'), L('La photo de l’agent ou le logo, « en ligne ».', 'The agent’s photo or the logo, “online”.')]
];

const CSS = `
.dw{margin-top:18px;border-top:1px solid var(--border);padding-top:16px}
.dw-styles{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;margin:8px 0 12px}
.dw-st{border:1px solid var(--border);border-radius:10px;padding:10px 11px;cursor:pointer;background:rgba(255,255,255,.02);text-align:left;color:var(--text-main);font:inherit}
.dw-st b{display:block;font-size:.86rem}.dw-st small{display:block;color:var(--text-muted);font-size:.74rem;line-height:1.35;margin-top:3px}
.dw-st.on{border-color:var(--gold);background:rgba(223,165,58,.09)}
.dw-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px 14px;align-items:end}
.dw-f label{display:block;font-size:.74rem;color:var(--text-muted);margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em}
.dw-f select,.dw-f input[type=number]{width:100%;height:40px;margin:0;padding:0 10px}
.dw-photos{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.dw-photos button{width:44px;height:44px;border-radius:50%;border:2px solid transparent;padding:0;overflow:hidden;background:#222;cursor:pointer}
.dw-photos button.on{border-color:var(--gold)}.dw-photos img{width:100%;height:100%;object-fit:cover}
.dw-status{font-size:.78rem;color:var(--text-muted);min-height:1.1em;margin-top:8px}.dw-status.ok{color:#3ecf8e}.dw-status.bad{color:#fca5a5}
`;

export function widgetBlock() {
    return `<div class="dw" id="dw-root"></div>`;
}

/**
 * state: { get(): widget, set(widget) }, demo(): the demo as in the form, persist(widget): saves it on the demo,
 * site: base URL of the demo site.
 */
export function mountWidget(root, { state, demo, persist }) {
    if (!root) return;
    if (!document.getElementById('dw-style')) document.head.insertAdjacentHTML('beforeend', `<style id="dw-style">${CSS}</style>`);
    let timer = null, status = '', cls = '';
    const W = () => ({ ...WIDGET_DEFAULTS, ...(state.get() || {}) });
    const save = () => {
        clearTimeout(timer);
        status = L('Enregistrement…', 'Saving…'); cls = ''; showStatus();
        timer = setTimeout(async () => {
            try { const ok = await persist(W()); status = ok === false ? L('Sera enregistré avec la démo (bouton Enregistrer).', 'Will be saved with the demo (Save button).') : L('✓ Enregistré sur la démo', '✓ Saved on the demo'); cls = ok === false ? '' : 'ok'; }
            catch (e) { status = `${L('Non enregistré', 'Not saved')} : ${e.message}`; cls = 'bad'; }
            showStatus();
        }, 600);
    };
    const showStatus = () => { const s = root.querySelector('.dw-status'); if (s) { s.textContent = status; s.className = `dw-status ${cls}`; } };
    const set = (k, v) => { state.set({ ...W(), [k]: v }); save(); paint(); };
    const siteUrl = () => {
        const d = demo();
        const q = `widget=${b64(W())}${Array.isArray(d.designs) && d.designs.length ? `&designs=${b64(d.designs)}` : ''}`;
        return /^localhost$|^127\./.test(location.hostname) && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}` : `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || '')}?${q}`;
    };
    function paint() {
        const w = W(), d = demo();
        const photos = [...new Set([d.heroImage, d.aboutImage, ...(d.gallery || []), ...(d.services || []).map(s => s.image)].filter(u => /^https:\/\//.test(u || '')))].slice(0, 16);
        root.innerHTML = `
            <div class="dm-sub" style="margin-top:0">${L('Widget de discussion', 'Chat widget')}</div>
            <div class="text-muted" style="font-size:.82rem;line-height:1.5">${L('Le bouton « Des questions ? » du site (clavardage et appel avec l’agent IA). Par défaut, il prend la police, les arrondis et le mode clair / sombre du design affiché.', 'The site’s “Questions?” button (chat and call with the AI agent). By default it takes the font, corners and light / dark mode of the design shown.')}</div>
            <div class="dw-styles">${STYLES().map(([k, n, t]) => `<button type="button" class="dw-st ${w.style === k ? 'on' : ''}" data-st="${k}"><b>${esc(n)}</b><small>${esc(t)}</small></button>`).join('')}</div>
            <div class="dw-row">
                <div class="dw-f"><label>${L('Côté', 'Side')}</label><select class="form-input" data-k="position"><option value="right" ${w.position === 'right' ? 'selected' : ''}>${L('Droite', 'Right')}</option><option value="left" ${w.position === 'left' ? 'selected' : ''}>${L('Gauche', 'Left')}</option></select></div>
                <div class="dw-f"><label>${L('Fenêtre de discussion', 'Chat window')}</label><select class="form-input" data-k="panel">${[['auto', L('Suit le design', 'Follows the design')], ['light', L('Claire', 'Light')], ['dark', L('Sombre', 'Dark')]].map(([k, n]) => `<option value="${k}" ${w.panel === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
                <div class="dw-f"><label>${L('Couleur', 'Colour')}</label><div style="display:flex;gap:6px;align-items:center"><input type="color" data-k="color" value="${/^#[0-9a-f]{6}$/i.test(w.color) ? w.color : (d.primaryColor || '#DFA53A')}" style="width:44px;height:36px;border:0;background:none;padding:0"><button type="button" class="btn btn-secondary btn-sm" data-brand>${L('Marque', 'Brand')}</button>${w.color ? '' : `<span class="text-muted" style="font-size:.75rem">(${L('marque', 'brand')})</span>`}</div></div>
                <div class="dw-f"><label>${L('Avatar', 'Avatar')}</label><select class="form-input" data-k="avatar">${[['initial', L('Initiale de l’agent', 'Agent’s initial')], ['logo', 'Logo'], ['photo', L('Photo', 'Photo')]].map(([k, n]) => `<option value="${k}" ${w.avatar === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
                <div class="dw-f"><label style="text-transform:none;letter-spacing:0;font-size:.86rem;color:var(--text-main);display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" data-k="teaser" ${w.teaser !== false ? 'checked' : ''}> ${L('Bulle d’accueil', 'Greeting bubble')}</label></div>
                <div class="dw-f"><label>${L('Après (secondes)', 'After (seconds)')}</label><input type="number" class="form-input" data-k="teaserDelay" min="1" max="60" value="${Number(w.teaserDelay) || 5}" ${w.teaser !== false ? '' : 'disabled'}></div>
            </div>
            ${w.avatar === 'photo' ? `<div class="dw-photos">${photos.map(u => `<button type="button" data-photo="${esc(u)}" class="${w.photo === u ? 'on' : ''}"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('') || `<span class="text-muted" style="font-size:.8rem">${L('Aucune photo dans la démo.', 'No photo in the demo.')}</span>`}</div>` : ''}
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px">
                ${d.slug || d.id ? `<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${esc(siteUrl())}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none"><span class="material-icons" style="font-size:16px">language</span>${L('Voir sur le site', 'See on the site')}</a>` : ''}
                <div class="dw-status ${cls}">${esc(status)}</div>
            </div>`;
    }
    root.addEventListener('click', (e) => {
        const st = e.target.closest('[data-st]'); if (st) return set('style', st.dataset.st);
        const ph = e.target.closest('[data-photo]'); if (ph) return set('photo', ph.dataset.photo);
        if (e.target.closest('[data-brand]')) return set('color', '');
    });
    root.addEventListener('change', (e) => {
        const k = e.target.dataset.k; if (!k) return;
        const v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Math.max(1, Math.min(60, Number(e.target.value) || 5)) : e.target.value;
        set(k, v);
    });
    paint();
}
