/**
 * The catalogue of hero designs a demo can offer, and the settings of each (the ERP editor builds its controls from
 * them, the Quasar AI changes them, the hero modules read them).
 *
 * A demo stores its designs, in the order the prospect sees them (the first one is the recommended one):
 *   demos/{id}.designs = [{ hero: 'classic-immersive', params: { overlay: 70, … } }]
 * One design only: "Classique immersif" (full-width photo, text over its lower part).
 *
 * Setting types: range { min, max, step, unit }, select { options: [[value, fr, en]] }, bool, color ('' = brand),
 * image ('' = the demo's hero photo; else one of the demo's photos), focus ({ x, y } in % of the photo: the point that
 * stays visible when the photo is cropped, e.g. on a phone; 50/50 = centre).
 */
const r = (key, fr, en, min, max, step, def, unit = '') => ({ key, type: 'range', fr, en, min, max, step, def, unit });
const s = (key, fr, en, options, def) => ({ key, type: 'select', fr, en, options, def });
const b = (key, fr, en, def) => ({ key, type: 'bool', fr, en, def });

const TITLE = r('titleScale', 'Taille du titre', 'Headline size', 50, 170, 5, 100, '%');
const PHOTO = { key: 'image', type: 'image', fr: 'Photo', en: 'Photo', def: '' };
const ACCENT = { key: 'accent', type: 'color', fr: 'Couleur d’accent', en: 'Accent colour', def: '' };
const SPEED = r('speed', 'Vitesse des animations', 'Animation speed', 25, 250, 5, 100, '%');
const RATING = b('showRating', 'Afficher la note', 'Show the rating', true);
const SUB = b('showSub', 'Afficher le sous-titre', 'Show the subheading', true);
const FOCUS = { key: 'focus', type: 'focus', fr: 'Point fort de la photo (reste visible au recadrage, ex. sur téléphone)', en: 'Photo focal point (stays visible when cropped, e.g. on a phone)', def: { x: 50, y: 50 } };

// Only "Classique immersif" since 2026-11-28 (the other heroes and their modules were removed)
export const HEROES = [
    { id: 'classic-immersive', fr: 'Classique immersif', en: 'Classic immersive', dfr: 'Photo plein écran, texte par-dessus : le design actuel.', den: 'Full-screen photo with the text on it: the current design.', dark: true, classic: 'immersive', params: [FOCUS, r('overlay', 'Assombrissement de la photo', 'Photo darkening', 0, 100, 5, 100, '%'), r('height', 'Hauteur de la section', 'Section height', 40, 130, 5, 100, '%')] }
];

/**
 * The elements of each hero: every one can be removed (show…) and resized (size…, %). They become ordinary settings of
 * the hero (ERP controls, AI assistant) and are applied as CSS by partsCss(). sel = CSS selector(s) of the element.
 * Options: noShow (already removable by another setting), noSize, sizeKey (other name), mode 'photo' (zoom inside its
 * frame, around the focal point), 'card' (scaled in place) or 'width', min / max.
 * hide: hidden unless the demo turns it on (the city badge, since 2026-12-10: the headline already says where).
 */
const P = (key, fr, en, sel, o = {}) => ({ key, fr, en, sel, ...o });
const classicParts = (w) => [
    P('Place', 'Pastille de la ville', 'City badge', `${w} .badge-place`, { hide: true }), P('Rating', 'Pastille de la note', 'Rating badge', `${w} .badge-rating`),
    P('Title', 'Titre', 'Headline', `${w} h1`, { sizeKey: 'titleScale', min: 50, max: 170 }), P('Sub', 'Sous-titre', 'Subheading', `${w} .hero-sub`),
    P('Cta', 'Bouton principal', 'Main button', `${w} .hero-actions .btn`), P('Link', 'Lien « Voir nos services »', '“See our services” link', `${w} .hero-actions .link-arrow`)
];
const PARTS = {
    'classic-immersive': [
        ...classicParts('.hero-full-wrap'),
        P('Photo', 'Photo de fond', 'Background photo', '.hero-full-wrap .bg', { mode: 'photo', img: '.hero-full-wrap .bg img,.hero-full-wrap .bg video' })
    ]
};
const sizeKey = (x) => x.sizeKey || `size${x.key}`;
for (const H of HEROES) {
    for (const x of PARTS[H.id] || []) {
        const photo = x.mode === 'photo';
        if (!x.noShow) H.params.push({ ...b(`show${x.key}`, `${x.fr} : afficher`, `${x.en}: show`, !x.hide), part: true });
        if (!x.noSize) H.params.push({ ...r(sizeKey(x), `${x.fr} : ${photo ? 'zoom' : 'taille'}`, `${x.en}: ${photo ? 'zoom' : 'size'}`, x.min ?? (photo ? 100 : 40), x.max ?? 250, 5, 100, '%'), part: true });
    }
}

/** CSS that removes / resizes the elements of a hero, from its clean settings ('' when nothing is changed). */
export function partsCss(id, p = {}) {
    const out = [], f = `${p.focus?.x ?? 50}% ${p.focus?.y ?? 50}%`;
    for (const x of PARTS[id] || []) {
        if (!x.noShow && (p[`show${x.key}`] ?? !x.hide) === false) { out.push(`${x.sel}{display:none!important}`); continue; }
        const n = x.noSize ? 100 : Number(p[sizeKey(x)]) || 100;
        if (n === 100) continue;
        const k = n / 100;
        if (x.mode === 'photo') out.push(`${x.img}{scale:${k};transform-origin:${f}}`);
        else if (x.mode === 'card') out.push(`${x.img}{scale:${k};transform-origin:0 0}`);
        else if (x.mode === 'width') out.push(`${x.sel}{width:${n}%;margin-inline:auto}`);
        else out.push(`${x.text || x.sel}{zoom:${k};overflow-wrap:break-word}`);
    }
    // Photo removed: the text takes the whole width
    if (id === 'classic-immersive') {
        if (p.overlay !== undefined && p.overlay !== 100) out.push(`.hero-full-wrap .bg::after{opacity:${p.overlay / 100}}`);
        if (p.height !== undefined && p.height !== 100) out.push(`.hero-full-wrap{min-height:calc(min(100svh,940px) * ${p.height / 100})}`);
    }
    if (id === 'bento') {
        // Tiles removed: the others take their place
        const on = (k) => p[`show${k}Tile`] !== false;
        const top = [on('Head') && 'h', on('Photo') && 'p'].filter(Boolean), low = [on('Rating') && 'r', on('Place') && 'l', on('Services') && 's', on('Cta') && 'c'].filter(Boolean);
        if (top.length + low.length < 6) {
            const line = (a, cols) => `'${a.flatMap(x => Array(cols / a.length).fill(x)).join(' ')}'`;
            const big = [...(top.length ? [line(top, 12), line(top, 12)] : []), ...(low.length ? [line(low, 12)] : [])];
            const small = top.map(x => line([x], 2));
            for (let i = 0; i < low.length; i += 2) small.push(line(low.slice(i, i + 2), 2));
            if (big.length) out.push(`@media (min-width:761px){.hb .hb-g{grid-template-columns:repeat(12,1fr);grid-template-rows:repeat(${big.length},minmax(140px,1fr));grid-template-areas:${big.join(' ')}}}@media (max-width:760px){.hb .hb-g{grid-template-areas:${small.join(' ')}}}`);
        }
    }
    return out.join('\n');
}

/** Puts that CSS in the page (one hero at a time: replaces the previous one). Before the hero is drawn: some measure themselves. */
export function applyParts(id, p) {
    let s = document.getElementById('hero-parts');
    if (!s) { s = document.createElement('style'); s.id = 'hero-parts'; document.head.appendChild(s); }
    s.textContent = partsCss(id, p);
}

export const heroOf = (id) => HEROES.find(h => h.id === id) || null;

/** The settings of one design, every value checked against the catalogue (unknown keys dropped, ranges clamped). */
export function settings(id, given = {}, { images = [] } = {}) {
    const H = heroOf(id);
    const out = {};
    for (const p of H?.params || []) {
        const v = given?.[p.key];
        if (p.type === 'range') { const n = Number(v); out[p.key] = Number.isFinite(n) && v !== '' && v !== null ? Math.min(p.max, Math.max(p.min, n)) : p.def; }
        else if (p.type === 'select') out[p.key] = p.options.some(o => o[0] === v) ? v : p.def;
        else if (p.type === 'bool') out[p.key] = typeof v === 'boolean' ? v : p.def;
        else if (p.type === 'color') out[p.key] = /^#[0-9a-f]{6}$/i.test(v || '') ? v : '';
        else if (p.type === 'focus') { const n = (k) => { const x = Number(v?.[k]); return Number.isFinite(x) ? Math.min(100, Math.max(0, Math.round(x * 10) / 10)) : 50; }; out[p.key] = { x: n('x'), y: n('y') }; }
        else if (p.type === 'image') out[p.key] = typeof v === 'string' && /^https:\/\/|^\/assets\//.test(v) && (!images.length || images.includes(v)) ? v : '';
    }
    return out;
}

/** The demo's designs, cleaned (unknown heroes dropped, at most 12). */
export function designsOf(demo) {
    const list = Array.isArray(demo?.designs) ? demo.designs : [];
    return list.filter(x => x && heroOf(x.hero)).slice(0, 12).map(x => ({ hero: x.hero, params: settings(x.hero, x.params) }));
}

/** Is this design's hero dark (the site header then sits on it in white)? From its background setting when it has one. */
export function darkOf(design) {
    const H = heroOf(design?.hero);
    if (!H) return false;
    const p = settings(design.hero, design.params);
    const bg = p.bg ?? p.theme;
    if (['light', 'cream', 'white'].includes(bg)) return false;
    if (['dark', 'brand'].includes(bg)) return true;
    return !!H.dark;
}
