/**
 * Online presence of a demo's business ("today" in the presentation video). Manual only: called when the team
 * asks for a video, never in batch.
 *
 * Reuses the prospection tools: the audit of a matching lead (same domain) when it exists, else the same functions
 * run live (lead-audit-service: crawlWebsite + fetchPageSpeedMetrics) + Google Places (rating, reviews).
 * Result cached on the demo (`presence`, 30 days).
 */
const axios = require('axios');
const { db } = require('../firebase-admin');

const MAX_AGE = 30 * 864e5;
const hostOf = (u) => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase(); } catch (_) { return ''; } };
const BOOKING = /calendly|acuityscheduling|squareup\.com\/appointments|booksy|fresha|gorendezvous|janeapp|setmore|simplybook|vagaro|mindbodyonline|book online|book now|book an appointment|prendre rendez-vous en ligne|réserver en ligne|reservez en ligne|online booking|schedule online/i;

async function googleKey() {
    const h = await db.collection('settings').doc('hunter_autopilot_config').get();
    return (h.exists && h.data().apiKey) || process.env.GOOGLE_PLACES_API_KEY || '';
}

// Audited lead with the same website domain (prospection already did the work)
async function findLead(host) {
    if (!host) return null;
    for (const col of ['leads', 'crm_leads']) {
        const snap = await db.collection(col).select('website', 'website_url', 'pagespeed', 'crawl_signals', 'google_rating', 'rating', 'google_reviews_count', 'userRatingCount', 'audit_date', 'pain_signals', 'directory_platform', 'has_directory_only').get();
        const doc = snap.docs.find(d => [d.get('website'), d.get('website_url')].some(w => w && hostOf(w) === host));
        if (doc) return { id: doc.id, col, ...doc.data() };
    }
    return null;
}

async function places(d, key) {
    if (!key || !d.clinicName) return null;
    const host = hostOf(d.websiteUrl || '');
    const find = async (textQuery) => {
        const r = await axios.post('https://places.googleapis.com/v1/places:searchText', { textQuery, maxResultCount: 3 }, {
            headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.displayName,places.rating,places.userRatingCount,places.websiteUri,places.formattedAddress', Referer: 'https://solutionsquasar.ca/' },
            timeout: 10000
        });
        const list = r.data?.places || [];
        // Prefer the listing that links to the business's own website
        return list.find(p => host && hostOf(p.websiteUri || '') === host) || (list.length === 1 ? list[0] : null);
    };
    try {
        const city = String(d.address || '').split(',').slice(-2).join(',').trim();
        // Long marketing names often miss: also try the first words of the name and the domain name
        const short = d.clinicName.split(/\s+/).slice(0, 4).join(' ');
        const queries = [d.address && `${d.clinicName} ${d.address}`, city && `${d.clinicName} ${city}`, d.clinicName, short !== d.clinicName && short, host && host.split('.')[0]].filter(Boolean);
        let p = null;
        for (const q of queries) { p = await find(q); if (p) break; }
        return p ? { name: p.displayName?.text || '', rating: p.rating || 0, reviews: p.userRatingCount || 0, hasWebsite: !!p.websiteUri, address: p.formattedAddress || '' } : null;
    } catch (e) { console.warn('[Presence] Places:', e.response?.data?.error?.message || e.message); return null; }
}

// PageSpeed can take 20–40 s on heavy sites: second try with a longer timeout (manual, one-off call)
async function pageSpeedSlow(url, key) {
    if (!url || !key) return null;
    try {
        const r = await axios.get(`https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&key=${key}&strategy=mobile&category=performance`, { headers: { Referer: 'https://solutionsquasar.ca/' }, timeout: 60000 });
        const lh = r.data?.lighthouseResult;
        if (!lh?.categories?.performance) return null;
        return { score: Math.round((lh.categories.performance.score || 0) * 100), lcp: lh.audits?.['largest-contentful-paint']?.displayValue || null, fcp: lh.audits?.['first-contentful-paint']?.displayValue || null };
    } catch (e) { console.warn('[Presence] PageSpeed:', e.response?.data?.error?.message || e.message); return null; }
}

async function getPresence(demoId, { refresh = false } = {}) {
    const ref = db.collection('demos').doc(String(demoId));
    const snap = await ref.get();
    if (!snap.exists) throw Object.assign(new Error('Démo introuvable.'), { status: 404 });
    const d = snap.data();
    if (!refresh && d.presence?.at && Date.now() - Date.parse(d.presence.at) < MAX_AGE) return d.presence;

    const audit = require('../lead-audit-service');
    const url = d.websiteUrl || '';
    const host = hostOf(url);
    const key = await googleKey();
    const lead = await findLead(host).catch(() => null);

    // Live crawl always (screens + booking detection need the current page); PageSpeed reused from the lead when recent
    const leadPs = lead?.pagespeed && lead.audit_date && Date.now() - Date.parse(lead.audit_date) < 90 * 864e5 ? lead.pagespeed : null;
    const [crawl, ps, g] = await Promise.all([
        url ? audit.crawlWebsite(url) : Promise.resolve({ reachable: false, reason: 'NO_URL' }),
        leadPs ? Promise.resolve(null) : (url ? audit.fetchPageSpeedMetrics(url) : Promise.resolve(null)),
        places(d, key)
    ]);
    const slow = !leadPs && !ps && url ? await pageSpeedSlow(crawl.finalUrl || url, key) : null;
    const pagespeed = leadPs ? { score: leadPs.score, lcp: leadPs.lcp, fcp: leadPs.fcp } : ps ? { score: ps.score, lcp: ps.lcp, fcp: ps.fcp } : slow;
    const html = crawl.rawHtml || '';
    const presence = {
        at: new Date().toISOString(),
        source: lead ? `lead:${lead.col}/${lead.id}` : 'live',
        website: url ? {
            url: crawl.finalUrl || url,
            reachable: !!crawl.reachable,
            mobileFriendly: !!crawl.hasViewport,
            https: !!crawl.isHttps,
            copyrightYear: crawl.copyrightYear || null,
            chat: !!crawl.hasChatWidget,
            onlineBooking: BOOKING.test(html),
            directoryPlatform: crawl.isDirectoryProfile ? crawl.directoryPlatform || 'directory' : null,
            socials: crawl.socialLinks || {}
        } : null,
        pagespeed,
        google: g || (lead ? { rating: lead.google_rating || lead.rating || 0, reviews: lead.google_reviews_count || lead.userRatingCount || 0 } : null)
    };
    await ref.set({ presence }, { merge: true });
    return presence;
}

module.exports = { getPresence, _hostOf: hostOf };
