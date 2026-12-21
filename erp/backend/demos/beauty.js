/**
 * Beauty / wellness businesses (spa, med spa, aesthetics, esthetics, nail / lash / brow, massage, salon…):
 * their customers book appointments, so their demo gets online booking turned on by default.
 *
 * Detection reads what we already know: category / industry, Google types, the hunter's discovered_query
 * ("Med Spa in Mesa, AZ") and the business name. Hot tub dealers, car washes ("Auto Spa"), pet spas, hotels
 * with a spa, dentists and beauty-supply stores are left out.
 *
 * The default only fills a demo whose booking was never set: an explicit choice (booking.enabled true or false,
 * saved from the ERP) is kept.
 */

// Google Places types of beauty / wellness businesses (legacy and new API names)
const TYPES = new Set(['beauty_salon', 'spa', 'day_spa', 'hair_salon', 'hair_care', 'nail_salon', 'massage', 'massage_spa',
    'skin_care_clinic', 'wellness_center', 'tanning_studio', 'barber_shop', 'beautician', 'makeup_artist', 'sauna', 'body_art_service']);
// Types that win over "spa": the place is something else
const NOT_TYPES = new Set(['car_wash', 'car_repair', 'car_dealer', 'pet_store', 'veterinary_care', 'pet_care', 'dentist',
    'dental_clinic', 'lodging', 'hotel', 'resort_hotel', 'swimming_pool', 'home_goods_store', 'hardware_store', 'furniture_store']);

const WORDS = new RegExp([
    'med(ical)?[ -]?spas?', 'day[ -]?spas?', '\\bspas?\\b', '\\bspa-', 'a?esth[ée]ti(c|cs|que|ques|cian|cienne?|sme|ca)\\b',
    'beauty', 'beaut[ée]', 'belleza', 'est[ée]tica', '\\bsalons?\\b', '\\bbarber', '\\bnails?\\b', '\\bongles?\\b', 'manicur', 'pedicur',
    '\\blash(es)?\\b', '\\bcils\\b', '\\bpesta[ñn]as\\b', '\\bbrows?\\b', '\\bsourcils?\\b', 'microblad', '\\bwax(ing)?\\b', '\\b[ée]pilation',
    'laser hair', 'massage', 'massoth[ée]rap', 'masaje', 'skin ?care', 'soins? de la peau', 'facials?\\b', 'injectables?', 'botox', 'filler',
    'wellness', 'mieux-[êe]tre', 'bien-[êe]tre', 'iv (therapy|hydration|drip)', 'cosm[ée]ti(c|que)', 'tanning', 'threading', 'permanent make-?up',
    'dermaplan', 'microneedl', 'hydrafacial', 'body contour', 'coolsculpt', 'rejuvenation'
].join('|'), 'i');

// A "spa" or "beauty" word that is not a beauty business
const NOT_WORDS = new RegExp([
    'hot ?tubs?', 'jacuzzi', 'whirlpool', 'swim ?spa', 'pools?\\b', 'piscine', 'spas? (dealer|store|covers?|parts|repair|service|supply|sales)',
    '\\b(auto|car|truck|vehicle|motor)s?\\b', 'detailing', 'car ?wash', 'lave-auto',
    '\\b(pet|dog|cat|canine|feline|paws?)s?\\b', 'grooming', 'toilettage', 'beauty supply', 'dental', 'dentist', 'dentaire', 'orthodont',
    '\\bhotels?\\b', '\\bresorts?\\b', '\\binn\\b', '\\blodge\\b', 'nail gun', 'roofing'
].join('|'), 'i');

const str = (v) => (Array.isArray(v) ? v.join(' ') : String(v ?? '')).trim();
// "Med Spa in Mesa, AZ" → "Med Spa": a city name must not decide
const queryWhat = (q) => str(q).replace(/\s+(in|near|à|en|dans)\s+.*$/i, '');
const typesOf = (x) => [x.types, x.google_types, x.googleTypes, x.place_types].flat().filter(Boolean).map(t => String(t).toLowerCase());

/**
 * Is this lead (or demo) a beauty / wellness business? Returns the reason ("google type spa", "Med Spa"…) or null.
 * Works on a lead (category, industry, types, discovered_query, business_name, company) and on a demo (industry, clinicName).
 */
function beautyMatch(x) {
    if (!x || typeof x !== 'object') return null;
    const texts = [x.category, x.industry, queryWhat(x.discovered_query), x.business_name, x.company, x.clinicName].map(str).filter(Boolean);
    const all = texts.join(' | ');
    const types = typesOf(x);
    if (NOT_WORDS.test(all) || types.some(t => NOT_TYPES.has(t))) return null;
    const t = types.find(t => TYPES.has(t));
    if (t) return `google type ${t}`;
    for (const s of texts) { const m = s.match(WORDS); if (m) return m[0]; }
    return null;
}
const isBeautyWellness = (x) => !!beautyMatch(x);

// Spas work Saturdays and into the evening
const BEAUTY_BOOKING = { enabled: true, days: [1, 2, 3, 4, 5, 6], start: '09:00', end: '18:00', duration: 60, horizon: 14, notice: 2 };

/**
 * Turns online booking on in a new demo of a beauty / wellness business. Booking already set (enabled true or false)
 * is left as is. Changes the demo in place and returns the reason when booking was turned on, else null.
 */
function applyBookingDefault(demo, ...sources) {
    if (!demo || typeof demo !== 'object') return null;
    if (typeof demo.booking?.enabled === 'boolean') return null;
    const why = [...sources, demo].map(beautyMatch).find(Boolean);
    if (!why) return null;
    demo.booking = { ...BEAUTY_BOOKING, ...(demo.booking || {}), enabled: true, auto: 'beauty' };
    return why;
}

module.exports = { beautyMatch, isBeautyWellness, applyBookingDefault, BEAUTY_BOOKING };
