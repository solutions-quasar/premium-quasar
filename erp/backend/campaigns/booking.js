/**
 * Discovery-call booking for a client campaign: the prospect picks a time on solutionsquasar.ca/book/<slug>,
 * the event is created in the CLIENT's Google Calendar (their Quasar client project: ai_projects/{id}.googleTokens),
 * with Google Meet (or a phone call), and Google emails the invitation to the prospect.
 */
const crypto = require('crypto');
const { db } = require('../firebase-admin');
const googleAuth = require('../google-auth');
const store = require('./store');

// ---------- Time zones (same approach as booking/index.js) ----------
function tzOffsetMin(ts, tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ts) / 60000;
}
function zoned(key, hm, tz) {
    const [y, m, d] = key.split('-').map(Number), [h, mi] = hm.split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, h, mi);
    let t = guess - tzOffsetMin(guess, tz) * 60000;
    return guess - tzOffsetMin(t, tz) * 60000;
}
const dayKey = (ts, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
const addDays = (key, n) => { const t = new Date(`${key}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dowOf = (key) => new Date(`${key}T12:00:00Z`).getUTCDay();

async function campaignBySlug(slug) {
    const s = await db.collection(store.COL).where('slug', '==', store.slugify(slug)).limit(1).get();
    if (s.empty) throw store.err('not_found', 404);
    const c = await store.load(s.docs[0].id);
    if (c.status === 'archived') throw store.err('not_found', 404);
    return c;
}

// Quasar's own campaigns book in Quasar's calendar (ERP › Calendrier), client campaigns in the client project's
const onQuasar = (c) => c?.booking?.calendarSource === 'quasar';

async function calendarOf(c) {
    if (onQuasar(c)) return googleAuth.getCalendar('master_admin');
    if (!c.projectId) throw store.err('calendar_not_connected', 409);
    return googleAuth.getCalendar(c.projectId);
}

/** Takes the campaign (or, for older callers, a client project id). */
async function calendarConnected(cOrProjectId) {
    if (onQuasar(cOrProjectId)) {
        const s = await db.collection('settings').doc('google_calendar_config').get();
        return !!s.data()?.googleTokens?.refresh_token;
    }
    const projectId = typeof cOrProjectId === 'string' ? cOrProjectId : cOrProjectId?.projectId;
    if (!projectId) return false;
    const p = await db.collection('ai_projects').doc(projectId).get();
    return !!p.data()?.googleTokens?.refresh_token;
}

async function busy(c, from, to, { calendar } = {}) {
    const cal = calendar || await calendarOf(c);
    const r = await cal.freebusy.query({ requestBody: { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id: 'primary' }] } });
    const list = (r.data.calendars?.primary?.busy || []).map(b => ({ start: Date.parse(b.start), end: Date.parse(b.end) }));
    const booked = await store.meetings(c.id).where('status', '==', 'confirmed').limit(500).get();
    const perDay = {};
    booked.forEach(d => {
        const m = d.data();
        list.push({ start: Date.parse(m.start), end: Date.parse(m.end) });
        perDay[m.day] = (perDay[m.day] || 0) + 1;
    });
    return { list, perDay };
}

/** Free start times (epoch ms) for the campaign's next maxDaysAhead days. */
async function slots(c, { now = Date.now(), calendar } = {}) {
    const b = c.booking, tz = b.timeZone, dur = b.durationMin * 60e3, buf = b.bufferMin * 60e3;
    const from = now + b.minNoticeHours * 3600e3, until = now + (b.maxDaysAhead + 1) * 86400e3;
    const { list: taken, perDay } = await busy(c, now, until, { calendar });
    const out = [];
    for (let k = dayKey(now, tz), i = 0; i <= b.maxDaysAhead + 1; i++, k = addDays(k, 1)) {
        if ((perDay[k] || 0) >= b.maxPerDay) continue; // the client's daily limit of discovery calls
        for (const [a, e] of b.weekly[String(dowOf(k))] || []) {
            const end = zoned(k, e, tz);
            for (let t = zoned(k, a, tz); t + dur <= end; t += 30 * 60e3) {
                if (t < from || t > until) continue;
                if (taken.some(x => t - buf < x.end && t + dur + buf > x.start)) continue;
                out.push(t);
            }
        }
    }
    return out;
}

/** Public page data. */
async function page(slug, token) {
    const c = await campaignBySlug(slug);
    if (c.booking.mode === 'external') return { external: c.booking.externalUrl };
    let prefill = {};
    const t = store.readToken(token, c.id);
    const test = t && store.testOf(t.pid);
    if (test) prefill = { company: test.company, email: test.email, name: test.name, phone: '' };
    else if (t) {
        const p = (await store.prospects(c.id).doc(t.pid).get()).data();
        if (p) prefill = { company: p.company || '', email: p.email || '', name: p.firstName || '', phone: p.phone || '' };
    }
    return {
        title: c.booking.title, description: c.booking.description, host: c.booking.hostName || c.sender.fromName,
        company: c.sender.company || c.clientName, durationMin: c.booking.durationMin, location: c.booking.location,
        timeZone: c.booking.timeZone, prefill, lang: c.language,
        // Quasar's own campaigns wear the Quasar brand; client campaigns stay neutral (white label)
        brand: onQuasar(c) ? 'quasar' : null
    };
}

async function publicSlots(slug) {
    const c = await campaignBySlug(slug);
    if (c.booking.mode === 'external') return { slots: [] };
    if (!(await calendarConnected(c))) throw store.err('calendar_not_connected', 409);
    return { timeZone: c.booking.timeZone, slots: (await slots(c)).map(t => new Date(t).toISOString()) };
}

/** Books a call. body: { start, name, email, phone, company, message, tz, t, website(honeypot) } */
async function book(slug, body = {}, { ip = '' } = {}) {
    if (body.website) throw store.err('bad_request');
    const c = await campaignBySlug(slug);
    if (c.booking.mode === 'external') throw store.err('external_booking');
    // A prospect who came from our email only confirms: what we already know about them fills the blanks
    const known = {};
    const tk = store.readToken(body.t, c.id);
    const tTest = tk && store.testOf(tk.pid);
    if (tTest) Object.assign(known, { name: tTest.name, email: tTest.email, company: tTest.company });
    else if (tk) {
        const p = (await store.prospects(c.id).doc(tk.pid).get()).data();
        if (p) Object.assign(known, { name: [p.firstName, p.lastName].filter(Boolean).join(' ') || p.company || '', email: p.email || '', phone: p.phone || '', company: p.company || '' });
    }
    const name = store.str(body.name || known.name, 120), email = store.str(body.email || known.email, 160).toLowerCase(), phone = store.str(body.phone || known.phone, 40);
    const company = store.str(body.company || known.company, 160), message = store.str(body.message, 1500);
    if (name.length < 2) throw store.err('name');
    if (!store.EMAIL_RE.test(email)) throw store.err('email');
    if (c.booking.location === 'phone' && phone.replace(/\D/g, '').length < 7) throw store.err('phone');
    const start = Date.parse(body.start);
    if (!Number.isFinite(start)) throw store.err('slot');

    const calendar = await calendarOf(c);
    const free = await slots(c, { calendar });
    if (!free.includes(start)) throw store.err('slot_taken', 409);
    const end = start + c.booking.durationMin * 60e3;

    const t = store.readToken(body.t, c.id);
    // A test booking is a real meeting, but no prospect record is touched
    const pid = t && !store.testOf(t.pid) ? t.pid : null;
    const mref = store.meetings(c.id).doc();
    // Transaction: two visitors on the same time → only one wins
    await db.runTransaction(async (tx) => {
        const same = await tx.get(store.meetings(c.id).where('day', '==', dayKey(start, c.booking.timeZone)));
        const clash = same.docs.map(d => d.data()).filter(m => m.status === 'confirmed').some(m => start < Date.parse(m.end) && end > Date.parse(m.start));
        if (clash) throw store.err('slot_taken', 409);
        tx.create(mref, {
            prospectId: pid, name, email, phone, company, message, start: new Date(start).toISOString(), end: new Date(end).toISOString(),
            day: dayKey(start, c.booking.timeZone), timeZone: c.booking.timeZone, prospectTimeZone: store.validTz(body.tz) ? body.tz : null,
            status: 'confirmed', location: c.booking.location, meetLink: '', eventId: null, manageToken: crypto.randomBytes(12).toString('base64url'),
            ip: store.str(ip, 60), createdAt: store.nowIso()
        });
    });

    let meetLink = '', eventId = null;
    try {
        const ev = await calendar.events.insert({
            calendarId: 'primary', sendUpdates: 'all', conferenceDataVersion: c.booking.location === 'meet' ? 1 : 0,
            requestBody: {
                summary: `${c.booking.title} · ${company || name}`,
                description: [
                    c.booking.description, '',
                    `Name: ${name}${company ? ` (${company})` : ''}`, `Email: ${email}`, phone ? `Phone: ${phone}` : '',
                    c.booking.location === 'phone' ? `${c.booking.hostName || c.sender.fromName} will call you at ${phone}.` : '',
                    message ? `\nNotes: ${message}` : ''
                ].filter(Boolean).join('\n'),
                start: { dateTime: new Date(start).toISOString(), timeZone: c.booking.timeZone },
                end: { dateTime: new Date(end).toISOString(), timeZone: c.booking.timeZone },
                attendees: [{ email, displayName: name }],
                ...(c.booking.location === 'meet' ? { conferenceData: { createRequest: { requestId: `qcp-${mref.id}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}),
                reminders: { useDefault: true }
            }
        });
        eventId = ev.data.id; meetLink = ev.data.hangoutLink || '';
        await mref.update({ eventId, meetLink });
    } catch (e) {
        console.error('[Campaigns] calendar event failed:', e.message);
        await mref.update({ status: 'cancelled', cancelledReason: 'calendar_error', cancelledAt: store.nowIso() });
        throw store.err('calendar_error', 502);
    }

    const meeting = { id: mref.id, name, email, phone, company, message, start: new Date(start).toISOString(), end: new Date(end).toISOString(), meetLink, location: c.booking.location };
    const after = [];
    if (pid) {
        after.push(store.prospects(c.id).doc(pid).set({ state: 'booked', nextActionAt: null, bookedAt: store.nowIso(), meetingId: mref.id, updatedAt: store.nowIso() }, { merge: true }));
    }
    after.push(store.ref(c.id).set({ stats: { booked: store.inc(1) } }, { merge: true }));
    after.push(store.logEvent(c.id, 'meeting_booked', { meetingId: mref.id, prospectId: pid, company: company || name, start: meeting.start }));
    after.push(require('./bridge').meetingBooked(c, meeting, pid));
    await Promise.allSettled(after);
    return { ok: true, start: meeting.start, end: meeting.end, meetLink, location: c.booking.location, host: c.booking.hostName || c.sender.fromName };
}

/** External booking mode: counts the click then sends the prospect to the client's scheduler. */
async function externalRedirect(cid, token) {
    const t = store.readToken(token, cid);
    if (!t) throw store.err('not_found', 404);
    const c = await store.load(t.cid);
    if (!c.booking.externalUrl) throw store.err('not_found', 404);
    if (!store.testOf(t.pid)) await store.prospects(c.id).doc(t.pid).set({ bookingClickedAt: store.nowIso() }, { merge: true }).catch(() => { });
    await store.logEvent(c.id, 'booking_click', { prospectId: t.pid });
    return c.booking.externalUrl;
}

module.exports = { page, publicSlots, book, slots, externalRedirect, calendarConnected, campaignBySlug, _zoned: zoned, _dayKey: dayKey };
