/**
 * Presentation video of a demo, produced on request only (never automatically: Benjamin picks the demos).
 *
 *   POST /api/demos/:id/video (staff)  → demo_videos/{jobId} { demoId, status: 'queued' } + a Cloud Tasks task
 *   Cloud Function renderDemoVideoQueue (task queue: 2 videos at a time, one per 8 GiB instance, 30 min) → runJob(jobId):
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
const QUEUE = 'locations/northamerica-northeast1/functions/renderDemoVideoQueue';
// A running job writes its progress every few seconds: silent this long means its server died
const STALE_RUNNING = 15 * 60e3, STALE_QUEUED = 3 * 3600e3;
// The default app signs in with the Firebase Admin SDK key (serviceAccountKey.json), which has no Cloud Tasks role.
// On Cloud Functions, tasks are created as the function's own service account (Cloud Tasks Enqueuer + Service Account User).
function tasksApp() {
    if (!process.env.K_SERVICE) return admin.app();
    try { return admin.app('tasks'); } catch (_) { }
    return admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: process.env.GCLOUD_PROJECT || admin.app().options.projectId || 'quasar-erp-b26d5' }, 'tasks');
}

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
    if (v && ['queued', 'running'].includes(v.status) && v.jobId) {
        const cur = (await db.collection('demo_videos').doc(v.jobId).get()).data();
        if (cur && ['queued', 'running'].includes(cur.status)) throw err('Une vidéo est déjà en préparation pour cette démo.', 409);
    }
    // Videos already waiting or being made: shown to the team ("2 videos before this one")
    const ahead = (await db.collection('demo_videos').where('status', 'in', ['queued', 'running']).get()).size;
    const job = db.collection('demo_videos').doc();
    const at = new Date().toISOString();
    await job.set({ demoId: ref.id, status: 'queued', format, createdAt: at, createdBy: user?.email || null, ahead, progress: { step: 'queued', pct: 0, at } });
    await ref.set({ video: { ...(v?.status === 'done' ? { previous: { url: v.url, thumb: v.thumb, jobId: v.jobId || null, at: v.at || null } } : v?.previous ? { previous: v.previous } : {}), status: 'queued', jobId: job.id, at } }, { merge: true });
    try {
        await require('firebase-admin/functions').getFunctions(tasksApp()).taskQueue(QUEUE).enqueue({ jobId: job.id }, { dispatchDeadlineSeconds: 1800 });
    } catch (e) {
        console.error('[Demo video] enqueue:', e.message);
        await failJob(job.id, 'File d’attente indisponible : ' + e.message);
        throw err('Impossible de mettre la vidéo en file d’attente. Réessayez dans un instant.', 503);
    }
    return { jobId: job.id, ahead };
}

/** The job failed (error, crash or timeout): job marked, and the demo keeps its previous finished video if any. */
async function failJob(jobId, message) {
    const jobRef = db.collection('demo_videos').doc(String(jobId));
    const job = (await jobRef.get()).data();
    if (!job) return;
    const msg = String(message || 'Erreur').slice(0, 500);
    await jobRef.set({ status: 'error', error: msg, finishedAt: new Date().toISOString() }, { merge: true });
    const demoRef = db.collection('demos').doc(job.demoId);
    const cur = (await demoRef.get()).data()?.video || {};
    if (cur.jobId && cur.jobId !== jobId) return; // a newer video was asked since
    if (!cur.previous) return demoRef.set({ video: { status: 'error', error: msg.slice(0, 200), jobId, at: new Date().toISOString() } }, { merge: true });
    // Back to the previous finished video, with its own job (captions, share page) — older records lack its jobId
    const prevJob = cur.previous.jobId || await lastDoneJob(job.demoId);
    await demoRef.set({ video: { ...cur.previous, status: 'done', error: msg.slice(0, 200), jobId: prevJob || null } }, { merge: true });
}

async function lastDoneJob(demoId) {
    const snap = await db.collection('demo_videos').where('demoId', '==', String(demoId)).get();
    const done = snap.docs.filter(d => d.get('status') === 'done').sort((x, y) => String(y.get('finishedAt')).localeCompare(String(x.get('finishedAt'))));
    return done[0]?.id || null;
}

/** Cron: jobs whose server died (no progress for 15 min, or never started after 3 h) are marked failed. */
async function sweepStale() {
    const snap = await db.collection('demo_videos').where('status', 'in', ['queued', 'running']).get();
    for (const d of snap.docs) {
        const x = d.data();
        const last = Date.parse(x.progress?.at || x.startedAt || x.createdAt || 0) || 0;
        const limit = x.status === 'running' ? STALE_RUNNING : STALE_QUEUED;
        if (Date.now() - last > limit) {
            console.warn(`[Demo video] ${d.id} stuck (${x.status}, ${x.progress?.step || ''}): marked failed`);
            await failJob(d.id, x.status === 'running' ? 'Le rendu s’est arrêté (serveur interrompu). Relancez la vidéo.' : 'La vidéo n’a jamais démarré. Relancez-la.');
        }
    }
}

// Size of the render function (index.js › renderDemoVideoQueue): used to price its time
const RENDER_VCPU = 4, RENDER_GIB = 8;

/** The job, with its real cost: AI script, Google listing, voice, render server. Saved on the job and the demo. */
async function runJob(jobId, opts = {}) {
    const { track } = require('./cost');
    const t0 = Date.now();
    // Server time: only on the real render server (a local run costs nothing)
    const server = () => { if (process.env.K_SERVICE) require('./cost').addServer((Date.now() - t0) / 1000, RENDER_VCPU, RENDER_GIB); };
    try {
        const { result, cost } = await track(async () => { try { return await renderJob(jobId, opts); } finally { server(); } });
        if (result) await saveCost(jobId, cost);
        return result;
    } catch (e) {
        if (e.cost) await saveCost(jobId, e.cost).catch(() => { });
        throw e;
    }
}
async function saveCost(jobId, cost) {
    if (!cost) return;
    const jobRef = db.collection('demo_videos').doc(String(jobId));
    const job = (await jobRef.get()).data();
    if (!job) return;
    // A retry adds to the first attempt's cost (both were paid)
    const prev = job.cost?.usd && job.attempt === 2 && job.cost.jobAttempt !== 2 ? job.cost.usd : 0;
    const c = { ...cost, usd: Math.round((cost.usd + prev) * 10000) / 10000, jobAttempt: job.attempt || 1 };
    await jobRef.set({ cost: c }, { merge: true });
    const demoRef = db.collection('demos').doc(job.demoId);
    const v = (await demoRef.get()).data()?.video || {};
    if (v.jobId === jobId) await demoRef.set({ video: { costUsd: c.usd } }, { merge: true });
}

async function renderJob(jobId, { retry = false } = {}) {
    if (!jobId) return;
    const jobRef = db.collection('demo_videos').doc(String(jobId));
    const job = (await jobRef.get()).data();
    // A retry (the first attempt's server died) starts the job again from the beginning
    if (!job || !(job.status === 'queued' || (retry && job.status === 'running'))) return;
    const demoRef = db.collection('demos').doc(job.demoId);
    const step = (s, pct, extra = {}) => jobRef.set({ status: 'running', progress: { step: s, pct, at: new Date().toISOString() }, ...extra }, { merge: true }).catch(() => { });
    await step('audit', 3, { startedAt: new Date().toISOString(), ...(retry ? { attempt: 2 } : {}) });
    await demoRef.set({ video: { status: 'running', jobId, at: new Date().toISOString() } }, { merge: true });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qjob-'));
    const t0 = Date.now();
    try {
        const d = { id: job.demoId, ...(await demoRef.get()).data() };
        let presence = await require('./presence').getPresence(job.demoId);
        await step('script', 10);
        // Their site as a customer sees it on a phone: the script speaks of what is really there
        // (a real browser decides: many sites block the audit's reader but open normally)
        const siteUrl = presence?.website?.url || d.websiteUrl;
        const today = await require('./video-render').lookAtSite(siteUrl);
        if (siteUrl) presence = { ...presence, website: { ...(presence?.website || {}), url: siteUrl, reachable: !!today } };
        await step('script', 14);
        const format = job.format === 'horizontal' ? 'horizontal' : 'vertical';
        const script = await require('./video-script').writeScript(d, presence, { format, today });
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
        const video = { status: 'done', error: null, previous: null, jobId, url, thumb, vttUrl, captions: !!r.vtt && !r.burned, burned: !!r.burned, format: r.format, seconds: r.seconds, title: script.title || '', at: new Date().toISOString(), page: `${PUBLIC}/d/${d.slug}/video`, views: 0 };
        await jobRef.set({ status: 'done', progress: { step: 'done', pct: 100 }, url, thumb, vttUrl, vtt: r.vtt || '', burned: !!r.burned, format: r.format, seconds: r.seconds, title: script.title || '', script, renderSeconds: Math.round((Date.now() - t0) / 1000), finishedAt: new Date().toISOString() }, { merge: true });
        await demoRef.set({ video }, { merge: true });
        console.log(`[Demo video] ${d.clinicName}: ${r.seconds}s video in ${Math.round((Date.now() - t0) / 1000)}s`);
        return video;
    } catch (e) {
        console.error('[Demo video] failed:', e.stack || e.message);
        await failJob(jobId, String(e.message || e));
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

module.exports = { requestVideo, runJob, sweepStale, countView, captions };
