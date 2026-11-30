/**
 * Complete audit of a lead (collection; see facts.js). Read-only towards the prospect and NEVER part of the
 * prospecting flow: it does not call auditLead(), changes no status or category, and starts no SMS sequence.
 *
 *   POST /api/coldcall/audits { leadId }      queue an audit (manual)
 *   GET  /api/coldcall/audits/:leadId         latest audit of the lead
 *   POST /api/coldcall/audits/:leadId/script { lang }   write the call script again (or in the other language)
 *   GET/PUT /api/coldcall/audit-settings      automatic audits of the call list (off by default)
 *   leads/{id}.full_audit { id, status, at, doneId, doneAt, kind, scores, brief }, audit_questions, call_script (edited by hand)
 *   lead_audits/{id} { leadId, status, progress, facts, scores, ... }
 */
const crypto = require('crypto');
const { admin, db } = require('../firebase-admin');
const { nowIso, str, urlKind, sameSite, hostOf, nameKey } = require('./util');
const { pageSpeed } = require('./pagespeed');
const { readSite } = require('./site');
const { listing, allListings, mainListing } = require('./local');
const { rankings, indexed } = require('./serp');
const { webContext } = require('./context');
const { buildFacts, scores } = require('./facts');
const { prepareCall } = require('./script');

const BUCKET = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
const QUEUE = 'locations/northamerica-northeast1/functions/leadAuditQueue';
const VERSION = 3, STALE = 15 * 60e3;
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const soft = (p, name) => p.catch(e => { console.warn(`[Audit] ${name}:`, e.message); return { error: str(e.message, 200) }; });

async function googleKey() {
    const h = await db.collection('settings').doc('hunter_autopilot_config').get();
    return (h.exists && h.data().apiKey) || process.env.GOOGLE_PLACES_API_KEY || '';
}
// Quebec searches in French, whatever language was saved on the lead
const langOf = (lead, place) => (/qu[ée]bec|\bQC\b/i.test(`${place?.region || ''} ${lead.state || ''} ${lead.address || ''}`) || /^fr/.test(lead.preferredLanguage || '') ? 'fr' : 'en');

/** Collects everything for a lead. Pure reading: nothing is written. onStep(name, pct) reports progress. */
async function collectAudit(lead, { onStep = () => { }, key, keywords = null } = {}) {
    const t0 = Date.now();
    key = key || await googleKey();
    onStep('google', 8);
    const l = await soft(listing({ ...lead, phone: lead.phone || lead.phone_number }, key), 'listing');
    const first = l && !l.error ? l : null;
    const all = key ? await soft(allListings({ ...lead, phone: lead.phone || lead.phone_number }, first, key), 'listings') : { error: 'no key' };
    const listings = Array.isArray(all) ? all : first ? [first] : [];
    const place = mainListing(listings, [lead.website, lead.website_url].find(u => urlKind(u).kind === 'site') || '', first);
    // Only when the search for other listings worked can anything missing from the listing be said
    if (place) place.checked = Array.isArray(all);
    const lang = langOf(lead, place);
    const L = { ...lead, phone: lead.phone || lead.phone_number || place?.phone, city: lead.city || place?.city };
    // The site: the lead's own, else the one on its Google listing
    const urls = [lead.website, lead.website_url, place?.website].filter(Boolean);
    const own = urls.find(u => urlKind(u).kind === 'site') || '';
    const other = [...urls, lead.directory_url].filter(Boolean).map(u => ({ url: u, ...urlKind(u) })).find(x => ['directory', 'social'].includes(x.kind)) || null;
    onStep('site', 15);
    let site = own ? await soft(readSite(own, { lead: L }), 'site') : null;
    if (site?.error) site = { state: 'unreachable', reason: site.error };
    // Blocked or down today = incomplete audit, not "no website". Only a domain that does not exist, or that only
    // sends to a directory or a social network, means there is no website.
    const gone = !!site && ['not_found', 'redirected'].includes(site.state);
    const kind = own && !gone ? 'site' : 'no_website';
    const siteUrl = kind === 'site' ? (site.finalUrl || own) : '';
    onStep('rankings', 50);
    const [speed, serp, idx, web] = await Promise.all([
        siteUrl ? pageSpeed(siteUrl, key) : null,
        soft(rankings({ lead: L, place, listings, site, siteUrl, lang, keywords }), 'rankings'),
        siteUrl ? indexed(siteUrl) : null,
        soft(webContext(L, { siteUrl, lang }), 'context')
    ]);
    onStep('facts', 92);
    const facts = buildFacts({ kind, place, listings, placeError: l?.error, site, speed, serp, indexed: idx, web });
    const named = site?.state === 'ok' && !!nameKey(lead.business_name) && nameKey(`${site.home.title} ${site.home.text}`).includes(nameKey(lead.business_name));
    const confirmed = !!siteUrl && lead.audit_site_confirmed === hostOf(siteUrl); // a person said it is theirs
    const identity = (kind === 'no_website' ? !!place : confirmed || site.phoneMatches || (place?.website && sameSite(place.website, siteUrl)) || named) ? 'ok' : 'unverified';
    // What is missing, in words: shown in the report instead of a false "nothing found"
    const missing = [];
    if (!place) missing.push('google_listing');
    if (kind === 'site' && site.state !== 'ok') missing.push('site');
    if (kind === 'site' && speed.mobile.error) missing.push('pagespeed_mobile');
    if (kind === 'site' && speed.desktop.error) missing.push('pagespeed_desktop');
    if (!serp?.keywords || !serp.keywords.length || serp.keywords.some(k => k.error)) missing.push('rankings');
    const shots = site?.shots || {};
    if (site) { delete site.shots; if (site.home) site.home.text = site.home.text.slice(0, 3000); }
    return {
        version: VERSION, leadId: lead.id || '', business: lead.business_name || '', kind, lang, complete: !missing.length, missing, identity, at: nowIso(), ms: Date.now() - t0,
        presence: { url: siteUrl, gone: gone ? site.reason : '', other }, place, listings: listings.map(p => ({ id: p.id, name: p.name, reviews: p.reviews, address: p.address, phone: p.phone, website: p.website, mapsUrl: p.mapsUrl, city: p.city })), site, speed, serp, web, facts, scores: scores(facts), shots
    };
}

// ---------- job ----------
async function upload(buf, dest) {
    const token = crypto.randomUUID();
    await admin.storage().bucket(BUCKET).file(dest).save(buf, { resumable: false, metadata: { contentType: 'image/jpeg', metadata: { firebaseStorageDownloadTokens: token } } });
    return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;
}
function tasksApp() { // same as demos/video-job: tasks are created as the function's own service account
    if (!process.env.K_SERVICE) return admin.app();
    try { return admin.app('tasks'); } catch (_) { }
    return admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: process.env.GCLOUD_PROJECT || admin.app().options.projectId || 'quasar-erp-b26d5' }, 'tasks');
}
async function requestAudit(leadId, user) {
    const ref = db.collection('leads').doc(String(leadId || '-'));
    const job = db.collection('lead_audits').doc();
    // One audit at a time per lead, even on a double click
    await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw err('Lead introuvable.', 404);
        const cur = s.data().full_audit, at = nowIso();
        if (cur && ['queued', 'running'].includes(cur.status) && Date.now() - Date.parse(cur.at || 0) < STALE) throw err('Un audit est déjà en cours pour ce lead.', 409);
        tx.set(job, { leadId: ref.id, business: s.data().business_name || '', status: 'queued', createdAt: at, createdBy: user?.uid || null, progress: { step: 'queued', pct: 0, at } });
        // The last finished audit (doneId, brief, scores) stays usable while a new one runs
        tx.update(ref, { full_audit: { ...(cur || {}), id: job.id, status: 'queued', at, error: null } });
    });
    try { await require('firebase-admin/functions').getFunctions(tasksApp()).taskQueue(QUEUE).enqueue({ auditId: job.id }, { dispatchDeadlineSeconds: 600 }); }
    catch (e) {
        // On the server the audit needs its own 4 GiB function: never run inside the API. Direct run only on a developer's computer.
        if (process.env.K_SERVICE) { console.error('[Audit] enqueue:', e.message); await fail(job.id, 'File d’attente indisponible.'); throw err('Impossible de lancer l’audit. Réessayez dans un instant.', 503); }
        console.warn('[Audit] CloudTasks indisponible (développement local), exécution directe :', e.message);
        runJob(job.id).catch(err => console.error('[Audit local run error]', err.message));
    }
    return { auditId: job.id };
}
async function setLead(leadId, auditId, patch, top = {}) {
    const ref = db.collection('leads').doc(leadId);
    await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (s.exists && s.data().full_audit?.id === auditId) tx.update(ref, Object.fromEntries(Object.entries(patch).map(([k, v]) => [`full_audit.${k}`, v]).concat(Object.entries(top))));
    });
}
async function fail(id, message) {
    const ref = db.collection('lead_audits').doc(id), j = (await ref.get()).data();
    if (!j) return;
    await ref.set({ status: 'error', error: str(message, 300), finishedAt: nowIso() }, { merge: true });
    await setLead(j.leadId, id, { status: 'error', error: str(message, 200), at: nowIso() });
}
async function runJob(id, { retry = false } = {}) {
    const ref = db.collection('lead_audits').doc(String(id || '-'));
    const job = (await ref.get()).data();
    if (!job || !(job.status === 'queued' || (retry && job.status === 'running'))) return;
    try {
        const snap = await db.collection('leads').doc(job.leadId).get();
        if (!snap.exists) throw new Error('Lead introuvable.');
        await setLead(job.leadId, id, { status: 'running', at: nowIso() });
        await ref.set({ status: 'running', startedAt: nowIso() }, { merge: true });
        const steps = [];
        const onStep = (step, pct) => steps.push(ref.set({ progress: { step, pct, at: nowIso() } }, { merge: true }).catch(() => { }));
        // Same keywords as the previous audit, so positions can be compared over time
        const prevId = snap.data().full_audit?.doneId;
        const prev = prevId ? (await db.collection('lead_audits').doc(prevId).get()).data() : null;
        const keywords = (prev?.serp?.keywords || []).filter(k => k.checked && k.basis === 'site').map(({ service, keyword, basis, checked, trade }) => ({ service, keyword, basis, checked, trade: trade || '' }));
        const a = await collectAudit({ id: snap.id, ...snap.data() }, { onStep, keywords });
        const shots = {};
        for (const [k, b] of Object.entries(a.shots)) if (b) shots[k] = await upload(b, `audits/${job.leadId}/${id}-${k}.jpg`).catch(() => null);
        const lead = { id: snap.id, ...snap.data() };
        onStep('script', 95);
        const call = await prepareCall({ audit: a, auditId: id, lead, lang: a.lang });
        await Promise.all(steps);
        // Plain JSON: Firestore refuses undefined values
        await ref.set({ ...JSON.parse(JSON.stringify({ ...a, shots, call: { brakes: call.brakes, questions: call.questions, brief: call.brief, scripts: { [a.lang]: call.script } } })), status: 'done', finishedAt: nowIso(), progress: { step: 'done', pct: 100, at: nowIso() } }, { merge: true });
        await setLead(job.leadId, id, { status: 'done', at: nowIso(), doneId: id, doneAt: nowIso(), kind: a.kind, complete: a.complete, identity: a.identity, scores: a.scores, category: call.category, brief: call.brief }, { audit_questions: call.questions });
    } catch (e) { console.error('[Audit]', e.stack || e.message); await fail(id, e.message); }
}
async function latest(leadId) {
    const lead = (await db.collection('leads').doc(String(leadId)).get()).data();
    if (!lead) throw err('Lead introuvable.', 404);
    const id = lead.full_audit?.doneId;
    if (!id) return { audit: null };
    const s = await db.collection('lead_audits').doc(id).get();
    return { audit: s.exists ? { id, ...s.data() } : null };
}
/** Writes the call script again for the last finished audit. A script edited by hand (lead.call_script) is never touched. */
async function rewriteScript(leadId, { lang } = {}) {
    const snap = await db.collection('leads').doc(String(leadId)).get();
    if (!snap.exists) throw err('Lead introuvable.', 404);
    const lead = { id: snap.id, ...snap.data() };
    const id = lead.full_audit?.doneId;
    const ref = db.collection('lead_audits').doc(id || '-'), audit = (await ref.get()).data();
    if (!audit) throw err('Lancez d’abord l’audit de ce lead.');
    lang = lang === 'fr' ? 'fr' : 'en';
    const call = await prepareCall({ audit, auditId: id, lead, lang });
    const script = JSON.parse(JSON.stringify(call.script));
    await ref.update({ [`call.scripts.${lang}`]: script });
    return { script };
}

/** A person confirms the website belongs to the lead: the brakes, questions and script are written again. */
async function confirmSite(leadId) {
    const ref = db.collection('leads').doc(String(leadId)), snap = await ref.get();
    if (!snap.exists) throw err('Lead introuvable.', 404);
    const lead = { id: snap.id, ...snap.data() }, id = lead.full_audit?.doneId;
    const aRef = db.collection('lead_audits').doc(id || '-'), audit = (await aRef.get()).data();
    if (!audit?.presence?.url) throw err('Aucun site à confirmer.');
    audit.identity = 'ok';
    const call = await prepareCall({ audit, auditId: id, lead, lang: audit.lang });
    await aRef.update(JSON.parse(JSON.stringify({ identity: 'ok', call: { brakes: call.brakes, questions: call.questions, brief: call.brief, scripts: { [audit.lang]: call.script } } })));
    await setLead(lead.id, lead.full_audit.id, { identity: 'ok', category: call.category, brief: call.brief, at: nowIso() }, { audit_questions: call.questions, audit_site_confirmed: hostOf(audit.presence.url) });
    return { ok: true };
}

// ---------- automatic audits of the call list (off until the team turns them on) ----------
const SETTINGS = () => db.collection('settings').doc('lead_audit');
async function settings() { const s = await SETTINGS().get(); const v = s.exists ? s.data() : {}; return { auto: v.auto === true, dailyMax: Math.max(1, Math.min(60, Number(v.dailyMax) || 30)) }; }
async function autoDaily() {
    const c = await settings();
    if (!c.auto) return { queued: 0 };
    const snap = await db.collection('leads').where('status', 'in', ['APPROVED', 'CONTACT_QUEUED']).select('full_audit', 'isFranchise', 'phone', 'dm_phone', 'created_at').limit(1000).get();
    const todo = snap.docs.filter(d => !d.get('full_audit') && !d.get('isFranchise') && (d.get('phone') || d.get('dm_phone')))
        .sort((a, b) => String(b.get('created_at') || '').localeCompare(String(a.get('created_at') || ''))).slice(0, c.dailyMax);
    let queued = 0;
    for (const d of todo) try { await requestAudit(d.id, null); queued++; } catch (e) { console.warn('[Audit] auto:', e.message); if (e.status === 503) break; }
    return { queued };
}
function mountAudits(router, { verifyToken, staff, handle }) {
    router.post('/audits', verifyToken, staff, handle((req) => requestAudit(req.body?.leadId, req.user)));
    router.post('/audits/:leadId/keywords', verifyToken, staff, handle((req) => require('./intent').intentKeywords(req.params.leadId, { force: req.body?.force === true })));
    router.post('/audits/:leadId/script', verifyToken, staff, handle((req) => rewriteScript(req.params.leadId, req.body || {})));
    router.post('/audits/:leadId/confirm-site', verifyToken, staff, handle((req) => confirmSite(req.params.leadId)));
    router.get('/audit-settings', verifyToken, staff, handle(async () => ({ settings: await settings() })));
    router.put('/audit-settings', verifyToken, staff, handle(async (req) => { await SETTINGS().set({ auto: req.body?.auto === true, dailyMax: Math.max(1, Math.min(60, Number(req.body?.dailyMax) || 30)), updatedAt: nowIso() }); return { settings: await settings() }; }));
    router.get('/audits/:leadId', verifyToken, staff, handle((req) => latest(req.params.leadId)));
}
module.exports = { collectAudit, requestAudit, runJob, rewriteScript, confirmSite, autoDaily, mountAudits };
