/**
 * Presentation video of a demo, produced on request only (never automatically: Benjamin picks the demos).
 *
 *   POST /api/demos/:id/video (staff)  → demo_videos/{jobId} { demoId, status: 'queued' }
 *   Cloud Function renderDemoVideo (Firestore trigger on demo_videos/{jobId}, 8 GiB, 9 min) → runJob(jobId):
 *     presence audit (cached 30 days) → script → narration + screen recording (video-render.js) → MP4 + thumbnail in
 *     Storage (demos/video/<demoId>/…) → demo_videos/{jobId} and demos/{id}.video { status, url, thumb, seconds, title }
 *   Progress is written on the job (progress { step, pct }) so the ERP shows it live.
 *
 * Share page: solutionsquasar.ca/d/<slug>/video (demo/video.html). POST /api/demos/:id/video/view counts the views.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { admin, db } = require('../firebase-admin');

const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
const PUBLIC = process.env.DEMO_PUBLIC_SITE || 'https://solutionsquasar.ca';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

async function upload(file, dest, contentType) {
    const token = crypto.randomUUID();
    await admin.storage().bucket(BUCKET).upload(file, {
        destination: dest, resumable: false,
        metadata: { contentType, cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token } }
    });
    return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;
}

function thumbnail(video, out, vertical = false) {
    return new Promise((resolve, reject) => {
        const p = spawn(require('ffmpeg-static'), ['-y', '-ss', '2.5', '-i', video, '-frames:v', '1', '-vf', vertical ? 'scale=720:-2' : 'scale=1280:-2', '-q:v', '3', out], { stdio: ['ignore', 'ignore', 'pipe'] });
        let e = ''; p.stderr.on('data', d => { e += d; });
        p.on('close', c => (c === 0 ? resolve() : reject(new Error('thumbnail: ' + e.slice(-300)))));
    });
}

/** Staff: queue a video for a demo (refused while one is already being made). format: 'vertical' (default, phone) | 'horizontal' */
async function requestVideo(demoId, user, { format } = {}) {
    format = format === 'horizontal' ? 'horizontal' : 'vertical';
    const ref = db.collection('demos').doc(String(demoId));
    const snap = await ref.get();
    if (!snap.exists) throw err('Démo introuvable.', 404);
    const v = snap.data().video;
    if (v && ['queued', 'running'].includes(v.status) && Date.now() - Date.parse(v.at || 0) < 15 * 60e3) throw err('Une vidéo est déjà en préparation pour cette démo.', 409);
    const job = db.collection('demo_videos').doc();
    const at = new Date().toISOString();
    await job.set({ demoId: ref.id, status: 'queued', format, createdAt: at, createdBy: user?.email || null, progress: { step: 'queued', pct: 0 } });
    await ref.set({ video: { ...(v?.status === 'done' ? { previous: { url: v.url, thumb: v.thumb } } : {}), status: 'queued', jobId: job.id, at } }, { merge: true });
    return { jobId: job.id };
}

async function runJob(jobId) {
    const jobRef = db.collection('demo_videos').doc(String(jobId));
    const job = (await jobRef.get()).data();
    if (!job || job.status !== 'queued') return;
    const demoRef = db.collection('demos').doc(job.demoId);
    const step = (s, pct, extra = {}) => jobRef.set({ status: 'running', progress: { step: s, pct, at: new Date().toISOString() }, ...extra }, { merge: true }).catch(() => { });
    await step('audit', 3, { startedAt: new Date().toISOString() });
    await demoRef.set({ video: { status: 'running', jobId, at: new Date().toISOString() } }, { merge: true });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qjob-'));
    const t0 = Date.now();
    try {
        const d = { id: job.demoId, ...(await demoRef.get()).data() };
        const presence = await require('./presence').getPresence(job.demoId);
        await step('script', 12);
        const format = job.format === 'horizontal' ? 'horizontal' : 'vertical';
        const script = await require('./video-script').writeScript(d, presence, { format });
        await step('voice', 20, { title: script.title });
        const out = path.join(dir, 'video.mp4');
        const r = await require('./video-render').renderVideo(d, script, presence, {
            out, format,
            onProgress: (s) => {
                const m = /scene (\d+)\/(\d+)/.exec(s);
                if (m) step('recording', Math.round(25 + 65 * (+m[1] / +m[2])), { scene: `${m[1]}/${m[2]}` });
                else if (s === 'editing') step('editing', 92);
            }
        });
        await step('upload', 95);
        const thumbFile = path.join(dir, 'thumb.jpg');
        await thumbnail(out, thumbFile, r.format === 'vertical');
        const base = `demos/video/${job.demoId}/${jobId}`;
        const vttFile = path.join(dir, 'captions.vtt');
        fs.writeFileSync(vttFile, r.vtt || 'WEBVTT\n');
        const [url, thumb, vttUrl] = await Promise.all([upload(out, `${base}.mp4`, 'video/mp4'), upload(thumbFile, `${base}.jpg`, 'image/jpeg'), upload(vttFile, `${base}.vtt`, 'text/vtt')]);
        // Vertical videos have their captions in the picture: no second caption track on top
        const video = { status: 'done', jobId, url, thumb, vttUrl, captions: !!r.vtt && !r.burned, burned: !!r.burned, format: r.format, seconds: r.seconds, title: script.title || '', at: new Date().toISOString(), page: `${PUBLIC}/d/${d.slug}/video`, views: 0 };
        await jobRef.set({ status: 'done', progress: { step: 'done', pct: 100 }, url, thumb, vttUrl, vtt: r.vtt || '', burned: !!r.burned, format: r.format, seconds: r.seconds, title: script.title || '', script, renderSeconds: Math.round((Date.now() - t0) / 1000), finishedAt: new Date().toISOString() }, { merge: true });
        await demoRef.set({ video }, { merge: true });
        console.log(`[Demo video] ${d.clinicName}: ${r.seconds}s video in ${Math.round((Date.now() - t0) / 1000)}s`);
        return video;
    } catch (e) {
        console.error('[Demo video] failed:', e.stack || e.message);
        await jobRef.set({ status: 'error', error: String(e.message || e).slice(0, 500), finishedAt: new Date().toISOString() }, { merge: true });
        const cur = (await demoRef.get()).data()?.video || {};
        // Keep the previous finished video if there was one
        await demoRef.set({ video: cur.previous ? { ...cur.previous, status: 'done', error: String(e.message || e).slice(0, 200), jobId } : { status: 'error', error: String(e.message || e).slice(0, 200), jobId, at: new Date().toISOString() } }, { merge: true });
        throw e;
    } finally {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { }
    }
}

/** Public: the share page counts its views; the team hears about the first one. */
const viewHits = new Map();
async function countView(demoId, ip) {
    const key = `${demoId}:${ip}`;
    if (Date.now() - (viewHits.get(key) || 0) < 3600e3) return { ok: true };
    viewHits.set(key, Date.now()); if (viewHits.size > 5000) viewHits.clear();
    const ref = db.collection('demos').doc(String(demoId));
    const snap = await ref.get();
    if (!snap.exists || snap.data().video?.status !== 'done') throw err('not_found', 404);
    const d = snap.data();
    const first = !d.video.views;
    await ref.update({ 'video.views': admin.firestore.FieldValue.increment(1), 'video.lastViewAt': new Date().toISOString(), ...(first ? { 'video.firstViewAt': new Date().toISOString() } : {}) });
    if (first) {
        require('../email-alert-service').sendAdminAlertEmail({
            subject: `🎬 Vidéo regardée : ${d.clinicName || 'Démo'}`, title: `${String(d.clinicName || 'Le prospect').replace(/[<>&]/g, '')} a ouvert sa vidéo de présentation`,
            badgeText: 'Démo', badgeColor: '#DFA53A', details: [{ label: 'Démo', value: String(d.clinicName || demoId).replace(/[<>&]/g, '') }],
            ctaUrl: `${PUBLIC}/erp/#demos`, ctaText: 'Ouvrir les démos'
        }).catch(() => { });
    }
    return { ok: true };
}

/** Public: captions of the current video, served from our domain (Storage sends no CORS headers for <track>). */
async function captions(demoId) {
    const d = (await db.collection('demos').doc(String(demoId)).get()).data();
    const jobId = d?.video?.status === 'done' ? d.video.jobId : null;
    if (!jobId) throw err('not_found', 404);
    const job = (await db.collection('demo_videos').doc(jobId).get()).data();
    if (!job?.vtt) throw err('not_found', 404);
    return job.vtt;
}

module.exports = { requestVideo, runJob, countView, captions };
