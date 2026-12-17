/**
 * Marketing › voice-over of the narrated videos ("Vidéo voix off"): English only, Telnyx TTS, Katie's voice
 * (the same voice as the demo videos). One audio file per scene, kept in Storage (marketing/audio/<month>/<uuid>.mp3);
 * its length sets the length of the scene, so the picture always follows the voice.
 * Character videos: each line is said with its character's own voice (speaker → cartoon.js VOICES).
 *   narrate({ text, speaker? }) → { path, sec, usd }       (checks the caps first, records the cost)
 *   saveUpload({ dataUrl }) → { path, sec }                (a real call recording uploaded from the Studio)
 * Cost: PRICE.ttsChar (demos/cost.js) per character.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const budget = require('./budget');
const { PRICE } = require('../demos/cost');
const { VOICES } = require('./cartoon');

const VOICE = process.env.MARKETING_VOICE || process.env.DEMO_VIDEO_VOICE || 'Telnyx.Ultra.f786b574-daa5-4673-aa0c-cbe3e8534c02';   // Katie – Friendly Fixer
const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const MAX_CHARS = 700;   // one scene: 1 to 3 sentences

/** Seconds of an audio file (ffmpeg prints the duration while decoding). */
function durationOf(file) {
    return new Promise((resolve) => {
        const p = spawn(require('ffmpeg-static'), ['-i', file, '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] });
        let out = '';
        p.stderr.on('data', d => { out += d; if (out.length > 40000) out = out.slice(-20000); });
        p.on('close', () => {
            const all = [...out.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop() || /Duration: (\d+):(\d+):([\d.]+)/.exec(out);
            resolve(all ? (+all[1]) * 3600 + (+all[2]) * 60 + parseFloat(all[3]) : 0);
        });
        p.on('error', () => resolve(0));
    });
}

async function speech(text, voice = VOICE) {
    if (!process.env.TELNYX_API_KEY) throw err('Clé Telnyx manquante sur le serveur.', 500);
    let last;
    for (let i = 0; i < 3; i++) {
        try {
            const r = await fetch('https://api.telnyx.com/v2/text-to-speech/speech', {
                method: 'POST', headers: { Authorization: `Bearer ${process.env.TELNYX_API_KEY}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ text, voice, language: 'en-US' })
            });
            if (!r.ok) throw new Error(`Voix ${r.status} : ${(await r.text()).slice(0, 160)}`);
            return Buffer.from(await r.arrayBuffer());
        } catch (e) { last = e; await sleep(700 * (i + 1)); }
    }
    throw last;
}

/** The voice of one scene. deps: { db, admin } (Storage through admin). */
async function narrate(deps, { text, speaker = '' }, user) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
    if (!text) throw err('Rien à dire : la narration est vide.');
    await budget.assertBudget(deps.db);
    const buf = await speech(text, VOICES[String(speaker)] || VOICE);
    const tmp = path.join(os.tmpdir(), `mk-voice-${crypto.randomUUID()}.mp3`);
    fs.writeFileSync(tmp, buf);
    let sec = 0;
    try { sec = await durationOf(tmp); } finally { fs.rm(tmp, () => { }); }
    if (!sec) sec = Math.max(1.5, text.split(/\s+/).length / 2.6);   // ~155 words a minute when ffmpeg cannot tell
    const usd = Math.round(text.length * PRICE.ttsChar * 10000) / 10000;
    await budget.record(deps.db, usd, 'voice', deps.admin).catch(e => console.error('[Marketing] coût non enregistré :', e.message));
    const file = `marketing/audio/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.mp3`;
    await deps.admin.storage().bucket(BUCKET).file(file).save(buf, { resumable: false, metadata: { contentType: 'audio/mpeg', metadata: { createdBy: user?.email || user?.uid || '' } } });
    return { path: file, sec: Math.round(sec * 100) / 100, text, usd };
}

async function readAudio(deps, p, res) {
    p = String(p || '');
    const m = /^marketing\/(audio|calls)\/[\w-]+\/[\w-]+\.(mp3|m4a|wav|ogg|webm)$/.exec(p);
    if (!m) throw err('Son introuvable.', 404);
    const [buf] = await deps.admin.storage().bucket(BUCKET).file(p).download().catch(() => { throw err('Son introuvable.', 404); });
    res.set('Content-Type', AUDIO_TYPES[m[2]]);
    res.set('Cache-Control', 'private, max-age=86400');
    res.send(buf);
}

const AUDIO_TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm' };
const EXT_OF = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm' };

/** A real call recording for a character video (the Studio asks Benjamin to confirm he may publish it). Kept in marketing/calls/. */
async function saveUpload(deps, { dataUrl }, user) {
    const m = /^data:(audio\/[\w.+-]+)(?:;[\w=.-]+)*;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    const ext = m && EXT_OF[m[1].toLowerCase()];
    if (!ext) throw err('Fichier audio non pris en charge (MP3, M4A, WAV, OGG ou WebM).');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 8 * 1024 * 1024) throw err('Fichier trop lourd (8 Mo au plus).');
    const tmp = path.join(os.tmpdir(), `mk-call-${crypto.randomUUID()}.${ext}`);
    fs.writeFileSync(tmp, buf);
    let sec = 0;
    try { sec = await durationOf(tmp); } finally { fs.rm(tmp, () => { }); }
    if (sec > 125) throw err('Appel trop long (2 min au plus) : gardez le passage utile.');
    const file = `marketing/calls/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
    await deps.admin.storage().bucket(BUCKET).file(file).save(buf, { resumable: false, metadata: { contentType: AUDIO_TYPES[ext], metadata: { createdBy: user?.email || user?.uid || '' } } });
    return { path: file, sec: Math.round(sec * 100) / 100 };
}

module.exports = { narrate, readAudio, saveUpload, durationOf, VOICE, VOICES, MAX_CHARS };
