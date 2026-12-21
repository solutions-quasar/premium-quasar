/**
 * Draft demos built without anyone clicking "Generate":
 *  - SMS: a prospect gives their email to receive "their" demo; the SMS agent hands the conversation to Ben and
 *    this job builds a DRAFT demo. Queue smsDemoQueue (kept free for SMS prospects, who are waiting).
 *  - Batch: a spreadsheet of leads imported in the ERP (see batch.js). Queue demoBatchQueue.
 * Same steps as the ERP "Generate" button: site + Google listing → AI demo → offer pages (or the industry template,
 * e.g. funeral home) → Spanish second language for the USA. Nothing is sent to the prospect: Ben reviews, then sends.
 * Never makes the presentation video (manual only). The real cost of each demo is stored on its job.
 */
const { admin, db } = require('../firebase-admin');

const QUEUES = {
    sms: 'locations/northamerica-northeast1/functions/smsDemoQueue',
    batch: 'locations/northamerica-northeast1/functions/demoBatchQueue'
};
const STALE_MS = 20 * 60 * 1000; // a job "running" longer than this died with its instance (function timeout is 9 min)
const nowIso = () => new Date().toISOString();

function tasksApp() { // same as audit / video-job: tasks are created as the function's own service account
    if (!process.env.K_SERVICE) return admin.app();
    try { return admin.app('tasks'); } catch (_) { }
    return admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: process.env.GCLOUD_PROJECT || admin.app().options.projectId || 'quasar-erp-b26d5' }, 'tasks');
}

let localChain = Promise.resolve();
/** Puts a job on its queue; locally (no Cloud Tasks) it runs right away. Returns false when the queue is unavailable. */
async function enqueue(jobId, kind = 'sms') {
    try {
        await require('firebase-admin/functions').getFunctions(tasksApp()).taskQueue(QUEUES[kind]).enqueue({ jobId }, { dispatchDeadlineSeconds: 600 });
        return true;
    } catch (e) {
        if (process.env.K_SERVICE) { console.error(`[Draft demo] enqueue (${kind}):`, e.message); return false; }
        console.warn('[Draft demo] Cloud Tasks unavailable (local), running directly:', e.message);
        // One at a time locally (a batch would otherwise start every demo at once)
        localChain = localChain.then(() => runJob(jobId)).catch(err => console.error('[Draft demo local run]', err.message));
        return true;
    }
}

const busy = (s) => (s?.status === 'queued' || s?.status === 'running') && Date.now() - Date.parse(s.at || 0) < STALE_MS;

/** Called by the SMS agent. Returns at once; the demo is built in its own function. */
async function requestSmsDemo({ leadId, email, phone }) {
    if (!leadId) return { queued: false, reason: 'no lead' };
    const lref = db.collection('leads').doc(String(leadId));
    const job = db.collection('sms_demo_jobs').doc();
    // In a transaction: two SMS a few seconds apart must not build two demos
    const res = await db.runTransaction(async (tx) => {
        const lead = (await tx.get(lref)).data();
        if (!lead) return { queued: false, reason: 'lead not found' };
        if (lead.demo_id) return { queued: false, reason: 'already has a demo', demoId: lead.demo_id };
        if (busy(lead.sms_demo)) return { queued: false, reason: 'already running' };
        tx.set(job, { leadId: lref.id, email: email || '', phone: phone || '', kind: 'sms', status: 'queued', createdAt: nowIso() });
        tx.set(lref, { sms_demo: { jobId: job.id, status: 'queued', at: nowIso(), email: email || '' } }, { merge: true });
        return { queued: true, jobId: job.id };
    });
    if (!res.queued) return res;
    if (!(await enqueue(job.id, 'sms'))) { await finish(job.id, lref.id, { status: 'failed', error: 'File d’attente indisponible.' }); return { queued: false, reason: 'queue unavailable' }; }
    return res;
}

async function finish(jobId, leadId, patch) {
    await db.collection('sms_demo_jobs').doc(jobId).set({ ...patch, updatedAt: nowIso() }, { merge: true });
    const { cost, ...forLead } = patch;
    if (leadId) await db.collection('leads').doc(leadId).set({ sms_demo: { jobId, ...forLead, at: nowIso() } }, { merge: true });
}

/**
 * The draft demo of a lead (nothing saved here). Returns { demo, notes }.
 * master: 'auto' (default) = copy of the industry master when there is one (no AI, ~0 $), else AI generation;
 * a master key ('funeral') = always that master; 'ai' = always the full AI generation (~0.45 $).
 */
async function buildDraftDemo(lead, { master = 'auto' } = {}) {
    const clone = require('./clone');
    const key = master === 'ai' ? null : (clone.MASTERS[master] ? master : clone.masterFor(lead));
    if (key) return clone.cloneFromMaster(lead, key);

    const { generateDemo } = require('./index');
    const { buildPages, translateDemo } = require('./pages');
    const { resolveLeadCountry } = require('../sms-sequence-service');
    const name = clone.displayName(lead.business_name || lead.company || lead.name || '');

    const gen = await generateDemo({ url: lead.website || '', name, city: [lead.city, lead.state || lead.province].filter(Boolean).join(', '), notes: lead.demo_notes || '' });
    let demo = gen.demo;
    // The AI copies the name as found (often "LÉON SIROIS & FILS LTÉE" in registry lists): shown cleaned
    if (demo.clinicName) demo.clinicName = clone.displayName(demo.clinicName);
    const notes = [];
    if (gen.source?.blocked) notes.push(`Site illisible (${gen.source.blocked}) : contenu trouvé sur le Web, à vérifier.`);
    // Industry template first (funeral home: its own pages), else the 4 pages of the offer
    let vertical = null;
    try { vertical = await require('./verticals').applyVertical(demo); } catch (e) { notes.push(`Modèle d’industrie : ${e.message}`); }
    if (vertical) { demo = vertical; notes.push('Résidence funéraire : modèle funéraire appliqué (avis de décès et prix d’exemple à remplacer).'); }
    else { try { demo.pages = (await buildPages({ demo, mode: 'all' })).pages; } catch (e) { notes.push(`Pages : ${e.message}`); } }
    // USA: English + Spanish (French is worthless there)
    if (resolveLeadCountry(lead) === 'US') {
        try { demo = { ...(await translateDemo({ demo, to: 'es' })).demo, lang: 'en', lang2: 'es' }; } catch (e) { notes.push(`Espagnol : ${e.message}`); }
    }
    const { notes: aiNotes, ...stored } = demo;
    if (aiNotes) notes.push(aiNotes);
    return { demo: stored, notes };
}

async function batchDone(batchId, patch) {
    const inc = admin.firestore.FieldValue.increment;
    const b = db.collection('demo_batches').doc(batchId);
    await b.set({ [patch.status === 'done' ? 'done' : 'failed']: inc(1), costUsd: inc(patch.cost?.usd || 0), updatedAt: nowIso() }, { merge: true });
    const x = (await b.get()).data() || {};
    if ((x.done || 0) + (x.failed || 0) + (x.skipped || 0) >= (x.total || 0) && x.status === 'running') await b.set({ status: 'finished', finishedAt: nowIso() }, { merge: true });
}

async function runJob(jobId) {
    const jref = db.collection('sms_demo_jobs').doc(String(jobId || '-'));
    const job = (await jref.get()).data();
    if (!job || job.status === 'done' || job.status === 'failed' || job.status === 'cancelled') return;
    const leadId = job.leadId;
    const isBatch = job.kind === 'batch';
    if (isBatch) {
        const b = (await db.collection('demo_batches').doc(job.batchId).get()).data();
        if (!b || b.status === 'cancelled') {
            await finish(jobId, leadId, { status: 'cancelled' });
            await db.collection('demo_batches').doc(job.batchId).set({ skipped: admin.firestore.FieldValue.increment(1) }, { merge: true }).catch(() => { });
            return;
        }
    }
    await finish(jobId, leadId, { status: 'running', email: job.email || '' });
    const lead = (await db.collection('leads').doc(leadId).get()).data() || {};
    // Batch: the row was found to be in the USA (state / ZIP) but an existing lead may not say so
    if (isBatch && job.us && !lead.country) lead.country = 'US';
    const name = lead.business_name || lead.company || lead.name || '';
    // A lead that got a demo meanwhile (made by hand, or by SMS) is not done twice
    if (lead.demo_id) {
        await finish(jobId, leadId, { status: 'done', demoId: lead.demo_id, existing: true, cost: { usd: 0 } });
        if (isBatch) await batchDone(job.batchId, { status: 'done', cost: { usd: 0 } });
        return;
    }
    const { track } = require('./cost');
    try {
        const { result: { demo: stored, notes }, cost } = await track(() => buildDraftDemo(lead, { master: job.master || 'auto' }));
        // Spa / med spa / esthetics / nails / massage…: online booking on by default
        const beauty = require('./beauty').applyBookingDefault(stored, lead);
        if (beauty) notes.push(`Réservation en ligne activée par défaut (beauté / bien-être : ${beauty}).`);
        const ref = await db.collection('demos').add({
            ...stored,
            draft: true,
            source: isBatch ? 'batch_import' : 'sms_demo_request',
            ...(isBatch ? { batchId: job.batchId } : { requestedEmail: job.email || '' }),
            draftNotes: notes.join('\n'),
            buildCostUsd: cost.usd,
            buildMethod: stored.masterKey ? 'master:' + stored.masterKey : 'ai',
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: nowIso()
        });
        // Two demos built at the same time (3 at a time) can pick the same free slug: the later ones get a suffix
        if (stored.slug) {
            const same = await db.collection('demos').where('slug', '==', stored.slug).get();
            if (same.size > 1) {
                stored.slug = `${stored.slug}-${ref.id.slice(0, 4).toLowerCase()}`;
                await ref.set({ slug: stored.slug }, { merge: true });
            }
        }
        await require('./leadlink').link(ref.id, leadId).catch(e => console.warn('[Draft demo] lead link:', e.message));
        await finish(jobId, leadId, { status: 'done', demoId: ref.id, slug: stored.slug || '', cost, us: stored.lang2 === 'es', method: stored.masterKey ? 'master' : 'ai' });
        if (isBatch) return batchDone(job.batchId, { status: 'done', cost });

        await require('../sms-sequence-service').notifyAdminOnProspectAction({
            leadId, phoneNumber: job.phone, clientName: lead.name || null, companyName: name,
            actionType: 'demo_ready',
            text: `Brouillon de démo prêt pour ${name} : https://solutionsquasar.ca/d/${stored.slug}. À relire dans l'ERP (Démos) puis envoyer à ${job.email || 'son courriel'}.`
        }).catch(() => { });
    } catch (e) {
        console.error('[Draft demo] job failed:', e.message);
        await finish(jobId, leadId, { status: 'failed', error: String(e.message || e).slice(0, 300), cost: e.cost || { usd: 0 } });
        if (isBatch) return batchDone(job.batchId, { status: 'failed', cost: e.cost });
        await require('../sms-sequence-service').notifyAdminOnProspectAction({
            leadId, phoneNumber: job.phone, companyName: name, actionType: 'demo_ready',
            text: `La création automatique de la démo pour ${name} a échoué (${e.message}). À faire à la main, courriel : ${job.email || '?'}.`
        }).catch(() => { });
    }
}

module.exports = { requestSmsDemo, runJob, enqueue, buildDraftDemo, STALE_MS };
