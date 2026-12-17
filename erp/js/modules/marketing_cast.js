/* marketing_cast.js — the recurring Quasar cast, drawn straight on a 2D canvas.
 * Dave: the small business owner (orange cap, big mustache), always a bit overwhelmed.
 * Q: the Quasar helper robot (gold head, screen face, glowing antenna, red cape when it comes to the rescue).
 * Ringo: the phone that never stops ringing (and faints at 99+).
 * drawCharacter(ctx, id, { x, y, scale, t, mood, pose, talk, flip, rot, squash, cape, count })
 *   x, y = feet, ~300 units tall at scale 1. rot turns around the feet, squash < 1 flattens (landing), > 1 stretches (jump).
 * drawProp(ctx, id, { x, y, scale, t, k, rot }) — mug, wrench, serum, sold, house, calculator, lemonade, calendar (k = share of booked slots).
 * drawBubble(ctx, { x, y, text, kind: 'speech' | 'burst', tail: 'left' | 'right' | 'down', k, scale, font })
 */

const HUMAN_MOODS = ['happy', 'worried', 'stressed', 'surprised', 'shocked', 'relieved', 'chill', 'sleep'];
const HUMAN_POSES = ['idle', 'wave', 'panic', 'point', 'cheer', 'phone', 'juggle', 'facepalm', 'hold'];

// The clients: one recurring owner per target industry family (US, high competition). Q and Ringo appear in every video.
// retired: no longer offered for new episodes, still drawn so older episodes keep playing.
export const CAST = {
    dave: { name: 'Dave', role: 'Contractor (roofing, remodeling, HVAC)', family: 'contractors', industries: ["roof","remodel","hvac","plumb","electric","contractor","foundation","waterproof","pool","solar","landscap"], prop: 'wrench', moods: HUMAN_MOODS, poses: HUMAN_POSES },
    linda: { name: 'Linda', role: 'Attorney, runs a small law firm', family: 'legal', industries: ['law','lawyer','attorney','injury','immigration','divorce','criminal','estate planning','bankruptcy'], prop: 'briefcase', moods: HUMAN_MOODS, poses: HUMAN_POSES },
    nina: { name: 'Nina', role: 'Owns a med spa (injections, laser)', family: 'aesthetics', industries: ["med spa","medspa","botox","filler","inject","laser","aesthetic","plastic surg","cosmetic surg","weight loss","iv therapy","wellness","dermatolog","hair restoration","spa"], prop: 'serum', moods: HUMAN_MOODS, poses: HUMAN_POSES },
    tony: { name: 'Tony', role: 'Real estate agent', family: 'realestate', industries: ["real estate","realtor","realty","broker","property manag","home builder"], prop: 'sold', moods: HUMAN_MOODS, poses: HUMAN_POSES },
    marcus: { name: 'Marcus', role: 'Mortgage loan officer', family: 'mortgage', industries: ["mortgage","loan officer","lender","lending","refinanc","heloc"], prop: 'house', moods: HUMAN_MOODS, poses: HUMAN_POSES },
    priya: { name: 'Dr. Priya', role: 'Cosmetic dentist (implants, Invisalign)', family: 'dental', industries: ["dental","dentist","implant","invisalign","orthodont"], prop: 'toothbrush', moods: HUMAN_MOODS, poses: HUMAN_POSES },
    frank: { name: 'Frank', role: 'CPA and tax preparer', family: 'finance', industries: ["cpa","accounting","accountant","tax","bookkeep","financial advisor","insurance"], prop: 'calculator', moods: HUMAN_MOODS, poses: HUMAN_POSES },
    maggie: { name: 'Maggie', role: 'Runs a care home and a daycare', family: 'care', industries: ["assisted living","home health care","child care","senior care"], prop: 'clipboard', retired: true, moods: HUMAN_MOODS, poses: HUMAN_POSES },
    marco: { name: 'Chef Marco', role: 'Owns a busy restaurant', family: 'food', industries: ["restaurant","catering","bakery","cafe","food truck"], prop: 'pan', retired: true, moods: HUMAN_MOODS, poses: HUMAN_POSES },
    ray: { name: 'Ray', role: 'Runs a trucking and repair shop', family: 'industry', industries: ["trucking","manufacturer","auto repair","car dealership","towing","warehouse"], prop: 'wrench', retired: true, moods: HUMAN_MOODS, poses: HUMAN_POSES },
    walter: { name: 'Walter', role: 'Funeral director (always a calm, respectful tone)', family: 'funeral', industries: ["funeral home","cremation","cemetery"], prop: 'lily', retired: true, moods: HUMAN_MOODS, poses: HUMAN_POSES },
    q: { name: 'Q', role: 'The Quasar assistant', moods: ['happy', 'focused', 'proud', 'cool'], poses: ['idle', 'wave', 'point', 'cheer'] },
    ringo: { name: 'Ringo', role: 'The phone', moods: ['calm', 'ringing', 'happy', 'sad', 'ko', 'love', 'sleep'], poses: ['idle', 'wave', 'cheer'] },
};

/** The owner who fits a business type (free text), Dave when nothing matches. */
export function ownerFor(industry = '') { const x = String(industry).toLowerCase(); return Object.keys(CAST).find((id) => !CAST[id].retired && (CAST[id].industries || []).some((w) => x.includes(w))) || 'dave'; }

const INK = '#1d2b53';
const SKIN = '#F4C7A1', SKIN_D = '#e3a982', HAIR = '#5b3a29';
const FONT = 'Fredoka, Nunito, system-ui, sans-serif';

export const THEMES = {
    light: { name: 'Dessin animé clair', ink: INK, text: INK, sub: '#46557f', accent: '#EF476F', chip: '#ffffff', chipText: INK, font: FONT },
    gold: { name: 'Dessin animé noir et or', ink: INK, text: '#ffffff', sub: '#cbd5e1', accent: '#dfa53a', chip: '#dfa53a', chipText: '#0d0f12', font: FONT },
};

const blinkAt = (t, seed) => ((t + seed) % 3.3) < .11;
const mouthOpen = (t) => .25 + .75 * Math.abs(Math.sin(t * 17)) * (.6 + .4 * Math.sin(t * 5.3));

function stroke(ctx, w, c = INK) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); }
function fill(ctx, c) { ctx.fillStyle = c; ctx.fill(); }
function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function shadow(ctx, rx, op = .18) { ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, rx, rx * .18, 0, 0, Math.PI * 2); ctx.fillStyle = `rgba(13,15,18,${op})`; ctx.fill(); ctx.restore(); }
function heart(ctx, x, y, r, c = '#EF476F') {
    ctx.beginPath(); ctx.moveTo(x, y + r * .9);
    ctx.bezierCurveTo(x - r * 1.4, y, x - r * .9, y - r * 1.1, x, y - r * .35);
    ctx.bezierCurveTo(x + r * .9, y - r * 1.1, x + r * 1.4, y, x, y + r * .9);
    fill(ctx, c); stroke(ctx, 3);
}
function star(ctx, x, y, r, c = '#FFD166', rot = 0) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); fill(ctx, c); stroke(ctx, 3);
}
function zzz(ctx, x, y, t) {
    ctx.save(); ctx.font = `700 30px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
        const k = ((t * .6) + i / 3) % 1;
        ctx.globalAlpha = Math.sin(k * Math.PI); ctx.fillStyle = INK; ctx.strokeStyle = '#fff'; ctx.lineWidth = 6;
        const px = x + k * 40 + Math.sin(k * 6) * 6, py = y - k * 70, s = .6 + k * .6;
        ctx.save(); ctx.translate(px, py); ctx.scale(s, s); ctx.strokeText('z', 0, 0); ctx.fillText('z', 0, 0); ctx.restore();
    }
    ctx.restore();
}
function shades(ctx, y, dx, w = 38, h = 24) {
    for (const s of [-1, 1]) { rrect(ctx, s * dx - w / 2, y - h / 2, w, h, 9); fill(ctx, '#0b0c0e'); stroke(ctx, 4); }
    ctx.beginPath(); ctx.moveTo(-dx + w / 2, y - 4); ctx.lineTo(dx - w / 2, y - 4); stroke(ctx, 5);
    ctx.save(); ctx.globalAlpha = .55; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * dx - w / 2 + 8, y - 4); ctx.lineTo(s * dx - w / 2 + 16, y - h / 2 + 5); stroke(ctx, 3, '#fff'); } ctx.restore();
}

// one arm: thick sleeve line + round hand
function arm(ctx, sx, sy, ex, ey, sleeve, hand, w = 20) {
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); stroke(ctx, w + 10); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); stroke(ctx, w, sleeve);
    circle(ctx, ex, ey, w * .62); fill(ctx, hand); stroke(ctx, 5);
}

// where the hands go for a pose; s = side (-1 left, 1 right), sh = shoulder
function handFor(pose, s, sh, t, reach) {
    const [sx, sy] = sh;
    if (pose === 'wave' && s === 1) return [sx + 38 + Math.sin(t * 9) * 14, sy - reach * .95];
    if (pose === 'panic') return [sx * .55 + Math.sin(t * 14 + s) * 4, sy - reach * 1.02];
    if (pose === 'point' && s === 1) return [sx + reach * 1.05, sy - 8];
    if (pose === 'cheer') return [sx + s * 30, sy - reach * .92 - Math.abs(Math.sin(t * 5)) * 8];
    if (pose === 'phone' && s === 1) return [sx - 18, sy - reach * .62];
    if (pose === 'juggle') return [sx + s * 18, sy - reach * (.25 + .3 * Math.max(0, Math.sin(t * 9 + (s === 1 ? Math.PI : 0))))];
    if (pose === 'facepalm' && s === 1) return [sx - 40, sy - reach * 1.15];
    if (pose === 'hold' && s === 1) return [sx + 26, sy - reach * .2];
    return [sx + s * 12, sy + reach * .78 + Math.sin(t * 2 + s) * 2];
}

function brows(ctx, mood, y, dx, len, w = 7) {
    const tilt = { worried: -9, stressed: -12, surprised: 0, shocked: -4, relieved: 3, happy: 2, focused: 6, proud: 2, sad: -9, chill: 5 }[mood] || 0;
    const lift = mood === 'surprised' || mood === 'shocked' ? -12 : 0;
    for (const s of [-1, 1]) {
        // positive tilt = inner end lower (focused), negative = inner end raised (worried)
        ctx.beginPath(); ctx.moveTo(s * (dx - len / 2), y + lift + tilt); ctx.lineTo(s * (dx + len / 2), y + lift - tilt * .2);
        stroke(ctx, w);
    }
}

function sweat(ctx, x, y, t) {
    const k = (t * 1.4) % 1, yy = y + k * 26;
    ctx.save(); ctx.globalAlpha = 1 - k * .7;
    ctx.beginPath(); ctx.moveTo(x, yy - 14); ctx.quadraticCurveTo(x + 10, yy, x, yy + 6); ctx.quadraticCurveTo(x - 10, yy, x, yy - 14); fill(ctx, '#7fd3ff'); stroke(ctx, 3);
    ctx.restore();
}

function closedEyes(ctx, y, dx, r = 10) {
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * dx, y - 2, r, Math.PI * .15, Math.PI * .85); stroke(ctx, 5); }
}

// ---------- humans: one drawing, one look per industry family ----------
export const LOOKS = {
    dave: { skin: SKIN, hair: HAIR, hairStyle: 'short', hat: 'cap', hatColor: '#FF8C42', facial: 'mustache', outfit: 'work', top: '#118AB2', w: 116 },
    priya: { skin: '#B8794E', hair: '#1b1210', hairStyle: 'bun', outfit: 'coat', top: '#ffffff', inner: '#06D6A0', stethoscope: true, lashes: true, w: 108 },
    maggie: { skin: '#E8B58F', hair: '#c3c6cf', hairStyle: 'curly', glasses: true, outfit: 'cardigan', top: '#7B5CD6', inner: '#ffffff', lashes: true, w: 112 },
    marco: { skin: '#E9B48A', hair: '#2b1d16', hairStyle: 'short', hat: 'chef', facial: 'handlebar', outfit: 'chef', top: '#ffffff', scarf: '#E63946', w: 132 },
    linda: { skin: '#7a4a2e', hair: '#1b1210', hairStyle: 'bob', outfit: 'suit', top: '#2f3e6e', inner: '#ffffff', lashes: true, earrings: '#FFD166', w: 104 },
    ray: { skin: '#F2C29B', hair: '#c4622d', hairStyle: 'short', hat: 'hardhat', hatColor: '#FFD166', facial: 'beard', outfit: 'vest', top: '#4a5568', vest: '#FF8C42', w: 126 },
    walter: { skin: '#5e3b26', hair: '#d9d9d9', hairStyle: 'side', glasses: true, outfit: 'formal', top: '#222831', inner: '#ffffff', bow: '#7a1f2b', w: 110 },
    nina: { skin: '#F1C6A8', hair: '#E9C46A', hairStyle: 'long', outfit: 'tunic', top: '#F4A7B9', inner: '#ffffff', lashes: true, earrings: '#FFD166', w: 104 },
    tony: { skin: '#D9A47E', hair: '#1b1210', hairStyle: 'side', outfit: 'suit', top: '#1f3b73', inner: '#ffffff', tie: '#E63946', w: 122 },
    marcus: { skin: '#6b4226', hair: '#120c0a', hairStyle: 'short', glasses: true, outfit: 'suit', top: '#4b5563', inner: '#dbeafe', tie: '#118AB2', w: 118 },
    frank: { skin: '#F4C7A1', hair: '#bfc4cc', hairStyle: 'bald', glasses: true, outfit: 'cardigan', top: '#2a9d8f', inner: '#ffffff', w: 126 },
};

function hairBack(ctx, lk, hy) {
    if (lk.hairStyle === 'bob') { rrect(ctx, -68, hy - 50, 136, 104, [60, 60, 26, 26]); fill(ctx, lk.hair); stroke(ctx, 6); }
    if (lk.hairStyle === 'long') { rrect(ctx, -64, hy - 54, 128, 150, [60, 60, 30, 30]); fill(ctx, lk.hair); stroke(ctx, 6); }
}
function hairFront(ctx, lk, hy) {
    const c = lk.hair;
    if (lk.hat === 'cap' || lk.hat === 'hardhat' || lk.hat === 'chef') {
        // only sideburns show under a hat
        for (const s of [-1, 1]) { rrect(ctx, s * 50 - 6, hy - 26, 12, 26, 6); fill(ctx, c); }
        return;
    }
    if (lk.hairStyle === 'curly') {
        for (let i = 0; i < 9; i++) { const a = Math.PI * (1.02 + i * .12); circle(ctx, Math.cos(a) * 54, hy - 4 + Math.sin(a) * 54, 19); fill(ctx, c); stroke(ctx, 4); }
        for (let i = 0; i < 9; i++) { const a = Math.PI * (1.02 + i * .12); circle(ctx, Math.cos(a) * 54, hy - 4 + Math.sin(a) * 54, 15); fill(ctx, c); }
        return;
    }
    if (lk.hairStyle === 'bun') { circle(ctx, 0, hy - 66, 24); fill(ctx, c); stroke(ctx, 5); }
    if (lk.hairStyle === 'bald') {
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 50, hy - 4, 13, 24, s * .2, 0, Math.PI * 2); fill(ctx, c); stroke(ctx, 4); }
        ctx.save(); ctx.globalAlpha = .35; ctx.beginPath(); ctx.ellipse(-18, hy - 38, 14, 7, -.4, 0, Math.PI * 2); fill(ctx, '#fff'); ctx.restore();   // shiny top
        return;
    }
    // cap of hair with a fringe
    ctx.beginPath(); ctx.arc(0, hy - 2, 59, Math.PI * 1.0, Math.PI * 2.0);
    if (lk.hairStyle === 'side') { ctx.quadraticCurveTo(30, hy - 40, -12, hy - 30); ctx.quadraticCurveTo(-40, hy - 26, -59, hy - 2); }
    else if (lk.hairStyle === 'bob' || lk.hairStyle === 'long') { ctx.lineTo(56, hy + 10); ctx.quadraticCurveTo(20, hy - 36, -10, hy - 30); ctx.quadraticCurveTo(-46, hy - 24, -59, hy + 10); }
    else { ctx.quadraticCurveTo(26, hy - 34, 0, hy - 30); ctx.quadraticCurveTo(-30, hy - 34, -59, hy - 2); }
    ctx.closePath(); fill(ctx, c); stroke(ctx, 5);
    if (lk.hairStyle === 'side') { ctx.beginPath(); ctx.moveTo(-22, hy - 58); ctx.lineTo(-14, hy - 32); stroke(ctx, 3, 'rgba(0,0,0,.25)'); }
}
function hat(ctx, lk, hy, t, jump) {
    if (!lk.hat) return;
    ctx.save(); ctx.translate(0, jump); if (jump) ctx.rotate(Math.sin(t * 9) * .08);
    if (lk.hat === 'cap') {
        ctx.beginPath(); ctx.arc(0, hy - 6, 60, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); fill(ctx, lk.hatColor); stroke(ctx, 6);
        ctx.beginPath(); ctx.ellipse(48, hy - 12, 42, 10, -.08, 0, Math.PI * 2); fill(ctx, '#e8702a'); stroke(ctx, 5);
        circle(ctx, 0, hy - 64, 7); fill(ctx, '#e8702a'); stroke(ctx, 4);
    } else if (lk.hat === 'hardhat') {
        ctx.beginPath(); ctx.arc(0, hy - 10, 62, Math.PI, Math.PI * 2); ctx.closePath(); fill(ctx, lk.hatColor); stroke(ctx, 6);
        rrect(ctx, -80, hy - 16, 160, 16, 8); fill(ctx, '#f2b705'); stroke(ctx, 5);
        rrect(ctx, -8, hy - 74, 16, 60, 8); fill(ctx, '#f2b705'); stroke(ctx, 4);
    } else if (lk.hat === 'chef') {
        rrect(ctx, -52, hy - 64, 104, 40, 8); fill(ctx, '#fff'); stroke(ctx, 6);
        ctx.beginPath(); for (const [x, y, r] of [[-34, -96, 30], [0, -112, 36], [34, -96, 30]]) { ctx.moveTo(x + r, hy + y); ctx.arc(x, hy + y, r, 0, Math.PI * 2); }
        fill(ctx, '#fff'); stroke(ctx, 6);
        ctx.beginPath(); for (const [x, y, r] of [[-34, -96, 26], [0, -112, 32], [34, -96, 26]]) { ctx.moveTo(x + r, hy + y); ctx.arc(x, hy + y, r, 0, Math.PI * 2); } fill(ctx, '#fff');
        rrect(ctx, -48, hy - 76, 96, 20, 6); fill(ctx, '#fff');
    }
    ctx.restore();
}
function outfit(ctx, lk) {
    const w = lk.w, x = -w / 2;
    rrect(ctx, x, -196, w, 132, 52); fill(ctx, lk.top); stroke(ctx, 6);
    const v = (c, depth = 56) => { ctx.beginPath(); ctx.moveTo(-20, -194); ctx.lineTo(0, -194 + depth); ctx.lineTo(20, -194); ctx.closePath(); fill(ctx, c); stroke(ctx, 4); };
    if (lk.outfit === 'work') {
        ctx.beginPath(); ctx.moveTo(x + 6, -96); ctx.lineTo(-x - 6, -96); stroke(ctx, 8, '#0b6d8c');
        rrect(ctx, 14, -160, 26, 26, 6); fill(ctx, '#0e7ea3'); stroke(ctx, 4);
        ctx.beginPath(); ctx.moveTo(22, -166); ctx.lineTo(22, -150); stroke(ctx, 4, '#FFD166');
    } else if (lk.outfit === 'coat') {
        v(lk.inner, 60);
        ctx.beginPath(); ctx.moveTo(0, -134); ctx.lineTo(0, -70); stroke(ctx, 4);
        rrect(ctx, -40, -124, 24, 22, 5); stroke(ctx, 4);
        ctx.beginPath(); ctx.moveTo(-30, -130); ctx.lineTo(-30, -116); stroke(ctx, 4, '#118AB2');
        if (lk.stethoscope) { ctx.beginPath(); ctx.moveTo(-22, -192); ctx.quadraticCurveTo(-30, -130, 8, -128); stroke(ctx, 5, '#5b6a99'); circle(ctx, 10, -128, 8); fill(ctx, '#aab4c8'); stroke(ctx, 4); }
    } else if (lk.outfit === 'chef') {
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { circle(ctx, s * 18, -160 + i * 26, 5); fill(ctx, '#d0d6e2'); stroke(ctx, 3); }
        ctx.beginPath(); ctx.moveTo(-30, -196); ctx.lineTo(0, -168); ctx.lineTo(30, -196); ctx.closePath(); fill(ctx, lk.scarf); stroke(ctx, 4);
    } else if (lk.outfit === 'suit') {
        v(lk.inner, 66);
        if (lk.tie) {
            rrect(ctx, -7, -194, 14, 12, 4); fill(ctx, lk.tie); stroke(ctx, 3);
            ctx.beginPath(); ctx.moveTo(-6, -183); ctx.lineTo(6, -183); ctx.lineTo(9, -146); ctx.lineTo(0, -136); ctx.lineTo(-9, -146); ctx.closePath(); fill(ctx, lk.tie); stroke(ctx, 3);
        }
        ctx.beginPath(); ctx.moveTo(-20, -194); ctx.lineTo(-6, -150); ctx.moveTo(20, -194); ctx.lineTo(6, -150); stroke(ctx, 4);
        circle(ctx, 0, -110, 5); fill(ctx, '#FFD166'); stroke(ctx, 3);
    } else if (lk.outfit === 'vest') {
        for (const s of [-1, 1]) { ctx.save(); ctx.beginPath(); ctx.roundRect(x, -196, w, 132, 52); ctx.clip(); ctx.fillStyle = lk.vest; ctx.fillRect(s === -1 ? x : 12, -200, w / 2 - 12, 140); ctx.fillStyle = '#e8edf5'; ctx.fillRect(s === -1 ? x : 12, -150, w / 2 - 12, 10); ctx.fillRect(s === -1 ? x : 12, -118, w / 2 - 12, 10); ctx.restore(); }
        ctx.beginPath(); ctx.roundRect(x, -196, w, 132, 52); stroke(ctx, 6);
    } else if (lk.outfit === 'tunic') {
        ctx.beginPath(); ctx.moveTo(-18, -194); ctx.quadraticCurveTo(0, -172, 18, -194); stroke(ctx, 4);
        ctx.beginPath(); ctx.moveTo(14, -186); ctx.lineTo(30, -70); stroke(ctx, 4, '#ffffff');
        for (let i = 0; i < 3; i++) { circle(ctx, 20 + i * 4, -160 + i * 30, 4); fill(ctx, '#ffffff'); stroke(ctx, 2); }
        rrect(ctx, -42, -150, 30, 16, 5); fill(ctx, '#ffffff'); stroke(ctx, 3);
        ctx.beginPath(); ctx.moveTo(-36, -142); ctx.lineTo(-18, -142); stroke(ctx, 3, '#EF476F');
    } else if (lk.outfit === 'cardigan') {
        v(lk.inner, 50);
        ctx.beginPath(); ctx.moveTo(0, -144); ctx.lineTo(0, -66); stroke(ctx, 4);
        for (let i = 0; i < 3; i++) { circle(ctx, 8, -130 + i * 22, 4); fill(ctx, '#FFD166'); stroke(ctx, 2); }
    } else if (lk.outfit === 'formal') {
        v(lk.inner, 52);
        ctx.beginPath(); ctx.moveTo(-14, -186); ctx.lineTo(14, -174); ctx.lineTo(14, -186); ctx.lineTo(-14, -174); ctx.closePath(); fill(ctx, lk.bow); stroke(ctx, 3);
        ctx.beginPath(); ctx.moveTo(-36, -156); ctx.lineTo(-22, -156); ctx.lineTo(-29, -146); ctx.closePath(); fill(ctx, '#fff');
    }
}
function facialHair(ctx, lk, hy, mood) {
    if (lk.facial === 'beard') {
        ctx.beginPath(); ctx.moveTo(-56, hy + 2); ctx.quadraticCurveTo(-58, hy + 76, 0, hy + 80); ctx.quadraticCurveTo(58, hy + 76, 56, hy + 2);
        ctx.quadraticCurveTo(40, hy + 30, 0, hy + 30); ctx.quadraticCurveTo(-40, hy + 30, -56, hy + 2); fill(ctx, lk.hair); stroke(ctx, 5);
    }
}
function mustache(ctx, lk, hy, mood) {
    if (lk.facial !== 'mustache' && lk.facial !== 'handlebar' && lk.facial !== 'beard') return;
    const mu = mood === 'shocked' ? -10 : mood === 'chill' ? -2 : 0;
    if (lk.facial === 'handlebar') {
        ctx.beginPath(); ctx.moveTo(0, hy + 27);
        for (const s of [-1, 1]) { ctx.moveTo(0, hy + 27); ctx.bezierCurveTo(s * 20, hy + 20, s * 34, hy + 34 + mu, s * 46, hy + 18 + mu * 2); ctx.bezierCurveTo(s * 50, hy + 10 + mu * 2, s * 40, hy + 8 + mu, s * 40, hy + 18 + mu); ctx.bezierCurveTo(s * 30, hy + 30, s * 14, hy + 34, 0, hy + 32); }
        fill(ctx, lk.hair); stroke(ctx, 4); return;
    }
    ctx.beginPath(); ctx.moveTo(0, hy + 26 + mu * .3);
    ctx.bezierCurveTo(-14, hy + 20, -34, hy + 24 + mu, -38, hy + 38 + mu * 2.2); ctx.bezierCurveTo(-26, hy + 34 + mu, -12, hy + 36, 0, hy + 31);
    ctx.bezierCurveTo(12, hy + 36, 26, hy + 34 + mu, 38, hy + 38 + mu * 2.2); ctx.bezierCurveTo(34, hy + 24 + mu, 14, hy + 20, 0, hy + 26 + mu * .3);
    fill(ctx, lk.hair); stroke(ctx, 4);
}

function human(ctx, o, lk) {
    const { t, mood = 'happy', pose = 'idle', talk } = o;
    const shake = (mood === 'stressed' || pose === 'panic') ? Math.sin(t * 30) * 2.5 : mood === 'shocked' ? Math.sin(t * 45) * 1.5 : 0;
    const bob = mood === 'chill' || mood === 'sleep' ? Math.sin(t * 1.4) * 2 : Math.sin(t * 3) * 3 + ((mood === 'relieved' || mood === 'happy') && pose === 'cheer' ? -Math.abs(Math.sin(t * 5)) * 6 : 0);
    shadow(ctx, 70);
    ctx.translate(shake, 0);
    const shoes = lk.outfit === 'formal' || lk.outfit === 'suit' ? '#111' : '#2b1d16';
    for (const lx of [-26, 6]) { rrect(ctx, lx, -78, 20, 74, 10); fill(ctx, lk.outfit === 'coat' ? '#46557f' : lk.outfit === 'chef' ? '#33415c' : lk.outfit === 'formal' ? '#222831' : '#33415c'); stroke(ctx, 5); ctx.beginPath(); ctx.ellipse(lx + 12, -4, 19, 9, 0, 0, Math.PI * 2); fill(ctx, shoes); stroke(ctx, 4); }
    ctx.translate(0, bob);
    const sleeve = lk.top;
    const half = lk.w / 2 - 12, L = [-half, -168], R = [half, -168];
    outfit(ctx, lk);
    const hl = handFor(pose, -1, L, t, 70), hr = handFor(pose, 1, R, t, 70);
    arm(ctx, L[0], L[1], hl[0], hl[1], sleeve, lk.skin, 20);
    if (pose === 'phone') { ctx.save(); ctx.translate(hr[0] + 6, hr[1] - 10); ctx.rotate(-.2); rrect(ctx, -12, -26, 24, 44, 6); fill(ctx, INK); ctx.restore(); }
    if (pose === 'hold' && o.hold) drawProp(ctx, o.hold, { x: hr[0] + 4, y: hr[1] + 10, scale: .8, t });
    const facepalm = pose === 'facepalm';
    if (!facepalm) arm(ctx, R[0], R[1], hr[0], hr[1], sleeve, lk.skin, 20);
    const hy = -252, skinD = 'rgba(120,60,30,.18)';
    hairBack(ctx, lk, hy);
    circle(ctx, 0, hy, 58); fill(ctx, lk.skin); stroke(ctx, 6);
    for (const s of [-1, 1]) { circle(ctx, s * 58, hy + 6, 12); fill(ctx, lk.skin); stroke(ctx, 5); if (lk.earrings) { circle(ctx, s * 60, hy + 22, 5); fill(ctx, lk.earrings); stroke(ctx, 2); } }
    circle(ctx, 0, hy, 52.5); fill(ctx, lk.skin);
    hairFront(ctx, lk, hy);
    hat(ctx, lk, hy, t, mood === 'shocked' ? -18 - Math.abs(Math.sin(t * 9)) * 14 : 0);
    facialHair(ctx, lk, hy, mood);
    const ey = hy + 2, blink = blinkAt(t, (lk.w % 7) * .4);
    if (mood === 'chill') shades(ctx, ey, 22);
    else if (mood === 'sleep') closedEyes(ctx, ey, 22);
    else for (const s of [-1, 1]) {
        const big = mood === 'surprised' || mood === 'stressed', huge = mood === 'shocked';
        if (blink && !huge) { ctx.beginPath(); ctx.moveTo(s * 22 - 9, ey); ctx.lineTo(s * 22 + 9, ey); stroke(ctx, 5); continue; }
        const rx = huge ? 17 : big ? 13 : 11, ry = huge ? 21 : big ? 15 : 12;
        ctx.beginPath(); ctx.ellipse(s * 23, ey - (huge ? 4 : 0), rx, ry, 0, 0, Math.PI * 2); fill(ctx, '#fff'); stroke(ctx, 4);
        circle(ctx, s * 23 + (pose === 'point' ? 3 : 0), ey + 1 - (huge ? 4 : 0), huge ? 4 : big ? 5 : 6); fill(ctx, INK);
        if (lk.lashes) { ctx.beginPath(); ctx.moveTo(s * 23 + s * rx * .7, ey - ry * .7); ctx.lineTo(s * 23 + s * (rx + 6), ey - ry - 4); stroke(ctx, 4); }
    }
    if (lk.glasses && mood !== 'chill') { for (const s of [-1, 1]) { circle(ctx, s * 23, ey, 18); stroke(ctx, 4); } ctx.beginPath(); ctx.moveTo(-5, ey - 2); ctx.lineTo(5, ey - 2); stroke(ctx, 4); }
    if (mood !== 'chill' && mood !== 'sleep') brows(ctx, mood, hy - 20 - (lk.glasses ? 4 : 0), 22, 22, lk.lashes ? 6 : 8);
    circle(ctx, 0, hy + 20, 9); fill(ctx, skinD); stroke(ctx, 4);
    const my = hy + 40;
    if (mood === 'shocked') { ctx.beginPath(); ctx.ellipse(0, my + 14, 13, 26 + Math.sin(t * 9) * 3, 0, 0, Math.PI * 2); fill(ctx, '#7a2236'); stroke(ctx, 4); }
    else if (talk) { ctx.beginPath(); ctx.ellipse(0, my, 12, 3 + 10 * mouthOpen(t), 0, 0, Math.PI * 2); fill(ctx, '#7a2236'); stroke(ctx, 4); }
    else if (mood === 'surprised' || mood === 'stressed') { ctx.beginPath(); ctx.ellipse(0, my + 2, 9, 11, 0, 0, Math.PI * 2); fill(ctx, '#7a2236'); stroke(ctx, 4); }
    else if (mood === 'worried') { ctx.beginPath(); ctx.moveTo(-14, my + 6); ctx.quadraticCurveTo(-7, my - 2, 0, my + 4); ctx.quadraticCurveTo(7, my + 10, 14, my + 2); stroke(ctx, 5); }
    else if (mood === 'chill') { ctx.beginPath(); ctx.moveTo(-14, my + 2); ctx.quadraticCurveTo(4, my + 12, 18, my - 4); stroke(ctx, 5); }
    else if (mood === 'sleep') { ctx.beginPath(); ctx.ellipse(0, my + 2, 6, 4 + Math.sin(t * 2) * 2, 0, 0, Math.PI * 2); fill(ctx, '#7a2236'); }
    else { ctx.beginPath(); ctx.moveTo(-18, my); ctx.quadraticCurveTo(0, my + 18, 18, my); stroke(ctx, 5); }
    mustache(ctx, lk, hy, mood);
    ctx.save(); ctx.globalAlpha = .5; for (const s of [-1, 1]) { circle(ctx, s * 38, hy + 22, 8); fill(ctx, '#ff8fa3'); } ctx.restore();
    if (facepalm) arm(ctx, R[0], R[1], hr[0], hr[1], sleeve, lk.skin, 20);
    if (mood === 'stressed' || mood === 'worried') sweat(ctx, 50, hy - 30, t);
    if (mood === 'sleep') zzz(ctx, 50, hy - 60, t);
}

function qbot(ctx, o) {
    const { t, mood = 'happy', pose = 'idle', talk } = o;
    const hover = Math.sin(t * 2.6) * 9;
    shadow(ctx, 48 - hover * .8, .14);
    ctx.translate(0, -30 + hover);
    // hero cape, flapping behind
    if (o.cape) {
        const f = Math.sin(t * 12) * 10;
        ctx.beginPath(); ctx.moveTo(-34, -96); ctx.quadraticCurveTo(-70, -40 + f, -96 - f, 6 + f * .5); ctx.lineTo(-30 + f * .3, 0); ctx.quadraticCurveTo(10, -10 - f * .4, 34, -96); ctx.closePath();
        fill(ctx, '#E63946'); stroke(ctx, 5);
    }
    const g = ctx.createRadialGradient(0, -6, 2, 0, -6, 34); g.addColorStop(0, 'rgba(79,240,255,.9)'); g.addColorStop(1, 'rgba(79,240,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -6, 26, 16 + Math.sin(t * 20) * 3, 0, 0, Math.PI * 2); ctx.fill();
    rrect(ctx, -40, -100, 80, 82, 30); fill(ctx, '#FFB703'); stroke(ctx, 6);
    rrect(ctx, -26, -78, 52, 30, 12); fill(ctx, INK);
    ctx.font = `900 24px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#FFD166'; ctx.fillText('Q', 0, -62);
    const L = [-38, -80], R = [38, -80];
    const hl = handFor(pose, -1, L, t, 48), hr = handFor(pose, 1, R, t, 48);
    arm(ctx, L[0], L[1], hl[0], hl[1], '#e09a00', '#FFD166', 11);
    arm(ctx, R[0], R[1], hr[0], hr[1], '#e09a00', '#FFD166', 11);
    ctx.beginPath(); ctx.moveTo(0, -212); ctx.lineTo(0, -246); stroke(ctx, 6);
    const pulse = .6 + .4 * Math.sin(t * 6);
    const ag = ctx.createRadialGradient(0, -252, 2, 0, -252, 26); ag.addColorStop(0, `rgba(79,240,255,${pulse})`); ag.addColorStop(1, 'rgba(79,240,255,0)');
    ctx.fillStyle = ag; circle(ctx, 0, -252, 26); ctx.fill();
    circle(ctx, 0, -252, 11); fill(ctx, '#4ff0ff'); stroke(ctx, 5);
    for (const s of [-1, 1]) { rrect(ctx, s * 72 - 10, -176, 20, 40, 9); fill(ctx, '#e09a00'); stroke(ctx, 5); }
    rrect(ctx, -70, -214, 140, 112, 38); fill(ctx, '#FFB703'); stroke(ctx, 6);
    rrect(ctx, -54, -200, 108, 80, 26); fill(ctx, INK);
    ctx.save(); ctx.globalAlpha = .18; rrect(ctx, -46, -194, 40, 12, 6); fill(ctx, '#fff'); ctx.restore();
    const ey = -166, blink = blinkAt(t, 1.9);
    ctx.save(); ctx.shadowColor = '#4ff0ff'; ctx.shadowBlur = 14;
    if (mood !== 'cool') for (const s of [-1, 1]) {
        if (blink) { ctx.beginPath(); ctx.moveTo(s * 22 - 9, ey); ctx.lineTo(s * 22 + 9, ey); stroke(ctx, 6, '#4ff0ff'); continue; }
        if (mood === 'proud' || (mood === 'happy' && pose === 'cheer')) { ctx.beginPath(); ctx.arc(s * 22, ey + 6, 11, Math.PI * 1.15, Math.PI * 1.85); stroke(ctx, 7, '#4ff0ff'); continue; }
        const h = mood === 'focused' ? 12 : 24;
        rrect(ctx, s * 22 - 8, ey - h / 2, 16, h, 8); fill(ctx, '#4ff0ff');
    }
    const my = -140;
    if (talk) { rrect(ctx, -14, my - 3, 28, 4 + 10 * mouthOpen(t), 5); fill(ctx, '#4ff0ff'); }
    else if (mood === 'cool') { ctx.beginPath(); ctx.moveTo(-12, my - 4); ctx.quadraticCurveTo(4, my + 4, 16, my - 10); stroke(ctx, 5, '#4ff0ff'); }
    else { ctx.beginPath(); ctx.arc(0, my - 6, 12, Math.PI * .2, Math.PI * .8); stroke(ctx, 5, '#4ff0ff'); }
    ctx.restore();
    if (mood === 'cool') shades(ctx, ey, 24, 42, 26);
}

function ringo(ctx, o) {
    const { t, mood = 'calm', pose = 'idle', talk, count = 3 } = o;
    const ring = mood === 'ringing', ko = mood === 'ko', sleep = mood === 'sleep';
    const shake = ring ? Math.sin(t * 55) * 5 : 0, hop = ring ? -Math.abs(Math.sin(t * 11)) * 8 : (ko || sleep) ? 0 : Math.sin(t * 3) * 2;
    shadow(ctx, 52);
    for (const lx of [-20, 20]) { ctx.beginPath(); ctx.moveTo(lx, -40); ctx.lineTo(lx, -6); stroke(ctx, 10); ctx.beginPath(); ctx.ellipse(lx + 5, -4, 13, 7, 0, 0, Math.PI * 2); fill(ctx, INK); }
    ctx.translate(shake, hop);
    const L = [-50, -130], R = [50, -130];
    const hl = ring ? [-82, -180 + Math.sin(t * 30) * 8] : ko ? [-84, -112] : handFor(pose, -1, L, t, 44);
    const hr = ring ? [82, -180 + Math.cos(t * 30) * 8] : ko ? [84, -112] : handFor(pose, 1, R, t, 44);
    arm(ctx, L[0], L[1], hl[0], hl[1], INK, '#fff', 9);
    arm(ctx, R[0], R[1], hr[0], hr[1], INK, '#fff', 9);
    rrect(ctx, -54, -244, 108, 206, 26); fill(ctx, INK); stroke(ctx, 6);
    rrect(ctx, -43, -228, 86, 170, 16); fill(ctx, ring ? '#FFE3EA' : ko ? '#e8e8f0' : mood === 'love' ? '#FFE3EA' : sleep ? '#b9c3e6' : '#CFF4FF');
    rrect(ctx, -14, -238, 28, 6, 3); fill(ctx, '#5b6a99');
    const ey = -170, blink = blinkAt(t, 2.6) && !ring;
    if (ko) for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 18 - 9, ey - 9); ctx.lineTo(s * 18 + 9, ey + 9); ctx.moveTo(s * 18 + 9, ey - 9); ctx.lineTo(s * 18 - 9, ey + 9); stroke(ctx, 5); }
    else if (mood === 'love') for (const s of [-1, 1]) heart(ctx, s * 18, ey, 13 * (1 + .12 * Math.sin(t * 10)));
    else if (sleep) closedEyes(ctx, ey, 18, 8);
    else for (const s of [-1, 1]) {
        if (blink) { ctx.beginPath(); ctx.moveTo(s * 18 - 7, ey); ctx.lineTo(s * 18 + 7, ey); stroke(ctx, 5); continue; }
        ctx.beginPath(); ctx.ellipse(s * 18, ey, ring ? 11 : 9, ring ? 13 : 10, 0, 0, Math.PI * 2); fill(ctx, '#fff'); stroke(ctx, 4);
        circle(ctx, s * 18, ey + 1, ring ? 4 : 5); fill(ctx, INK);
    }
    if (!ko && !sleep && mood !== 'love') brows(ctx, ring ? 'stressed' : mood, ey - 20, 18, 16, 5);
    const my = ey + 34;
    if (ko) { ctx.beginPath(); ctx.moveTo(-14, my); ctx.lineTo(14, my); stroke(ctx, 5); ctx.beginPath(); ctx.ellipse(8, my + 9, 7, 10, 0, 0, Math.PI); fill(ctx, '#ff8fa3'); stroke(ctx, 3); }
    else if (sleep) { ctx.beginPath(); ctx.ellipse(0, my, 5, 3 + Math.sin(t * 2) * 1.5, 0, 0, Math.PI * 2); fill(ctx, '#7a2236'); }
    else if (talk || ring) { ctx.beginPath(); ctx.ellipse(0, my, 10, 4 + (ring ? 9 : 8 * mouthOpen(t)), 0, 0, Math.PI * 2); fill(ctx, '#7a2236'); stroke(ctx, 4); }
    else if (mood === 'sad') { ctx.beginPath(); ctx.moveTo(-14, my + 6); ctx.quadraticCurveTo(0, my - 8, 14, my + 6); stroke(ctx, 5); }
    else { ctx.beginPath(); ctx.moveTo(-15, my - 2); ctx.quadraticCurveTo(0, my + 13, 15, my - 2); stroke(ctx, 5); }
    ctx.save(); ctx.globalAlpha = .5; for (const s of [-1, 1]) { circle(ctx, s * 30, ey + 22, 6); fill(ctx, '#ff8fa3'); } ctx.restore();
    if (ring || ko) {
        if (ring) for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.arc(s * 40, -150, 40 + i * 16 + (t * 60 % 8), s === 1 ? -.5 : Math.PI - .5, s === 1 ? .5 : Math.PI + .5); stroke(ctx, 5, '#EF476F'); }
        const label = count >= 99 ? '99+' : String(count), k = ring ? 1 + .12 * Math.sin(t * 12) : 1;
        ctx.save(); ctx.translate(50, -242); ctx.scale(k, k);
        ctx.font = `700 22px ${FONT}`; const bw = Math.max(40, ctx.measureText(label).width + 20);
        rrect(ctx, -bw / 2, -20, bw, 40, 20); fill(ctx, '#E63946'); stroke(ctx, 4, '#fff');
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(label, 0, 1); ctx.restore();
    }
    if (ko) for (let i = 0; i < 3; i++) { const a = t * 4 + i * 2.1; star(ctx, Math.cos(a) * 46, -262 + Math.sin(a) * 12, 11, '#FFD166', a); }
    if (mood === 'love') for (let i = 0; i < 3; i++) { const k = (t * .7 + i / 3) % 1; ctx.save(); ctx.globalAlpha = Math.sin(k * Math.PI); heart(ctx, -30 + i * 30 + Math.sin(k * 8) * 8, -250 - k * 80, 9); ctx.restore(); }
    if (sleep) zzz(ctx, 40, -250, t);
}

const DRAW = { q: qbot, ringo };
for (const id of Object.keys(LOOKS)) DRAW[id] = (ctx, o) => human(ctx, o, LOOKS[id]);

export function drawCharacter(ctx, id, o = {}) {
    const fn = DRAW[id]; if (!fn) return;
    ctx.save();
    ctx.translate(o.x || 0, o.y || 0);
    if (o.rot) ctx.rotate(o.rot);
    const s = o.scale || 1, sq = o.squash || 1;
    ctx.scale((o.flip ? -s : s) / Math.sqrt(sq), s * sq);
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    fn(ctx, { t: 0, ...o });
    ctx.restore();
}

// ---------- props ----------
const PROPS = {
    toothbrush(ctx) {
        ctx.save(); ctx.rotate(-.35);
        rrect(ctx, -8, -110, 16, 110, 8); fill(ctx, '#06D6A0'); stroke(ctx, 5);
        rrect(ctx, -12, -150, 24, 44, 8); fill(ctx, '#fff'); stroke(ctx, 5);
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-12, -144 + i * 10); ctx.lineTo(-24, -144 + i * 10); stroke(ctx, 5, '#7fd3ff'); }
        ctx.restore();
    },
    clipboard(ctx) {
        rrect(ctx, -40, -110, 80, 108, 10); fill(ctx, '#c68e4e'); stroke(ctx, 5);
        rrect(ctx, -30, -96, 60, 86, 6); fill(ctx, '#fff');
        rrect(ctx, -16, -118, 32, 16, 5); fill(ctx, '#aab4c8'); stroke(ctx, 4);
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-20, -80 + i * 18); ctx.lineTo(20, -80 + i * 18); stroke(ctx, 4, '#c3c6cf'); }
    },
    pan(ctx, { t }) {
        ctx.save(); ctx.rotate(-.25);
        rrect(ctx, 40, -34, 70, 16, 8); fill(ctx, INK);
        ctx.beginPath(); ctx.ellipse(0, -26, 48, 18, 0, 0, Math.PI * 2); fill(ctx, '#33415c'); stroke(ctx, 5);
        ctx.beginPath(); ctx.ellipse(0, -30, 30, 9, 0, 0, Math.PI * 2); fill(ctx, '#FFD166');
        circle(ctx, 0, -32, 7); fill(ctx, '#FF8C42');
        for (let i = 0; i < 2; i++) { const k = (t * .9 + i / 2) % 1; ctx.save(); ctx.globalAlpha = Math.sin(k * Math.PI) * .8; ctx.beginPath(); const x = -12 + i * 24; ctx.moveTo(x, -44 - k * 10); ctx.bezierCurveTo(x - 8, -54 - k * 20, x + 8, -64 - k * 20, x, -76 - k * 20); stroke(ctx, 5, '#fff'); ctx.restore(); }
        ctx.restore();
    },
    briefcase(ctx) {
        rrect(ctx, -16, -86, 32, 20, 8); stroke(ctx, 6);
        rrect(ctx, -50, -72, 100, 70, 12); fill(ctx, '#7a4a2e'); stroke(ctx, 5);
        ctx.beginPath(); ctx.moveTo(-50, -48); ctx.lineTo(50, -48); stroke(ctx, 4);
        rrect(ctx, -8, -54, 16, 14, 3); fill(ctx, '#FFD166'); stroke(ctx, 3);
    },
    lily(ctx) {
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(8, -50, 0, -100); stroke(ctx, 6, '#06A77D');
        ctx.beginPath(); ctx.ellipse(14, -50, 16, 7, -.6, 0, Math.PI * 2); fill(ctx, '#7ED957'); stroke(ctx, 3);
        for (let i = 0; i < 5; i++) { ctx.save(); ctx.translate(0, -110); ctx.rotate(i * Math.PI * 2 / 5); ctx.beginPath(); ctx.ellipse(0, -16, 9, 18, 0, 0, Math.PI * 2); fill(ctx, '#ffffff'); stroke(ctx, 3); ctx.restore(); }
        circle(ctx, 0, -110, 6); fill(ctx, '#FFD166');
    },
    serum(ctx) {
        rrect(ctx, -26, -74, 52, 74, 14); fill(ctx, '#FFE3EA'); stroke(ctx, 5);
        rrect(ctx, -18, -52, 36, 26, 5); fill(ctx, '#ffffff'); stroke(ctx, 3);
        ctx.beginPath(); ctx.moveTo(-10, -40); ctx.lineTo(10, -40); stroke(ctx, 3, '#EF476F');
        rrect(ctx, -11, -98, 22, 26, 5); fill(ctx, INK);
        circle(ctx, 0, -106, 13); fill(ctx, '#EF476F'); stroke(ctx, 4);
    },
    sold(ctx) {
        rrect(ctx, -6, -40, 12, 44, 5); fill(ctx, '#8b5a2b'); stroke(ctx, 4);
        rrect(ctx, -66, -110, 132, 74, 12); fill(ctx, '#E63946'); stroke(ctx, 5);
        rrect(ctx, -58, -102, 116, 58, 8); stroke(ctx, 3, '#ffffff');
        ctx.font = `700 38px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff'; ctx.fillText('SOLD', 0, -71);
    },
    house(ctx) {
        rrect(ctx, -44, -66, 88, 66, 8); fill(ctx, '#ffffff'); stroke(ctx, 5);
        ctx.beginPath(); ctx.moveTo(-58, -60); ctx.lineTo(0, -112); ctx.lineTo(58, -60); ctx.closePath(); fill(ctx, '#06D6A0'); stroke(ctx, 5);
        rrect(ctx, -12, -38, 24, 38, 5); fill(ctx, '#118AB2'); stroke(ctx, 4);
        rrect(ctx, 18, -50, 18, 16, 3); fill(ctx, '#CFF4FF'); stroke(ctx, 3);
        circle(ctx, 6, -18, 3); fill(ctx, '#FFD166');
    },
    calculator(ctx) {
        rrect(ctx, -38, -110, 76, 110, 14); fill(ctx, INK); stroke(ctx, 5);
        rrect(ctx, -28, -98, 56, 26, 6); fill(ctx, '#CFF4FF');
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { rrect(ctx, -26 + c * 19, -62 + r * 19, 14, 14, 4); fill(ctx, c === 2 && r === 2 ? '#FF8C42' : '#e8edf5'); }
    },
    mug(ctx, { t }) {
        ctx.beginPath(); ctx.arc(26, -30, 14, -Math.PI / 2, Math.PI / 2); stroke(ctx, 14); ctx.beginPath(); ctx.arc(26, -30, 14, -Math.PI / 2, Math.PI / 2); stroke(ctx, 6, '#EF476F');
        rrect(ctx, -26, -60, 52, 60, 12); fill(ctx, '#EF476F'); stroke(ctx, 5);
        ctx.beginPath(); ctx.ellipse(0, -58, 22, 6, 0, 0, Math.PI * 2); fill(ctx, '#6b3f22');
        for (let i = 0; i < 3; i++) { const k = (t * .8 + i / 3) % 1; ctx.save(); ctx.globalAlpha = Math.sin(k * Math.PI) * .8; ctx.beginPath(); const x = -12 + i * 12; ctx.moveTo(x, -66 - k * 10); ctx.bezierCurveTo(x - 8, -76 - k * 20, x + 8, -86 - k * 20, x, -98 - k * 20); stroke(ctx, 5, '#fff'); ctx.restore(); }
    },
    wrench(ctx) {
        ctx.save(); ctx.rotate(-.6);
        rrect(ctx, -9, -80, 18, 90, 9); fill(ctx, '#aab4c8'); stroke(ctx, 5);
        ctx.beginPath(); ctx.arc(0, -86, 22, Math.PI * .3, Math.PI * 2.7); ctx.lineTo(8, -100); ctx.lineTo(-8, -100); ctx.closePath(); fill(ctx, '#aab4c8'); stroke(ctx, 5);
        rrect(ctx, -7, -110, 14, 18, 3); fill(ctx, '#fff');
        ctx.restore();
    },
    lemonade(ctx) {
        ctx.beginPath(); ctx.moveTo(14, -78); ctx.lineTo(30, -110); stroke(ctx, 6, '#EF476F');
        ctx.beginPath(); ctx.moveTo(-24, -80); ctx.lineTo(24, -80); ctx.lineTo(18, 0); ctx.lineTo(-18, 0); ctx.closePath(); fill(ctx, 'rgba(255,255,255,.75)'); stroke(ctx, 5);
        ctx.beginPath(); ctx.moveTo(-22, -60); ctx.lineTo(22, -60); ctx.lineTo(18, -4); ctx.lineTo(-18, -4); ctx.closePath(); fill(ctx, '#FFD166');
        ctx.beginPath(); ctx.arc(-22, -80, 16, Math.PI * .1, Math.PI * 1.1); fill(ctx, '#7ED957'); stroke(ctx, 4);
    },
    calendar(ctx, { t, k = 0 }) {
        rrect(ctx, -140, -240, 280, 240, 26); fill(ctx, '#fff'); stroke(ctx, 6);
        ctx.save(); ctx.beginPath(); ctx.roundRect(-140, -240, 280, 58, [26, 26, 0, 0]); fill(ctx, '#EF476F'); ctx.restore();
        ctx.beginPath(); ctx.roundRect(-140, -240, 280, 240, 26); stroke(ctx, 6);
        for (const x of [-70, 70]) { rrect(ctx, x - 7, -256, 14, 34, 7); fill(ctx, INK); }
        ctx.font = `700 30px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('THIS WEEK', 0, -210);
        const n = 6, done = Math.floor(k * n + 1e-6);
        for (let i = 0; i < n; i++) {
            const cx = -84 + (i % 3) * 84, cy = -136 + Math.floor(i / 3) * 84;
            rrect(ctx, cx - 34, cy - 30, 68, 60, 14); fill(ctx, '#eef3ff');
            if (i < done) {
                const age = k * n - i, p = Math.min(1, age * 2.5), sc = p < 1 ? p * 1.25 - Math.max(0, p - .8) * 1.25 : 1;
                ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc); circle(ctx, 0, 0, 24); fill(ctx, '#06D6A0'); stroke(ctx, 4);
                ctx.beginPath(); ctx.moveTo(-11, 1); ctx.lineTo(-3, 9); ctx.lineTo(12, -8); stroke(ctx, 6, '#fff'); ctx.restore();
            }
        }
    },
};

export function drawProp(ctx, id, o = {}) {
    const fn = PROPS[id]; if (!fn) return;
    ctx.save(); ctx.translate(o.x || 0, o.y || 0); if (o.rot) ctx.rotate(o.rot); const s = o.scale || 1; ctx.scale(s, s);
    fn(ctx, { t: 0, ...o }); ctx.restore();
}

// ---------- bubbles + effects ----------
export function drawBubble(ctx, o) {
    const { x, y, text, kind = 'speech', tail = 'down', k = 1, scale = 1 } = o;
    if (k <= 0) return;
    const pop = k < 1 ? Math.sin(k * Math.PI * .5) * (1 + .25 * Math.sin(k * Math.PI)) : 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(scale * pop, scale * pop);
    ctx.font = `700 ${kind === 'burst' ? 40 : 32}px ${o.font || FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width;
    if (kind === 'burst') {
        const rx = tw / 2 + 46, ry = 62, n = 14, wob = o.t ? Math.sin(o.t * 20) * 3 : 0;
        ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, r = i % 2 ? .78 : 1.08; ctx.lineTo(Math.cos(a) * rx * r + (i % 2 ? 0 : wob), Math.sin(a) * ry * r); } ctx.closePath();
        fill(ctx, '#FFD166'); stroke(ctx, 6, '#E63946');
        ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.strokeText(text, 0, 2); ctx.fillStyle = '#E63946'; ctx.fillText(text, 0, 2);
    } else {
        const w = tw + 48, h = 70;
        ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 30);
        fill(ctx, '#fff'); stroke(ctx, 5);
        const tx = tail === 'left' ? -w / 2 + 34 : tail === 'right' ? w / 2 - 34 : 0;
        ctx.beginPath(); ctx.moveTo(tx - 14, h / 2 - 3); ctx.lineTo(tx + (tail === 'left' ? -18 : tail === 'right' ? 18 : 0), h / 2 + 26); ctx.lineTo(tx + 14, h / 2 - 3); fill(ctx, '#fff'); stroke(ctx, 5);
        ctx.fillStyle = '#fff'; ctx.fillRect(tx - 11, h / 2 - 8, 22, 6);
        ctx.fillStyle = INK; ctx.fillText(text, 0, 2);
    }
    ctx.restore();
}

// speed lines trailing behind something moving along angle a
export function drawSpeedLines(ctx, x, y, a, t, len = 120, color = '#ffffff') {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI);
    for (let i = 0; i < 5; i++) { const off = (i - 2) * 22, l = len * (.5 + .5 * Math.abs(Math.sin(t * 13 + i))); ctx.beginPath(); ctx.moveTo(60, off); ctx.lineTo(60 + l, off); stroke(ctx, 6, color); }
    ctx.restore();
}

// impact puff when something lands
export function drawImpact(ctx, x, y, k) {
    if (k <= 0 || k >= 1) return;
    ctx.save(); ctx.globalAlpha = 1 - k;
    for (let i = 0; i < 7; i++) { const a = Math.PI + i * Math.PI / 6, r = 40 + k * 90; circle(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * .35, 16 * (1 - k * .6)); fill(ctx, '#fff'); stroke(ctx, 4); }
    ctx.restore();
}

// backgrounds for the two styles
// ground = y of the floor the characters stand on (default: low; Reels: the safe-zone line)
export function drawBackdrop(ctx, W, H, theme, t = 0, ground = null) {
    const G = ground ?? (theme === 'gold' ? H * .86 : H * .83);
    if (theme === 'gold') {
        const g = ctx.createRadialGradient(W * .5, H * .42, 40, W * .5, H * .5, H * .8);
        g.addColorStop(0, '#2a2416'); g.addColorStop(.55, '#15140f'); g.addColorStop(1, '#0b0c0e');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.save(); ctx.beginPath(); ctx.ellipse(W / 2, G, W * .95, H * .2, 0, Math.PI, 0); ctx.closePath();
        const fg = ctx.createLinearGradient(0, G - H * .2, 0, H); fg.addColorStop(0, 'rgba(223,165,58,.28)'); fg.addColorStop(1, 'rgba(223,165,58,.05)');
        ctx.fillStyle = fg; ctx.fill(); ctx.restore();
        for (let i = 0; i < 18; i++) {
            const x = (i * 197.3 % W), y = ((i * 311.7 + t * (14 + i % 5 * 6)) % (G - H * .16));
            ctx.save(); ctx.globalAlpha = .25 + .35 * Math.abs(Math.sin(t * 1.5 + i)); circle(ctx, x, G - H * .16 - y, 2 + i % 3); fill(ctx, '#dfa53a'); ctx.restore();
        }
        ctx.fillStyle = '#0b0c0e'; ctx.fillRect(0, G, W, H - G);
        ctx.fillStyle = 'rgba(223,165,58,.35)'; ctx.fillRect(0, G, W, 3);
        return;
    }
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#7fd3ff'); g.addColorStop(.7, '#d6f3ff'); g.addColorStop(1, '#eafaff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const [cx, cy, w, sp] of [[.2, .12, 210, 9], [.72, .2, 170, 6], [.45, .33, 120, 12]]) {
        const x = ((cx * W + t * sp) % (W + w)) - w / 2, y = cy * H;
        ctx.save(); ctx.globalAlpha = .95; ctx.fillStyle = '#fff'; ctx.beginPath();
        ctx.moveTo(x - w * .2, y + w * .2); ctx.arc(x, y, w * .2, Math.PI, Math.PI * 1.5); ctx.arc(x + w * .22, y - w * .1, w * .24, Math.PI * 1.15, Math.PI * 1.9); ctx.arc(x + w * .46, y, w * .2, Math.PI * 1.5, 0); ctx.lineTo(x + w * .66, y + w * .2); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.beginPath(); ctx.ellipse(W / 2, G + H * .27 - 24, W * 1.1, H * .27, 0, 0, Math.PI * 2); fill(ctx, '#7ED957');
    ctx.beginPath(); ctx.ellipse(W / 2, G + H * .29, W * 1.1, H * .25, 0, 0, Math.PI * 2); fill(ctx, '#6cc94a');
}
