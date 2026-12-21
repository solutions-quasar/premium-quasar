// Beauty / wellness detection (demos/beauty.js) and the online-booking default of their demos.
// Run: node --test --test-force-exit erp/backend/test-demo-beauty.js
const test = require('node:test');
const assert = require('node:assert');
const { isBeautyWellness, beautyMatch, applyBookingDefault } = require('./demos/beauty');

test('beauty / wellness businesses are detected', () => {
    for (const lead of [
        { business_name: 'Mesa Med Spa' },
        { business_name: 'Jade Aesthetics' },
        { business_name: 'Glow Lash Studio' },
        { business_name: 'Serenity Day Spa' },
        { business_name: 'Northside Beauty Clinic' },
        { business_name: 'The Refined Co.', discovered_query: 'Med Spa in Mesa, AZ' },
        { business_name: 'Studio Nova', category: 'Esthetics' },
        { business_name: 'Polished', industry: 'Nail salon' },
        { business_name: 'Arch & Co', category: 'Brow bar' },
        { business_name: 'Hands of Healing', category: 'Massage therapy' },
        { business_name: 'Clinique Belle Peau', industry: 'Esthétique' },
        { business_name: 'Studio K', types: ['beauty_salon', 'point_of_interest'] },
        { business_name: 'Revive', types: ['spa', 'establishment'] },
        { clinicName: 'Bloom Wellness & IV Therapy' }
    ]) assert.ok(isBeautyWellness(lead), JSON.stringify(lead));
});

test('look-alikes are left out', () => {
    for (const lead of [
        { business_name: 'Joe’s Plumbing', category: 'Plumber' },
        { business_name: 'Mesa Auto Spa', category: 'Car wash' },
        { business_name: 'Shine Auto Spa', types: ['spa'] },
        { business_name: 'Sparkle Car Spa' },
        { business_name: 'Desert Hot Tub & Spa', category: 'Hot tub store' },
        { business_name: 'Pool & Spa Depot', types: ['spa', 'store'] },
        { business_name: 'Spa Covers Plus' },
        { business_name: 'Pampered Paws Pet Spa' },
        { business_name: 'Grand Resort & Spa', types: ['lodging', 'spa'] },
        { business_name: 'Aesthetic Dental Studio' },
        { business_name: 'Sally Beauty Supply' },
        { business_name: 'Spanish Tile Co' },
        { business_name: 'Brown Roofing', discovered_query: 'Roofer in Spa City, AZ' },
        { business_name: 'Flash Electric' },
        {}, null
    ]) assert.ok(!isBeautyWellness(lead), JSON.stringify(lead));
});

test('the hunter query counts without its city', () => {
    assert.ok(beautyMatch({ business_name: 'Acme', discovered_query: 'Lash extensions in Tempe, AZ' }));
    assert.strictEqual(beautyMatch({ business_name: 'Acme', discovered_query: 'Plumber in Hot Springs, AR' }), null);
});

test('a new beauty demo gets online booking turned on', () => {
    const demo = { clinicName: 'Jade Aesthetics', industry: 'Medical aesthetics' };
    assert.ok(applyBookingDefault(demo, { business_name: 'Jade Aesthetics LLC' }));
    assert.strictEqual(demo.booking.enabled, true);
    assert.ok(demo.booking.days.length >= 5 && demo.booking.start && demo.booking.end);
});

test('detection from the lead alone (demo copied from a master without industry words)', () => {
    const demo = { clinicName: 'The Refined Co.' };
    assert.ok(applyBookingDefault(demo, { business_name: 'The Refined Co.', types: ['skin_care_clinic'] }));
    assert.strictEqual(demo.booking.enabled, true);
});

test('booking set by hand is kept, other industries are untouched', () => {
    const off = { clinicName: 'Serenity Day Spa', booking: { enabled: false, days: [1] } };
    assert.strictEqual(applyBookingDefault(off, { business_name: 'Serenity Day Spa' }), null);
    assert.deepStrictEqual(off.booking, { enabled: false, days: [1] });

    const on = { clinicName: 'Serenity Day Spa', booking: { enabled: true, start: '07:00' } };
    applyBookingDefault(on);
    assert.strictEqual(on.booking.start, '07:00');

    const plumber = { clinicName: 'Joe’s Plumbing', industry: 'plumber' };
    assert.strictEqual(applyBookingDefault(plumber, { category: 'Plumber' }), null);
    assert.strictEqual(plumber.booking, undefined);
});

test('the default passes the demo site’s booking check', async () => {
    const path = require('node:path');
    const { pathToFileURL } = require('node:url');
    const { bookingConfig } = await import(pathToFileURL(path.join(__dirname, '../../demo/booking.js')).href);
    const demo = { clinicName: 'Mesa Med Spa' };
    applyBookingDefault(demo);
    const cfg = bookingConfig(demo);
    assert.ok(cfg);
    assert.deepStrictEqual(cfg.days, [1, 2, 3, 4, 5, 6]);
});
