/**
 * Marketing › animated illustrations for the motion-graphic videos: one per scene (scene.art), drawn in code
 * (flat, brand accent + white, no stock image, no cost), sized to a box. Each tells the scene at a glance:
 * a ringing phone, missed calls piling up, the clock running late, a calendar filling up, Q answering…
 *   drawArt(ctx, key, box, t, accent)   ART = { key: French label }
 * Pure functions of time, like marketing_render.js.
 */
export const ART = {
    phone: 'Téléphone qui sonne', missed: 'Appels manqués (le compteur monte)', clock: 'L\'horloge tourne (il est tard)',
    calendar: 'Agenda qui se remplit (rendez-vous)', chat: 'Conversation par texto', robot: 'Q, l\'assistant IA, répond',
    night: 'Maison la nuit, téléphone allumé', money: 'Argent qui s\'envole (clients perdus)', stars: 'Avis 5 étoiles',
    website: 'Site web qui se construit', search: 'Recherche locale (carte, épingle)', paperwork: 'Pile de paperasse',
    rival: 'Le concurrent répond en premier', growth: 'Courbe qui monte', handshake: 'Client gagné (contrat signé)'
};
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k) => 1 - Math.pow(1 - clamp(k), 3);
const back = (k) => { k = clamp(k); const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const INK = '#14161c', SOFT = 'rgba(255,255,255,.08)', LINE = 'rgba(255,255,255,.9)', RED = '#ff5a5f', GREEN = '#2ecc8f';

function rr(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function fillRR(ctx, x, y, w, h, r, c) { rr(ctx, x, y, w, h, r); ctx.fillStyle = c; ctx.fill(); }
function circle(ctx, x, y, r, c) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill(); }
function ring(ctx, x, y, r, c, w) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }
function txt(ctx, s, x, y, size, c, weight = 800, align = 'center') { ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`; ctx.fillStyle = c; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y); }
function badge(ctx, x, y, r, n, c = RED) { circle(ctx, x, y, r, c); txt(ctx, String(n), x, y + r * .05, r * 1.1, '#fff', 900); }
function check(ctx, x, y, s, c) { ctx.strokeStyle = c; ctx.lineWidth = s * .22; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(x - s * .45, y); ctx.lineTo(x - s * .1, y + s * .35); ctx.lineTo(x + s * .5, y - s * .35); ctx.stroke(); }
// a phone handset (seen from the front), screen color c
function phone(ctx, x, y, s, screen, accent) {
    fillRR(ctx, x - s * .32, y - s * .58, s * .64, s * 1.16, s * .1, '#f4f5f7');
    fillRR(ctx, x - s * .27, y - s * .48, s * .54, s * .92, s * .05, screen);
    fillRR(ctx, x - s * .08, y - s * .545, s * .16, s * .03, s * .015, '#c9ccd3');
    circle(ctx, x, y + s * .51, s * .035, '#c9ccd3');
    void accent;
}
function waves(ctx, x, y, s, t, c) {
    ctx.strokeStyle = c; ctx.lineWidth = s * .05; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
        const k = (t * 1.6 + i / 3) % 1; ctx.globalAlpha = (1 - k) * .9;
        for (const dir of [-1, 1]) { ctx.beginPath(); ctx.arc(x, y, s * (.5 + k * .5), dir < 0 ? Math.PI * .8 : -Math.PI * .2, dir < 0 ? Math.PI * 1.2 : Math.PI * .2); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
}
function person(ctx, x, y, s, c) { circle(ctx, x, y - s * .28, s * .2, c); rr(ctx, x - s * .32, y - s * .02, s * .64, s * .5, s * .25); ctx.fillStyle = c; ctx.fill(); }
function q(ctx, x, y, s, t, accent) {   // Q: gold robot, screen face, antenna
    fillRR(ctx, x - s * .5, y - s * .38, s, s * .76, s * .2, accent);
    fillRR(ctx, x - s * .4, y - s * .28, s * .8, s * .5, s * .12, INK);
    const blink = (t % 3) < .12 ? .2 : 1;
    fillRR(ctx, x - s * .24, y - s * .12, s * .12, s * .16 * blink, s * .05, '#4ff0ff');
    fillRR(ctx, x + s * .12, y - s * .12, s * .12, s * .16 * blink, s * .05, '#4ff0ff');
    ctx.strokeStyle = '#4ff0ff'; ctx.lineWidth = s * .04; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(x, y + s * .04, s * .12, .2 * Math.PI, .8 * Math.PI); ctx.stroke();
    ctx.fillStyle = accent; ctx.fillRect(x - s * .02, y - s * .58, s * .04, s * .2);
    circle(ctx, x, y - s * .6, s * .07, (t * 2 % 1) < .5 ? '#4ff0ff' : '#bdf9ff');
}

const DRAW = {
    phone(ctx, s, t, a) {
        const sh = Math.sin(t * 40) * s * .02 * (Math.floor(t * 1.6) % 2 === 0 ? 1 : 0);
        waves(ctx, 0, 0, s, t, a);
        ctx.save(); ctx.translate(sh, 0); ctx.rotate(sh / s * 2);
        phone(ctx, 0, 0, s * .9, INK, a);
        circle(ctx, 0, -s * .12, s * .13, GREEN); txt(ctx, '☎', 0, -s * .11, s * .14, '#fff', 400);
        fillRR(ctx, -s * .16, s * .1, s * .32, s * .05, s * .025, 'rgba(255,255,255,.6)'); fillRR(ctx, -s * .1, s * .19, s * .2, s * .04, s * .02, 'rgba(255,255,255,.35)');
        circle(ctx, -s * .12, s * .38, s * .06, RED); circle(ctx, s * .12, s * .38, s * .06, GREEN);
        ctx.restore();
    },
    missed(ctx, s, t, a) {
        phone(ctx, 0, 0, s * .9, INK, a);
        const n = Math.min(9, 1 + Math.floor(t * 2.2));
        for (let i = 0; i < Math.min(n, 4); i++) {
            const y = -s * .3 + i * s * .17, k = ease((t - i * .45) / .3);
            ctx.globalAlpha = k; fillRR(ctx, -s * .21, y, s * .42, s * .13, s * .03, 'rgba(255,255,255,.1)');
            circle(ctx, -s * .14, y + s * .065, s * .035, RED); fillRR(ctx, -s * .08, y + s * .045, s * .22, s * .04, s * .02, 'rgba(255,255,255,.55)');
        }
        ctx.globalAlpha = 1;
        const pop = back((t % (1 / 2.2)) * 2.2 * 1.5);
        ctx.save(); ctx.translate(s * .3, -s * .5); ctx.scale(.7 + .3 * pop, .7 + .3 * pop); badge(ctx, 0, 0, s * .14, n); ctx.restore();
    },
    clock(ctx, s, t, a) {
        circle(ctx, 0, 0, s * .55, '#f4f5f7'); ring(ctx, 0, 0, s * .55, a, s * .06);
        for (let i = 0; i < 12; i++) { const an = i / 12 * Math.PI * 2; ctx.fillStyle = INK; ctx.fillRect(Math.cos(an) * s * .44 - s * .015, Math.sin(an) * s * .44 - s * .015, s * .03, s * .03); }
        const hour = 5 + Math.min(4, t * 1.4), mh = (hour % 1) * Math.PI * 2 - Math.PI / 2, hh = (hour % 12) / 12 * Math.PI * 2 - Math.PI / 2;
        ctx.strokeStyle = INK; ctx.lineCap = 'round';
        ctx.lineWidth = s * .06; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(hh) * s * .25, Math.sin(hh) * s * .25); ctx.stroke();
        ctx.lineWidth = s * .035; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(mh) * s * .38, Math.sin(mh) * s * .38); ctx.stroke();
        circle(ctx, 0, 0, s * .04, a);
        txt(ctx, `${Math.floor(hour) + 12}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`, 0, s * .78, s * .13, '#fff', 900);
    },
    calendar(ctx, s, t, a) {
        fillRR(ctx, -s * .6, -s * .5, s * 1.2, s * 1.05, s * .08, '#f4f5f7');
        fillRR(ctx, -s * .6, -s * .5, s * 1.2, s * .2, s * .08, a); ctx.fillStyle = a; ctx.fillRect(-s * .6, -s * .4, s * 1.2, s * .1);
        for (const x of [-.35, .35]) fillRR(ctx, x * s - s * .03, -s * .58, s * .06, s * .16, s * .03, INK);
        let k = 0;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
            const x = -s * .5 + c * s * .26, y = -s * .22 + r * s * .24, p = back((t - .2 - k * .22) / .35); k++;
            fillRR(ctx, x, y, s * .22, s * .2, s * .04, 'rgba(20,22,28,.08)');
            if (p > 0) { ctx.save(); ctx.translate(x + s * .11, y + s * .1); ctx.scale(p, p); fillRR(ctx, -s * .1, -s * .09, s * .2, s * .18, s * .04, GREEN); check(ctx, 0, 0, s * .1, '#fff'); ctx.restore(); }
        }
    },
    chat(ctx, s, t, a) {
        const msgs = [[-1, .7], [1, 1.1], [-1, .55], [1, .9]];
        msgs.forEach(([side, w], i) => {
            const p = back((t - .2 - i * .6) / .35); if (p <= 0) return;
            const y = -s * .5 + i * s * .3, bw = s * w * .7, x = side < 0 ? -s * .6 : s * .6 - bw;
            ctx.save(); ctx.translate(x + bw / 2, y); ctx.scale(p, p);
            fillRR(ctx, -bw / 2, -s * .11, bw, s * .22, s * .11, side < 0 ? '#f4f5f7' : a);
            for (let l = 0; l < 2; l++) fillRR(ctx, -bw / 2 + s * .06, -s * .05 + l * s * .07, (bw - s * .12) * (l ? .6 : 1), s * .035, s * .02, side < 0 ? 'rgba(20,22,28,.35)' : 'rgba(20,22,28,.45)');
            ctx.restore();
        });
        const typing = (t - .2) % 2.4 > 2;
        if (typing) for (let d = 0; d < 3; d++) circle(ctx, s * .35 + d * s * .08, s * .72, s * .025 * (1 + .4 * Math.sin(t * 10 + d)), 'rgba(255,255,255,.7)');
    },
    robot(ctx, s, t, a) {
        const bob = Math.sin(t * 3) * s * .03;
        circle(ctx, 0, 0, s * .62, 'rgba(79,240,255,.08)');
        q(ctx, -s * .12, bob, s * .7, t, a);
        ctx.save(); ctx.translate(s * .42, -s * .1 + bob); ctx.rotate(-.3);
        phone(ctx, 0, 0, s * .4, GREEN, a); ctx.restore();
        waves(ctx, s * .42, -s * .1, s * .4, t, '#4ff0ff');
        txt(ctx, '24/7', -s * .12, s * .62, s * .14, a, 900);
    },
    night(ctx, s, t, a) {
        circle(ctx, s * .45, -s * .5, s * .16, '#fff3c4'); circle(ctx, s * .52, -s * .55, s * .14, 'rgba(10,12,30,1)');
        for (let i = 0; i < 6; i++) { const tw = .4 + .6 * Math.abs(Math.sin(t * 2 + i)); ctx.globalAlpha = tw; circle(ctx, (-.6 + i * .2) * s, (-.55 + (i % 3) * .12) * s, s * .015, '#fff'); }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#2a3050'; ctx.beginPath(); ctx.moveTo(-s * .55, -s * .05); ctx.lineTo(0, -s * .45); ctx.lineTo(s * .55, -s * .05); ctx.closePath(); ctx.fill();
        fillRR(ctx, -s * .45, -s * .06, s * .9, s * .6, s * .02, '#3a4266');
        const lit = Math.floor(t * 1.6) % 2 === 0;
        fillRR(ctx, -s * .3, s * .06, s * .22, s * .2, s * .02, lit ? '#ffe08a' : '#232b4f'); fillRR(ctx, s * .08, s * .06, s * .22, s * .2, s * .02, '#ffe08a');
        fillRR(ctx, -s * .06, s * .3, s * .12, s * .24, s * .02, '#1d2b53');
        if (lit) { ctx.save(); ctx.translate(-s * .19, s * .16); phone(ctx, 0, 0, s * .14, GREEN, a); ctx.restore(); waves(ctx, -s * .19, s * .16, s * .18, t, '#ffe08a'); }
    },
    money(ctx, s, t, a) {
        for (let i = 0; i < 5; i++) {
            const k = ((t * .5 + i / 5) % 1), x = (-.4 + i * .2) * s + Math.sin(k * 6 + i) * s * .1, y = s * .5 - k * s * 1.2;
            ctx.save(); ctx.globalAlpha = 1 - k; ctx.translate(x, y); ctx.rotate(Math.sin(k * 5 + i) * .5);
            fillRR(ctx, -s * .18, -s * .1, s * .36, s * .2, s * .03, GREEN); txt(ctx, '$', 0, s * .005, s * .14, '#0b5e3f', 900);
            // wings
            ctx.fillStyle = 'rgba(255,255,255,.85)'; const f = Math.sin(t * 18 + i) * .5 + .5;
            ctx.beginPath(); ctx.ellipse(-s * .2, -s * .1, s * .1, s * .04 * (.4 + f), -.5, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(s * .2, -s * .1, s * .1, s * .04 * (.4 + f), .5, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
        void a;
    },
    stars(ctx, s, t, a) {
        for (let i = 0; i < 5; i++) {
            const x = (-.6 + i * .3) * s, p = back((t - .2 - i * .18) / .35);
            star(ctx, x, -s * .05, s * .13, 'rgba(255,255,255,.12)');
            if (p > 0) { ctx.save(); ctx.translate(x, -s * .05); ctx.scale(p, p); star(ctx, 0, 0, s * .13, a); ctx.restore(); }
        }
        txt(ctx, '5.0', 0, s * .3, s * .2, '#fff', 900);
    },
    website(ctx, s, t, a) {
        fillRR(ctx, -s * .65, -s * .5, s * 1.3, s * 1.0, s * .06, '#f4f5f7');
        fillRR(ctx, -s * .65, -s * .5, s * 1.3, s * .12, s * .06, '#dfe2e8'); ctx.fillStyle = '#dfe2e8'; ctx.fillRect(-s * .65, -s * .42, s * 1.3, s * .04);
        [RED, '#ffbd2e', GREEN].forEach((c, i) => circle(ctx, -s * .57 + i * s * .07, -s * .44, s * .022, c));
        const parts = [[-.58, -.3, 1.16, .32, a], [-.58, .07, .5, .06, INK], [-.58, .17, .4, .04, '#9aa0ab'], [-.58, .26, .22, .1, a], [.02, .07, .56, .33, '#c9ccd3']];
        parts.forEach(([x, y, w, h, c], i) => { const p = ease((t - .15 - i * .3) / .35); if (p <= 0) return; ctx.globalAlpha = p; fillRR(ctx, x * s, y * s + (1 - p) * s * .06, w * s, h * s, s * .03, c); });
        ctx.globalAlpha = 1;
    },
    search(ctx, s, t, a) {
        fillRR(ctx, -s * .62, -s * .58, s * 1.24, s * .18, s * .09, '#f4f5f7');
        ring(ctx, -s * .5, -s * .49, s * .04, '#9aa0ab', s * .02);
        const typed = clamp((t - .1) / 1);
        fillRR(ctx, -s * .42, -s * .51, s * .8 * typed, s * .045, s * .02, 'rgba(20,22,28,.55)');
        if (typed < 1 && Math.floor(t * 3) % 2) fillRR(ctx, -s * .42 + s * .8 * typed + s * .01, -s * .54, s * .012, s * .1, 0, INK);
        // map with pins
        fillRR(ctx, -s * .62, -s * .3, s * 1.24, s * .85, s * .06, '#dff3e4');
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = s * .05; ctx.beginPath(); ctx.moveTo(-s * .62, s * .1); ctx.lineTo(s * .62, -s * .05); ctx.moveTo(-s * .1, -s * .3); ctx.lineTo(s * .05, s * .55); ctx.stroke();
        [[-.35, .25, '#9aa0ab', 0], [.35, .35, '#9aa0ab', .2], [.12, -.05, a, .5]].forEach(([x, y, c, d], i) => {
            const p = back((t - 1.1 - d) / .4); if (p <= 0) return;
            const big = i === 2 ? 1.5 : 1; ctx.save(); ctx.translate(x * s, y * s - (1 - p) * s * .2); ctx.scale(big, big); pin(ctx, 0, 0, s * .08, c); ctx.restore();
        });
    },
    paperwork(ctx, s, t, a) {
        const n = Math.min(7, 1 + Math.floor(t * 2.5));
        for (let i = 0; i < n; i++) {
            const drop = ease(((t * 2.5) - i) / .8), y = s * .5 - i * s * .13 - (1 - drop) * s * .8;
            ctx.save(); ctx.translate(Math.sin(i * 2.3) * s * .06, y); ctx.rotate(Math.sin(i * 1.7) * .08);
            fillRR(ctx, -s * .4, -s * .06, s * .8, s * .12, s * .015, i % 2 ? '#f4f5f7' : '#e6e8ec');
            ctx.restore();
        }
        badge(ctx, s * .45, -s * .45, s * .12, n, a);
    },
    rival(ctx, s, t, a) {
        const p = ease((t - .2) / .8);
        person(ctx, -s * .35, s * .1, s * .7, 'rgba(255,255,255,.35)');
        person(ctx, s * .35, s * .1, s * .7, a);
        phone(ctx, -s * .05 + p * s * .25, -s * .35, s * .3, GREEN, a);
        if (t > 1.1) { const k = back((t - 1.1) / .3); ctx.save(); ctx.translate(-s * .35, -s * .35); ctx.scale(k, k); badge(ctx, 0, 0, s * .1, '✕', RED); ctx.restore(); }
    },
    growth(ctx, s, t, a) {
        ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = s * .015;
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-s * .6, s * .4 - i * s * .25); ctx.lineTo(s * .6, s * .4 - i * s * .25); ctx.stroke(); }
        const pts = [[-.6, .35], [-.3, .2], [0, .22], [.3, -.1], [.6, -.45]], p = ease((t - .2) / 1.4);
        ctx.strokeStyle = a; ctx.lineWidth = s * .06; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
        const L = pts.length - 1, upto = p * L;
        pts.forEach(([x, y], i) => { if (i > Math.ceil(upto)) return; let px = x, py = y; if (i > upto) { const [x0, y0] = pts[i - 1], f = upto - (i - 1); px = x0 + (x - x0) * f; py = y0 + (y - y0) * f; } i ? ctx.lineTo(px * s, py * s) : ctx.moveTo(px * s, py * s); });
        ctx.stroke();
        if (p >= 1) circle(ctx, .6 * s, -.45 * s, s * .06 * (1 + .15 * Math.sin(t * 6)), a);
    },
    handshake(ctx, s, t, a) {   // the contract signed: lines appear, a signature is drawn, the green stamp lands
        ctx.save(); ctx.rotate(-.06);
        fillRR(ctx, -s * .45, -s * .6, s * .9, s * 1.15, s * .04, '#f4f5f7');
        for (let i = 0; i < 5; i++) { const p = ease((t - .1 - i * .1) / .3); fillRR(ctx, -s * .33, -s * .45 + i * s * .13, s * .66 * p * (i === 4 ? .6 : 1), s * .04, s * .02, 'rgba(20,22,28,.25)'); }
        const sp = clamp((t - .7) / .7);
        ctx.strokeStyle = INK; ctx.lineWidth = s * .025; ctx.lineCap = 'round'; ctx.beginPath();
        for (let k = 0; k <= sp * 40; k++) { const x = -s * .3 + k / 40 * s * .45, y = s * .32 + Math.sin(k / 40 * 14) * s * .05 * (1 - k / 60); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.stroke();
        fillRR(ctx, -s * .33, s * .4, s * .5, s * .015, 0, 'rgba(20,22,28,.4)');
        ctx.restore();
        const st = back((t - 1.5) / .35);
        if (st > 0) { ctx.save(); ctx.translate(s * .3, s * .3); ctx.rotate(-.25); ctx.scale(1.6 - .6 * st, 1.6 - .6 * st); ctx.globalAlpha *= clamp(st * 2); circle(ctx, 0, 0, s * .2, GREEN); check(ctx, 0, 0, s * .16, '#fff'); ctx.restore(); }
        void a;
    }
};
function star(ctx, x, y, r, c) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const an = -Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(an) * rr2, y + Math.sin(an) * rr2); } ctx.closePath(); ctx.fillStyle = c; ctx.fill(); }
function pin(ctx, x, y, r, c) { ctx.beginPath(); ctx.arc(x, y - r * 1.4, r, Math.PI, 0); ctx.lineTo(x, y); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); circle(ctx, x, y - r * 1.4, r * .4, '#fff'); }

/** Draw illustration `key` centred in box, at local time t (s), entering with a pop. */
export function drawArt(ctx, key, box, t, accent = '#dfa53a') {
    const f = DRAW[key]; if (!f || box.w <= 0 || box.h <= 0) return;
    const s = Math.min(box.w, box.h) * .47, k = back(t / .5);
    ctx.save();
    ctx.globalAlpha *= clamp(t / .25);
    ctx.translate(box.x + box.w / 2, box.y + box.h / 2); ctx.scale(.6 + .4 * k, .6 + .4 * k);
    circle(ctx, 0, 0, s * 1.05, SOFT);
    f(ctx, s, Math.max(0, t), accent);
    ctx.restore();
    void LINE;
}

// pick an illustration from the scene's own words (EN, FR, ES), never the same twice in a row
const HINTS = [
    ['missed', /missed|manqu|perdid|voicemail|messagerie|buz[oó]n|unanswered|sans r[ée]ponse/],
    ['night', /\bnight|nuit|noche|11 ?p\.?m|23 ?h|midnight|minuit/],
    ['clock', /p\.m\.|\bpm\b|\bsoir|tard|\blate\b|\bhour|heure|\bhora|o'clock|\d ?h\d\d|weekend|fin de semaine/],
    ['money', /\bcost|lost|money|\$|argent|perd|dinero|revenue|revenu|co[uû]t/],
    ['rival', /competitor|concurrent|competencia|next (?:guy|one|contractor|company|firm)|someone else|another|le suivant|el siguiente|l'autre|otro/],
    ['website', /website|site web|\bsite\b|sitio|landing/],
    ['stars', /review|\bavis\b|rese[ñn]|star|[ée]toile/],
    ['search', /google|search|recherche|b[uú]squeda|\bmap\b|carte|near me|local/],
    ['paperwork', /paper|quote|soumission|invoice|factur|presupuesto|papel|admin|estimate/],
    ['growth', /grow|croiss|crec|more (?:clients|customers|jobs)|plus de clients|m[aá]s clientes/],
    ['chat', /\btext|sms|texto|message|\bchat/],
    ['calendar', /book|rendez|\brdv|\bcita|agenda|calendar|calendrier|schedul|appointment/],
    ['robot', /24\/7|\bq\b|\bai\b|\bia\b|assistant|\bagent|answers|r[ée]pond|contesta/],
    ['phone', /call|appel|llamad|phone|t[ée]l[ée]phone|tel[ée]fono|\bring|sonne|suena/]
];
const BY_TYPE = { hook: 'phone', stat: 'robot', compare: 'rival', bullets: 'paperwork', quote: 'chat', cta: 'handshake' };
export function suggestArt(scene, prev = '') {
    if (scene?.type === 'cta') return prev === 'handshake' ? 'calendar' : 'handshake';
    // the title first, then the rest of the scene
    const head = String(scene?.title || '').toLowerCase(), rest = [scene?.sub, scene?.value, ...(scene?.items || [])].join(' ').toLowerCase();
    const hits = [...HINTS.filter(([, re]) => re.test(head)), ...HINTS.filter(([, re]) => re.test(rest))].map(([k]) => k);
    return hits.find(k => k !== prev) || (BY_TYPE[scene?.type] !== prev ? BY_TYPE[scene?.type] : '') || '';
}
