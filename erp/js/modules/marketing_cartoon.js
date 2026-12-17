/**
 * Marketing › character videos ("Vidéo personnages"): the recurring Quasar cast (marketing_cast.js) acting short episodes.
 * A character video is a video spec with style 'cartoon':
 *   { format, accent, style: 'cartoon', theme: 'light' | 'gold', owner: 'dave' | 'priya' | …, scenes: [scene…] }
 *   scene = { beat, title, sub, chip, burst, value, speaker, narration, cast: [{ id, mood, pose }], seconds,
 *             audioPath, audioSec, audioText, audioSpeaker,          (the spoken line, in the speaker's own voice)
 *             callPath, callSec, callPeaks[], items[] }             ("realcall": a real recording + its captions)
 * Each beat has its own choreography, so any episode the AI writes looks directed:
 *   hook    the phone screams, no title (the first second decides if people stay)
 *   chaos   the owner juggles everything at once          fail     the missed calls pile up, Ringo faints
 *   rescue  Q flies in with its cape                       magic    the calendar fills itself
 *   payoff  the owner gets the evening back                talk     the cast talks (any characters, any moods)
 *   realcall  a real call recording (uploaded) with its captions: never a made-up call
 * Everything (text, faces, props) stays inside the Reels safe zone. Pure functions of (spec, t), like marketing_render.js.
 *   drawCartoon(ctx, spec, t, { brand })  → the frame at t seconds
 *   cartoonAudio(spec) → { cues: [{ t, sfx, … }], beds: [[from, to, style]] }   (marketing_sound.js plays them)
 */
import { CAST, THEMES, drawCharacter, drawProp, drawBubble, drawSpeedLines, drawImpact, drawBackdrop } from './marketing_cast.js?v=3';
import { BEATS, voiceAt, sceneSeconds, captionsOf, videoSize } from './marketing_render.js?v=10';

export const BEAT_LABEL = {
    hook: 'Accroche (le téléphone hurle)', chaos: 'Le patron est débordé', fail: 'Appels manqués (Ringo s\'évanouit)', rescue: 'Q arrive à la rescousse',
    magic: 'Le calendrier se remplit', payoff: 'La soirée retrouvée (fin)', talk: 'Dialogue', realcall: 'Vrai appel (enregistrement)'
};
export const OWNERS = Object.keys(CAST).filter((id) => CAST[id].family && !CAST[id].retired);   // retired owners still play in older episodes

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k) => 1 - Math.pow(1 - clamp(k), 3);
const back = (k) => { k = clamp(k); const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const HEIGHT = { ringo: 210, q: 300 };   // feet → top of the head at scale 1 (where a speech bubble points)

/** The scene playing at t, and the time inside it. */
function sceneAt(spec, t) {
    const list = spec?.scenes || [];
    let start = 0;
    for (let i = 0; i < list.length; i++) {
        const d = sceneSeconds(list[i]);
        if (t < start + d || i === list.length - 1) return { i, sc: list[i], u: Math.max(0, t - start), dur: d, start };
        start += d;
    }
    return { i: 0, sc: null, u: 0, dur: 1, start: 0 };
}

/** When the spoken line of a scene runs (seconds inside the scene). */
function voiceWindow(sc) {
    if (!sc?.narration) return null;
    const from = voiceAt(sc), len = Number(sc.audioSec) > 0 ? Number(sc.audioSec) : sc.narration.split(/\s+/).length / 2.6;
    return { from, to: from + len };
}
/** fail: Ringo faints once the line is said (2.8 s without a line). */
const faintAt = (sc) => { const v = voiceWindow(sc); return v ? Math.max(1.4, v.to + .15) : 2.8; };
/** rescue: Ringo comes back to life after Q's line. */
const reviveAt = (sc) => { const v = voiceWindow(sc); return v ? Math.max(2.4, v.to + .1) : 2.4; };
const CAL_FROM = .7, CAL_LEN = 2.2;

// Walter (funeral homes): always calm and respectful, no slapstick
const isCalm = (owner) => owner === 'walter';
function ownerMood(S, mood) {
    if (!S.calm) return mood;
    return { shocked: 'worried', stressed: 'worried', surprised: 'worried', chill: 'relieved', sleep: 'relieved' }[mood] || mood;
}
function ownerPose(S, pose) { return S.calm && ['panic', 'juggle', 'facepalm', 'cheer'].includes(pose) ? 'idle' : pose; }

/** Draws a character and remembers where its head is (for the speech bubble). */
function put(S, id, o) {
    const human = !!CAST[id]?.family;
    const opt = { t: S.T, ...o, scale: (o.scale || 1) * S.k, talk: o.talk || S.talking === id };
    if (human) { opt.mood = ownerMood(S, opt.mood || 'happy'); opt.pose = ownerPose(S, opt.pose || 'idle'); }
    drawCharacter(S.ctx, id, opt);
    S.spots[id] = { x: o.x, top: o.y - (HEIGHT[id] || 290) * opt.scale };
}

function title(S, text, at, sub) {
    const { ctx, w, TOP, u, th } = S, theme = THEMES[th], k = ease((u - at) / .4), lines = String(text || '').split('\n').filter(Boolean);
    const bottom = TOP + 66 + Math.max(0, lines.length - 1) * 50 + 44;
    if (lines.length || sub) S.textBottom = Math.max(S.textBottom, lines.length ? bottom - 26 : TOP + 34);
    if (u < at || (!lines.length && !sub)) return lines.length ? bottom : TOP + 40;
    ctx.save(); ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.fillStyle = theme.text;
    lines.forEach((l, i) => {
        let fs = 44; do { ctx.font = `700 ${fs}px ${theme.font}`; fs -= 2; } while (ctx.measureText(l).width > w - 70 && fs > 24);
        ctx.fillText(l, w / 2, TOP + 66 + i * 50 + (1 - k) * 14);
    });
    if (sub) { ctx.font = `700 20px ${theme.font}`; ctx.fillStyle = th === 'gold' ? S.accent : '#EF476F'; ctx.fillText(String(sub).toUpperCase(), w / 2, TOP + 22); }
    ctx.restore();
    return bottom;
}

function chip(S, text, at, y0) {
    const { ctx, w, u, th } = S, theme = THEMES[th], k = ease((u - at) / .35);
    if (!text) return;
    S.textBottom = Math.max(S.textBottom, y0 + 30);
    if (u < at) return;
    ctx.save(); ctx.globalAlpha = k;
    let fs = 30; do { ctx.font = `700 ${fs}px ${theme.font}`; fs -= 2; } while (ctx.measureText(text).width + 56 > w - 80 && fs > 16);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const cw = ctx.measureText(text).width + 50, y = y0 + (1 - k) * 14;
    ctx.beginPath(); ctx.roundRect(w / 2 - cw / 2, y - 28, cw, 56, 28); ctx.fillStyle = th === 'gold' ? S.accent : theme.chip;
    ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 16; ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = theme.chipText; ctx.fillText(text, w / 2, y + 1); ctx.restore();
}

function wrap(ctx, text, maxW, max = 3) {
    const words = String(text).split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    for (const wd of words) {
        const next = cur ? `${cur} ${wd}` : wd;
        if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines.slice(0, max);
}

/** The speech bubble of the character who talks: over its head, or beside it when the title is in the way (always inside the safe zone). */
function speech(S, id, text, k) {
    if (!text || k <= 0) return;
    const { ctx, w, TOP, th } = S, font = THEMES[th].font;
    const spot = S.spots[id] || { x: w / 2, top: S.mid };
    ctx.save();
    ctx.font = `700 25px ${font}`;
    const size = (maxW) => { const l = wrap(ctx, text, maxW); return { lines: l, bw: Math.max(...l.map((x) => ctx.measureText(x).width)) + 44, bh: l.length * 31 + 26 }; };
    let { lines, bw, bh } = size(300);
    const lh = 31, free = S.textBottom + 8;
    const above = spot.top - 34 - bh >= free;
    let x, y, dir = 0;
    if (above) { x = clamp(spot.x, 16 + bw / 2, w - 16 - bw / 2); y = spot.top - 34 - bh / 2; }
    else {
        ({ lines, bw, bh } = size(200));
        dir = spot.x < w / 2 ? 1 : -1;
        x = clamp(spot.x + dir * (bw / 2 + 52 * S.k), 16 + bw / 2, w - 16 - bw / 2);
        y = Math.min(S.floor - bh / 2 - 40, Math.max(free + bh / 2, spot.top + 26));
    }
    const pop = k < 1 ? Math.sin(k * Math.PI * .5) * (1 + .2 * Math.sin(k * Math.PI)) : 1;
    ctx.translate(x, y); ctx.scale(pop, pop);
    ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = '#1d2b53'; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 24); ctx.fill(); ctx.stroke();
    if (above) {
        const tx = clamp(spot.x - x, -bw / 2 + 30, bw / 2 - 30);
        ctx.beginPath(); ctx.moveTo(tx - 13, bh / 2 - 3); ctx.lineTo(tx + Math.sign(spot.x - x) * 10, bh / 2 + 24); ctx.lineTo(tx + 13, bh / 2 - 3); ctx.fill(); ctx.stroke();
        ctx.fillRect(tx - 10, bh / 2 - 8, 20, 6);
    } else {   // tail on the side, towards the face
        const ex = -dir * bw / 2, ty = clamp(spot.top + 50 - y, -bh / 2 + 18, bh / 2 - 18);
        ctx.beginPath(); ctx.moveTo(ex + dir * 3, ty - 12); ctx.lineTo(ex - dir * 26, ty + 8); ctx.lineTo(ex + dir * 3, ty + 12); ctx.fill(); ctx.stroke();
        ctx.fillRect(ex + (dir > 0 ? 0 : -6), ty - 9, 6, 18);
    }
    ctx.fillStyle = '#1d2b53'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, 0, -bh / 2 + 13 + lh / 2 + i * lh + 1));
    ctx.restore();
}

function backdrop(S, zoom = 1, sx = 0, sy = 0) {
    const { ctx, w, h, mid } = S;
    ctx.translate(w / 2 + sx, mid + sy); ctx.scale(zoom, zoom); ctx.translate(-w / 2, -mid);
    drawBackdrop(ctx, w, h, S.th, S.T, S.floor);
}

// ---------- the beats ----------
const DRAW = {
    hook(S) {
        const { ctx, w, floor, TOP, u, sc, T } = S, k = clamp(u / .25);
        backdrop(S);
        put(S, 'ringo', { x: w / 2 + Math.sin(T * 50) * 6, y: floor, scale: 1.45 * (.6 + .4 * back(k)), mood: 'ringing', count: 1 + Math.floor(u * 6) });
        const burst = sc.burst || (sc.narration ? '' : 'RING RING RING!');
        if (burst) { S.textBottom = TOP + 125; drawBubble(ctx, { x: w / 2, y: TOP + 70, text: burst, kind: 'burst', k: clamp((u - .1) / .2), t: T, scale: .8, font: THEMES[S.th].font }); }
    },
    chaos(S) {
        const { ctx, w, floor, u, sc, T, owner } = S;
        backdrop(S);
        const y = title(S, sc.title, .15, sc.sub);
        const dx = w * .4, scl = .88;
        if (S.calm) {
            put(S, owner, { x: w * .34, y: floor, scale: scl, mood: 'worried', pose: 'hold', hold: CAST[owner].prop });
            put(S, 'ringo', { x: w * .74, y: floor, scale: .62, mood: 'ringing', count: 3 + Math.floor(u) });
        } else {
            put(S, owner, { x: dx, y: floor, scale: scl, mood: 'stressed', pose: 'juggle' });
            const top = floor - 250 * scl * S.k;
            [CAST[owner].prop || 'mug', 'mug', 'ringo'].forEach((id, i) => {
                const p = (T * 1.25 + i / 3) % 1, x = dx + Math.cos(Math.PI * p) * 85 * S.k, yy = top - 10 - Math.sin(Math.PI * p) * 70 * S.k, r = p * Math.PI * 2;
                if (id === 'ringo') drawCharacter(ctx, 'ringo', { x, y: yy + 50, scale: .32 * S.k, t: T, mood: 'ringing', count: 7 + Math.floor(u * 2), rot: Math.sin(p * Math.PI * 2) * .5 });
                else drawProp(ctx, id, { x, y: yy + 25, scale: .6 * S.k, t: T, rot: id === 'mug' ? Math.sin(r) * .4 : r });
            });
            const burst = sc.burst || 'RING!';
            drawBubble(ctx, { x: w * .8, y: floor - 190 * S.k, text: burst, kind: 'burst', k: clamp((u - 1) / .3), t: T, scale: .62, font: THEMES[S.th].font });
        }
        chip(S, sc.chip, .7, y);
    },
    fail(S) {
        const { ctx, w, floor, TOP, u, sc, T, owner } = S, at = faintAt(sc), fall = clamp(u / .45), faint = S.calm ? 0 : clamp((u - at) / .35);
        let zoom = 1, sx = 0, sy = 0;
        if (!S.calm && u >= at && u < at + 1.7) { const d = u - at; zoom = 1 + .12 * ease(d / .25); const m = Math.max(0, 1 - d / .7); sx = Math.sin(T * 70) * 12 * m; sy = Math.cos(T * 61) * 9 * m; }
        backdrop(S, zoom, sx, sy);
        title(S, sc.title, .2, sc.sub);
        const m = /(\d+)\s*(\+?)/.exec(sc.value || ''), target = m ? Number(m[1]) : 0;
        const count = target ? Math.min(target, Math.round(Math.min(12, target) + Math.pow(clamp(u / Math.min(2.6, at - .2)), 2) * (target - Math.min(12, target)))) : 0;
        if (m) S.textBottom = Math.max(S.textBottom, TOP + 172);
        if (m && u > .2) {
            ctx.save(); ctx.font = `700 84px ${THEMES[S.th].font}`; ctx.textAlign = 'center'; ctx.fillStyle = '#E63946'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.lineJoin = 'round';
            const big = count >= target ? 1 + .12 * Math.sin(T * 14) : 1; ctx.translate(w / 2, TOP + 150); ctx.scale(big, big);
            const s = count >= target ? `${target}${m[2]}` : String(count); ctx.strokeText(s, 0, 0); ctx.fillText(s, 0, 0); ctx.restore();
        }
        const ry = floor - (1 - fall * fall) * 600, land = u > .45 && u < .75 ? 1 - .25 * Math.sin((u - .45) / .3 * Math.PI) : 1;
        if (!S.calm) drawImpact(ctx, w * .76, floor, (u - .45) / .4);
        put(S, 'ringo', { x: w * .78, y: S.calm ? floor : ry, scale: .78, mood: u < at ? 'ringing' : S.calm ? 'sad' : 'ko', count: count || 9, rot: -faint * Math.PI / 2 * .96, squash: S.calm ? 1 : land });
        put(S, owner, { x: w * .28, y: floor, scale: .88, mood: u < at ? 'worried' : 'shocked', pose: u < at ? 'facepalm' : 'panic' });
        const burst = sc.burst || (S.calm ? '' : 'NOOO!');
        if (burst) drawBubble(ctx, { x: w * .62, y: floor - 220 * S.k, text: burst, kind: S.calm ? 'speech' : 'burst', k: clamp((u - at - .2) / .25), t: T, scale: .7, font: THEMES[S.th].font });
    },
    rescue(S) {
        const { ctx, w, floor, u, sc, T, owner } = S, fly = ease(u / .9), rv = reviveAt(sc), stand = clamp((u - rv) / .4);
        backdrop(S);
        title(S, sc.title, 1, sc.sub);
        put(S, 'ringo', { x: w * .56, y: floor, scale: .66, mood: u < rv ? 'ko' : 'love', count: 99, rot: -(1 - stand) * Math.PI / 2 * .96, squash: stand > 0 && stand < 1 ? 1.15 : 1 });
        put(S, owner, { x: w * .2, y: floor, scale: .84, mood: u < rv + .2 ? 'surprised' : 'happy', pose: 'idle' });
        const qx = w * (1.25 - .45 * fly), qy = (floor - 26) - (1 - fly) * 640;
        const land = u > .9 && u < 1.25 ? 1 - .28 * Math.sin((u - .9) / .35 * Math.PI) : 1;
        if (u < .9) drawSpeedLines(ctx, qx, qy - 140 * S.k, Math.atan2(640, -w * .45), T, 100, S.th === 'gold' ? S.accent : '#ffffff');
        drawImpact(ctx, w * .8, floor, (u - .9) / .45);
        put(S, 'q', { x: qx, y: qy, scale: .8, mood: u < 1.5 ? 'happy' : 'cool', pose: u > rv ? 'point' : 'idle', cape: true, squash: land, flip: u > rv });
        if (sc.burst && !sc.narration) speech(S, 'q', sc.burst, clamp((u - 1.5) / .25));
    },
    magic(S) {
        const { w, floor, u, sc, T, owner } = S, end = CAL_FROM + CAL_LEN;
        backdrop(S);
        const y = title(S, sc.title, .1, sc.sub);
        drawProp(S.ctx, 'calendar', { x: w / 2, y: floor - 8, scale: .58 * S.k * back((u - .2) / .4), t: T, k: clamp((u - CAL_FROM) / CAL_LEN) });
        put(S, owner, { x: w * .16, y: floor, scale: .76, mood: u < end - .3 ? 'surprised' : 'shocked', pose: 'idle' });
        put(S, 'q', { x: w * .85, y: floor - 24, scale: .7, mood: 'focused', pose: 'point', flip: true, talk: u > .6 && u < end });
        if (sc.burst && S.talking !== owner) speech(S, owner, sc.burst, clamp((u - end - .1) / .25));
        chip(S, sc.chip, .8, y);
    },
    payoff(S) {
        const { w, floor, sc, owner } = S;
        backdrop(S);
        const y = title(S, sc.title, .1, sc.sub);
        put(S, owner, S.calm ? { x: w * .25, y: floor, scale: .86, mood: 'relieved', pose: 'hold', hold: 'mug' } : { x: w * .25, y: floor, scale: .86, mood: 'chill', pose: 'hold', hold: 'lemonade' });
        put(S, 'ringo', { x: w * .53, y: floor, scale: .6, mood: S.calm ? 'calm' : 'sleep' });
        put(S, 'q', { x: w * .8, y: floor - 24, scale: .72, mood: 'proud', pose: S.calm ? 'idle' : 'cheer' });
        chip(S, sc.chip || `${S.brandName} · solutionsquasar.ca`, 1.1, y);
    },
    talk(S) {
        const { w, floor, sc, owner } = S;
        backdrop(S);
        const y = title(S, sc.title, .1, sc.sub);
        let cast = (sc.cast || []).filter((c) => CAST[c?.id]).slice(0, 3);
        if (!cast.length) cast = [{ id: owner, mood: 'happy' }, { id: 'q', mood: 'happy' }];
        const n = cast.length, xs = n === 1 ? [.5] : n === 2 ? [.27, .73] : [.2, .5, .8];
        cast.forEach((c, i) => put(S, c.id, { x: w * xs[i], y: c.id === 'q' ? floor - 24 : floor, scale: n === 3 ? .7 : .82, mood: c.mood || 'happy', pose: c.pose || 'idle', flip: xs[i] > .5 && c.id !== 'ringo', count: 3, hold: c.pose === 'hold' ? (CAST[c.id].prop || 'mug') : undefined }));
        chip(S, sc.chip, .6, y);
    },
    realcall(S) {
        const { ctx, w, TOP, BOT, u, sc, T, th } = S, font = THEMES[th].font, gold = th === 'gold';
        backdrop(S);
        title(S, sc.title, .1, sc.sub || 'Real call · shared with permission');
        // the phone card
        const cw = 410, ch = Math.min(330, BOT - TOP - 190), cx = 22, cy = TOP + 120;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 24; ctx.fillStyle = '#10131a';
        ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 34); ctx.fill(); ctx.shadowBlur = 0;
        ctx.strokeStyle = gold ? S.accent : '#1d2b53'; ctx.lineWidth = 4; ctx.stroke();
        const live = u >= .6 && u < .6 + (Number(sc.callSec) || 0);
        ctx.fillStyle = live ? '#22c55e' : '#94a3b8'; ctx.beginPath(); ctx.arc(cx + 34, cy + 36, 7 + (live ? Math.sin(T * 6) * 1.5 : 0), 0, 7); ctx.fill();
        ctx.font = `700 19px ${font}`; ctx.fillStyle = '#e2e8f0'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        const el = clamp(u - .6, 0, Number(sc.callSec) || 0);
        ctx.fillText(live ? 'Answered by Q' : el > 0 ? 'Call ended' : 'Incoming call', cx + 52, cy + 37);
        ctx.textAlign = 'right'; ctx.fillStyle = '#94a3b8'; ctx.fillText(`${Math.floor(el / 60)}:${String(Math.floor(el % 60)).padStart(2, '0')}`, cx + cw - 26, cy + 37);
        // waveform: the recording's own peaks, the played part in colour
        const peaks = Array.isArray(sc.callPeaks) && sc.callPeaks.length ? sc.callPeaks : Array.from({ length: 48 }, (_, i) => .25 + .2 * Math.abs(Math.sin(i * 1.7)));
        const n = peaks.length, bwid = (cw - 56) / n, played = (Number(sc.callSec) || 1) > 0 ? el / (Number(sc.callSec) || 1) : 0, wy = cy + 100;
        peaks.forEach((p, i) => {
            const bh = Math.max(4, Math.min(1, Number(p) || 0) * 64) * (live && Math.abs(i / n - played) < .04 ? 1 + .25 * Math.sin(T * 30 + i) : 1);
            ctx.fillStyle = i / n <= played ? (gold ? S.accent : '#EF476F') : '#334155';
            ctx.fillRect(cx + 28 + i * bwid, wy - bh / 2, Math.max(2, bwid - 3), bh);
        });
        // captions typed by Benjamin, timed over the recording ("Q: …" / "Caller: …")
        const lines = (sc.items || []).filter(Boolean), total = lines.reduce((s, l) => s + l.length + 8, 0) || 1, sec = Number(sc.callSec) || 0;
        let at = .6, cur = null;
        for (const l of lines) { const d = (l.length + 8) / total * sec; if (u >= at && u < at + d) cur = l; at += d; }
        if (cur) {
            const mm = /^\s*([^:]{1,18}):\s*(.+)$/.exec(cur), who = mm ? mm[1].trim() : '', said = mm ? mm[2] : cur;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            if (who) { ctx.font = `700 16px ${font}`; ctx.fillStyle = /^q$/i.test(who) ? (gold ? S.accent : '#FFD166') : '#93c5fd'; ctx.fillText(who.toUpperCase(), cx + cw / 2, wy + 64); }
            ctx.font = `700 24px ${font}`; ctx.fillStyle = '#fff';
            wrap(ctx, `“${said}”`, cw - 50, 4).forEach((l, i) => ctx.fillText(l, cx + cw / 2, wy + 96 + i * 30));
        }
        ctx.restore();
        S.talking = cur && /^\s*q\s*:/i.test(cur) ? 'q' : null;
        put(S, 'q', { x: w - 52, y: cy + ch, scale: .4, mood: 'focused', pose: 'idle', flip: true });
    }
};

export function drawCartoon(ctx, spec, t, { brand } = {}) {
    const { W, H } = videoSize(spec), L = W / 540, w = 540, h = H / L, vertical = H > W;
    const { sc, u, dur, i } = sceneAt(spec, t);
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.scale(L, L);
    const TOP = vertical ? h * .14 : h * .05, BOT = vertical ? h * .65 : h * .95, th = spec?.theme === 'gold' ? 'gold' : 'light';
    const owner = CAST[spec?.owner]?.family ? spec.owner : 'dave';
    const S = {
        ctx, w, h, TOP, BOT, floor: BOT - 6, mid: (TOP + BOT) / 2, th, T: t, u, dur, sc: sc || { beat: 'hook' }, owner, calm: isCalm(owner),
        k: clamp((BOT - TOP) / 490, .5, 1.1), spots: {}, accent: /^#[0-9a-f]{6}$/i.test(spec?.accent || '') ? spec.accent : '#dfa53a',
        brandName: brand?.name || 'Solutions Quasar', talking: null, textBottom: TOP
    };
    const vw = voiceWindow(S.sc);
    if (vw && u >= vw.from && u < vw.to) S.talking = S.sc.speaker || null;
    ctx.save();
    (DRAW[S.sc.beat] || DRAW.talk)(S);
    ctx.restore();
    // the line being said, in the speaker's bubble (the subtitles of a character video)
    if (S.sc.speaker && S.sc.narration && S.sc.beat !== 'realcall') {
        const cur = captionsOf(S.sc).find((c) => u >= c.from - .05 && u < c.to + .25);
        if (cur) speech(S, S.sc.speaker, cur.text, clamp((u - cur.from + .05) / .18));
    }
    ctx.restore();
    // quick flash at each cut
    if (i > 0 && u < .18) { ctx.save(); ctx.globalAlpha = 1 - u / .18; ctx.fillStyle = th === 'gold' ? '#0b0c0e' : '#ffffff'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    void dur;
}

/** Sound effects and music beds of a character video, on its timeline (seconds from the start). */
export function cartoonAudio(spec) {
    const cues = [], beds = [], owner = CAST[spec?.owner]?.family ? spec.owner : 'dave', calm = isCalm(owner);
    const bed = (a, b, style) => { const last = beds[beds.length - 1]; if (last && last[2] === style && Math.abs(last[1] - a) < .05) last[1] = b; else if (b - a > .4) beds.push([a, b, style]); };
    let s = 0;
    (spec?.scenes || []).forEach((sc, i) => {
        const d = sceneSeconds(sc), c = (t, sfx, o = {}) => { if (t < d) cues.push({ t: s + t, sfx, ...o }); };
        if (i > 0 && sc.beat !== 'rescue') c(0, 'whoosh', { dur: .22, gain: .25 });
        switch (sc.beat) {
            case 'hook': c(0, 'ring', { dur: Math.min(d - .05, 1.2), gain: .11 }); break;
            case 'chaos':
                if (!calm) { for (let t = .35, k = 0; t < d - .2; t += .8, k++) c(t, 'pop', { pitch: k % 2 ? 1.25 : 1, gain: .16 }); }
                c(1.1, 'ring', { dur: .45, gain: .05 }); c(2.5, 'ring', { dur: .45, gain: .05 });
                bed(s, s + d, calm ? 'chill' : 'busy'); break;
            case 'fail': {
                const at = faintAt(sc);
                if (!calm) {
                    c(0, 'fall', { dur: .45 }); c(.45, 'thud'); c(.47, 'boing');
                    const m = /(\d+)/.exec(sc.value || ''), target = m ? Number(m[1]) : 0;
                    if (target) for (let t = .3; t < Math.min(2.6, at - .2); t += .18) c(t, 'tick');
                    c(at, 'scratch'); c(at + .05, 'faint'); c(at + .3, 'sad'); c(at + .4, 'thud', { gain: .35 });
                    bed(s, s + at, 'busy');
                } else { c(.2, 'ring', { dur: .45, gain: .05 }); bed(s, s + d, 'chill'); }
                break;
            }
            case 'rescue': {
                const rv = reviveAt(sc);
                c(0, 'whoosh', { dur: .9, gain: .4 }); c(.9, 'thud'); c(.92, 'boing'); c(1.5, 'sparkle'); c(rv, 'pop', { pitch: 1.4 }); c(rv + .4, 'sparkle', { gain: .07 });
                bed(s + 1.1, s + d, 'hero'); break;
            }
            case 'magic':
                c(.22, 'boing', { gain: .2 });
                [79, 81, 83, 84, 86, 88].forEach((note, k) => c(CAL_FROM + (k + .05) * CAL_LEN / 6, 'ding', { note }));
                if (sc.burst) c(CAL_FROM + CAL_LEN + .1, 'question');
                bed(s, s + d, 'hero'); break;
            case 'payoff': c(.2, 'clink'); c(1.1, 'sting'); bed(s, s + d, 'chill'); break;
            case 'realcall': c(0, 'ring', { dur: .5, gain: .06 }); break;
            default: if (sc.narration) c(voiceAt(sc), 'pop', { gain: .12 }); bed(s, s + d, 'chill');
        }
        s += d;
    });
    return { cues, beds };
}

/** A new scene of the given beat, with the texts it needs (the Studio's "Ajouter une scène"). */
export function blankBeat(beat, owner = 'dave') {
    const base = { beat, type: 'hook', title: '', sub: '', chip: '', burst: '', value: '', speaker: '', narration: '', cast: [], items: [], seconds: BEATS[beat]?.min || 3 };
    if (beat === 'chaos') Object.assign(base, { title: `${CAST[owner].name} is a little busy.`, chip: 'Owner. Boss. Receptionist.' });
    if (beat === 'fail') Object.assign(base, { title: 'Missed calls:', value: '99+', speaker: owner, narration: 'Not again!' });
    if (beat === 'rescue') Object.assign(base, { title: 'Meet Q.', sub: 'Solutions Quasar', speaker: 'q', narration: 'Relax. I got this.' });
    if (beat === 'magic') Object.assign(base, { title: 'Q books the jobs.', chip: 'Answers. Books. Follows up. 24/7.', burst: 'It booked them?!' });
    if (beat === 'payoff') Object.assign(base, { title: `${CAST[owner].name} gets the evening back.`, chip: 'Solutions Quasar · Never miss a call' });
    if (beat === 'talk') Object.assign(base, { cast: [{ id: owner, mood: 'worried', pose: 'idle' }, { id: 'q', mood: 'happy', pose: 'wave' }], speaker: 'q', narration: 'Hi! I answer your calls, day and night.' });
    if (beat === 'realcall') Object.assign(base, { title: 'A real call, answered by Q.', items: [] });
    return base;
}

/** A first episode to start from in the Studio (no AI): the classic missed-call story. */
export function starterEpisode(owner = 'dave') {
    return ['hook', 'chaos', 'fail', 'rescue', 'magic', 'payoff'].map((b) => blankBeat(b, owner));
}
