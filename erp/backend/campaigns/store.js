/**
 * Client prospecting campaigns — data model (fully separate from Quasar's own `leads`).
 *
 *   campaigns/{cid}                         settings + counters (no secrets)
 *   campaigns/{cid}/prospects/{pid}         businesses found for this client only
 *   campaigns/{cid}/meetings/{mid}          discovery calls booked in the client's calendar
 *   campaigns/{cid}/suppressions/{hash}     unsubscribed / bounced addresses (never emailed again)
 *   campaigns/{cid}/events/{id}             activity log (sends, replies, bookings, errors)
 *   campaigns/{cid}/private/secrets         bridge webhook secret (server only)
 *
 * Isolation: nothing here is ever written to `leads`, `conversations`, the SMS sequences or the Quasar audit.
 * Firestore rules keep every path staff-only; the client portal reads a filtered summary through the API.
 */
const crypto = require('crypto');
const { db, admin } = require('../firebase-admin');

const COL = 'campaigns';
const ref = (cid) => db.collection(COL).doc(cid);
const prospects = (cid) => ref(cid).collection('prospects');
const meetings = (cid) => ref(cid).collection('meetings');
const suppressions = (cid) => ref(cid).collection('suppressions');
const events = (cid) => ref(cid).collection('events');
const secrets = (cid) => ref(cid).collection('private').doc('secrets');

const nowIso = () => new Date().toISOString();
const inc = (n = 1) => admin.firestore.FieldValue.increment(n);
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const text = (v, max = 6000) => String(v ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max);
const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
const emailHash = (email) => crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex').slice(0, 40);
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const validTz = (tz) => { if (typeof tz !== 'string' || !tz) return false; try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch (_) { return false; } };
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

// ---------- Signed tokens (unsubscribe, booking, redirect links) ----------
const secret = () => process.env.CAMPAIGN_SECRET || process.env.GOOGLE_STATE_SECRET || process.env.GOOGLE_CLIENT_SECRET || 'quasar-campaigns';
// Short on purpose (plain-text emails): "<prospectId>.<signature>", the campaign id travels in the URL.
const sigOf = (cid, pid) => crypto.createHmac('sha256', secret()).update(`${cid}:${pid}`).digest('base64url').slice(0, 14);
function signToken(cid, pid) {
    return `${pid}.${sigOf(cid, pid)}`;
}
// Test emails (sendTest): the sample prospect carries the tester's address, so the booking page opens pre-filled like for a real prospect
const TEST_PID = /^test(?:-([A-Za-z0-9_-]+))?$/;
function testPid(email) {
    const b = Buffer.from(String(email || '').toLowerCase()).toString('base64url');
    return b && b.length <= 55 ? `test-${b}` : 'test';
}
function testOf(pid) {
    const m = TEST_PID.exec(String(pid || ''));
    if (!m) return null;
    return { email: m[1] ? Buffer.from(m[1], 'base64url').toString('utf8') : '', name: 'Alex', company: 'Sample Company LLC' };
}
/** { cid, pid } or null when the token was not issued by this server for this campaign. */
function readToken(token, cid) {
    const [pid, sig] = String(token || '').split('.');
    if (!cid || !pid || !sig || !/^[\w-]{1,60}$/.test(pid)) return null;
    const expected = sigOf(cid, pid);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    return { cid, pid };
}

// ---------- Presets ----------
const WEEKDAYS_9_5 = { 1: [['09:00', '12:00'], ['13:00', '17:00']], 2: [['09:00', '12:00'], ['13:00', '17:00']], 3: [['09:00', '12:00'], ['13:00', '17:00']], 4: [['09:00', '12:00'], ['13:00', '17:00']], 5: [['09:00', '12:00'], ['13:00', '16:00']] };

const PRESETS = {
    hr_consulting: {
        label: 'Consultation RH (PME sans service RH)',
        targeting: {
            country: 'US',
            industries: ['General Contractor', 'HVAC Contractor', 'Electrician', 'Plumber', 'Roofing Contractor', 'Dental Clinic', 'Physical Therapy Clinic', 'Veterinary Clinic', 'Home Health Care', 'Restaurant Group', 'Manufacturer', 'Trucking Company', 'Car Dealership', 'Child Care Center', 'Assisted Living Facility', 'Accounting Firm', 'Law Firm', 'Nonprofit Organization'],
            requireWebsite: true, minReviews: 15, maxReviews: 1500
        },
        qualification: {
            minScore: 55,
            positiveKeywords: ['careers', 'join our team', "we're hiring", 'we are hiring', 'now hiring', 'job openings', 'open positions', 'employment opportunities', 'apply now', 'work with us', 'our team', 'employees', 'locations'],
            negativeKeywords: ['human resources department', 'hr department', 'director of human resources', 'vp of people', 'chief people officer', 'franchise opportunities'],
            requireEmail: true
        },
        steps: [
            {
                delayDays: 0,
                subject: 'Quick HR question for {{company}}',
                body: `{{greeting}},

{{icebreaker}}Most owner-led businesses reach a point where HR can't live in the owner's head anymore — but it's rarely worth hiring a full-time HR manager yet.

I'm {{sender_name}}, {{sender_title}} at {{sender_company}}. I help owners put the essentials in place remotely: an up-to-date employee handbook, compliance check-ups, clear performance reviews, and an HR advisor on call when a people issue comes up.

Would a free 20-minute call be useful to see where {{company}} stands? You can pick a time here: {{booking_link}}

Best,
{{sender_name}}
{{sender_title}}, {{sender_company}}`
            },
            {
                delayDays: 3,
                subject: '',
                body: `{{greeting}},

Just following up on my note. A quick HR compliance review usually surfaces 2–3 easy fixes (handbook gaps, outdated policies, missing documentation) that protect the business before they turn into a claim.

Happy to walk you through it on a short call: {{booking_link}}

{{sender_name}}`
            },
            {
                delayDays: 5,
                subject: '',
                body: `{{greeting}},

Last note from me. If HR isn't a priority for {{company}} right now, no problem at all — just reply "not now" and I won't follow up.

If it would help to have an HR partner you can call when something comes up, here's my calendar: {{booking_link}}

{{sender_name}}`
            }
        ],
        bookingTitle: 'HR Discovery Call',
        bookingDescription: 'A free 20-minute call to look at your HR needs and the quick wins for your business.'
    }
};

function defaults(preset = 'hr_consulting') {
    const p = PRESETS[preset] || PRESETS.hr_consulting;
    return {
        name: '', clientName: '', slug: '', status: 'draft', preset, projectId: null, language: 'en',
        sender: { kind: 'gmail', channelId: null, smtp: null, fromName: '', title: '', company: '', postalAddress: '', signatureExtra: '' },
        targeting: { country: 'US', cities: [], ...JSON.parse(JSON.stringify(p.targeting)) },
        qualification: JSON.parse(JSON.stringify(p.qualification)),
        hunter: { enabled: false, intervalHours: 24, placesPerRun: 20, poolTarget: 40, rotationIndex: 0, lastRunAt: null, lastRunSummary: null },
        outreach: {
            mode: 'manual', dailyCap: 20, perTick: 2, timeZone: 'America/New_York',
            window: { days: [1, 2, 3, 4, 5], start: '08:30', end: '16:30' },
            steps: JSON.parse(JSON.stringify(p.steps)), aiIcebreaker: true
        },
        booking: {
            mode: 'calendar', externalUrl: '', durationMin: 20, location: 'meet', timeZone: 'America/New_York',
            weekly: WEEKDAYS_9_5, minNoticeHours: 18, maxDaysAhead: 14, bufferMin: 10, maxPerDay: 4,
            title: p.bookingTitle, description: p.bookingDescription, hostName: ''
        },
        bridge: { enabled: false, webhookUrl: '' },
        // Reply agent (agent.js): systemPrompt '' = the default prompt
        agent: { enabled: false, mode: 'draft', systemPrompt: '', documentation: '' },
        notify: { clientEmail: '', teamEmail: '' },
        stats: { found: 0, qualified: 0, disqualified: 0, noEmail: 0, contacted: 0, emailsSent: 0, replied: 0, booked: 0, unsubscribed: 0, bounced: 0 }
    };
}

// ---------- Sanitizing settings coming from the ERP ----------
// One entry per line: commas belong to the entry ("Austin, TX")
const list = (v, max = 60, each = 80) => (Array.isArray(v) ? v : String(v || '').split(/\r?\n/)).map(x => str(x, each)).filter(Boolean).slice(0, max);
const int = (v, min, max, dflt) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt; };

function cleanWeekly(w, fallback) {
    const out = {};
    for (const [k, v] of Object.entries(w || {})) {
        if (!/^[0-6]$/.test(k)) continue;
        const ranges = (Array.isArray(v) ? v : []).filter(r => Array.isArray(r) && HM.test(r[0]) && HM.test(r[1]) && r[0] < r[1]).slice(0, 6);
        if (ranges.length) out[k] = ranges;
    }
    return Object.keys(out).length ? out : fallback;
}

/** Merges allowed fields of `input` into `prev` (a full campaign) and returns the new settings. */
function sanitize(input = {}, prev = defaults()) {
    const c = JSON.parse(JSON.stringify(prev));
    if ('name' in input) c.name = str(input.name, 120);
    if ('clientName' in input) c.clientName = str(input.clientName, 120);
    if ('slug' in input) c.slug = slugify(input.slug);
    if ('projectId' in input) c.projectId = input.projectId ? str(input.projectId, 80) : null;
    if ('language' in input) c.language = input.language === 'fr' ? 'fr' : 'en';

    const s = input.sender || {};
    if ('channelId' in s) c.sender.channelId = s.channelId ? str(s.channelId, 200) : null;
    // 'smtp' needs a mailbox that passed the connection test (smtp.js connect); otherwise Gmail
    if ('kind' in s) c.sender.kind = s.kind === 'smtp' && c.sender.smtp?.email ? 'smtp' : 'gmail';
    for (const k of ['fromName', 'title', 'company']) if (k in s) c.sender[k] = str(s[k], 120);
    if ('postalAddress' in s) c.sender.postalAddress = str(s.postalAddress, 240);
    if ('signatureExtra' in s) c.sender.signatureExtra = text(s.signatureExtra, 400);

    const t = input.targeting || {};
    if ('country' in t) c.targeting.country = ['US', 'CA'].includes(t.country) ? t.country : 'US';
    if ('cities' in t) c.targeting.cities = list(t.cities, 80, 80);
    if ('industries' in t) c.targeting.industries = list(t.industries, 60, 80);
    if ('requireWebsite' in t) c.targeting.requireWebsite = t.requireWebsite !== false;
    if ('minReviews' in t) c.targeting.minReviews = int(t.minReviews, 0, 5000, 15);
    if ('maxReviews' in t) c.targeting.maxReviews = int(t.maxReviews, 0, 100000, 1500);

    const q = input.qualification || {};
    if ('minScore' in q) c.qualification.minScore = int(q.minScore, 0, 100, 55);
    if ('positiveKeywords' in q) c.qualification.positiveKeywords = list(q.positiveKeywords, 60, 60).map(x => x.toLowerCase());
    if ('negativeKeywords' in q) c.qualification.negativeKeywords = list(q.negativeKeywords, 60, 60).map(x => x.toLowerCase());
    if ('requireEmail' in q) c.qualification.requireEmail = q.requireEmail !== false;

    const h = input.hunter || {};
    if ('enabled' in h) c.hunter.enabled = h.enabled === true;
    if ('intervalHours' in h) c.hunter.intervalHours = int(h.intervalHours, 1, 168, 24);
    if ('placesPerRun' in h) c.hunter.placesPerRun = int(h.placesPerRun, 5, 60, 20);
    if ('poolTarget' in h) c.hunter.poolTarget = int(h.poolTarget, 5, 500, 40);

    const o = input.outreach || {};
    if ('mode' in o) c.outreach.mode = o.mode === 'auto' ? 'auto' : 'manual';
    if ('dailyCap' in o) c.outreach.dailyCap = int(o.dailyCap, 1, 200, 20);
    if ('perTick' in o) c.outreach.perTick = int(o.perTick, 1, 5, 2);
    if ('timeZone' in o && validTz(o.timeZone)) c.outreach.timeZone = o.timeZone;
    if ('aiIcebreaker' in o) c.outreach.aiIcebreaker = o.aiIcebreaker !== false;
    if (o.window) {
        const days = (Array.isArray(o.window.days) ? o.window.days : []).map(Number).filter(d => d >= 0 && d <= 6);
        if (days.length) c.outreach.window.days = [...new Set(days)].sort();
        if (HM.test(o.window.start || '')) c.outreach.window.start = o.window.start;
        if (HM.test(o.window.end || '')) c.outreach.window.end = o.window.end;
        if (c.outreach.window.start >= c.outreach.window.end) throw err('La fenêtre d\'envoi doit finir après son début.');
    }
    if (Array.isArray(o.steps)) {
        const steps = o.steps.slice(0, 6).map((st, i) => ({
            delayDays: i === 0 ? 0 : int(st.delayDays, 1, 30, 3),
            subject: str(st.subject, 160),
            body: text(st.body, 5000)
        })).filter(st => st.body.trim());
        if (!steps.length) throw err('La séquence doit avoir au moins un courriel.');
        if (!steps[0].subject) throw err('Le premier courriel doit avoir un objet.');
        c.outreach.steps = steps;
    }

    const b = input.booking || {};
    if ('mode' in b) c.booking.mode = b.mode === 'external' ? 'external' : 'calendar';
    if ('calendarSource' in b) c.booking.calendarSource = b.calendarSource === 'quasar' ? 'quasar' : 'client';
    if ('externalUrl' in b) {
        const u = str(b.externalUrl, 400);
        if (u && !/^https:\/\//i.test(u)) throw err('Le lien de réservation externe doit commencer par https://');
        c.booking.externalUrl = u;
    }
    if ('durationMin' in b) c.booking.durationMin = int(b.durationMin, 10, 120, 20);
    if ('location' in b) c.booking.location = b.location === 'phone' ? 'phone' : 'meet';
    if ('timeZone' in b && validTz(b.timeZone)) c.booking.timeZone = b.timeZone;
    if ('weekly' in b) c.booking.weekly = cleanWeekly(b.weekly, c.booking.weekly);
    if ('minNoticeHours' in b) c.booking.minNoticeHours = int(b.minNoticeHours, 0, 168, 18);
    if ('maxDaysAhead' in b) c.booking.maxDaysAhead = int(b.maxDaysAhead, 1, 60, 14);
    if ('bufferMin' in b) c.booking.bufferMin = int(b.bufferMin, 0, 60, 10);
    if ('maxPerDay' in b) c.booking.maxPerDay = int(b.maxPerDay, 1, 20, 4);
    for (const k of ['title', 'hostName']) if (k in b) c.booking[k] = str(b[k], 120);
    if ('description' in b) c.booking.description = text(b.description, 800);

    const br = input.bridge || {};
    if ('enabled' in br) c.bridge.enabled = br.enabled === true;
    if ('webhookUrl' in br) {
        const u = str(br.webhookUrl, 400);
        if (u && !/^https:\/\//i.test(u)) throw err('Le webhook doit être en https://');
        c.bridge.webhookUrl = u;
    }

    const ag = input.agent || {};
    if ('enabled' in ag) c.agent.enabled = ag.enabled === true;
    if ('mode' in ag) c.agent.mode = ag.mode === 'auto' ? 'auto' : 'draft';
    if ('systemPrompt' in ag) c.agent.systemPrompt = text(ag.systemPrompt, 12000).trim();
    if ('documentation' in ag) c.agent.documentation = text(ag.documentation, 40000).trim();

    const n = input.notify || {};
    for (const k of ['clientEmail', 'teamEmail']) if (k in n) {
        const v = str(n[k], 160).toLowerCase();
        if (v && !EMAIL_RE.test(v)) throw err(`Courriel invalide : ${v}`);
        c.notify[k] = v;
    }
    return c;
}

/** Structured checklist of what must be set before a campaign may send (CAN-SPAM and plumbing). Empty list = ready. */
function readinessItems(c, { channelOk = false, calendarOk = false } = {}) {
    const items = [];
    if (c.sender.kind === 'smtp') {
        if (!c.sender.smtp?.email) items.push({ key: 'mailbox', label: 'Boîte courriel d\'envoi du client (SMTP / IMAP)', tab: 'settings', targetId: 'mb-email', actionLabel: 'Connecter la boîte' });
        else if (!channelOk) items.push({ key: 'mailbox_err', label: 'La boîte courriel d\'envoi ne répond pas (retester la connexion)', tab: 'settings', targetId: 'mb-test', actionLabel: 'Retester' });
    } else if (!c.sender.channelId) {
        items.push({ key: 'mailbox', label: 'Boîte courriel d\'envoi du client', tab: 'settings', targetId: 'st-kind', actionLabel: 'Choisir une boîte' });
    } else if (!channelOk) {
        items.push({ key: 'mailbox_err', label: 'La boîte Gmail d\'envoi ne répond pas (reconnecter)', tab: 'settings', targetId: 'st-channel', actionLabel: 'Vérifier la boîte' });
    }
    if (!c.sender.fromName) items.push({ key: 'from_name', label: 'Nom de l\'expéditeur', tab: 'settings', targetId: 'st-from', actionLabel: 'Renseigner' });
    if (!c.sender.postalAddress) items.push({ key: 'postal_address', label: 'Adresse postale de l\'expéditeur (obligatoire : CAN-SPAM / LCAP)', tab: 'settings', targetId: 'st-addr', actionLabel: 'Ajouter l\'adresse' });
    if (!c.outreach.steps?.length) items.push({ key: 'steps', label: 'Séquence de courriels', tab: 'sequence', targetId: 'cmp-body', actionLabel: 'Créer la séquence' });
    if (!c.targeting.cities.length) items.push({ key: 'cities', label: 'Villes ciblées', tab: 'targeting', targetId: 'g-cities', actionLabel: 'Ajouter des villes' });
    if (!c.targeting.industries.length) items.push({ key: 'industries', label: 'Secteurs ciblés', tab: 'targeting', targetId: 'g-ind', actionLabel: 'Ajouter des secteurs' });
    if (c.booking.mode === 'calendar' && !calendarOk) items.push({ key: 'calendar', label: 'Google Agenda du client (projet client connecté)', tab: 'settings', targetId: 'st-project', actionLabel: 'Connecter le projet' });
    if (c.booking.mode === 'external' && !c.booking.externalUrl) items.push({ key: 'external_url', label: 'Lien de réservation externe', tab: 'settings', targetId: 'st-ext', actionLabel: 'Ajouter le lien' });
    if (!c.slug) items.push({ key: 'slug', label: 'Adresse de la page de réservation (slug)', tab: 'settings', targetId: 'st-slug', actionLabel: 'Définir l\'adresse' });
    return items;
}

/** What must be set before a campaign may send (CAN-SPAM and plumbing). Empty list = ready. */
function readiness(c, opts = {}) {
    return readinessItems(c, opts).map(i => i.label);
}

/** The campaign as the ERP may see it (no secrets live on this document anyway). */
async function load(cid) {
    const snap = await ref(cid).get();
    if (!snap.exists) throw err('Campagne introuvable.', 404);
    const base = defaults(snap.data().preset);
    const d = snap.data();
    // deep-ish merge so campaigns created before a new setting existed still get its default
    const merged = { ...base, ...d };
    for (const k of ['sender', 'targeting', 'qualification', 'hunter', 'outreach', 'booking', 'bridge', 'agent', 'notify', 'stats']) merged[k] = { ...base[k], ...(d[k] || {}) };
    merged.outreach.window = { ...base.outreach.window, ...(d.outreach?.window || {}) };
    return { id: snap.id, ...merged };
}

async function logEvent(cid, type, data = {}) {
    try { await events(cid).add({ type, at: nowIso(), ...data }); } catch (e) { console.warn('[Campaigns] log failed:', e.message); }
}

async function isSuppressed(cid, email) {
    if (!email) return false;
    return (await suppressions(cid).doc(emailHash(email)).get()).exists;
}
async function suppress(cid, email, reason) {
    if (!email) return;
    await suppressions(cid).doc(emailHash(email)).set({ reason, at: nowIso(), domain: String(email).split('@')[1] || null }, { merge: true });
}

module.exports = { testPid, testOf,
    COL, ref, prospects, meetings, suppressions, events, secrets,
    nowIso, inc, str, text, slugify, emailHash, validTz, err, EMAIL_RE,
    signToken, readToken, PRESETS, defaults, sanitize, readiness, readinessItems, load, logEvent, isSuppressed, suppress
};
