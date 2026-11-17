/**
 * Google Calendar of each team member (online booking).
 *
 *   team/{memberId}.booking            settings the ERP edits (enabled, slug, timeZone, weekly hours, daysOff)
 *   team/{memberId}.calendar           what the ERP may show: { connected, email, connectedAt }
 *   calendar_accounts/{memberId}       the OAuth tokens (server side only)
 *
 * The Quasar master calendar (settings/google_calendar_config, the one "Calendrier" already uses) also counts as
 * the calendar of the team member with the same email address, so nobody has to connect twice.
 */
const { google } = require('googleapis');
const { db } = require('../firebase-admin');
const googleAuth = require('../google-auth');

const MASTER = 'master';

async function master() {
    const s = await db.collection('settings').doc('google_calendar_config').get();
    return s.exists && s.data().googleTokens?.refresh_token ? s.data() : null;
}

/** 'own' (its own tokens), MASTER (same email as the Quasar calendar) or null (not connected). */
async function sourceOf(memberId, member = null) {
    if (!memberId) return MASTER;
    const acc = await db.collection('calendar_accounts').doc(String(memberId)).get();
    const mst = await master();
    const same = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();
    // A member who connected the very Google account of the Quasar calendar: it is the same calendar (shown once)
    if (acc.exists && acc.data().googleTokens?.refresh_token) return mst && same(acc.data().googleEmail, mst.googleEmail) ? MASTER : 'own';
    const m = member || (await db.collection('team').doc(String(memberId)).get()).data() || {};
    if (mst && same(m.email, mst.googleEmail)) return MASTER;
    return null;
}

/** Google Calendar API client of a member (or of the Quasar calendar for appointments without member). */
async function calendarFor(memberId, member = null) {
    const src = await sourceOf(memberId, member);
    if (src === MASTER) return googleAuth.getCalendar('master_admin');
    if (!src) throw Object.assign(new Error('Google Agenda non connecté pour ce membre.'), { status: 409 });
    const ref = db.collection('calendar_accounts').doc(String(memberId));
    const tokens = (await ref.get()).data().googleTokens;
    const client = googleAuth.getOAuthClient();
    client.setCredentials(tokens);
    client.on('tokens', (t) => {
        const upd = { 'googleTokens.access_token': t.access_token || null, 'googleTokens.expiry_date': t.expiry_date || null, updatedAt: new Date().toISOString() };
        if (t.refresh_token) upd['googleTokens.refresh_token'] = t.refresh_token;
        ref.update(upd).catch(() => { });
    });
    return google.calendar({ version: 'v3', auth: client });
}

/** OAuth callback for a member (state projectId "team:<memberId>"). */
async function saveMemberTokens(memberId, tokens, email) {
    const at = new Date().toISOString();
    await db.collection('calendar_accounts').doc(String(memberId)).set({ googleTokens: tokens, googleEmail: email || null, connectedAt: at }, { merge: true });
    await db.collection('team').doc(String(memberId)).set({ calendar: { connected: true, email: email || null, connectedAt: at } }, { merge: true });
}

async function disconnectMember(memberId) {
    await db.collection('calendar_accounts').doc(String(memberId)).delete();
    await db.collection('team').doc(String(memberId)).set({ calendar: { connected: false, email: null, connectedAt: null } }, { merge: true });
}

/** Busy intervals [{start, end}] (ms) of a member's calendar between two dates. */
async function busyOf(memberId, from, to, member = null) {
    const cal = await calendarFor(memberId, member);
    const r = await cal.freebusy.query({ requestBody: { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id: 'primary' }] } });
    return (r.data.calendars?.primary?.busy || []).map(b => ({ start: Date.parse(b.start), end: Date.parse(b.end) }));
}

module.exports = { calendarFor, sourceOf, saveMemberTokens, disconnectMember, busyOf, MASTER };
