/**
 * Marketing › the library: one collection for every content (Studio now, niche videos later).
 *   marketing_content/{id} { kind, title, spec, lang, market, brand{name,accent}, status, guard, cost{usd},
 *                            schedule{date,time,channel}|null, channel, batchId, jobKey (made by a batch, batch.js), statusBy, statusAt, approvedBy, approvedAt, publishedAt, rejectReason, ack }
 * Statuses: draft → review → approved → published, or review → rejected → draft. Older items without status read as draft.
 * Approval needs a check without errors; warnings need Benjamin's "J'ai vérifié" (ack).
 * Editing an approved or rejected item sends it back to draft (what was approved is what goes out).
 */
const { check } = require('./guard');

const COL = 'marketing_content';
const KINDS = ['meme', 'video', 'post'];
const STATUSES = ['draft', 'review', 'approved', 'rejected', 'published'];
const MOVES = { draft: ['review'], review: ['approved', 'rejected', 'draft'], approved: ['published', 'draft'], rejected: ['draft'], published: ['approved'] };
const CHANNELS = ['facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'google'];
const LANGS = ['fr', 'en', 'es'];
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const text = (v, max = 2000) => String(v ?? '').slice(0, max);
const statusOf = (x) => (STATUSES.includes(x?.status) ? x.status : 'draft');

/** null when the move is allowed, otherwise why not (French, shown as is). */
function moveError(item, to, { ack = false, reason = '' } = {}) {
    const from = statusOf(item);
    if (!STATUSES.includes(to)) return 'Statut inconnu.';
    if (!(MOVES[from] || []).includes(to)) return `Impossible de passer de « ${from} » à « ${to} ».`;
    const g = item.guard || {};
    if ((to === 'review' || to === 'approved') && (g.errors || 0) > 0) return 'Corrigez d\'abord les erreurs du contrôle.';
    if (to === 'approved' && (g.warnings || 0) > 0 && !ack) return 'Cochez « J\'ai vérifié » : il reste des alertes à confirmer.';
    if (to === 'rejected' && !String(reason || '').trim()) return 'Donnez la raison du rejet.';
    return null;
}

function cleanSchedule(s) {
    if (!s || typeof s !== 'object' || !s.date) return null;
    const date = String(s.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw err('Date invalide.');
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s.time || '')) ? String(s.time) : '';
    return { date, time, channel: CHANNELS.includes(s.channel) ? s.channel : 'facebook' };
}

const iso = (t) => t?.toDate?.().toISOString() || null;
function view(id, x) {
    return {
        id, kind: x.kind, title: x.title, spec: x.spec, lang: x.lang || '', market: x.market || '', brand: x.brand || null,
        status: statusOf(x), guard: x.guard || null, cost: x.cost || { usd: 0 }, schedule: x.schedule || null,
        channel: x.channel || '', batchId: x.batchId || '', jobKey: x.jobKey || '',
        rejectReason: x.rejectReason || '', approvedBy: x.approvedBy || '', approvedAt: iso(x.approvedAt), publishedAt: iso(x.publishedAt),
        createdBy: x.createdBy || '', updatedAt: iso(x.updatedAt)
    };
}

async function listItems(db) {
    const snap = await db.collection(COL).orderBy('updatedAt', 'desc').limit(300).get();
    return { items: snap.docs.map(d => view(d.id, d.data())) };
}

async function saveItem(db, admin, body, user, { bannedWords = [] } = {}, extra = {}) {
    const kind = KINDS.includes(body.kind) ? body.kind : null;
    if (!kind) throw err('Type de contenu invalide.');
    const spec = body.spec && typeof body.spec === 'object' ? body.spec : {};
    const json = JSON.stringify(spec);
    if (json.length > 200000) throw err('Contenu trop lourd (l\'image doit être enregistrée à part).');
    if (/data:image\//.test(json)) throw err('Les images sont enregistrées à part, pas dans le contenu.');
    const lang = LANGS.includes(body.lang) ? body.lang : '';
    const market = body.market === 'us' ? 'us' : 'ca';
    const now = admin.firestore.FieldValue.serverTimestamp();
    const guard = check({ kind, spec, lang, market }, { bannedWords });
    const data = {
        kind, title: text(body.title, 160) || 'Sans titre', spec: JSON.parse(json), lang, market, guard, updatedAt: now,
        brand: body.brand && typeof body.brand === 'object' ? { name: text(body.brand.name, 120), accent: text(body.brand.accent, 9) } : null,
        cost: { usd: Math.min(1000, Math.max(0, Number(body.cost?.usd) || 0)) },
        ...extra   // batch.js only: { batchId, jobKey, channel }
    };
    const id = /^[\w-]{6,80}$/.test(String(body.id || '')) ? String(body.id) : null;
    if (id) {
        const ref = db.collection(COL).doc(id);
        const snap = await ref.get();
        if (snap.exists) {
            const old = snap.data(), st = statusOf(old);
            const changed = JSON.stringify(old.spec || {}) !== json || old.title !== data.title || (old.lang || '') !== lang || (old.market || 'ca') !== market;
            if (changed && (st === 'approved' || st === 'rejected')) Object.assign(data, { status: 'draft', ack: false, statusAt: now, statusBy: user?.email || '' });
            await ref.set(data, { merge: true });
            return { id, status: data.status || st, guard };
        }
        await ref.set({ ...data, status: 'draft', createdAt: now, createdBy: user?.email || '' });
        return { id, status: 'draft', guard };
    }
    const ref = await db.collection(COL).add({ ...data, status: 'draft', createdAt: now, createdBy: user?.email || '' });
    return { id: ref.id, status: 'draft', guard };
}

async function setStatus(db, admin, id, body, user) {
    const ref = db.collection(COL).doc(String(id));
    const snap = await ref.get();
    if (!snap.exists) throw err('Contenu introuvable.', 404);
    const item = snap.data(), to = String(body.status || '');
    const why = moveError(item, to, { ack: body.ack === true, reason: body.reason });
    if (why) throw err(why, 409);
    const now = admin.firestore.FieldValue.serverTimestamp(), by = user?.email || '';
    const patch = { status: to, statusAt: now, statusBy: by };
    if (to === 'approved') Object.assign(patch, { approvedBy: by, approvedAt: now, ack: body.ack === true, rejectReason: '' });
    if (to === 'rejected') patch.rejectReason = text(body.reason, 500);
    if (to === 'published') patch.publishedAt = now;
    if (to === 'draft') patch.ack = false;
    await ref.set(patch, { merge: true });
    return { id: ref.id, status: to };
}

async function setSchedule(db, id, body) {
    const ref = db.collection(COL).doc(String(id));
    if (!(await ref.get()).exists) throw err('Contenu introuvable.', 404);
    const schedule = cleanSchedule(body.schedule);
    await ref.set({ schedule }, { merge: true });
    return { id: ref.id, schedule };
}

module.exports = { listItems, saveItem, setStatus, setSchedule, moveError, cleanSchedule, view, STATUSES, MOVES, CHANNELS, COL };
