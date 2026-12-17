// Presentation video: the "booking" scene exists only when the demo's booking module is on.
// No real OpenAI call (a fake client answers). Run: node --test --test-force-exit erp/backend/test-demo-video-booking.js
const test = require('node:test');
const assert = require('node:assert/strict');

// Fake OpenAI: records the instructions, answers with the next queued script
const asked = [], answers = [];
require.cache[require.resolve('openai')] = { exports: class { constructor() { this.responses = { create: async (o) => { asked.push(o); return { output_text: JSON.stringify(answers.shift()) }; } }; } } };
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || 'test';
const vs = require('./demos/video-script');

const base = (extra = []) => ({
    title: 'T', todayFacts: [], chatQuestion: 'q', callQuestion: 'c', customerWord: 'client',
    scenes: [
        { id: 'site', beats: [{ cue: 'none', text: 'Now the same client, on the new site we built for you.' }, { cue: 'action', text: 'One button: Book now, which brings you more bookings.' }] },
        ...extra,
        { id: 'erp', beats: [{ cue: 'pipeline', text: 'Every request lands here.' }, { cue: 'inbox', text: 'And the conversation is here.' }] }
    ]
});
const demo = (booking) => ({ clinicName: 'Timeless Beauty', heroCta: 'Book now', slug: 'tb', ...(booking ? { booking } : {}) });

test('booking on: the model is told, the scene comes right after the site, the calendar is shown in the ERP', async () => {
    answers.push(base([{ id: 'booking', beats: [{ cue: 'none', text: 'Your real free times, right in the form.' }, { cue: 'slot', text: 'She taps a time, on your page.' }] }]));
    const s = await vs.writeScript(demo({ enabled: true, days: [1, 2, 3], start: '10:00', end: '18:00' }), null, { format: 'vertical' });
    assert.match(asked.at(-1).instructions, /BOOKING IS ON/);
    assert.match(asked.at(-1).input[0].content[0].text, /"hours":"Mon, Tue, Wed 10:00–18:00"/);
    assert.deepEqual(s.scenes.map(x => x.id), ['site', 'booking', 'erp']);
    assert.deepEqual(s.scenes[1].beats.map(b => b.cue), ['none', 'slot']);
    assert.deepEqual(s.scenes[2].beats.map(b => b.cue), ['pipeline', 'calendar', 'inbox']);
});

test('booking on but forgotten by the model: added anyway', async () => {
    answers.push(base());
    const s = await vs.writeScript(demo({ enabled: true }), null, { format: 'horizontal' });
    const bk = s.scenes.find(x => x.id === 'booking');
    assert.ok(bk);
    assert.ok(bk.beats.some(b => b.cue === 'slot'));
    assert.equal(s.scenes.findIndex(x => x.id === 'booking'), s.scenes.findIndex(x => x.id === 'site') + 1);
});

test('booking off: no booking scene, no calendar beat, even if the model writes one', async () => {
    answers.push(base([{ id: 'booking', beats: [{ cue: 'slot', text: 'x' }] }]));
    const s = await vs.writeScript(demo({ enabled: false }), null, { format: 'vertical' });
    assert.match(asked.at(-1).instructions, /BOOKING IS OFF/);
    assert.ok(!s.scenes.some(x => x.id === 'booking'));
    assert.ok(!s.scenes.find(x => x.id === 'erp').beats.some(b => b.cue === 'calendar'));
});

test('render plan: the booking scene is planned only when the module is on', () => {
    const { _scenePlan, FORMATS } = require('./demos/video-render');
    const script = { scenes: [], todayFacts: [], customerWord: 'client' };
    assert.equal(typeof _scenePlan({ ...demo({ enabled: true }) }, script, null, FORMATS.vertical).booking?.act, 'function');
    assert.equal(_scenePlan(demo(null), script, null, FORMATS.vertical).booking, undefined);
    assert.equal(_scenePlan(demo({ enabled: false }), script, null, FORMATS.vertical).booking, undefined);
});
