/**
 * Batch of draft demos from a spreadsheet of leads (ERP › Démos Web › "Lot de démos"). The browser reads the file
 * (CSV / XLSX) and maps the columns; this file:
 *   POST /api/demos/batch/preview  { rows }            → { rows: [{ ...row, match, action }], estimate }   nothing saved
 *   POST /api/demos/batch          { rows, name? }     → { batchId, queued, skipped }   creates the missing leads, queues the demos
 *   GET  /api/demos/batches                            → { batches, estimate }   the latest 20 batches with their progress
 *   GET  /api/demos/batch/:id                          → { batch, jobs }
 *   POST /api/demos/batch/:id/cancel                   → demos not started yet are not built (nothing already built is deleted)
 *   POST /api/demos/batch/leads-preview { rows }       → leads only: rows with the lead they match
 *   POST /api/demos/batch/leads  { rows, name? }       → leads only: creates the missing leads, no demo
 * New leads get status NEW and no sequence: importing sends nothing to anyone. Demos are drafts, nothing is sent.
 */
const { admin, db } = require('../firebase-admin');

const MAX_ROWS = 300;
const MAX_IMPORT = 2000;   // leads only (no demo): a bigger file is fine
const nowIso = () => new Date().toISOString();
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
// Without measured demos yet: generation + one page per service + Google listing ≈ 0.85 $, Spanish translation (USA) ≈ +0.25 $
const DEFAULT_USD = { base: 0.85, es: 0.25 };   // AI demo with a page per service (~0.10 $ each) since 2026-11-28

const domainOf = (u) => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase(); } catch (_) { return ''; } };
const digits = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 11 && d[0] === '1' ? d.slice(1) : d; };

function cleanRow(r) {
    let website = str(r.website, 500);
    if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
    if (website && !domainOf(website).includes('.')) website = '';
    const email = str(r.email, 160);
    return {
        name: str(r.name, 120), website, city: str(r.city, 120), state: str(r.state, 60), country: str(r.country, 60),
        postal: str(r.postal, 20), address: str(r.address, 250), phone: str(r.phone, 40), email: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) ? email : '',
        industry: str(r.industry, 80), contact: str(r.contact, 120), notes: str(r.notes, 1000)
    };
}

// US states (codes and names): a row "Los Angeles, CA" with no ZIP nor phone must still be a US lead (English +
// Spanish, USD), not fall back to the Canadian French demo
const US_STATES = { AL: 'alabama', AK: 'alaska', AZ: 'arizona', AR: 'arkansas', CA: 'california', CO: 'colorado', CT: 'connecticut', DE: 'delaware', DC: 'district of columbia', FL: 'florida', GA: 'georgia', HI: 'hawaii', ID: 'idaho', IL: 'illinois', IN: 'indiana', IA: 'iowa', KS: 'kansas', KY: 'kentucky', LA: 'louisiana', ME: 'maine', MD: 'maryland', MA: 'massachusetts', MI: 'michigan', MN: 'minnesota', MS: 'mississippi', MO: 'missouri', MT: 'montana', NE: 'nebraska', NV: 'nevada', NH: 'new hampshire', NJ: 'new jersey', NM: 'new mexico', NY: 'new york', NC: 'north carolina', ND: 'north dakota', OH: 'ohio', OK: 'oklahoma', OR: 'oregon', PA: 'pennsylvania', RI: 'rhode island', SC: 'south carolina', SD: 'south dakota', TN: 'tennessee', TX: 'texas', UT: 'utah', VT: 'vermont', VA: 'virginia', WA: 'washington', WV: 'west virginia', WI: 'wisconsin', WY: 'wyoming', PR: 'puerto rico' };
const US_NAMES = new Set(Object.values(US_STATES));
const usState = (s) => { const v = String(s || '').trim(); return !!(US_STATES[v.toUpperCase()] || US_NAMES.has(v.toLowerCase())); };
/** 'US' | 'CA' | '' for a spreadsheet row. Country column first, then Canadian clues, then US state / ZIP, then phone. */
function countryOf(r) {
    const resolve = require('../sms-sequence-service').resolveLeadCountry;
    const c = resolve({ country: r.country });
    if (c === 'US' || c === 'CA') return c;
    if (r.country) return '';   // another country written in the file
    if (resolve({ postal_code: r.postal, state: r.state, province: r.state }) === 'CA') return 'CA';
    if (usState(r.state) || /^\d{5}(-\d{4})?$/.test(r.postal)) return 'US';
    // Full address only: "123 Main St, Los Angeles, CA 90012" / "…, QC G5L 7C1"
    const tail = String(r.address || '').match(/,\s*([A-Za-z .]+?)\s+(\d{5}(?:-\d{4})?|[A-Z]\d[A-Z] ?\d[A-Z]\d)\s*(?:,\s*[A-Za-z .]+)?$/i);
    if (tail) return /\d{5}/.test(tail[2]) && usState(tail[1]) ? 'US' : (/[A-Z]\d[A-Z]/i.test(tail[2]) ? 'CA' : '');
    // A toll-free number (800, 888…) says nothing about the country
    const npa = digits(r.phone).slice(0, 3);
    if (/^8(00|33|44|55|66|77|88)$/.test(npa)) return '';
    const p = resolve({ phone: r.phone });
    return p === 'US' || p === 'CA' ? p : '';
}
const isUS = (r) => countryOf(r) === 'US';

/** How a row is built: copy of a master (no AI, ~0 $) or full AI generation. master = 'auto' | 'ai' | a master key. */
function methodOf(r, master = 'auto') {
    const { MASTERS, masterFor } = require('./clone');
    if (master === 'ai') return 'ai';
    if (MASTERS[master]) return master;
    return masterFor({ category: r.industry, business_name: r.name }) || 'ai';
}

/** Cost of the AI rows = average real cost of the last measured AI demos (DEFAULT_USD until 3 are measured); master copies cost 0. */
async function estimate(allRows = []) {
    const rows = allRows.filter(r => (r.method || 'ai') === 'ai'), copies = allRows.length - rows.length;
    const snap = await db.collection('sms_demo_jobs').orderBy('updatedAt', 'desc').limit(200).get().catch(() => null);
    const measured = (snap?.docs || []).map(d => d.data()).filter(j => j.status === 'done' && j.cost?.usd > 0 && !j.existing && j.method !== 'master').slice(0, 40);
    const avg = (l) => l.reduce((n, j) => n + j.cost.usd, 0) / l.length;
    const us = measured.filter(j => j.us), other = measured.filter(j => !j.us);
    const perUs = us.length >= 3 ? avg(us) : (other.length >= 3 ? avg(other) + DEFAULT_USD.es : DEFAULT_USD.base + DEFAULT_USD.es);
    const perOther = other.length >= 3 ? avg(other) : DEFAULT_USD.base;
    const nUs = rows.filter(isUS).length, nOther = rows.length - nUs;
    const total = nUs * perUs + nOther * perOther;
    return {
        perDemoUsd: Math.round(perOther * 100) / 100, perDemoUsUsd: Math.round(perUs * 100) / 100,
        demos: allRows.length, ai: rows.length, copies, us: nUs, totalUsd: Math.round(total * 100) / 100,
        // AI: ~3 min per demo, 3 at a time; copy of a master: ~5 s each
        minutes: Math.ceil(rows.length / 3) * 3 + Math.ceil(copies * 5 / 3 / 60),
        basis: measured.length >= 3 ? 'measured' : 'default', measured: measured.length
    };
}

/** Each row with the lead it matches (same website domain, else same phone) and what will happen. */
async function match(rows, master = 'auto') {
    const s = await db.collection('leads').select('business_name', 'website', 'phone', 'phone_number', 'demo_id', 'sms_demo').get();
    const byDomain = new Map(), byPhone = new Map();
    s.docs.forEach(d => {
        const l = d.data(), x = { id: d.id, name: l.business_name || '', demoId: l.demo_id || null, busy: ['queued', 'running'].includes(l.sms_demo?.status) && Date.now() - Date.parse(l.sms_demo?.at || 0) < require('./sms-demo-job').STALE_MS };
        const dom = domainOf(l.website || '');
        if (dom && !byDomain.has(dom)) byDomain.set(dom, x);
        for (const p of [l.phone, l.phone_number]) { const k = digits(p); if (k.length >= 10 && !byPhone.has(k)) byPhone.set(k, x); }
    });
    const seen = new Set();
    return rows.map(cleanRow).map(r => {
        const key = domainOf(r.website) || digits(r.phone) || r.name.toLowerCase();
        const dup = key && seen.has(key);
        if (key) seen.add(key);
        const m = (r.website && byDomain.get(domainOf(r.website))) || (digits(r.phone).length >= 10 && byPhone.get(digits(r.phone))) || null;
        const action = !r.name && !r.website ? 'invalid' : dup ? 'duplicate' : m?.demoId ? 'has_demo' : m?.busy ? 'running' : 'build';
        return { ...r, us: isUS(r), method: methodOf(r, master), match: m ? { id: m.id, name: m.name, demoId: m.demoId } : null, action };
    });
}

function leadFrom(r, batchId) {
    const sss = require('../sms-sequence-service');
    // Country written on the lead (US / CA), so every later step (demo language, currency, SMS line) agrees
    const country = countryOf(r) || r.country || '';
    const tz = sss.resolveTimezone ? sss.resolveTimezone({ phone: r.phone, city: r.city, state: r.state, postal_code: r.postal, address: r.address, country }) : null;
    const fr = country !== 'US' && (/^(qc|québec|quebec)$/i.test(r.state) || /^[GHJ]\d[A-Z]/i.test(r.postal) || /\b(maison|salon|résidence|coopérative|funéraire|et fils)\b/i.test(r.name));
    return {
        business_name: r.name || domainOf(r.website), category: r.industry || (r.method && r.method !== 'ai' ? r.method : ''), city: r.city, address: r.address || [r.city, r.state].filter(Boolean).join(', '),
        state: r.state, postal_code: r.postal, zip_code: r.postal, country,
        ...(tz ? { timezone: tz, businessTimezone: tz } : {}),
        phone: r.phone, phone_number: r.phone, email: r.email, public_email: r.email, ...(r.contact ? { name: r.contact } : {}),
        website: r.website, demo_notes: r.notes, preferredLanguage: fr ? 'fr' : 'en',
        status: 'NEW', source: 'SPREADSHEET_IMPORT', import_batch: batchId, created_at: nowIso(),
        // Never picked by the automatic audit nor the automatic sequences: the team reviews the demo first and
        // starts the outreach by hand (sms-sequence-service / lead-audit-service skip outreach_hold)
        outreach_hold: true, outreach_hold_reason: 'import'
    };
}

async function startBatch({ rows, name, master = 'auto' }, user) {
    const list = await match((Array.isArray(rows) ? rows : []).slice(0, MAX_ROWS), master);
    const todo = list.filter(r => r.action === 'build');
    if (!todo.length) throw Object.assign(new Error('Aucune démo à créer dans ce fichier (doublons, démos existantes ou lignes sans nom ni site).'), { status: 400 });
    const est = await estimate(todo);
    const bref = db.collection('demo_batches').doc();
    await bref.set({
        name: str(name, 120) || `Lot du ${new Date().toLocaleDateString('fr-CA', { timeZone: 'America/Moncton' })}`, status: 'running',
        total: todo.length, done: 0, failed: 0, skipped: 0, costUsd: 0, estimateUsd: est.totalUsd, rows: list.length,
        ignored: list.length - todo.length, master, copies: est.copies, createdBy: user?.email || user?.uid || '', createdAt: nowIso(), updatedAt: nowIso()
    });
    const { enqueue } = require('./sms-demo-job');
    let created = 0, queued = 0;
    const one = async (r) => {
        let leadId = r.match?.id;
        if (!leadId) { leadId = (await db.collection('leads').add(leadFrom(r, bref.id))).id; created++; }
        else if (r.notes) await db.collection('leads').doc(leadId).set({ demo_notes: r.notes }, { merge: true });
        const job = db.collection('sms_demo_jobs').doc();
        await job.set({ leadId, kind: 'batch', batchId: bref.id, us: r.us, master: r.method, status: 'queued', createdAt: nowIso() });
        await db.collection('leads').doc(leadId).set({ sms_demo: { jobId: job.id, status: 'queued', at: nowIso(), batchId: bref.id } }, { merge: true });
        if (await enqueue(job.id, 'batch')) queued++;
        else {
            await job.set({ status: 'failed', error: 'File d’attente indisponible.' }, { merge: true });
            await bref.set({ failed: admin.firestore.FieldValue.increment(1) }, { merge: true });
        }
    };
    // 10 at a time: 300 rows start in a few seconds
    for (let i = 0; i < todo.length; i += 10) await Promise.all(todo.slice(i, i + 10).map(one));
    await bref.set({ leadsCreated: created }, { merge: true });
    return { batchId: bref.id, queued, created, ignored: list.length - todo.length, estimate: est };
}

/**
 * Leads only (ERP › Leads › "Importer"): the missing leads are created (status NEW, no sequence: nothing is sent),
 * no demo is built. A lead already there (same website domain or phone) is kept; it only gets the industry from the
 * file when it has none (so the industry filter finds it). The import is kept in lead_imports.
 */
async function importLeads({ rows, name }, user) {
    const list = await match((Array.isArray(rows) ? rows : []).slice(0, MAX_IMPORT), 'ai');
    const ref = db.collection('lead_imports').doc();
    const fresh = list.filter(r => !r.match && r.action !== 'invalid' && r.action !== 'duplicate');
    const existing = list.filter(r => r.match && r.action !== 'duplicate');
    let created = 0, tagged = 0;
    for (let i = 0; i < fresh.length; i += 20) {
        const batch = db.batch();
        fresh.slice(i, i + 20).forEach(r => { batch.set(db.collection('leads').doc(), { ...leadFrom(r, ref.id), import_batch: null, lead_import: ref.id }); created++; });
        await batch.commit();
    }
    // Existing leads: the file's industry when they have none
    for (const r of existing.filter(x => x.industry)) {
        const lref = db.collection('leads').doc(r.match.id);
        const cur = (await lref.get()).data() || {};
        if (!String(cur.category || '').trim()) { await lref.set({ category: r.industry }, { merge: true }); tagged++; }
    }
    await ref.set({
        name: str(name, 120) || `Import du ${new Date().toLocaleDateString('fr-CA', { timeZone: 'America/Moncton' })}`,
        rows: list.length, created, existing: existing.length, tagged,
        duplicates: list.filter(r => r.action === 'duplicate').length, invalid: list.filter(r => r.action === 'invalid').length,
        createdBy: user?.email || user?.uid || '', createdAt: nowIso()
    });
    return { importId: ref.id, created, existing: existing.length, tagged };
}

async function batchDetail(id) {
    const b = await db.collection('demo_batches').doc(id).get();
    if (!b.exists) throw Object.assign(new Error('Lot introuvable.'), { status: 404 });
    const js = await db.collection('sms_demo_jobs').where('batchId', '==', id).get();
    const leadIds = [...new Set(js.docs.map(d => d.data().leadId))];
    const leads = new Map();
    for (let i = 0; i < leadIds.length; i += 100) (await db.getAll(...leadIds.slice(i, i + 100).map(x => db.collection('leads').doc(x)), { fieldMask: ['business_name', 'website'] })).forEach(d => leads.set(d.id, d.data() || {}));
    const jobs = js.docs.map(d => { const j = d.data(), l = leads.get(j.leadId) || {}; return { id: d.id, leadId: j.leadId, name: l.business_name || '', website: l.website || '', status: j.status, demoId: j.demoId || null, slug: j.slug || '', error: j.error || '', costUsd: j.cost?.usd || 0 }; })
        .sort((a, b) => a.name.localeCompare(b.name));
    return { batch: { id, ...b.data() }, jobs };
}

function mountBatch(router, { verifyToken, staff }) {
    const express = require('express');
    const big = express.json({ limit: '3mb' });
    const wrap = (fn) => async (req, res) => {
        try { res.json({ success: true, ...(await fn(req)) }); }
        catch (e) { console.error('[Demo batch]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    };
    router.post('/batch/preview', verifyToken, staff, big, wrap(async (req) => {
        const rows = await match((req.body?.rows || []).slice(0, MAX_ROWS), req.body?.master || 'auto');
        return { rows, max: MAX_ROWS, truncated: (req.body?.rows || []).length > MAX_ROWS, estimate: await estimate(rows.filter(r => r.action === 'build')) };
    }));
    router.post('/batch', verifyToken, staff, big, wrap((req) => startBatch(req.body || {}, req.user)));
    // Leads only, no demo (ERP › Leads › Importer); the preview is /batch/preview
    router.post('/batch/leads', verifyToken, staff, express.json({ limit: '8mb' }), wrap((req) => importLeads(req.body || {}, req.user)));
    router.post('/batch/leads-preview', verifyToken, staff, express.json({ limit: '8mb' }), wrap(async (req) => {
        const rows = await match((req.body?.rows || []).slice(0, MAX_IMPORT), 'ai');
        return { rows, max: MAX_IMPORT, truncated: (req.body?.rows || []).length > MAX_IMPORT };
    }));
    router.get('/batches', verifyToken, staff, wrap(async () => {
        const s = await db.collection('demo_batches').orderBy('createdAt', 'desc').limit(20).get();
        return { batches: s.docs.map(d => ({ id: d.id, ...d.data() })) };
    }));
    router.get('/batch/:id', verifyToken, staff, wrap((req) => batchDetail(req.params.id)));
    router.post('/batch/:id/cancel', verifyToken, staff, wrap(async (req) => {
        const ref = db.collection('demo_batches').doc(req.params.id);
        const b = await ref.get();
        if (!b.exists) throw Object.assign(new Error('Lot introuvable.'), { status: 404 });
        if (b.data().status === 'running') await ref.set({ status: 'cancelled', cancelledAt: nowIso() }, { merge: true });
        return {};
    }));
}

module.exports = { mountBatch, match, estimate, startBatch, importLeads, cleanRow, methodOf, countryOf, leadFrom, DEFAULT_USD };
