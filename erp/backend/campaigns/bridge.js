/**
 * Bridge from a campaign to the CLIENT: only booked meetings (and positive replies) cross it.
 *
 * 1. Quasar client portal (campaign.projectId): a portal event (notification + email to the client) — the event
 *    itself is already in their Google Calendar (booking.js).
 * 2. External client ERP (optional): POST to campaign.bridge.webhookUrl, JSON body signed with HMAC-SHA256
 *    (header X-Quasar-Signature: sha256=<hex>, X-Quasar-Timestamp), secret in campaigns/{cid}/private/secrets.
 * 3. Email to the client's notification address and to the Quasar team.
 */
const crypto = require('crypto');
const axios = require('axios');
const store = require('./store');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmt = (iso, tz) => new Date(iso).toLocaleString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

async function bridgeSecret(cid, { rotate = false } = {}) {
    const ref = store.secrets(cid);
    const cur = (await ref.get()).data()?.bridgeSecret;
    if (cur && !rotate) return cur;
    const next = 'whsec_' + crypto.randomBytes(24).toString('base64url');
    await ref.set({ bridgeSecret: next, rotatedAt: store.nowIso() }, { merge: true });
    return next;
}

function sign(secret, timestamp, body) {
    return 'sha256=' + crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

/** Sends one event to the client's webhook. Never throws (logged instead). */
async function postWebhook(c, type, data, { http = axios } = {}) {
    if (!c.bridge?.enabled || !c.bridge.webhookUrl) return { skipped: true };
    const body = JSON.stringify({ type, campaignId: c.id, campaign: c.name, createdAt: store.nowIso(), data });
    const ts = Math.floor(Date.now() / 1000).toString();
    try {
        const secret = await bridgeSecret(c.id);
        const r = await http.post(c.bridge.webhookUrl, body, {
            timeout: 10000,
            headers: { 'Content-Type': 'application/json', 'User-Agent': 'Quasar-Campaigns/1.0', 'X-Quasar-Event': type, 'X-Quasar-Timestamp': ts, 'X-Quasar-Signature': sign(secret, ts, body) }
        });
        await store.logEvent(c.id, 'bridge_sent', { event: type, status: r.status });
        return { ok: true, status: r.status };
    } catch (e) {
        await store.logEvent(c.id, 'bridge_error', { event: type, error: store.str(e.response?.status ? `HTTP ${e.response.status}` : e.message, 200) });
        return { ok: false, error: e.message };
    }
}

async function emailAlert(to, { subject, title, details, snippet, ctaUrl, ctaText }) {
    if (!to) return;
    await require('../email-alert-service').sendAdminAlertEmail({ to, subject, title: esc(title), badgeText: 'Discovery call', badgeColor: '#3ecf8e', details, snippet: esc(snippet || ''), ctaUrl, ctaText })
        .catch(e => console.warn('[Campaigns] alert email:', e.message));
}

async function meetingBooked(c, m, prospectId) {
    const when = fmt(m.start, c.booking.timeZone);
    let p = null;
    if (prospectId) p = (await store.prospects(c.id).doc(prospectId).get().catch(() => null))?.data() || null;
    const lead = {
        name: m.name, email: m.email, phone: m.phone || p?.phone || '', company: m.company || p?.company || '',
        website: p?.website || '', city: p?.city || '', industry: p?.industry || '', googleRating: p?.rating || null, googleReviews: p?.reviews || null,
        fitScore: p?.score ?? null, notes: m.message || ''
    };
    const tasks = [];
    if (c.projectId) {
        tasks.push(require('../portal-events').emit(c.projectId, {
            type: 'appointment_booked', level: 'success', tab: 'agenda', emailClient: true,
            title: { fr: 'Nouvel appel découverte réservé', en: 'New discovery call booked' },
            body: { fr: `${lead.company || lead.name} — ${when}`, en: `${lead.company || lead.name} — ${when}` },
            details: [
                { label: { fr: 'Quand', en: 'When' }, value: when },
                { label: { fr: 'Contact', en: 'Contact' }, value: `${lead.name} · ${lead.email}${lead.phone ? ` · ${lead.phone}` : ''}` },
                ...(lead.company ? [{ label: { fr: 'Entreprise', en: 'Company' }, value: lead.company }] : []),
                ...(m.meetLink ? [{ label: { fr: 'Lien Meet', en: 'Meet link' }, value: m.meetLink }] : [])
            ]
        }).catch(e => console.warn('[Campaigns] portal event:', e.message)));
    }
    tasks.push(postWebhook(c, 'meeting.booked', { meeting: { id: m.id, start: m.start, end: m.end, timeZone: c.booking.timeZone, location: m.location, meetLink: m.meetLink }, lead }));
    const details = [
        { label: 'When', value: esc(when) }, { label: 'Name', value: esc(lead.name) }, { label: 'Email', value: esc(lead.email) },
        ...(lead.phone ? [{ label: 'Phone', value: esc(lead.phone) }] : []), ...(lead.company ? [{ label: 'Company', value: esc(lead.company) }] : []),
        ...(lead.website ? [{ label: 'Website', value: esc(lead.website) }] : []), ...(m.meetLink ? [{ label: 'Meet', value: esc(m.meetLink) }] : [])
    ];
    tasks.push(emailAlert(c.notify.clientEmail, { subject: `New discovery call: ${lead.company || lead.name} · ${when}`, title: `${lead.name} booked a ${c.booking.title}`, details, snippet: lead.notes, ctaUrl: m.meetLink || 'https://calendar.google.com', ctaText: m.meetLink ? 'Open Meet link' : 'Open calendar' }));
    tasks.push(emailAlert(c.notify.teamEmail || null, { subject: `📅 [${c.name}] RDV réservé : ${lead.company || lead.name}`, title: `Campagne ${c.name} : ${lead.name} a réservé`, details, snippet: lead.notes, ctaUrl: `https://solutionsquasar.ca/erp/#campaigns?id=${c.id}`, ctaText: 'Ouvrir la campagne' }));
    await Promise.allSettled(tasks);
}

async function replyReceived(c, p, snippet) {
    const tasks = [postWebhook(c, 'lead.replied', { lead: { company: p.company, email: p.email, phone: p.phone || '', website: p.website || '', city: p.city || '' }, snippet })];
    tasks.push(emailAlert(c.notify.teamEmail || null, {
        subject: `💬 [${c.name}] Réponse de ${p.company}`, title: `${p.company} a répondu`, details: [{ label: 'Courriel', value: esc(p.email) }],
        snippet, ctaUrl: `https://solutionsquasar.ca/erp/#campaigns?id=${c.id}`, ctaText: 'Ouvrir la campagne'
    }));
    await Promise.allSettled(tasks);
}

module.exports = { meetingBooked, replyReceived, postWebhook, bridgeSecret, sign };
