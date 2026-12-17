/**
 * Tests of Meta's lifecycle events for the client Messaging Platform (no Firestore, no email: both are mocked).
 *   cd erp/backend && node --test --test-force-exit test-mp-meta-lifecycle.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const path = require('path');

// ---------- In-memory Firestore (only what meta-lifecycle uses) ----------
const store = new Map(); // "collection/id" -> data
function merge(target, src) {
    for (const [k, v] of Object.entries(src)) {
        if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') merge(target[k], v);
        else target[k] = v;
    }
    return target;
}
function docRef(col, id) {
    const key = `${col}/${id}`;
    return {
        id,
        get: async () => ({ exists: store.has(key), data: () => structuredClone(store.get(key)) }),
        set: async (data, opts) => { store.set(key, opts?.merge && store.has(key) ? merge(store.get(key), structuredClone(data)) : structuredClone(data)); },
        update: async (data) => { merge(store.get(key), structuredClone(data)); }
    };
}
const fakeDb = {
    collection: (col) => ({
        doc: (id) => docRef(col, id),
        where: (field, op, value) => ({
            get: async () => {
                const docs = [...store.entries()]
                    .filter(([k, d]) => k.startsWith(`${col}/`) && d[field] === value)
                    .map(([k]) => { const id = k.slice(col.length + 1); const ref = docRef(col, id); return { id, ref, data: () => structuredClone(store.get(k)) }; });
                return { docs, empty: !docs.length, size: docs.length };
            }
        })
    })
};
const emitted = [];
const fakeEvents = {
    emit: async (projectId, e) => { emitted.push({ projectId, ...e }); },
    channelError: async (projectId, e) => { emitted.push({ projectId, ...e, channelType: e.type, type: 'channel_error' }); },
    channelRestored: async (projectId, e) => { emitted.push({ projectId, ...e, channelType: e.type, type: 'channel_restored' }); }
};
const mock = (rel, exports) => {
    const file = require.resolve(path.join(__dirname, rel));
    require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
mock('firebase-admin.js', { db: fakeDb });
mock('portal-events.js', fakeEvents);

process.env.MP_META_APP_SECRET = 'secret-one,secret-two';
const lc = require('./messaging-platform/meta-lifecycle');

const b64url = (s) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function signed(payload, secret = 'secret-one') {
    const p = b64url(JSON.stringify(payload));
    const sig = b64url(crypto.createHmac('sha256', secret).update(p).digest());
    return `${sig}.${p}`;
}
function reset() {
    store.clear(); emitted.length = 0;
    store.set('mp_channels/facebook_111', { projectId: 'p1', type: 'facebook', externalId: '111', label: 'Ben Page', accessToken: 'EAA1', metaUserId: 'u42' });
    store.set('mp_channels/instagram_222', { projectId: 'p1', type: 'instagram', externalId: '222', label: '@ben', accessToken: 'EAA1', metaUserId: 'u42' });
    store.set('mp_channels/facebook_333', { projectId: 'p2', type: 'facebook', externalId: '333', label: 'Other', accessToken: 'EAA2', metaUserId: 'u99' });
    store.set('mp_channels/whatsapp_555', { projectId: 'p1', type: 'whatsapp', externalId: '555', label: 'Ben · +1 506', accessToken: 'WA1', wabaId: '777' });
}
const ch = (id) => store.get(`mp_channels/${id}`);

test('signed_request : accepte les deux secrets, refuse une signature fausse ou un autre algorithme', () => {
    const payload = { algorithm: 'HMAC-SHA256', user_id: 'u42', issued_at: 1 };
    assert.equal(lc.parseSignedRequest(signed(payload)).user_id, 'u42');
    assert.equal(lc.parseSignedRequest(signed(payload, 'secret-two')).user_id, 'u42');
    assert.equal(lc.parseSignedRequest(signed(payload, 'wrong')), null);
    assert.equal(lc.parseSignedRequest(signed({ ...payload, algorithm: 'NONE' })), null);
    assert.equal(lc.parseSignedRequest('garbage'), null);
    assert.equal(lc.parseSignedRequest(''), null);
});

test('deauthorize : seuls les canaux de cette personne perdent leur jeton, une alerte par canal', async () => {
    reset();
    const r = await lc.handleDeauthorize('u42');
    assert.equal(r.channels, 2);
    assert.equal(ch('facebook_111').accessToken, null);
    assert.equal(ch('facebook_111').health.broken, true);
    assert.match(ch('instagram_222').lastError, /Accès retiré/);
    assert.equal(ch('facebook_333').accessToken, 'EAA2');
    assert.equal(emitted.filter(e => e.type === 'channel_error').length, 2);
    // Meta's retry: no second alert
    await lc.handleDeauthorize('u42');
    assert.equal(emitted.filter(e => e.type === 'channel_error').length, 2);
});

test('data deletion : jetons et lien Facebook effacés, code de confirmation consultable', async () => {
    reset();
    const { code, channels } = await lc.handleDataDeletion('u42');
    assert.equal(channels, 2);
    assert.match(code, /^[a-f0-9]{20}$/);
    assert.equal(ch('facebook_111').metaUserId, null);
    assert.equal(ch('facebook_111').accessToken, null);
    assert.equal((await lc.deletionStatus(code)).status, 'completed');
    assert.equal(await lc.deletionStatus('../etc'), null);
    // A person with no channel still gets a code
    assert.equal((await lc.handleDataDeletion('nobody')).channels, 0);
});

test('WhatsApp PARTNER_REMOVED : jeton effacé et alerte', async () => {
    reset();
    const r = await lc.handleWhatsAppAccountEvent('777', { field: 'account_update', value: { event: 'PARTNER_REMOVED' } });
    assert.equal(r.handled, 'partner_removed');
    assert.equal(ch('whatsapp_555').accessToken, null);
    assert.equal(emitted[0].type, 'channel_error');
});

test('WhatsApp suspendu puis réactivé : le drapeau tient jusqu\'au REINSTATE', async () => {
    reset();
    await lc.handleWhatsAppAccountEvent('777', { field: 'account_update', value: { event: 'DISABLED_UPDATE', ban_info: { waba_ban_state: 'DISABLE' } } });
    assert.equal(ch('whatsapp_555').health.sticky, true);
    assert.equal(ch('whatsapp_555').accessToken, 'WA1');
    await lc.handleWhatsAppAccountEvent('777', { field: 'account_update', value: { event: 'DISABLED_UPDATE', ban_info: { waba_ban_state: 'REINSTATE' } } });
    assert.equal(ch('whatsapp_555').health.broken, false);
    assert.equal(ch('whatsapp_555').health.sticky, false);
    assert.equal(ch('whatsapp_555').lastError, null);
    assert.deepEqual(emitted.map(e => e.type), ['channel_error', 'channel_restored']);
});

test('modèles WhatsApp : approuvé = alerte portail sans courriel, refusé = courriel avec la raison', async () => {
    reset();
    await lc.handleWhatsAppAccountEvent('777', { field: 'message_template_status_update', value: { event: 'APPROVED', message_template_name: 'rappel_rdv', message_template_language: 'fr', reason: 'NONE' } });
    await lc.handleWhatsAppAccountEvent('777', { field: 'message_template_status_update', value: { event: 'REJECTED', message_template_name: 'promo', message_template_language: 'fr', reason: 'INVALID_FORMAT' } });
    assert.equal(emitted.length, 2);
    assert.equal(emitted[0].projectId, 'p1');
    assert.equal(emitted[0].emailClient, false);
    assert.match(emitted[0].title.fr, /approuvé : rappel_rdv/);
    assert.equal(emitted[1].emailClient, true);
    assert.match(emitted[1].body.fr, /INVALID_FORMAT/);
    assert.equal(emitted[1].tab, 'messages');
});

test('événements ignorés : WABA inconnu, champ non suivi, statut inconnu', async () => {
    reset();
    assert.equal((await lc.handleWhatsAppAccountEvent('000', { field: 'account_update', value: { event: 'PARTNER_REMOVED' } })).ignored, true);
    assert.equal((await lc.handleWhatsAppAccountEvent('777', { field: 'messages', value: {} })).ignored, true);
    assert.equal((await lc.handleWhatsAppAccountEvent('777', { field: 'account_update', value: { event: 'PARTNER_ADDED' } })).ignored, true);
    assert.equal(ch('whatsapp_555').accessToken, 'WA1');
    assert.equal(emitted.length, 0);
});

test('qualité du numéro : baisse = avertissement par courriel', async () => {
    reset();
    await lc.handleWhatsAppAccountEvent('777', { field: 'phone_number_quality_update', value: { event: 'DOWNGRADE', display_phone_number: '+1 506', current_limit: 'TIER_250' } });
    assert.equal(emitted[0].level, 'warning');
    assert.equal(emitted[0].emailClient, true);
    assert.equal(emitted[0].details[0].value, 'TIER_250');
});
