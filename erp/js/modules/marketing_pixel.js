/**
 * Marketing › pixel-art videos ("Vidéo pixel art"): a retro platformer level where the boss of the episode runs
 * through the daily challenges of a business owner; Q is the power-up. Our own world, sprites and sounds
 * (a platformer in general, never a copy of an existing game).
 * A video spec with style 'pixel':
 *   { format, accent, style: 'pixel', theme: 'day' | 'night', owner: 'dave' | 'linda' | …, world: '1-1', day: 'MONDAY', scenes }
 *   scene = { px: 'select' }                                 the character-select menu: the cast scrolls by, the cursor stops on the boss
 *         | { px: 'start', title }                          the level card: world, day, who the boss is, the hook
 *         | { px: 'run', title, label, enemy, hit }        an obstacle (enemy, see ENEMIES); hit = the boss gets hit (-1 life)
 *         | { px: 'powerup', title }                       Q drops in like a power-up star
 *         | { px: 'combo', title }                         with Q: calls become bookings (coins)
 *         | { px: 'goal', title, chip }                    the WEEKEND flag: what to remember + the site
 * Every scene but the menu has a place (PLACES: street, roof, drive, site, suburb, office, court, spa, clinic): the decor
 * follows the trade (a roofer on a roof and in his pick-up, a lawyer in court…); spec.job = the exact trade shown (ROOFER).
 * The world is drawn on a small canvas (90 px wide) and scaled up without smoothing: real pixels.
 * Text (HUD, titles, labels) is drawn at full size in a pixel font. Everything stays inside the Reels safe zone.
 * Pure functions of (spec, t), like marketing_render.js.
 *   drawPixel(ctx, spec, t, { lang })   pixelAudio(spec) → { cues, beds }   starterPixel(lang, owner)
 */
import { CAST, LOOKS } from './marketing_cast.js?v=3';
import { sceneSeconds, videoSize, safeArea } from './marketing_render.js?v=10';

export const PFONT = "'Press Start 2P', 'Courier New', monospace";
export const ENEMIES = {
    phone: 'Téléphone qui sonne', missed: 'Appels manqués', paper: 'Paperasse / soumissions', text: 'Texto à 23 h',
    noshow: 'Client absent (no-show)', rival: 'Concurrent qui rappelle en premier', boss: 'Gros boss (saison des impôts…)'
};
const L10N = {
    en: { booked: 'BOOKED', world: 'WORLD', flag: 'WEEKEND', plus: '+1 BOOKED', ready: 'READY?', select: 'SELECT YOUR HERO', start: 'PRESS START', q: 'Q · AI ASSISTANT', qsub: 'ANSWERS CALLS 24/7' },
    fr: { booked: 'RDV', world: 'MONDE', flag: 'WEEK-END', plus: '+1 RDV', ready: 'PRÊT ?', select: 'CHOISIS TON HÉROS', start: 'APPUIE SUR START', q: 'Q · ASSISTANT IA', qsub: 'RÉPOND AUX APPELS 24/7' },
    es: { booked: 'CITAS', world: 'MUNDO', flag: 'FINDE', plus: '+1 CITA', ready: '¿LISTO?', select: 'ELIGE TU HÉROE', start: 'PULSA START', q: 'Q · ASISTENTE IA', qsub: 'CONTESTA LLAMADAS 24/7' }
};
const LW = 90, SPEED = 30, INK = '#1d2b53';
// what each boss does, shown on the select menu and the level card
const JOBS = {
    dave: { en: 'CONTRACTOR', fr: 'ENTREPRENEUR', es: 'CONTRATISTA' }, linda: { en: 'ATTORNEY', fr: 'AVOCATE', es: 'ABOGADA' },
    nina: { en: 'MED SPA OWNER', fr: 'PROPRIO DE MED SPA', es: 'DUEÑA DE MED SPA' }, tony: { en: 'REAL ESTATE AGENT', fr: 'AGENT IMMOBILIER', es: 'AGENTE INMOBILIARIO' },
    marcus: { en: 'LOAN OFFICER', fr: 'COURTIER HYPOTHÉCAIRE', es: 'OFICIAL DE PRÉSTAMOS' }, priya: { en: 'DENTIST', fr: 'DENTISTE', es: 'DENTISTA' },
    frank: { en: 'CPA · TAXES', fr: 'COMPTABLE · IMPÔTS', es: 'CONTADOR · IMPUESTOS' }
};
const jobOf0 = (id, lang) => (JOBS[id] || {})[lang] || (JOBS[id] || {}).en || String(CAST[id]?.role || '').toUpperCase();
const jobOf = (id, lang, spec) => (spec?.owner === id && spec?.job ? String(spec.job) : jobOf0(id, lang));
const nameOf = (id) => (CAST[id]?.name || 'BOSS').toUpperCase();
// select menu: the cursor moves 5 times, then picks the boss
export const SELECT_MOVES = [.55, .85, 1.15, 1.45, 1.8], SELECT_AT = 2.3;
const ROSTER = () => Object.keys(CAST).filter(id => CAST[id].family && !CAST[id].retired);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k) => 1 - Math.pow(1 - clamp(k), 3);
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

// ---------- timeline ----------
function timeline(spec) {
    let s = 0;
    return (spec?.scenes || []).map((sc) => { const d = sceneSeconds(sc); const o = { sc, start: s, d }; s += d; return o; });
}
const CONTACT = 1.6, JUMP_AT = 1.2, JUMP_LEN = .75;
const coinTimes = (d) => [.7, 1.4, 2.1, 2.8, 3.5].filter(x => x < d - .7);

// ---------- pixel parts (drawn twice: the outline, then the colors) ----------
function parts(g, list, ox, oy, outline = INK, flip = false) {
    const X = (x, w) => (flip ? -x - w : x);
    g.fillStyle = outline;
    for (const [x, y, w, h, c] of list) if (c && !c.startsWith('!')) g.fillRect(Math.round(ox + X(x, w)) - 1, Math.round(oy + y) - 1, w + 2, h + 2);
    for (const [x, y, w, h, c] of list) if (c) { g.fillStyle = c.replace(/^!/, ''); g.fillRect(Math.round(ox + X(x, w)), Math.round(oy + y), w, h); }
}

function palette(owner) {
    const lk = LOOKS[owner] || LOOKS.dave;
    return {
        skin: lk.skin, hair: lk.hair, top: lk.top, inner: lk.inner || lk.top, tie: lk.tie || '', style: lk.hairStyle,
        hat: lk.hat ? (lk.hat === 'chef' ? '#ffffff' : lk.hatColor || '#ffffff') : '', hatKind: lk.hat || '', glasses: !!lk.glasses, facial: lk.facial || '',
        pants: lk.outfit === 'coat' ? '#46557f' : '#33415c', shoes: '#2b1d16', coat: lk.outfit === 'coat'
    };
}

// the boss of the episode, ~23 px tall, facing right. pose: run | idle | jump | cheer | hurt
function hero(g, x, y, p, { pose = 'run', frame = 0, outline = INK, shades = false, phone = false } = {}) {
    const L = [];
    const run = pose === 'run', f = frame % 2;
    const legs = pose === 'jump' ? [[-4, -7, 3, 4], [1, -6, 3, 5]] : run && f ? [[-3, -6, 3, 6], [0, -6, 3, 6]] : run ? [[-5, -6, 3, 6], [2, -6, 3, 6]] : [[-3, -6, 3, 6], [1, -6, 3, 6]];
    const shoes = pose === 'jump' ? [[-5, -4, 4, 2], [2, -2, 4, 2]] : run && f ? [[-3, -2, 4, 2], [0, -2, 4, 2]] : run ? [[-6, -2, 4, 2], [2, -2, 4, 2]] : [[-3, -2, 3, 2], [1, -2, 4, 2]];
    legs.forEach(l => L.push([...l, p.pants])); shoes.forEach(s => L.push([...s, p.shoes]));
    // arms behind the body first
    const up = pose === 'cheer', hurt = pose === 'hurt';
    const back = up ? [-7, -19, 2, 7] : hurt ? [-8, -16, 2, 5] : run && f ? [-7, -11, 2, 5] : [-7, -12, 2, 5];
    L.push([...back, p.top], [back[0], up ? back[1] : back[1] + back[3] - 2, 2, 2, p.skin]);
    L.push([-5, -13, 10, 8, p.coat ? '#ffffff' : p.top]);
    if (p.coat) L.push([-1, -13, 2, 3, p.inner]);
    else if (p.inner !== p.top) L.push([-1, -13, 2, 2, p.inner]);
    if (p.tie) L.push([0, -12, 1, 5, p.tie]);
    const front = up ? [5, -19, 2, 7] : pose === 'jump' ? [5, -18, 2, 6] : phone ? [4, -17, 2, 5] : hurt ? [6, -16, 2, 5] : run && f ? [5, -12, 2, 5] : [5, -11, 2, 5];
    L.push([...front, p.coat ? '#ffffff' : p.top], [front[0], up || pose === 'jump' || phone ? front[1] : front[1] + front[3] - 2, 2, 2, p.skin]);
    if (phone) L.push([5, -21, 2, 4, INK]);
    // head
    L.push([-4, -21, 8, 8, p.skin]);
    const hairParts = {
        short: [[-4, -22, 8, 2], [-4, -20, 2, 2]], side: [[-4, -22, 8, 2], [-4, -20, 2, 2], [-1, -21, 3, 1]],
        bob: [[-5, -22, 10, 3], [-5, -19, 2, 5]], long: [[-5, -22, 10, 3], [-5, -19, 3, 9]], curly: [[-5, -23, 10, 3], [-5, -20, 2, 4]],
        bun: [[-4, -22, 8, 2], [-4, -20, 2, 2], [-7, -22, 3, 3]], bald: [[-4, -19, 2, 3]]
    };
    if (p.hatKind === 'cap') L.push([-4, -20, 1, 2, p.hair], [-5, -24, 10, 3, p.hat], [3, -22, 4, 1, p.hat]);
    else if (p.hatKind === 'hardhat') L.push([-4, -20, 1, 2, p.hair], [-5, -24, 10, 3, p.hat], [-6, -22, 12, 1, p.hat]);
    else if (p.hatKind === 'chef') L.push([-4, -28, 8, 5, '#ffffff'], [-5, -24, 10, 2, '#ffffff']);
    else (hairParts[p.style] || hairParts.short).forEach(h => L.push([...h, p.hair]));
    if (p.style === 'bald' && !p.hatKind) L.push([-2, -21, 1, 1, '!#ffffff']);
    // face
    if (shades) L.push([-2, -18, 6, 2, '!#0b0c0e'], [1, -19, 1, 1, '!#0b0c0e']);
    else {
        L.push([-1, -18, 1, 2, '!' + INK], [2, -18, 1, 2, '!' + INK]);
        if (p.glasses) L.push([-2, -19, 6, 1, '!' + INK]);
    }
    L.push(hurt ? [0, -15, 2, 2, '!#7a2236'] : [0, -15, 3, 1, '!' + INK]);
    if (p.facial === 'mustache' || p.facial === 'handlebar') L.push([-1, -16, 5, 1, '!' + p.hair]);
    if (p.facial === 'beard') L.push([-3, -16, 7, 3, p.hair]);
    parts(g, L, x, y, outline);
}

// Q: the gold robot with a screen face (and its red cape once it powers the boss up)
function qbot(g, x, y, t, { cape = true, outline = INK } = {}) {
    const L = [];
    if (cape) { const f = Math.round(Math.sin(t * 12)); L.push([-8, -10 + f, 3, 7, '#E63946'], [-9, -5 + f, 2, 3, '#E63946']); }
    L.push([-4, -10, 8, 7, '#FFB703'], [-6, -9, 2, 4, '#e09a00'], [4, -9, 2, 4, '#e09a00']);
    L.push([-6, -20, 12, 10, '#FFB703'], [-5, -19, 10, 6, '!' + INK]);
    const blink = (t % 2.7) < .12;
    L.push(blink ? [-3, -16, 2, 1, '!#4ff0ff'] : [-3, -17, 2, 2, '!#4ff0ff'], blink ? [1, -16, 2, 1, '!#4ff0ff'] : [1, -17, 2, 2, '!#4ff0ff'], [-1, -14, 3, 1, '!#4ff0ff']);
    L.push([0, -23, 1, 3, INK], [-1, -25, 3, 2, (t * 4 % 1) < .5 ? '#4ff0ff' : '#bdf9ff']);
    L.push([-2, -2, 4, 2, '!rgba(79,240,255,.55)']);
    parts(g, L, x, y, outline);
}

function enemy(g, kind, x, y, t, { label = '', dead = false } = {}) {
    const f = Math.floor(t * 8) % 2, L = [];
    if (kind === 'phone' || kind === 'missed') {
        const sh = kind === 'phone' ? (f ? 1 : -1) : 0;
        L.push([-3 + sh, -3, 1, 3, INK], [2 + sh, -3, 1, 3, INK]);
        L.push([-4 + sh, -16, 9, 13, '#33415c'], [-3 + sh, -14, 7, 9, dead ? '#e8e8f0' : '#FFE3EA']);
        if (kind === 'missed') L.push([-2 + sh, -12, 1, 1, '!' + INK], [-1 + sh, -11, 1, 1, '!' + INK], [-2 + sh, -10, 1, 1, '!' + INK], [2 + sh, -12, 1, 1, '!' + INK], [1 + sh, -11, 1, 1, '!' + INK], [2 + sh, -10, 1, 1, '!' + INK]);
        else L.push([-2 + sh, -12, 1, 2, '!' + INK], [2 + sh, -12, 1, 2, '!' + INK], [-1 + sh, -8, 3, 2, '!#7a2236']);
        L.push([3 + sh, -19, 5, 4, '#E63946'], [5 + sh, -18, 1, 2, '!#ffffff']);
        if (f && kind === 'phone') L.push([-7, -14, 1, 3, '!#EF476F'], [7, -14, 1, 3, '!#EF476F'], [-8, -13, 1, 1, '!#EF476F'], [8, -13, 1, 1, '!#EF476F']);
    } else if (kind === 'paper') {
        const hop = f ? -1 : 0;
        L.push([-6, -15 + hop, 12, 15, '#f8fafc'], [-5, -17 + hop, 11, 2, '#e8edf5']);
        for (let i = 0; i < 3; i++) L.push([-4, -13 + hop + i * 3, 8, 1, '!#c3c6cf']);
        L.push([-3, -5 + hop, 2, 2, '!' + INK], [2, -5 + hop, 2, 2, '!' + INK], [-4, -7 + hop, 3, 1, '!' + INK], [2, -7 + hop, 3, 1, '!' + INK]);
    } else if (kind === 'text') {
        const b = Math.round(Math.sin(t * 6) * 1.5);
        L.push([-6, -12 + b, 12, 8, '#ffffff'], [-5, -4 + b, 2, 2, '#ffffff']);
        L.push([-3, -8 + b, 1, 1, '!' + INK], [0, -8 + b, 1, 1, '!' + INK], [3, -8 + b, 1, 1, '!' + INK]);
    } else if (kind === 'noshow') {
        const b = Math.round(Math.sin(t * 4) * 1.5);
        L.push([-5, -14 + b, 10, 12, '#e8edf5'], [-5, -2 + b, 2, 2, '#e8edf5'], [-1, -2 + b, 2, 2, '#e8edf5'], [3, -2 + b, 2, 2, '#e8edf5']);
        L.push([-3, -11 + b, 2, 2, '!' + INK], [1, -11 + b, 2, 2, '!' + INK], [-1, -7 + b, 2, 2, '!' + INK]);
    } else if (kind === 'boss') {
        const b = f ? -1 : 0;
        L.push([-12, -27 + b, 24, 25, '#7a2236'], [-12, -30 + b, 4, 3, '#7a2236'], [8, -30 + b, 4, 3, '#7a2236']);
        L.push([-8, -22 + b, 6, 6, '!#ffffff'], [2, -22 + b, 6, 6, '!#ffffff'], [-6, -20 + b, 3, 3, '!' + INK], [4, -20 + b, 3, 3, '!' + INK]);
        L.push([-9, -24 + b, 7, 1, '!' + INK], [2, -24 + b, 7, 1, '!' + INK]);
        L.push([-8, -11 + b, 16, 4, '!#ffffff']); for (let i = 0; i < 4; i++) L.push([-7 + i * 4, -9 + b, 2, 2, '!#7a2236']);
        L.push([-11, -2, 4, 2, INK], [7, -2, 4, 2, INK]);
    }
    if (kind === 'rival') { hero(g, x, y, { ...palette('dave'), top: '#9aa3b5', pants: '#4b5563', hair: '#4b5563', hat: '#6b7280', hatKind: 'cap', facial: '' }, { pose: 'run', frame: f, phone: true }); return; }
    parts(g, L, x, y, INK, true);
}

function coin(g, x, y, t) {
    const w = [6, 4, 2, 4][Math.floor(t * 10) % 4];
    parts(g, [[-w / 2, -3, w, 6, '#FFD166'], [-w / 2 - 1, -2, w + 2, 4, '#FFD166'], ...(w >= 4 ? [[-1, 0, 1, 1, '!#06A77D'], [0, 1, 1, 1, '!#06A77D'], [1, -1, 1, 1, '!#06A77D'], [2, -2, 1, 1, '!#06A77D']] : [])], x, y);
}
function heart(g, x, y, c = '#E63946') { parts(g, [[-3, -2, 2, 2, c], [1, -2, 2, 2, c], [-3, -1, 6, 2, c], [-2, 1, 4, 1, c], [-1, 2, 2, 1, c]], x, y); }

// ---------- the places (the decor follows the trade) ----------
export const PLACES = {
    street: 'Rue en ville', roof: 'Sur un toit', drive: 'Au volant (pick-up ou voiture)', site: 'Chantier', suburb: 'Quartier résidentiel',
    office: 'Bureau', court: 'Palais de justice', spa: 'Med spa', clinic: 'Clinique dentaire'
};
// the places each family may use, the first ones first (same list as backend/marketing/pixel.js)
export const FAMILY_PLACES = {
    contractors: ['roof', 'drive', 'site', 'suburb', 'street'], legal: ['court', 'office', 'drive', 'street'],
    realestate: ['suburb', 'drive', 'office', 'street'], mortgage: ['office', 'suburb', 'drive', 'street'],
    aesthetics: ['spa', 'drive', 'street'], dental: ['clinic', 'drive', 'street'], finance: ['office', 'drive', 'street']
};
export const placesOf = (owner) => FAMILY_PLACES[CAST[owner]?.family] || ['street'];
const OUTDOOR = new Set(['street', 'roof', 'drive', 'site', 'suburb']);

// items spaced `step` apart, scrolling at `k` times the camera: fn(i, x)
function each(cam, k, step, fn, pad = 40) {
    const off = cam * k, first = Math.floor((off - pad) / step);
    for (let i = first; i * step - off < LW + pad; i++) fn(i, Math.round(i * step - off));
}
const R = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };

function sky(g, GY, cam, night, t) {
    const bands = night ? ['#0f1430', '#151b3d', '#1c2450', '#25306a'] : ['#7cc8f5', '#8fd3ff', '#a6ddff', '#c4ecff'];
    const bh = Math.ceil(GY / bands.length);
    bands.forEach((c, i) => R(g, c, 0, i * bh, LW, bh + 1));
    if (night) {
        for (let i = 0; i < 26; i++) { if (((t * 2 + i) % 5) < .3) continue; R(g, '#ffffff', Math.floor(hash(i) * LW), Math.floor(hash(i + 50) * GY * .55), 1, 1); }
        R(g, '#fff3c4', LW - 26, 18, 8, 8); R(g, bands[0], LW - 23, 17, 6, 6);
    } else { R(g, '#FFD166', LW - 26, 14, 9, 9); R(g, '#ffe9a8', LW - 25, 15, 7, 7); }
    g.fillStyle = night ? 'rgba(255,255,255,.12)' : '#ffffff';
    for (let i = 0; i < 4; i++) {
        const span = LW + 40, x = ((i * 47 - cam * .15) % span + span) % span - 20, y = 10 + i * 11 + (i % 2) * 6;
        g.fillRect(Math.round(x), y + 2, 18, 4); g.fillRect(Math.round(x) + 3, y, 10, 3); g.fillRect(Math.round(x) + 9, y - 2, 6, 3);
    }
}
function skyline(g, base, cam, night, k = .45, hmax = 34) {
    each(cam, k, 14, (i, bx) => {
        const hh = 18 + Math.floor(hash(i) * hmax), w = 11 + Math.floor(hash(i + 9) * 3);
        R(g, night ? (i % 2 ? '#2a335c' : '#232b4f') : (i % 2 ? '#8aa0c8' : '#7d92bd'), bx, base - hh, w, hh);
        for (let wy = base - hh + 3; wy < base - 4; wy += 4) for (let wx = 2; wx < w - 2; wx += 3) {
            const lit = hash(i * 31 + wy * 7 + wx) < (night ? .55 : .25);
            R(g, lit ? (night ? '#ffe08a' : '#dfe9ff') : (night ? '#1b2142' : '#6f84ad'), bx + wx, wy, 1, 2);
        }
    });
}
function houses(g, base, cam, night, k, small = false) {
    const walls = ['#f4d6a0', '#cfe3f2', '#f6c6c0', '#d9ead0', '#e8dcf2'];
    each(cam, k, small ? 22 : 34, (i, x) => {
        const w = small ? 14 : 22, h = small ? 9 : 14, wall = walls[Math.floor(hash(i + 3) * 5)];
        R(g, night ? '#3a4266' : wall, x, base - h, w, h);
        for (let r = 0; r < (small ? 5 : 8); r++) R(g, night ? '#232b4f' : '#7a3b2e', x - 1 + r, base - h - 1 - r, w + 2 - r * 2, 1);
        if (!small) {
            R(g, night ? '#1d2b53' : '#8a5a3b', x + 9, base - 7, 4, 7);
            const lit = night ? '#ffe08a' : '#bfe6ff';
            R(g, lit, x + 3, base - 10, 4, 3); R(g, lit, x + 15, base - 10, 4, 3);
        } else R(g, night ? '#ffe08a' : '#bfe6ff', x + 5, base - 6, 3, 2);
    });
}
function sidewalk(g, LH, GY, cam, night) {
    R(g, night ? '#6b7280' : '#c9ced8', 0, GY, LW, 5);
    g.fillStyle = night ? '#4b5563' : '#9aa3b5';
    for (let x = -(cam % 8); x < LW; x += 8) g.fillRect(Math.round(x), GY, 1, 5);
    g.fillRect(0, GY + 5, LW, 1);
    R(g, night ? '#1f2430' : '#3b4252', 0, GY + 6, LW, LH - GY - 6);
    g.fillStyle = '#FFD166';
    for (let x = -(cam % 16); x < LW; x += 16) g.fillRect(Math.round(x), GY + 14, 7, 1);
}
// inside: a wall with a baseboard, a floor, ceiling lights
function room(g, LH, GY, cam, { wall, low, line, floor, floor2 }) {
    R(g, wall, 0, 0, LW, GY); R(g, low, 0, GY - 16, LW, 16); R(g, line, 0, GY - 17, LW, 1);
    each(cam, .5, 36, (i, x) => { R(g, '#ffffff', x, 0, 12, 2); R(g, 'rgba(255,255,255,.18)', x - 4, 2, 20, 6); });
    R(g, '#2b1d16', 0, GY - 1, LW, 1);
    R(g, floor, 0, GY, LW, LH - GY);
    g.fillStyle = floor2;
    for (let y = GY + 3, k = 3; y < LH; y += k, k += 1) g.fillRect(0, y, LW, 1);
    for (let x = -(cam % 12); x < LW; x += 12) g.fillRect(Math.round(x), GY, 1, 4);
}
function windowView(g, x, y, w, h, night, i) {
    R(g, '#e8edf5', x - 1, y - 1, w + 2, h + 2);
    R(g, night ? '#151b3d' : '#a6ddff', x, y, w, h);
    for (let b = 0; b < w; b += 4) { const hh = 3 + Math.floor(hash(i * 7 + b) * (h - 3)); R(g, night ? '#2a335c' : '#8aa0c8', x + b, y + h - hh, 3, hh); if (night && hash(b + i) < .6) R(g, '#ffe08a', x + b + 1, y + h - hh + 1, 1, 1); }
    R(g, '#e8edf5', x + Math.floor(w / 2), y, 1, h);
}
function plant(g, x, GY) { R(g, '#b5651d', x - 3, GY - 5, 7, 5); R(g, '#2d9b5a', x - 5, GY - 12, 4, 6); R(g, '#36b56a', x - 1, GY - 15, 4, 10); R(g, '#2d9b5a', x + 2, GY - 11, 4, 5); }

function world(g, LH, GY, cam, theme, t, place = 'street') {
    const night = theme === 'night';
    if (OUTDOOR.has(place)) sky(g, GY, cam, night, t);
    if (place === 'roof') {
        // the neighbourhood far below, then the roof the boss runs on (ridge at GY, shingles down to the gutter)
        houses(g, GY - 4, cam, night, .3, true);
        each(cam, .5, 19, (i, x) => { R(g, night ? '#1f5c3a' : '#3f9b5a', x, GY - 10, 7, 7); R(g, '#6b4423', x + 3, GY - 3, 1, 3); });
        each(cam, 1, 86, (i, x) => {   // chimney and a vent
            R(g, '#9c3d2e', x, GY - 13, 8, 13); R(g, '#7a2e22', x, GY - 10, 8, 1); R(g, '#7a2e22', x, GY - 6, 8, 1); R(g, '#4b5563', x - 1, GY - 14, 10, 2);
            R(g, '#9aa3b5', x + 44, GY - 4, 3, 4);
        });
        // ridge cap, asphalt shingles, the gutter, then the house below: siding, windows, a ladder, the lawn
        const eave = Math.min(LH - 20, GY + 24);
        R(g, '#363c48', 0, GY, LW, 2);
        for (let r = 0, y = GY + 2; y < eave; r++, y += 4) {
            R(g, night ? '#3f4552' : (r % 2 ? '#5a6270' : '#646d7c'), 0, y, LW, 4);
            R(g, night ? '#2b303b' : '#434a57', 0, y + 3, LW, 1);
            g.fillStyle = night ? '#2b303b' : '#434a57';
            for (let x = -((cam + (r % 2) * 5) % 10); x < LW; x += 10) g.fillRect(Math.round(x), y, 1, 3);
        }
        R(g, '#e8edf5', 0, eave, LW, 2); R(g, '#9aa3b5', 0, eave + 2, LW, 1);
        R(g, night ? '#8a7a5c' : '#f4d6a0', 0, eave + 3, LW, LH - eave - 3);
        g.fillStyle = night ? '#6f6248' : '#e0bd84';
        for (let y = eave + 6; y < LH; y += 3) g.fillRect(0, y, LW, 1);
        each(cam, 1, 40, (i, x) => { R(g, '#ffffff', x - 1, eave + 7, 12, 11); R(g, night ? '#ffe08a' : '#bfe6ff', x, eave + 8, 10, 9); R(g, '#ffffff', x + 5, eave + 8, 1, 9); R(g, '#ffffff', x, eave + 12, 10, 1); });
        each(cam, 1, 110, (i, x) => { x += 24; for (const dx of [0, 5]) R(g, '#c3c6cf', x + dx, eave - 3, 1, LH - eave + 3); for (let y = eave - 1; y < LH; y += 3) R(g, '#c3c6cf', x, y, 6, 1); });
        R(g, night ? '#1f5c3a' : '#5bbf6a', 0, LH - 5, LW, 5);
    } else if (place === 'drive') {
        skyline(g, GY - 8, cam, night, .2, 22);
        R(g, night ? '#1f5c3a' : '#5bbf6a', 0, GY - 8, LW, 8);
        each(cam, 1.2, 30, (i, x) => { R(g, night ? '#174a2e' : '#2d9b5a', x, GY - 19, 9, 9); R(g, night ? '#1f5c3a' : '#36b56a', x + 2, GY - 21, 5, 3); R(g, '#6b4423', x + 4, GY - 10, 1, 4); });
        each(cam, 1.2, 70, (i, x) => { R(g, '#e8edf5', x, GY - 22, 1, 16); R(g, '#06A77D', x - 6, GY - 24, 13, 5); R(g, '#ffffff', x - 4, GY - 22, 9, 1); });
        R(g, '#9aa3b5', 0, GY - 1, LW, 1);
        R(g, night ? '#1f2430' : '#3b4252', 0, GY, LW, LH - GY);
        g.fillStyle = '#FFD166';
        for (let x = -((cam * 1.6) % 14); x < LW; x += 14) g.fillRect(Math.round(x), GY + 10, 7, 1);
        R(g, '#e8edf5', 0, LH - 6, LW, 1);
    } else if (place === 'site') {
        each(cam, .2, 150, (i, x) => { R(g, night ? '#3a4266' : '#9aa3b5', x, GY - 58, 2, 58); R(g, night ? '#3a4266' : '#9aa3b5', x - 20, GY - 58, 44, 2); R(g, '#FFB703', x + 20, GY - 56, 1, 14); R(g, '#FFB703', x + 18, GY - 42, 5, 3); });
        each(cam, .6, 64, (i, x) => {   // a wood-framed house going up
            const c = night ? '#7a5a3b' : '#d9a066';
            for (let s = 0; s <= 32; s += 6) R(g, c, x + s, GY - 22, 1, 22);
            R(g, c, x, GY - 23, 33, 1); R(g, c, x, GY - 12, 33, 1);
            for (let r = 0; r < 12; r++) { R(g, c, x + 4 + r, GY - 24 - r, 1, 1); R(g, c, x + 29 - r, GY - 24 - r, 1, 1); }
        });
        each(cam, 1, 46, (i, x) => { R(g, '#FB8500', x, GY - 5, 3, 5); R(g, '#ffffff', x, GY - 3, 3, 1); R(g, '#FB8500', x - 1, GY - 1, 5, 1); });
        R(g, night ? '#5c3d22' : '#a0703f', 0, GY, LW, LH - GY);
        g.fillStyle = night ? '#4a301a' : '#8b5a2b';
        for (let i = 0; i < 40; i++) g.fillRect(Math.round(((hash(i) * 200 - cam) % LW + LW) % LW), GY + 2 + Math.floor(hash(i + 9) * (LH - GY - 3)), 2, 1);
        R(g, '#d9a066', 0, GY, LW, 1);
    } else if (place === 'suburb') {
        houses(g, GY - 6, cam, night, .6);
        R(g, night ? '#1f5c3a' : '#5bbf6a', 0, GY - 6, LW, 6);
        each(cam, 1, 5, (i, x) => R(g, night ? '#9aa3b5' : '#ffffff', x, GY - 9, 1, 5));
        R(g, night ? '#9aa3b5' : '#ffffff', 0, GY - 8, LW, 1);
        each(cam, 1, 92, (i, x) => { R(g, '#8a5a3b', x, GY - 16, 1, 16); R(g, '#8a5a3b', x, GY - 16, 10, 1); R(g, '#E63946', x + 2, GY - 15, 9, 6); R(g, '#ffffff', x + 3, GY - 13, 7, 2); });
        sidewalk(g, LH, GY, cam, night);
    } else if (place === 'office') {
        room(g, LH, GY, cam, { wall: night ? '#3a3f58' : '#e9e4d8', low: night ? '#2e3247' : '#cfc6b3', line: '#8a7a5c', floor: '#5b6b8c', floor2: '#4d5b78' });
        each(cam, .5, 44, (i, x) => { windowView(g, x, GY - 46, 18, 20, night, i); R(g, '#ffffff', x + 26, GY - 40, 9, 7); R(g, '#c9a227', x + 25, GY - 41, 11, 1); R(g, '#c9a227', x + 25, GY - 33, 11, 1); });
        each(cam, 1, 58, (i, x) => {   // desk with a screen, filing cabinet
            R(g, '#8a5a3b', x, GY - 10, 22, 2); R(g, '#6b4423', x + 1, GY - 8, 2, 8); R(g, '#6b4423', x + 19, GY - 8, 2, 8);
            R(g, '#1d2b53', x + 6, GY - 17, 10, 7); R(g, night ? '#4ff0ff' : '#bfe6ff', x + 7, GY - 16, 8, 5); R(g, '#1d2b53', x + 10, GY - 10, 2, 1);
            R(g, '#f8fafc', x + 17, GY - 13, 4, 3);
            R(g, '#9aa3b5', x + 34, GY - 18, 10, 18); R(g, '#7d8699', x + 34, GY - 12, 10, 1); R(g, '#7d8699', x + 34, GY - 6, 10, 1); R(g, '#4b5563', x + 38, GY - 16, 2, 1); R(g, '#4b5563', x + 38, GY - 10, 2, 1);
        });
    } else if (place === 'court') {
        room(g, LH, GY, cam, { wall: night ? '#4a4258' : '#efe6d2', low: '#6b4423', line: '#4f2d23', floor: '#d9d4c7', floor2: '#bdb6a5' });
        g.fillStyle = '#a69f8f';
        for (let x = -(cam % 8); x < LW; x += 8) for (let y = GY; y < LH; y += 8) g.fillRect(Math.round(x) + ((y / 8) % 2 ? 4 : 0), y, 4, 4);
        each(cam, .6, 28, (i, x) => { R(g, '#fbf8f0', x, 10, 7, GY - 27); R(g, '#d9d2bf', x + 2, 12, 1, GY - 31); R(g, '#d9d2bf', x + 4, 12, 1, GY - 31); R(g, '#fbf8f0', x - 2, 8, 11, 3); R(g, '#fbf8f0', x - 2, GY - 19, 11, 3); });
        each(cam, 1, 120, (i, x) => {   // the judge's bench and the scales
            R(g, '#5a3a22', x, GY - 18, 34, 18); R(g, '#7a4e2d', x + 2, GY - 16, 30, 14); R(g, '#4f2d23', x - 1, GY - 19, 36, 2);
            R(g, '#FFD166', x + 16, GY - 13, 2, 8); R(g, '#FFD166', x + 11, GY - 12, 12, 1); R(g, '#FFD166', x + 10, GY - 10, 4, 1); R(g, '#FFD166', x + 20, GY - 10, 4, 1);
            R(g, '#6b4423', x + 26, GY - 22, 6, 2); R(g, '#6b4423', x + 28, GY - 25, 2, 3);
        });
    } else if (place === 'spa') {
        room(g, LH, GY, cam, { wall: night ? '#5a4660' : '#fbe3e8', low: night ? '#3f5a52' : '#cdeee0', line: '#e8b4c0', floor: '#e7c9a0', floor2: '#d4b088' });
        each(cam, .6, 44, (i, x) => {   // round mirror with lights
            R(g, '#f8fafc', x + 3, GY - 44, 10, 1); R(g, '#f8fafc', x + 1, GY - 43, 14, 14); R(g, '#bfe6ff', x + 3, GY - 41, 10, 10); R(g, '#f8fafc', x + 3, GY - 29, 10, 1);
            for (let k = 0; k < 4; k++) { R(g, '#FFD166', x - 1, GY - 42 + k * 4, 1, 1); R(g, '#FFD166', x + 16, GY - 42 + k * 4, 1, 1); }
        });
        each(cam, 1, 72, (i, x) => {   // a treatment chair, a plant
            R(g, '#f1f3f7', x, GY - 9, 20, 4); R(g, '#f1f3f7', x + 15, GY - 15, 5, 7); R(g, '#c3c6cf', x + 4, GY - 5, 2, 5); R(g, '#c3c6cf', x + 14, GY - 5, 2, 5);
            plant(g, x + 40, GY);
        });
    } else if (place === 'clinic') {
        room(g, LH, GY, cam, { wall: night ? '#3c5a62' : '#eaf6f6', low: night ? '#2a4a52' : '#bfe8e8', line: '#2a9d8f', floor: '#d6dde3', floor2: '#bcc6ce' });
        each(cam, .6, 52, (i, x) => {   // a tooth poster
            R(g, '#ffffff', x, GY - 42, 14, 16); R(g, '#2a9d8f', x, GY - 42, 14, 1);
            R(g, '#f8fafc', x + 4, GY - 38, 6, 5); R(g, '#c3c6cf', x + 3, GY - 38, 1, 4); R(g, '#c3c6cf', x + 10, GY - 38, 1, 4); R(g, '#f8fafc', x + 4, GY - 33, 2, 4); R(g, '#f8fafc', x + 8, GY - 33, 2, 4);
        });
        each(cam, 1, 84, (i, x) => {   // the dental chair and its lamp
            R(g, '#2a9d8f', x, GY - 8, 22, 4); R(g, '#2a9d8f', x + 18, GY - 16, 5, 9); R(g, '#9aa3b5', x + 9, GY - 4, 4, 4); R(g, '#9aa3b5', x + 6, GY - 1, 10, 1);
            R(g, '#9aa3b5', x + 4, GY - 30, 1, 22); R(g, '#9aa3b5', x + 4, GY - 30, 10, 1); R(g, '#f1f3f7', x + 12, GY - 30, 5, 3); R(g, 'rgba(255,233,168,.35)', x + 9, GY - 27, 11, 18);
        });
    } else {
        skyline(g, GY, cam, night);
        each(cam, 1, 64, (i, lx) => {
            lx += 20; R(g, '#4b5563', lx, GY - 28, 1, 28); R(g, '#4b5563', lx - 1, GY - 1, 3, 1);
            R(g, night ? '#ffe08a' : '#cbd5e1', lx - 1, GY - 30, 3, 2);
            if (night) R(g, 'rgba(255,224,138,.18)', lx - 5, GY - 28, 11, 28);
        });
        sidewalk(g, LH, GY, cam, night);
    }
    if (night && !OUTDOOR.has(place)) R(g, 'rgba(10,14,40,.28)', 0, 0, LW, LH);
}

// the boss's vehicle (pick-up for the contractors, a car for the others), the boss at the wheel
function vehicle(g, x, y, p, { pickup, color, frame, outline = INK, shades = false, pose = 'idle' }) {
    const L = [], Wh = [], wheel = (wx) => Wh.push([wx, -5, 6, 5, '#22252e'], [wx + 2, -4 + (frame % 2), 2, 2, '!#c3c6cf']);
    if (pickup) {
        L.push([-16, -11, 32, 7, color], [-16, -13, 15, 2, color], [1, -19, 12, 8, color], [12, -11, 4, 3, color]);
        L.push([-15, -17, 15, 1, '#c3c6cf'], [-15, -17, 1, 4, '#c3c6cf'], [-6, -17, 1, 4, '#c3c6cf'], [-1, -17, 1, 4, '#c3c6cf']);   // ladder rack
    } else {
        L.push([-15, -11, 31, 7, color], [-9, -18, 19, 7, color], [12, -11, 4, 3, color]);
    }
    parts(g, L, x, y, outline);
    // the window, then the boss's head inside it
    const wx = pickup ? x + 3 : x - 7, ww = pickup ? 9 : 16, wy = y - 18;
    g.fillStyle = '#bfe6ff'; g.fillRect(wx, wy, ww, 6);
    g.save(); g.beginPath(); g.rect(wx, wy, ww, 6); g.clip();
    hero(g, pickup ? x + 7 : x + 5, y + 4, p, { pose: pose === 'cheer' ? 'idle' : pose, frame: 0, outline: '#bfe6ff', shades });
    g.restore();
    const B = [[-16, -6, 33, 2, '!' + INK], [15, -9, 1, 2, '!#FFD166'], [-16, -9, 1, 2, '!#E63946']];
    wheel(-12); wheel(7);
    parts(g, [...B, ...Wh], x, y, outline);
}
// a curtain that lifts when the place changes
function curtain(g, LH, k) {
    g.fillStyle = INK;
    for (let c = 0; c < LW; c += 6) { const h = Math.round(LH * (1 - ease(k + (c / LW) * .3))); if (h > 0) g.fillRect(c, 0, 6, h); }
}

// ---------- text at full size ----------
// the pixel font has no accented capitals: drop the accents (keep the Spanish Ñ)
const plain = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/Ñ/g, 'Ñ').replace(/[̀-ͯ]/g, '').normalize('NFC');
function wrap(ctx, text, maxW) {
    const out = [];
    for (const para of plain(text).split('\n')) {
        let cur = '';
        for (const w of para.split(/\s+/).filter(Boolean)) {
            const next = cur ? `${cur} ${w}` : w;
            if (ctx.measureText(next).width > maxW && cur) { out.push(cur); cur = w; } else cur = next;
        }
        if (cur) out.push(cur);
    }
    return out;
}
function pixText(ctx, text, x, y, size, { color = '#ffffff', align = 'center', shadow = INK, maxW = 940 } = {}) {
    ctx.font = `${size}px ${PFONT}`; ctx.textAlign = align; ctx.textBaseline = 'top';
    let lines = wrap(ctx, text, maxW);
    while (lines.some(l => ctx.measureText(l).width > maxW) && size > 14) { size -= 2; ctx.font = `${size}px ${PFONT}`; lines = wrap(ctx, text, maxW); }
    const lh = Math.round(size * 1.55), d = Math.max(2, Math.round(size / 8));
    lines.forEach((l, i) => {
        if (shadow) { ctx.fillStyle = shadow; for (const [dx, dy] of [[d, d], [-d, 0], [d, 0], [0, -d], [0, d]]) ctx.fillText(l, x + dx, y + i * lh + dy); }
        ctx.fillStyle = color; ctx.fillText(l, x, y + i * lh);
    });
    return lines.length * lh;
}
function chip(ctx, text, cx, y, u, accent) {
    ctx.font = `${Math.round(24 * u)}px ${PFONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = Math.min(980 * u, ctx.measureText(text).width + 56 * u), h = 64 * u;
    ctx.fillStyle = INK; ctx.fillRect(cx - w / 2 + 6 * u, y + 6 * u, w, h);
    ctx.fillStyle = accent; ctx.fillRect(cx - w / 2, y, w, h);
    ctx.fillStyle = INK; ctx.fillText(plain(text), cx, y + h / 2 + 2 * u);
}

function selectScreen(ctx, g, { spec, W, u, PX, LH, GY, uu, owner, lang, tx, top, side, accent, t }) {
    const list = ROSTER(); if (!list.includes(owner)) list.push(owner);
    const N = list.length, hi = list.indexOf(owner), from = hi - SELECT_MOVES.length;
    let c = from;
    SELECT_MOVES.forEach((m) => { c += ease((uu - m) / .2); });
    const picked = uu >= SELECT_AT;
    // backdrop: night arcade, stars, a stage
    ['#0b0f24', '#10163a', '#151d4a', '#1b2558'].forEach((col, i) => { g.fillStyle = col; g.fillRect(0, Math.floor(i * GY / 4), LW, Math.ceil(GY / 4) + 1); });
    for (let i = 0; i < 30; i++) { if (((t * 1.5 + i) % 4) < .3) continue; g.fillStyle = i % 5 ? '#ffffff' : '#FFD166'; g.fillRect(Math.floor(hash(i + 7) * LW), Math.floor(hash(i + 70) * GY * .7), 1, 1); }
    g.fillStyle = '#0b0f24'; g.fillRect(0, GY, LW, LH - GY);
    g.fillStyle = '#2a335c'; for (let x = 0; x < LW; x += 6) g.fillRect(x, GY + 2, 1, LH - GY);
    for (let y = GY + 2, k = 2; y < LH; y += k, k += 2) g.fillRect(0, y, LW, 1);
    // the cast on their pedestals (wraps around like a carousel)
    for (let i = 0; i < N; i++) {
        let rel = ((i - c) % N + N) % N; if (rel > N / 2) rel -= N;
        const x = Math.round(LW / 2 + rel * 30); if (x < -16 || x > LW + 16) continue;
        const sel = Math.abs(rel) < .5, id = list[i];
        g.fillStyle = sel ? accent : '#33415c'; g.fillRect(x - 10, GY, 21, 3); g.fillStyle = sel ? '#ffe9a8' : '#4b5563'; g.fillRect(x - 10, GY, 21, 1);
        if (picked && sel) continue;   // drawn big below
        g.save(); if (picked && !sel) g.globalAlpha = .3;
        const jump = picked && sel ? Math.round(Math.abs(Math.sin((uu - SELECT_AT) * 6)) * 5) : 0;
        hero(g, x, GY - jump, palette(id), { pose: picked && sel ? 'cheer' : 'idle', frame: 0 });
        g.restore();
    }
    // cursor: a blinking gold frame and an arrow over the one in the middle
    if (!picked || Math.floor(uu * 6) % 2) {
        g.fillStyle = '#FFD166'; const x0 = LW / 2 - 14, y0 = GY - 33;
        g.fillRect(x0, y0, 29, 1); g.fillRect(x0, GY + 3, 29, 1); g.fillRect(x0, y0, 1, 37); g.fillRect(x0 + 28, y0, 1, 37);
    }
    const ay = GY - 40 + Math.round(Math.sin(t * 8));
    parts(g, [[-3, 0, 7, 1, '#FFD166'], [-2, 1, 5, 1, '#FFD166'], [-1, 2, 3, 1, '#FFD166'], [0, 3, 1, 1, '#FFD166']], LW / 2, ay);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(low, 0, 0, LW * PX, LH * PX);
    if (picked) {   // the chosen boss steps forward, twice the size, and jumps for joy
        const k = ease((uu - SELECT_AT) / .25), z = 1 + k * .5, jump = Math.round(Math.abs(Math.sin((uu - SELECT_AT) * 6)) * 4);
        const big = document.createElement('canvas'); big.width = 40; big.height = 40; const bg = big.getContext('2d');
        hero(bg, 20, 38 - jump, palette(owner), { pose: 'cheer', frame: 0 });
        ctx.drawImage(big, (LW / 2 - 20 * z) * PX, (GY - 38 * z + 1) * PX, 40 * z * PX, 40 * z * PX);
    }
    ctx.restore();
    // text: the menu title, who is under the cursor, then PRESS START
    const cur = list[((Math.round(c) % N) + N) % N];
    if (!picked) pixText(ctx, tx.select, W / 2, top, Math.round(34 * u), { color: '#FFD166' });
    else if (Math.floor(uu * 3) % 2) pixText(ctx, tx.start, W / 2, top, Math.round(34 * u), { color: '#06D6A0' });
    let y = top + 80 * u;
    y += pixText(ctx, nameOf(cur), W / 2, y, Math.round((picked ? 56 : 46) * u)) + 16 * u;
    pixText(ctx, jobOf(cur, lang, spec), W / 2, y, Math.round(26 * u), { color: '#4ff0ff' });
}

let low = null;
export function drawPixel(ctx, spec, t, { lang } = {}) {
    const { W, H } = videoSize(spec), u = W / 1080, PX = W / LW, LH = Math.ceil(H / PX), vertical = H > W;
    const tx = L10N[lang] || L10N.en, accent = /^#[0-9a-f]{6}$/i.test(spec?.accent || '') ? spec.accent : '#dfa53a';
    const safe = safeArea(W, H), GY = vertical ? Math.floor(safe.bottom / PX) - 6 : LH - 18;
    const owner = LOOKS[spec?.owner] ? spec.owner : 'dave', p = palette(owner), theme = spec?.theme === 'night' ? 'night' : 'day';
    const tl = timeline(spec), total = tl.reduce((a, x) => a + x.d, 0);
    const cur = tl.find(x => t < x.start + x.d) || tl[tl.length - 1] || { sc: { px: 'start' }, start: 0, d: 3 };
    const sc = cur.sc, uu = Math.max(0, t - cur.start), kind = sc.px || 'start';
    const st0 = tl.find(x => x.sc.px === 'start'), startEnd = st0 ? st0.start + st0.d : 0;
    const goal = tl.find(x => x.sc.px === 'goal');
    const STOP = 1.2;
    const camAt = (tt) => SPEED * Math.max(0, Math.min(tt, goal ? goal.start + STOP : Infinity) - startEnd);
    const cam = camAt(t);

    if (!low || low.width !== LW || low.height !== LH) { low = document.createElement('canvas'); low.width = LW; low.height = LH; }
    const g = low.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, LW, LH);
    const top = vertical ? safe.top + 26 * u : 26 * u, side = vertical ? safe.x + 8 * u : 40 * u;
    if (kind === 'select') { selectScreen(ctx, g, { spec, W, u, PX, LH, GY, uu, owner, lang, tx, top, side, accent, t }); return total; }
    const place = PLACES[sc.place] ? sc.place : 'street', drive = place === 'drive';
    const prev = tl[tl.indexOf(cur) - 1]?.sc;
    world(g, LH, GY, cam, theme, t, place);

    // lives and bookings so far
    let lives = 3, booked = 0, powered = false;
    for (const x of tl) {
        if (x.sc.px === 'run' && x.sc.hit && t >= x.start + CONTACT) lives = Math.max(1, lives - 1);
        if (x.sc.px === 'combo') booked += coinTimes(x.d).filter(c => t >= x.start + c + .35).length;
        if (x.sc.px === 'powerup' && t >= x.start + 1.2) powered = true;
    }
    const HX = 24;
    const frame = Math.floor(t * 9);
    const blink = (k) => Math.floor(k * 14) % 2 === 0;
    const inv = powered && kind !== 'goal' ? (Math.floor(t * 10) % 2 ? '#FFD166' : '#ffffff') : INK;
    let heroY = GY, pose = 'run', heroVisible = true, shades = false;
    const labels = [];

    if (kind === 'start') { pose = uu > cur.d - .5 ? 'run' : 'idle'; }
    if (kind === 'run') {
        const en = sc.enemy && ENEMIES[sc.enemy] ? sc.enemy : 'phone';
        const ex = HX + (CONTACT - uu) * (SPEED + 22) + (en === 'boss' ? 6 : 0) + (drive ? 12 : 0);
        const ey = en === 'missed' ? Math.min(GY, GY - 60 + uu * 60) : en === 'text' ? GY - 3 : GY;
        if (ex > -20) enemy(g, en, ex, ey, t);
        if (sc.label && ex < LW + 10 && ex > -10) labels.push({ x: ex, y: ey - (en === 'boss' ? 34 : 24), text: sc.label });
        if (sc.hit) {
            const k = uu - CONTACT;
            if (k >= 0 && k < .9) { pose = 'hurt'; heroVisible = blink(k); heroY = GY - Math.round(Math.sin(clamp(k / .4) * Math.PI) * 6); }
        } else if (uu >= JUMP_AT && uu < JUMP_AT + JUMP_LEN) {
            const k = (uu - JUMP_AT) / JUMP_LEN; pose = 'jump'; heroY = GY - Math.round(4 * k * (1 - k) * (en === 'boss' ? 36 : 26));
        }
    }
    if (kind === 'powerup') {
        const k = ease(uu / 1.2), qx = LW - 10 - (LW - 10 - (HX + 4)) * k, qy = 10 + (GY - 18 - 10) * k;
        labels.push(uu < 1.2 ? { x: qx, y: qy - 32, text: tx.q, color: '#FFD166' } : { x: HX - 13, y: GY - 44, text: tx.q, color: '#FFD166' });
        if (uu >= 1.2) labels.push({ x: HX + 8, y: GY - 36, text: tx.qsub, color: '#4ff0ff', small: true });
        if (uu < 1.2) {
            qbot(g, Math.round(qx), Math.round(qy), t, { cape: true });
            for (let i = 0; i < 6; i++) { const a = t * 6 + i; g.fillStyle = i % 2 ? '#FFD166' : '#ffffff'; g.fillRect(Math.round(qx + Math.cos(a) * 12), Math.round(qy - 10 + Math.sin(a) * 12), 1, 1); }
        } else if (uu < 2) { pose = 'cheer'; for (let i = 0; i < 10; i++) { const a = i * .63, r = (uu - 1.2) * 40; g.fillStyle = i % 2 ? '#FFD166' : '#4ff0ff'; g.fillRect(Math.round(HX + Math.cos(a) * r), Math.round(GY - 12 + Math.sin(a) * r), 2, 2); } }
    }
    if (kind === 'combo') {
        coinTimes(cur.d).forEach((c) => {
            const k = uu - c;
            if (k < -1.4) return;
            if (k < 0) { enemy(g, 'phone', Math.round(HX + 4 + (-k) * (SPEED + 22)), GY, t); return; }
            const fly = clamp(k / .45), cx = HX + 6 + (LW - 12 - HX - 6) * ease(fly), cy = GY - 14 - (GY - 14 - 4) * ease(fly);
            if (fly < 1) coin(g, Math.round(cx), Math.round(cy), t);
            if (k < .7) labels.push({ x: HX + 8, y: GY - 30 - k * 14, text: tx.plus, small: true, color: '#06D6A0' });
        });
    }
    if (kind === 'goal') {
        const fx = HX + 40 - Math.max(0, SPEED * (STOP - Math.min(uu, STOP)));
        const flagK = ease((uu - STOP) / 1.1);
        g.fillStyle = '#e8edf5'; g.fillRect(Math.round(fx), GY - 40, 1, 40); g.fillStyle = INK; g.fillRect(Math.round(fx) - 1, GY - 1, 3, 1);
        parts(g, [[-1, -42, 3, 3, '#FFD166']], Math.round(fx), GY);
        const fy = Math.round(GY - 13 - 25 * flagK);
        parts(g, [[1, 0, 20, 11, accent]], Math.round(fx), fy);
        labels.push({ x: fx + 11, y: fy + 3, text: tx.flag, small: true, color: INK, flag: true });
        if (uu > STOP + .4) { shades = true; pose = 'cheer'; for (let i = 0; i < 14; i++) { const k = ((t * .8) + hash(i)) % 1; g.fillStyle = ['#FFD166', '#EF476F', '#06D6A0', '#4ff0ff'][i % 4]; g.fillRect(Math.round(hash(i + 3) * LW), Math.round(k * GY * .8), 2, 2); } }
        else if (uu >= STOP) pose = 'idle';
    }
    const outline = kind === 'goal' ? INK : inv;
    if (heroVisible && drive) vehicle(g, HX, heroY, p, { pickup: CAST[owner]?.family === 'contractors', color: CAST[owner]?.family === 'contractors' ? '#f1f3f7' : p.top, frame, outline, shades, pose });
    else if (heroVisible) hero(g, HX, heroY, p, { pose, frame, outline, shades });
    if (powered && kind !== 'powerup' || (kind === 'powerup' && uu >= 1.2)) qbot(g, drive ? (kind === 'goal' ? HX + 22 : HX - 6) : kind === 'goal' ? HX + 16 : HX - 13, (drive ? GY - 24 : GY - 14) + Math.round(Math.sin(t * 3) * 2), t, { cape: true });
    if (prev && prev.px !== 'select' && (PLACES[prev.place] ? prev.place : 'street') !== place && uu < .45) curtain(g, LH, uu / .45);
    if (prev?.px === 'select' && uu < .45) curtain(g, LH, uu / .45);

    // scale the little world up, real pixels
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(low, 0, 0, LW * PX, LH * PX); ctx.restore();

    // HUD (inside the safe zone)
    ctx.save();
    ctx.font = `${Math.round(26 * u)}px ${PFONT}`; ctx.textBaseline = 'top';
    const name = (CAST[owner]?.name || 'BOSS').replace(/^Dr\. /, 'DR.').toUpperCase();
    pixText(ctx, name, side, top, Math.round(26 * u), { align: 'left' });
    for (let i = 0; i < 3; i++) { const hx = side + (i * 34 + 14) * u, hy = top + 54 * u; ctx.fillStyle = INK; ctx.fillRect(hx - 13 * u, hy - 9 * u, 28 * u, 24 * u); ctx.fillStyle = i < lives ? '#E63946' : '#4b5563'; ctx.fillRect(hx - 10 * u, hy - 6 * u, 9 * u, 9 * u); ctx.fillRect(hx + 1 * u, hy - 6 * u, 9 * u, 9 * u); ctx.fillRect(hx - 7 * u, hy + 3 * u, 14 * u, 6 * u); }
    pixText(ctx, `${tx.world} ${spec?.world || '1-1'}`, W / 2, top, Math.round(26 * u));
    pixText(ctx, String(spec?.day || '').slice(0, 12), W / 2, top + 44 * u, Math.round(20 * u), { color: '#FFD166' });
    pixText(ctx, tx.booked, W - side, top, Math.round(26 * u), { align: 'right' });
    pixText(ctx, String(booked).padStart(2, '0'), W - side, top + 44 * u, Math.round(26 * u), { align: 'right', color: '#FFD166' });

    // the scene's line
    const textTop = top + 120 * u, maxW = W - side * 2;
    const fade = clamp(uu / .25) * (kind === 'goal' ? 1 : clamp((cur.d - uu) / .2));
    ctx.globalAlpha = fade;
    if (kind === 'start') {
        const k = ease(uu / .5);
        ctx.globalAlpha = 1;
        const big = Math.round(54 * u * (0.6 + .4 * k));
        let y = textTop + 20 * u;
        y += pixText(ctx, `${tx.world} ${spec?.world || '1-1'}`, W / 2, y, big, { color: '#FFD166' }) + 14 * u;
        if (spec?.day) y += pixText(ctx, spec.day, W / 2, y, Math.round(32 * u)) + 26 * u;
        y += pixText(ctx, `${nameOf(owner)} · ${jobOf(owner, lang, spec)}`, W / 2, y, Math.round(24 * u), { color: '#4ff0ff', maxW }) + 24 * u;
        if (uu > .5) { ctx.globalAlpha = clamp((uu - .5) / .3); y += pixText(ctx, sc.title, W / 2, y, Math.round(34 * u), { maxW }) + 26 * u; }
        if (uu > 1.4 && Math.floor(uu * 3) % 2) pixText(ctx, tx.ready, W / 2, y, Math.round(26 * u), { color: '#06D6A0' });
    } else if (kind === 'goal') {
        if (uu > STOP + .2) {
            ctx.globalAlpha = clamp((uu - STOP - .2) / .3);
            const hgt = pixText(ctx, sc.title, W / 2, textTop, Math.round(38 * u), { maxW });
            if (sc.chip) chip(ctx, String(sc.chip).toUpperCase(), W / 2, textTop + hgt + 30 * u, u, accent);
        }
    } else if (sc.title) pixText(ctx, sc.title, W / 2, textTop, Math.round(34 * u), { maxW });
    ctx.globalAlpha = 1;

    // labels over the world (enemy names, +1, the flag)
    for (const l of labels) {
        const x = l.x * PX, y = l.y * PX, size = Math.round((l.small || !l.color ? 22 : 28) * u);
        ctx.font = `${size}px ${PFONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const text = plain(l.text).slice(0, 28), w = ctx.measureText(text).width + 28 * u;
        const cx = Math.max(side + w / 2, Math.min(W - side - w / 2, x));
        if (l.flag) { ctx.fillStyle = l.color; ctx.font = `${Math.round(16 * u)}px ${PFONT}`; ctx.fillText(text, x, y + 30 * u); continue; }
        if (!l.color) { ctx.fillStyle = INK; ctx.fillRect(cx - w / 2 + 5 * u, y - 20 * u + 5 * u, w, 40 * u); ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - w / 2, y - 20 * u, w, 40 * u); ctx.fillStyle = INK; ctx.fillText(text, cx, y + 2 * u); }
        else pixText(ctx, text, cx, y - 12 * u, size, { color: l.color, maxW: 900 * u });
    }
    ctx.restore();
    return total;
}

/** The 8-bit sounds of a level and its chiptune bed (marketing_sound.js plays them). */
export function pixelAudio(spec) {
    const cues = [], beds = [], tl = timeline(spec);
    let goalAt = null;
    for (const { sc, start, d } of tl) {
        if (sc.px === 'select') { SELECT_MOVES.forEach(m => cues.push({ t: start + m, sfx: 'blip8' })); cues.push({ t: start + SELECT_AT, sfx: 'select8' }); }
        if (sc.px === 'start') cues.push({ t: start + .15, sfx: 'start8' });
        if (sc.px === 'run') {
            if (sc.enemy === 'phone' || !sc.enemy) cues.push({ t: start + .2, sfx: 'ring', dur: .5, gain: .05 });
            cues.push(sc.hit ? { t: start + CONTACT, sfx: 'hit8' } : { t: start + JUMP_AT, sfx: 'jump8' });
        }
        if (sc.px === 'powerup') cues.push({ t: start + .9, sfx: 'power8' });
        if (sc.px === 'combo') coinTimes(d).forEach(c => cues.push({ t: start + c, sfx: 'coin8' }));
        if (sc.px === 'goal') { goalAt = start; cues.push({ t: start + 1.2, sfx: 'flag8' }, { t: start + 2.1, sfx: 'clear8' }); }
    }
    const total = tl.reduce((a, x) => a + x.d, 0);
    const menu = tl.find(x => x.sc.px === 'select'), from = menu ? menu.start + menu.d : 0;
    if (menu) beds.push([menu.start, from, 'chipmenu']);
    if (total > from + 1) beds.push([from, goalAt != null ? goalAt + 1.2 : total, 'chip']);
    return { cues, beds };
}

const STARTERS = {
    en: { world: '1-1', day: 'MONDAY', scenes: [
        { px: 'select' },
        { px: 'start', title: 'Dave vs. Monday.' },
        { px: 'run', title: '7:02 a.m. The phone rings. Dave is on a roof.', label: 'Call on a roof', enemy: 'phone', hit: false },
        { px: 'run', title: 'Driving to the next job. 4 missed calls.', label: 'Missed calls', enemy: 'missed', hit: true },
        { px: 'run', title: 'Quotes to send. Tonight. Again.', label: 'Paperwork', enemy: 'paper', hit: true },
        { px: 'run', title: 'Missed call. The customer calls the next guy.', label: 'The other guy', enemy: 'rival', hit: true },
        { px: 'powerup', title: 'Power-up: Q answers every call.' },
        { px: 'combo', title: 'Calls answered. Jobs booked. 24/7.' },
        { px: 'goal', title: 'Dave gets his weekend back.', chip: 'Solutions Quasar · solutionsquasar.ca' }] },
    fr: { world: '1-1', day: 'LUNDI', scenes: [
        { px: 'select' },
        { px: 'start', title: 'Dave contre le lundi.' },
        { px: 'run', title: '7 h 02. Le téléphone sonne. Dave est sur un toit.', label: 'Appel sur un toit', enemy: 'phone', hit: false },
        { px: 'run', title: 'En route vers le chantier. 4 appels manqués.', label: 'Appels manqués', enemy: 'missed', hit: true },
        { px: 'run', title: 'Des soumissions à envoyer. Ce soir. Encore.', label: 'Paperasse', enemy: 'paper', hit: true },
        { px: 'run', title: 'Appel manqué. Le client appelle le suivant.', label: 'Le concurrent', enemy: 'rival', hit: true },
        { px: 'powerup', title: 'Power-up : Q répond à chaque appel.' },
        { px: 'combo', title: 'Appels répondus. Rendez-vous pris. 24/7.' },
        { px: 'goal', title: 'Dave retrouve sa fin de semaine.', chip: 'Solutions Quasar · solutionsquasar.ca' }] },
    es: { world: '1-1', day: 'LUNES', scenes: [
        { px: 'select' },
        { px: 'start', title: 'Dave contra el lunes.' },
        { px: 'run', title: '7:02 a.m. Suena el teléfono. Dave está en un techo.', label: 'Llamada en el techo', enemy: 'phone', hit: false },
        { px: 'run', title: 'Rumbo a la obra. 4 llamadas perdidas.', label: 'Llamadas perdidas', enemy: 'missed', hit: true },
        { px: 'run', title: 'Presupuestos por enviar. Esta noche. Otra vez.', label: 'Papeleo', enemy: 'paper', hit: true },
        { px: 'run', title: 'Llamada perdida. El cliente llama al siguiente.', label: 'La competencia', enemy: 'rival', hit: true },
        { px: 'powerup', title: 'Power-up: Q contesta cada llamada.' },
        { px: 'combo', title: 'Llamadas contestadas. Trabajos agendados. 24/7.' },
        { px: 'goal', title: 'Dave recupera su fin de semana.', chip: 'Solutions Quasar · solutionsquasar.ca' }] }
};
/** A first level to start from in the Studio (no AI). */
export function starterPixel(lang = 'en', owner = 'dave') {
    const name = CAST[owner]?.name || 'Dave', out = JSON.parse(JSON.stringify(STARTERS[lang] || STARTERS.en));
    // places: the industry's own, in a logical order (Dave: roof → truck → job site → neighbourhood)
    const pl = placesOf(owner), at = (k) => pl[k % pl.length], ORDER = { start: 0, powerup: 2, combo: 1, goal: 3 };
    let r = 0;
    for (const sc of out.scenes) if (sc.px !== 'select') sc.place = sc.px === 'run' ? at(r++) : at(ORDER[sc.px] ?? 0);
    out.job = '';
    out.scenes.forEach(sc => { for (const k of ['title', 'label']) if (sc[k]) sc[k] = sc[k].split('Dave').join(name); });
    return out;
}
