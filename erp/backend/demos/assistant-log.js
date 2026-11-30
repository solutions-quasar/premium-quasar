/**
 * Conversation with the demo assistant, kept on the demo for the whole team: demos/{id}/assistant_log/{message}.
 * Written by the server when the assistant answers (the team member's message + the reply + what changed);
 * read by the editor when the panel opens. Images are not kept (only their count): they can weigh megabytes.
 */
const { admin, db } = require('../firebase-admin');

const str = (v, max) => String(v ?? '').slice(0, max);
const col = (id) => db.collection('demos').doc(String(id)).collection('assistant_log');
const valid = (id) => /^[\w-]{6,60}$/.test(String(id || ''));
let lastAt = 0;

async function save(demoId, user, { text, images = 0 } = {}, out = {}) {
    if (!valid(demoId)) return;   // demo not saved yet: nothing to attach the conversation to
    const author = { uid: user?.uid || '', name: str(user?.name || (user?.email || '').split('@')[0], 80), email: str(user?.email, 160) };
    // Strictly increasing on this instance: two exchanges saved in the same millisecond keep their order
    const now = lastAt = Math.max(Date.now(), lastAt + 2);
    const batch = db.batch();
    batch.set(col(demoId).doc(), { role: 'user', text: str(text || (images ? '(images)' : ''), 8000), images: Number(images) || 0, author, at: now, createdAt: admin.firestore.FieldValue.serverTimestamp() });
    batch.set(col(demoId).doc(), { role: 'assistant', text: str(out.reply, 8000), changes: (out.changes || []).map(c => str(c.label, 120)).slice(0, 30), at: now + 1, createdAt: admin.firestore.FieldValue.serverTimestamp() });
    await batch.commit();
}

/** The last 200 messages, oldest first. */
async function list(demoId) {
    if (!valid(demoId)) return [];
    const s = await col(demoId).orderBy('at', 'desc').limit(200).get();
    return s.docs.map(d => { const x = d.data(); return { id: d.id, role: x.role, text: x.text || '', images: x.images || 0, changes: x.changes || [], author: x.author || null, at: x.at || 0 }; }).reverse();
}

module.exports = { save, list };
