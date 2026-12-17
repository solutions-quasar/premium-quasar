/**
 * US Do Not Call gate + opt-out in plain words (in-memory Firestore: nothing read or written in production).
 *   cd erp/backend && node --test --test-force-exit test-dnc.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const dnc = require('./dnc-service');
const { _isHostileOptOut, _isOptOutKeyword } = require('./twilio-service');

function fakeDb() {
    const data = new Map();
    const key = (c, id) => `${c}/${id}`;
    const doc = (c, id) => ({
        id,
        get: async () => ({ id, exists: data.has(key(c, id)), data: () => data.get(key(c, id)) }),
        set: async (v) => { data.set(key(c, id), v); },
        delete: async () => { data.delete(key(c, id)); }
    });
    return {
        data,
        collection: (c) => ({
            doc: (id) => ({ ...doc(c, id), _c: c }),
            get: async () => ({ docs: [...data].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.slice(c.length + 1), data: () => v })) })
        }),
        batch() {
            const ops = [];
            return {
                set: (ref, v) => ops.push(() => ref.set(v)),
                delete: (ref) => ops.push(() => ref.delete()),
                commit: async () => { for (const op of ops) await op(); }
            };
        }
    };
}

const NOW = Date.parse('2026-12-07T15:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();

async function loadRegistry(db, numbers, registryDate = daysAgo(3).slice(0, 10)) {
    dnc._setDb(db);
    const { byNpa } = dnc.buildBuckets(numbers.map(dnc.parseLine));
    for (const [npa, ex] of byNpa) await dnc.saveAreaCode(npa, ex, { registryDate });
}

test('parseLine reads the usual FTC formats', () => {
    assert.equal(dnc.parseLine('9102627443'), '9102627443');
    assert.equal(dnc.parseLine('910,2627443'), '9102627443');
    assert.equal(dnc.parseLine('(910) 262-7443'), '9102627443');
    assert.equal(dnc.parseLine('19102627443'), '9102627443');
    assert.equal(dnc.parseLine('AreaCode,PhoneNumber'), null);
});

test('usAreaCode: US numbers only (not Canada, not toll-free)', () => {
    assert.equal(dnc.usAreaCode('+19102627443'), '910');
    assert.equal(dnc.usAreaCode('+15062337006'), null); // New Brunswick
    assert.equal(dnc.usAreaCode('+18005551234'), null);
});

test('registered number is blocked, its neighbour is clear', async () => {
    const db = fakeDb();
    await loadRegistry(db, ['9102627443', '910-262-0000']);
    assert.equal((await dnc.checkPhone('+19102627443', { now: NOW })).reason, 'registered');
    assert.equal((await dnc.checkPhone('+19102620000', { now: NOW })).reason, 'registered');
    assert.equal((await dnc.checkPhone('+19102627444', { now: NOW })).reason, 'clear');
    const r = await dnc.canText('+19102627443', { now: NOW });
    assert.equal(r.allowed, false);
    await assert.rejects(dnc.assertCanText('+19102627443', { now: NOW }), (e) => e.code === 'DNC_BLOCKED' && !/opted[ -]out|unsubscribed recipient/i.test(e.message));
});

test('US texting never pauses: area code not loaded, stale or unreadable = SMS allowed', async () => {
    const db = fakeDb();
    await loadRegistry(db, ['2125550000'], daysAgo(40).slice(0, 10));
    assert.equal((await dnc.canText('+13055550000', { now: NOW })).allowed, true, 'not loaded');
    assert.equal((await dnc.canText('+12125551111', { now: NOW })).reason, 'registry_stale');
    assert.equal((await dnc.canText('+12125551111', { now: NOW })).allowed, true, 'stale, not in list');
    assert.equal((await dnc.canText('+12125550000', { now: NOW })).allowed, false, 'stale list still blocks the numbers it has');
    assert.equal((await dnc.canText('+15145551234', { now: NOW })).allowed, true, 'Canada not covered');
});

test('reload replaces the previous list (removed numbers are cleared)', async () => {
    const db = fakeDb();
    await loadRegistry(db, ['9102627443', '9103330000']);
    await loadRegistry(db, ['9102627443']);
    assert.equal((await dnc.checkPhone('+19103330000', { now: NOW })).reason, 'clear');
    assert.equal(db.data.has('dnc_registry/910333'), false);
});

test('exemptions: staff, booked meeting, and only someone who texted FIRST', async () => {
    const db = fakeDb();
    await loadRegistry(db, ['9102627443', '9105550101']);
    assert.equal((await dnc.canText('+19102627443', { exempt: 'staff', now: NOW })).allowed, true);
    assert.equal((await dnc.canText('+19102627443', { exempt: 'booked_meeting', now: NOW })).allowed, true);
    assert.equal((await dnc.canText('+19102627443', { exempt: 'whatever', now: NOW })).allowed, false);

    // Hutson case: we texted first, they replied with a threat => NOT an inquiry
    await db.collection('conversations').doc('sms_19102627443').set({ messages: [
        { role: 'assistant', author: 'sequence', content: 'Hi, Ben from Quasar…', timestamp: daysAgo(0) },
        { role: 'user', author: 'user', content: 'I can sue you', timestamp: daysAgo(0) }
    ] });
    assert.equal((await dnc.canText('+19102627443', { now: NOW })).allowed, false);

    // They wrote first (asked for a quote): answering is allowed
    await db.collection('conversations').doc('sms_19105550101').set({ messages: [
        { role: 'user', author: 'user', content: 'Hi, can I get a quote?', timestamp: daysAgo(10) },
        { role: 'assistant', content: 'Sure!', timestamp: daysAgo(10) }
    ] });
    assert.equal((await dnc.canText('+19105550101', { now: NOW })).reason, 'exempt_inquiry');
    assert.equal(dnc.isInquiryThread({ messages: [{ role: 'user', timestamp: daysAgo(100) }] }, { now: NOW }), false, 'older than 90 days');
    assert.equal(dnc.isInquiryThread({ optedOut: true, messages: [{ role: 'user', timestamp: daysAgo(1) }] }, { now: NOW }), false);
});

test('opt-out in plain words and legal threats count as STOP', () => {
    for (const t of [
        'I can sue you for harassment for 10k with the new law in NC. Send me your information immediately',
        "Don't text me again", 'stop messaging me', 'Leave me alone', 'Remove me from your list', 'Wrong number',
        'Reporting you to the FCC', 'This is illegal', "Ne m'écrivez plus", 'Je vais contacter mon avocat', 'No me escribas más'
    ]) assert.equal(_isHostileOptOut(t), true, t);
    for (const t of [
        'We have an issue with our booking page', 'Yes, I pursue new clients every week', 'Interested! Call me tomorrow',
        'la demanda es alta en verano', 'Who is this?', 'How much does it cost?', 'Can you text me the link?'
    ]) assert.equal(_isHostileOptOut(t), false, t);
    assert.equal(_isOptOutKeyword('STOP'), true);
});
