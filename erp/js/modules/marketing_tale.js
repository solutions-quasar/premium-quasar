/**
 * Marketing › illustrated story videos (style 'tale', "Histoire illustrée"): simple cartoon characters with big
 * emotions, in close-up, one idea per shot. The picture tells the story on its own (watched without sound);
 * Katie's voice says one sentence per shot and the shot lasts as long as that sentence.
 *
 * A video is a list of shot cards (video.scenes), written by the AI from any script (backend marketing/tale.js)
 * or by hand in the Studio:
 *   { st: person|prop|q|end, who: owner|owner_off|client|client2|rival, emotion, gesture,
 *     prop: { kind, text, state: ''|ringing|done, big }, bubble, title ("line 1\nline 2"), bg, accent, narration,
 *     audioPath, audioSec, audioText }
 * The cast is the video's owner (one of the seven bosses of marketing_cast.js) dressed for the trade, two clients
 * and a rival in the same trade (greyed). Each shot is built as SVG (a pure function of the time in the shot, so
 * every frame is exact) and painted on the canvas by a small SVG painter (shapes, paths, text, groups), so the
 * preview and the export stay synchronous like the other styles.
 */
import { CAST } from './marketing_cast.js?v=3';

// ---------- what the cards may hold ----------
export const TALE_OWNERS = ['dave', 'linda', 'nina', 'tony', 'marcus', 'priya', 'frank'];
export const SHOT_LABEL = { person: 'Personnage en gros plan', prop: 'Objet en gros plan', q: 'Q répond', end: 'Fin (patron + Q + site)' };
export const WHO_LABEL = { owner: 'Le patron', owner_off: 'Le patron (après le travail)', client: 'Cliente', client2: 'Client', rival: 'Le concurrent' };
export const EMOTION_LABEL = { neutral: 'Neutre', happy: 'Content', laugh: 'Éclate de rire', relieved: 'Soulagé', worried: 'Inquiet', sad: 'Triste', angry: 'Fâché', surprised: 'Surpris', smug: 'Sûr de lui', tired: 'Épuisé', ouch: 'A mal (joue enflée)' };
export const GESTURE_LABEL = { none: 'Aucun', phone: 'Téléphone à l\'oreille', tool: 'Outil du métier', thumb: 'Pouce levé', cheek: 'Main sur la joue', up: 'Bras levés (joie)' };
export const PROP_LABEL = { '': 'Aucun', phone: 'Téléphone', clock: 'Horloge', calendar: 'Calendrier', leak: 'Fuite d\'eau', stars: 'Étoiles d\'avis', sun: 'Soleil (derrière)', house: 'Maison', paper: 'Pile de papiers' };
export const BG = { sky: '#9fd8ff', mint: '#b9efe1', sun: '#ffd166', butter: '#ffe08a', peach: '#ffb07a', orange: '#ff9a62', coral: '#ff8a8a', lilac: '#c3cbe8', slate: '#9aa7d6', blue: '#5b8cff', teal: '#2ec4b6', gold: '#ffc93c' };
export const BG_LABEL = { sky: 'Ciel', mint: 'Menthe', sun: 'Jaune', butter: 'Beurre', peach: 'Pêche', orange: 'Orange', coral: 'Corail', lilac: 'Lilas', slate: 'Ardoise', blue: 'Bleu', teal: 'Turquoise', gold: 'Or' };
const EMOTIONS = Object.keys(EMOTION_LABEL), GESTURES = Object.keys(GESTURE_LABEL);

// ---------- the cast, dressed for the trade ----------
const SKIN = '#F4C7A1', HAIR = '#5b3a29';
const shade = (hex, k = .8) => { const n = parseInt(String(hex).slice(1), 16); const c = (v) => Math.round(v * k).toString(16).padStart(2, '0'); return `#${c(n >> 16)}${c((n >> 8) & 255)}${c(n & 255)}`; };
const LOOK = {
    dave: { skin: SKIN, hair: HAIR, cap: '#FF8C42', mustache: true, shirt: '#118AB2', overall: '#2f4a7a', tool: 'wrench' },
    linda: { skin: '#7a4a2e', hair: '#1b1210', bob: true, lashes: true, suit: true, shirt: '#2f3e6e', inner: '#ffffff', earrings: '#FFD166', tool: 'pen' },
    nina: { skin: '#F1C6A8', hair: '#E9C46A', longHair: true, lashes: true, vneck: true, shirt: '#F4A7B9', inner: '#ffffff', earrings: '#FFD166', tool: 'syringe' },
    tony: { skin: '#D9A47E', hair: '#1b1210', suit: true, shirt: '#1f3b73', inner: '#ffffff', tie: '#E63946', tool: 'keys' },
    marcus: { skin: '#6b4226', hair: '#120c0a', glasses: true, suit: true, shirt: '#4b5563', inner: '#dbeafe', tie: '#118AB2', tool: 'pen' },
    priya: { skin: '#B8794E', hair: '#1b1210', bun: true, lashes: true, coat: true, shirt: '#ffffff', inner: '#06D6A0', steth: true, tool: 'mirror' },
    frank: { skin: SKIN, hair: '#bfc4cc', bald: true, glasses: true, vneck: true, buttons: true, shirt: '#2a9d8f', inner: '#ffffff', tool: 'pen' }
};
/** The five characters of a video: the boss (at work and after work), two clients, the rival in the same trade. */
export function castOf(owner) {
    const o = { ...(LOOK[owner] || LOOK.dave) };
    o.nose = shade(o.skin);
    const off = { ...o, coat: false, steth: false, suit: false, overall: false, vneck: false, buttons: false, tie: '', shirt: '#ff4f8b' };
    const rival = {
        ...o, skin: '#ffe0c2', nose: '#e8a07a', hair: '#a7b0c8', mustache: false, lashes: false, bun: false, longHair: false, bob: false, bald: false, earrings: '', glasses: false,
        shirt: '#dfe4ee', inner: '#9ea7c4', cap: o.cap ? '#9ea7c4' : '', overall: o.overall ? '#7d86a3' : '', tie: o.tie ? '#7d86a3' : ''
    };
    return {
        owner: o, owner_off: off, rival,
        client: { skin: '#8d5a3b', nose: '#6e4229', hair: '#2a1a12', longHair: true, lashes: true, shirt: '#ff7aa8' },
        client2: { skin: '#ffd9b8', nose: '#e8a07a', hair: '#7a4b2a', shirt: '#5b8cff' }
    };
}

// ---------- time helpers (T = seconds inside the current shot, D = its length) ----------
let T = 0, D = 3;
const TAU = Math.PI * 2, clamp = x => Math.max(0, Math.min(1, x));
const wave = p => .5 - .5 * Math.cos(TAU * T / p);
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
const back = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const pop = (t0, d = .32) => (T < t0 ? 0 : back((T - t0) / d));
const around = (cx, cy, s) => `translate(${cx} ${cy}) scale(${s}) translate(${-cx} ${-cy})`;
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let measure = (txt, size) => String(txt).length * size * .56;

const K = '#24213a', W = 3.2;
const st = `stroke="${K}" stroke-width="${W}" stroke-linejoin="round" stroke-linecap="round"`;
const sw = w => `stroke="${K}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const FW = 'font-weight="700"';
const OPEN = ['neutral', 'worried', 'sad', 'angry', 'surprised', 'smug', 'ouch'];

// ---------- face ----------
function eyes(x, y, r, e) {
    const ex = r * .38, ey = y - r * .05; let s = '';
    const big = e === 'surprised' ? 1.3 : 1;
    const white = (dx, py) => `<ellipse cx="${x + dx}" cy="${ey}" rx="${r * .2 * big}" ry="${r * .2 * big}" fill="#fff" ${st}/><circle cx="${x + dx + r * .03}" cy="${ey + py}" r="${r * .1}" fill="${K}"/><circle cx="${x + dx + r * .07}" cy="${ey + py - r * .05}" r="${r * .035}" fill="#fff"/>`;
    const blink = T % 3.1 > 2.95 && OPEN.includes(e) && e !== 'surprised';
    if (e === 'happy' || e === 'relieved' || e === 'laugh') { for (const d of [-ex, ex]) s += `<path d="M${x + d - r * .17} ${ey + r * .04} Q${x + d} ${ey - r * .2} ${x + d + r * .17} ${ey + r * .04}" fill="none" ${st}/>`; }
    else if (e === 'tired') { for (const d of [-ex, ex]) s += `<path d="M${x + d - r * .19} ${ey} Q${x + d} ${ey + r * .16} ${x + d + r * .19} ${ey}" fill="#fff" ${st}/><path d="M${x + d - r * .15} ${ey + r * .22} Q${x + d} ${ey + r * .3} ${x + d + r * .15} ${ey + r * .22}" fill="none" stroke="#8a6f9e" stroke-width="2.4" stroke-linecap="round"/>`; }
    else if (blink) { for (const d of [-ex, ex]) s += `<path d="M${x + d - r * .18} ${ey} L${x + d + r * .18} ${ey}" fill="none" ${st}/>`; }
    else { for (const d of [-ex, ex]) s += white(d, e === 'worried' || e === 'ouch' || e === 'sad' ? r * .05 : 0); }
    // brows: tilt > 0 raises the inner end
    const brow = (dx, side, tilt, lift) => { const yi = ey - r * .34 - lift - tilt * r * .12, yo = ey - r * .34 - lift + tilt * r * .12; return `<path d="M${x + dx - side * r * .2} ${yi} L${x + dx + side * r * .2} ${yo}" fill="none" stroke="${K}" stroke-width="${W + 1.4}" stroke-linecap="round"/>`; };
    const pair = (tilt, lift) => brow(-ex, -1, tilt, lift) + brow(ex, 1, tilt, lift);
    if (e === 'worried' || e === 'ouch' || e === 'sad') s += pair(1, 2);
    else if (e === 'angry') s += pair(-1.3, -2);
    else if (e === 'surprised') s += pair(0, 12);
    else if (e === 'smug') s += brow(-ex, -1, 0, 4) + brow(ex, 1, -.8, 0);
    else if (e === 'tired') s += pair(.6, 0);
    else s += pair(0, 6);
    return s;
}
function mouth(x, y, r, e) {
    const my = y + r * .42;
    if (e === 'happy' || e === 'laugh') return `<path d="M${x - r * .34} ${my - r * .06} Q${x} ${my + r * (e === 'laugh' ? .62 : .5)} ${x + r * .34} ${my - r * .06} Z" fill="#7a1f3d" ${st}/><rect x="${x - r * .2}" y="${my - r * .05}" width="${r * .4}" height="${r * .1}" rx="2" fill="#fff"/>`;
    if (e === 'relieved') return `<path d="M${x - r * .26} ${my} Q${x} ${my + r * .24} ${x + r * .26} ${my}" fill="none" ${st}/>`;
    if (e === 'worried' || e === 'ouch') return `<path d="M${x - r * .26} ${my + r * .08} q${r * .13} -${r * .12} ${r * .26} 0 t${r * .26} 0" fill="none" ${st}/>`;
    if (e === 'sad' || e === 'angry') return `<path d="M${x - r * .24} ${my + r * .12} Q${x} ${my - r * .14} ${x + r * .24} ${my + r * .12}" fill="none" ${st}/>`;
    if (e === 'surprised') return `<ellipse cx="${x}" cy="${my + r * .06}" rx="${r * .14}" ry="${r * .19 * (1 + .12 * wave(.9))}" fill="#7a1f3d" ${st}/>`;
    if (e === 'smug') return `<path d="M${x - r * .22} ${my} Q${x + r * .1} ${my + r * .2} ${x + r * .32} ${my - r * .12}" fill="none" ${st}/>`;
    if (e === 'tired') return `<path d="M${x - r * .18} ${my + r * .04} Q${x} ${my - r * .03} ${x + r * .18} ${my + r * .04}" fill="none" ${st}/>`;
    return `<path d="M${x - r * .2} ${my} L${x + r * .2} ${my}" fill="none" ${st}/>`;
}
function extras(x, y, r, e) {
    if (e === 'worried') return `<path transform="translate(0 ${6 * wave(1)})" d="M${x + r * .98} ${y - r * .55} q${r * .13} ${r * .27} 0 ${r * .36} q-${r * .13} -${r * .09} 0 -${r * .36}Z" fill="#7fd8ff" stroke="${K}" stroke-width="2"/>`;
    if (e === 'sad') { const k = (T % 1.6) / 1.6; return `<path d="M${x - r * .42} ${y + r * .12 + k * r * .5} q${r * .08} ${r * .16} 0 ${r * .22} q-${r * .08} -${r * .06} 0 -${r * .22}Z" fill="#7fd8ff" stroke="${K}" stroke-width="1.8" opacity="${(1 - k).toFixed(2)}"/>`; }
    if (e === 'angry') return `<g transform="${around(x + r * .82, y - r * .82, .9 + .2 * wave(.5))}" fill="none" stroke="#ff2f4f" stroke-width="4" stroke-linecap="round"><path d="M${x + r * .7} ${y - r * .95} l${r * .1} ${r * .1} M${x + r * .95} ${y - r * .95} l-${r * .1} ${r * .1} M${x + r * .7} ${y - r * .7} l${r * .1} -${r * .1} M${x + r * .95} ${y - r * .7} l-${r * .1} -${r * .1}"/></g>`;
    if (e === 'tired') return `<text x="${x + r * .9}" y="${y - r * .9 - 6 * wave(1.4)}" font-size="${r * .5}" ${FW} fill="${K}" opacity=".7">z</text>`;
    if (e === 'surprised') return `<g fill="none" stroke="${K}" stroke-width="3" stroke-linecap="round" opacity="${(.4 + .6 * wave(.6)).toFixed(2)}"><path d="M${x - r * 1.2} ${y - r * .8} l-${r * .18} -${r * .18}"/><path d="M${x + r * 1.2} ${y - r * .8} l${r * .18} -${r * .18}"/></g>`;
    if (e === 'ouch') return `<ellipse cx="${x - r * .6}" cy="${y + r * .3}" rx="${r * .36 * (1 + .06 * wave(.8))}" ry="${r * .3 * (1 + .06 * wave(.8))}" fill="#ff7f93" ${st}/><g fill="none" opacity="${(.25 + .75 * wave(.5)).toFixed(2)}" stroke="#ff2f4f" stroke-width="3" stroke-linecap="round"><path d="M${x - r * 1.15} ${y + r * .05} l-${r * .25} -${r * .12}"/><path d="M${x - r * 1.2} ${y + r * .35} l-${r * .28} 0"/><path d="M${x - r * 1.1} ${y + r * .62} l-${r * .22} ${r * .12}"/></g>`;
    if (e === 'happy' || e === 'laugh' || e === 'relieved') return `<ellipse cx="${x - r * .6}" cy="${y + r * .22}" rx="${r * .15}" ry="${r * .1}" fill="#ff8fa8" opacity=".75"/><ellipse cx="${x + r * .6}" cy="${y + r * .22}" rx="${r * .15}" ry="${r * .1}" fill="#ff8fa8" opacity=".75"/>`;
    return '';
}
function head(x, y, r, p, e) {
    let s = `<circle cx="${x - r * .98}" cy="${y + r * .08}" r="${r * .2}" fill="${p.skin}" ${st}/><circle cx="${x + r * .98}" cy="${y + r * .08}" r="${r * .2}" fill="${p.skin}" ${st}/>`;
    if (p.earrings) s += `<circle cx="${x - r * .98}" cy="${y + r * .34}" r="${r * .09}" fill="${p.earrings}" ${sw(2)}/><circle cx="${x + r * .98}" cy="${y + r * .34}" r="${r * .09}" fill="${p.earrings}" ${sw(2)}/>`;
    if (p.bun) s += `<circle cx="${x}" cy="${y - r * 1.05}" r="${r * .42}" fill="${p.hair}" ${st}/>`;
    if (p.longHair) s += `<path d="M${x - r * 1.05} ${y - r * .2} Q${x - r * 1.25} ${y + r * .9} ${x - r * .7} ${y + r * 1.05} L${x + r * .7} ${y + r * 1.05} Q${x + r * 1.25} ${y + r * .9} ${x + r * 1.05} ${y - r * .2}Z" fill="${p.hair}" ${st}/>`;
    if (p.bob) s += `<path d="M${x - r * 1.1} ${y - r * .2} Q${x - r * 1.22} ${y + r * .5} ${x - r * .9} ${y + r * .62} L${x + r * .9} ${y + r * .62} Q${x + r * 1.22} ${y + r * .5} ${x + r * 1.1} ${y - r * .2}Z" fill="${p.hair}" ${st}/>`;
    s += `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.skin}" ${st}/>`;
    if (p.cap) s += `<path d="M${x - r * 1.02} ${y - r * .3} Q${x - r * 1.0} ${y - r * 1.18} ${x} ${y - r * 1.16} Q${x + r * 1.0} ${y - r * 1.18} ${x + r * 1.02} ${y - r * .3}Z" fill="${p.cap}" ${st}/><path d="M${x - r * 1.04} ${y - r * .3} Q${x} ${y - r * .44} ${x + r * 1.5} ${y - r * .2} Q${x + r * 1.3} ${y - r * .08} ${x + r * .9} ${y - r * .12} Q${x} ${y - r * .2} ${x - r * 1.04} ${y - r * .3}Z" fill="${p.cap}" ${st}/><circle cx="${x}" cy="${y - r * 1.14}" r="${r * .1}" fill="${p.cap}" ${sw(2.4)}/>`;
    else if (p.bald) s += `<path d="M${x - r * 1.02} ${y + r * .1} Q${x - r * 1.1} ${y - r * .45} ${x - r * .72} ${y - r * .62} Q${x - r * .78} ${y - r * .2} ${x - r * .8} ${y + r * .1}Z" fill="${p.hair}" ${st}/><path d="M${x + r * 1.02} ${y + r * .1} Q${x + r * 1.1} ${y - r * .45} ${x + r * .72} ${y - r * .62} Q${x + r * .78} ${y - r * .2} ${x + r * .8} ${y + r * .1}Z" fill="${p.hair}" ${st}/><path d="M${x - r * .3} ${y - r * .75} Q${x} ${y - r * .86} ${x + r * .3} ${y - r * .75}" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".5"/>`;
    else s += `<path d="M${x - r * 1.03} ${y + r * .05} Q${x - r * 1.15} ${y - r * 1.15} ${x - r * .1} ${y - r * 1.12} Q${x + r * 1.05} ${y - r * 1.2} ${x + r * 1.04} ${y - r * .05} Q${x + r * .75} ${y - r * .62} ${x + r * .05} ${y - r * .55} Q${x - r * .4} ${y - r * .42} ${x - r * .62} ${y - r * .72} Q${x - r * .8} ${y - r * .28} ${x - r * 1.03} ${y + r * .05}Z" fill="${p.hair}" ${st}/>`;
    s += eyes(x, y, r, e);
    if (p.glasses) { const ey = y - r * .05; s += `<circle cx="${x - r * .38}" cy="${ey}" r="${r * .3}" fill="none" ${sw(3.4)}/><circle cx="${x + r * .38}" cy="${ey}" r="${r * .3}" fill="none" ${sw(3.4)}/><path d="M${x - r * .08} ${ey} L${x + r * .08} ${ey}" fill="none" ${sw(3)}/>`; }
    if (p.lashes && OPEN.includes(e)) { const ey = y - r * .05; for (const d of [-1, 1]) s += `<path d="M${x + d * r * .55} ${ey - r * .1} l${d * r * .13} -${r * .1}" fill="none" stroke="${K}" stroke-width="2.6" stroke-linecap="round"/>`; }
    s += `<ellipse cx="${x + r * .02}" cy="${y + r * .18}" rx="${r * .1}" ry="${r * .07}" fill="${p.nose}"/>`;
    s += mouth(x, y, r, e);
    if (p.mustache) s += `<path d="M${x - r * .36} ${y + r * .36} Q${x - r * .2} ${y + r * .2} ${x} ${y + r * .3} Q${x + r * .2} ${y + r * .2} ${x + r * .36} ${y + r * .36} Q${x + r * .18} ${y + r * .4} ${x} ${y + r * .34} Q${x - r * .18} ${y + r * .4} ${x - r * .36} ${y + r * .36}Z" fill="${p.hair}" ${sw(2.2)}/>`;
    return s + extras(x, y, r, e);
}

// ---------- body ----------
const arm = (p, ax, ay, bx, by) => `<path d="M${ax} ${ay} L${bx} ${by}" fill="none" stroke="${K}" stroke-width="15.5" stroke-linecap="round"/><path d="M${ax} ${ay} L${bx} ${by}" fill="none" stroke="${p.shirt}" stroke-width="10.5" stroke-linecap="round"/>`;
const hand = (p, x, y) => `<circle cx="${x}" cy="${y}" r="6.5" fill="${p.skin}" ${sw(2.6)}/>`;
const line = (d, c, w) => `<path d="${d}" fill="none" stroke="${K}" stroke-width="${w + 4}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const TOOLS = {
    mirror: `${line('M44 30 L54 12', '#b8c2d6', 3)}<circle cx="56" cy="8" r="6" fill="#e6f6ff" stroke="${K}" stroke-width="2.2"/>`,
    wrench: `${line('M44 30 L55 8', '#c9d2e3', 5)}<path d="M51 0 a9 9 0 1 0 12 10 l-6 -1 l-2 -6 Z" fill="#c9d2e3" ${sw(2.4)}/>`,
    pen: line('M44 30 L54 12', '#ffc93c', 4),
    syringe: `<g transform="rotate(-30 44 30)"><rect x="40" y="2" width="9" height="24" rx="2" fill="#e6f6ff" ${sw(2.2)}/><rect x="41.5" y="12" width="6" height="12" fill="#ff9ec0"/><path d="M44.5 2 L44.5 -8" fill="none" stroke="${K}" stroke-width="2"/><path d="M38 26 L51 26" fill="none" ${sw(3)}/></g>`,
    keys: `<circle cx="47" cy="12" r="7" fill="none" ${sw(3)}/><path d="M50 18 L56 27 M53 22 L56 20 M55 25 L58 23" fill="none" stroke="#ffc93c" stroke-width="4" stroke-linecap="round"/>`
};
function bust(cx, cy, s, p, e, h, bobA = 0, bobD = 1) {
    let g = `<g transform="translate(${cx} ${(cy - bobA * wave(bobD)).toFixed(2)}) scale(${s})">`;
    if (h === 'up') { const w = 5 * Math.sin(TAU * T / .7); g += arm(p, -28, 52, -50 - w, -4) + hand(p, -50 - w, -4) + arm(p, 28, 52, 50 + w, -4) + hand(p, 50 + w, -4); }
    g += `<path d="M-40 170 L-40 60 Q-40 34 -18 32 L18 32 Q40 34 40 60 L40 170Z" fill="${p.shirt}" ${st}/>`;
    if (p.coat) g += `<path d="M-10 33 L0 52 L10 33Z" fill="${p.inner}" ${sw(2.4)}/><path d="M0 52 L0 170" fill="none" stroke="${K}" stroke-width="2.4"/>`;
    if (p.suit) g += `<path d="M-12 33 L0 70 L12 33Z" fill="${p.inner}" ${sw(2.4)}/>` + (p.tie ? `<path d="M-3 40 L3 40 L5 64 L0 72 L-5 64Z" fill="${p.tie}" ${sw(2)}/>` : '') + `<path d="M-12 33 L-4 80 M12 33 L4 80" fill="none" stroke="${K}" stroke-width="2.4"/>`;
    if (p.vneck) g += `<path d="M-11 33 L0 54 L11 33Z" fill="${p.inner}" ${sw(2.4)}/>` + (p.buttons ? `<circle cx="0" cy="70" r="2.6" fill="${K}"/><circle cx="0" cy="90" r="2.6" fill="${K}"/><circle cx="0" cy="110" r="2.6" fill="${K}"/>` : '');
    if (p.overall) g += `<path d="M-26 84 L26 84 L26 170 L-26 170Z" fill="${p.overall}" ${sw(2.6)}/>${line('M-22 84 L-30 40', p.overall, 4.5)}${line('M22 84 L30 40', p.overall, 4.5)}<rect x="-10" y="98" width="20" height="16" rx="3" fill="none" ${sw(2.2)}/>`;
    if (p.steth) g += `<path d="M-14 35 Q-20 60 -8 66" stroke="#3d4466" stroke-width="3" fill="none"/><circle cx="-6" cy="67" r="4.5" fill="#b8c2d6" stroke="${K}" stroke-width="2.2"/>`;
    g += head(0, 0, 34, p, e);
    if (h === 'phone') g += `<rect x="28" y="-20" width="15" height="32" rx="5" fill="#3d4466" ${sw(2.6)}/>` + arm(p, 30, 70, 38, 12) + hand(p, 38, 12);
    if (h === 'tool') { const a = 4 * Math.sin(TAU * T / 1.1); g += `<g transform="rotate(${a.toFixed(2)} 30 66)">` + arm(p, 30, 66, 44, 30) + (TOOLS[p.tool] || TOOLS.pen) + hand(p, 44, 30) + `</g>`; }
    if (h === 'thumb') { const s2 = pop(.5, .35); g += arm(p, 30, 66, 48, 32) + `<g transform="${around(48, 32, Math.max(.01, s2))}"><rect x="44.5" y="14" width="7" height="14" rx="3.5" fill="${p.skin}" ${sw(2.2)}/></g>` + hand(p, 48, 32); }
    if (h === 'cheek') g += arm(p, -30, 70, -36, 20) + hand(p, -36, 20);
    return g + `</g>`;
}

// ---------- props: big, simple, readable on a phone ----------
const PROPS = {
    phone(o) {
        const ring = o.state === 'ringing', shake = ring ? 7 * Math.sin(TAU * T / .2) : 0;
        let s = `<circle r="${36 + 18 * wave(1)}" fill="#fff" opacity=".35"/><g transform="rotate(${shake.toFixed(2)})"><rect x="-17" y="-30" width="34" height="60" rx="8" fill="#3d4466" ${st}/><rect x="-12" y="-23" width="24" height="44" rx="4" fill="#aef0ff"/>`;
        if (ring) s += `<circle cx="16" cy="-28" r="11" fill="#ff3d5a" ${sw(2)}/><text x="16" y="-23" font-size="13" ${FW} fill="#fff" text-anchor="middle">${esc(String(o.text || '3').slice(0, 2))}</text>`;
        if (o.state === 'done') { const k = pop(.6); if (k) s += `<g transform="${around(0, -3, k)}"><path d="M-7 0 l5 6 l10 -12" stroke="#0e9f7e" stroke-width="4" fill="none" stroke-linecap="round"/></g>`; }
        return s + `</g>`;
    },
    clock(o) {
        const a = (T * 120) % 360;
        return `<circle r="30" fill="#fff" ${st}/><circle r="3" fill="${K}"/><path d="M0 0 L0 -20" fill="none" stroke="${K}" stroke-width="3.4" stroke-linecap="round" transform="rotate(${a.toFixed(1)})"/><path d="M0 0 L13 0" fill="none" stroke="${K}" stroke-width="4" stroke-linecap="round" transform="rotate(${(a / 12 - 90).toFixed(1)})"/>` + (o.text ? `<text y="52" font-size="16" ${FW} fill="${K}" text-anchor="middle">${esc(String(o.text).slice(0, 10))}</text>` : '');
    },
    calendar(o) {
        const k = pop(.5), t = String(o.text || '').slice(0, 6);
        return `<rect x="-30" y="-28" width="60" height="58" rx="8" fill="#fff" ${st}/><path d="M-30 -14 L-30 -20 Q-30 -28 -22 -28 L22 -28 Q30 -28 30 -20 L30 -14Z" fill="#ff4f5e" ${sw(2.6)}/><text y="14" font-size="${t.length > 3 ? 15 : 24}" ${FW} fill="${K}" text-anchor="middle">${esc(t)}</text>` + (o.state === 'done' && k ? `<g transform="${around(22, 24, k)}"><circle cx="22" cy="24" r="11" fill="#0e9f7e" ${sw(2.2)}/><path d="M16 24 l4 4 l7 -8" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/></g>` : '');
    },
    leak() {
        let s = `<rect x="-24" y="-34" width="48" height="62" rx="12" fill="#e9eef7" ${st}/><rect x="-24" y="-20" width="48" height="6" fill="#c9d2e3"/><path d="M0 -34 L0 -44 L16 -44" fill="none" stroke="${K}" stroke-width="5" stroke-linecap="round"/><ellipse cx="0" cy="36" rx="${34 + 4 * wave(1.2)}" ry="7" fill="#7fd8ff" ${sw(2.2)}/>`;
        for (let i = 0; i < 3; i++) { const k = (T + i * .33) % 1; s += `<path d="M${-8 + i * 8} ${-8 + k * 40} q4 7 0 10 q-4 -3 0 -10Z" fill="#7fd8ff" stroke="${K}" stroke-width="1.6" opacity="${(1 - k * .6).toFixed(2)}"/>`; }
        return s;
    },
    stars(o) {
        const n = Math.max(0, Math.min(5, Number(o.text) || 5)); let s = '';
        for (let i = 0; i < 5; i++) { const k = pop(.3 + i * .12, .28), x = (i - 2) * 30; if (!k) continue; s += `<g transform="${around(x, 0, k)}"><path d="M${x} -13 L${x + 4} -4 L${x + 13} -4 L${x + 6} 3 L${x + 8} 12 L${x} 7 L${x - 8} 12 L${x - 6} 3 L${x - 13} -4 L${x - 4} -4Z" fill="${i < n ? '#ffc93c' : '#fff'}" ${sw(2.4)}/></g>`; }
        return s;
    },
    sun() { return `<g transform="rotate(${(T * 12).toFixed(1)})">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path transform="rotate(${a})" d="M0 -42 L0 -54" fill="none" stroke="${K}" stroke-width="5" stroke-linecap="round"/>`).join('')}</g><circle r="34" fill="#ffe14d" ${st}/>`; },
    house(o) {
        return `<path d="M-32 -4 L0 -32 L32 -4Z" fill="#ff6b5e" ${st}/><rect x="-25" y="-6" width="50" height="38" fill="#fff4dc" ${st}/><rect x="-7" y="10" width="14" height="22" fill="#8a5a3b" ${sw(2.6)}/><rect x="10" y="2" width="10" height="10" fill="#aef0ff" ${sw(2.2)}/>` + (o.text ? `<text y="52" font-size="16" ${FW} fill="${K}" text-anchor="middle">${esc(String(o.text).slice(0, 10))}</text>` : '');
    },
    paper(o) {
        const sway = 3 * Math.sin(TAU * T / 1.4);
        let s = '';
        for (let i = 4; i >= 0; i--) s += `<rect x="${-26 + (i % 2) * 4}" y="${-30 + i * 9}" width="52" height="16" rx="2" fill="#fff" ${sw(2.6)} transform="rotate(${((i % 2 ? 1 : -1) * (2 + sway)).toFixed(1)} 0 ${-22 + i * 9})"/>`;
        return s + (o.text ? `<text y="52" font-size="16" ${FW} fill="${K}" text-anchor="middle">${esc(String(o.text).slice(0, 10))}</text>` : '');
    }
};
// how wide each prop is compared with the phone (the row of stars is twice as wide)
const PROP_K = { stars: .45 };
const propAt = (o, x, y, s) => (PROPS[o?.kind] ? `<g transform="translate(${x} ${y}) scale(${s * (PROP_K[o.kind] || 1)})">${PROPS[o.kind](o)}</g>` : '');

// ---------- text ----------
function bubble(cx, y, txt, col, t0 = .45) {
    const k = pop(t0); if (!k || !txt) return '';
    const w = Math.round(measure(txt, 25) + 46), h = 56;
    const x = Math.max(14, Math.min(346 - w, cx - w / 2)), tailX = Math.max(x + 30, Math.min(x + w - 30, cx - 20));
    return `<g transform="translate(0 ${(-4 * wave(1.6)).toFixed(2)}) ${around(tailX, y, k)}"><path d="M${tailX - 12} ${y + 2} L${tailX} ${y - 18} L${tailX + 14} ${y + 2}" fill="${col}" ${st}/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="${col}" ${st}/><rect x="${tailX - 10}" y="${y + 1}" width="22" height="6" fill="${col}"/><text x="${x + w / 2}" y="${y + 37}" font-size="25" ${FW} fill="${K}" text-anchor="middle">${esc(txt)}</text></g>`;
}
function title(t, c1, c2) {
    const lines = String(t || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 2);
    if (!lines.length) return '';
    const two = lines.length > 1, k = pop(.05, .3);
    const fit = Math.min(44, ...lines.map(l => 44 * 330 / Math.max(1, measure(l, 44))));
    const one = (tx, y, c) => `<text x="180" y="${y}" font-size="${fit.toFixed(1)}" ${FW} text-anchor="middle" fill="${c === K ? '#fff' : K}" stroke="${c === K ? '#fff' : K}" stroke-width="10" stroke-linejoin="round">${esc(tx)}</text><text x="180" y="${y}" font-size="${fit.toFixed(1)}" ${FW} text-anchor="middle" fill="${c}">${esc(tx)}</text>`;
    return `<g transform="${around(180, 120, Math.max(.01, k))}">` + one(lines[0], two ? 96 : 112, c1) + (two ? one(lines[1], 146, c2 || c1) : '') + `</g>`;
}
const glow = (c = '#fff', o = .35, y = 340) => `<circle cx="180" cy="${y}" r="165" fill="${c}" opacity="${o}"/>`;
const cam = inner => `<g transform="${around(180, 340, 1 + .08 * easeOut(T / D))}">${inner}</g>`;
function qbot(x, y, sc) {
    const lit = wave(1) > .5 ? '#ffffff' : '#5ff4ff';
    return `<g transform="translate(${x} ${(y - 5 * wave(1.1)).toFixed(2)}) scale(${sc})"><path transform="rotate(${(6 * Math.sin(TAU * T / .6)).toFixed(2)} -44 0)" d="M-48 -8 L-70 30 L-40 24Z" fill="#ff4f5e" ${st}/><rect x="-28" y="20" width="56" height="70" rx="18" fill="#ffc93c" ${st}/><rect x="-50" y="-52" width="100" height="78" rx="26" fill="#ffc93c" ${st}/><rect x="-38" y="-40" width="76" height="52" rx="16" fill="#2b2f55" ${st}/><path d="M-24 -16 q8 -12 16 0 M8 -16 q8 -12 16 0" stroke="#5ff4ff" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M-12 0 Q0 12 12 0" stroke="#5ff4ff" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="-4" y="-76" width="8" height="24" fill="#ffc93c" ${st}/><circle cx="0" cy="-80" r="10" fill="${lit}" ${st}/><path d="M30 -10 q22 -4 26 18" stroke="${K}" stroke-width="4" fill="none"/><rect x="50" y="6" width="14" height="16" rx="5" fill="#3d4466" ${sw(2.4)}/><text x="0" y="62" font-size="24" ${FW} fill="${K}" text-anchor="middle">Q</text></g>`;
}
const isDark = hex => { const n = parseInt(String(hex).slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return (r * 299 + g * 587 + b * 114) / 1000 < 175; };
const bgOf = (s) => BG[s.bg] || (/^#[0-9a-f]{6}$/i.test(s.bg || '') ? s.bg : BG.sky);

// ---------- one card → one frame (viewBox 360 × 640) ----------
const HY = 330, HS = 3.15, BY = 452;
function shotSvg(c, cast, v) {
    const bg = bgOf(c), gold = c.accent || c.st === 'q';
    const ttl = title(c.title, gold ? '#ffc93c' : '#fff');
    const p = cast[c.who] || cast.owner;
    const bubCol = gold && c.st !== 'q' ? '#ffc93c' : '#fff';
    let s = `<rect width="360" height="640" fill="${bg}"/>`;
    if (c.st === 'prop') {
        const cap = c.bubble ? `<rect x="-10" y="430" width="380" height="230" fill="#fff" ${st}/><rect x="-10" y="430" width="380" height="18" fill="#ffc93c" ${st}/><text x="180" y="500" font-size="30" ${FW} fill="${K}" text-anchor="middle">${esc(c.bubble)}</text>` : '';
        return s + cam(glow() + propAt(c.prop || { kind: 'phone', state: 'ringing' }, 180, 320, 3.1) + cap) + ttl;
    }
    if (c.st === 'q') return s + cam(glow('#fff', .35, 370) + qbot(180, 370, 2.15)) + bubble(220, 176, c.bubble, '#fff') + ttl;
    if (c.st === 'end') {
        const k = pop(.25, .4), pl = 1 + .05 * wave(1.2), url = String(v.site || 'solutionsquasar.ca').slice(0, 26);
        return s + cam(bust(108, 410, 2.45, cast.owner, c.emotion && EMOTIONS.includes(c.emotion) ? c.emotion : 'relieved', 'thumb') + qbot(272, 425, 1.15))
            + (k ? `<g transform="${around(180, 211, k * pl)}"><rect x="28" y="180" width="304" height="62" rx="31" fill="${K}"/><text x="180" y="221" font-size="${Math.min(25, 25 * 270 / Math.max(1, measure(url, 25))).toFixed(1)}" ${FW} fill="#ffc93c" text-anchor="middle">${esc(url)}</text></g>` : '') + ttl;
    }
    // person: one character in close-up; a small prop beside the head, a big one beside the body, or the sun behind
    const pr = c.prop?.kind && PROPS[c.prop.kind] ? c.prop : null, behind = pr?.kind === 'sun' || pr?.kind === 'stars', big = pr && !behind && !!pr.big;
    const gest = GESTURES.includes(c.gesture) ? c.gesture : 'none', emo = EMOTIONS.includes(c.emotion) ? c.emotion : 'neutral';
    const x = big ? 118 : (pr && !behind) || gest === 'tool' ? 160 : 180, bob = gest === 'up' ? 7 : emo === 'happy' ? 4 : 0;
    const inner = glow('#fff', isDark(bg) ? .25 : .35) + (pr?.kind === 'sun' ? `<circle cx="180" cy="370" r="150" fill="#ffe14d" ${st}/>` : '')
        + bust(x, HY, big ? 2.6 : pr && !behind ? 3.0 : HS, p, emo, gest, bob, gest === 'up' ? .6 : .8)
        + (pr && !behind ? (big ? propAt(pr, 284, 300, 1.6) : propAt(pr, 308, 226, 1.15)) : '')
        + (pr?.kind === 'stars' ? propAt(pr, 180, 190, 2.2) : '');   // the row of stars sits between the title and the head
    return s + cam(inner) + bubble(x, BY, c.bubble, bubCol) + ttl;
}
const bars = (i, n, dark) => { let s = ''; const w = (312 - (n - 1) * 4) / n; for (let k = 0; k < n; k++) s += `<rect x="${24 + k * (w + 4)}" y="22" width="${w.toFixed(2)}" height="5" rx="2.5" fill="${k <= i ? (dark ? '#fff' : K) : (dark ? '#ffffff40' : '#24213a30')}"/>`; return s; };

// ---------- timing: each shot lasts as long as its sentence ----------
export const TALE_VOICE_AT = .3;
export function taleSeconds(s) {
    const said = Number(s?.audioSec) > 0 ? Number(s.audioSec) : s?.narration ? String(s.narration).split(/\s+/).filter(Boolean).length / 2.6 : 0;
    return Math.min(20, Math.max(2.6, TALE_VOICE_AT + said + .55) + (s?.st === 'end' ? 1.4 : 0));
}

/** The SVG of the frame at t seconds (exported for checks and the harness). */
export function taleSvg(v, t) {
    const S = v?.scenes || []; if (!S.length) return '';
    let start = 0, i = 0;
    for (; i < S.length - 1; i++) { const d = taleSeconds(S[i]); if (t < start + d) break; start += d; }
    T = Math.max(0, t - start); D = taleSeconds(S[i]);
    const c = S[i];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640">${shotSvg(c, castOf(v.owner), v)}${bars(i, S.length, isDark(bgOf(c)))}</svg>`;
}

// ---------- a small SVG painter (only what taleSvg writes: g, rect, circle, ellipse, path, text) ----------
const FONT = 'Fredoka, "Segoe UI", Arial, sans-serif';
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
function applyTransform(ctx, tr) {
    if (!tr) return;
    for (const m of tr.matchAll(/(translate|scale|rotate)\(([^)]*)\)/g)) {
        const a = m[2].trim().split(/[\s,]+/).map(Number);
        if (m[1] === 'translate') ctx.translate(a[0] || 0, a[1] || 0);
        else if (m[1] === 'scale') ctx.scale(a[0], a.length > 1 ? a[1] : a[0]);
        else { const r = (a[0] || 0) * Math.PI / 180; if (a.length > 2) { ctx.translate(a[1], a[2]); ctx.rotate(r); ctx.translate(-a[1], -a[2]); } else ctx.rotate(r); }
    }
}
const ATTR = /([\w-]+)="([^"]*)"/g;
const TAG = /<(\/?)(\w+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
export function paintSvg(ctx, svg) {
    const stack = [{ fill: '#000', stroke: 'none', sw: 1, cap: 'butt', join: 'miter' }];
    let textEl = null;
    for (const m of svg.matchAll(TAG)) {
        if (m[5] !== undefined) { if (textEl) textEl.content += m[5]; continue; }
        const [, close, tag, attrs, self] = m;
        if (close) {
            if (tag === 'g') { stack.pop(); ctx.restore(); }
            if (tag === 'text' && textEl) { drawText(ctx, textEl); textEl = null; ctx.restore(); }
            continue;
        }
        if (tag === 'svg') continue;
        const a = {}; for (const x of attrs.matchAll(ATTR)) a[x[1]] = x[2];
        const top = stack[stack.length - 1];
        const style = {
            fill: a.fill ?? top.fill, stroke: a.stroke ?? top.stroke, sw: a['stroke-width'] != null ? Number(a['stroke-width']) : top.sw,
            cap: a['stroke-linecap'] ?? top.cap, join: a['stroke-linejoin'] ?? top.join
        };
        ctx.save(); applyTransform(ctx, a.transform);
        if (a.opacity != null) ctx.globalAlpha *= Number(a.opacity);
        if (tag === 'g') { stack.push(style); if (self) { stack.pop(); ctx.restore(); } continue; }
        if (tag === 'text') { textEl = { a, style, content: '' }; if (self) { textEl = null; ctx.restore(); } continue; }
        let path;
        if (tag === 'rect') { path = new Path2D(); const r = Number(a.rx) || 0; if (r) path.roundRect(+a.x || 0, +a.y || 0, +a.width, +a.height, r); else path.rect(+a.x || 0, +a.y || 0, +a.width, +a.height); }
        else if (tag === 'circle') { path = new Path2D(); path.arc(+a.cx || 0, +a.cy || 0, Math.max(0, +a.r), 0, TAU); }
        else if (tag === 'ellipse') { path = new Path2D(); path.ellipse(+a.cx || 0, +a.cy || 0, Math.max(0, +a.rx), Math.max(0, +a.ry), 0, 0, TAU); }
        else if (tag === 'path') path = new Path2D(a.d);
        if (path) {
            if (style.fill && style.fill !== 'none') { ctx.fillStyle = style.fill; ctx.fill(path); }
            if (style.stroke && style.stroke !== 'none') { ctx.strokeStyle = style.stroke; ctx.lineWidth = style.sw; ctx.lineCap = style.cap; ctx.lineJoin = style.join; ctx.stroke(path); }
        }
        ctx.restore();
    }
}
function drawText(ctx, { a, style, content }) {
    const size = Number(a['font-size']) || 16;
    ctx.font = `${a['font-weight'] || 400} ${size}px ${FONT}`;
    ctx.textAlign = a['text-anchor'] === 'middle' ? 'center' : a['text-anchor'] === 'end' ? 'right' : 'left';
    ctx.textBaseline = 'alphabetic';
    const t = unesc(content), x = +a.x || 0, y = +a.y || 0;
    if (style.stroke && style.stroke !== 'none') { ctx.strokeStyle = style.stroke; ctx.lineWidth = style.sw; ctx.lineJoin = style.join === 'miter' ? 'round' : style.join; ctx.strokeText(t, x, y); }
    if (style.fill && style.fill !== 'none') { ctx.fillStyle = style.fill; ctx.fillText(t, x, y); }
}

/** Draws the video at t seconds on a 1080 × 1920 canvas (any size: the 360 × 640 drawing is scaled to fit). */
export function drawTale(ctx, v, t) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height, k = Math.min(cw / 360, ch / 640);
    measure = (txt, size) => { ctx.font = `700 ${size}px ${FONT}`; return ctx.measureText(String(txt)).width; };
    ctx.save();
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate((cw - 360 * k) / 2, (ch - 640 * k) / 2); ctx.scale(k, k);
    paintSvg(ctx, taleSvg(v, t));
    ctx.restore();
}

// ---------- sound: tense music until Q answers, then the hero theme; one effect per shot and a whoosh on each cut ----------
function sfxOf(s) {
    if (s.st === 'q') return [{ t: .1, sfx: 'whoosh' }, { t: .45, sfx: 'sparkle' }];
    if (s.st === 'end') return [{ t: .5, sfx: 'sparkle' }];
    if (s.st === 'prop') return s.prop?.kind === 'phone' && s.prop.state === 'ringing' ? [{ t: .15, sfx: 'ring' }, { t: 1.3, sfx: 'ring' }] : s.prop?.kind === 'calendar' ? [{ t: .5, sfx: 'ding' }] : [{ t: .3, sfx: 'pop' }];
    const by = { worried: 'tick', tired: 'tick', sad: 'sad', ouch: 'sad', angry: 'thud', smug: 'sting', surprised: 'boing', happy: 'ding', relieved: 'ding', laugh: 'boing' }[s.emotion];
    const out = by ? [{ t: .45, sfx: by }] : [];
    if (s.prop?.kind === 'phone' && s.prop.state === 'done') out.push({ t: .6, sfx: 'coin8' });
    if (s.prop?.kind === 'phone' && s.prop.state === 'ringing') out.push({ t: .15, sfx: 'ring' });
    return out;
}
/** { cues, beds } for marketing_sound.js (same contract as the other styles). */
export function taleAudio(v) {
    const S = v?.scenes || [], cues = [];
    let at = 0, split = null;
    S.forEach((s, i) => {
        if (i) cues.push({ t: at, sfx: 'whoosh' });
        for (const c of sfxOf(s)) cues.push({ t: at + c.t, sfx: c.sfx });
        if (split === null && (s.st === 'q' || s.st === 'end')) split = at;
        at += taleSeconds(s);
    });
    if (split === null) split = at;
    const beds = [];
    if (split > .2) beds.push([0, split, 'busy']);
    if (at - .2 > split) beds.push([split, at - .2, 'hero']);
    return { cues, beds };
}

// ---------- a ready-made story to start from (the dental one, with the chosen boss) ----------
export function starterTale(owner = 'dave') {
    const name = CAST[owner]?.name || 'Dave';
    return {
        style: 'tale', owner, format: 'vertical', scenes: [
            { st: 'person', who: 'owner', emotion: 'worried', gesture: 'tool', title: 'Hands full.', bg: 'mint', narration: `${name} is busy with a client. Both hands full.` },
            { st: 'prop', prop: { kind: 'phone', state: 'ringing', text: '3' }, bubble: 'Missed call', title: 'Ring. Ring.', bg: 'sun', narration: 'The phone rings. And rings.' },
            { st: 'person', who: 'client', emotion: 'sad', gesture: 'phone', bubble: 'Voicemail...', title: 'No answer.', bg: 'orange', narration: 'A new client calls. Voicemail.' },
            { st: 'person', who: 'rival', emotion: 'smug', gesture: 'phone', bubble: 'Come in today!', title: 'Client lost.', bg: 'lilac', narration: 'So she calls the competitor.' },
            { st: 'q', bubble: 'Hi! I can book you.', title: 'Q answers.', bg: 'teal', narration: 'Here\'s what changes. Q answers every call, day or night.' },
            { st: 'person', who: 'client', emotion: 'relieved', gesture: 'phone', prop: { kind: 'calendar', text: '4 PM', state: 'done' }, bubble: 'Booked!', title: 'Booked.', bg: 'blue', accent: true, narration: 'She gets a time. Today, four p.m.' },
            { st: 'person', who: 'owner', emotion: 'happy', gesture: 'thumb', prop: { kind: 'phone', state: 'done' }, bubble: '+3 booked', title: 'Booked while\nyou work', bg: 'butter', accent: true, narration: 'Appointments get booked while you work.' },
            { st: 'end', title: 'Every call,\nanswered.', bg: 'gold', narration: 'Solutions Quasar. Every call, answered.' }
        ]
    };
}

/** What a card breaks (shown in the editor; the server checks the words with guard.js). */
export function taleIssues(v) {
    const out = [];
    (v?.scenes || []).forEach((s, i) => {
        const at = `Plan ${i + 1}`;
        const lines = String(s.title || '').split('\n').filter(x => x.trim());
        if (!lines.length) out.push(`${at} : pas de titre (l'image doit se comprendre sans le son).`);
        if (lines.length > 2) out.push(`${at} : titre sur 2 lignes au plus.`);
        lines.forEach(l => { if (l.length > 14) out.push(`${at} : « ${l} » est long pour un titre (14 caractères par ligne).`); });
        if (s.bubble && s.bubble.trim().split(/\s+/).length > 5) out.push(`${at} : bulle de plus de 5 mots.`);
        if (s.bubble && s.bubble.length > 22) out.push(`${at} : bulle trop large (22 caractères au plus).`);
        if (!String(s.narration || '').trim()) out.push(`${at} : pas de voix.`);
    });
    const last = v?.scenes?.[v.scenes.length - 1];
    if (last && last.st !== 'end') out.push('Le dernier plan devrait être la fin (le patron, Q et le site).');
    if (!(v?.scenes || []).some(s => s.st === 'q')) out.push('Il manque le plan où Q répond.');
    return out;
}
