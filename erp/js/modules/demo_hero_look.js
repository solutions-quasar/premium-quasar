/**
 * Demo editor › Marque › "Hero (accueil)": look of the immersive home hero — photo edge to edge or framed with
 * rounded corners, text bottom-left or centred, selling points under the hero or as glass chips inside it, second
 * button as a link or a glass pill, veil on the photo, height, scroll hint, soft animation of the main button.
 * Stored on the demo: heroLook = { … } (read by /demo/template-loader.js › applyHeroLook). Saved right away.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const HERO_LOOK_DEFAULTS = { frame: 'bleed', align: 'left', proof: 'inside', second: 'glass', shade: 'normal', height: 'full', cue: true, cta: 'ring', chips: 'rule', btn: 'auto' };
const PRESETS = [
    [['Moderne verre', 'Modern glass'], HERO_LOOK_DEFAULTS],
    [['Centré élégant', 'Centred elegant'], { frame: 'framed', align: 'center', proof: 'inside', second: 'glass', shade: 'strong', height: 'full', cue: false }],
    [['Compact', 'Compact'], { frame: 'bleed', align: 'left', proof: 'inside', second: 'glass', shade: 'normal', height: 'tall', cue: false }],
    [['Classique (ancien)', 'Classic (old)'], { frame: 'bleed', align: 'left', proof: 'below', second: 'link', shade: 'normal', height: 'full', cue: false }]
];

const CSS = `
.dhl{margin-top:18px;border-top:1px solid var(--border);padding-top:16px}
.dhl-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:10px 14px;align-items:end;margin-top:10px}
.dhl-f label{display:block;font-size:.74rem;color:var(--text-muted);margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em}
.dhl-f select{width:100%;height:40px;margin:0;padding:0 10px}
.dhl-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.dhl-chips button{border:1px solid var(--border);background:transparent;color:var(--text-main);border-radius:999px;padding:5px 12px;font-size:.8rem;cursor:pointer}
.dhl-chips button:hover,.dhl-chips button.on{border-color:var(--gold);color:var(--gold)}
.dhl-chk{display:flex;gap:14px;flex-wrap:wrap;margin-top:12px}
.dhl-chk label{display:inline-flex;align-items:center;gap:7px;font-size:.84rem;color:var(--text-main);cursor:pointer}
.dhl-status{font-size:.78rem;color:var(--text-muted);min-height:1.1em}.dhl-status.ok{color:#3ecf8e}.dhl-status.bad{color:#fca5a5}
`;

export function heroLookBlock() { return `<div class="dhl" id="dhl-root"></div>`; }

/** state: { get(), set(look) }, demo(): the form's demo, persist(look): saves on Firestore. */
export function mountHeroLook(root, { state, demo, persist }) {
    if (!root) return;
    if (!document.getElementById('dhl-style')) document.head.insertAdjacentHTML('beforeend', `<style id="dhl-style">${CSS}</style>`);
    let timer = null, status = '', cls = '';
    const H = () => ({ ...HERO_LOOK_DEFAULTS, ...(state.get() || {}) });
    const show = () => { const s = root.querySelector('.dhl-status'); if (s) { s.textContent = status; s.className = `dhl-status ${cls}`; } };
    const save = () => {
        clearTimeout(timer); status = L('Enregistrement…', 'Saving…'); cls = ''; show();
        timer = setTimeout(async () => {
            try { const ok = await persist(H()); status = ok === false ? L('Sera enregistré avec la démo (bouton Enregistrer).', 'Will be saved with the demo (Save button).') : L('✓ Enregistré sur la démo', '✓ Saved on the demo'); cls = ok === false ? '' : 'ok'; }
            catch (e) { status = `${L('Non enregistré', 'Not saved')} : ${e.message}`; cls = 'bad'; }
            show();
        }, 600);
    };
    const siteUrl = () => {
        const d = demo(), q = `hero=${b64(H())}`;
        return /^localhost$|^127\./.test(location.hostname) && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}` : `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || '')}?${q}`;
    };
    const same = (a, b) => Object.keys(HERO_LOOK_DEFAULTS).filter(k => k !== 'cta' && k !== 'chips').every(k => a[k] === b[k]);
    const set = (patch) => { state.set({ ...H(), ...patch }); save(); paint(); };
    function paint() {
        const h = H(), d = demo();
        const sel = (k, label, list) => `<div class="dhl-f"><label>${label}</label><select class="form-input" data-k="${k}">${list.map(([v, t]) => `<option value="${v}" ${h[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;
        root.innerHTML = `
            <div class="dm-sub" style="margin-top:0">${L('Hero (page d’accueil)', 'Hero (home page)')}</div>
            <div class="text-muted" style="font-size:.82rem;line-height:1.5">${L('La grande photo du haut de l’accueil : cadre, position du texte, points forts, boutons.', 'The big photo at the top of the home page: frame, text position, selling points, buttons.')}</div>
            <div class="dhl-chips">${PRESETS.map(([n, p], i) => `<button type="button" data-preset="${i}" class="${same(h, { ...HERO_LOOK_DEFAULTS, ...p }) ? 'on' : ''}">${esc(L(...n))}</button>`).join('')}</div>
            <div class="dhl-row">
                ${sel('frame', L('Cadre', 'Frame'), [['bleed', L('Photo bord à bord', 'Edge to edge')], ['framed', L('Encadrée, coins arrondis', 'Framed, rounded corners')]])}
                ${sel('align', L('Texte', 'Text'), [['left', L('En bas à gauche', 'Bottom left')], ['center', L('Centré', 'Centred')]])}
                ${sel('proof', L('Points forts', 'Selling points'), [['below', L('Bande sous le hero', 'Strip under the hero')], ['inside', L('Dans le hero, sous les boutons', 'In the hero, under the buttons')]])}
                ${sel('chips', L('Style des points forts', 'Selling points style'), [['rule', L('Filet au-dessus', 'Thin line above')], ['inline', L('Coche + texte', 'Check + text')], ['dots', L('Une ligne, points', 'One line, dots')], ['caps', L('Petites capitales', 'Small capitals')], ['glass', L('Pastilles en verre', 'Glass chips')]])}
                ${sel('second', L('2e bouton', '2nd button'), [['link', L('Lien discret', 'Quiet link')], ['glass', L('Pilule en verre', 'Glass pill')]])}
                ${sel('shade', L('Voile sur la photo', 'Veil on the photo'), [['light', L('Léger', 'Light')], ['normal', L('Normal', 'Normal')], ['strong', L('Fort', 'Strong')]])}
                ${sel('height', L('Hauteur', 'Height'), [['full', L('Plein écran', 'Full screen')], ['tall', L('80 % de l’écran', '80 % of the screen')]])}
                ${sel('btn', L('Style du bouton principal', 'Main button style'), [['auto', L('Auto (vague pour spas et beauté)', 'Auto (wave for spas and beauty)')], ['classic', L('Classique (plein)', 'Classic (solid)')], ['wave', L('Vague fluide + flèche', 'Fluid wave + arrow')]])}
                ${sel('cta', L('Animation du bouton principal', 'Main button animation'), [['none', L('Aucune', 'None')], ['glow', L('Lueur', 'Glow')], ['shine', L('Reflet', 'Shine')], ['arrow', L('Flèche', 'Arrow')], ['breathe', L('Respiration', 'Breathe')], ['ring', L('Onde', 'Ring')], ['tilt', L('Bouton 3D (pivote au défilement)', '3D button (tilts on scroll)')]])}
            </div>
            <div class="dhl-chk"><label><input type="checkbox" data-k="cue" ${h.cue ? 'checked' : ''}> ${L('Indicateur de défilement (ordinateur)', 'Scroll hint (computer)')}</label></div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px">
                ${d.slug || d.id ? `<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${esc(siteUrl())}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none"><span class="material-icons" style="font-size:16px">language</span>${L('Voir sur le site', 'See on the site')}</a>` : ''}
                <span class="dhl-status ${cls}">${esc(status)}</span>
            </div>`;
    }
    root.addEventListener('change', (e) => {
        const k = e.target.dataset.k; if (!k) return;
        set({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
    });
    root.addEventListener('click', (e) => {
        const p = e.target.closest('[data-preset]')?.dataset.preset; if (p === undefined) return;
        set({ ...HERO_LOOK_DEFAULTS, ...PRESETS[Number(p)][1], cta: H().cta, chips: H().chips, btn: H().btn });
    });
    paint();
}
