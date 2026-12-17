/**
 * Demo editor › Marque › "Menu & Topbar": navigation bar appearance and positioning on the demo site
 * (link alignment, full width, height, vertical offset, typography, gap, pill/bar background, link colour, FR/EN & CTA).
 * Stored on the demo: nav = { … } (read by /demo/template-loader.js). Saved on the demo right away.
 */
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const NAV_DEFAULTS = {
    align: 'center',       // 'right' | 'center' | 'left'
    fullWidth: false,      // false = 1240px container, true = full width
    height: 88,            // 52..108 px (room for the 64 px logo)
    offsetY: 0,            // 0..24 px
    fontSize: 15,          // 12..22 px
    weight: 500,           // 400 | 500 | 600 | 700
    font: 'body',          // 'body' | 'head'
    uppercase: false,      // boolean
    gap: 30,               // 12..56 px
    bg: 'transparent',     // 'transparent' | 'pill-glass' | 'pill-dark' | 'pill-white' | 'bar-glass' | 'bar-dark' | 'bar-white' | 'bar-custom'
    bgColor: '#0F1416',    // hex
    bgOpacity: 75,         // 10..100 %
    colorMode: 'auto',     // 'auto' | 'white' | 'dark' | 'brand' | 'custom'
    textColor: '#FFFFFF',  // hex
    showLang: true,        // boolean
    showCta: true          // boolean
};

const CSS = `
.dn{margin-top:18px;border-top:1px solid var(--border);padding-top:16px}
.dn-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:10px 14px;align-items:end;margin-top:10px}
.dn-f label{display:flex;justify-content:space-between;font-size:.74rem;color:var(--text-muted);margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em}
.dn-f select{width:100%;height:40px;margin:0;padding:0 10px}
.dn-f input[type=range]{width:100%;accent-color:var(--gold)}
.dn-f input[type=color]{width:44px;height:36px;border:0;background:none;padding:0;cursor:pointer}
.dn-chk{display:flex;gap:14px;flex-wrap:wrap;margin-top:12px}
.dn-chk label{display:inline-flex;align-items:center;gap:7px;font-size:.84rem;color:var(--text-main);cursor:pointer;text-transform:none;letter-spacing:0}
.dn-pv{position:relative;margin-top:10px;border-radius:12px;overflow:hidden;border:1px solid var(--border);background:linear-gradient(120deg,#12171e,#1e293b);min-height:92px;display:flex;align-items:flex-start;padding:0}
.dn-pv-bar{width:100%;display:flex;align-items:center;gap:16px;padding:0 18px;box-sizing:border-box;transition:all .2s}
.dn-pv-brand{display:flex;align-items:center;gap:8px;font-weight:700;font-size:.9rem;color:#fff;flex-shrink:0}
.dn-pv-brand img{width:auto;max-width:180px;object-fit:contain;display:block}
.dn-pv-nav{display:flex;align-items:center;flex:1;min-width:0;gap:14px}
.dn-pv-links{display:flex;align-items:center;white-space:nowrap;overflow:hidden;transition:all .2s}
.dn-pv-links span{transition:color .2s}
.dn-pv-acts{display:flex;align-items:center;gap:10px;flex-shrink:0;margin-left:auto}
.dn-pv-lang{font-size:.68rem;font-weight:700;opacity:.8}
.dn-pv-cta{padding:5px 12px;border-radius:999px;font-size:.74rem;font-weight:600;color:#fff;white-space:nowrap}
.dn-status{font-size:.78rem;color:var(--text-muted);min-height:1.1em}.dn-status.ok{color:#3ecf8e}.dn-status.bad{color:#fca5a5}
`;

export function navBlock() {
    return `<div class="dn" id="dn-root"></div>`;
}

function hexToRgb(h) {
    const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
    if (!m) return [15, 20, 22];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * state: { get(), set(nav) }, demo(): current form demo, persist(nav): saves immediately on Firestore.
 */
export function mountNav(root, { state, demo, persist }) {
    if (!root) return;
    if (!document.getElementById('dn-style')) {
        document.head.insertAdjacentHTML('beforeend', `<style id="dn-style">${CSS}</style>`);
    }

    let timer = null, status = '', cls = '';
    const N = () => ({ ...NAV_DEFAULTS, ...(state.get() || {}) });
    const showStatus = () => {
        const s = root.querySelector('.dn-status');
        if (s) {
            s.textContent = status;
            s.className = `dn-status ${cls}`;
        }
    };
    const save = () => {
        clearTimeout(timer);
        status = L('Enregistrement…', 'Saving…'); cls = ''; showStatus();
        timer = setTimeout(async () => {
            try {
                const ok = await persist(N());
                status = ok === false
                    ? L('Sera enregistré avec la démo (bouton Enregistrer).', 'Will be saved with the demo (Save button).')
                    : L('✓ Enregistré sur la démo', '✓ Saved on the demo');
                cls = ok === false ? '' : 'ok';
            } catch (e) {
                status = `${L('Non enregistré', 'Not saved')} : ${e.message}`;
                cls = 'bad';
            }
            showStatus();
        }, 600);
    };

    const previewHtml = () => {
        const n = N(), d = demo();
        const primary = /^#[0-9a-f]{6}$/i.test(d.primaryColor || '') ? d.primaryColor : '#DFA53A';
        const rgb = hexToRgb(n.bgColor);
        const op = Math.max(0.1, Math.min(1, (Number(n.bgOpacity) || 75) / 100));

        let barBg = 'transparent';
        if (n.bg === 'bar-glass') barBg = 'rgba(15,20,24,0.38)';
        else if (n.bg === 'bar-dark') barBg = '#0d1014';
        else if (n.bg === 'bar-white') barBg = '#ffffff';
        else if (n.bg === 'bar-custom') barBg = `rgba(${rgb.join(',')},${op})`;

        let pillStyle = '';
        if (n.bg === 'pill-glass') pillStyle = 'background:rgba(15,20,24,0.42);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,0.18);padding:6px 14px;border-radius:999px;';
        else if (n.bg === 'pill-dark') pillStyle = 'background:rgba(12,14,18,0.88);border:1px solid rgba(255,255,255,0.12);padding:6px 14px;border-radius:999px;';
        else if (n.bg === 'pill-white') pillStyle = 'background:rgba(255,255,255,0.92);border:1px solid rgba(0,0,0,0.08);padding:6px 14px;border-radius:999px;';

        let linkColor = 'rgba(255,255,255,0.9)';
        if (n.colorMode === 'white') linkColor = '#ffffff';
        else if (n.colorMode === 'dark') linkColor = '#0f1416';
        else if (n.colorMode === 'brand') linkColor = primary;
        else if (n.colorMode === 'custom') linkColor = n.textColor || '#ffffff';
        else if (n.bg === 'pill-white' || n.bg === 'bar-white') linkColor = '#0f1416';

        const barText = (n.bg === 'bar-white' && n.colorMode === 'auto') ? '#0f1416' : linkColor;
        const heroBg = d.heroImage
            ? `background:linear-gradient(180deg,rgba(0,0,0,.45),rgba(0,0,0,.2)),url('${esc(d.heroImage)}') center/cover`
            : 'background:linear-gradient(120deg,#12171e,#1e293b)';

        const linksStyle = [
            `gap:${Math.round((Number(n.gap) || 30) * 0.55)}px`,
            `font-size:${Math.max(10, Math.round((Number(n.fontSize) || 15) * 0.8))}px`,
            `font-weight:${Number(n.weight) || 500}`,
            `text-transform:${n.uppercase ? 'uppercase' : 'none'}`,
            `letter-spacing:${n.uppercase ? '0.06em' : 'normal'}`,
            `color:${linkColor}`,
            n.align === 'center' ? 'margin-inline:auto;' : n.align === 'right' ? 'margin-left:auto;' : 'margin-left:8px;',
            pillStyle
        ].join(';');

        const actsMargin = n.align === 'right' ? 'margin-left:8px;' : 'margin-left:auto;';
        const lg = { bg: 'none', shape: 'rounded', pad: 6, color: 'original', h: 64, darkUrl: '', show: 'logo', ...(d.logo || {}) };
        const onDark = n.bg !== 'bar-white';
        const logoSrc = onDark && lg.darkUrl ? lg.darkUrl : d.logoUrl;
        const chipBg = lg.bg === 'none' ? '' : lg.bg === 'auto' ? (onDark && !lg.darkUrl ? '#fff' : '') : { white: '#fff', dark: '#101114', brand: primary, glass: onDark ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.04)' }[lg.bg] || '';
        const isWhite = lg.color === 'white' || (lg.color === 'auto' && onDark && !lg.darkUrl && ['none', 'dark', 'glass'].includes(lg.bg)) || (lg.color === 'auto' && lg.bg === 'dark');
        const filter = lg.color === 'black' || (isWhite && lg.bg === 'white') ? 'brightness(0)' : isWhite ? 'brightness(0) invert(1)' : 'none';
        const radius = { rounded: 10, circle: 999, square: 0 }[lg.shape] ?? 10;
        const rawPad = Number(lg.pad);
        const pad = Math.round((Number.isFinite(rawPad) ? rawPad : 6) * 0.65);
        const lgH = Math.max(14, Math.min(88, Math.round((Number(lg.h) || 40) * 0.65)));
        const barH = Math.max(44, Math.round((Number(n.height) || 72) * 0.78), lgH + (chipBg ? pad * 2 : 0) + 10);
        const padTop = Math.round((Number(n.offsetY) || 0) * 0.55);
        const nameCol = n.bg === 'bar-white' ? '#0f1416' : (n.colorMode === 'dark' ? '#0f1416' : '#ffffff');
        const brandHtml = (!logoSrc || lg.show === 'name')
            ? `<span style="color:${nameCol}">${esc(d.clinicName || 'Demo')}</span>`
            : `<span style="display:inline-flex;align-items:center;line-height:0;${chipBg ? `background:${chipBg};padding:${pad}px ${Math.round(pad * 1.6)}px;border-radius:${radius}px;` : ''}"><img src="${esc(logoSrc)}" alt="" style="height:${lgH}px;filter:${filter}"></span>${lg.show === 'logo-name' ? `<span style="color:${nameCol}">${esc(d.clinicName || 'Demo')}</span>` : ''}`;

        return `<div class="dn-pv" style="${heroBg};padding-top:${padTop}px;">
            <div class="dn-pv-bar" style="height:${barH}px;background:${barBg};${n.fullWidth ? 'padding-inline:10px;' : ''}backdrop-filter:${n.bg.startsWith('bar-') && n.bg !== 'bar-dark' && n.bg !== 'bar-white' ? 'blur(12px)' : 'none'};">
                <div class="dn-pv-brand">${brandHtml}</div>
                <div class="dn-pv-nav">
                    <div class="dn-pv-links" style="${linksStyle}">
                        <span>${L('Services', 'Services')}</span>
                        <span>${L('À propos', 'About')}</span>
                        <span>${L('Avis', 'Reviews')}</span>
                        <span>${L('Contact', 'Contact')}</span>
                    </div>
                    <div class="dn-pv-acts" style="${actsMargin}">
                        ${n.showLang !== false ? `<span class="dn-pv-lang" style="color:${barText}">FR EN</span>` : ''}
                        ${n.showCta !== false ? `<span class="dn-pv-cta" style="background:${primary};">${esc(d.heroCta_fr || d.heroCta || L('Réserver', 'Book now'))}</span>` : ''}
                    </div>
                </div>
            </div>
        </div>`;
    };

    const siteUrl = () => {
        const d = demo();
        const q = `nav=${b64(N())}${Array.isArray(d.designs) && d.designs.length ? `&designs=${b64(d.designs)}` : ''}${d.logo ? `&logo=${b64(d.logo)}` : ''}${d.widget ? `&widget=${b64(d.widget)}` : ''}`;
        return /^localhost$|^127\./.test(location.hostname) && d.id
            ? `/demo/index.html?id=${encodeURIComponent(d.id)}&${q}`
            : `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || '')}?${q}`;
    };

    const set = (k, v, { repaint = true } = {}) => {
        state.set({ ...N(), [k]: v });
        save();
        if (repaint) {
            paint();
        } else {
            const pv = root.querySelector('.dn-pv');
            if (pv) pv.outerHTML = previewHtml();
            const siteLink = root.querySelector('[data-site-nav]');
            if (siteLink) siteLink.href = siteUrl();
        }
    };

    function paint() {
        const n = N(), d = demo();
        const sel = (k, label, list) => `<div class="dn-f"><label>${label}</label><select class="form-input" data-k="${k}">${list.map(([v, txt]) => `<option value="${v}" ${String(n[k]) === String(v) ? 'selected' : ''}>${txt}</option>`).join('')}</select></div>`;
        const rng = (k, label, min, max, unit = 'px') => `<div class="dn-f"><label><span>${label}</span><b data-v="${k}">${n[k]} ${unit}</b></label><input type="range" data-k="${k}" min="${min}" max="${max}" step="1" value="${n[k]}"></div>`;
        const chk = (k, label) => `<label><input type="checkbox" data-k="${k}" ${n[k] ? 'checked' : ''}> ${label}</label>`;

        root.innerHTML = `
            <div class="dm-sub" style="margin-top:0">${L('Menu & Barre du haut (Topbar)', 'Menu & Topbar')}</div>
            <div class="text-muted" style="font-size:.82rem;line-height:1.5">${L('Position, typographie, espacement et couleurs du menu sur le site (pratique pour rester lisible sur une vidéo ou photo Hero).', 'Position, typography, spacing and colours of the site topbar menu (helps stay readable over a Hero video or photo).')}</div>
            ${previewHtml()}
            <div class="dn-row">
                ${sel('align', L('Position des liens', 'Link alignment'), [
                    ['right', L('À droite', 'Right')],
                    ['center', L('Au centre', 'Centred')],
                    ['left', L('À gauche (près du logo)', 'Left (near logo)')]
                ])}
                ${sel('bg', L('Fond du menu', 'Menu background'), [
                    ['transparent', L('Transparent (solide au défilement)', 'Transparent (solid on scroll)')],
                    ['pill-glass', L('Pastille verre (autour des liens)', 'Glass pill (around links)')],
                    ['pill-dark', L('Pastille sombre (autour des liens)', 'Dark pill (around links)')],
                    ['pill-white', L('Pastille blanche (autour des liens)', 'White pill (around links)')],
                    ['bar-glass', L('Barre complète en verre', 'Full glass bar')],
                    ['bar-dark', L('Barre complète sombre', 'Full dark bar')],
                    ['bar-white', L('Barre complète blanche', 'Full white bar')],
                    ['bar-custom', L('Barre couleur personnalisée', 'Custom colour bar')]
                ])}
                ${n.bg === 'bar-custom' ? `<div class="dn-f"><label>${L('Couleur du fond', 'Background colour')}</label><div style="display:flex;gap:8px;align-items:center;"><input type="color" data-k="bgColor" value="${esc(n.bgColor || '#0F1416')}"><span class="text-xs text-muted">${esc(n.bgColor)}</span></div></div>
                ${rng('bgOpacity', L('Opacité du fond', 'Background opacity'), 10, 100, '%')}` : ''}
                ${sel('colorMode', L('Couleur du texte', 'Text colour'), [
                    ['auto', L('Auto (adapté au fond)', 'Auto (fits background)')],
                    ['white', L('Toujours blanc', 'Always white')],
                    ['dark', L('Toujours foncé', 'Always dark')],
                    ['brand', L('Couleur de la marque', 'Brand colour')],
                    ['custom', L('Couleur personnalisée', 'Custom colour')]
                ])}
                ${n.colorMode === 'custom' ? `<div class="dn-f"><label>${L('Couleur personnalisée', 'Custom colour')}</label><div style="display:flex;gap:8px;align-items:center;"><input type="color" data-k="textColor" value="${esc(n.textColor || '#FFFFFF')}"><span class="text-xs text-muted">${esc(n.textColor)}</span></div></div>` : ''}
                ${rng('fontSize', L('Taille de police', 'Font size'), 12, 22, 'px')}
                ${sel('weight', L('Épaisseur', 'Weight'), [
                    ['400', L('Normal (400)', 'Normal (400)')],
                    ['500', L('Médium (500)', 'Medium (500)')],
                    ['600', L('Semi-gras (600)', 'Semi-bold (600)')],
                    ['700', L('Gras (700)', 'Bold (700)')]
                ])}
                ${sel('font', L('Police', 'Font'), [
                    ['body', L('Police du texte', 'Body font')],
                    ['head', L('Police des titres', 'Heading font')]
                ])}
                ${rng('gap', L('Espacement des liens', 'Link spacing'), 12, 56, 'px')}
                ${rng('height', L('Hauteur de la barre', 'Topbar height'), 52, 108, 'px')}
                ${rng('offsetY', L('Décalage du haut', 'Top offset'), 0, 24, 'px')}
            </div>
            <div class="dn-chk">
                ${chk('uppercase', L('MAJUSCULES', 'UPPERCASE'))}
                ${chk('fullWidth', L('Pleine largeur', 'Full width'))}
                ${chk('showLang', L('Sélecteur FR / EN', 'FR / EN toggle'))}
                ${chk('showCta', L('Bouton d’action (CTA)', 'Action button (CTA)'))}
            </div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px">
                <button type="button" class="btn btn-secondary btn-sm" data-act="reset" style="display:inline-flex;align-items:center;gap:6px"><span class="material-icons" style="font-size:16px">restart_alt</span>${L('Réglages par défaut', 'Default settings')}</button>
                ${d.slug || d.id ? `<a class="btn btn-secondary btn-sm" data-site-nav target="_blank" rel="noopener" href="${esc(siteUrl())}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none"><span class="material-icons" style="font-size:16px">language</span>${L('Voir sur le site', 'See on the site')}</a>` : ''}
                <span class="dn-status ${cls}">${esc(status)}</span>
            </div>`;
    }

    root.addEventListener('input', (e) => {
        const k = e.target.dataset.k;
        if (!k) return;
        if (e.target.type === 'range') {
            const b = root.querySelector(`[data-v="${k}"]`);
            const unit = k === 'bgOpacity' ? '%' : 'px';
            if (b) b.textContent = `${e.target.value} ${unit}`;
            set(k, Number(e.target.value), { repaint: false });
        } else if (e.target.type === 'color') {
            const label = e.target.nextElementSibling;
            if (label) label.textContent = e.target.value.toUpperCase();
            set(k, e.target.value.toUpperCase(), { repaint: false });
        }
    });

    root.addEventListener('change', (e) => {
        const k = e.target.dataset.k;
        if (!k) return;
        if (e.target.type === 'checkbox') {
            set(k, e.target.checked);
        } else if (e.target.tagName === 'SELECT') {
            set(k, k === 'weight' ? Number(e.target.value) : e.target.value);
        }
    });

    const syncPreviewAndLink = () => {
        const pv = root.querySelector('.dn-pv');
        if (pv) pv.outerHTML = previewHtml();
        const siteLink = root.querySelector('[data-site-nav]');
        if (siteLink) siteLink.href = siteUrl();
    };

    const scope = root.closest('#demo-modal-body') || document;
    const onLogoChange = (e) => {
        if (!document.contains(root)) return;
        if (e.target.closest('#dl-root') || e.target.id === 'demo-logo') syncPreviewAndLink();
    };
    scope.addEventListener('input', onLogoChange);
    scope.addEventListener('change', onLogoChange);
    root.addEventListener('mousedown', (e) => { if (e.target.closest('[data-site-nav]')) syncPreviewAndLink(); });
    root.addEventListener('focusin', (e) => { if (e.target.closest('[data-site-nav]')) syncPreviewAndLink(); });

    root.addEventListener('click', (e) => {
        const a = e.target.closest('[data-act]')?.dataset.act;
        if (a === 'reset') {
            state.set({ ...NAV_DEFAULTS });
            save();
            paint();
        }
    });

    paint();
}
