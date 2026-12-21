/**
 * Online booking: prospects pick a time slot on solutionsquasar.ca/rdv, with the right team member.
 *
 * Data
 *   booking_types/{id}   { slug, active, order, name_fr, name_en, desc_fr, desc_en, duration, step, bufferBefore, bufferAfter,
 *                          minNoticeHours, maxDaysAhead, maxPerDay, location: 'meet'|'phone', assignment: 'round_robin'|'fixed', memberIds[] }
 *   team/{id}.booking    { enabled, slug, timeZone, weekly { "1": [["09:00","12:00"], …] }, daysOff[] , color }   (see accounts.js for calendars)
 *   booking_links/{tok}  personal link: { typeId, memberId, leadId, clientId, demoId, quoteId, prefill{}, lang, opens, bookedAt, appointmentId }
 *   appointments/{id}    the existing collection (SMS reminders J-24 / H-1 / H-0), plus memberId, typeId, endTime, day, manageToken, source…
 *
 * Without any team member set up, the Quasar calendar itself is the only member ("master"), with the hours of
 * "Horaires réservables" (settings/booking_settings).
 *
 * Public  GET  /api/booking/page?type=&member=&l=&m=      page data (types, members, prefill, or the appointment to manage)
 *         GET  /api/booking/slots?type=&member=&l=&m=     free slots (ISO, next maxDaysAhead days)
 *         POST /api/booking/book                          { type, member, l, start, name, email, phone, company, message, tz, lang }
 *         POST /api/booking/manage/:token/cancel | /reschedule { start }
 * Staff   POST /api/booking/links                         personal link → { url }
 *         GET  /api/booking/members/:id/connect           Google consent URL for a member's own calendar
 *         POST /api/booking/members/:id/disconnect
 *         GET  /api/booking/team-events?timeMin&timeMax   events of the members' own calendars (ERP calendar)
 *         POST /api/booking/seed                          default appointment types
 */
const express = require('express');
const crypto = require('crypto');
const { db } = require('../firebase-admin');
const accounts = require('./accounts');

const PUBLIC = process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca';
const BOOKING_CLIENT_TOKEN = process.env.BOOKING_CLIENT_TOKEN || 'pq-booking-v1';
const TURNSTILE_SITE_KEY = process.env.TURNSTILE_SITE_KEY || '';
const TURNSTILE_SECRET_KEY = process.env.TURNSTILE_SECRET_KEY || '';
const CYRILLIC_RE = /[А-Яа-яЁё]/;
const SPAM_LINK_RE = /(https?:\/\/|www\.|bit\.ly|tinyurl\.com|t\.me\/|wa\.me\/)/i;
const DISPOSABLE_DOMAINS = new Set([
    'mailinator.com', 'guerrillamail.com', 'guerrillamail.org', 'tempmail.com', 'temp-mail.org',
    '10minutemail.com', 'yopmail.com', 'sharklasers.com', 'trashmail.com', 'throwawaymail.com',
    'getnada.com', 'dispostable.com', 'fakeinbox.com', 'maildrop.cc', 'mohmal.com', 'burnermail.io'
]);
const normPhone = (p) => String(p || '').replace(/\D/g, '');
const isNorthAmericaPhone = (p) => { const d = normPhone(p); return d.length === 10 || (d.length === 11 && d.startsWith('1')); };
const hashVal = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const isDisposableEmail = (e) => DISPOSABLE_DOMAINS.has(String(e || '').split('@')[1]?.toLowerCase() || '');

function isBotPayload(body = {}, { hasLink = false } = {}) {
    if (body.website) return true; // honeypot
    const elapsed = Number(body.elapsedMs);
    if (!hasLink && Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 2500) return true; // filled faster than human
    const fields = [body.name, body.company, body.message].map(v => String(v || ''));
    if (fields.some(f => CYRILLIC_RE.test(f))) return true;
    if ([body.name, body.company].some(f => SPAM_LINK_RE.test(String(f || '')))) return true;
    return false;
}

async function verifyTurnstile(tokenVal, ip) {
    if (!TURNSTILE_SECRET_KEY) return true;
    if (!tokenVal || typeof tokenVal !== 'string') throw err('captcha_required', 400);
    try {
        const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ secret: TURNSTILE_SECRET_KEY, response: tokenVal, ...(ip ? { remoteip: ip } : {}) })
        });
        const data = await res.json().catch(() => ({}));
        if (!data.success) throw err('captcha_failed', 403);
        return true;
    } catch (e) {
        if (e.status) throw e;
        console.warn('[Booking] Turnstile verification error:', e.message);
        throw err('captcha_failed', 403);
    }
}

async function checkActiveDuplicate({ email, phone }) {
    const nowIso = new Date().toISOString();
    const byEmail = await db.collection('appointments')
        .where('prospectEmail', '==', email)
        .where('status', '==', 'confirmed')
        .limit(10).get();
    if (byEmail.docs.some(d => String(d.data().appointmentTime || '') > nowIso)) {
        throw err('already_booked', 409);
    }
    const cleanP = normPhone(phone);
    if (cleanP.length >= 10) {
        const byPhone = await db.collection('appointments')
            .where('prospectPhone', '==', phone)
            .where('status', '==', 'confirmed')
            .limit(10).get();
        if (byPhone.docs.some(d => String(d.data().appointmentTime || '') > nowIso)) {
            throw err('already_booked', 409);
        }
    }
}

async function checkPersistentIpLimit(ip) {
    if (!ip) return;
    const since = new Date(Date.now() - 24 * 3600e3).toISOString();
    const recent = await db.collection('appointments')
        .where('ip', '==', str(ip, 60))
        .limit(20).get();
    const count = recent.docs.filter(d => String(d.data().created_at || '') >= since).length;
    if (count >= 2) throw err('rate_limit', 429);
}

async function requestOtp(body = {}, { ip = '' } = {}) {
    const c = await context({ type: body.type, member: body.member, l: body.l });
    if (c.link) return { ok: true, required: false };
    if (isBotPayload(body, { hasLink: false })) return { ok: true, sent: true }; // silent fake success for bots
    const email = str(body.email, 160).toLowerCase();
    const lang = body.lang === 'fr' ? 'fr' : 'en';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err('email');
    if (isDisposableEmail(email)) throw err('disposable_email');
    await verifyTurnstile(body.turnstileToken, ip);
    await checkActiveDuplicate({ email, phone: str(body.phone, 40) });
    await checkPersistentIpLimit(ip);

    const key = hashVal(email);
    const ref = db.collection('booking_otps').doc(key);
    const now = Date.now();
    const prev = await ref.get();
    if (prev.exists) {
        const d = prev.data();
        if (d.lastSentAt && now - d.lastSentAt < 45e3) throw err('otp_cooldown', 429);
        const recentSends = (d.sentTimes || []).filter(t => now - t < 15 * 60e3);
        if (recentSends.length >= 2) throw err('rate_limit', 429);
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const sentTimes = prev.exists ? (prev.data().sentTimes || []).filter(t => now - t < 15 * 60e3) : [];
    sentTimes.push(now);
    await ref.set({
        codeHash: hashVal(`${email}:${code}`),
        expiresAt: now + 10 * 60e3,
        attempts: 0,
        lastSentAt: now,
        sentTimes,
        ip: str(ip, 60)
    });

    const fr = lang === 'fr';
    const mail = await require('../email-alert-service').sendAdminAlertEmail({
        to: email,
        subject: fr ? `Votre code de vérification : ${code} · Solutions Quasar` : `Your verification code: ${code} · Solutions Quasar`,
        title: fr ? `Code de vérification : ${code}` : `Verification code: ${code}`,
        badgeText: fr ? 'Vérification rendez-vous' : 'Booking verification',
        badgeColor: '#DFAB3A',
        snippet: fr
            ? 'Entrez ce code à 6 chiffres sur la page de réservation pour confirmer votre appel découverte. Ce code expire dans 10 minutes.'
            : 'Enter this 6-digit code on the booking page to confirm your discovery call. This code expires in 10 minutes.',
        ctaUrl: null,
        ctaText: ''
    });
    if (!mail?.success) throw err('otp_send_failed', 502);
    return { ok: true, sent: true, expiresInSec: 600 };
}

async function verifyOtp(email, otpCode) {
    const clean = String(otpCode || '').replace(/\D/g, '');
    if (clean.length !== 6) throw err('otp_invalid', 400);
    const ref = db.collection('booking_otps').doc(hashVal(email));
    const snap = await ref.get();
    if (!snap.exists) throw err('otp_expired', 400);
    const d = snap.data();
    if (Date.now() > Number(d.expiresAt || 0)) {
        await ref.delete().catch(() => { });
        throw err('otp_expired', 400);
    }
    if ((d.attempts || 0) >= 5) {
        await ref.delete().catch(() => { });
        throw err('otp_locked', 429);
    }
    const expected = Buffer.from(String(d.codeHash || ''), 'hex');
    const actual = Buffer.from(hashVal(`${email}:${clean}`), 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
        await ref.update({ attempts: (d.attempts || 0) + 1 }).catch(() => { });
        throw err('otp_invalid', 400);
    }
    await ref.delete().catch(() => { });
    return true;
}
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const token = (n = 12) => crypto.randomBytes(n).toString('base64url');
const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

// ---------- Time zones ----------
function tzOffsetMin(ts, tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ts) / 60000;
}
/** Wall time "HH:MM" on day "YYYY-MM-DD" in a time zone → epoch ms. */
function zoned(key, hm, tz) {
    const [y, m, d] = key.split('-').map(Number), [h, mi] = hm.split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, h, mi);
    let t = guess - tzOffsetMin(guess, tz) * 60000;
    const off2 = tzOffsetMin(t, tz);
    t = guess - off2 * 60000;
    return t;
}
const dayKey = (ts, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
const addDays = (key, n) => { const t = new Date(`${key}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dowOf = (key) => new Date(`${key}T12:00:00Z`).getUTCDay();
const validTz = (tz) => { if (typeof tz !== 'string' || !tz) return false; try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch (_) { return false; } };

// ---------- Settings ----------
const DEFAULT_WEEKLY = { 1: [['09:00', '12:00'], ['13:00', '17:00']], 2: [['09:00', '12:00'], ['13:00', '17:00']], 3: [['09:00', '12:00'], ['13:00', '17:00']], 4: [['09:00', '12:00'], ['13:00', '17:00']], 5: [['09:00', '12:00'], ['13:00', '16:00']] };

function cleanBooking(b = {}, fallbackName = '') {
    const weekly = {};
    for (const [k, v] of Object.entries(b.weekly || DEFAULT_WEEKLY)) {
        if (!/^[0-6]$/.test(k)) continue;
        const ranges = (Array.isArray(v) ? v : []).filter(r => Array.isArray(r) && HM.test(r[0]) && HM.test(r[1]) && r[0] < r[1]).slice(0, 6);
        if (ranges.length) weekly[k] = ranges;
    }
    return {
        enabled: b.enabled !== false,
        slug: slugify(b.slug || fallbackName) || 'equipe',
        timeZone: validTz(b.timeZone) ? b.timeZone : 'America/Moncton',
        weekly, daysOff: (b.daysOff || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 200),
        color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#DFA53A'
    };
}

/** Bookable members: team members (booking enabled + calendar connected), or the Quasar calendar alone. */
async function members() {
    const [team, cfg, legacy] = await Promise.all([
        db.collection('team').get(),
        db.collection('settings').doc('google_calendar_config').get(),
        db.collection('settings').doc('booking_settings').get()
    ]);
    const masterEmail = String(cfg.exists ? cfg.data().googleEmail || '' : '').toLowerCase();
    // Hours of the Quasar calendar ("Horaires réservables")
    const legacyHours = () => {
        const s = legacy.exists ? legacy.data() : {};
        const sh = String(Math.min(23, Number(s.startHour ?? 9))).padStart(2, '0'), eh = String(Math.min(23, Number(s.endHour ?? 17))).padStart(2, '0');
        return { timeZone: s.timeZone, weekly: Object.fromEntries((s.daysOfWeek || [1, 2, 3, 4, 5]).map(dd => [String(dd), [[`${sh}:00`, `${eh}:00`]]])) };
    };
    const list = [];
    for (const d of team.docs) {
        const m = d.data();
        const src = await accounts.sourceOf(d.id, m);
        // The member who is the Quasar calendar keeps its hours until their own card sets some
        const booking = cleanBooking(src === accounts.MASTER && !Object.keys(m.booking?.weekly || {}).length ? { ...(m.booking || {}), ...legacyHours(), timeZone: m.booking?.timeZone || legacyHours().timeZone } : m.booking, m.name);
        list.push({ id: d.id, name: m.name || m.email || 'Quasar', role: m.role || '', email: m.email || '', photo: m.photoURL || m.photo || '', booking, connected: !!src, isMaster: src === accounts.MASTER });
    }
    // A member owns the Quasar calendar by their team email, or by connecting that same Google account
    const ownsMaster = team.docs.some(d => [d.data().email, d.data().calendar?.email].some(e => String(e || '').toLowerCase() === masterEmail));
    if (masterEmail && !ownsMaster && cfg.data()?.googleTokens?.refresh_token) {
        // Nobody of the team owns the Quasar calendar yet: it books with the "Horaires réservables" hours
        list.push({ id: 'master', name: 'Solutions Quasar', role: '', email: masterEmail, photo: '', booking: cleanBooking({ slug: 'quasar', ...legacyHours() }), connected: true, isMaster: true });
    }
    return list;
}

const DEFAULT_TYPES = (fixedId) => [
    {
        slug: 'decouverte', active: true, order: 1, name_fr: 'Appel découverte', name_en: 'Discovery call',
        desc_fr: 'On fait connaissance, vous nous parlez de votre entreprise et de vos objectifs, et on voit ensemble ce qui vous aiderait vraiment.',
        desc_en: 'We get to know you, you tell us about your business and goals, and we look together at what would really help.',
        duration: 30, step: 30, bufferBefore: 0, bufferAfter: 10, minNoticeHours: 4, maxDaysAhead: 21, maxPerDay: 6, location: 'meet', assignment: 'round_robin', memberIds: []
    },
    {
        slug: 'demo', active: true, order: 2, name_fr: 'Présentation de votre démo', name_en: 'Your demo walkthrough',
        desc_fr: 'On vous présente le site et le logiciel préparés pour vous, et on les adapte à votre façon de travailler.',
        desc_en: 'We walk you through the website and software prepared for you, and shape them to the way you work.',
        duration: 45, step: 60, bufferBefore: 0, bufferAfter: 15, minNoticeHours: 4, maxDaysAhead: 21, maxPerDay: 4, location: 'meet', assignment: fixedId ? 'fixed' : 'round_robin', memberIds: fixedId ? [fixedId] : []
    }
];

async function seedTypes() {
    const snap = await db.collection('booking_types').limit(1).get();
    if (!snap.empty) return { created: 0 };
    const ms = await members();
    const cfg = await db.collection('settings').doc('google_calendar_config').get();
    const masterEmail = String(cfg.data()?.googleEmail || '').toLowerCase();
    const owner = ms.find(m => m.email.toLowerCase() === masterEmail) || ms[0];
    const batch = db.batch();
    for (const t of DEFAULT_TYPES(owner?.id)) batch.set(db.collection('booking_types').doc(), { ...t, createdAt: new Date().toISOString() });
    await batch.commit();
    return { created: 2 };
}

function cleanType(id, t) {
    const n = (v, d, min, max) => Math.min(max, Math.max(min, Number.isFinite(Number(v)) ? Math.round(Number(v)) : d));
    return {
        id, slug: slugify(t.slug || t.name_fr) || id, active: t.active !== false, order: n(t.order, 9, 0, 99),
        name_fr: str(t.name_fr || t.name_en, 80), name_en: str(t.name_en || t.name_fr, 80), desc_fr: str(t.desc_fr, 400), desc_en: str(t.desc_en, 400),
        duration: n(t.duration, 30, 10, 240), step: n(t.step, 30, 10, 120), bufferBefore: n(t.bufferBefore, 0, 0, 120), bufferAfter: n(t.bufferAfter, 0, 0, 120),
        minNoticeHours: n(t.minNoticeHours, 4, 0, 168), maxDaysAhead: n(t.maxDaysAhead, 21, 1, 90), maxPerDay: n(t.maxPerDay, 8, 1, 30),
        location: t.location === 'phone' ? 'phone' : 'meet', assignment: t.assignment === 'fixed' ? 'fixed' : 'round_robin', memberIds: (t.memberIds || []).map(String)
    };
}
async function types() {
    let snap = await db.collection('booking_types').get();
    if (snap.empty) { await seedTypes(); snap = await db.collection('booking_types').get(); }
    return snap.docs.map(d => cleanType(d.id, d.data())).filter(t => t.active).sort((a, b) => a.order - b.order);
}

/** The members who can take this type (optionally one member by slug or id). */
function candidates(type, ms, memberKey = null) {
    let list = ms.filter(m => m.connected && m.booking.enabled && Object.keys(m.booking.weekly).length);
    // "master" (in a type, a link or an appointment) means whoever is the Quasar calendar: virtual member or team member
    const is = (m, key) => m.id === key || (key === 'master' && m.isMaster);
    if (type.memberIds.length) list = list.filter(m => type.memberIds.some(k => is(m, k)));
    if (memberKey) list = list.filter(m => is(m, memberKey) || m.booking.slug === memberKey);
    return list;
}

// ---------- Availability ----------

async function confirmedOf(memberId) {
    const s = await db.collection('appointments').where('memberId', '==', memberId).where('status', '==', 'confirmed').get();
    return s.docs.map(d => ({ id: d.id, ...d.data() }));
}

/**
 * Free slots of a type: Map(epochMs → [memberId…]).
 * ignoreAppointmentId: when moving an appointment, its own time does not count as busy.
 */
async function freeSlots(type, ms, { now = Date.now(), only = null, ignore = null } = {}) {
    const out = new Map();
    const from = now + type.minNoticeHours * 3600e3;
    const until = now + (type.maxDaysAhead + 1) * 86400e3;
    await Promise.all(ms.map(async (m) => {
        const tz = m.booking.timeZone;
        let busy = [], appts = [];
        try {
            [busy, appts] = await Promise.all([accounts.busyOf(m.id === 'master' ? null : m.id, now, until),
                // the Quasar calendar's member also owns the appointments booked on the virtual "master"
                m.isMaster && m.id !== 'master' ? Promise.all([confirmedOf(m.id), confirmedOf('master')]).then(r => r.flat()) : confirmedOf(m.id)]);
        }
        catch (e) { console.warn('[Booking] calendar of', m.id, e.message); return; }
        if (ignore) {
            const own = appts.find(a => a.id === ignore.id);
            appts = appts.filter(a => a.id !== ignore.id);
            if (own) busy = busy.filter(b => !(b.start === Date.parse(own.appointmentTime)));
        }
        busy = busy.concat(appts.map(a => ({ start: Date.parse(a.appointmentTime), end: Date.parse(a.endTime || a.appointmentTime) + (a.endTime ? 0 : 45 * 60e3) })));
        const perDay = {};
        appts.forEach(a => { const k = dayKey(Date.parse(a.appointmentTime), tz); perDay[k] = (perDay[k] || 0) + 1; });
        const dur = type.duration * 60e3;
        for (let k = dayKey(now, tz), i = 0; i <= type.maxDaysAhead + 1; i++, k = addDays(k, 1)) {
            if (m.booking.daysOff.includes(k) || (perDay[k] || 0) >= type.maxPerDay) continue;
            for (const [a, b] of m.booking.weekly[String(dowOf(k))] || []) {
                const end = zoned(k, b, tz);
                for (let t = zoned(k, a, tz); t + dur <= end; t += type.step * 60e3) {
                    if (t < from || t > until || (only && t !== only)) continue;
                    const s = t - type.bufferBefore * 60e3, e = t + dur + type.bufferAfter * 60e3;
                    if (busy.some(x => s < x.end && e > x.start)) continue;
                    out.set(t, [...(out.get(t) || []), m.id]);
                }
            }
        }
    }));
    return out;
}

// ---------- Context of a request (type, member, personal link, appointment to manage) ----------

async function context({ type: typeKey, member, l, m: manage }) {
    const [ts, ms] = await Promise.all([types(), members()]);
    let link = null, appt = null;
    if (l) {
        const s = await db.collection('booking_links').doc(str(l, 40)).get();
        if (s.exists) link = { id: s.id, ...s.data() };
    }
    if (manage) {
        const s = await db.collection('appointments').where('manageToken', '==', str(manage, 40)).limit(1).get();
        if (s.empty) throw err('not_found', 404);
        appt = { id: s.docs[0].id, ...s.docs[0].data() };
    }
    const typeId = appt?.typeId || link?.typeId || null;
    const type = ts.find(t => t.id === typeId) || ts.find(t => t.slug === typeKey) || ts[0];
    if (!type) throw err('no_type', 404);
    const memberKey = appt?.memberId || link?.memberId || (member ? str(member, 60) : null);
    return { types: ts, members: ms, type, link, appt, memberKey };
}

const publicMember = (m) => ({ slug: m.booking.slug, name: m.name, role: m.role, photo: m.photo });
const publicType = (t) => ({ slug: t.slug, name_fr: t.name_fr, name_en: t.name_en, desc_fr: t.desc_fr, desc_en: t.desc_en, duration: t.duration, location: t.location });

async function pageData(q) {
    const c = await context(q);
    if (c.link && !c.appt) db.collection('booking_links').doc(c.link.id).set({ opens: (c.link.opens || 0) + 1, lastOpenedAt: new Date().toISOString() }, { merge: true }).catch(() => { });
    const cands = candidates(c.type, c.members, c.memberKey);
    let demo = null;
    const demoId = c.link?.demoId || (q.demo ? str(q.demo, 60) : null);
    if (demoId) { const d = await db.collection('demos').doc(demoId).get().catch(() => null); if (d?.exists) demo = { id: d.id, name: d.data().clinicName || '' }; }
    return {
        types: c.types.map(publicType), type: publicType(c.type),
        members: cands.map(publicMember), fixedMember: c.memberKey && cands.length === 1 ? publicMember(cands[0]) : null,
        prefill: { ...(c.link?.prefill || {}), ...(demo && !c.link?.prefill?.company ? { company: demo.name } : {}) },
        lang: c.link?.lang || null,
        requireOtp: !c.link,
        turnstileSiteKey: TURNSTILE_SITE_KEY || null,
        manage: c.appt ? {
            status: c.appt.status, start: c.appt.appointmentTime, end: c.appt.endTime, name: c.appt.prospectName, host: c.appt.hostName || 'Solutions Quasar',
            meetLink: c.appt.meetLink || '', location: c.appt.location || 'meet', canChange: c.appt.status === 'confirmed' && Date.parse(c.appt.appointmentTime) > Date.now() + 3600e3
        } : null
    };
}

async function slotsData(q) {
    const c = await context(q);
    const cands = candidates(c.type, c.members, c.memberKey);
    if (!cands.length) return { slots: [], reason: 'no_member' };
    const map = await freeSlots(c.type, cands, { ignore: c.appt });
    return { slots: [...map.keys()].sort((a, b) => a - b).map(t => new Date(t).toISOString()), duration: c.type.duration };
}

// ---------- Booking ----------

function reminders(at) {
    const now = Date.now();
    const mk = (type, t, always = false) => ({ type, scheduledTime: new Date(t).toISOString(), sent: false, sentAt: null, status: always || t > now ? 'pending' : 'skipped' });
    return { j24: mk('J-24h', at - 86400e3), h1: mk('H-1h', at - 3600e3), h0: mk('H-0', at, true) };
}

/** Least busy member first (upcoming confirmed appointments over 14 days), so the team shares the calls. */
async function pickMember(ids) {
    if (ids.length === 1) return ids[0];
    const horizon = Date.now() + 14 * 86400e3;
    const loads = await Promise.all(ids.map(async id => (await confirmedOf(id)).filter(a => Date.parse(a.appointmentTime) > Date.now() && Date.parse(a.appointmentTime) < horizon).length));
    const min = Math.min(...loads);
    const best = ids.filter((_, i) => loads[i] === min);
    return best[Math.floor(Math.random() * best.length)];
}

const fmt = (t, tz, lang) => new Date(t).toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

async function book(body, { ip }) {
    const c = await context({ type: body.type, member: body.member, l: body.l });
    const type = c.type;
    const lang = body.lang === 'fr' ? 'fr' : 'en';
    const start = Date.parse(body.start);
    if (isBotPayload(body, { hasLink: !!c.link })) {
        // Silent fake 200 OK for bots so they don't retry, without creating any calendar event or sending emails/SMS
        const fakeStart = Number.isFinite(start) ? start : Date.now() + 86400e3;
        return {
            ok: true,
            start: new Date(fakeStart).toISOString(),
            end: new Date(fakeStart + type.duration * 60e3).toISOString(),
            host: 'Solutions Quasar',
            meetLink: '',
            location: type.location,
            manage: token(12),
            type: lang === 'fr' ? type.name_fr : type.name_en
        };
    }
    const name = str(body.name, 120), email = str(body.email, 160).toLowerCase(), phone = str(body.phone, 40), company = str(body.company, 160), message = str(body.message, 1500);
    const tz = validTz(body.tz) ? body.tz : 'America/Moncton';
    if (name.length < 2) throw err('name');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err('email');
    if (isDisposableEmail(email)) throw err('disposable_email');
    if (!Number.isFinite(start)) throw err('slot');

    if (!c.link) {
        await verifyOtp(email, body.otpCode);
        await checkPersistentIpLimit(ip);
    }
    await checkActiveDuplicate({ email, phone });

    const cands = candidates(type, c.members, c.memberKey);
    const free = (await freeSlots(type, cands, { only: start })).get(start) || [];
    if (!free.length) throw err('slot_taken', 409);
    const memberId = await pickMember(free);
    const m = c.members.find(x => x.id === memberId);
    const end = start + type.duration * 60e3;
    const key = dayKey(start, m.booking.timeZone);
    const manageToken = token(16);
    const ref = db.collection('appointments').doc();

    // Last check inside a transaction: no other booking of this member overlaps (two visitors on the same slot)
    await db.runTransaction(async (tx) => {
        const same = await tx.get(db.collection('appointments').where('memberId', '==', memberId).where('day', '==', key));
        const clash = same.docs.map(d => d.data()).filter(a => a.status === 'confirmed').some(a => start < Date.parse(a.endTime) + type.bufferAfter * 60e3 && end + type.bufferAfter * 60e3 > Date.parse(a.appointmentTime));
        if (clash) throw err('slot_taken', 409);
        tx.create(ref, {
            leadId: c.link?.leadId || null, clientId: c.link?.clientId || null, demoId: c.link?.demoId || (body.demo ? str(body.demo, 60) : null), quoteId: c.link?.quoteId || null,
            prospectName: name, prospectEmail: email, prospectPhone: phone, company, notes: message, prospectTimezone: tz, lang,
            appointmentTime: new Date(start).toISOString(), endTime: new Date(end).toISOString(), day: key, durationMinutes: type.duration,
            memberId, hostName: m.name, hostEmail: m.email, typeId: type.id, typeName: lang === 'fr' ? type.name_fr : type.name_en, location: type.location,
            status: 'confirmed', source: 'booking_page', linkToken: c.link?.id || null, manageToken, ip: str(ip, 60),
            meetLink: '', google_calendar_synced: false, google_event_id: null,
            reminders: (phone && isNorthAmericaPhone(phone)) ? reminders(start) : {}, created_at: new Date().toISOString()
        });
    });

    // Google event in the member's calendar: the prospect receives Google's invitation (with Meet and the manage link)
    const manageUrl = `${PUBLIC}/rdv?m=${manageToken}`;
    const fr = lang === 'fr';
    let meetLink = '', eventId = null;
    try {
        const cal = await accounts.calendarFor(memberId === 'master' ? null : memberId);
        const ev = await cal.events.insert({
            calendarId: 'primary', sendUpdates: 'all', conferenceDataVersion: type.location === 'meet' ? 1 : 0,
            requestBody: {
                summary: `${fr ? type.name_fr : type.name_en} · ${company || name} × Solutions Quasar`,
                description: [
                    fr ? `Rendez-vous avec ${m.name}, Solutions Quasar.` : `Meeting with ${m.name}, Solutions Quasar.`,
                    type.location === 'phone' ? (fr ? `Nous vous appellerons au ${phone || 'numéro indiqué'}.` : `We will call you at ${phone || 'the number you gave'}.`) : '',
                    '', `${fr ? 'Nom' : 'Name'} : ${name}${company ? ` (${company})` : ''}`, `${fr ? 'Courriel' : 'Email'} : ${email}`, phone ? `${fr ? 'Téléphone' : 'Phone'} : ${phone}` : '',
                    message ? `\n${message}` : '', '', `${fr ? 'Modifier ou annuler' : 'Change or cancel'} : ${manageUrl}`
                ].filter(x => x !== null).join('\n').replace(/\n{3,}/g, '\n\n'),
                start: { dateTime: new Date(start).toISOString(), timeZone: m.booking.timeZone },
                end: { dateTime: new Date(end).toISOString(), timeZone: m.booking.timeZone },
                attendees: [{ email, displayName: name }],
                ...(type.location === 'meet' ? { conferenceData: { createRequest: { requestId: `qbk-${ref.id}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}),
                reminders: { useDefault: true }
            }
        });
        eventId = ev.data.id; meetLink = ev.data.hangoutLink || '';
        await ref.update({ google_event_id: eventId, google_calendar_synced: true, meetLink });
    } catch (e) {
        console.error('[Booking] Google event failed:', e.message);
        await ref.update({ status: 'cancelled', cancelledReason: 'google_event_failed', cancelledAt: new Date().toISOString() });
        throw err('calendar_error', 502);
    }

    // After the booking: personal link, demo, lead pipeline, team alert (failures here never undo the booking)
    const after = [];
    if (c.link) after.push(db.collection('booking_links').doc(c.link.id).set({ bookedAt: new Date().toISOString(), appointmentId: ref.id }, { merge: true }));
    const demoId = c.link?.demoId || body.demo;
    if (demoId) after.push(db.collection('demos').doc(str(demoId, 60)).set({ booking: { appointmentTime: new Date(start).toISOString(), name, hostName: m.name, at: new Date().toISOString() } }, { merge: true }));
    after.push(require('../sms-sequence-service').cancelSequenceOnReply({ leadId: c.link?.leadId || null, phone: phone || null, reason: 'STOPPED_MEETING', status: 'MEETING_SCHEDULED' }));
    const alert = (to) => require('../email-alert-service').sendAdminAlertEmail({
        ...(to ? { to } : {}),
        subject: `📅 Nouveau rendez-vous : ${company || name} · ${fmt(start, m.booking.timeZone, 'fr')}`,
        title: esc(`${name} a réservé un ${type.name_fr.toLowerCase()}`), badgeText: 'Réservation', badgeColor: '#3ecf8e',
        details: [
            { label: 'Quand', value: esc(fmt(start, m.booking.timeZone, 'fr')) }, { label: 'Avec', value: esc(m.name) },
            { label: 'Nom', value: esc(name) }, ...(company ? [{ label: 'Entreprise', value: esc(company) }] : []),
            { label: 'Courriel', value: esc(email) }, ...(phone ? [{ label: 'Téléphone', value: esc(phone) }] : []),
            ...(meetLink ? [{ label: 'Meet', value: esc(meetLink) }] : [])
        ],
        snippet: esc(message), ctaUrl: `${PUBLIC}/erp/#calendar`, ctaText: 'Ouvrir le calendrier'
    });
    after.push(alert(m.email || null));
    if (m.email && m.id !== 'master') after.push(alert(null)); // the Quasar inbox too
    await Promise.allSettled(after);

    return { ok: true, start: new Date(start).toISOString(), end: new Date(end).toISOString(), host: m.name, meetLink, location: type.location, manage: manageToken, type: lang === 'fr' ? type.name_fr : type.name_en };
}

async function manageAction(tokenValue, action, body = {}) {
    const c = await context({ m: tokenValue });
    const a = c.appt;
    if (a.status !== 'confirmed') throw err('not_active', 409);
    if (Date.parse(a.appointmentTime) < Date.now() + 3600e3) throw err('too_late', 409);
    const svc = require('../calendar-reminder-service');
    const m = c.members.find(x => x.id === a.memberId) || { name: a.hostName, email: a.hostEmail, booking: cleanBooking({}) };
    let cal = null;
    try { cal = await accounts.calendarFor(a.memberId === 'master' ? null : a.memberId); } catch (_) { }
    if (action === 'cancel') {
        if (cal && a.google_event_id) await cal.events.delete({ calendarId: 'primary', eventId: a.google_event_id, sendUpdates: 'all' }).catch(e => console.warn('[Booking] cancel event', e.message));
        await svc.cancelAppointment(a.id, 'cancelled_by_prospect');
        await require('../email-alert-service').sendAdminAlertEmail({
            ...(m.email ? { to: m.email } : {}), subject: `❌ Rendez-vous annulé : ${a.company || a.prospectName}`, title: esc(`${a.prospectName} a annulé son rendez-vous`),
            badgeText: 'Réservation', badgeColor: '#ef4444', details: [{ label: 'C\'était le', value: esc(fmt(Date.parse(a.appointmentTime), m.booking.timeZone, 'fr')) }, { label: 'Raison', value: esc(str(body.reason, 300) || '—') }],
            ctaUrl: `${PUBLIC}/erp/#calendar`, ctaText: 'Ouvrir le calendrier'
        }).catch(() => { });
        return { ok: true, status: 'cancelled' };
    }
    // Reschedule: same type, same member
    const start = Date.parse(body.start);
    if (!Number.isFinite(start)) throw err('slot');
    const free = (await freeSlots(c.type, c.members.filter(x => x.id === a.memberId), { only: start, ignore: a })).get(start) || [];
    if (!free.length) throw err('slot_taken', 409);
    const end = start + c.type.duration * 60e3;
    await svc.rescheduleAppointment(a.id, new Date(start).toISOString());
    await db.collection('appointments').doc(a.id).update({ endTime: new Date(end).toISOString(), day: dayKey(start, m.booking.timeZone) });
    if (cal && a.google_event_id) {
        await cal.events.patch({ calendarId: 'primary', eventId: a.google_event_id, sendUpdates: 'all', requestBody: { start: { dateTime: new Date(start).toISOString(), timeZone: m.booking.timeZone }, end: { dateTime: new Date(end).toISOString(), timeZone: m.booking.timeZone } } }).catch(e => console.warn('[Booking] move event', e.message));
    }
    await require('../email-alert-service').sendAdminAlertEmail({
        ...(m.email ? { to: m.email } : {}), subject: `🔁 Rendez-vous déplacé : ${a.company || a.prospectName}`, title: esc(`${a.prospectName} a déplacé son rendez-vous`),
        badgeText: 'Réservation', badgeColor: '#DFA53A', details: [{ label: 'Nouvelle date', value: esc(fmt(start, m.booking.timeZone, 'fr')) }, { label: 'Ancienne date', value: esc(fmt(Date.parse(a.appointmentTime), m.booking.timeZone, 'fr')) }],
        ctaUrl: `${PUBLIC}/erp/#calendar`, ctaText: 'Ouvrir le calendrier'
    }).catch(() => { });
    return { ok: true, status: 'confirmed', start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

// ---------- Staff ----------

async function createLink(body, user) {
    const ts = await types();
    const type = ts.find(t => t.id === body.typeId || t.slug === body.type) || ts[0];
    if (!type) throw err('Aucun type de rendez-vous actif.');
    const id = token(9);
    const prefill = Object.fromEntries(Object.entries(body.prefill || {}).filter(([k]) => ['name', 'company', 'email', 'phone'].includes(k)).map(([k, v]) => [k, str(v, 160)]).filter(([, v]) => v));
    await db.collection('booking_links').doc(id).set({
        typeId: type.id, memberId: body.memberId ? str(body.memberId, 60) : null,
        leadId: body.leadId ? str(body.leadId, 80) : null, clientId: body.clientId ? str(body.clientId, 80) : null, demoId: body.demoId ? str(body.demoId, 80) : null, quoteId: body.quoteId ? str(body.quoteId, 80) : null,
        prefill, lang: ['fr', 'en'].includes(body.lang) ? body.lang : null, createdBy: user?.email || null, createdAt: new Date().toISOString(), opens: 0
    });
    return { url: `${PUBLIC}/rdv?l=${id}`, token: id, type: type.name_fr };
}

async function teamEvents({ timeMin, timeMax }) {
    const ms = (await members()).filter(m => m.id !== 'master');
    const out = [];
    await Promise.all(ms.map(async (m) => {
        if ((await accounts.sourceOf(m.id)) !== 'own') return; // the Quasar calendar is already shown by the ERP calendar
        try {
            const cal = await accounts.calendarFor(m.id);
            const r = await cal.events.list({ calendarId: 'primary', timeMin: new Date(timeMin).toISOString(), timeMax: new Date(timeMax).toISOString(), singleEvents: true, orderBy: 'startTime', maxResults: 250 });
            for (const e of r.data.items || []) {
                if (e.status === 'cancelled') continue;
                out.push({ id: `m-${m.id}-${e.id}`, title: `${m.name.split(' ')[0]} · ${e.summary || '(Occupé)'}`, start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date, allDay: !e.start?.dateTime, color: m.booking.color, textColor: '#0B0D10', editable: false, extendedProps: { memberId: m.id, memberName: m.name, isTeam: true, htmlLink: e.htmlLink, meetLink: e.hangoutLink || null, description: e.description || '' } });
            }
        } catch (e) { console.warn('[Booking] team events of', m.id, e.message); }
    }));
    return { events: out };
}

function connectUrl(memberId, req) {
    const googleAuth = require('../google-auth');
    const host = req.get('host') || '';
    const local = /localhost|127\.0\.0\.1/.test(host);
    const redirectUri = local ? `http://${host}/api/integrations/google/callback` : `${process.env.SERVER_URL || PUBLIC}/api/integrations/google/callback`;
    const returnTo = typeof req.query.returnTo === 'string' ? req.query.returnTo : `${PUBLIC}/erp/#calendar`;
    const state = googleAuth.signState({ projectId: `team:${memberId}`, returnTo, redirectUri });
    return { url: googleAuth.getAuthUrl(state, redirectUri) };
}

// ---------- Router ----------

function mountBooking(app, { verifyToken }) {
    const r = express.Router();
    r.use(express.json({ limit: '50kb' }));
    const hits = new Map();
    const limited = (key, max, windowMs) => {
        const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < windowMs);
        if (list.length >= max) return true;
        list.push(now); hits.set(key, list); if (hits.size > 10000) hits.clear(); return false;
    };
    const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const handle = (fn) => async (req, res) => {
        try { res.json({ success: true, ...(await fn(req)) }); }
        catch (e) { if (!e.status || e.status >= 500) console.error('[Booking]', e.message); res.status(e.status || 400).json({ success: false, error: e.message }); }
    };
    const pub = (max, winMs = 3600e3) => (req, res, next) => (limited(`${req.path.split('/')[1]}:${ipOf(req)}`, max, winMs) ? res.status(429).json({ success: false, error: 'rate_limit' }) : next());
    const guardClient = (req, res, next) => {
        if (req.get('x-quasar-client') !== BOOKING_CLIENT_TOKEN) return res.status(403).json({ success: false, error: 'forbidden' });
        const origin = req.get('origin') || req.get('referer') || '';
        if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|(?:www\.)?solutionsquasar\.ca|quasar-erp-b26d5\.web\.app)(:|\/|$)/i.test(origin)) {
            return res.status(403).json({ success: false, error: 'forbidden' });
        }
        return next();
    };
    const staff = (req, res, next) => (req.user?.staff === true ? next() : res.status(403).json({ success: false, error: 'Réservé à l\'équipe.' }));

    r.get('/page', pub(120), handle(req => pageData(req.query)));
    r.get('/slots', pub(120), handle(req => slotsData(req.query)));
    r.post('/otp', guardClient, pub(4, 15 * 60e3), handle(req => requestOtp(req.body || {}, { ip: ipOf(req) })));
    r.post('/book', guardClient, pub(5, 3600e3), handle(req => book(req.body || {}, { ip: ipOf(req) })));
    r.post('/manage/:token/cancel', guardClient, pub(10), handle(req => manageAction(req.params.token, 'cancel', req.body || {})));
    r.post('/manage/:token/reschedule', guardClient, pub(10), handle(req => manageAction(req.params.token, 'reschedule', req.body || {})));

    r.post('/links', verifyToken, staff, handle(req => createLink(req.body || {}, req.user)));
    r.get('/members/:id/connect', verifyToken, staff, handle(req => connectUrl(str(req.params.id, 60), req)));
    r.post('/members/:id/disconnect', verifyToken, staff, handle(async req => { await accounts.disconnectMember(str(req.params.id, 60)); return {}; }));
    r.get('/team-events', verifyToken, staff, handle(req => teamEvents(req.query)));
    r.post('/seed', verifyToken, staff, handle(() => seedTypes()));
    r.get('/admin', verifyToken, staff, handle(async () => ({ members: (await members()).map(m => ({ id: m.id, name: m.name, email: m.email, connected: m.connected, booking: m.booking })) })));

    app.use('/api/booking', r);
    console.log('[Booking] Routes mounted on /api/booking');
}

module.exports = { mountBooking, _freeSlots: freeSlots, _members: members, _types: types, _zoned: zoned, _book: book, _manage: manageAction, _createLink: createLink };
