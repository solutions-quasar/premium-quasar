/**
 * Finds businesses for one client campaign with Google Places (Text Search), then qualifies them in small batches.
 * Writes ONLY to campaigns/{cid}/prospects — never to Quasar's `leads`.
 *
 *   hunt(cid)     one search "industry in city" (rotation over the campaign's lists) → raw prospects (state 'new')
 *   enrich(cid)   qualifies up to N 'new' prospects (website scan, email, score)
 */
const crypto = require('crypto');
const axios = require('axios');
const { db } = require('../firebase-admin');
const store = require('./store');
const { qualify } = require('./qualify');

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
const FIELDS = 'places.id,places.displayName,places.formattedAddress,places.addressComponents,places.rating,places.userRatingCount,places.websiteUri,places.nationalPhoneNumber,places.internationalPhoneNumber,places.primaryTypeDisplayName,places.businessStatus,nextPageToken';

// Same key and order as the Lead Hunter: the key saved in its settings first, then the env key
async function placesKey() {
    const s = await db.collection('settings').doc('hunter_autopilot_config').get().catch(() => null);
    const saved = String(s?.data()?.apiKey || '').trim();
    return saved.length >= 10 ? saved : (process.env.GOOGLE_PLACES_API_KEY || '');
}

const pidOf = (placeId) => 'p' + crypto.createHash('sha1').update(String(placeId)).digest('hex').slice(0, 15);
const comp = (place, type) => (place.addressComponents || []).find(c => (c.types || []).includes(type));

/** One search cycle. Returns { query, found, added, skipped }. */
async function hunt(cid, { http = axios, maxPlaces } = {}) {
    const c = await store.load(cid);
    const { cities, industries } = c.targeting;
    if (!cities.length || !industries.length) throw store.err('Ajoutez au moins une ville et un secteur à la campagne.');
    const key = await placesKey();
    if (!key) throw store.err('Clé Google Places manquante (GOOGLE_PLACES_API_KEY ou réglages du Lead Hunter).');

    const rot = c.hunter.rotationIndex || 0;
    const city = cities[rot % cities.length];
    const industry = industries[Math.floor(rot / cities.length) % industries.length];
    const query = `${industry} in ${city}`;
    const limit = maxPlaces || c.hunter.placesPerRun || 20;

    let found = 0, added = 0, skipped = 0, pageToken = null;
    for (let page = 0; page < 3 && added < limit; page++) {
        const { data } = await http.post(ENDPOINT, { textQuery: query, pageSize: 20, ...(pageToken ? { pageToken } : {}), regionCode: c.targeting.country === 'CA' ? 'CA' : 'US' }, {
            headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS, Referer: process.env.ERP_PUBLIC_URL || 'https://solutionsquasar.ca/' }, timeout: 15000
        });
        const places = data.places || [];
        found += places.length;
        for (const pl of places) {
            if (added >= limit) break;
            if (pl.businessStatus && pl.businessStatus !== 'OPERATIONAL') { skipped++; continue; }
            const pid = pidOf(pl.id);
            const pref = store.prospects(cid).doc(pid);
            const reviews = pl.userRatingCount || 0;
            const website = pl.websiteUri || '';
            // Cheap filters before anything is written
            if (c.targeting.requireWebsite && !website) { skipped++; continue; }
            if (c.targeting.minReviews && reviews < c.targeting.minReviews) { skipped++; continue; }
            if (c.targeting.maxReviews && reviews > c.targeting.maxReviews) { skipped++; continue; }
            try {
                await pref.create({
                    placeId: pl.id, company: store.str(pl.displayName?.text, 160), industry, query, city: comp(pl, 'locality')?.longText || city.split(',')[0],
                    region: comp(pl, 'administrative_area_level_1')?.shortText || '', address: store.str(pl.formattedAddress, 240),
                    phone: pl.nationalPhoneNumber || pl.internationalPhoneNumber || '', website, rating: pl.rating || null, reviews,
                    category: pl.primaryTypeDisplayName?.text || '', state: 'new', score: null, signals: [], email: '', emails: [], firstName: '',
                    step: 0, nextActionAt: null, threadId: null, messages: [], createdAt: store.nowIso(), updatedAt: store.nowIso()
                });
                added++;
            } catch (e) {
                if (e.code === 6 || /already exists/i.test(e.message)) skipped++; // found by an earlier search
                else throw e;
            }
        }
        pageToken = data.nextPageToken;
        if (!pageToken) break;
    }

    const summary = { query, found, added, skipped, at: store.nowIso() };
    await store.ref(cid).set({
        hunter: { ...c.hunter, rotationIndex: (rot + 1) % Math.max(1, cities.length * industries.length), lastRunAt: summary.at, lastRunSummary: summary },
        stats: { found: store.inc(added) }, updatedAt: store.nowIso()
    }, { merge: true });
    await store.logEvent(cid, 'hunt', summary);
    return summary;
}

/** Qualifies up to `max` new prospects (website visits run 3 at a time). */
async function enrich(cid, { max = 6, deadline = Date.now() + 40000, fetcher } = {}) {
    const c = await store.load(cid);
    const snap = await store.prospects(cid).where('state', '==', 'new').limit(max).get();
    const docs = snap.docs;
    const counts = { qualified: 0, disqualified: 0, noEmail: 0 };
    for (let i = 0; i < docs.length && Date.now() < deadline; i += 3) {
        await Promise.all(docs.slice(i, i + 3).map(async (d) => {
            const p = d.data();
            const r = await qualify(p, c.qualification, c.targeting, fetcher ? { fetcher } : {});
            let state = r.state;
            if (state === 'qualified' && await store.isSuppressed(cid, r.email)) state = 'disqualified';
            // auto mode: qualified prospects go straight to the sending queue
            if (state === 'qualified' && c.outreach.mode === 'auto') state = 'approved';
            await d.ref.set({
                state, score: r.score, signals: r.signals, email: r.email, emails: r.emails, firstName: r.firstName,
                siteText: r.siteText, reason: r.reason || '', qualifiedAt: store.nowIso(), updatedAt: store.nowIso(),
                ...(state === 'approved' ? { nextActionAt: store.nowIso(), approvedAt: store.nowIso(), approvedBy: 'auto' } : {})
            }, { merge: true });
            if (state === 'qualified' || state === 'approved') counts.qualified++;
            else if (state === 'no_email') counts.noEmail++;
            else counts.disqualified++;
        }));
    }
    if (docs.length) {
        await store.ref(cid).set({ stats: { qualified: store.inc(counts.qualified), disqualified: store.inc(counts.disqualified), noEmail: store.inc(counts.noEmail) } }, { merge: true });
    }
    return { processed: docs.length, ...counts };
}

/** Prospects waiting to be emailed (qualified or approved, not yet started). */
async function poolSize(cid) {
    const [a, b] = await Promise.all([
        store.prospects(cid).where('state', '==', 'qualified').limit(500).get(),
        store.prospects(cid).where('state', '==', 'approved').limit(500).get()
    ]);
    return a.size + b.size;
}

module.exports = { hunt, enrich, poolSize, pidOf };
