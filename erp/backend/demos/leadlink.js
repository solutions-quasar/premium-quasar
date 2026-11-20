/**
 * Demo ↔ lead link. A demo is made for one prospect (a lead of the "leads" collection):
 *   demos/{id}.leadId  ↔  leads/{id}.demo_id (+ demo_slug)
 * Matching (auto): same website domain, same phone (last 10 digits), or same business name in the same city.
 *   GET  /api/demos/:id/lead-candidates?q=   suggestions (+ name search)
 *   POST /api/demos/:id/lead  { leadId | null }  link / unlink
 *   POST /api/demos/:id/lead/auto            link the best match when it is sure (after a demo is created)
 *   POST /api/demos/:id/lead/create          new lead from the demo's details, linked
 *   POST /api/demos/leads/auto-all           backfill: every demo without a lead
 */
const { db } = require('../firebase-admin');
const nowIso = () => new Date().toISOString();

const domainOf = (u) => { try { const s = String(u || '').trim(); if (!s) return ''; return new URL(/^https?:/i.test(s) ? s : `https://${s}`).hostname.replace(/^www\./, '').toLowerCase(); } catch (_) { return ''; } };
// Shared hosts are not a business's own domain
const SHARED = /(facebook|instagram|linkedin|google|business\.site|wixsite|square\.site|yelp|pagesjaunes|yellowpages|godaddysites|weebly|linktr\.ee|sites\.google)/;
const phoneOf = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const nameOf = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\b(inc|ltd|llc|ltee|enr|corp|co|the|le|la|les)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const cityOf = (s) => nameOf(String(s || '').split(',').slice(-3, -1).join(' ') || s);

let cache = null, cacheAt = 0;
async function allLeads() {
    if (cache && Date.now() - cacheAt < 5 * 60e3) return cache;
    const s = await db.collection('leads').select('business_name', 'website', 'phone', 'phone_number', 'dm_phone', 'city', 'address', 'status', 'demo_id').get();
    cache = s.docs.map(d => {
        const l = d.data();
        const dom = domainOf(l.website);
        return { id: d.id, name: l.business_name || '', status: l.status || '', city: l.city || '', address: l.address || '', website: l.website || '', demoId: l.demo_id || null,
            k: { dom: dom && !SHARED.test(dom) ? dom : '', phones: [l.phone, l.phone_number, l.dm_phone].map(phoneOf).filter(Boolean), name: nameOf(l.business_name), city: nameOf(l.city) } };
    });
    cacheAt = Date.now();
    return cache;
}
const forget = () => { cache = null; };

function score(demo, lead) {
    const why = [];
    let s = 0;
    const dom = domainOf(demo.websiteUrl);
    if (dom && !SHARED.test(dom) && dom === lead.k.dom) { s += 60; why.push('site web'); }
    const ph = phoneOf(demo.phone);
    if (ph && lead.k.phones.includes(ph)) { s += 50; why.push('téléphone'); }
    const n = nameOf(demo.clinicName);
    if (n && lead.k.name) {
        if (n === lead.k.name) { s += 35; why.push('nom'); }
        else if (n.length > 5 && lead.k.name.length > 5 && (n.includes(lead.k.name) || lead.k.name.includes(n))) { s += 20; why.push('nom proche'); }
    }
    if (s && lead.k.city && nameOf(demo.address).includes(lead.k.city)) { s += 10; why.push('ville'); }
    return { s, why };
}

async function candidates(demo, q = '') {
    const leads = await allLeads();
    let out = leads.map(l => ({ l, ...score(demo, l) })).filter(x => x.s >= 30);
    const qq = nameOf(q);
    if (qq.length >= 2) {
        const seen = new Set(out.map(x => x.l.id));
        const flat = qq.replace(/ /g, '');
        out = out.concat(leads.filter(l => !seen.has(l.id) && (l.k.name.includes(qq) || l.k.name.replace(/ /g, '').includes(flat))).slice(0, 15).map(l => ({ l, s: 0, why: ['recherche'] })));
    }
    return out.sort((a, b) => b.s - a.s).slice(0, 15).map(({ l, s, why }) => ({ id: l.id, name: l.name, city: l.city, status: l.status, website: l.website, demoId: l.demoId, score: s, why }));
}

async function link(demoId, leadId) {
    const dref = db.collection('demos').doc(demoId);
    const demo = (await dref.get()).data();
    if (!demo) throw Object.assign(new Error('Démo introuvable.'), { status: 404 });
    if (demo.leadId && demo.leadId !== leadId) await db.collection('leads').doc(demo.leadId).set({ demo_id: null, demo_slug: null }, { merge: true }).catch(() => { });
    if (!leadId) { await dref.set({ leadId: null }, { merge: true }); forget(); return { leadId: null }; }
    const lref = db.collection('leads').doc(leadId);
    const lead = (await lref.get()).data();
    if (!lead) throw Object.assign(new Error('Lead introuvable.'), { status: 404 });
    // A lead has one demo: the previous one is unlinked
    if (lead.demo_id && lead.demo_id !== demoId) await db.collection('demos').doc(lead.demo_id).set({ leadId: null }, { merge: true }).catch(() => { });
    await dref.set({ leadId, leadLinkedAt: nowIso() }, { merge: true });
    await lref.set({ demo_id: demoId, demo_slug: demo.slug || null, demo_linked_at: nowIso() }, { merge: true });
    forget();
    return { leadId, lead: { id: leadId, name: lead.business_name || '', status: lead.status || '' } };
}

/** Links the best match only when it is clear (≥ 50 and well ahead of the next). */
async function autoLink(demoId) {
    const demo = (await db.collection('demos').doc(demoId).get()).data();
    if (!demo) throw Object.assign(new Error('Démo introuvable.'), { status: 404 });
    if (demo.leadId) return { leadId: demo.leadId, already: true };
    const c = (await candidates(demo)).filter(x => !x.demoId || x.demoId === demoId);
    if (c[0] && c[0].score >= 50 && (!c[1] || c[0].score - c[1].score >= 20)) return { ...(await link(demoId, c[0].id)), why: c[0].why };
    return { leadId: null, candidates: c.slice(0, 5) };
}

async function createLead(demoId) {
    const demo = (await db.collection('demos').doc(demoId).get()).data();
    if (!demo) throw Object.assign(new Error('Démo introuvable.'), { status: 404 });
    const parts = String(demo.address || '').split(',').map(s => s.trim()).filter(Boolean);
    const ref = db.collection('leads').doc();
    await ref.set({
        business_name: demo.clinicName || '', website: demo.websiteUrl || '', phone: demo.phone || '', email: demo.email || '', address: demo.address || '',
        // "1 rue X, Montréal, QC H1H 1H1, Canada" → Montréal (the part before the province / state code)
        city: (() => { const i = parts.findIndex((p, k) => k > 0 && /^[A-Z]{2}\b/.test(p)); return (i > 0 ? parts[i - 1] : parts[1] || '').replace(/\b[A-Z]{2}\s*[\dA-Z]{3}.*$/, '').trim(); })(), category: demo.industry || '',
        preferredLanguage: demo.lang === 'fr' ? 'fr' : 'en', status: 'CONTACTED', source: 'demo', created_at: nowIso()
    });
    forget();
    return link(demoId, ref.id);
}

async function autoAll() {
    const s = await db.collection('demos').get();
    const out = [];
    for (const d of s.docs) {
        if (d.data().leadId) { out.push({ demo: d.data().clinicName, already: true }); continue; }
        const r = await autoLink(d.id);
        out.push({ demo: d.data().clinicName, leadId: r.leadId, why: r.why, best: r.candidates?.[0] ? `${r.candidates[0].name} (${r.candidates[0].score})` : null });
    }
    return out;
}

function mountLeadLink(router, { verifyToken, staff }) {
    const h = (fn) => async (req, res) => { try { res.json({ success: true, ...(await fn(req)) }); } catch (e) { res.status(e.status || 400).json({ success: false, error: e.message }); } };
    router.post('/leads/auto-all', verifyToken, staff, h(async () => ({ results: await autoAll() })));
    router.get('/:id/lead-candidates', verifyToken, staff, h(async (req) => {
        const demo = (await db.collection('demos').doc(req.params.id).get()).data();
        if (!demo) throw Object.assign(new Error('Démo introuvable.'), { status: 404 });
        return { leadId: demo.leadId || null, candidates: await candidates(demo, String(req.query.q || '').slice(0, 80)) };
    }));
    router.post('/:id/lead/auto', verifyToken, staff, h(async (req) => autoLink(req.params.id)));
    router.post('/:id/lead/create', verifyToken, staff, h(async (req) => createLead(req.params.id)));
    router.post('/:id/lead', verifyToken, staff, h(async (req) => link(req.params.id, req.body?.leadId ? String(req.body.leadId) : null)));
}

module.exports = { mountLeadLink, autoLink, autoAll, candidates, link, _score: score, _domainOf: domainOf };
