/**
 * SMTP + IMAP mailbox for a client campaign (Namecheap Private Email, Zoho, Outlook, any host),
 * for clients whose email is not Gmail.
 *
 * - Settings (host, ports, address) live on the campaign: sender.kind = 'smtp', sender.smtp = {...}.
 * - The password lives ONLY in campaigns/{cid}/private/secrets.smtpPass, encrypted (AES-256-GCM).
 *   The ERP never gets it back; it can only replace it.
 * - Sending: nodemailer with the exact MIME built by mailer.js, then a copy in the mailbox's Sent folder (IMAP).
 * - Replies and bounces: new INBOX messages (by UID) matched to prospects by In-Reply-To/References, sender address,
 *   or (bounces) a Message-ID / address of ours inside the report.
 */
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const store = require('./store');

const PROVIDERS = {
    namecheap: { label: 'Namecheap Private Email', host: 'mail.privateemail.com', smtpPort: 465, imapHost: 'mail.privateemail.com', imapPort: 993 },
    zoho: { label: 'Zoho Mail', host: 'smtp.zoho.com', smtpPort: 465, imapHost: 'imap.zoho.com', imapPort: 993 },
    outlook: { label: 'Microsoft 365 / Outlook', host: 'smtp.office365.com', smtpPort: 587, imapHost: 'outlook.office365.com', imapPort: 993 },
    other: { label: 'Autre (SMTP / IMAP)', host: '', smtpPort: 465, imapHost: '', imapPort: 993 }
};

// ---------- Password encryption ----------
const key = () => crypto.createHash('sha256').update('campaign-smtp:' + (process.env.CAMPAIGN_SECRET || process.env.GOOGLE_STATE_SECRET || process.env.GOOGLE_CLIENT_SECRET || 'quasar-campaigns')).digest();
function encrypt(plain) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
    const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
    return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}
function decrypt(blob) {
    const [v, iv, tag, data] = String(blob || '').split(':');
    if (v !== 'v1') throw store.err('Mot de passe de la boîte introuvable : reconnectez la boîte.');
    const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}

async function password(cid) {
    const s = (await store.secrets(cid).get()).data() || {};
    if (!s.smtpPass) throw store.err('Mot de passe de la boîte non enregistré.');
    return decrypt(s.smtpPass);
}

// ---------- Connections ----------
const hostOk = (h) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h) && !/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/i.test(h);

function smtpTransport(cfg, pass) {
    return nodemailer.createTransport({
        host: cfg.host, port: cfg.smtpPort, secure: Number(cfg.smtpPort) === 465, requireTLS: Number(cfg.smtpPort) !== 465,
        auth: { user: cfg.user || cfg.email, pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000
    });
}

async function imapClient(cfg, pass) {
    const { ImapFlow } = require('imapflow');
    const client = new ImapFlow({ host: cfg.imapHost, port: cfg.imapPort, secure: true, auth: { user: cfg.user || cfg.email, pass }, logger: false, socketTimeout: 30000 });
    await client.connect();
    return client;
}

async function sentFolder(client) {
    const list = await client.list();
    const special = list.find(f => f.specialUse === '\\Sent');
    if (special) return special.path;
    const named = list.find(f => /^(inbox[./])?(sent|sent items|sent messages|envoy[ée]s)$/i.test(f.path));
    return named ? named.path : null;
}

/** Checks SMTP and IMAP with these settings; returns { sentFolder }. Throws a readable error. */
async function verify(cfg, pass) {
    if (!hostOk(cfg.host) || !hostOk(cfg.imapHost)) throw store.err('Serveur SMTP / IMAP invalide.');
    try { await smtpTransport(cfg, pass).verify(); }
    catch (e) { throw store.err(`Connexion SMTP refusée (${cfg.host}:${cfg.smtpPort}) : ${e.response || e.message}`); }
    let client;
    try {
        client = await imapClient(cfg, pass);
        const folder = await sentFolder(client);
        return { sentFolder: folder };
    } catch (e) {
        throw store.err(`Connexion IMAP refusée (${cfg.imapHost}:${cfg.imapPort}) : ${e.responseText || e.message}`);
    } finally { if (client) await client.logout().catch(() => { }); }
}

/** Saves the mailbox of a campaign after a successful test (password encrypted, never returned). */
async function connect(cid, body = {}) {
    const prov = PROVIDERS[body.provider] ? body.provider : 'other';
    const base = PROVIDERS[prov];
    const email = store.str(body.email, 160).toLowerCase();
    if (!store.EMAIL_RE.test(email)) throw store.err('Adresse courriel invalide.');
    const cfg = {
        provider: prov, email, user: store.str(body.user, 160) || email,
        host: store.str(body.host, 120).toLowerCase() || base.host, smtpPort: parseInt(body.smtpPort, 10) || base.smtpPort,
        imapHost: store.str(body.imapHost, 120).toLowerCase() || base.imapHost, imapPort: parseInt(body.imapPort, 10) || base.imapPort
    };
    let pass = String(body.password || '');
    if (!pass) pass = await password(cid).catch(() => ''); // re-test with the saved password
    if (!pass) throw store.err('Mot de passe requis.');
    const { sentFolder: folder } = await verify(cfg, pass);
    if (body.password) await store.secrets(cid).set({ smtpPass: encrypt(pass), smtpSavedAt: store.nowIso() }, { merge: true });
    const smtp = { ...cfg, sentFolder: folder, verifiedAt: store.nowIso(), lastError: null };
    await store.ref(cid).set({ sender: { kind: 'smtp', smtp }, updatedAt: store.nowIso() }, { merge: true });
    await store.logEvent(cid, 'mailbox_connected', { email, provider: prov });
    return { smtp };
}

// ---------- Sending ----------

/** Sends one message (MIME text from mailer.mime) and files a copy in Sent. Returns { messageId }. */
async function send(c, { to, mime }) {
    const cfg = c.sender.smtp;
    const pass = await password(c.id);
    try {
        await smtpTransport(cfg, pass).sendMail({ envelope: { from: cfg.email, to }, raw: mime });
    } catch (e) {
        await store.ref(c.id).set({ sender: { smtp: { lastError: store.str(e.response || e.message, 300) } } }, { merge: true });
        throw e;
    }
    if (cfg.sentFolder) {
        let client;
        try { client = await imapClient(cfg, pass); await client.append(cfg.sentFolder, mime, ['\\Seen']); }
        catch (e) { console.warn('[Campaigns] copy to Sent failed:', e.message); }
        finally { if (client) await client.logout().catch(() => { }); }
    }
}

// ---------- Replies & bounces ----------

const ids = (s) => (String(s || '').match(/<[^<>\s]+>/g) || []).map(x => x.toLowerCase());

/** The first text/plain part (else text/html) of a message, as a path for download(). */
function textPart(node, want = 'text/plain') {
    if (!node) return null;
    if (String(node.type).toLowerCase() === want && String(node.disposition || '').toLowerCase() !== 'attachment') return node.part || '1';
    for (const ch of node.childNodes || []) { const p = textPart(ch, want); if (p) return p; }
    return null;
}
async function textOf(client, m) {
    const part = textPart(m.bodyStructure) || textPart(m.bodyStructure, 'text/html');
    if (!part) return '';
    const { content } = await client.download(String(m.uid), part, { uid: true, maxBytes: 60000 });
    const chunks = [];
    for await (const c of content) chunks.push(c);
    return Buffer.concat(chunks).toString('utf8');
}
/** The reply itself (line breaks kept): quoted history and HTML removed. */
const cleanReply = (text, max = 3000) => String(text || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
    .replace(/\r\n/g, '\n').split(/\n(?:On .{5,200}wrote:|Le .{5,200}a écrit|-{2,} ?Original Message|From: |De : )/i)[0]
    .replace(/^>.*$/gm, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const snippetOf = (text) => cleanReply(text, 400).replace(/\s+/g, ' ');

/**
 * Reads INBOX messages newer than the last seen UID and returns matches:
 * [{ prospectId, kind: 'reply'|'bounce', snippet }]. `prospects` = [{ id, email, messageIds[] }].
 */
async function scanInbox(c, prospects, { max = 60 } = {}) {
    const cfg = c.sender.smtp;
    const pass = await password(c.id);
    const byMsgId = new Map(), byEmail = new Map();
    for (const p of prospects) {
        (p.messageIds || []).forEach(m => byMsgId.set(String(m).toLowerCase(), p.id));
        if (p.email) byEmail.set(String(p.email).toLowerCase(), p.id);
    }
    const client = await imapClient(cfg, pass);
    const out = [];
    let lastUid = cfg.lastUid || 0;
    try {
        const box = await client.mailboxOpen('INBOX', { readOnly: true });
        if (cfg.uidValidity && String(cfg.uidValidity) !== String(box.uidValidity)) lastUid = 0;
        if (!lastUid) lastUid = Math.max(0, (box.uidNext || 1) - 200); // first run: only recent mail
        const range = `${lastUid + 1}:*`;
        // 1. headers only (no commands may run inside a fetch loop)
        const seen = [];
        for await (const m of client.fetch(range, { uid: true, envelope: true, bodyStructure: true, headers: ['in-reply-to', 'references', 'x-failed-recipients'] }, { uid: true })) {
            if (m.uid <= lastUid) continue; // "N:*" always returns the last message
            seen.push(m);
        }
        seen.sort((a, b) => a.uid - b.uid);
        const batch = seen.slice(0, max);
        if (batch.length) lastUid = batch[batch.length - 1].uid;
        // 2. match, then download (decoded) text only for the messages that need it
        for (const m of batch) {
            const from = String(m.envelope?.from?.[0]?.address || '').toLowerCase();
            const subject = String(m.envelope?.subject || '');
            const head = m.headers ? m.headers.toString('utf8') : '';
            const isBounce = /mailer-daemon|postmaster/i.test(from) || /undeliverable|delivery status notification|failure notice|returned mail|delivery has failed|mail delivery failed/i.test(subject);
            let pid = null;
            for (const id of ids(head)) if (byMsgId.has(id)) { pid = byMsgId.get(id); break; }
            if (!pid && !isBounce && byEmail.has(from)) pid = byEmail.get(from);
            if (!pid && !isBounce) continue;
            const text = await textOf(client, m).catch(() => '');
            if (!pid && isBounce) {
                for (const id of ids(text)) if (byMsgId.has(id)) { pid = byMsgId.get(id); break; }
                const low = (head + '\n' + text).toLowerCase();
                if (!pid) for (const [email, id] of byEmail) if (low.includes(email)) { pid = id; break; }
            }
            if (!pid) continue;
            out.push({ prospectId: pid, kind: isBounce ? 'bounce' : 'reply', snippet: snippetOf(text) || subject, text: cleanReply(text) || subject, messageId: m.envelope?.messageId || '' });
        }
        await store.ref(c.id).set({ sender: { smtp: { lastUid, uidValidity: String(box.uidValidity), lastCheckAt: store.nowIso(), lastError: null } } }, { merge: true });
    } finally { await client.logout().catch(() => { }); }
    return out;
}

module.exports = { cleanReply, snippetOf, PROVIDERS, connect, verify, send, scanInbox, encrypt, decrypt, password };
