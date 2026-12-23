/**
 * Cost guard of the public website chat (POST /api/public/chat/:agentId). No login there, so every AI reply must pass here first.
 *   - per visitor (IP): 10 messages / 10 min in memory, then a daily cap
 *   - per conversation, per agent and for all agents together: daily caps (Firestore, shared by every instance)
 *   - one message per request, always as "user" (a visitor can't inject system / tool messages), 1000 characters at most
 * If the counters can't be read, the AI is NOT called. PUBLIC_CHAT_ENABLED=0 stops everything.
 */
const crypto = require('crypto');

const n = (key, fallback) => { const v = Number(process.env[key]); return process.env[key] && Number.isFinite(v) && v >= 0 ? v : fallback; };
const LIMITS = {
    burst: n('PUBLIC_CHAT_PER_10MIN', 10),
    ip: n('PUBLIC_CHAT_IP_PER_DAY', 40),
    session: n('PUBLIC_CHAT_SESSION_PER_DAY', 30),
    agent: n('PUBLIC_CHAT_AGENT_PER_DAY', 100),
    all: n('PUBLIC_CHAT_ALL_PER_DAY', 300)
};
const MAX_CHARS = 1000, MAX_OUTPUT_TOKENS = 500, MAX_LOOPS = 3, WINDOW = 10 * 60e3;
const hits = new Map();

const refuse = (code) => Object.assign(new Error('Trop de messages pour le moment. Réessayez plus tard. / Too many messages right now. Please try again later.'), { status: 429, code });

/** Only the visitor's last message is kept; earlier ones are read from the saved conversation. */
function cleanMessages(messages) {
    const last = Array.isArray(messages) ? messages[messages.length - 1] : null;
    const text = last && last.role === 'user' && typeof last.content === 'string' ? last.content.trim().slice(0, MAX_CHARS) : '';
    if (!text) throw Object.assign(new Error('Message vide. / Empty message.'), { status: 400, code: 'empty' });
    return [{ role: 'user', content: text }];
}

function burstOk(ip, now) {
    const list = (hits.get(ip) || []).filter(t => now - t < WINDOW);
    if (list.length >= LIMITS.burst) return false;
    if (hits.size > 5000) hits.clear(); // memory only: the daily caps below still hold
    list.push(now); hits.set(ip, list);
    return true;
}

/** Counts one message, or throws 429. All counters move together: a refused message counts nowhere. */
async function reserve(db, { agentId, sessionId, ip, now = Date.now() }) {
    if (process.env.PUBLIC_CHAT_ENABLED === '0') throw refuse('disabled');
    if (!burstOk(ip || 'unknown', now)) throw refuse('burst');
    const day = new Date(now).toISOString().slice(0, 10);
    const hash = (v) => crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 24); // no raw IP is stored
    const col = db.collection('public_chat_usage');
    const keys = [['all', 'all'], ['agent', agentId], ['session', sessionId], ['ip', ip || 'unknown']];
    const refs = keys.map(([kind, id]) => col.doc(`${day}_${kind}_${hash(id)}`));
    await db.runTransaction(async (tx) => {
        const snaps = await Promise.all(refs.map(r => tx.get(r)));
        const counts = snaps.map(s => (s.exists ? s.data().count || 0 : 0));
        keys.forEach(([kind], i) => { if (counts[i] >= LIMITS[kind]) throw refuse(kind); });
        refs.forEach((r, i) => tx.set(r, { day, kind: keys[i][0], count: counts[i] + 1 }, { merge: true }));
    });
}

/** What the browser may see: the conversation only, never the system prompt nor tool data. */
const publicHistory = (history) => (history || [])
    .filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content && !m.tool_calls)
    .slice(-10).map(m => ({ role: m.role, content: m.content }));

module.exports = { reserve, cleanMessages, publicHistory, LIMITS, MAX_CHARS, MAX_OUTPUT_TOKENS, MAX_LOOPS, _reset: () => hits.clear() };
