// Automated booking of demo sites: free slots (demo/booking.js) and the booked time in the confirmation email.
// Run: node --test --test-force-exit erp/backend/test-demo-booking.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '../../demo/booking.js')).href);

test('booking is off unless enabled is true', async () => {
    const { bookingConfig } = await load();
    assert.strictEqual(bookingConfig({}), null);
    assert.strictEqual(bookingConfig({ booking: { enabled: false } }), null);
    assert.strictEqual(bookingConfig({ booking: { enabled: 'yes' } }), null);
    assert.ok(bookingConfig({ booking: { enabled: true } }));
});

test('settings are cleaned', async () => {
    const { bookingConfig } = await load();
    const c = bookingConfig({ booking: { enabled: true, days: [1, 1, 9, '3'], start: '25:00', end: '08:00', duration: 5, horizon: 999, notice: -4 } });
    assert.deepStrictEqual(c.days, [1, 3]);
    assert.strictEqual(c.start, 9 * 60);
    assert.ok(c.end > c.start);
    assert.strictEqual(c.duration, 15);
    assert.strictEqual(c.horizon, 60);
    assert.strictEqual(c.notice, 0);
});

test('free slots follow open days, hours, notice and holds', async () => {
    const { bookingConfig, freeSlots } = await load();
    const cfg = bookingConfig({ booking: { enabled: true, days: [1, 2, 3, 4, 5], start: '09:00', end: '12:00', duration: 60, horizon: 6, notice: 1 } });
    const now = new Date(2026, 11, 4, 9, 30);                   // Friday 9:30
    const taken = new Set(['2026-12-07T10:00']);
    const g = freeSlots(cfg, now, taken);
    // Friday: 9:00 past, 10:00 inside the 1 h notice → only 11:00; weekend skipped; Monday 10:00 held
    assert.deepStrictEqual(g[0].slots, ['2026-12-04T11:00']);
    assert.strictEqual(g[1].day.getDay(), 1);
    assert.deepStrictEqual(g[1].slots, ['2026-12-07T09:00', '2026-12-07T11:00']);
    assert.ok(g.every(x => x.day.getDay() !== 0 && x.day.getDay() !== 6));
    // Last slot must end by closing time
    assert.ok(g.every(x => x.slots.every(k => k.slice(11) <= '11:00')));
});

test('a day with no free slot is left out', async () => {
    const { bookingConfig, freeSlots } = await load();
    const cfg = bookingConfig({ booking: { enabled: true, days: [5], start: '09:00', end: '10:00', duration: 60, horizon: 0, notice: 0 } });
    assert.deepStrictEqual(freeSlots(cfg, new Date(2026, 11, 4, 8, 0), new Set(['2026-12-04T09:00'])), []);
});

test('slot keys round-trip', async () => {
    const { slotKey, slotDate, SLOT_RE } = await load();
    const k = slotKey(new Date(2026, 0, 5, 7, 5));
    assert.strictEqual(k, '2026-01-05T07:05');
    assert.ok(SLOT_RE.test(k));
    assert.strictEqual(slotKey(slotDate(k)), k);
    assert.strictEqual(slotDate('nope'), null);
});

test('email states the booked time as written, in the lead language', () => {
    const { slotText } = require('./demos/mockup-email');
    assert.match(slotText('2026-12-07T14:30', 'fr'), /lundi 7 décembre 2026 à 14 h 30/);
    assert.match(slotText('2026-12-07T14:30', 'en'), /Monday, December 7, 2026 at 2:30\sPM/);
    assert.strictEqual(slotText('', 'fr'), '');
    assert.strictEqual(slotText('2026-12-07 14:30', 'fr'), '');
});
