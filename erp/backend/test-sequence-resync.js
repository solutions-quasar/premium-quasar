/**
 * Tests of the sequence resync planner (pure: no Firestore write, nothing sent).
 *   cd erp/backend && node --test --test-force-exit test-sequence-resync.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { planInstanceResync } = require('./sequence-resync-service');

const NOW = new Date('2026-11-30T15:00:00Z');
const seq = {
    name: 'Generic all leads',
    steps: [
        { stepNumber: 1, delayHours: 0.05, channel: 'sms', template: 'FR1 new', template_en: 'EN1 new', variants_en: ['EN1 alt'] },
        { stepNumber: 2, delayHours: 24, channel: 'email', subject: 'S', subject_en: 'S en', template: 'FR2', template_en: 'EN2 new' },
        { stepNumber: 3, delayHours: 48, channel: 'sms', template: 'FR3', template_en: 'EN3 new' }
    ]
};

function inst(overrides = {}) {
    return {
        sequenceName: 'Generic all leads', currentStep: 2, timezone: 'America/Chicago', createdAt: '2026-11-28T15:00:00Z',
        steps: [
            { stepNumber: 1, delayHours: 0.05, channel: 'sms', template: 'FR1 old', template_en: 'EN1 old', status: 'SENT', sentAt: '2026-11-28T15:03:00Z', executedBody: 'EN1 old body' },
            { stepNumber: 2, delayHours: 24, channel: 'email', subject: 'S', subject_en: 'S en', template: 'FR2', template_en: 'EN2 old', status: 'PENDING', scheduledFor: '2026-12-01T15:03:00Z', sentAt: null, error: 'cap' },
            { stepNumber: 3, delayHours: 48, channel: 'sms', template: 'FR3', template_en: 'EN3 old', status: 'SCHEDULED', scheduledFor: '2026-12-02T15:03:00Z', sentAt: null }
        ],
        ...overrides
    };
}

test('sent steps are kept, waiting steps get the new text, due dates stay', () => {
    const p = planInstanceResync(inst(), seq, NOW);
    assert.equal(p.action, 'update');
    const [s1, s2, s3] = p.patch.steps;
    assert.equal(s1.template_en, 'EN1 old');
    assert.equal(s1.executedBody, 'EN1 old body');
    assert.equal(s1.status, 'SENT');
    assert.equal(s2.template_en, 'EN2 new');
    assert.equal(s2.status, 'PENDING');
    assert.equal(s2.scheduledFor, '2026-12-01T15:03:00Z');
    assert.equal(s2.error, 'cap');
    assert.equal(s3.template_en, 'EN3 new');
    assert.equal(s3.scheduledFor, '2026-12-02T15:03:00Z');
    assert.equal(p.dueMoved, false);
    assert.equal(p.patch.totalSteps, 3);
});

test('variants of a waiting step are copied', () => {
    const p = planInstanceResync(inst({ currentStep: 1, steps: inst().steps.map((s, i) => i === 0 ? { ...s, status: 'PENDING', sentAt: null, scheduledFor: '2026-12-01T00:00:00Z' } : s) }), seq, NOW);
    assert.deepEqual(p.patch.steps[0].variants_en, ['EN1 alt']);
    assert.equal(p.patch.steps[0].template_en, 'EN1 new');
});

test('same content: nothing to write', () => {
    const steps = seq.steps.map((d, i) => ({ ...d, status: i ? 'SCHEDULED' : 'PENDING', scheduledFor: '2026-12-01T00:00:00Z', sentAt: null }));
    assert.equal(planInstanceResync(inst({ currentStep: 1, steps }), seq, NOW).action, 'unchanged');
});

test('a step being sent blocks the instance', () => {
    const steps = inst().steps.map((s, i) => i === 1 ? { ...s, status: 'SENDING' } : s);
    assert.equal(planInstanceResync(inst({ steps }), seq, NOW).action, 'skip');
});

test('a changed delay reschedules, never before now', () => {
    const shorter = { ...seq, steps: seq.steps.map((d, i) => i === 1 ? { ...d, delayHours: 1 } : d) };
    const p = planInstanceResync(inst(), shorter, NOW);
    const due = new Date(p.patch.steps[1].scheduledFor).getTime();
    assert.ok(due >= NOW.getTime());
    assert.equal(p.dueMoved, true);
    assert.equal(p.nextDue, p.patch.steps[1].scheduledFor);
});

test('added step appended as SCHEDULED, removed waiting step dropped', () => {
    const more = { ...seq, steps: [...seq.steps, { stepNumber: 4, delayHours: 96, channel: 'sms', template: 'FR4', template_en: 'EN4' }] };
    const p = planInstanceResync(inst(), more, NOW);
    assert.equal(p.patch.totalSteps, 4);
    assert.equal(p.patch.steps[3].status, 'SCHEDULED');
    assert.ok(p.patch.steps[3].scheduledFor);

    const fewer = { ...seq, steps: seq.steps.slice(0, 2) };
    const q = planInstanceResync(inst(), fewer, NOW);
    assert.equal(q.patch.totalSteps, 2);
    assert.equal(q.patch.steps[1].status, 'PENDING');
});

test('removing the current waiting step completes the sequence', () => {
    const one = { ...seq, steps: seq.steps.slice(0, 1) };
    const p = planInstanceResync(inst(), one, NOW);
    assert.equal(p.completed, true);
    assert.equal(p.patch.status, 'COMPLETED');
    assert.equal(p.nextDue, null);
});
