/**
 * Automatic appointment reminders for client projects.
 *
 * When the assistant books an appointment, one reminder per delay (e.g. 24 h and 2 h before) is queued in
 * reminders_queue/{id} { projectId, appointmentId, hoursBefore, sendAt, name, phone, email, start, timeZone }.
 * The 2-minute worker sends the due ones on the first channel that works, in the project's order:
 *   SMS (project's text number) → email (project's Gmail) → WhatsApp (an approved template).
 * Each send is shown in the client's inbox and logged in ai_projects/{id}/reminder_log.
 *
 * Settings: ai_projects/{id}.reminders = { enabled, hoursBefore[], channels[], lang, waTemplate, waTemplateLang }
 */
const { db } = require('./firebase-admin');

const DEFAULTS = { enabled: true, hoursBefore: [24, 2], channels: ['sms', 'email', 'whatsapp'], lang: 'both', waTemplate: '', waTemplateLang: 'en_US' };
const CHANNELS = ['sms', 'email', 'whatsapp'];
const QUEUE = () => db.collection('reminders_queue');
const projectRef = (id) => db.collection('ai_projects').doc(id);
const nowIso = () => new Date().toISOString();

// ---------- Settings ----------

async function getSettings(projectId) {
    const p = (await projectRef(projectId).get()).data() || {};
    return { ...DEFAULTS, ...(p.reminders || {}) };
}

async function saveSettings(projectId, input = {}) {
    const prev = await getSettings(projectId);
    const next = { ...prev };
    if ('enabled' in input) next.enabled = input.enabled === true;
    if (Array.isArray(input.hoursBefore)) {
        next.hoursBefore = [...new Set(input.hoursBefore.map(Number).filter(h => Number.isFinite(h) && h >= 1 && h <= 168).map(h => Math.round(h)))].sort((a, b) => b - a).slice(0, 3);
    }
    if (Array.isArray(input.channels)) next.channels = [...new Set(input.channels.filter(c => CHANNELS.includes(c)))];
    if (['fr', 'en', 'both'].includes(input.lang)) next.lang = input.lang;
    if ('waTemplate' in input) next.waTemplate = String(input.waTemplate || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 120);
    if ('waTemplateLang' in input) next.waTemplateLang = String(input.waTemplateLang || 'en_US').replace(/[^A-Za-z_]/g, '').slice(0, 10) || 'en_US';
    await projectRef(projectId).set({ reminders: { ...next, updatedAt: nowIso() } }, { merge: true });
    return next;
}

// ---------- Scheduling ----------

/** Queues the reminders of a new appointment (delays already in the past are skipped). */
async function scheduleForAppointment(projectId, appt) {
    const s = await getSettings(projectId);
    if (!s.enabled || !appt?.start) return 0;
    const start = Date.parse(appt.start);
    let n = 0;
    for (const h of s.hoursBefore) {
        const sendAt = start - h * 3600e3;
        if (sendAt < Date.now() + 5 * 60e3) continue;
        await QUEUE().add({
            projectId, appointmentId: appt.id || null, hoursBefore: h, sendAt: new Date(sendAt).toISOString(),
            name: appt.name || '', phone: appt.phone || '', email: appt.email || '', start: appt.start,
            timeZone: appt.timeZone || 'America/Toronto', createdAt: nowIso()
        });
        n++;
    }
    return n;
}

/** Removes the pending reminders of an appointment (e.g. cancelled). */
async function cancelForAppointment(appointmentId) {
    if (!appointmentId) return 0;
    const snap = await QUEUE().where('appointmentId', '==', appointmentId).get();
    await Promise.all(snap.docs.map(d => d.ref.delete()));
    return snap.size;
}

// ---------- Texts ----------

const toE164 = (p) => {
    const d = String(p || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.length === 10) return `+1${d}`;
    return `+${d}`;
};
const cleanName = (p) => String(p.name || '').replace(/\s*\([^)]*\)\s*$/, '').trim() || 'notre équipe';

function whenText(r, lang) {
    const d = new Date(r.start);
    const day = d.toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { timeZone: r.timeZone, weekday: 'long', day: 'numeric', month: 'long' });
    const time = d.toLocaleTimeString(lang === 'fr' ? 'fr-CA' : 'en-CA', { timeZone: r.timeZone, hour: 'numeric', minute: '2-digit' });
    return lang === 'fr' ? `${day} à ${time}` : `${day} at ${time}`;
}

function texts(r, business, lang) {
    const first = String(r.name || '').split(/\s+/)[0];
    const fr = `Rappel${first ? ` pour ${first}` : ''} : rendez-vous avec ${business} le ${whenText(r, 'fr')}. Pour annuler ou déplacer, répondez à ce message.`;
    const en = `Reminder${first ? ` for ${first}` : ''}: appointment with ${business} on ${whenText(r, 'en')}. To cancel or reschedule, reply to this message.`;
    const sms = lang === 'fr' ? fr : lang === 'en' ? en : `${fr}\n\n${en}`;
    const subject = lang === 'fr' ? `Rappel de rendez-vous · ${business}` : lang === 'en' ? `Appointment reminder · ${business}` : `Rappel de rendez-vous · Appointment reminder · ${business}`;
    const email = lang === 'fr' ? `Bonjour${first ? ` ${first}` : ''},\n\n${fr}\n\n${business}`
        : lang === 'en' ? `Hello${first ? ` ${first}` : ''},\n\n${en}\n\n${business}`
            : `Bonjour${first ? ` ${first}` : ''},\n\n${fr}\n\n—\n\nHello${first ? ` ${first}` : ''},\n\n${en}\n\n${business}`;
    const tidy = (x) => x.replace(/\.\./g, '.'); // "3:00 p.m.." -> "3:00 p.m."
    return { sms: tidy(sms), subject, email: tidy(email), params: [first || r.name || '', whenText(r, lang === 'fr' ? 'fr' : 'en')] };
}

// ---------- Sending ----------

async function channelOf(projectId, type) {
    const snap = await db.collection('mp_channels').where('projectId', '==', projectId).where('type', '==', type).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() })).find(c => c.active !== false) || null;
}

/** Tries the project's channels in order; returns { channel, to, sentId } or throws with every reason. */
async function deliver(projectId, r, s, project) {
    const providers = require('./messaging-platform/providers');
    const core = require('./messaging-platform/core');
    const business = cleanName(project);
    const t = texts(r, business, s.lang);
    const reasons = [];
    for (const type of s.channels) {
        try {
            if (type === 'sms') {
                const to = toE164(r.phone);
                if (!to) { reasons.push('sms: no phone'); continue; }
                const ch = await channelOf(projectId, 'sms');
                if (!ch) { reasons.push('sms: no text number'); continue; }
                const sentId = await providers.sendSms({ channel: ch, to, text: t.sms });
                await logToInbox(core, projectId, ch, 'sms', to, r.name, t.sms, sentId);
                return { channel: 'sms', to, sentId };
            }
            if (type === 'email') {
                const to = String(r.email || '').trim().toLowerCase();
                if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { reasons.push('email: no address'); continue; }
                const ch = await channelOf(projectId, 'email');
                if (!ch) { reasons.push('email: no Gmail connected'); continue; }
                const sentId = await require('./messaging-platform/gmail').sendEmail({ channel: ch, to, text: t.email, conv: { newSubject: t.subject } });
                await logToInbox(core, projectId, ch, 'email', to, r.name, t.email, sentId, { subject: t.subject });
                return { channel: 'email', to, sentId };
            }
            if (type === 'whatsapp') {
                const to = String(r.phone || '').replace(/\D/g, '');
                if (!to) { reasons.push('whatsapp: no phone'); continue; }
                if (!s.waTemplate) { reasons.push('whatsapp: no template chosen'); continue; }
                const ch = await channelOf(projectId, 'whatsapp');
                if (!ch) { reasons.push('whatsapp: not connected'); continue; }
                const sentId = await providers.sendWhatsAppTemplate({ token: ch.accessToken, phoneNumberId: ch.externalId, to, name: s.waTemplate, language: s.waTemplateLang, bodyParams: t.params });
                await logToInbox(core, projectId, ch, 'whatsapp', to.length === 10 ? `1${to}` : to, r.name, `[${s.waTemplate}] ${t.params.join(' · ')}`, sentId);
                return { channel: 'whatsapp', to, sentId };
            }
        } catch (e) {
            reasons.push(`${type}: ${String(e.message).slice(0, 160)}`);
        }
    }
    throw new Error(reasons.join(' | ') || 'no channel');
}

async function logToInbox(core, projectId, ch, type, contactId, name, text, sentId, extra = {}) {
    await core.appendMessage(projectId, `${type}_${contactId}`, {
        role: 'assistant', author: 'human', senderName: '⏰ Rappel automatique', content: text, messageId: sentId || undefined, timestamp: nowIso()
    }, { projectId, channel: type, channelId: ch.id, contactId: String(contactId), contactName: name || undefined, unread: false, ...extra }).catch(e => console.warn('[Reminders] Inbox log failed:', e.message));
}

/** Sends the due reminders (called by the 2-minute worker). */
async function processDue(limit = 40) {
    const snap = await QUEUE().where('sendAt', '<=', nowIso()).orderBy('sendAt').limit(limit).get();
    const summary = { sent: 0, skipped: 0, failed: 0 };
    for (const doc of snap.docs) {
        // Claim it (two workers never send the same reminder)
        const claimed = await db.runTransaction(async (tx) => {
            const cur = await tx.get(doc.ref);
            if (!cur.exists) return null;
            tx.delete(doc.ref);
            return cur.data();
        }).catch(() => null);
        if (!claimed) continue;
        const r = claimed;
        const log = (status, extra = {}) => projectRef(r.projectId).collection('reminder_log').add({
            appointmentId: r.appointmentId, hoursBefore: r.hoursBefore, start: r.start, name: r.name, status, at: nowIso(), ...extra
        }).catch(() => { });
        try {
            const project = (await projectRef(r.projectId).get()).data();
            if (!project) { summary.skipped++; continue; }
            const s = { ...DEFAULTS, ...(project.reminders || {}) };
            if (!s.enabled) { summary.skipped++; await log('skipped', { reason: 'disabled' }); continue; }
            if (Date.parse(r.start) < Date.now()) { summary.skipped++; await log('skipped', { reason: 'appointment_passed' }); continue; }
            const service = await require('./billing').serviceStatus(r.projectId).catch(() => ({ allowed: true }));
            if (!service.allowed) { summary.skipped++; await log('skipped', { reason: 'subscription_inactive' }); continue; }
            const res = await deliver(r.projectId, r, s, project);
            summary.sent++;
            await log('sent', { channel: res.channel, to: res.to });
        } catch (e) {
            summary.failed++;
            console.warn(`[Reminders] ${r.projectId} ${r.appointmentId}:`, e.message);
            await log('failed', { reason: String(e.message).slice(0, 400) });
        }
    }
    if (snap.size) console.log('[Reminders]', JSON.stringify(summary));
    return summary;
}

/** Sends a sample reminder now, to check the setup (staff or client, from the settings card). */
async function sendTest(projectId, { phone, email }) {
    const s = await getSettings(projectId);
    const project = (await projectRef(projectId).get()).data() || {};
    const voice = project.voice || {};
    const start = new Date(Date.now() + 24 * 3600e3);
    start.setMinutes(0, 0, 0);
    const r = { name: 'Test', phone, email, start: start.toISOString(), timeZone: voice.timeZone || 'America/Toronto', appointmentId: 'test' };
    return deliver(projectId, r, s, project);
}

async function recentLog(projectId, limit = 15) {
    const snap = await projectRef(projectId).collection('reminder_log').orderBy('at', 'desc').limit(limit).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

async function pending(projectId) {
    const snap = await QUEUE().where('projectId', '==', projectId).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.sendAt.localeCompare(b.sendAt)).slice(0, 20);
}

module.exports = { DEFAULTS, getSettings, saveSettings, scheduleForAppointment, cancelForAppointment, processDue, sendTest, recentLog, pending, _texts: texts };
