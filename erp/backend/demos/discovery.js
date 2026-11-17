/**
 * "Book a discovery call" from a demo (public, prospect side): the business owner who viewed their demo asks
 * Solutions Quasar to call them back. Saved under demos/{id}/discovery_requests, summarized on the demo
 * (demo.discovery { count, lastAt, name }) for the ERP Démos screen, and emailed to the team right away.
 *
 *   POST /api/demos/:id/discovery  { name, phone, email, when, message, lang, page }
 *
 * Limits: 5 requests per demo per day, 10 per IP per hour (no login on a public page).
 */
const { admin, db } = require('../firebase-admin');

const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const WHEN = { asap: 'Dès que possible', morning: 'Le matin', afternoon: 'L\'après-midi', evening: 'En fin de journée' };
const ipHits = new Map();

async function requestDiscovery(demoId, body = {}, { ip = '' } = {}) {
    const now = Date.now();
    const hits = (ipHits.get(ip) || []).filter(t => now - t < 3600e3);
    if (hits.length >= 10) throw err('rate_limit', 429);
    hits.push(now); ipHits.set(ip, hits); if (ipHits.size > 5000) ipHits.clear();

    const name = str(body.name, 120), phone = str(body.phone, 40), email = str(body.email, 160).toLowerCase();
    if (name.length < 2) throw err('name');
    const phoneOk = phone.replace(/\D/g, '').length >= 7, emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
    if (!phoneOk && !emailOk) throw err('contact');
    const when = WHEN[body.when] ? body.when : 'asap';

    const ref = db.collection('demos').doc(String(demoId));
    const snap = await ref.get();
    if (!snap.exists) throw err('not_found', 404);
    const d = snap.data();
    const today = new Date().toISOString().slice(0, 10);
    const sameDay = d.discovery?.day === today ? d.discovery.today || 0 : 0;
    if (sameDay >= 5) throw err('rate_limit', 429);

    const req = {
        name, phone: phoneOk ? phone : '', email: emailOk ? email : '', when, message: str(body.message, 1000),
        lang: body.lang === 'fr' ? 'fr' : 'en', page: str(body.page, 40), ip: str(ip, 60), createdAt: new Date().toISOString(), status: 'new'
    };
    await ref.collection('discovery_requests').add(req);
    await ref.set({ discovery: { count: admin.firestore.FieldValue.increment(1), lastAt: req.createdAt, name, day: today, today: sameDay + 1 } }, { merge: true });

    const site = process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca';
    await require('../email-alert-service').sendAdminAlertEmail({
        subject: `📞 Appel découverte demandé : ${d.clinicName || 'Démo'}`,
        title: esc(`${name} veut un appel découverte`),
        badgeText: 'Démo', badgeColor: '#3ecf8e',
        details: [
            { label: 'Démo', value: esc(d.clinicName || demoId) },
            { label: 'Nom', value: esc(name) },
            ...(req.phone ? [{ label: 'Téléphone', value: esc(req.phone) }] : []),
            ...(req.email ? [{ label: 'Courriel', value: esc(req.email) }] : []),
            { label: 'Moment préféré', value: esc(WHEN[when]) },
            { label: 'Langue', value: req.lang === 'fr' ? 'Français' : 'Anglais' },
            { label: 'Vu depuis', value: esc(req.page === 'erp' ? 'le logiciel de la démo' : 'le site de la démo') }
        ],
        snippet: esc(req.message),
        ctaUrl: `${site}/erp/#demos`, ctaText: 'Ouvrir les démos'
    }).catch(e => console.warn('[Demo discovery] Team alert failed:', e.message));
    return { ok: true };
}

module.exports = { requestDiscovery };
