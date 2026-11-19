/**
 * The catalogue of hero designs a demo can offer, and the settings of each (the ERP editor builds its controls from
 * them, the Quasar AI changes them, the hero modules read them).
 *
 * A demo stores its designs, in the order the prospect sees them (the first one is the recommended one):
 *   demos/{id}.designs = [{ hero: 'kinetic', params: { titleScale: 120, … } }, …]
 * No designs → the two classic designs (immersive + editorial) as before.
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

export const HEROES = [
    { id: 'classic-immersive', fr: 'Classique immersif', en: 'Classic immersive', dfr: 'Photo plein écran, texte par-dessus : le design actuel.', den: 'Full-screen photo with the text on it: the current design.', dark: true, classic: 'immersive', params: [FOCUS] },
    { id: 'classic-editorial', fr: 'Classique éditorial', en: 'Classic editorial', dfr: 'Texte à côté d’une photo encadrée : le design actuel.', den: 'Text beside a framed photo: the current design.', dark: false, classic: 'editorial', params: [FOCUS] },
    {
        id: 'kinetic', fr: 'Typographie cinétique', en: 'Kinetic type', dark: true,
        dfr: 'Titre géant lettre par lettre, la photo vit dans les lettres et suit le doigt ou la souris.', den: 'Giant letter-by-letter headline with the photo inside the letters, following the finger or mouse.',
        params: [TITLE, PHOTO, FOCUS, ACCENT, SPEED, SUB, RATING,
            s('font', 'Police du titre', 'Headline font', [['anton', 'Anton (condensée)', 'Anton (condensed)'], ['unbounded', 'Unbounded (large)', 'Unbounded (wide)'], ['syne', 'Syne (artistique)', 'Syne (artsy)'], ['bricolage', 'Bricolage (moderne)', 'Bricolage (modern)'], ['fraunces', 'Fraunces (élégante)', 'Fraunces (elegant)']], 'anton'),
            r('parallax', 'Mouvement de la photo', 'Photo movement', 0, 200, 10, 100, '%'),
            s('bg', 'Fond', 'Background', [['dark', 'Noir', 'Black'], ['brand', 'Couleur de la marque', 'Brand colour'], ['light', 'Clair', 'Light']], 'dark'),
            b('band', 'Bande des services', 'Services band', true)]
    },
    {
        id: 'liquid', fr: 'Photo liquide', en: 'Liquid photo', dark: true,
        dfr: 'La photo ondule comme de l’eau sous le doigt ou la souris, avec un léger prisme.', den: 'The photo ripples like water under the finger or mouse, with a light prism.',
        params: [TITLE, PHOTO, FOCUS, ACCENT, SPEED, SUB, RATING,
            r('strength', 'Force des ondes', 'Ripple strength', 0, 250, 10, 100, '%'),
            r('prism', 'Effet prisme', 'Prism effect', 0, 250, 10, 100, '%'),
            r('shade', 'Assombrissement', 'Darkening', 0, 100, 5, 55, '%'),
            s('align', 'Alignement du texte', 'Text alignment', [['left', 'Gauche', 'Left'], ['center', 'Centré', 'Centred']], 'left')]
    },
    {
        id: 'dive', fr: 'La plongée', en: 'The dive', dark: false,
        dfr: 'Au défilement, la photo s’ouvre en plein écran, le titre s’écarte et les services défilent par-dessus.', den: 'On scroll the photo opens to full screen, the headline parts and the services rise over it.',
        params: [TITLE, PHOTO, FOCUS, ACCENT, SUB, RATING,
            r('length', 'Longueur du défilement', 'Scroll length', 2, 6, 0.2, 3.6, ' écrans'),
            r('services', 'Services montrés', 'Services shown', 0, 6, 1, 4),
            r('window', 'Fenêtre de départ', 'Starting window', 20, 80, 5, 40, '%'),
            s('bg', 'Fond', 'Background', [['light', 'Clair', 'Light'], ['dark', 'Sombre', 'Dark'], ['brand', 'Couleur de la marque', 'Brand colour']], 'light')]
    },
    {
        id: 'float', fr: 'Galerie en apesanteur', en: 'Zero-gravity gallery', dark: true,
        dfr: 'Les photos flottent en 3D autour du titre et pivotent avec le doigt, la souris ou l’inclinaison.', den: 'The photos float in 3D around the headline and swing with the finger, mouse or tilt.',
        params: [TITLE, ACCENT, SPEED, SUB, RATING,
            r('cards', 'Nombre de photos', 'Number of photos', 3, 10, 1, 10),
            r('depth', 'Profondeur 3D', '3D depth', 0, 250, 10, 100, '%'),
            r('drift', 'Flottement', 'Drift', 0, 250, 10, 100, '%'),
            s('bg', 'Fond', 'Background', [['brand', 'Couleur de la marque', 'Brand colour'], ['dark', 'Noir', 'Black'], ['light', 'Clair', 'Light']], 'brand')]
    },
    {
        id: 'spotlight', fr: 'Projecteur', en: 'Spotlight', dark: true,
        dfr: 'Écran sombre : une lumière suit le doigt ou la souris et révèle la photo en couleur.', den: 'Dark screen: a light follows the finger or mouse and reveals the photo in colour.',
        params: [TITLE, PHOTO, FOCUS, ACCENT, SPEED, SUB, RATING,
            r('size', 'Taille de la lumière', 'Light size', 40, 250, 10, 100, '%'),
            r('dark', 'Noirceur du fond', 'Background darkness', 30, 100, 5, 84, '%'),
            b('halo', 'Halo coloré', 'Coloured halo', true),
            b('grain', 'Grain film', 'Film grain', true)]
    },
    {
        id: 'bento', fr: 'Bento vivant', en: 'Living bento', dark: false,
        dfr: 'Grille de tuiles vivantes : titre, photo, note qui compte, ville, services, assistant 24/7.', den: 'Grid of living tiles: headline, photo, counting rating, city, services, 24/7 assistant.',
        params: [TITLE, PHOTO, FOCUS, ACCENT, SPEED, RATING,
            s('theme', 'Ambiance', 'Mood', [['light', 'Claire', 'Light'], ['dark', 'Sombre', 'Dark']], 'light'),
            s('head', 'Tuile du titre', 'Headline tile', [['brand', 'Couleur de la marque', 'Brand colour'], ['dark', 'Sombre', 'Dark'], ['photo', 'Sur la photo', 'On the photo']], 'brand'),
            r('gap', 'Espacement', 'Spacing', 0, 300, 10, 100, '%'),
            b('tilt', 'Inclinaison au survol', 'Tilt on hover', true)]
    },
    {
        id: 'marquee', fr: 'Éditorial XXL', en: 'Editorial XXL', dark: false,
        dfr: 'Mots géants qui glissent, photo qui monte dans une arche, badge rond qui tourne.', den: 'Giant sliding words, photo rising in an arch, spinning round badge.',
        params: [TITLE, PHOTO, FOCUS, ACCENT, SPEED, SUB, RATING,
            s('bg', 'Fond', 'Background', [['cream', 'Crème', 'Cream'], ['white', 'Blanc', 'White'], ['dark', 'Sombre', 'Dark'], ['brand', 'Couleur de la marque', 'Brand colour']], 'cream'),
            s('shape', 'Forme de la photo', 'Photo shape', [['arch', 'Arche', 'Arch'], ['circle', 'Cercle', 'Circle'], ['rect', 'Rectangle', 'Rectangle']], 'arch'),
            r('photoSize', 'Taille de la photo', 'Photo size', 60, 160, 5, 100, '%'),
            b('outline', 'Mots en contour', 'Outlined words', true)]
    },
    {
        id: 'carousel', fr: 'Carrousel 3D', en: '3D carousel', dark: true,
        dfr: 'Les services tournent sur un cylindre 3D, à faire tourner au doigt.', den: 'The services turn on a 3D cylinder you spin with a finger.',
        params: [TITLE, ACCENT, SPEED, SUB, RATING,
            r('cards', 'Nombre de cartes', 'Number of cards', 4, 10, 1, 8),
            r('size', 'Taille des cartes', 'Card size', 60, 160, 5, 100, '%'),
            r('tiltX', 'Inclinaison', 'Tilt', -25, 25, 1, -6, '°'),
            s('bg', 'Fond', 'Background', [['dark', 'Noir', 'Black'], ['brand', 'Couleur de la marque', 'Brand colour'], ['light', 'Clair', 'Light']], 'dark')]
    }
];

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
