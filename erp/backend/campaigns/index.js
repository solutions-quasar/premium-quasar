/**
 * Client prospecting campaigns ("leads qualifiés + RDV dans le calendrier du client"), sold as a service.
 *
 * Staff (ERP)   /api/campaigns/...               create, settings, prospects, hunting, sending, meetings
 * Public        /api/campaigns/public/...        unsubscribe, booking page data/slots/book, external redirect
 * Client portal /api/campaign-portal/summary     results of the client's own campaigns (read-only, no prospect list)
 * Worker        tick() from the 2-minute cron    replies → sending → qualification → hunting
 */
const express = require('express');
const { db } = require('../firebase-admin');
const store = require('./store');
const hunter = require('./hunter');
const mailer = require('./mailer');
const booking = require('./booking');
const bridge = require('./bridge');

const STATES = ['new', 'qualified', 'approved', 'in_sequence', 'replied', 'booked', 'completed', 'no_email', 'disqualified', 'unsubscribed', 'bounced', 'skipped'];

// ---------- Helpers for the ERP ----------

async function senderStatus(c) {
    let channelOk = false, channelEmail = null, channelError = null;
    if (c.sender.channelId) {
        try {
            const ch = await mailer.channelFor(c);
            channelEmail = ch.externalId;
            channelOk = ch.active !== false && !ch.lastError;
            if (ch.lastError) channelError = ch.lastError;
        } catch (e) { channelError = e.message; }
    }
    const calendarOk = await booking.calendarConnected(c);
    return { channelOk, channelEmail, channelError, calendarOk };
}

async function projectsForPicker() {
    const [projects, channels] = await Promise.all([db.collection('ai_projects').limit(300).get(), db.collection('mp_channels').where('type', '==', 'email').limit(500).get()]);
    const byProject = {};
    channels.forEach(d => { const ch = d.data(); (byProject[ch.projectId] = byProject[ch.projectId] || []).push({ id: d.id, email: ch.externalId, active: ch.active !== false }); });
    return projects.docs.map(d => {
        const p = d.data();
        return { id: d.id, name: p.name || p.businessName || p.companyName || d.id, calendarConnected: !!p.googleTokens?.refresh_token, calendarEmail: p.googleEmail || null, mailboxes: byProject[d.id] || [] };
    }).sort((a, b) => a.name.localeCompare(b.name));
}

async function view(cid) {
    const c = await store.load(cid);
    const status = await senderStatus(c);
    const missingItems = store.readinessItems(c, status);
    return { campaign: c, status, missing: missingItems.map(i => i.label), missingItems, agentDefaultPrompt: require('./agent').DEFAULT_PROMPT, bookingUrl: c.slug ? `${process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca'}/book/${c.slug}` : null, presets: Object.fromEntries(Object.entries(store.PRESETS).map(([k, v]) => [k, v.label])) };
}

async function create(body, user) {
    const preset = store.PRESETS[body.preset] ? body.preset : 'hr_consulting';
    const c = store.sanitize(body, store.defaults(preset));
    if (!c.name) throw store.err('Nom de campagne requis.');
    if (c.slug) await ensureUniqueSlug(c.slug);
    else { // generated: take the first free one (acme-hr, acme-hr-2…)
        const root = store.slugify(c.clientName || c.name) || 'campagne';
        for (let i = 1; i <= 20 && !c.slug; i++) {
            const s = i === 1 ? root : `${root.slice(0, 44)}-${i}`;
            try { await ensureUniqueSlug(s); c.slug = s; } catch (_) { }
        }
        if (!c.slug) throw store.err('Choisissez une adresse de page de réservation (slug).', 409);
    }
    c.preset = preset;
    c.status = 'draft';
    c.createdAt = store.nowIso(); c.updatedAt = c.createdAt; c.createdBy = user?.email || user?.uid || null;
    const ref = await db.collection(store.COL).add(c);
    await store.logEvent(ref.id, 'created', { by: c.createdBy });
    return { id: ref.id };
}

async function ensureUniqueSlug(slug, exceptId = null) {
    if (!slug) return;
    const s = await db.collection(store.COL).where('slug', '==', slug).limit(2).get();
    if (s.docs.some(d => d.id !== exceptId)) throw store.err(`L'adresse /book/${slug} est déjà prise.`, 409);
}

async function update(cid, body) {
    const prev = await store.load(cid);
    const next = store.sanitize(body, prev);
    if (next.slug !== prev.slug) await ensureUniqueSlug(next.slug, cid);
    // A campaign keeps its client: the mailbox must belong to the same project (checked again at send time)
    if (next.sender.kind !== 'smtp' && next.sender.channelId) {
        const ch = await db.collection('mp_channels').doc(next.sender.channelId).get();
        if (!ch.exists || ch.data().projectId !== next.projectId) throw store.err('La boîte Gmail choisie n\'appartient pas au projet client sélectionné.', 403);
    }
    const { id, stats, ...data } = next; // counters are only changed by the server
    delete data.sender.smtp; // the SMTP mailbox is only written by its connection test and the worker (reading position)
    await store.ref(cid).set({ ...data, updatedAt: store.nowIso() }, { merge: true });
    return view(cid);
}

async function setStatus(cid, status) {
    if (!['draft', 'active', 'paused', 'archived'].includes(status)) throw store.err('Statut invalide.');
    const c = await store.load(cid);
    if (status === 'active') {
        const missing = store.readiness(c, await senderStatus(c));
        if (missing.length) throw store.err(`Impossible d'activer : ${missing.join(' · ')}`, 409);
    }
    await store.ref(cid).set({ status, updatedAt: store.nowIso() }, { merge: true });
    await store.logEvent(cid, 'status', { status });
    return { status };
}

async function listProspects(cid, { state, limit = 100, after } = {}) {
    let q = store.prospects(cid);
    if (state && STATES.includes(state)) q = q.where('state', '==', state);
    q = q.orderBy('createdAt', 'desc').limit(Math.min(500, parseInt(limit, 10) || 100));
    if (after) q = q.startAfter(String(after));
    let snap;
    try { snap = await q.get(); }
    catch (_) { snap = await (state ? store.prospects(cid).where('state', '==', state) : store.prospects(cid)).limit(Math.min(500, parseInt(limit, 10) || 100)).get(); }
    return {
        prospects: snap.docs.map(d => {
            const p = d.data();
            return {
                id: d.id, company: p.company, industry: p.industry, city: p.city, region: p.region, phone: p.phone, website: p.website, rating: p.rating, reviews: p.reviews,
                email: p.email, firstName: p.firstName, score: p.score, signals: p.signals, state: p.state, reason: p.reason, step: p.step, nextActionAt: p.nextActionAt,
                lastSentAt: p.lastSentAt, replySnippet: p.replySnippet || '', lastError: p.lastError || '', createdAt: p.createdAt
            };
        })
    };
}

async function prospectAction(cid, pid, action, body = {}) {
    const ref = store.prospects(cid).doc(pid);
    const snap = await ref.get();
    if (!snap.exists) throw store.err('Prospect introuvable.', 404);
    const p = snap.data();
    const now = store.nowIso();
    if (action === 'approve') {
        if (!p.email) throw store.err('Ce prospect n\'a pas de courriel.');
        if (!['qualified', 'disqualified', 'skipped', 'no_email'].includes(p.state)) throw store.err('Ce prospect est déjà en cours.');
        await ref.set({ state: 'approved', nextActionAt: now, approvedAt: now, approvedBy: 'staff', updatedAt: now }, { merge: true });
    } else if (action === 'skip') {
        await ref.set({ state: 'skipped', nextActionAt: null, updatedAt: now }, { merge: true });
    } else if (action === 'pause') {
        await ref.set({ state: 'completed', nextActionAt: null, updatedAt: now }, { merge: true });
    } else if (action === 'email') {
        const email = store.str(body.email, 160).toLowerCase();
        if (!store.EMAIL_RE.test(email)) throw store.err('Courriel invalide.');
        await ref.set({ email, firstName: store.str(body.firstName, 40) || p.firstName || '', state: p.state === 'no_email' ? 'qualified' : p.state, updatedAt: now }, { merge: true });
    } else if (action === 'preview') {
        const c = await store.load(cid);
        return { emails: c.outreach.steps.map((_, i) => mailer.render(c, { id: pid, ...p }, i)) };
    } else throw store.err('Action inconnue.');
    return { ok: true };
}

async function approveAll(cid, { limit = 50 } = {}) {
    const snap = await store.prospects(cid).where('state', '==', 'qualified').limit(Math.min(200, limit)).get();
    const now = store.nowIso();
    const batch = db.batch();
    snap.docs.forEach(d => { if (d.data().email) batch.set(d.ref, { state: 'approved', nextActionAt: now, approvedAt: now, approvedBy: 'staff', updatedAt: now }, { merge: true }); });
    await batch.commit();
    return { approved: snap.size };
}

async function listMeetings(cid) {
    const snap = await store.meetings(cid).orderBy('start', 'desc').limit(200).get().catch(() => store.meetings(cid).limit(200).get());
    return { meetings: snap.docs.map(d => { const m = d.data(); return { id: d.id, name: m.name, email: m.email, phone: m.phone, company: m.company, start: m.start, status: m.status, meetLink: m.meetLink, location: m.location, message: m.message }; }) };
}

async function listEvents(cid) {
    const snap = await store.events(cid).orderBy('at', 'desc').limit(80).get().catch(() => store.events(cid).limit(80).get());
    return { events: snap.docs.map(d => ({ id: d.id, ...d.data() })) };
}

async function exportCsv(cid) {
    const snap = await store.prospects(cid).limit(5000).get();
    const cols = ['company', 'industry', 'city', 'region', 'phone', 'email', 'website', 'rating', 'reviews', 'score', 'state', 'step', 'lastSentAt', 'replySnippet'];
    const cell = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
    return [cols.join(','), ...snap.docs.map(d => cols.map(k => cell(d.data()[k])).join(','))].join('\n');
}

// ---------- Worker (every 2 minutes) ----------

/** Runs every active campaign once: replies, sends, qualification, then a search if the pool is low. */
async function tick({ deadlineMs = 50000 } = {}) {
    const deadline = Date.now() + deadlineMs;
    const snap = await db.collection(store.COL).where('status', '==', 'active').limit(50).get();
    const results = {};
    for (const d of snap.docs) {
        if (Date.now() > deadline) break;
        const out = {};
        try {
            const c = await store.load(d.id);
            out.replies = await mailer.checkReplies(c).catch(e => ({ error: e.message }));
            out.send = await mailer.sendDue(c).catch(e => ({ error: e.message }));
            if (Date.now() < deadline - 15000) out.enrich = await hunter.enrich(c.id, { max: 6, deadline: Math.min(deadline - 5000, Date.now() + 30000) }).catch(e => ({ error: e.message }));
            const due = c.hunter.enabled && (!c.hunter.lastRunAt || Date.now() - Date.parse(c.hunter.lastRunAt) > c.hunter.intervalHours * 3600e3);
            if (due && Date.now() < deadline - 10000 && (await hunter.poolSize(c.id)) < c.hunter.poolTarget) {
                out.hunt = await hunter.hunt(c.id).catch(e => ({ error: e.message }));
            }
        } catch (e) { out.error = e.message; }
        results[d.id] = out;
    }
    return results;
}

// ---------- Unsubscribe page ----------

const page = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f7f9;color:#1f2937;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px}main{background:#fff;max-width:440px;width:100%;padding:32px 28px;border-radius:14px;box-shadow:0 6px 30px rgba(0,0,0,.06);text-align:center}h1{font-size:1.25rem;margin:0 0 10px}p{color:#4b5563;line-height:1.5}button{margin-top:14px;background:#111827;color:#fff;border:0;border-radius:10px;padding:12px 20px;font-size:1rem;cursor:pointer;width:100%}</style></head><body><main>${body}</main></body></html>`;
const escH = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// ---------- Router ----------

function mountCampaigns(app, { verifyToken }) {
    const r = express.Router();
    r.use(express.json({ limit: '200kb' }));
    r.use(express.urlencoded({ extended: false, limit: '10kb' }));
    const handle = (fn) => async (req, res) => {
        try { res.json({ success: true, ...(await fn(req)) }); }
        catch (e) { if (!e.status || e.status >= 500) console.error('[Campaigns]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    };
    const staff = (req, res, next) => (req.user?.staff === true ? next() : res.status(403).json({ success: false, error: 'Réservé à l\'équipe.' }));
    const hits = new Map();
    const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const limited = (max) => (req, res, next) => {
        const key = `${req.path.split('/')[2]}:${ipOf(req)}`, now = Date.now();
        const list = (hits.get(key) || []).filter(t => now - t < 3600e3);
        if (list.length >= max) return res.status(429).json({ success: false, error: 'rate_limit' });
        list.push(now); hits.set(key, list); if (hits.size > 10000) hits.clear(); next();
    };

    // --- Public (no account) ---
    r.get('/public/u/:cid/:token', async (req, res) => {
        if (!store.readToken(req.params.token, req.params.cid)) return res.status(404).send(page('Link expired', '<h1>This link is not valid.</h1>'));
        res.send(page('Unsubscribe', `<h1>Unsubscribe</h1><p>Click below and you won't receive any more emails from this sender.</p><form method="post"><button type="submit">Unsubscribe me</button></form>`));
    });
    r.post('/public/u/:cid/:token', limited(30), async (req, res) => { // also the one-click target (List-Unsubscribe-Post)
        try {
            const out = await mailer.unsubscribe(req.params.cid, req.params.token);
            res.send(page('Unsubscribed', `<h1>You're unsubscribed.</h1><p>You won't receive any more emails${out.company ? ` from ${escH(out.company)}` : ''}. Sorry for the bother.</p>`));
        } catch (e) { res.status(404).send(page('Link expired', '<h1>This link is not valid.</h1>')); }
    });
    r.get('/public/r/:cid/:token', limited(60), async (req, res) => {
        try { res.redirect(302, await booking.externalRedirect(req.params.cid, req.params.token)); }
        catch (_) { res.status(404).send(page('Not found', '<h1>This link is not valid.</h1>')); }
    });
    r.get('/public/booking/:slug', limited(200), handle(req => booking.page(req.params.slug, req.query.t)));
    r.get('/public/booking/:slug/slots', limited(200), handle(req => booking.publicSlots(req.params.slug)));
    r.post('/public/booking/:slug/book', limited(10), handle(req => booking.book(req.params.slug, req.body || {}, { ip: ipOf(req) })));

    // --- Staff ---
    r.use(['/meta', '/list', '/new', '/c', '/assistant'], verifyToken, staff);
    r.get('/meta/projects', handle(async () => ({ projects: await projectsForPicker(), mailProviders: require('./smtp').PROVIDERS, presets: Object.fromEntries(Object.entries(store.PRESETS).map(([k, v]) => [k, v.label])) })));
    r.get('/list', handle(async () => {
        const s = await db.collection(store.COL).orderBy('createdAt', 'desc').limit(100).get().catch(() => db.collection(store.COL).limit(100).get());
        return { campaigns: s.docs.map(d => { const c = d.data(); return { id: d.id, name: c.name, clientName: c.clientName, status: c.status, stats: c.stats || {}, slug: c.slug, mode: c.outreach?.mode, updatedAt: c.updatedAt }; }) };
    }));
    // Side-panel assistant: one AI step per call (the ERP chains them); creates / edits campaigns with the same rules as the forms
    r.post('/assistant', handle(req => require('./assistant').step(req.body || {}, req.user, { view, create, update })));
    r.post('/c/:id/assistant/chat', handle(async req => { await store.load(req.params.id); return require('./assistant').saveChat(req.params.id, req.body?.chat, req.body?.responseId); }));
    r.post('/new', handle(req => create(req.body || {}, req.user)));
    r.get('/c/:id', handle(req => view(req.params.id)));
    r.put('/c/:id', handle(req => update(req.params.id, req.body || {})));
    r.post('/c/:id/status', handle(req => setStatus(req.params.id, req.body?.status)));
    r.get('/c/:id/prospects', handle(req => listProspects(req.params.id, req.query)));
    r.post('/c/:id/prospects/approve-all', handle(req => approveAll(req.params.id, req.body || {})));
    // Reply agent: drafts waiting for a click, send (books the slot first) / discard, and a dry run
    const agent = require('./agent');
    r.get('/c/:id/drafts', handle(req => agent.listDrafts(req.params.id)));
    r.post('/c/:id/prospects/:pid/draft/send', handle(async req => agent.sendDraft(await store.load(req.params.id), req.params.pid, { ...(typeof req.body?.body === 'string' ? { body: req.body.body } : {}), ...('slot' in (req.body || {}) ? { slot: req.body.slot } : {}) })));
    r.post('/c/:id/prospects/:pid/draft/discard', handle(async req => agent.discardDraft(await store.load(req.params.id), req.params.pid)));
    r.post('/c/:id/prospects/:pid/draft/redo', handle(async req => {
        const c = await store.load(req.params.id);
        const ref = store.prospects(c.id).doc(req.params.pid);
        await ref.set({ draft: { status: 'discarded' } }, { merge: true });
        return agent.onReply({ ...c, agent: { ...c.agent, enabled: true, mode: 'draft' } }, ref);
    }));
    r.post('/c/:id/agent/test', handle(async req => agent.test(await store.load(req.params.id), req.body?.message)));
    r.post('/c/:id/prospects/:pid/:action', handle(req => prospectAction(req.params.id, req.params.pid, req.params.action, req.body || {})));
    r.post('/c/:id/hunt', handle(async req => ({ hunt: await hunter.hunt(req.params.id, { maxPlaces: Math.min(40, parseInt(req.body?.max, 10) || 20) }), enrich: await hunter.enrich(req.params.id, { max: 9, deadline: Date.now() + 120000 }) })));
    r.post('/c/:id/enrich', handle(req => hunter.enrich(req.params.id, { max: Math.min(15, parseInt(req.body?.max, 10) || 9), deadline: Date.now() + 150000 })));
    r.post('/c/:id/send-now', handle(async req => { const c = await store.load(req.params.id); const missing = store.readiness(c, await senderStatus(c)).filter(m => !/Villes|Secteurs|Agenda|slug|externe/.test(m));
        if (missing.length) throw store.err(`Envoi impossible : ${missing.join(' · ')}`, 409);
        return mailer.sendDue({ ...c, outreach: { ...c.outreach, perTick: Math.min(5, parseInt(req.body?.count, 10) || 1) } }, { manual: true }); }));
    // Non-Gmail mailbox (Namecheap Private Email…): tests SMTP + IMAP, then saves it (password encrypted, never sent back)
    r.post('/c/:id/mailbox', handle(async req => { await store.load(req.params.id); await require('./smtp').connect(req.params.id, req.body || {}); return view(req.params.id); }));
    r.post('/c/:id/test-email', handle(async req => mailer.sendTest(await store.load(req.params.id), req.body?.to, parseInt(req.body?.step, 10) || 0)));
    r.get('/c/:id/meetings', handle(req => listMeetings(req.params.id)));
    r.get('/c/:id/events', handle(req => listEvents(req.params.id)));
    r.post('/c/:id/bridge/secret', handle(async req => ({ secret: await bridge.bridgeSecret(req.params.id, { rotate: req.body?.rotate === true }) })));
    r.post('/c/:id/bridge/test', handle(async req => bridge.postWebhook(await store.load(req.params.id), 'test.ping', { message: 'Quasar bridge test' })));
    r.get('/c/:id/export.csv', async (req, res) => {
        try { res.type('text/csv').attachment(`campagne-${req.params.id}.csv`).send('﻿' + await exportCsv(req.params.id)); }
        catch (e) { res.status(e.status || 400).json({ success: false, error: e.message }); }
    });

    app.use('/api/campaigns', r);

    // --- Client portal: summary of the client's own campaigns (counts + booked calls, no prospect list) ---
    app.get('/api/campaign-portal/summary', verifyToken, async (req, res) => {
        try {
            const projectId = req.user?.role === 'client' ? req.user.projectId : (req.user?.staff === true ? String(req.query.projectId || '') : '');
            if (!projectId) return res.status(403).json({ success: false, error: 'forbidden' });
            const s = await db.collection(store.COL).where('projectId', '==', projectId).limit(20).get();
            const campaigns = await Promise.all(s.docs.filter(d => d.data().status !== 'archived').map(async d => {
                const c = d.data();
                const m = await store.meetings(d.id).where('status', '==', 'confirmed').limit(50).get();
                return {
                    id: d.id, name: c.name, status: c.status,
                    stats: { contacted: c.stats?.contacted || 0, emailsSent: c.stats?.emailsSent || 0, replied: c.stats?.replied || 0, booked: c.stats?.booked || 0 },
                    meetings: m.docs.map(x => { const v = x.data(); return { start: v.start, name: v.name, company: v.company, email: v.email, phone: v.phone, meetLink: v.meetLink }; }).sort((a, b) => b.start.localeCompare(a.start))
                };
            }));
            res.json({ success: true, campaigns });
        } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    });
    console.log('[Campaigns] Routes mounted on /api/campaigns');
}

module.exports = { mountCampaigns, tick, _create: create, _update: update, _setStatus: setStatus, _listProspects: listProspects, _prospectAction: prospectAction, _approveAll: approveAll, _exportCsv: exportCsv };
