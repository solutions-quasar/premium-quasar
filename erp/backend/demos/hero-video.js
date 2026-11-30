/**
 * Hero video compression (ERP › Démos Web): compresses an uploaded raw video in Storage (or a public HTTPS video URL)
 * into a silent 720p H.264 MP4 capped at 5 seconds (+ faststart) and extracts a WebP poster (a representative frame, never a black first frame).
 * keepSource: the whole upload (up to 60 s) is also kept, lighter, so the team can later pick another part of it.
 * start / end (seconds): the part of the video used as the hero (cut from videoUrl, usually that kept source).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const axios = require('axios');
const ffmpegPath = require('ffmpeg-static');
const { admin, db } = require('../firebase-admin');

const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

async function upload(file, dest, contentType) {
    const token = crypto.randomUUID();
    await admin.storage().bucket(BUCKET).upload(file, {
        destination: dest,
        resumable: false,
        metadata: {
            contentType,
            cacheControl: 'public, max-age=31536000, immutable',
            metadata: { firebaseStorageDownloadTokens: token }
        }
    });
    return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;
}

function runFfmpeg(args) {
    return new Promise((resolve, reject) => {
        const p = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
        let out = '';
        p.stderr.on('data', d => {
            out += d;
            if (out.length > 20000) out = out.slice(-10000);
        });
        p.on('error', reject);
        p.on('close', code => (code === 0 ? resolve(out) : reject(new Error(`ffmpeg ${code}: ${out.slice(-400)}`))));
    });
}

async function compressHeroVideo({ storagePath, videoUrl, demoId, maxSeconds = 5, start, end, keepSource = false } = {}) {
    const from = Math.max(0, Math.min(3600, Number(start) || 0));
    const dur = Number(end) > from ? Math.max(1, Math.min(15, Number(end) - from)) : Math.max(1, Math.min(15, Number(maxSeconds) || 5));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qhero-'));
    const cleanStoragePath = storagePath ? String(storagePath) : '';

    try {
        const inFile = path.join(dir, 'input.mp4');

        if (cleanStoragePath) {
            if (!/^demos\/raw-videos\/[a-zA-Z0-9._-]+$/.test(cleanStoragePath)) {
                throw err('Chemin de stockage invalide.');
            }
            await admin.storage().bucket(BUCKET).file(cleanStoragePath).download({ destination: inFile });
        } else if (videoUrl) {
            const urlStr = String(videoUrl).trim();
            if (!/^https:\/\//i.test(urlStr) || /^https:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.)/i.test(urlStr)) {
                throw err('URL vidéo invalide (HTTPS requis).');
            }
            const r = await axios.get(urlStr, {
                responseType: 'arraybuffer',
                timeout: 30000,
                maxContentLength: 100e6
            });
            fs.writeFileSync(inFile, Buffer.from(r.data));
        } else {
            throw err('Aucune vidéo fournie.');
        }

        const sizeBefore = fs.statSync(inFile).size;
        if (sizeBefore < 1000) {
            throw err('Fichier vidéo invalide.');
        }

        const folder = String(demoId || 'uploads').replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads';
        const stamp = Date.now();
        // The whole video, kept to choose another part later (60 s max, lighter than the hero)
        let sourceUrl = '', sourceSeconds = 0;
        if (keepSource) {
            const srcFile = path.join(dir, 'source.mp4');
            const log = await runFfmpeg(['-y', '-i', inFile, '-t', '60', '-an', '-vf', "scale='min(1280,iw)':-2:flags=lanczos,fps=30", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', srcFile]);
            const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
            sourceSeconds = m ? Math.min(60, +m[1] * 3600 + +m[2] * 60 + +m[3]) : 0;
            sourceUrl = await upload(srcFile, `demos/hero-videos/${folder}/source-${stamp}.mp4`, 'video/mp4');
        }

        const outFile = path.join(dir, 'hero.mp4');
        await runFfmpeg([
            '-y', ...(from ? ['-ss', String(from)] : []), '-i', inFile,
            '-t', String(dur),
            '-an',
            '-vf', "scale='min(1280,iw)':-2:flags=lanczos,fps=30",
            '-c:v', 'libx264',
            '-preset', 'veryfast',
            '-crf', '24',
            '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart',
            outFile
        ]);

        const posterFile = path.join(dir, 'poster.webp');
        await runFfmpeg([
            '-y', '-ss', '0.5', '-i', outFile,
            '-frames:v', '1',
            '-vf', "thumbnail=30,scale='min(1280,iw)':-2",
            '-c:v', 'libwebp',
            '-quality', '82',
            posterFile
        ]).catch(e => {
            console.warn('[Demo hero video] Poster extraction failed:', e.message);
        });

        const sizeAfter = fs.statSync(outFile).size;
        const url = await upload(outFile, `demos/hero-videos/${folder}/hero-${stamp}.mp4`, 'video/mp4');
        let posterUrl = '';
        if (fs.existsSync(posterFile)) {
            posterUrl = await upload(posterFile, `demos/hero-videos/${folder}/poster-${stamp}.webp`, 'image/webp');
        }

        void db;
        return { url, posterUrl, sizeBefore, sizeAfter, seconds: dur, start: from, end: Math.round((from + dur) * 10) / 10, ...(keepSource ? { sourceUrl, sourceSeconds } : {}) };
    } finally {
        if (cleanStoragePath) {
            await admin.storage().bucket(BUCKET).file(cleanStoragePath).delete().catch(() => { });
        }
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

module.exports = { compressHeroVideo };
