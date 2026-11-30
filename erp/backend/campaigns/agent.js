/**
 * Reply agent of a client campaign: answers prospects who replied, from the client's mailbox, and books the call.
 *
 * campaign.agent = { enabled, mode: 'draft' | 'auto', systemPrompt, documentation }  (both texts edited in the ERP)
 * prospect.draft = { status: 'pending'|'sent'|'discarded', intent, body, slot, note, error, createdAt }
 * prospect.inbound = [{ at, text, messageId }]   (their replies, latest last)
 *
 * Flow: a reply arrives (mailer.markReply) → onReply() writes a draft → in 'auto' mode, simple cases are sent at once,
 * everything else waits for a click in the ERP (sendDraft). Booking a slot happens right before the reply is sent.
 */
const store = require('./store');

const MODEL = process.env.CAMPAIGN_AGENT_MODEL || 'gpt-4.1';

const DEFAULT_PROMPT = `You reply to prospects who answered a cold email sent on behalf of our client. You write as the sender (first person), from the sender's own mailbox.

GOAL: book a short discovery call. Be helpful first: answer their question briefly using only the DOCUMENTATION, then move toward the call.

RULES
- Short: 40 to 110 words, plain text, no markdown, no emojis, no subject line. Start with "Hi <first name>," when known. End with the sender's first name alone on the last line.
- Write in the same language as the prospect's last message.
- Never invent facts, prices, guarantees or availability. If the documentation does not answer, say the sender will cover it on the call.
- To book: offer 2 or 3 of the AVAILABLE SLOTS with weekday AND date (e.g. "Tuesday, Dec 1 at 10:00 AM ET"), and add the booking link (the full URL) for other times. When no slots are listed, give the booking link.
- If the prospect clearly accepts one of the listed slots, set "slot" to that exact ISO value and confirm the time in the reply (a calendar invitation follows).
- Not interested / remove me / stop: intent not_interested, empty reply.
- Later / not now: thank them, offer to reconnect later, leave the booking link.
- Complaint, legal question, price negotiation, partnership, angry tone, or anything unclear: intent handoff (a human answers), reply may stay empty.`;

const SCHEMA = {
    type: 'object', additionalProperties: false, required: ['intent', 'reply', 'slot', 'autoSendOk', 'note'],
    properties: {
        intent: { type: 'string', enum: ['book', 'question', 'later', 'not_interested', 'handoff', 'other'] },
        reply: { type: 'string' },
        slot: { type: 'string' },
        autoSendOk: { type: 'boolean' },
        note: { type: 'string' }
    }
};

const fmtSlot = (iso, tz) => new Date(iso).toLocaleString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

/** Up to 8 free start times spread over the next days (2 per day max), in the client's calendar. */
async function offerSlots(c) {
    if (c.booking.mode !== 'calendar') return [];
    const booking = require('./booking');
    if (!(await booking.calendarConnected(c))) return [];
    const all = await booking.slots(c).catch(() => []);
    const perDay = {}, out = [];
    for (const t of all) {
        const day = new Date(t).toLocaleDateString('en-CA', { timeZone: c.booking.timeZone });
        if ((perDay[day] = (perDay[day] || 0) + 1) > 2) continue;
        out.push(new Date(t).toISOString());
        if (out.length >= 8) break;
    }
    return out;
}

/** What was said so far: our emails (sequence steps + agent replies) and their replies, oldest first. */
function history(c, p) {
    const mailer = require('./mailer');
    const ours = (p.messages || []).map(m => ({ at: m.at, who: 'US', text: m.body || (m.step ? mailer.render(c, p, m.step - 1)?.body : '') || m.subject || '' }));
    const theirs = (p.inbound || []).map(m => ({ at: m.at, who: 'PROSPECT', text: m.text }));
    return [...ours, ...theirs].sort((a, b) => String(a.at).localeCompare(String(b.at)))
        .map(m => `--- ${m.who} (${String(m.at).slice(0, 16).replace('T', ' ')} UTC)\n${String(m.text || '').slice(0, 2500)}`).join('\n\n');
}

/** Runs the model. Pure: no write, no email. Returns { intent, reply, slot, autoSendOk, note, slots }. */
async function think(c, p, { slots } = {}) {
    const OpenAI = require('openai');
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45000, maxRetries: 1 });
    slots = slots || await offerSlots(c);
    const tz = p.timeZone || c.booking.timeZone;
    const mailer = require('./mailer');
    const link = mailer.bookingLink(c, p);
    const context = [
        `SENDER: ${c.sender.fromName}${c.sender.title ? `, ${c.sender.title}` : ''} at ${c.sender.company || c.clientName}`,
        `CALL: ${c.booking.title} (${c.booking.durationMin} min, ${c.booking.location === 'phone' ? 'phone call' : 'Google Meet video call'})`,
        `BOOKING LINK: ${link}`,
        `AVAILABLE SLOTS (ISO = value to return in "slot"; shown in ${tz}):\n${slots.length ? slots.map(s => `${s} = ${fmtSlot(s, tz)}`).join('\n') : '(none listed: use the booking link)'}`,
        `PROSPECT: ${p.firstName || '(first name unknown)'} at ${p.company || '?'} (${p.industry || ''}, ${[p.city, p.region].filter(Boolean).join(', ')}) <${p.email}>`,
        `TODAY: ${new Date().toLocaleString('en-US', { timeZone: tz, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })} (${tz})`
    ].join('\n');
    const r = await ai.responses.create({
        model: MODEL,
        instructions: `${c.agent?.systemPrompt || DEFAULT_PROMPT}

OUTPUT FIELDS
- intent: book (wants a call / picks a time) | question | later | not_interested | handoff | other
- reply: the email body to send (empty for not_interested; may be empty for handoff)
- slot: the exact ISO value of the slot the prospect accepted, else ""
- autoSendOk: true only when the reply is routine and safe to send without a human check (a time confirmation, offering slots, a question fully answered by the documentation)
- note: one line in French for the team (what they want, what you did)`,
        input: `DOCUMENTATION:\n${c.agent?.documentation || '(none)'}\n\nCONTEXT:\n${context}\n\nCONVERSATION (oldest first):\n${history(c, p)}`,
        text: { format: { type: 'json_schema', name: 'campaign_reply', strict: true, schema: SCHEMA } }
    });
    const o = JSON.parse(r.output_text || '{}');
    const slot = slots.includes(o.slot) ? o.slot : '';
    return { intent: o.intent || 'other', reply: String(o.reply || '').trim().slice(0, 4000), slot, autoSendOk: !!o.autoSendOk, note: String(o.note || '').slice(0, 300), slots };
}

/** A prospect replied (already marked 'replied' by mailer). Writes a draft and, in auto mode, may send it. */
async function onReply(c, ref) {
    if (!c.agent?.enabled || !process.env.OPENAI_API_KEY) return { skipped: true };
    const p = (await ref.get()).data();
    if (!p || p.replyNegative || p.state !== 'replied') return { skipped: true };
    let t;
    try { t = await think(c, { id: ref.id, ...p }); }
    catch (e) {
        await ref.set({ draft: { status: 'pending', intent: 'other', body: '', slot: '', note: '', error: `IA : ${store.str(e.message, 200)}`, createdAt: store.nowIso() } }, { merge: true });
        return { error: e.message };
    }
    if (t.intent === 'not_interested') {
        await ref.set({ draft: { status: 'discarded', intent: t.intent, body: '', slot: '', note: t.note, createdAt: store.nowIso() } }, { merge: true });
        await store.suppress(c.id, p.email, 'reply_opt_out');
        await store.logEvent(c.id, 'agent', { prospectId: ref.id, company: p.company, intent: t.intent, note: t.note });
        return { intent: t.intent };
    }
    const draft = { status: 'pending', intent: t.intent, body: t.reply, slot: t.slot, note: t.note, autoSendOk: t.autoSendOk, error: '', createdAt: store.nowIso() };
    await ref.set({ draft }, { merge: true });
    await store.logEvent(c.id, 'agent', { prospectId: ref.id, company: p.company, intent: t.intent, note: t.note });
    if (c.agent.mode === 'auto' && t.autoSendOk && t.reply && ['book', 'question', 'later'].includes(t.intent)) {
        try { return { ...(await sendDraft(c, ref.id, {}, { by: 'agent' })), intent: t.intent }; }
        catch (e) { return { intent: t.intent, error: e.message }; }
    }
    if (t.intent === 'handoff' || !t.reply) await notifyTeam(c, p, t.note || 'Réponse à traiter par un humain');
    return { intent: t.intent, draft: true };
}

async function notifyTeam(c, p, note) {
    if (!c.notify?.teamEmail) return;
    await require('../email-alert-service').sendAdminAlertEmail({
        to: c.notify.teamEmail, subject: `✋ [${c.name}] ${p.company} : réponse à traiter`, title: `${p.company} attend une réponse`, badgeText: 'Campagne', badgeColor: '#F59E0B',
        details: [{ label: 'Note', value: String(note).replace(/[<>&]/g, '') }], snippet: String(p.replySnippet || '').replace(/[<>&]/g, ''),
        ctaUrl: `https://solutionsquasar.ca/erp/#campaigns?id=${c.id}`, ctaText: 'Ouvrir la campagne'
    }).catch(e => console.warn('[Campaigns] agent notify:', e.message));
}

/**
 * Sends the prospect's pending draft (optionally edited: { body, slot }). Books the slot first when there is one:
 * if the time is gone, nothing is sent and the draft shows the error.
 */
async function sendDraft(c, pid, edits = {}, { by = 'staff' } = {}) {
    const ref = store.prospects(c.id).doc(pid);
    const p = (await ref.get()).data();
    if (!p?.draft || p.draft.status !== 'pending') throw store.err('Aucun brouillon à envoyer.');
    const body = store.text(edits.body ?? p.draft.body, 4000).trim();
    if (!body) throw store.err('Le brouillon est vide.');
    const slot = 'slot' in edits ? String(edits.slot || '') : p.draft.slot;
    let booked = null;
    if (slot) {
        try {
            booked = await require('./booking').book(c.slug, {
                start: slot, name: p.firstName ? `${p.firstName} (${p.company})` : (p.company || p.email), email: p.email, phone: p.phone || '', company: p.company || '',
                message: 'Booked by email reply', t: store.signToken(c.id, pid)
            });
        } catch (e) {
            const msg = e.message === 'slot_taken' ? 'Ce créneau n\'est plus libre : choisissez-en un autre ou retirez-le.' : `Réservation impossible : ${e.message}`;
            await ref.set({ draft: { error: msg } }, { merge: true });
            throw store.err(msg, 409);
        }
    }
    try {
        await require('./mailer').sendReply(c, { id: pid, ...p }, body);
    } catch (e) {
        await ref.set({ draft: { error: `Envoi : ${store.str(e.message, 200)}${booked ? ' (le RDV est réservé)' : ''}` } }, { merge: true });
        throw e;
    }
    await ref.set({ draft: { status: 'sent', body, sentAt: store.nowIso(), sentBy: by, error: '', ...(booked ? { bookedStart: booked.start } : {}) } }, { merge: true });
    await store.logEvent(c.id, 'agent_sent', { prospectId: pid, company: p.company, by, booked: !!booked });
    return { sent: true, booked: booked ? booked.start : null };
}

async function discardDraft(c, pid) {
    await store.prospects(c.id).doc(pid).set({ draft: { status: 'discarded', discardedAt: store.nowIso() } }, { merge: true });
    return { ok: true };
}

async function listDrafts(cid) {
    const snap = await store.prospects(cid).where('draft.status', '==', 'pending').limit(100).get();
    return {
        drafts: snap.docs.map(d => {
            const p = d.data();
            return { id: d.id, company: p.company, email: p.email, firstName: p.firstName, inbound: (p.inbound || []).slice(-3), replySnippet: p.replySnippet, draft: p.draft, state: p.state };
        }).sort((a, b) => String(b.draft.createdAt).localeCompare(String(a.draft.createdAt)))
    };
}

/** "Tester l'agent" in the ERP: a pretend reply from a sample prospect, nothing saved or sent. */
async function test(c, message) {
    if (!process.env.OPENAI_API_KEY) throw store.err('Clé OpenAI manquante sur le serveur.');
    const msg = store.text(message, 3000).trim();
    if (!msg) throw store.err('Écrivez la réponse du prospect à tester.');
    const now = Date.now();
    const p = {
        id: 'test', company: 'Sample Company LLC', firstName: 'Alex', email: 'alex@sample.com', industry: c.targeting.industries[0] || '', city: (c.targeting.cities[0] || '').split(',')[0],
        step: 1, messages: [{ step: 1, at: new Date(now - 2 * 86400e3).toISOString(), subject: '' }], inbound: [{ at: new Date(now).toISOString(), text: msg }]
    };
    const t = await think(c, p);
    return { ...t, slots: t.slots.map(s => ({ iso: s, label: fmtSlot(s, c.booking.timeZone) })) };
}

module.exports = { DEFAULT_PROMPT, onReply, think, sendDraft, discardDraft, listDrafts, test, offerSlots, fmtSlot };
