/**
 * Tests of the reply classifier (no Firestore, no OpenAI call: the client is mocked).
 *   cd erp/backend && node --test --test-force-exit test-reply-intent.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const ri = require('./reply-intent');

const conv = (...pairs) => pairs.map(([role, content]) => ({ role, content }));
const mockClient = (answer, calls = []) => ({
    chat: { completions: { create: async (req) => { calls.push(req); return { choices: [{ message: { content: JSON.stringify(answer) } }] }; } } }
});

test('réponses automatiques et réactions : AUTO_REPLY sans appel IA', async () => {
    const calls = [];
    const client = mockClient({ intent: 'INTERESTED', confidence: 1, reason: 'x' }, calls);
    for (const reply of [
        '[Auto Reply] Thanks for texting Southern Comfort Heating & Air. If you do don’t receive a reply in 10 minutes please call us.',
        'Hi ! Thank you for contacting Nirvana Wellness Centre. We have received your message - one of our team members will contact you shortly.',
        'Loved “Hi there, you guys are still open for business? Thx”',
        '👍 to “ Last note, I\'ll leave you to it! ”'
    ]) {
        const r = await ri.classifyReply({ messages: conv(['assistant', 'Hi, Ben here'], ['user', reply]), client });
        assert.equal(r.intent, 'AUTO_REPLY', reply);
        assert.equal(r.source, 'rules');
    }
    assert.equal(calls.length, 0);
});

test('un vrai message après une réaction passe par l’IA', async () => {
    const calls = [];
    const client = mockClient({ intent: 'INTERESTED', confidence: 0.9, reason: 'Demande une démo.' }, calls);
    const r = await ri.classifyReply({ messages: conv(['assistant', 'Last note'], ['user', '👍 to “Last note”'], ['user', 'Do you have booking software as well?']), client });
    assert.equal(r.intent, 'INTERESTED');
    assert.equal(r.source, 'ai');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].temperature, 0);
    assert.equal(calls[0].response_format.type, 'json_schema');
    assert.match(calls[0].messages[1].content, /PROSPECT: Do you have booking software/);
    assert.doesNotMatch(calls[0].messages[1].content, /\[STOP\]/);
});

test('réponse IA invalide ou erreur : NEUTRAL, donc à qualifier', async () => {
    const bad = await ri.classifyReply({ messages: conv(['user', 'Hello']), client: mockClient({ intent: 'WHATEVER', confidence: 2, reason: '' }) });
    assert.equal(bad.intent, 'NEUTRAL');
    assert.equal(bad.confidence, 1);
    const failing = { chat: { completions: { create: async () => { throw new Error('boom'); } } } };
    const err = await ri.classifyReply({ messages: conv(['user', 'Hello']), client: failing });
    assert.equal(err.intent, 'NEUTRAL');
    assert.equal(err.source, 'fallback');
    assert.equal(ri.statusForIntent(err, 'CONTACTED'), 'REPLIED');
});

test('statut du pipeline selon l’intention', () => {
    const s = (intent, cur, confidence = 0.9) => ri.statusForIntent({ intent, confidence }, cur);
    assert.equal(s('INTERESTED', 'CONTACTED'), 'INTERESTED');
    assert.equal(s('QUESTION', 'CONTACTED'), 'REPLIED');
    assert.equal(s('NEUTRAL', 'NEW'), 'REPLIED');
    assert.equal(s('NOT_INTERESTED', 'CONTACTED'), 'REJECTED');
    assert.equal(s('AUTO_REPLY', 'CONTACTED'), null);
    // never lowered
    assert.equal(s('NEUTRAL', 'INTERESTED'), null);
    assert.equal(s('NEUTRAL', 'MEETING_SCHEDULED'), null);
    assert.equal(s('INTERESTED', 'CLIENT'), null);
    assert.equal(s('NOT_INTERESTED', 'INTERESTED'), null, 'un refus après intérêt est laissé à Ben');
    // REPLIED moves up only
    assert.equal(s('INTERESTED', 'REPLIED'), 'INTERESTED');
    assert.equal(s('NEUTRAL', 'REPLIED'), null);
    // low confidence → to qualify
    assert.equal(s('INTERESTED', 'CONTACTED', 0.4), 'REPLIED');
    assert.equal(s('NOT_INTERESTED', 'CONTACTED', 0.4), 'REPLIED');
});

test('champs enregistrés sur le lead', () => {
    const f = ri.intentFields({ intent: 'QUESTION', confidence: 0.7, reason: 'Demande qui écrit.', source: 'ai' }, '2026-11-28T00:00:00.000Z');
    assert.deepEqual(f, { replyIntent: 'QUESTION', replyIntentConfidence: 0.7, replyIntentReason: 'Demande qui écrit.', replyIntentSource: 'ai', replyIntentAt: '2026-11-28T00:00:00.000Z' });
});
