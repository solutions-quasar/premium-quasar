/**
 * US National Do Not Call Registry gate for every SMS to a US number.
 *
 * Data: the FTC registry files (telemarketing.donotcall.gov), loaded per area code with
 *   node scripts/import-dnc.js <file> [--date YYYY-MM-DD]
 * Storage (cheap: one small doc per NPA-NXX exchange, not one doc per number):
 *   dnc_area_codes/{npa}      { npa, registryDate, importedAt, count, exchanges[], source }
 *   dnc_registry/{npa}{nxx}   { npa, nxx, bits: Bytes(1250) }  bit n set = line number n registered
 *
 * Rules (US texting never pauses, Ben's choice 2026-12-07):
 *   - a number found in a loaded area code's registry is never texted;
 *   - area code not loaded, registry older than 31 days (the FTC requires a fresh copy every 31 days)
 *     or unreadable: the SMS goes out; `node scripts/import-dnc.js missing` lists what to load;
 *   - exemptions: Quasar staff phones (admin alert phone, sellers), a booked meeting reminder,
 *     and someone who texted us FIRST, last within 90 days (an inquiry; a reply to our cold text is not one).
 * Canadian and toll-free numbers are not covered by the US registry and pass through.
 */
const { normalizePhone, isCanadianDestination } = require('./telnyx-service');

const FRESH_DAYS = 31;
const INQUIRY_DAYS = 90;
const BUCKET_BYTES = 1250; // 10 000 line numbers per exchange, 1 bit each
const CACHE_MS = 10 * 60 * 1000;
const TOLL_FREE = new Set(['800', '833', '844', '855', '866', '877', '888']);
const EXEMPT_REASONS = new Set(['staff', 'booked_meeting']);

let dbRef = null;
const getDb = () => dbRef || (dbRef = require('./firebase-admin').db);
const metaCache = new Map();
const bucketCache = new Map();

/** Area code of a US geographic number (+1), or null when the US registry does not apply. */
function usAreaCode(phone) {
    const e164 = normalizePhone(phone);
    if (!/^\+1\d{10}$/.test(e164 || '')) return null;
    const npa = e164.slice(2, 5);
    if (TOLL_FREE.has(npa)) return null;
    if (isCanadianDestination(e164, {})) return null;
    return npa;
}

function cached(map, key, load) {
    const hit = map.get(key);
    if (hit && Date.now() - hit.ts < CACHE_MS) return Promise.resolve(hit.value);
    return load().then(value => { map.set(key, { value, ts: Date.now() }); return value; });
}

const getAreaCodeMeta = (npa) => cached(metaCache, npa, async () => {
    const snap = await getDb().collection('dnc_area_codes').doc(npa).get();
    return snap.exists ? snap.data() : null;
});

const getBucket = (npanxx) => cached(bucketCache, npanxx, async () => {
    const snap = await getDb().collection('dnc_registry').doc(npanxx).get();
    if (!snap.exists) return null;
    const bits = snap.data().bits;
    return bits ? Buffer.from(typeof bits.toUint8Array === 'function' ? bits.toUint8Array() : bits) : null;
});

const hasBit = (buf, line) => Boolean(buf && buf[line >> 3] & (1 << (line & 7)));

function ageDays(isoDate, now = Date.now()) {
    const t = Date.parse(isoDate || '');
    return Number.isFinite(t) ? (now - t) / 86400000 : Infinity;
}

/**
 * Registry status of one phone.
 * @returns {{ applies: boolean, allowed: boolean, reason: string, npa?: string, registryDate?: string }}
 *   reason: not_us | clear | registered | registry_missing | registry_stale | registry_error
 */
async function checkPhone(phone, { now = Date.now() } = {}) {
    const npa = usAreaCode(phone);
    if (!npa) return { applies: false, allowed: true, reason: 'not_us' };
    try {
        const meta = await getAreaCodeMeta(npa);
        // Ben's choice (2026-12-07): US texting never pauses. An area code without data is texted (logged).
        if (!meta) return { applies: true, allowed: true, reason: 'registry_missing', npa };
        const digits = normalizePhone(phone).slice(2);
        const bucket = await getBucket(digits.slice(0, 6));
        const registered = hasBit(bucket, Number(digits.slice(6)));
        if (registered) return { applies: true, allowed: false, reason: 'registered', npa, registryDate: meta.registryDate };
        // Older than 31 days: still blocks the numbers it knows, the others are texted (reload it)
        const stale = ageDays(meta.registryDate, now) > FRESH_DAYS;
        return { applies: true, allowed: true, reason: stale ? 'registry_stale' : 'clear', npa, registryDate: meta.registryDate };
    } catch (e) {
        console.warn(`[DNC] Registry read failed for ${npa}: ${e.message}. SMS allowed.`);
        return { applies: true, allowed: true, reason: 'registry_error', npa };
    }
}

/**
 * The person wrote to us FIRST (before any text from Quasar) and last wrote in the last 90 days: an inquiry,
 * answering them is allowed. A reply to our cold text is NOT an inquiry (e.g. a "stop / I'll sue" reply).
 * The thread keeps only its last 50 messages: a full thread cannot prove who started it, so no exemption.
 */
function isInquiryThread(conv, { now = Date.now() } = {}) {
    const msgs = (conv && conv.messages) || [];
    if (!msgs.length || msgs.length >= 50 || conv.optedOut === true) return false;
    const fromThem = (m) => m.role === 'user' || m.author === 'user';
    if (!fromThem(msgs[0])) return false;
    const lastIn = [...msgs].reverse().find(fromThem);
    return ageDays(lastIn && lastIn.timestamp, now) <= INQUIRY_DAYS;
}

async function textedUsFirst(phone, { now = Date.now() } = {}) {
    const e164 = normalizePhone(phone);
    if (!e164) return false;
    try {
        const snap = await getDb().collection('conversations').doc(`sms_${e164.replace('+', '')}`).get();
        return snap.exists && isInquiryThread(snap.data(), { now });
    } catch (_) {
        return false;
    }
}

/** Quasar's own phones (admin alert phone): never prospects. */
async function isStaffPhone(phone) {
    const e164 = normalizePhone(phone);
    const own = [process.env.ADMIN_PHONE];
    try {
        const cfg = await getDb().collection('settings').doc('sms_sequence_config').get();
        if (cfg.exists) own.push(cfg.data().adminAlertPhone);
    } catch (_) { }
    own.push('+15062337006'); // default admin alert phone (sms-sequence-service DEFAULT_SETTINGS)
    return own.filter(Boolean).map(normalizePhone).includes(e164);
}

const REASON_TEXT = {
    registered: (c) => `inscrit au registre américain Do Not Call (indicatif ${c.npa})`,
    registry_missing: (c) => `registre Do Not Call non chargé pour l'indicatif ${c.npa} (node scripts/import-dnc.js)`,
    registry_stale: (c) => `registre Do Not Call de l'indicatif ${c.npa} périmé (${c.registryDate}, max ${FRESH_DAYS} jours)`,
    registry_error: (c) => `registre Do Not Call illisible pour l'indicatif ${c.npa}`
};

/**
 * Decides whether an SMS may go to this phone. Never throws.
 * @param {string} phone
 * @param {{ exempt?: 'staff'|'booked_meeting' }} opts
 * @returns {Promise<{ allowed: boolean, reason: string, label?: string, npa?: string }>}
 */
async function canText(phone, { exempt = null, now = Date.now() } = {}) {
    if (!usAreaCode(phone)) return { allowed: true, reason: 'not_us' };
    if (exempt && EXEMPT_REASONS.has(exempt)) return { allowed: true, reason: `exempt_${exempt}` };
    const check = await checkPhone(phone, { now });
    if (check.allowed) return check;
    if (await isStaffPhone(phone)) return { allowed: true, reason: 'exempt_staff', npa: check.npa };
    if (await textedUsFirst(phone, { now })) return { allowed: true, reason: 'exempt_inquiry', npa: check.npa };
    return { ...check, label: REASON_TEXT[check.reason](check) };
}

/** Throws (code DNC_BLOCKED) when canText refuses. */
async function assertCanText(phone, opts = {}) {
    const res = await canText(phone, opts);
    if (!res.allowed) {
        // Wording must not look like a carrier opt-out (see isUnsubscribedError in sms-sequence-service)
        const err = new Error(`Envoi SMS bloqué : ${normalizePhone(phone)} : ${res.label}.`);
        err.code = 'DNC_BLOCKED';
        err.dncReason = res.reason;
        throw err;
    }
    return res;
}

// ---------- Import (FTC files) ----------

/** 10-digit US number from one registry file line ("2125551234", "212,5551234", "212-555-1234"…), or null. */
function parseLine(line) {
    const digits = String(line).replace(/\D/g, '');
    const ten = digits.length === 11 && digits[0] === '1' ? digits.slice(1) : digits;
    return /^[2-9]\d{2}[2-9]\d{6}$/.test(ten) ? ten : null;
}

/** Packs registry numbers into per-exchange bitsets: Map npa -> Map nxx -> Buffer. */
function buildBuckets(numbers) {
    const byNpa = new Map();
    let count = 0;
    for (const ten of numbers) {
        const npa = ten.slice(0, 3), nxx = ten.slice(3, 6), line = Number(ten.slice(6));
        if (!byNpa.has(npa)) byNpa.set(npa, new Map());
        const ex = byNpa.get(npa);
        if (!ex.has(nxx)) ex.set(nxx, Buffer.alloc(BUCKET_BYTES));
        const buf = ex.get(nxx);
        if (!hasBit(buf, line)) { buf[line >> 3] |= (1 << (line & 7)); count++; }
    }
    return { byNpa, count };
}

/**
 * Writes one area code's full registry (replaces the previous load). Meta is written last,
 * so an interrupted import never marks the area code as fresh.
 */
async function saveAreaCode(npa, exchanges, { registryDate, source = null } = {}) {
    const db = getDb();
    const prev = await db.collection('dnc_area_codes').doc(npa).get();
    const prevExchanges = prev.exists ? (prev.data().exchanges || []) : [];
    let batch = db.batch(), ops = 0, count = 0;
    const flush = async () => { if (ops) { await batch.commit(); batch = db.batch(); ops = 0; } };
    for (const [nxx, buf] of exchanges) {
        for (const b of buf) count += popcount(b);
        batch.set(db.collection('dnc_registry').doc(npa + nxx), { npa, nxx, bits: buf }); // a Buffer is stored as Firestore Bytes
        if (++ops >= 400) await flush();
    }
    for (const nxx of prevExchanges) {
        if (!exchanges.has(nxx)) { batch.delete(db.collection('dnc_registry').doc(npa + nxx)); if (++ops >= 400) await flush(); }
    }
    await flush();
    const meta = { npa, registryDate, importedAt: new Date().toISOString(), count, exchanges: [...exchanges.keys()].sort(), source };
    await db.collection('dnc_area_codes').doc(npa).set(meta);
    metaCache.delete(npa);
    for (const k of [...bucketCache.keys()]) if (k.startsWith(npa)) bucketCache.delete(k);
    return { npa, count, exchanges: exchanges.size };
}

function popcount(b) { let n = 0; while (b) { n += b & 1; b >>= 1; } return n; }

/** Loaded area codes with their freshness, for the ERP / CLI. */
async function status({ now = Date.now() } = {}) {
    const snap = await getDb().collection('dnc_area_codes').get();
    return snap.docs.map(d => {
        const m = d.data();
        const age = ageDays(m.registryDate, now);
        return { npa: d.id, registryDate: m.registryDate, importedAt: m.importedAt, count: m.count, ageDays: Math.floor(age), fresh: age <= FRESH_DAYS };
    }).sort((a, b) => a.npa.localeCompare(b.npa));
}

module.exports = {
    FRESH_DAYS,
    INQUIRY_DAYS,
    usAreaCode,
    checkPhone,
    canText,
    assertCanText,
    textedUsFirst,
    isInquiryThread,
    parseLine,
    buildBuckets,
    saveAreaCode,
    status,
    _setDb(db) { dbRef = db; metaCache.clear(); bucketCache.clear(); }
};
