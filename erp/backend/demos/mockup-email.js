// Confirmation email of a demo site's request form (public).
// Replaces the old open /api/emails/send: the server writes the email itself, only to the person who just
// filled the form (demos/{id}/mockup_appointments/{appointmentId}), once, within 15 minutes.
const { Resend } = require('resend');
const { db } = require('../firebase-admin');

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.EMAIL_FROM && !process.env.EMAIL_FROM.includes('resend.dev') ? process.env.EMAIL_FROM : 'info@solutionsquasar.ca';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => /^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? String(u) : '';

// Slot booked on the demo site (automated booking), 'YYYY-MM-DDTHH:MM' in the business's local time: written
// as is, never shifted by the server's time zone.
function slotText(slot, lang) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(slot || ''));
    if (!m) return '';
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    const loc = lang === 'en' ? 'en-US' : 'fr-CA';
    const day = d.toLocaleDateString(loc, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const time = d.toLocaleTimeString(loc, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' });
    return `${day} ${lang === 'en' ? 'at' : 'à'} ${time}`;
}

const T = {
    fr: { subject: (n) => `Confirmation de votre demande – ${n}`, title: 'Demande envoyée !', hello: 'Bonjour', body: (s, n) => `Nous avons bien reçu votre demande${s ? ` pour <strong>${s}</strong>` : ''} chez ${n}.`, next: 'Notre équipe vous contactera sous peu.', details: 'Détails', back: 'Retour au site', booked: 'Votre rendez-vous', bookedSubject: (n) => `Rendez-vous confirmé – ${n}`, bookedNext: 'Besoin de changer l’heure ? Répondez simplement à ce courriel.' },
    en: { subject: (n) => `Your request – ${n}`, title: 'Request sent!', hello: 'Hello', body: (s, n) => `We have received your request${s ? ` for <strong>${s}</strong>` : ''} at ${n}.`, next: 'Our team will contact you shortly.', details: 'Details', back: 'Back to the website', booked: 'Your appointment', bookedSubject: (n) => `Appointment confirmed – ${n}`, bookedNext: 'Need another time? Just reply to this email.' }
};

async function sendMockupEmail(demoId, { appointmentId } = {}) {
    if (!resend) throw Object.assign(new Error('email_off'), { status: 503 });
    const id = String(demoId || ''), aid = String(appointmentId || '');
    if (!/^[\w-]{1,64}$/.test(id) || !/^[\w-]{1,64}$/.test(aid)) throw Object.assign(new Error('bad_request'), { status: 400 });
    const demoSnap = await db.collection('demos').doc(id).get();
    if (!demoSnap.exists) throw Object.assign(new Error('not_found'), { status: 404 });
    const ref = demoSnap.ref.collection('mockup_appointments').doc(aid);
    // Claim the send in a transaction: one email per request, only for a fresh request
    const lead = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw Object.assign(new Error('not_found'), { status: 404 });
        const a = s.data();
        const created = a.createdAt?.toMillis ? a.createdAt.toMillis() : Date.parse(a.createdAt || 0);
        if (a.emailSentAt || !created || Date.now() - created > 15 * 60e3) throw Object.assign(new Error('already_sent'), { status: 409 });
        tx.update(ref, { emailSentAt: new Date().toISOString() });
        return a;
    });
    const email = String(lead.email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) throw Object.assign(new Error('bad_email'), { status: 400 });

    const d = demoSnap.data();
    const lang = lead.lang === 'en' || (lead.lang !== 'fr' && d.lang === 'en') ? 'en' : 'fr';
    const L = T[lang];
    const when = slotText(lead.slot, lang);
    const name = esc(String(d.clinicName || '').slice(0, 120));
    const color = /^#[0-9a-f]{6}$/i.test(d.primaryColor || '') ? d.primaryColor : '#B5A18C';
    const service = lead.service && lead.service !== 'Other' ? esc(String(lead.service).slice(0, 120)) : '';
    const back = d.slug ? `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug)}` : 'https://solutionsquasar.ca';
    const logo = safeUrl(d.logoUrl);
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f6f6f6;padding:20px;">
        <div style="background:#fff;border-radius:10px;overflow:hidden;">
            <div style="background:${color};padding:28px 20px;text-align:center;">${logo ? `<img src="${esc(logo)}" alt="${name}" style="max-height:60px;max-width:200px;background:#fff;border-radius:8px;padding:8px;">` : `<h1 style="color:#fff;margin:0;">${name}</h1>`}</div>
            <div style="padding:36px 30px;color:#555;font-size:16px;line-height:1.6;">
                <h2 style="color:#222;margin-top:0;">${esc(L.title)}</h2>
                <p>${esc(L.hello)} ${esc(String(lead.firstName || '').slice(0, 60))},</p>
                <p>${L.body(service, name)}</p>
                <div style="background:#f5f5f5;border-left:4px solid ${color};padding:14px 16px;margin:22px 0;">
                    <strong>${esc(L.details)}</strong><br>${esc(String(lead.firstName || '').slice(0, 60))} ${esc(String(lead.lastName || '').slice(0, 60))} · ${esc(String(lead.phone || '').slice(0, 40))}${service ? ` · ${service}` : ''}
                </div>
                ${when ? `<div style="background:#f5f5f5;border-left:4px solid ${color};color:#222;padding:14px 16px;margin:0 0 22px;"><span style="font-size:13px;color:#666;">${esc(L.booked)}</span><br><strong style="font-size:18px;">${esc(when)}</strong></div>` : ''}
                <p>${esc(when ? L.bookedNext : L.next)}</p>
                <p style="text-align:center;margin-top:32px;"><a href="${esc(back)}" style="background:${color};color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:bold;">${esc(L.back)}</a></p>
            </div>
            <div style="background:#eee;padding:16px;text-align:center;font-size:12px;color:#888;">© ${new Date().getFullYear()} ${name}${d.address ? ` · ${esc(String(d.address).slice(0, 200))}` : ''}</div>
        </div></div>`;
    const r = await resend.emails.send({ from: `AI ERP Demo <${FROM}>`, to: [email], subject: (when ? L.bookedSubject : L.subject)(String(d.clinicName || '').slice(0, 120)), html });
    if (r.error) throw new Error(r.error.message);
    return { sent: true };
}

module.exports = { sendMockupEmail, slotText };
