// Lead Hunter cycles: one Firestore document per cycle (hunter_cycles), and the forecast of the next cycles
// from the Auto-Pilot settings. The pure functions (rotation, forecast) are shared with lead-hunter-service.js
// so the forecast always picks the city / profession the worker will really search.

const COLLECTION = 'hunter_cycles';
const TICK_MS = 15 * 60 * 1000;          // leadHunterWorker: "every 15 minutes"
const STALE_RUNNING_MS = 12 * 60 * 1000; // function timeout is 9 min: a cycle still "running" after this was cut off
const DEFAULT_CYCLE_MS = 3 * 60 * 1000;

const getDb = () => require('./firebase-admin').db;

// --- Rotation (same rules as runAutonomousHunt) ---

/** Cities the rotation goes through, for the given settings (ticked regions, else region, else country). */
function candidateCities(config = {}, regionsData = {}, { customCountry, customRegion } = {}) {
    const cities = [];
    const targetCountry = customCountry || config.targetCountry || 'CA';
    const targetRegion = customRegion || config.targetRegion || 'ALL';
    const ticked = !customRegion && Array.isArray(config.targetRegions)
        ? config.targetRegions.filter(r => regionsData[r])
        : [];

    if (ticked.length) {
        ticked.forEach(r => cities.push(...regionsData[r].cities));
    } else if (targetRegion && targetRegion !== 'ALL' && regionsData[targetRegion]) {
        cities.push(...regionsData[targetRegion].cities);
    } else if (targetCountry === 'CA' || targetCountry === 'US') {
        Object.values(regionsData).filter(r => r.country === targetCountry).forEach(r => cities.push(...r.cities));
    } else {
        Object.values(regionsData).forEach(r => cities.push(...r.cities));
    }
    return cities.length ? cities : ['Montreal, QC', 'Toronto, ON', 'Moncton, NB', 'Vancouver, BC', 'Tampa, FL', 'Miami, FL'];
}

/** Fixed profession of the settings, or null when the rotation goes through all of them. */
function fixedIndustry(config = {}) {
    if (config.targetIndustry === 'CUSTOM' && config.customIndustry && config.customIndustry.trim()) return config.customIndustry.trim();
    if (config.targetIndustry && config.targetIndustry !== 'ALL' && config.targetIndustry !== 'CUSTOM') return config.targetIndustry;
    return null;
}

function regionOfCity(city, regionsData = {}) {
    for (const [code, r] of Object.entries(regionsData)) {
        if (r.cities.includes(city)) return { code, name: r.name, country: r.country };
    }
    return null;
}

/** City, profession, region and country of the search made with rotation index `rot`. */
function rotationTarget(config = {}, rot = 0, regionsData = {}, defaultIndustries = [], opts = {}) {
    const cities = candidateCities(config, regionsData, opts);
    const r = Math.max(0, Number(rot) || 0);
    const city = opts.customCity || cities[r % cities.length];
    let industry = opts.customIndustry || fixedIndustry(config);
    const rotatingIndustry = !industry;
    if (!industry) {
        const list = Array.isArray(config.targetIndustries) && config.targetIndustries.length ? config.targetIndustries : defaultIndustries;
        industry = list.length ? list[Math.floor(r / cities.length) % list.length] : '';
    }
    const region = regionOfCity(city, regionsData);
    return {
        city,
        industry,
        rotatingIndustry,
        region: region?.code || null,
        regionName: region?.name || null,
        country: region?.country || null,
        nextRotationIndex: (r + 1) % (cities.length * 50),
        rotationSize: cities.length
    };
}

// --- Time helpers (the daily target follows the New York day, like runScheduledTick) ---

const nyDayKey = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(ms));

function nextNyMidnight(ms) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(new Date(ms)).map(p => [p.type, p.value]));
    const sinceMidnight = ((Number(parts.hour) % 24) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000;
    return ms - sinceMidnight - (ms % 1000) + 24 * 3600 * 1000;
}

const nextTick = (ms) => Math.ceil(ms / TICK_MS) * TICK_MS;

// --- Cycle documents ---

/** A cycle still marked running long after the function limit was cut off (timeout, crash). */
function normalizeCycle(cycle, now = Date.now()) {
    if (!cycle) return cycle;
    if (cycle.status === 'running' && now - Date.parse(cycle.startedAt || 0) > STALE_RUNNING_MS) {
        return { ...cycle, status: 'error', error: cycle.error || 'Cycle interrompu (délai de la fonction dépassé ou arrêt imprévu).', stale: true };
    }
    return cycle;
}

/** Totals of a cycle from its searches. */
function summarizeSearches(searches = []) {
    const sum = (k) => searches.reduce((n, s) => n + (Number(s[k]) || 0), 0);
    const uniq = (k) => [...new Set(searches.map(s => s[k]).filter(Boolean))];
    return {
        found: sum('found'),
        qualified: sum('qualified'),
        duplicates: sum('duplicates'),
        added: sum('added'),
        cities: uniq('city'),
        industries: uniq('industry'),
        regions: uniq('region'),
        countries: uniq('country')
    };
}

async function startCycle(data = {}) {
    try {
        const ref = await getDb().collection(COLLECTION).add({
            trigger: 'scheduled',
            ...data,
            status: 'running',
            startedAt: new Date().toISOString(),
            searches: [],
            found: 0, qualified: 0, duplicates: 0, added: 0
        });
        return ref.id;
    } catch (e) {
        console.warn('[HunterCycles] start:', e.message);
        return null; // never blocks the hunt
    }
}

async function updateCycle(id, patch = {}) {
    if (!id) return;
    try {
        const p = { ...patch };
        if (Array.isArray(p.searches)) Object.assign(p, summarizeSearches(p.searches));
        await getDb().collection(COLLECTION).doc(id).set(p, { merge: true });
    } catch (e) {
        console.warn('[HunterCycles] update:', e.message);
    }
}

async function finishCycle(id, { startedMs, searches = [], error = null, ...rest } = {}) {
    const endedMs = Date.now();
    await updateCycle(id, {
        ...rest,
        searches,
        status: error ? 'error' : 'success',
        error: error || null,
        endedAt: new Date(endedMs).toISOString(),
        durationMs: startedMs ? endedMs - startedMs : null
    });
}

async function listCycles(limit = 30) {
    const n = Math.min(50, Math.max(1, parseInt(limit, 10) || 30));
    const snap = await getDb().collection(COLLECTION).orderBy('startedAt', 'desc').limit(n).get();
    const now = Date.now();
    return snap.docs.map(d => normalizeCycle({ id: d.id, ...d.data() }, now));
}

// --- Forecast ---

/**
 * Next scheduled cycles, from the settings: the worker ticks every 15 min and starts a cycle when
 * `frequency - 1 min` has passed since the end of the last search (lastRunAt), and the day's count is under
 * the daily target. The first one is exact; later ones assume each cycle fills its quota and makes the
 * usual number of searches (from the history), so their time and target are estimates.
 */
function forecastCycles({ config = {}, now = Date.now(), history = [], running = null, count = 6, regionsData = {}, defaultIndustries = [] } = {}) {
    if (!config.isActive) return { active: false, cycles: [] };

    const freqMs = Math.max(0.25, Number(config.frequencyHours) || 6) * 3600 * 1000;
    const perCycle = Math.max(1, parseInt(config.leadsPerBatch, 10) || 10);
    const dailyTarget = Math.max(0, parseInt(config.dailyLeadTarget, 10) || 0);

    const done = history.filter(c => c.trigger !== 'manual' && c.status !== 'running' && c.durationMs);
    const searchMs = done.map(c => (c.searchEndedAt ? Date.parse(c.searchEndedAt) - Date.parse(c.startedAt) : c.durationMs)).filter(ms => ms > 0);
    const avgSearchMs = searchMs.length ? searchMs.reduce((a, b) => a + b, 0) / searchMs.length : DEFAULT_CYCLE_MS;
    const searchCounts = done.map(c => (c.searches || []).length).filter(Boolean);
    const avgSearches = searchCounts.length ? Math.max(1, Math.round(searchCounts.reduce((a, b) => a + b, 0) / searchCounts.length)) : 1;

    let lastEnd = config.lastRunAt ? Date.parse(config.lastRunAt) : 0;
    if (running) lastEnd = Math.max(lastEnd, Date.parse(running.startedAt) + avgSearchMs);

    let day = nyDayKey(now);
    let dayCount = config.huntDayKey === day ? Number(config.huntDayCount) || 0 : 0;
    let rot = Number(config.rotationIndex) || 0;
    const out = [];

    for (let i = 0; i < count; i++) {
        let at = nextTick(Math.max(now + 1000, lastEnd + freqMs - 60 * 1000));
        let waitsForNewDay = false;
        if (dailyTarget) {
            if (nyDayKey(at) !== day) { day = nyDayKey(at); dayCount = 0; }
            if (dayCount >= dailyTarget) {
                at = nextTick(nextNyMidnight(at));
                day = nyDayKey(at);
                dayCount = 0;
                waitsForNewDay = true;
            }
        }
        const quota = dailyTarget ? Math.min(perCycle, dailyTarget - dayCount) : perCycle;
        const target = rotationTarget(config, rot, regionsData, defaultIndustries);
        out.push({
            at: new Date(at).toISOString(),
            quota,
            estimated: i > 0 || Boolean(running),
            waitsForNewDay,
            city: target.city,
            industry: target.industry,
            region: target.region,
            regionName: target.regionName,
            country: target.country
        });
        dayCount += quota;
        for (let s = 0; s < avgSearches; s++) rot = rotationTarget(config, rot, regionsData, defaultIndustries).nextRotationIndex;
        lastEnd = at + avgSearchMs;
    }

    return {
        active: true,
        cycles: out,
        tickMinutes: TICK_MS / 60000,
        frequencyMinutes: freqMs / 60000,
        // Real spacing: the next tick after `frequency - 1 min` from the end of the last search
        effectiveIntervalMinutes: Math.ceil((freqMs - 60 * 1000 + avgSearchMs) / TICK_MS) * TICK_MS / 60000,
        perCycle,
        dailyTarget,
        huntedToday: config.huntDayKey === nyDayKey(now) ? Number(config.huntDayCount) || 0 : 0,
        avgSearchesPerCycle: avgSearches
    };
}

module.exports = {
    COLLECTION,
    candidateCities,
    fixedIndustry,
    regionOfCity,
    rotationTarget,
    nextNyMidnight,
    nyDayKey,
    normalizeCycle,
    summarizeSearches,
    startCycle,
    updateCycle,
    finishCycle,
    listCycles,
    forecastCycles
};
