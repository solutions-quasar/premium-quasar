/**
 * Marketing › what the module spends, and the caps that stop it.
 *   marketing_settings/main  { monthlyBudgetUsd, dailyBudgetUsd, bannedWords[] }
 *   marketing_usage/{YYYY-MM-DD} and /{YYYY-MM}  { usd, calls, images, voices }   (days in Moncton time)
 * Every AI call goes: assertBudget(db) → call → record(db, usd, kind). Over a cap, assertBudget throws (status 402).
 * Prices: OpenAI tokens from demos/cost.js PRICE (gpt-5.5); gpt-image-1 at medium quality per image.
 */
const { PRICE } = require('../demos/cost');

const num = (v, fb) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : fb);
const IMAGE_PRICE = {
    square: num(process.env.MARKETING_PRICE_IMAGE_SQUARE, 0.042),
    other: num(process.env.MARKETING_PRICE_IMAGE_OTHER, 0.063)
};
// Placeholders until Benjamin sets his own caps in ERP › Marketing › Coûts.
const DEFAULTS = { monthlyBudgetUsd: 25, dailyBudgetUsd: 3, bannedWords: [] };
const TZ = 'America/Moncton';
const r4 = (x) => Math.round(x * 10000) / 10000;

/** Cost in USD of one Responses API result (tokens; reasoning is billed as output). */
function responseCost(r) {
    const u = r?.usage || {};
    const input = u.input_tokens || 0, cached = u.input_tokens_details?.cached_tokens || 0, output = u.output_tokens || 0;
    return r4((input - cached) * PRICE.in + cached * PRICE.cached + output * PRICE.out);
}
function imageCost(format) { return format === 'square' || !format ? IMAGE_PRICE.square : IMAGE_PRICE.other; }

function dayKey(d = new Date()) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
const monthKey = (d = new Date()) => dayKey(d).slice(0, 7);

function cleanSettings(s = {}) {
    const cap = (v, fb) => Math.min(10000, Math.max(0, num(v, fb)));
    return {
        monthlyBudgetUsd: cap(s.monthlyBudgetUsd, DEFAULTS.monthlyBudgetUsd),
        dailyBudgetUsd: cap(s.dailyBudgetUsd, DEFAULTS.dailyBudgetUsd),
        bannedWords: (Array.isArray(s.bannedWords) ? s.bannedWords : String(s.bannedWords || '').split(/[\n,]+/))
            .map(w => String(w).trim().slice(0, 60)).filter(Boolean).slice(0, 200)
    };
}

/** null when one more call is allowed, otherwise the reason (in French, shown to Benjamin). */
function overCap({ day = 0, month = 0 } = {}, settings = DEFAULTS) {
    const s = cleanSettings(settings);
    const $ = (v) => `${(Math.round(v * 100) / 100).toString().replace('.', ',')} $`;
    if (month >= s.monthlyBudgetUsd) return `Plafond du mois atteint (${$(month)} sur ${$(s.monthlyBudgetUsd)}). Montez-le dans l'onglet Coûts pour continuer.`;
    if (day >= s.dailyBudgetUsd) return `Plafond du jour atteint (${$(day)} sur ${$(s.dailyBudgetUsd)}). Reprise demain, ou montez-le dans l'onglet Coûts.`;
    return null;
}

async function getSettings(db) {
    const snap = await db.collection('marketing_settings').doc('main').get();
    return cleanSettings(snap.exists ? snap.data() : {});
}
async function saveSettings(db, body) {
    const s = cleanSettings(body);
    await db.collection('marketing_settings').doc('main').set(s, { merge: true });
    return s;
}

/** Totals of today and this month, and the last `days` days (oldest first). */
async function getUsage(db, { days = 31, now = new Date() } = {}) {
    const col = db.collection('marketing_usage');
    const keys = [];
    for (let i = days - 1; i >= 0; i--) keys.push(dayKey(new Date(now.getTime() - i * 86400000)));
    const refs = [...keys.map(k => col.doc(k)), col.doc(monthKey(now))];
    const snaps = await db.getAll(...refs);
    const data = snaps.map(s => (s.exists ? s.data() : {}));
    const month = data.pop();
    const list = keys.map((date, i) => ({ date, usd: r4(data[i].usd || 0), calls: data[i].calls || 0, images: data[i].images || 0, voices: data[i].voices || 0 }));
    return { day: list[list.length - 1].usd, month: r4(month.usd || 0), monthCalls: month.calls || 0, monthImages: month.images || 0, monthVoices: month.voices || 0, days: list };
}

async function assertBudget(db) {
    const [usage, settings] = await Promise.all([getUsage(db, { days: 1 }), getSettings(db)]);
    const why = overCap(usage, settings);
    if (why) throw Object.assign(new Error(why), { status: 402 });
    return settings;
}

async function record(db, usd, kind = 'call', admin) {
    const inc = admin.firestore.FieldValue.increment;
    // kind: 'call' (assistant), 'image' (AI image) or 'voice' (one scene of voice-over, voice.js)
    const add = { usd: inc(usd || 0), calls: inc(kind === 'call' ? 1 : 0), images: inc(kind === 'image' ? 1 : 0), voices: inc(kind === 'voice' ? 1 : 0), updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    const col = db.collection('marketing_usage');
    await Promise.all([col.doc(dayKey()).set(add, { merge: true }), col.doc(monthKey()).set(add, { merge: true })]);
}

module.exports = { responseCost, imageCost, overCap, cleanSettings, dayKey, monthKey, getSettings, saveSettings, getUsage, assertBudget, record, DEFAULTS };
