/** Google Business Profile (Places API): the lead's own listing, by place id else by a search that must match. */
const axios = require('axios');
const { norm, nameKey, phone10, sameSite, urlKind } = require('./util');
const F = ['id', 'displayName', 'rating', 'userRatingCount', 'websiteUri', 'formattedAddress', 'nationalPhoneNumber', 'googleMapsUri', 'businessStatus', 'primaryTypeDisplayName', 'regularOpeningHours', 'addressComponents'];

function shape(p) {
    const comp = (t) => (p.addressComponents || []).find(c => (c.types || []).includes(t));
    return {
        id: p.id, name: p.displayName?.text || '', rating: p.rating ?? null, reviews: p.userRatingCount ?? 0, website: p.websiteUri || '', address: p.formattedAddress || '',
        phone: p.nationalPhoneNumber || '', mapsUrl: p.googleMapsUri || '', status: p.businessStatus || '', type: p.primaryTypeDisplayName?.text || '', hours: !!p.regularOpeningHours,
        city: comp('locality')?.longText || comp('postal_town')?.longText || '', region: comp('administrative_area_level_1')?.longText || '', country: comp('country')?.longText || '', cc: (comp('country')?.shortText || '').toLowerCase()
    };
}
const matches = (p, lead) => !!((lead.website && p.website && sameSite(p.website, lead.website))
    || (phone10(lead.phone) && phone10(p.phone) === phone10(lead.phone))
    || (norm(lead.business_name) && norm(lead.city) && norm(p.name) === norm(lead.business_name) && norm(p.address).includes(norm(lead.city))));

async function listing(lead, key) {
    if (!key) return null;
    const headers = { 'X-Goog-Api-Key': key, Referer: 'https://solutionsquasar.ca/' };
    if (lead.place_id) {
        try {
            const r = await axios.get(`https://places.googleapis.com/v1/places/${encodeURIComponent(lead.place_id)}?languageCode=en`, { headers: { ...headers, 'X-Goog-FieldMask': F.join(',') }, timeout: 12000 });
            return shape(r.data);
        } catch (e) { if (![400, 404].includes(e.response?.status)) throw new Error(e.response?.data?.error?.message || e.message); } // an old id: search
    }
    const r = await axios.post('https://places.googleapis.com/v1/places:searchText', { textQuery: [lead.business_name, lead.address || lead.city].filter(Boolean).join(' '), maxResultCount: 5, languageCode: 'en' }, { headers: { ...headers, 'X-Goog-FieldMask': F.map(f => `places.${f}`).join(',') }, timeout: 12000 });
    return (r.data?.places || []).map(shape).find(p => matches(p, lead)) || null;
}
/** Every listing of this business in its city (same website, phone or name). A lead often points to an old duplicate. */
async function allListings(lead, place, key, siteUrl = '') {
    const headers = { 'X-Goog-Api-Key': key, Referer: 'https://solutionsquasar.ca/', 'X-Goog-FieldMask': F.map(f => `places.${f}`).join(',') };
    const city = place?.city || String(lead.city || '').split(',')[0], name = lead.business_name || place?.name || '';
    const r = await axios.post('https://places.googleapis.com/v1/places:searchText', { textQuery: `${name} ${city}`, maxResultCount: 10, languageCode: 'en' }, { headers, timeout: 12000 });
    const found = (r.data?.places || []).map(shape).filter(p => sameBusiness(p, { lead, place, siteUrl, city }));
    if (place && !found.some(p => p.id === place.id)) found.push(place);
    return found;
}
function sameBusiness(p, { lead, place, siteUrl, city }) {
    if (place && p.id === place.id) return true;
    const site = siteUrl || (urlKind(lead.website).kind === 'site' ? lead.website : '');
    const inCity = !!city && norm(p.address).includes(norm(city)), near = inCity || !city || (place?.region && p.region === place.region);
    const phone = phone10(lead.phone || place?.phone);
    return near && !!((site && p.website && sameSite(p.website, site)) || (phone && phone10(p.phone) === phone) || (inCity && nameKey(p.name) && nameKey(p.name) === nameKey(lead.business_name || place?.name)));
}
/** The listing customers see: open, linked to the website, then the most reviewed. */
function mainListing(found, siteUrl = '', first = null) {
    // The lead's own listing already shows the website: never replaced by another branch
    if (first && siteUrl && first.website && sameSite(first.website, siteUrl)) return first;
    const w = (p) => (p.status === 'CLOSED_PERMANENTLY' ? -1e9 : 0) + (siteUrl && p.website && sameSite(p.website, siteUrl) ? 1e6 : p.website ? 1e5 : 0) + (p.reviews || 0);
    return [...found].sort((a, b) => w(b) - w(a))[0] || null;
}
module.exports = { listing, matches, allListings, sameBusiness, mainListing };
