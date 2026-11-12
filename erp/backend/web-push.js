/**
 * Browser push notifications for the client portal (works even when the portal tab is closed).
 * The browser subscribes through the portal's service worker (/portal-sw.js); subscriptions are kept in
 * ai_projects/{projectId}/push_subs/{hash}. Expired subscriptions are removed when the push service says so.
 *
 * Env: WEB_PUSH_PUBLIC_KEY, WEB_PUSH_PRIVATE_KEY, WEB_PUSH_SUBJECT (mailto:…)
 */
const crypto = require('crypto');
const webpush = require('web-push');
const { db } = require('./firebase-admin');

let configured = null;
function ready() {
    if (configured !== null) return configured;
    const pub = process.env.WEB_PUSH_PUBLIC_KEY, priv = process.env.WEB_PUSH_PRIVATE_KEY;
    configured = !!(pub && priv);
    if (configured) webpush.setVapidDetails(process.env.WEB_PUSH_SUBJECT || 'mailto:info@solutionsquasar.ca', pub, priv);
    return configured;
}

const subs = (projectId) => db.collection('ai_projects').doc(projectId).collection('push_subs');
const idOf = (endpoint) => crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 40);

function publicKey() { return ready() ? process.env.WEB_PUSH_PUBLIC_KEY : null; }

async function subscribe(projectId, sub, user) {
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw new Error('Abonnement invalide.');
    if (!/^https:\/\//.test(sub.endpoint)) throw new Error('Abonnement invalide.');
    await subs(projectId).doc(idOf(sub.endpoint)).set({
        endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        uid: user?.uid || null, createdAt: new Date().toISOString()
    });
}

async function unsubscribe(projectId, endpoint) {
    if (endpoint) await subs(projectId).doc(idOf(endpoint)).delete().catch(() => { });
}

/** Sends to every browser of the project's portal. Best effort, never throws. */
async function sendToProject(projectId, { title, body = '', url = '/portal', tag = 'quasar' }) {
    if (!ready() || !projectId) return 0;
    const snap = await subs(projectId).get().catch(() => null);
    if (!snap || snap.empty) return 0;
    const payload = JSON.stringify({ title: String(title).slice(0, 120), body: String(body).slice(0, 240), url, tag });
    let sent = 0;
    await Promise.all(snap.docs.map(async (d) => {
        const s = d.data();
        try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 3600 });
            sent++;
        } catch (e) {
            if ([404, 410].includes(e.statusCode)) await d.ref.delete().catch(() => { });
            else console.warn('[Web push] Send failed:', e.statusCode || e.message);
        }
    }));
    return sent;
}

module.exports = { publicKey, subscribe, unsubscribe, sendToProject };
