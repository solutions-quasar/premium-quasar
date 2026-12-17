/* marketing_sound.js — cartoon sound effects and a small music bed, synthesized with Web Audio.
 * Nothing is downloaded: no licence to manage, same sound in the preview and in the exported video.
 * playCues(actx, dest, cues, at) schedules [{ t, sfx, ...opts }] from audio time `at`.
 * music(actx, dest, from, to, { style }) schedules the bed between two audio times.
 */

let noiseBuf = null;
function noise(actx) {
    if (noiseBuf && noiseBuf.sampleRate === actx.sampleRate) return noiseBuf;
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
}
function env(actx, dest, t, { gain = .2, attack = .005, hold = 0, release = .2 } = {}) {
    const g = actx.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(.0001, t + attack + hold + release);
    g.connect(dest); return g;
}
function tone(actx, dest, t, { type = 'sine', f0 = 440, f1 = null, dur = .2, gain = .2, attack = .005, vib = 0, vibRate = 8, curve = 'exp' } = {}) {
    const o = actx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) (curve === 'exp' ? o.frequency.exponentialRampToValueAtTime(f1, t + dur) : o.frequency.linearRampToValueAtTime(f1, t + dur));
    if (vib) { const l = actx.createOscillator(), lg = actx.createGain(); l.frequency.value = vibRate; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + .05); }
    o.connect(env(actx, dest, t, { gain, attack, release: Math.max(.02, dur - attack) }));
    o.start(t); o.stop(t + dur + .05);
}
function hiss(actx, dest, t, { dur = .3, gain = .2, type = 'bandpass', f0 = 800, f1 = null, q = 1, attack = .01 } = {}) {
    const s = actx.createBufferSource(); s.buffer = noise(actx);
    const f = actx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    s.connect(f); f.connect(env(actx, dest, t, { gain, attack, release: Math.max(.02, dur - attack) }));
    s.start(t, Math.random()); s.stop(t + dur + .05);
}
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export const SFX = {
    // old-school phone bell: fast trill between two pitches
    ring(a, d, t, { dur = 1.1, gain = .09 } = {}) {
        for (let i = 0; i * .045 < dur; i++) if ((i * .045) % .55 < .4) tone(a, d, t + i * .045, { type: 'square', f0: i % 2 ? 1560 : 1320, dur: .04, gain });
    },
    pop(a, d, t, { gain = .25, pitch = 1 } = {}) { tone(a, d, t, { f0: 500 * pitch, f1: 1300 * pitch, dur: .07, gain }); },
    whoosh(a, d, t, { dur = .5, gain = .35 } = {}) { hiss(a, d, t, { dur, gain, f0: 300, f1: 3200, q: 1.2, attack: dur * .6 }); },
    boing(a, d, t, { gain = .28 } = {}) { tone(a, d, t, { type: 'sine', f0: 160, f1: 420, dur: .45, gain, vib: 55, vibRate: 14 }); },
    thud(a, d, t, { gain = .5 } = {}) { tone(a, d, t, { f0: 150, f1: 45, dur: .22, gain }); hiss(a, d, t, { dur: .12, gain: .25, type: 'lowpass', f0: 600 }); },
    fall(a, d, t, { dur = .5, gain = .16 } = {}) { tone(a, d, t, { f0: 1900, f1: 320, dur, gain, vib: 25, vibRate: 9 }); },
    // slide whistle down: someone fainting
    faint(a, d, t, { gain = .17 } = {}) { tone(a, d, t, { type: 'triangle', f0: 1250, f1: 220, dur: .7, gain, vib: 30, vibRate: 7 }); },
    scratch(a, d, t, { gain = 1 } = {}) { hiss(a, d, t, { dur: .12, gain, f0: 1200, f1: 400, q: 3 }); hiss(a, d, t + .13, { dur: .16, gain, f0: 500, f1: 1600, q: 3 }); },
    // wah wah wah waaah
    sad(a, d, t, { gain = .16 } = {}) {
        [[62, .32], [61, .32], [60, .32], [59, 1]].forEach(([n, len], i) => {
            const at = t + i * .34, o = a.createOscillator(), f = a.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = NOTE(n - 12);
            if (i === 3) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = 6; lg.gain.value = 6; l.connect(lg); lg.connect(o.frequency); l.start(at); l.stop(at + len); }
            f.type = 'lowpass'; f.frequency.setValueAtTime(400, at); f.frequency.linearRampToValueAtTime(1400, at + .08); f.frequency.linearRampToValueAtTime(500, at + len);
            o.connect(f); f.connect(env(a, d, at, { gain, attack: .03, hold: len - .15, release: .12 })); o.start(at); o.stop(at + len + .05);
        });
    },
    sparkle(a, d, t, { gain = .1 } = {}) { [84, 88, 91, 96, 100].forEach((n, i) => tone(a, d, t + i * .05, { type: 'triangle', f0: NOTE(n), dur: .35, gain })); },
    ding(a, d, t, { gain = .16, note = 84 } = {}) { tone(a, d, t, { type: 'sine', f0: NOTE(note), dur: .6, gain }); tone(a, d, t, { type: 'sine', f0: NOTE(note + 19), dur: .3, gain: gain * .3 }); },
    tick(a, d, t, { gain = .08 } = {}) { tone(a, d, t, { type: 'square', f0: 2200, dur: .018, gain }); },
    question(a, d, t, { gain = .2 } = {}) { tone(a, d, t, { f0: 300, f1: 700, dur: .25, gain, curve: 'lin' }); },
    clink(a, d, t, { gain = .12 } = {}) { tone(a, d, t, { f0: 2600, dur: .25, gain }); tone(a, d, t + .02, { f0: 3700, dur: .2, gain: gain * .7 }); },
    // 8-bit sounds (pixel-art videos): square waves and noise, our own little motifs
    jump8(a, d, t, { gain = .07 } = {}) { tone(a, d, t, { type: 'square', f0: NOTE(62), f1: NOTE(79), dur: .2, gain, curve: 'lin' }); },
    coin8(a, d, t, { gain = .06 } = {}) { tone(a, d, t, { type: 'square', f0: NOTE(86), dur: .06, gain }); tone(a, d, t + .06, { type: 'square', f0: NOTE(93), dur: .28, gain }); },
    hit8(a, d, t, { gain = .08 } = {}) { tone(a, d, t, { type: 'square', f0: 520, f1: 70, dur: .4, gain }); hiss(a, d, t, { dur: .18, gain: .12, type: 'lowpass', f0: 900 }); },
    power8(a, d, t, { gain = .06 } = {}) { [60, 64, 67, 72, 64, 67, 72, 76, 67, 72, 76, 79].forEach((n, i) => tone(a, d, t + i * .045, { type: 'square', f0: NOTE(n), dur: .06, gain })); },
    flag8(a, d, t, { gain = .06 } = {}) { tone(a, d, t, { type: 'square', f0: NOTE(67), f1: NOTE(91), dur: .7, gain, curve: 'lin' }); },
    blip8(a, d, t, { gain = .05 } = {}) { tone(a, d, t, { type: 'square', f0: NOTE(84), dur: .05, gain }); },
    select8(a, d, t, { gain = .06 } = {}) { [76, 83, 88, 95].forEach((n, i) => tone(a, d, t + i * .06, { type: 'square', f0: NOTE(n), dur: i === 3 ? .35 : .07, gain })); },
    start8(a, d, t, { gain = .06 } = {}) { [72, 79, 84].forEach((n, i) => tone(a, d, t + i * .11, { type: 'square', f0: NOTE(n), dur: i === 2 ? .3 : .09, gain })); },
    clear8(a, d, t, { gain = .06 } = {}) { [[67, .12], [72, .12], [76, .12], [79, .24], [76, .12], [79, .5]].reduce((at, [n, l]) => { tone(a, d, t + at, { type: 'square', f0: NOTE(n), dur: l * .9, gain }); tone(a, d, t + at, { type: 'triangle', f0: NOTE(n - 24), dur: l * .9, gain: gain * 1.6 }); return at + l; }, 0); },
    sting(a, d, t, { gain = .14 } = {}) { [72, 76, 79, 84].forEach((n, i) => tone(a, d, t + i * .09, { type: 'triangle', f0: NOTE(n), dur: i === 3 ? .9 : .3, gain })); tone(a, d, t + .27, { f0: NOTE(48), dur: .9, gain: .18 }); },
};

export function playCues(actx, dest, cues, at = actx.currentTime) {
    for (const c of cues) { const fn = SFX[c.sfx]; if (fn) fn(actx, dest, at + c.t, c); }
}

// ---------- music bed ----------
function pluck(a, d, t, f, { gain = .07, dur = .35, bright = 2600 } = {}) {
    const o = a.createOscillator(), fl = a.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(bright, t); fl.frequency.exponentialRampToValueAtTime(300, t + dur);
    o.connect(fl); fl.connect(env(a, d, t, { gain, attack: .004, release: dur })); o.start(t); o.stop(t + dur + .05);
}
const PROG = [[48, [60, 64, 67]], [45, [57, 60, 64]], [41, [57, 60, 65]], [43, [59, 62, 67]]]; // C Am F G

/** styles: 'busy' (bouncy, a bit frantic), 'hero' (brighter, kick on every beat), 'chill' (half speed, soft), 'chip' (8-bit, pixel videos). */
export function music(actx, dest, from, to, { style = 'busy', gain = 1 } = {}) {
    if (style === 'chip' || style === 'chipmenu') return chiptune(actx, dest, from, to, gain, style === 'chipmenu');
    const bpm = style === 'chill' ? 84 : style === 'hero' ? 128 : 136, beat = 60 / bpm;
    const out = actx.createGain(); out.gain.value = gain; out.connect(dest);
    for (let i = 0, t = from; t < to - .05; i++, t = from + i * beat / 2) {
        const bar = Math.floor(i / 8) % 4, [bass, chord] = PROG[bar], eighth = i % 8;
        if (eighth % 2 === 0) tone(actx, out, t, { type: 'triangle', f0: NOTE(bass - (eighth === 4 ? 0 : 12) + (style === 'busy' && eighth === 6 ? 7 : 0)), dur: beat * .9, gain: .16 });
        if (style !== 'chill' || eighth % 2 === 0) pluck(actx, out, t, NOTE(chord[(eighth * (style === 'hero' ? 1 : 2)) % 3] + (style === 'hero' ? 12 : 0)), { gain: style === 'chill' ? .05 : .055, bright: style === 'chill' ? 1400 : 2800 });
        if (style !== 'chill') hiss(actx, out, t + (eighth % 2 ? 0 : beat / 4), { dur: .04, gain: .05, type: 'highpass', f0: 7000 });
        if (style === 'hero' ? eighth % 2 === 0 : eighth % 4 === 0) tone(actx, out, t, { f0: 120, f1: 45, dur: .12, gain: style === 'chill' ? .12 : .22 });
        if (style !== 'chill' && eighth % 4 === 2) hiss(actx, out, t, { dur: .1, gain: .1, type: 'bandpass', f0: 1800, q: .8 });
    }
    return out;
}

// 8-bit music (our own tunes on the C Am F G progression): a square-wave melody, arpeggios, a triangle bass, noise drums.
// menu = the character-select theme (calmer, no drums); otherwise the level theme.
const MELODY = [   // per bar: [index in the chord (3 = octave up, -1 = rest), length in 16ths]
    [[2, 2], [3, 2], [2, 2], [1, 2], [2, 4], [0, 4]],
    [[1, 2], [2, 2], [3, 4], [2, 2], [1, 2], [0, 4]],
    [[0, 2], [1, 2], [2, 2], [3, 2], [2, 3], [-1, 1], [1, 4]],
    [[3, 2], [2, 2], [1, 2], [2, 2], [3, 6], [-1, 2]]
];
const MENU = [[[0, 4], [2, 4], [3, 8]], [[2, 4], [1, 4], [0, 8]], [[1, 4], [2, 4], [3, 8]], [[2, 8], [1, 8]]];
function chiptune(actx, dest, from, to, gain = 1, menu = false) {
    const beat = 60 / (menu ? 112 : 150), six = beat / 4, out = actx.createGain(); out.gain.value = gain; out.connect(dest);
    const ARP = [0, 1, 2, 1, 2, 3, 2, 1];
    for (let i = 0, t = from; t < to - .05; i++, t = from + i * six) {
        const bar = Math.floor(i / 16) % 4, [bass, chord] = PROG[bar], step = i % 16, notes = [...chord, chord[0] + 12];
        if (!menu || step % 2 === 0) tone(actx, out, t, { type: 'square', f0: NOTE(notes[ARP[step % 8]] + (menu ? 12 : 0)), dur: six * .7, gain: menu ? .02 : .026 });
        if (step % 4 === 0) tone(actx, out, t, { type: 'triangle', f0: NOTE(bass - (step === 8 ? 5 : 12)), dur: beat * .85, gain: .14 });
        if (!menu && step % 2 === 0) hiss(actx, out, t, { dur: .03, gain: step % 8 === 4 ? .09 : .035, type: 'highpass', f0: step % 8 === 4 ? 2500 : 7000 });
        if (!menu && step % 8 === 0) tone(actx, out, t, { type: 'square', f0: 110, f1: 40, dur: .08, gain: .08 });
        // the melody, note by note at the start of each of its steps
        let at = 0;
        for (const [k, len] of (menu ? MENU : MELODY)[bar]) {
            if (at === step && k >= 0) tone(actx, out, t, { type: menu ? 'triangle' : 'square', f0: NOTE(notes[k] + 12), dur: six * len * .85, gain: menu ? .09 : .045, vib: menu ? 0 : 6, vibRate: 6 });
            at += len;
        }
    }
    return out;
}
