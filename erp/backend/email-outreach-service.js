/**
 * Email steps of Quasar's own prospecting sequences (Lead Hunter → Reach out).
 *
 * Sent from Quasar's Gmail (the mailbox connected to the omnichannel inbox, settings/gmail_inbox_config).
 * Pure helpers (render, mime, eligibility, unsubscribe token) take no Firestore access so they can be unit
 * tested: node --test test-email-outreach.js
 *
 * Rules every email follows (CASL / LCAP for Canada, CAN-SPAM for the US):
 *  - real sender name, Quasar's postal address and a working unsubscribe link (+ one-click header);
 *  - Canada: only to an address the business published itself (found on its website) or with consent,
 *    never when its site forbids solicitation;
 *  - never to an address that unsubscribed, bounced, or a lead marked "do not contact".
 */
const crypto = require('crypto');

const PUBLIC = process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca';
const API = process.env.SERVER_URL || PUBLIC;

const DEFAULT_EMAIL_SETTINGS = {
    emailLiveEnabled: false, // master switch: off = email steps wait (never simulated, never skipped)
    emailFromName: 'Benjamin · Solutions Quasar',
    emailCompany: 'Solutions Quasar Inc.',
    emailPostalAddress: '131 rue Montambault, Deschambault (QC) G0A 1S0, Canada', // required before any real send (CASL / CAN-SPAM)
    emailSignatureImageUrl: `${PUBLIC}/email-assets/signature-benjamin.jpg`, // '' = text-only emails
    // Contact lines written in text under the signature (still readable when the image is blocked)
    emailPhone: '+1 (506) 233-7006',
    emailContactEmail: 'benjamin@solutionsquasar.ca',
    emailWebsite: 'solutionsquasar.ca',
    emailDailyCap: 40,      // real emails per day, all sequences together
    emailPerTick: 3,        // real emails per worker run (every 2 min), so they go out one by one
    emailTestRecipient: ''  // default address of the "Tester" button (falls back to adminAlertEmail)
};

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;
const normEmail = (e) => String(e || '').trim().toLowerCase();

// ---------- Unsubscribe token ----------

const secret = () => process.env.OUTREACH_SECRET || process.env.CAMPAIGN_SECRET || process.env.GOOGLE_STATE_SECRET || process.env.GOOGLE_CLIENT_SECRET || 'quasar-outreach';

function unsubscribeToken(leadId) {
    return crypto.createHmac('sha256', secret()).update(`unsub:${leadId}`).digest('base64url').slice(0, 24);
}

function verifyUnsubscribeToken(leadId, token) {
    const want = Buffer.from(unsubscribeToken(leadId));
    const got = Buffer.from(String(token || ''));
    return want.length === got.length && crypto.timingSafeEqual(want, got);
}

const unsubscribeUrl = (leadId) => `${API}/api/outreach/u/${encodeURIComponent(leadId)}/${unsubscribeToken(leadId)}`;

// ---------- Eligibility ----------

/**
 * Can this lead receive a prospecting email? Returns { ok, reason, label }.
 * country: 'CA' | 'US' | … (resolveLeadCountry of the sequence engine).
 */
function emailEligibility(lead = {}, country = 'CA') {
    const email = normEmail(lead.email || lead.public_email);
    const no = (reason, label) => ({ ok: false, reason, label });
    if (!email || !EMAIL_RE.test(email)) return no('no_email', 'Aucun courriel valide pour ce prospect');
    if (lead.emailOptOut || lead.doNotContact) return no('opt_out', 'Le prospect s\'est désabonné des courriels');
    if (lead.emailBounced) return no('bounced', 'L\'adresse a rebondi (courriel non livrable)');
    if (lead.isFranchise) return no('franchise', 'Franchise exclue des séquences');
    if (lead.casl?.status === 'INELIGIBLE') return no('casl_ineligible', 'LCAP : le site de l\'entreprise interdit la sollicitation');
    if (country === 'CA') {
        const published = email === normEmail(lead.public_email);
        if (!published && lead.casl?.status !== 'ELIGIBLE' && lead.emailConsent !== true) {
            return no('casl_unverified', 'LCAP : adresse non trouvée sur le site de l\'entreprise (ni consentement)');
        }
    }
    return { ok: true, email };
}

// ---------- Rendering ----------

/**
 * Subject + plain-text body of an email step.
 *  interpolate(template, lead, isFr) is the sequence engine's interpolateTemplate ({{name}}, {{company}}…).
 *  firstSubject: subject of the first email already sent in this thread (follow-ups without their own
 *  subject answer it as "Re: …", in the same Gmail thread).
 */
function renderEmail({ step, lead = {}, isFr = true, settings = {}, interpolate, leadId, firstSubject = null }) {
    const s = { ...DEFAULT_EMAIL_SETTINGS, ...settings };
    const pick = (fr, en) => (isFr || !en ? fr : en) || '';
    const fill = (t) => (interpolate ? interpolate(t, lead, isFr) : String(t || ''));

    const ownSubject = fill(pick(step.subject, step.subject_en)).trim();
    const subject = ownSubject || (firstSubject ? (/^re\s*:/i.test(firstSubject) ? firstSubject : `Re: ${firstSubject}`) : (isFr ? 'Petite question' : 'Quick question'));

    const text = fill(pick(step.template, step.template_en))
        .replace(/\s*\[(Rép\.|Reply)?\s*STOP[^\]]*\]\s*/gi, ' ') // SMS opt-out mention has no place in an email
        .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

    const unsub = unsubscribeUrl(leadId || lead.id || 'unknown');
    const footer = [
        '',
        '--',
        s.emailFromName,
        contactParts(s).join(' · '),
        [s.emailCompany, s.emailPostalAddress].filter(Boolean).join(' · '),
        isFr ? `Vous ne voulez plus de courriels de notre part ? ${unsub}` : `Don't want emails from us? ${unsub}`
    ].filter((x, i) => i < 2 || x).join('\n');

    const html = s.emailSignatureImageUrl ? renderHtml({ text, s, isFr, unsub }) : null;
    return { subject, body: `${text}\n${footer}`, html, text, unsubscribe: unsub, missingPostalAddress: !s.emailPostalAddress };
}

const contactParts = (s) => [s.emailPhone, s.emailContactEmail, s.emailWebsite].map(v => String(v || '').trim()).filter(Boolean);
const siteHref = (w) => (/^https?:\/\//i.test(w) ? w : `https://${w}`);

const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const linkify = (escaped) => escaped.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:#b7791f;">${u}</a>`);

/**
 * HTML version: same words, then the signature image. Name, company, postal address and unsubscribe link stay
 * in text under it, so the email still identifies the sender when the image is blocked (Outlook).
 */
function renderHtml({ text, s, isFr, unsub }) {
    const paras = text.split(/\n{2,}/).map(p => `<p style="margin:0 0 14px;">${linkify(escHtml(p)).replace(/\n/g, '<br>')}</p>`).join('');
    const img = `<img src="${escHtml(s.emailSignatureImageUrl)}" alt="${escHtml(s.emailFromName)}" width="420" height="120" style="display:block;border:0;outline:none;width:420px;max-width:100%;height:auto;border-radius:6px;">`;
    const link = 'color:#6b7280;text-decoration:none;';
    const phone = String(s.emailPhone || '').trim();
    const mail = String(s.emailContactEmail || '').trim();
    const site = String(s.emailWebsite || '').trim();
    const contacts = [
        phone && `<a href="tel:${escHtml(phone.replace(/[^\d+]/g, ''))}" style="${link}">${escHtml(phone)}</a>`,
        mail && `<a href="mailto:${escHtml(mail)}" style="${link}">${escHtml(mail)}</a>`,
        site && `<a href="${escHtml(siteHref(site))}" style="${link}">${escHtml(site.replace(/^https?:\/\//i, ''))}</a>`
    ].filter(Boolean).join(' · ');
    const legal = [escHtml(s.emailFromName), contacts, [s.emailCompany, s.emailPostalAddress].filter(Boolean).map(escHtml).join(' · ')].filter(Boolean).join('<br>');
    const unsubLine = isFr
        ? `Vous ne voulez plus de courriels de notre part ? <a href="${escHtml(unsub)}" style="color:#6b7280;">Se désabonner</a>`
        : `Don't want emails from us? <a href="${escHtml(unsub)}" style="color:#6b7280;">Unsubscribe</a>`;
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>`
        + `<body style="margin:0;padding:0;"><div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2937;max-width:600px;">`
        + paras
        + `<div style="margin:22px 0 10px;">${img}</div>`
        + `<p style="margin:10px 0 0;font-size:12px;line-height:1.5;color:#6b7280;">${legal}<br>${unsubLine}</p>`
        + `</div></body></html>`;
}

// ---------- MIME (shared with campaigns/mailer.js) ----------

const encodeHeader = (s) => (/[^\x20-\x7E]/.test(s) ? `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=` : s);

const b64Lines = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');

/** Plain text email, or text + HTML (multipart/alternative) when `html` is given. */
function mime({ from, fromName, to, subject, body, html = null, unsubscribe, inReplyTo, references, messageId }) {
    const boundary = html ? `=_q${crypto.randomBytes(12).toString('hex')}` : null;
    const lines = [
        `From: ${fromName ? `${encodeHeader(fromName)} <${from}>` : from}`,
        `To: ${to}`,
        `Subject: ${encodeHeader(subject)}`,
        `Message-ID: ${messageId}`,
        'MIME-Version: 1.0',
        ...(html
            ? [`Content-Type: multipart/alternative; boundary="${boundary}"`]
            : ['Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64']),
        `List-Unsubscribe: <${unsubscribe}>`,
        'List-Unsubscribe-Post: List-Unsubscribe=One-Click'
    ];
    if (inReplyTo) lines.push(`In-Reply-To: ${inReplyTo}`);
    if (references) lines.push(`References: ${references}`);
    const head = [`Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, ...lines].join('\r\n');
    if (!html) return head + '\r\n\r\n' + b64Lines(body);
    const part = (type, content) => `--${boundary}\r\nContent-Type: ${type}; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64Lines(content)}`;
    return head + '\r\n\r\n' + [part('text/plain', body), part('text/html', html), `--${boundary}--`].join('\r\n') + '\r\n';
}

const newMessageId = (from, tag = 'q') => `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}.${tag}@${String(from).split('@')[1] || 'mail.local'}>`;

// ---------- Replies & bounces ----------

const isBounceFrom = (from, subject) => /mailer-daemon|postmaster|mail delivery/i.test(from || '') || /undeliverable|delivery status notification|failure notice|non remis|échec de (la )?remise/i.test(subject || '');
const isNegativeReply = (text) => /\b(unsubscribe|remove me|take me off|not interested|no thanks|stop|désabonn\w*|retirez[- ]moi|pas intéress\w*|non merci|arrêtez)\b/i.test(String(text || '').slice(0, 500));

// ---------- Gmail send (Quasar mailbox) ----------

/** Sends one email from Quasar's Gmail. Returns { from, gmailId, threadId, messageIdHeader }. */
async function sendFromQuasarGmail({ to, subject, body, html = null, unsubscribe, fromName, threadId = null, inReplyTo = null, references = null, tag = 'q' }) {
    const ctx = await require('./gmail-inbox-service').getGmailClient();
    if (!ctx) throw new Error('Gmail de Quasar non connecté (Boîte omnicanale → Connecter Gmail).');
    const { gmail, cfg } = ctx;
    if (!cfg.email) throw new Error('Adresse Gmail de Quasar inconnue : reconnectez Gmail.');
    const messageIdHeader = newMessageId(cfg.email, tag);
    const raw = Buffer.from(mime({ from: cfg.email, fromName, to, subject, body, html, unsubscribe, inReplyTo, references, messageId: messageIdHeader })).toString('base64url');
    const { data } = await gmail.users.messages.send({ userId: 'me', requestBody: { raw, ...(threadId ? { threadId } : {}) } });
    // our own message must never come back as an inbound one
    const { db } = require('./firebase-admin');
    await db.collection('webhook_events').doc(`gmail_${data.id}`).set({ timestamp: new Date().toISOString(), source: 'email_sent' }).catch(() => { });
    return { from: cfg.email, gmailId: data.id, threadId: data.threadId || threadId, messageIdHeader };
}

// ---------- Daily cap ----------

const dayKey = (ts = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Moncton', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));

async function sentToday() {
    const { db } = require('./firebase-admin');
    const snap = await db.collection('system_counters').doc(`email_outreach_${dayKey()}`).get();
    return Number(snap.data()?.sent || 0);
}

async function countSent() {
    const { db, admin } = require('./firebase-admin');
    await db.collection('system_counters').doc(`email_outreach_${dayKey()}`).set({ sent: admin.firestore.FieldValue.increment(1), updatedAt: new Date().toISOString() }, { merge: true });
}

module.exports = {
    DEFAULT_EMAIL_SETTINGS,
    EMAIL_RE,
    normEmail,
    unsubscribeToken,
    verifyUnsubscribeToken,
    unsubscribeUrl,
    emailEligibility,
    renderEmail,
    encodeHeader,
    mime,
    newMessageId,
    isBounceFrom,
    isNegativeReply,
    sendFromQuasarGmail,
    dayKey,
    sentToday,
    countSent
};
