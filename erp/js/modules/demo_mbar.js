/**
 * Demo editor › Marque › "Barre du bas (mobile)": the Call / Write / ☰ bar on phones — background (page colour,
 * white, light or dark glass, dark, brand, custom), opacity, glass blur, stuck to the bottom or floating, corner
 * radius (up to a pill), border, shadow. Stored on the demo: mbar = { … } (read by /demo/template-loader.js › applyMbar).
 * Saved on the demo right away.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Default since 2026-12-18: no bar, only the buttons (style none)
export const MBAR_DEFAULTS = { style: 'none', color: '#0F1416', opacity: 55, blur: 24, shape: 'float', radius: 40, border: true, shadow: 'soft', layout: 'smart' };
const PRESETS = [
    [['Boutons seuls (sans fond)', 'Buttons only (no background)'], { style: 'none', opacity: 72, blur: 24, shape: 'float', radius: 40, border: false, shadow: 'none' }],
    [['Givré pleine largeur (ancien)', 'Frosted full width (old)'], { style: 'light', opacity: 90, blur: 16, shape: 'edge', radius: 0, border: true, shadow: 'none' }],
    [['Verre clair flottant', 'Floating light glass'], { style: 'glass-light', opacity: 55, blur: 24, shape: 'float', radius: 40, border: true, shadow: 'soft' }],
    [['Verre sombre flottant', 'Floating dark glass'], { style: 'glass-dark', opacity: 55, blur: 24, shape: 'float', radius: 40, border: true, shadow: 'soft' }],
    [['Sombre arrondi', 'Rounded dark'], { style: 'dark', opacity: 94, blur: 0, shape: 'edge', radius: 24, border: false, shadow: 'strong' }],
    [['Marque flottante', 'Floating brand'], { style: 'brand', opacity: 100, blur: 0, shape: 'float', radius: 40, border: false, shadow: 'soft' }],
    [['Blanc net', 'Clean white'], { style: 'white', opacity: 100, blur: 0, shape: 'edge', radius: 20, border: true, shadow: 'soft' }]
];

const CSS = `
.dmb{margin-top:18px;border-top:1px solid var(--border);padding-top:16px}
.dmb-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:10px 14px;align-items:end;margin-top:10px}
.dmb-f label{display:flex;justify-content:space-between;font-size:.74rem;color:var(--text-muted);margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em}
.dmb-f select{width:100%;height:40px;margin:0;padding:0 10px}
.dmb-f input[type=range]{width:100%;accent-color:var(--gold)}
.dmb-f input[type=color]{width:44px;height:36px;border:0;background:none;padding:0;cursor:pointer}
.dmb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.dmb-chips button{border:1px solid var(--border);background:transparent;color:var(--text-main);border-radius:999px;padding:5px 12px;font-size:.8rem;cursor:pointer}
.dmb-chips button:hover{border-color:var(--gold);color:var(--gold)}
.dmb-chk{display:flex;gap:14px;flex-wrap:wrap;margin-top:12px}
.dmb-chk label{display:inline-flex;align-items:center;gap:7px;font-size:.84rem;color:var(--text-main);cursor:pointer}
.dmb-pv{position:relative;margin-top:12px;width:260px;height:170px;border-radius:18px;overflow:hidden;border:1px solid var(--border);background-size:cover;background-position:center}
.dmb-pv-bar{position:absolute;display:grid;grid-template-columns:1fr 1fr 34px;gap:6px;padding:7px 9px}
.dmb-pv-bar span{height:34px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-size:.72rem;font-weight:600}
.dmb-status{font-size:.78rem;color:var(--text-muted);min-height:1.1em}.dmb-status.ok{color:#3ecf8e}.dmb-status.bad{color:#fca5a5}
`;

export function mbarBlock() { return `<div class="dmb" id="dmb-root"></div>`; }

const hex = (h, d) => (/^#[0-9a-f]{6}$/i.test(h || '') ? h : d);
const isDark = (h) => { const n = parseInt(h.slice(1), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2] < 0.4; };

/** state: { get(), set(mbar) }, demo(): the form's demo, persist(mbar): saves on Firestore. */
export function mountMbar(root, { state, demo, persist }) {
    if (!root) return;
    if (!document.getElementById('dmb-style')) document.head.insertAdjacentHTML('beforeend', `<style id="dmb-style">${CSS}</style>`);
    let timer = null, status = '', cls = '';
    const M = () => ({ ...MBAR_DEFAULTS, ...(state.get() || {}) });
    const show = () => { const s = root.querySelector('.dmb-status'); if (s) { s.textContent = status; s.className = `dmb-status ${cls}`; } };
    const save = () => {
        clearTimeout(timer); status = L('Enregistrement…', 'Saving…'); cls = ''; show();
        timer = setTimeout(async () => {
            try { const ok = await persist(M()); status = ok === false ? L('Sera enregistré avec la démo (bouton Enregistrer).', 'Will be saved with the demo (Save button).') : L('✓ Enregistré sur la démo', '✓ Saved on the demo'); cls = ok === false ? '' : 'ok'; }
            catch (e) { status = `${L('Non enregistré', 'Not saved')} : ${e.message}`; cls = 'bad'; }
            show();
        }, 600);
    };
    const siteUrl = () => {
        const d = demo(), q = `mbar=${b64(M())}`;
        return /^localhost$|^127\./.test(location.hostname) && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}` : `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || '')}?${q}`;
    };
    // Small phone mock-up: same colours as the site
    const preview = () => {
        const m = M(), d = demo(), primary = hex(d.primaryColor, '#C9A84C'), custom = hex(m.color, '#0F1416');
        const base = { light: '#ffffff', white: '#ffffff', 'glass-light': '#ffffff', dark: '#0F1216', 'glass-dark': '#0F1216', none: '#0F1216', brand: primary, custom }[m.style] || '#ffffff';
        const none = m.style === 'none';
        const dark = ['dark', 'glass-dark', 'none'].includes(m.style) || (m.style === 'brand' && isDark(primary)) || (m.style === 'custom' && isDark(custom));
        const r = m.radius >= 40 ? 999 : m.radius, float = m.shape === 'float';
        const line = dark ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.1)';
        const shadow = { none: 'none', soft: float ? '0 -6px 20px -8px rgba(0,0,0,.35)' : '0 -6px 18px -10px rgba(0,0,0,.3)', strong: float ? '0 -10px 28px -6px rgba(0,0,0,.5)' : '0 -8px 26px -6px rgba(0,0,0,.45)' }[m.shadow] || 'none';
        const bar = none ? (float ? 'left:8px;right:8px;bottom:0' : 'left:0;right:0;bottom:0') : [
            float ? 'left:8px;right:8px;bottom:0' : 'left:0;right:0;bottom:0',
            `background:color-mix(in srgb, ${base} ${m.opacity}%, transparent)`,
            `backdrop-filter:blur(${m.blur}px);-webkit-backdrop-filter:blur(${m.blur}px)`,
            `border-radius:${float ? `${Math.min(r, 18)}px ${Math.min(r, 18)}px 0 0` : `${r}px ${r}px 0 0`}`,
            m.border ? (float ? `border:1px solid ${line};border-bottom:0` : `border-top:1px solid ${line}`) : '',
            `box-shadow:${shadow}`
        ].join(';');
        const glass = `background:color-mix(in srgb, #0F1216 ${Math.max(m.opacity, 72)}%, transparent);backdrop-filter:blur(${m.blur}px);border:1px solid rgba(255,255,255,.14);color:#fff;box-shadow:0 6px 16px -8px rgba(0,0,0,.45)`;
        const light = none ? glass : dark ? 'background:rgba(255,255,255,.14);color:#fff' : (m.style === 'brand' ? 'background:rgba(255,255,255,.35);color:#111' : 'background:rgba(0,0,0,.06);color:#111');
        const main = m.style === 'brand' ? `background:#fff;color:${primary}` : `background:${primary};color:#fff`;
        const img = d.heroImage ? `background-image:url('${esc(d.heroImage)}')` : 'background-image:linear-gradient(135deg,#d9d4cc,#8b8478)';
        // Layout: the hero's button (wide) + Call, or Call / Write (smart: as shown over the hero). The menu (☰)
        // is a round button of its own beside the bar
        const ctaTxt = esc(L(d.heroCta_fr || d.heroCta || 'Faire une demande', d.heroCta || d.heroCta_fr || 'Make a request'));
        const cell = 'display:block;line-height:34px;text-align:center;padding:0 8px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis';
        const btns = m.layout === 'cta-icons' ? `<span style="${main};${cell}">${ctaTxt}</span><span style="${light}">📞</span>`
            : m.layout === 'cta-menu' ? `<span style="${main};${cell}">${ctaTxt}</span>`
            : `<span style="${light}">${L('Appeler', 'Call')}</span><span style="${light}">${L('Écrire', 'Write')}</span>`;
        const cols = m.layout === 'cta-icons' ? '1fr 34px' : m.layout === 'cta-menu' ? '1fr' : '1fr 1fr';
        const menuBg = `background:color-mix(in srgb, ${base} ${none ? Math.max(m.opacity, 72) : m.opacity}%, transparent);backdrop-filter:blur(${m.blur}px);border:1px solid ${line};color:${dark ? '#fff' : '#111'}`;
        const burger = `<span style="position:absolute;right:8px;bottom:8px;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:.8rem;box-shadow:0 6px 16px -8px rgba(0,0,0,.45);${menuBg}">☰</span>`;
        return `<div class="dmb-pv" style="${img}"><div class="dmb-pv-bar" style="${bar.replace(/right:\d+px/, `right:${float ? 50 : 44}px`)};grid-template-columns:${cols}">${btns}</div>${burger}</div>`;
    };
    const set = (patch, repaint = true) => {
        state.set({ ...M(), ...patch }); save();
        if (repaint) return paint();
        root.querySelector('.dmb-pv').outerHTML = preview();
        const a = root.querySelector('[data-site-mbar]'); if (a) a.href = siteUrl();
    };
    function paint() {
        const m = M(), d = demo();
        const sel = (k, label, list) => `<div class="dmb-f"><label>${label}</label><select class="form-input" data-k="${k}">${list.map(([v, t]) => `<option value="${v}" ${String(m[k]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;
        const rng = (k, label, min, max, txt) => `<div class="dmb-f"><label><span>${label}</span><b data-v="${k}">${txt(m[k])}</b></label><input type="range" data-k="${k}" min="${min}" max="${max}" step="1" value="${m[k]}"></div>`;
        root.innerHTML = `
            <div class="dm-sub" style="margin-top:0">${L('Barre du bas (mobile)', 'Bottom bar (mobile)')}</div>
            <div class="text-muted" style="font-size:.82rem;line-height:1.5">${L('Les boutons Appeler / Écrire en bas de l’écran sur téléphone, avec le menu ☰ en bouton rond à côté.', 'The Call / Write buttons at the bottom of the screen on phones, with the ☰ menu as a round button beside them.')} ${L('Elle monte du bas quelques secondes après l’arrivée sur la page.', 'It rises from the bottom a few seconds after the page opens.')}</div>
            ${sel('layout', L('Disposition des boutons', 'Button layout'), [['smart', L('Intelligente : Appeler · Écrire tant que le bouton du hero se voit, puis ce bouton + Appeler', 'Smart: Call · Write while the hero’s button is in view, then that button + Call')], ['cta-icons', L('Bouton du hero + Appeler (toujours)', 'Hero button + Call (always)')], ['cta-menu', L('Bouton du hero seul', 'Hero button only')], ['classic', L('Appeler · Écrire (sans le bouton du hero)', 'Call · Write (no hero button)')]])}
            <div class="dmb-chips">${PRESETS.map(([n], i) => `<button type="button" data-preset="${i}">${esc(L(...n))}</button>`).join('')}</div>
            ${preview()}
            <div class="dmb-row">
                ${sel('style', L('Fond', 'Background'), [['light', L('Couleur de la page (givré)', 'Page colour (frosted)')], ['white', L('Blanc', 'White')], ['glass-light', L('Verre clair', 'Light glass')], ['dark', L('Sombre', 'Dark')], ['glass-dark', L('Verre sombre', 'Dark glass')], ['none', L('Aucun (boutons seuls)', 'None (buttons only)')], ['brand', L('Couleur de la marque', 'Brand colour')], ['custom', L('Couleur personnalisée', 'Custom colour')]])}
                ${m.style === 'custom' ? `<div class="dmb-f"><label>${L('Couleur', 'Colour')}</label><input type="color" data-k="color" value="${esc(hex(m.color, '#0F1416'))}"></div>` : ''}
                ${rng('opacity', L('Opacité', 'Opacity'), 20, 100, v => `${v} %`)}
                ${rng('blur', L('Flou (effet verre)', 'Blur (glass effect)'), 0, 40, v => `${v} px`)}
                ${sel('shape', L('Forme', 'Shape'), [['edge', L('Collée en bas (pleine largeur)', 'Stuck to the bottom (full width)')], ['float', L('Flottante (avec marge)', 'Floating (with margin)')]])}
                ${rng('radius', L('Arrondi des coins', 'Corner radius'), 0, 40, v => (v >= 40 ? L('pilule', 'pill') : `${v} px`))}
                ${sel('shadow', L('Ombre', 'Shadow'), [['none', L('Aucune', 'None')], ['soft', L('Douce', 'Soft')], ['strong', L('Marquée', 'Strong')]])}
            </div>
            <div class="dmb-chk"><label><input type="checkbox" data-k="border" ${m.border ? 'checked' : ''}> ${L('Bordure fine', 'Thin border')}</label></div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px">
                ${d.slug || d.id ? `<a class="btn btn-secondary btn-sm" data-site-mbar target="_blank" rel="noopener" href="${esc(siteUrl())}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none"><span class="material-icons" style="font-size:16px">smartphone</span>${L('Voir sur le site (en mode téléphone)', 'See on the site (phone view)')}</a>` : ''}
                <span class="dmb-status ${cls}">${esc(status)}</span>
            </div>`;
    }
    root.addEventListener('input', (e) => {
        const k = e.target.dataset.k; if (!k) return;
        if (e.target.type === 'range') {
            const v = Number(e.target.value), b = root.querySelector(`[data-v="${k}"]`);
            if (b) b.textContent = k === 'opacity' ? `${v} %` : k === 'radius' && v >= 40 ? L('pilule', 'pill') : `${v} px`;
            set({ [k]: v }, false);
        } else if (e.target.type === 'color') set({ [k]: e.target.value.toUpperCase() }, false);
    });
    root.addEventListener('change', (e) => {
        const k = e.target.dataset.k; if (!k) return;
        if (e.target.type === 'checkbox') set({ [k]: e.target.checked });
        else if (e.target.tagName === 'SELECT') set({ [k]: e.target.value });
    });
    root.addEventListener('click', (e) => {
        const p = e.target.closest('[data-preset]')?.dataset.preset; if (p === undefined) return;
        set({ ...PRESETS[Number(p)][1] });
    });
    paint();
}
