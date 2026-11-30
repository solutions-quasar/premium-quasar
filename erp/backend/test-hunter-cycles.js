/**
 * Tests of the Lead Hunter cycle helpers: rotation (same as the worker) and forecast of the next cycles.
 * No Firestore: only the pure functions are used.
 *   cd erp/backend && node --test --test-force-exit test-hunter-cycles.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const hc = require('./hunter-cycles');

const REGIONS = {
    QC: { name: 'Québec (QC)', country: 'CA', cities: ['Montreal, QC', 'Laval, QC'] },
    ON: { name: 'Ontario (ON)', country: 'CA', cities: ['Toronto, ON'] },
    FL: { name: 'Florida (FL)', country: 'US', cities: ['Tampa, FL', 'Miami, FL'] }
};
const INDUSTRIES = ['Plumber', 'Electrician', 'Dentist'];
const MIN = 60 * 1000;

test('rotation: ticked regions in order, profession changes after a full tour of the cities', () => {
    const cfg = { targetCountry: 'ALL', targetRegions: ['QC', 'FL'], targetIndustry: 'ALL' };
    const t0 = hc.rotationTarget(cfg, 0, REGIONS, INDUSTRIES);
    assert.equal(t0.city, 'Montreal, QC');
    assert.equal(t0.industry, 'Plumber');
    assert.equal(t0.region, 'QC');
    assert.equal(t0.country, 'CA');
    assert.equal(t0.nextRotationIndex, 1);
    const t2 = hc.rotationTarget(cfg, 2, REGIONS, INDUSTRIES);
    assert.equal(t2.city, 'Tampa, FL');
    assert.equal(t2.country, 'US');
    const t4 = hc.rotationTarget(cfg, 4, REGIONS, INDUSTRIES);
    assert.equal(t4.city, 'Montreal, QC');
    assert.equal(t4.industry, 'Electrician');
});

test('rotation: fixed and custom professions, country without ticked regions', () => {
    assert.equal(hc.rotationTarget({ targetIndustry: 'Roofer' }, 7, REGIONS, INDUSTRIES).industry, 'Roofer');
    assert.equal(hc.rotationTarget({ targetIndustry: 'CUSTOM', customIndustry: ' Serrurier ' }, 0, REGIONS, INDUSTRIES).industry, 'Serrurier');
    // CUSTOM left empty: rotation, never a search for "CUSTOM"
    assert.equal(hc.rotationTarget({ targetIndustry: 'CUSTOM', customIndustry: '' }, 0, REGIONS, INDUSTRIES).industry, 'Plumber');
    assert.deepEqual(hc.candidateCities({ targetCountry: 'US' }, REGIONS), ['Tampa, FL', 'Miami, FL']);
});

test('forecast: paused → no upcoming cycle', () => {
    assert.deepEqual(hc.forecastCycles({ config: { isActive: false }, regionsData: REGIONS }), { active: false, cycles: [] });
});

test('forecast: every 15 min → next worker tick after "frequency - 1 min" from the last search', () => {
    const now = Date.parse('2026-11-28T15:05:00Z');
    const cfg = {
        isActive: true, frequencyHours: 0.25, leadsPerBatch: 50, dailyLeadTarget: 0,
        lastRunAt: '2026-11-28T15:03:00Z', targetRegions: ['QC'], rotationIndex: 1
    };
    const f = hc.forecastCycles({ config: cfg, now, regionsData: REGIONS, defaultIndustries: INDUSTRIES, count: 3 });
    // 15:03 + 14 min = 15:17 → tick 15:30 (not 15:15)
    assert.equal(f.cycles[0].at, '2026-11-28T15:30:00.000Z');
    assert.equal(f.cycles[0].estimated, false);
    assert.equal(f.cycles[0].city, 'Laval, QC');
    assert.equal(f.cycles[0].quota, 50);
    // then: end ~15:33 (3 min default) + 14 min → 16:00
    assert.equal(f.cycles[1].at, '2026-11-28T16:00:00.000Z');
    assert.equal(f.cycles[1].estimated, true);
    assert.equal(f.cycles[1].city, 'Montreal, QC');
    assert.equal(f.effectiveIntervalMinutes, 30);
});

test('forecast: overdue cycle runs at the next tick', () => {
    const now = Date.parse('2026-11-28T15:05:00Z');
    const f = hc.forecastCycles({
        config: { isActive: true, frequencyHours: 6, lastRunAt: '2026-11-27T01:00:00Z' },
        now, regionsData: REGIONS, defaultIndustries: INDUSTRIES, count: 1
    });
    assert.equal(f.cycles[0].at, '2026-11-28T15:15:00.000Z');
});

test('forecast: daily target reached → waits for the next New York day', () => {
    const now = Date.parse('2026-11-28T20:05:00Z'); // 15:05 in New York
    const cfg = {
        isActive: true, frequencyHours: 0.25, leadsPerBatch: 50, dailyLeadTarget: 100,
        lastRunAt: '2026-11-28T20:00:00Z', huntDayKey: hc.nyDayKey(now), huntDayCount: 60
    };
    const f = hc.forecastCycles({ config: cfg, now, regionsData: REGIONS, defaultIndustries: INDUSTRIES, count: 2 });
    assert.equal(f.cycles[0].quota, 40); // 100 - 60
    assert.equal(f.cycles[0].waitsForNewDay, false);
    assert.equal(f.cycles[1].waitsForNewDay, true);
    assert.equal(f.cycles[1].at, '2026-11-29T05:00:00.000Z'); // midnight in New York (EST)
    assert.equal(f.cycles[1].quota, 50);
    assert.equal(f.huntedToday, 60);
});

test('forecast: average searches per cycle advance the rotation', () => {
    const now = Date.parse('2026-11-28T15:05:00Z');
    const history = [
        { trigger: 'scheduled', status: 'success', startedAt: '2026-11-28T14:30:00Z', durationMs: 5 * MIN, searches: [{}, {}] }
    ];
    const cfg = { isActive: true, frequencyHours: 1, lastRunAt: '2026-11-28T14:35:00Z', targetRegions: ['QC', 'ON', 'FL'], rotationIndex: 0 };
    const f = hc.forecastCycles({ config: cfg, now, history, regionsData: REGIONS, defaultIndustries: INDUSTRIES, count: 2 });
    assert.equal(f.cycles[0].city, 'Montreal, QC');
    assert.equal(f.cycles[1].city, 'Toronto, ON'); // 2 searches a cycle: Laval skipped as first target
});

test('normalizeCycle: a cycle still running after the function limit is shown as an error', () => {
    const now = Date.parse('2026-11-28T15:30:00Z');
    const stale = hc.normalizeCycle({ status: 'running', startedAt: '2026-11-28T15:00:00Z' }, now);
    assert.equal(stale.status, 'error');
    assert.ok(stale.error);
    const live = hc.normalizeCycle({ status: 'running', startedAt: '2026-11-28T15:25:00Z' }, now);
    assert.equal(live.status, 'running');
});

test('summarizeSearches: totals and distinct targets', () => {
    const s = hc.summarizeSearches([
        { city: 'Tampa, FL', industry: 'Plumber', region: 'FL', country: 'US', found: 20, qualified: 6, duplicates: 2, added: 4 },
        { city: 'Miami, FL', industry: 'Plumber', region: 'FL', country: 'US', found: 18, qualified: 3, duplicates: 0, added: 3 }
    ]);
    assert.deepEqual([s.found, s.qualified, s.duplicates, s.added], [38, 9, 2, 7]);
    assert.deepEqual(s.cities, ['Tampa, FL', 'Miami, FL']);
    assert.deepEqual(s.industries, ['Plumber']);
});
