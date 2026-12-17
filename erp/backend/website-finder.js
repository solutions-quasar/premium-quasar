// Finds a lead's official website on Google Maps (Places API "searchText"), from its name and city.
// The place found must carry the same business name (or the same phone number); a directory page is not a website.
const { detectDirectoryPlatform } = require('./directory-detector');

const STOP = new Set(['inc', 'ltee', 'ltd', 'llc', 'corp', 'co', 'cie', 'et', 'and', 'the', 'les', 'le', 'la', 'de', 'des', 'du', 'fils', 'sons', 'enr', 'ulc', 'limitee', 'limited', 'company', 'compagnie']);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = (s) => norm(s).split(' ').filter(t => t.length > 1 && !STOP.has(t));
const digits = (s) => String(s || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');

/** Share of the lead's name words found in the place's name (0..1). */
function nameMatch(leadName, placeName) {
    const a = tokens(leadName), b = new Set(tokens(placeName));
    if (!a.length || !b.size) return 0;
    return a.filter(t => b.has(t)).length / a.length;
}

/** Picks the place that is this business (same phone, or most of the name), or null. */
function pickPlace(places, { businessName, phone }) {
    const ph = digits(phone);
    let best = null;
    for (const p of places || []) {
        const name = p.displayName?.text || '';
        const samePhone = ph.length === 10 && [p.nationalPhoneNumber, p.internationalPhoneNumber].some(x => digits(x) === ph);
        const score = samePhone ? 1.5 : nameMatch(businessName, name);
        if (score >= 0.6 && (!best || score > best.score)) best = { ...p, score, samePhone };
    }
    return best;
}

async function findWebsite({ businessName, city = '', provinceState = '', phone = '', apiKey }) {
    if (!String(businessName || '').trim()) return { success: false, reason: 'Nom d\'entreprise manquant' };
    if (!apiKey) return { success: false, reason: 'Clé Google Places manquante' };
    const textQuery = [businessName, city, provinceState].filter(Boolean).join(' ');
    const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'places.displayName,places.websiteUri,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber',
            'Referer': process.env.ERP_PUBLIC_URL || 'https://solutionsquasar.ca/'
        },
        body: JSON.stringify({ textQuery, maxResultCount: 5 })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return { success: false, reason: data.error?.message || `Google Places HTTP ${r.status}` };
    const place = pickPlace(data.places, { businessName, phone });
    if (!place) return { success: true, found: false };
    const website = place.websiteUri || '';
    const dir = website ? detectDirectoryPlatform(website) : { isDirectory: false };
    return {
        success: true,
        found: Boolean(website) && !dir.isDirectory,
        website: website && !dir.isDirectory ? website : '',
        directory: dir.isDirectory ? website : '',
        placeName: place.displayName?.text || '',
        address: place.formattedAddress || '',
        phone: place.nationalPhoneNumber || place.internationalPhoneNumber || '',
        samePhone: place.samePhone
    };
}

module.exports = { findWebsite, pickPlace, nameMatch };
