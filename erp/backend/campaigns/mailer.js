/**
 * Email outreach of a client campaign, sent from the CLIENT's own Gmail (a mailbox connected to their
 * Quasar client project: mp_channels/email_<address> with projectId == campaign.projectId).
 *
 * - Sequence: step 1 then follow-ups in the same Gmail thread, after delayDays.
 * - Sends only inside the campaign's window (days + hours, campaign time zone), at most dailyCap per day
 *   and perTick per worker run (every 2 min) so emails go out one by one like a person.
 * - Stops for a prospect on reply, bounce, unsubscribe or booking. Replies also reach the client's portal
 *   inbox through the existing Gmail sync of the messaging platform.
 * - CAN-SPAM / CASL: real sender, postal address and a working unsubscribe link (+ one-click header) in every email.
 */
const { google } = require('googleapis');
const { db } = require('../firebase-admin');
const { getOAuthClient } = require('../google-auth');
const store = require('./store');

const PUBLIC = process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca';
const API = process.env.SERVER_URL || PUBLIC;

// ---------- Client mailbox ----------

const isSmtp = (c) => c.sender?.kind === 'smtp';

async function channelFor(c) {
    if (isSmtp(c)) { // non-Gmail mailbox (Namecheap Private Email…): settings on the campaign, password in private/secrets
        const s = c.sender.smtp || {};
        if (!s.email) throw store.err('Aucune boîte courriel connectée pour cette campagne.');
        return { id: null, kind: 'smtp', externalId: s.email, active: true, lastError: s.lastError || (s.verifiedAt ? null : 'non testée') };
    }
    if (!c.sender?.channelId) throw store.err('Aucune boîte Gmail d\'envoi choisie pour cette campagne.');
    const snap = await db.collection('mp_channels').doc(c.sender.channelId).get();
    if (!snap.exists) throw store.err('Boîte Gmail introuvable.');
    const ch = { id: snap.id, ...snap.data() };
    // Isolation: a campaign may only use a mailbox of its own client project
    if (!c.projectId || ch.projectId !== c.projectId) throw store.err('Cette boîte Gmail n\'appartient pas au projet client de la campagne.', 403);
    if (ch.type !== 'email' || !ch.gmailTokens) throw store.err('Cette boîte n\'est pas une boîte Gmail connectée.');
    return ch;
}

function gmailFor(ch) {
    const client = getOAuthClient();
    client.setCredentials(ch.gmailTokens || {});
    client.on('tokens', (t) => {
        db.collection('mp_channels').doc(ch.id).set({ gmailTokens: { ...(ch.gmailTokens || {}), ...t } }, { merge: true }).catch(() => { });
    });
    return google.gmail({ version: 'v1', auth: client });
}

// ---------- Rendering ----------

const prettyIndustry = (s) => String(s || '').replace(/\b(contractor|company|clinic|center|centre|facility|firm|group|organization)\b/gi, m => m.toLowerCase()).toLowerCase();

function bookingLink(c, p) {
    const token = store.signToken(c.id, p.id);
    if (c.booking.mode === 'external') return `${API}/api/campaigns/public/r/${c.id}/${token}`;
    return `${PUBLIC}/book/${c.slug}?t=${token}`;
}
const unsubscribeUrl = (c, p) => `${API}/api/campaigns/public/u/${c.id}/${store.signToken(c.id, p.id)}`;

function vars(c, p) {
    const first = p.firstName || '';
    const fr = c.language === 'fr';
    return {
        greeting: fr ? (first ? `Bonjour ${first}` : 'Bonjour') : (first ? `Hi ${first}` : 'Hi there'),
        first_name: first || (fr ? '' : 'there'),
        company: p.company || (fr ? 'votre entreprise' : 'your company'),
        city: p.city || '',
        industry: prettyIndustry(p.industry),
        icebreaker: p.icebreaker ? `${p.icebreaker.trim()} ` : '',
        booking_link: bookingLink(c, p),
        sender_name: c.sender.fromName || '',
        sender_title: c.sender.title || '',
        sender_company: c.sender.company || c.clientName || ''
    };
}

function fill(tpl, v) {
    return String(tpl || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k) => (k in v ? v[k] : ''))
        .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/ {2,}/g, ' ').trim();
}

/** Subject + text of a step for a prospect (follow-ups reuse step 1's subject as "Re:"). */
function render(c, p, stepIndex) {
    const steps = c.outreach.steps;
    const st = steps[stepIndex];
    if (!st) return null;
    const v = vars(c, p);
    const firstSubject = fill(steps[0].subject, v);
    const subject = st.subject ? fill(st.subject, v) : `Re: ${firstSubject}`;
    const footer = [
        '',
        c.sender.signatureExtra || '',
        [c.sender.company || c.clientName, c.sender.postalAddress].filter(Boolean).join(' · '),
        c.language === 'fr' ? `Pas intéressé ? Désabonnement : ${unsubscribeUrl(c, p)}` : `Not interested? Unsubscribe: ${unsubscribeUrl(c, p)}`
    ].filter((x, i) => i === 0 || x).join('\n');
    return { subject, body: `${fill(st.body, v)}\n${footer}`, unsubscribe: unsubscribeUrl(c, p) };
}

// Same MIME as Quasar's own outreach emails (one implementation, in ../email-outreach-service.js)
const { encodeHeader, mime } = require('../email-outreach-service');

/** Gmail API wants the message base64url-encoded; SMTP sends the same text as is. */
function rfc822(o) { return Buffer.from(mime(o)).toString('base64url'); }

// ---------- Optional AI first line ----------

async function icebreaker(c, p) {
    if (!c.outreach.aiIcebreaker || !process.env.OPENAI_API_KEY || !p.siteText) return '';
    try {
        const OpenAI = require('openai');
        const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
        const r = await ai.chat.completions.create({
            model: 'gpt-4o-mini', temperature: 0.6, max_tokens: 60,
            messages: [
                { role: 'system', content: 'Write ONE short, specific, sincere opening sentence (max 22 words) for a cold email to a small business owner, based on their website. No flattery clichés, no questions, no emojis, no mention of AI or "your website". ' + (c.language === 'fr' ? 'Plain Canadian French (vouvoiement).' : 'Plain US English.') + ' Return only the sentence.' },
                { role: 'user', content: `Company: ${p.company} (${p.industry}, ${p.city}). Website text:\n${String(p.siteText).slice(0, 1200)}` }
            ]
        });
        const s = String(r.choices?.[0]?.message?.content || '').replace(/^["'\s]+|["'\s]+$/g, '').split('\n')[0];
        return s.length > 15 && s.length < 220 ? s : '';
    } catch (e) { console.warn('[Campaigns] icebreaker:', e.message); return ''; }
}

// ---------- Time window ----------

function localParts(ts, tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
    const dow = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday];
    return { day: `${p.year}-${p.month}-${p.day}`, dow, hm: `${p.hour}:${p.minute}` };
}
function inWindow(c, ts = Date.now()) {
    const w = c.outreach.window, lp = localParts(ts, c.outreach.timeZone);
    return w.days.includes(lp.dow) && lp.hm >= w.start && lp.hm < w.end;
}
const todayKey = (c, ts = Date.now()) => localParts(ts, c.outreach.timeZone).day;

// ---------- Sending ----------

/** Sends the prospect's next step. Returns { sent, subject, step } or throws. */
async function sendNext(c, pdoc, { ch, gmail, now: nowTs } = {}) {
    const p = { id: pdoc.id, ...pdoc.data() };
    if (!p.email) throw store.err('Prospect sans courriel.');
    if (await store.isSuppressed(c.id, p.email)) {
        await pdoc.ref.set({ state: 'unsubscribed', nextActionAt: null, updatedAt: store.nowIso() }, { merge: true });
        return { sent: false, reason: 'suppressed' };
    }
    const stepIndex = p.step || 0;
    if (stepIndex === 0 && !p.icebreaker && c.outreach.aiIcebreaker) {
        p.icebreaker = await icebreaker(c, p);
    }
    const msg = render(c, p, stepIndex);
    if (!msg) return { sent: false, reason: 'no_step' };

    ch = ch || await channelFor(c);
    const domain = String(ch.externalId).split('@')[1] || 'mail.local';
    const messageId = `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}.${p.id}@${domain}>`;
    const prev = (p.messages || []).filter(m => m.messageIdHeader);
    const text = mime({
        from: ch.externalId, fromName: c.sender.fromName, to: p.email, subject: msg.subject, body: msg.body, unsubscribe: msg.unsubscribe,
        inReplyTo: prev.length ? prev[prev.length - 1].messageIdHeader : null,
        references: prev.length ? prev.map(m => m.messageIdHeader).join(' ') : null, messageId
    });
    let data;
    if (isSmtp(c)) {
        await require('./smtp').send(c, { to: p.email, mime: text });
        data = { id: null, threadId: prev[0]?.messageIdHeader || messageId }; // the thread = the first email's Message-ID
    } else {
        gmail = gmail || gmailFor(ch);
        ({ data } = await gmail.users.messages.send({ userId: 'me', requestBody: { raw: Buffer.from(text).toString('base64url'), ...(p.threadId ? { threadId: p.threadId } : {}) } }));
    }

    const next = c.outreach.steps[stepIndex + 1];
    const now = nowTs || Date.now();
    const update = {
        state: next ? 'in_sequence' : 'completed', step: stepIndex + 1,
        threadId: p.threadId || data.threadId || null,
        nextActionAt: next ? new Date(now + next.delayDays * 86400e3).toISOString() : null,
        lastSentAt: new Date(now).toISOString(), updatedAt: store.nowIso(),
        messages: [...(p.messages || []), { step: stepIndex + 1, at: new Date(now).toISOString(), subject: msg.subject, gmailId: data.id, messageIdHeader: messageId }].slice(-10),
        ...(p.icebreaker ? { icebreaker: p.icebreaker } : {})
    };
    await pdoc.ref.set(update, { merge: true });
    await store.ref(c.id).set({
        stats: { emailsSent: store.inc(1), ...(stepIndex === 0 ? { contacted: store.inc(1) } : {}) },
        sendLog: { [todayKey(c, now)]: store.inc(1) }, lastSendAt: new Date(now).toISOString()
    }, { merge: true });
    await store.logEvent(c.id, 'email_sent', { prospectId: p.id, company: p.company, step: stepIndex + 1, subject: msg.subject });
    return { sent: true, subject: msg.subject, step: stepIndex + 1 };
}

/** Due prospects: approved (step 1) or in_sequence with nextActionAt passed. */
async function dueProspects(cid, limit, nowTs = Date.now()) {
    const now = new Date(nowTs).toISOString();
    const take = async (state) => {
        try {
            return (await store.prospects(cid).where('state', '==', state).where('nextActionAt', '<=', now).orderBy('nextActionAt').limit(limit).get()).docs;
        } catch (e) {
            // composite index not deployed yet: filter in memory
            return (await store.prospects(cid).where('state', '==', state).limit(300).get()).docs
                .filter(d => d.data().nextActionAt && d.data().nextActionAt <= now)
                .sort((a, b) => a.data().nextActionAt.localeCompare(b.data().nextActionAt)).slice(0, limit);
        }
    };
    // follow-ups first: they keep conversations warm
    const follow = await take('in_sequence');
    const fresh = follow.length >= limit ? [] : await take('approved');
    return [...follow, ...fresh].slice(0, limit);
}

/** Worker: sends what is due for one campaign, within window and caps. */
async function sendDue(c, { now = Date.now(), manual = false } = {}) {
    // manual "send now" from the ERP works on a paused/draft campaign and outside the window, but never past the daily cap
    if (!manual && c.status !== 'active') return { skipped: 'not_active' };
    if (!manual && !inWindow(c, now)) return { skipped: 'outside_window' };
    const sentToday = (c.sendLog || {})[todayKey(c, now)] || 0;
    const room = Math.min(c.outreach.perTick, c.outreach.dailyCap - sentToday);
    if (room <= 0) return { skipped: 'daily_cap' };
    const due = await dueProspects(c.id, room, now);
    if (!due.length) return { sent: 0 };
    const ch = await channelFor(c);
    const gmail = isSmtp(c) ? null : gmailFor(ch);
    let sent = 0;
    for (const d of due) {
        try { if ((await sendNext(c, d, { ch, gmail, now })).sent) sent++; }
        catch (e) {
            console.error('[Campaigns] send failed:', c.id, d.id, e.message);
            await d.ref.set({ lastError: store.str(e.message, 300), nextActionAt: new Date(Date.now() + 3600e3).toISOString() }, { merge: true });
            await store.logEvent(c.id, 'send_error', { prospectId: d.id, error: store.str(e.message, 300) });
            if (/invalid_grant|unauthorized|insufficient|invalid login|authentication|\b535\b|EAUTH|ECONNECTION|ETIMEDOUT/i.test(`${e.code || ''} ${e.message}`)) break; // mailbox unreachable: stop this run
        }
    }
    return { sent };
}

// ---------- Replies & bounces ----------

const hdr = (m, name) => (m.payload?.headers || []).find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';

async function markBounce(c, ref, p) {
    await ref.set({ state: 'bounced', nextActionAt: null, updatedAt: store.nowIso(), repliesCheckedAt: store.nowIso() }, { merge: true });
    await store.suppress(c.id, p.email, 'bounce');
    await store.ref(c.id).set({ stats: { bounced: store.inc(1) } }, { merge: true });
    await store.logEvent(c.id, 'bounce', { prospectId: ref.id, company: p.company });
}
/** A message from the prospect: stops the sequence, keeps the text for the agent, then lets the agent answer. */
async function markReply(c, ref, p, rawText, { messageId = '' } = {}) {
    const text = store.text(rawText, 3000).trim();
    const snippet = store.str(text, 400);
    const negative = /\b(unsubscribe|remove me|stop|not interested|no thanks|not now|take me off)\b/i.test(snippet);
    const first = p.state !== 'replied';
    const inbound = [...(p.inbound || []), { at: store.nowIso(), text, messageId: messageId || '' }].slice(-10);
    await ref.set({ state: 'replied', nextActionAt: null, replySnippet: snippet, repliedAt: store.nowIso(), replyNegative: negative, inbound, updatedAt: store.nowIso(), repliesCheckedAt: store.nowIso() }, { merge: true });
    if (negative) await store.suppress(c.id, p.email, 'reply_opt_out');
    if (first) await store.ref(c.id).set({ stats: { replied: store.inc(1) } }, { merge: true });
    await store.logEvent(c.id, 'reply', { prospectId: ref.id, company: p.company, snippet, negative });
    if (!negative && first) await require('./bridge').replyReceived(c, { id: ref.id, ...p }, snippet).catch(e => console.warn('[Campaigns] reply notify:', e.message));
    if (!negative) await require('./agent').onReply(c, ref).catch(e => console.warn('[Campaigns] agent:', e.message));
}

// Prospects whose thread is watched: in sequence, sequence finished, or already talking with us
const WATCHED = ['in_sequence', 'completed', 'replied'];

/** SMTP mailbox: new INBOX messages matched to the prospects we wrote to. */
async function checkRepliesImap(c) {
    const snap = await store.prospects(c.id).where('state', 'in', WATCHED).limit(500).get();
    const docs = snap.docs.filter(d => (d.data().messages || []).length && !d.data().replyNegative);
    if (!docs.length) return { checked: 0 };
    const byId = new Map(docs.map(d => [d.id, d]));
    let found;
    try {
        found = await require('./smtp').scanInbox(c, docs.map(d => ({ id: d.id, email: d.data().email, messageIds: (d.data().messages || []).map(m => m.messageIdHeader).filter(Boolean) })));
    } catch (e) {
        await store.ref(c.id).set({ sender: { smtp: { lastError: store.str(`IMAP : ${e.responseText || e.message}`, 300) } } }, { merge: true });
        throw e;
    }
    let replied = 0, bounced = 0;
    for (const f of found) {
        const d = byId.get(f.prospectId);
        if (!d) continue;
        const cur = (await d.ref.get()).data(); // a prospect may send two messages in one pass
        if (f.kind === 'bounce') { if (cur.state !== 'bounced') { await markBounce(c, d.ref, cur); bounced++; } }
        else { await markReply(c, d.ref, cur, f.text || f.snippet, { messageId: f.messageId }); replied++; }
    }
    return { checked: docs.length, replied, bounced };
}

/** Plain text of a Gmail message (text/plain part, else stripped HTML), quoted history removed. */
async function gmailText(gmail, id) {
    const { data } = await gmail.users.messages.get({ userId: 'me', id, format: 'full' });
    const find = (part, type) => {
        if (!part) return null;
        if (part.mimeType === type && part.body?.data) return Buffer.from(part.body.data, 'base64').toString('utf8');
        for (const ch of part.parts || []) { const t = find(ch, type); if (t) return t; }
        return null;
    };
    return require('./smtp').cleanReply(find(data.payload, 'text/plain') || find(data.payload, 'text/html') || data.snippet || '');
}

async function checkReplies(c, { limit = 15 } = {}) {
    if (isSmtp(c)) return c.sender.smtp?.email ? checkRepliesImap(c) : { checked: 0 };
    if (!c.sender?.channelId) return { checked: 0 };
    const snap = await store.prospects(c.id).where('state', 'in', WATCHED).limit(200).get();
    const docs = snap.docs.filter(d => d.data().threadId && !d.data().replyNegative)
        .sort((a, b) => String(a.data().repliesCheckedAt || '').localeCompare(String(b.data().repliesCheckedAt || ''))).slice(0, limit);
    if (!docs.length) return { checked: 0 };
    const ch = await channelFor(c);
    const gmail = gmailFor(ch);
    const me = String(ch.externalId).toLowerCase();
    let replied = 0, bounced = 0;
    for (const d of docs) {
        const p = d.data();
        try {
            const { data: th } = await gmail.users.threads.get({ userId: 'me', id: p.threadId, format: 'metadata', metadataHeaders: ['From', 'Subject', 'Date', 'Message-ID'] });
            const others = (th.messages || []).filter(m => !String(hdr(m, 'From')).toLowerCase().includes(me));
            const bounce = others.find(m => /mailer-daemon|postmaster|mail delivery/i.test(hdr(m, 'From')) || /undeliverable|delivery status notification|failure notice/i.test(hdr(m, 'Subject')));
            const replies = others.filter(m => m !== bounce);
            const seen = p.gmailInboundIds || [];
            const fresh = replies.filter(m => !seen.includes(m.id)); // only messages not handled yet
            if (bounce && !replies.length && p.state !== 'bounced') {
                await markBounce(c, d.ref, p);
                bounced++;
            } else if (fresh.length) {
                const last = fresh[fresh.length - 1];
                await d.ref.set({ gmailInboundIds: [...seen, ...fresh.map(m => m.id)].slice(-30) }, { merge: true });
                const text = await gmailText(gmail, last.id).catch(() => last.snippet || '');
                await markReply(c, d.ref, p, text, { messageId: hdr(last, 'Message-ID') });
                replied++;
            } else {
                await d.ref.set({ repliesCheckedAt: store.nowIso() }, { merge: true });
            }
        } catch (e) {
            await d.ref.set({ repliesCheckedAt: store.nowIso() }, { merge: true });
            if (/invalid_grant|unauthorized/i.test(e.message)) break;
        }
    }
    return { checked: docs.length, replied, bounced };
}

/** The agent's (or the team's) answer in the prospect's thread, from the client's mailbox. */
async function sendReply(c, p, body) {
    const ch = await channelFor(c);
    const domain = String(ch.externalId).split('@')[1] || 'mail.local';
    const messageId = `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}.${p.id}@${domain}>`;
    const ours = (p.messages || []).filter(m => m.messageIdHeader);
    const lastIn = [...(p.inbound || [])].reverse().find(m => m.messageId);
    const refs = [...ours.map(m => m.messageIdHeader), ...(p.inbound || []).map(m => m.messageId).filter(Boolean)];
    const firstSubject = String(ours[0]?.subject || '').replace(/^re:\s*/i, '');
    const subject = firstSubject ? `Re: ${firstSubject}` : 'Re:';
    const text = mime({
        from: ch.externalId, fromName: c.sender.fromName, to: p.email, subject, body, unsubscribe: unsubscribeUrl(c, p),
        inReplyTo: lastIn?.messageId || ours[ours.length - 1]?.messageIdHeader || null, references: refs.join(' ') || null, messageId
    });
    let gmailId = null;
    if (isSmtp(c)) await require('./smtp').send(c, { to: p.email, mime: text });
    else {
        const { data } = await gmailFor(ch).users.messages.send({ userId: 'me', requestBody: { raw: Buffer.from(text).toString('base64url'), ...(p.threadId ? { threadId: p.threadId } : {}) } });
        gmailId = data.id;
    }
    const now = store.nowIso();
    await store.prospects(c.id).doc(p.id).set({
        messages: [...(p.messages || []), { step: null, agent: true, at: now, subject, body, gmailId, messageIdHeader: messageId }].slice(-12),
        lastSentAt: now, updatedAt: now
    }, { merge: true });
    await store.ref(c.id).set({ stats: { emailsSent: store.inc(1) }, sendLog: { [todayKey(c)]: store.inc(1) } }, { merge: true });
    return { subject };
}

// ---------- Unsubscribe ----------

async function unsubscribe(cid, token) {
    const t = store.readToken(token, cid);
    if (!t) throw store.err('Lien invalide.', 404);
    const pref = store.prospects(t.cid).doc(t.pid);
    const snap = await pref.get();
    if (!snap.exists) throw store.err('Lien invalide.', 404);
    const p = snap.data();
    if (p.state !== 'unsubscribed') {
        await pref.set({ state: 'unsubscribed', nextActionAt: null, unsubscribedAt: store.nowIso(), updatedAt: store.nowIso() }, { merge: true });
        await store.suppress(t.cid, p.email, 'unsubscribe');
        await store.ref(t.cid).set({ stats: { unsubscribed: store.inc(1) } }, { merge: true });
        await store.logEvent(t.cid, 'unsubscribe', { prospectId: t.pid, company: p.company });
    }
    const c = (await store.ref(t.cid).get()).data() || {};
    return { company: c.sender?.company || c.clientName || '' };
}

/** A test email of step `stepIndex` to the team (sample prospect), from the client mailbox. */
async function sendTest(c, to, stepIndex = 0) {
    if (!store.EMAIL_RE.test(String(to || ''))) throw store.err('Adresse de test invalide.');
    const sample = { id: store.testPid(to), company: 'Sample Company LLC', industry: c.targeting.industries[0] || 'Business', city: (c.targeting.cities[0] || '').split(',')[0], firstName: 'Alex', icebreaker: '' };
    const msg = render(c, sample, stepIndex);
    const ch = await channelFor(c);
    const text = mime({ from: ch.externalId, fromName: c.sender.fromName, to, subject: `[TEST] ${msg.subject}`, body: msg.body, unsubscribe: msg.unsubscribe, messageId: `<test.${Date.now()}@${String(ch.externalId).split('@')[1]}>` });
    if (isSmtp(c)) await require('./smtp').send(c, { to, mime: text });
    else await gmailFor(ch).users.messages.send({ userId: 'me', requestBody: { raw: Buffer.from(text).toString('base64url') } });
    return { subject: msg.subject };
}

module.exports = { sendReply, markReply, channelFor, gmailFor, render, fill, vars, rfc822, mime, checkRepliesImap, inWindow, todayKey, localParts, sendNext, sendDue, dueProspects, checkReplies, unsubscribe, sendTest, bookingLink, icebreaker };
