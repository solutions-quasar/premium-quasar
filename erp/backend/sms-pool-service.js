/**
 * Solutions Quasar Inc. — SMS Number Pool, Auto-Ramp Warm-up, Sticky Sender,
 * Carrier Quota Guardrail (T-Mobile 10DLC), Message Variants & GSM-7 Hygiene.
 */

const { db, admin } = require('./firebase-admin');

// Default US Telnyx 10DLC Pool (7 active local numbers on "Quasar ERP SMS")
const DEFAULT_US_TELNYX_PHONES = [
    { number: '+18327436292', label: 'Houston, TX', state: 'TX', active: true, warmedUp: true, warmupStartDate: '2026-10-15', dailyCap: 200 },
    { number: '+18132276801', label: 'Tampa, FL', state: 'FL', active: true, warmedUp: false, warmupStartDate: '2026-11-27', dailyCap: 200 },
    { number: '+14043801845', label: 'Atlanta, GA', state: 'GA', active: true, warmedUp: false, warmupStartDate: '2026-11-27', dailyCap: 200 },
    { number: '+17048333011', label: 'Charlotte, NC', state: 'NC', active: true, warmedUp: false, warmupStartDate: '2026-11-27', dailyCap: 200 },
    { number: '+14808960734', label: 'Phoenix, AZ', state: 'AZ', active: true, warmedUp: false, warmupStartDate: '2026-11-27', dailyCap: 200 },
    { number: '+16158458470', label: 'Nashville, TN', state: 'TN', active: true, warmedUp: false, warmupStartDate: '2026-11-27', dailyCap: 200 },
    { number: '+14127298004', label: 'Pittsburgh, PA', state: 'PA', active: true, warmedUp: false, warmupStartDate: '2026-11-27', dailyCap: 200 }
];

const DEFAULT_CA_TWILIO_PHONES = [
    { number: '+18193002831', label: 'Québec / Canada (Principal)', state: 'QC', active: true, warmedUp: true, warmupStartDate: '2026-10-15', dailyCap: 250 }
];

const DEFAULT_POOL_SETTINGS = {
    usTelnyxPhones: DEFAULT_US_TELNYX_PHONES,
    caTwilioPhones: DEFAULT_CA_TWILIO_PHONES,
    usGlobalDailyCap: 1000,   // Safe target (half of T-Mobile 2000 tier, covers ~10 clients/month)
    tmobileDailyCap: 1500,    // Hard safety cap strictly for T-Mobile carrier segments (resets midnight PT)
    caGlobalDailyCap: 500
};

// Standard GSM-7 character set
const GSM7_RE = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
const GSM7_EXT_RE = /[\^{}\\[~\]|€]/g;

function normalizePhone(raw) {
    if (!raw) return '';
    const d = String(raw).trim().replace(/[^\d+]/g, '');
    if (d.startsWith('+')) return d;
    if (d.length === 11 && d.startsWith('1')) return `+${d}`;
    if (d.length === 10) return `+1${d}`;
    return d ? `+${d}` : '';
}

/**
 * Computes SMS encoding, segment count and non-GSM7 characters.
 */
function analyzeSmsSegments(text) {
    const s = String(text || '');
    if (!s) return { chars: 0, segments: 0, encoding: 'GSM-7', perSegment: 160, badChars: [] };
    const isGsm = GSM7_RE.test(s);
    if (isGsm) {
        const extCount = (s.match(GSM7_EXT_RE) || []).length;
        const effectiveLen = s.length + extCount;
        const segments = effectiveLen <= 160 ? 1 : Math.ceil(effectiveLen / 153);
        return { chars: effectiveLen, segments, encoding: 'GSM-7', perSegment: segments === 1 ? 160 : 153, badChars: [] };
    }
    const badChars = Array.from(new Set([...s].filter(ch => !GSM7_RE.test(ch)))).slice(0, 12);
    const segments = s.length <= 70 ? 1 : Math.ceil(s.length / 67);
    return { chars: s.length, segments, encoding: 'Unicode', perSegment: segments === 1 ? 70 : 67, badChars };
}

/**
 * Replaces common smart punctuation / French non-GSM7 chars so SMS stays in 160-char GSM-7.
 */
function cleanForGsm7(text) {
    return String(text || '')
        .replace(/[’‘`´]/g, "'")
        .replace(/[“”«»]/g, '"')
        .replace(/[–—]/g, '-')
        .replace(/…/g, '...')
        .replace(/[êë]/g, 'e').replace(/[ÊË]/g, 'E')
        .replace(/[îï]/g, 'i').replace(/[ÎÏ]/g, 'I')
        .replace(/[ôö]/g, 'o').replace(/[Ô]/g, 'O')
        .replace(/[ûü]/g, 'u').replace(/[Û]/g, 'U')
        .replace(/[âá]/g, 'a').replace(/[ÂÁ]/g, 'A')
        .replace(/ç/g, 'c').replace(/œ/g, 'oe').replace(/Œ/g, 'OE')
        .replace(/\u00A0/g, ' ');
}

/**
 * Resolves lightweight spintax like "{Hey|Hi|Hello} {{name}}".
 */
function resolveSpintax(text, seed = 0) {
    let idx = 0;
    return String(text || '').replace(/\{([^{}|]+\|[^{}]+)\}/g, (_, group) => {
        const opts = group.split('|').map(x => x.trim()).filter(Boolean);
        if (!opts.length) return '';
        const pick = Math.abs((seed + idx * 7) % opts.length);
        idx++;
        return opts[pick];
    });
}

function stableHash(str) {
    let h = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
        h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
}

/**
 * Picks a balanced message variant for a sequence step + resolves spintax.
 * Backward compatible: if no variants array exists, returns the primary template.
 */
function pickStepTemplate(step, isEn, seedKey = '') {
    const primary = isEn ? (step.template_en || step.template || '') : (step.template || step.template_en || '');
    const extra = isEn
        ? (Array.isArray(step.variants_en) ? step.variants_en : [])
        : (Array.isArray(step.variants_fr) ? step.variants_fr : []);
    const all = [primary, ...extra].map(x => String(x || '').trim()).filter(Boolean);
    if (!all.length) return { template: '', variantIndex: 0, totalVariants: 0 };
    const h = stableHash(seedKey || String(Date.now()));
    const variantIndex = h % all.length;
    const chosen = resolveSpintax(all[variantIndex], h);
    return { template: chosen, variantIndex, totalVariants: all.length };
}

/**
 * Auto-Ramp daily cap calculation for a sender phone number.
 * Week 1 (days 1-7): 40 | Week 2 (8-14): 100 | Week 3 (15-21): 175 | Week 4+: target dailyCap (default 200).
 */
function effectiveDailyCap(phoneEntry, now = new Date()) {
    const targetCap = Math.max(10, Number(phoneEntry?.dailyCap) || 200);
    if (phoneEntry?.warmedUp) return { cap: targetCap, stage: 'warmed', dayNumber: null };
    const startMs = phoneEntry?.warmupStartDate ? Date.parse(phoneEntry.warmupStartDate) : NaN;
    if (!Number.isFinite(startMs)) return { cap: Math.min(40, targetCap), stage: 'week1', dayNumber: 1 };
    const days = Math.max(1, Math.floor((now.getTime() - startMs) / 86400000) + 1);
    if (days <= 7) return { cap: Math.min(40, targetCap), stage: 'week1', dayNumber: days };
    if (days <= 14) return { cap: Math.min(100, targetCap), stage: 'week2', dayNumber: days };
    if (days <= 21) return { cap: Math.min(175, targetCap), stage: 'week3', dayNumber: days };
    return { cap: targetCap, stage: 'warmed', dayNumber: days };
}

/**
 * Date key in America/Los_Angeles (Pacific Time) because T-Mobile 10DLC daily caps reset at midnight PT.
 */
function pacificDateKey(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(now);
    const p = {};
    parts.forEach(x => { p[x.type] = x.value; });
    return `${p.year}-${p.month}-${p.day}`;
}

function classifyCarrierBucket(carrierName = '') {
    const c = String(carrierName || '').toLowerCase();
    if (c.includes('t-mobile') || c.includes('tmobile') || c.includes('sprint') || c.includes('metro') || c.includes('us cellular')) return 'tmobile';
    if (c.includes('at&t') || c.includes('att') || c.includes('cingular') || c.includes('cricket')) return 'att';
    if (c.includes('verizon')) return 'verizon';
    return 'other';
}

function normalizeStateCode(raw = '') {
    const s = String(raw || '').trim().toUpperCase();
    if (!s) return '';
    const map = {
        'FLORIDA': 'FL', 'TEXAS': 'TX', 'GEORGIA': 'GA', 'NORTH CAROLINA': 'NC',
        'ARIZONA': 'AZ', 'TENNESSEE': 'TN', 'PENNSYLVANIA': 'PA', 'CALIFORNIA': 'CA',
        'NEW YORK': 'NY', 'QUEBEC': 'QC', 'QUÉBEC': 'QC', 'ONTARIO': 'ON'
    };
    return map[s] || (s.length === 2 ? s : '');
}

async function getDailyUsage(dateKey = pacificDateKey()) {
    const snap = await db.collection('sms_daily_quotas').doc(dateKey).get();
    const d = snap.exists ? snap.data() : {};
    const byNumber = { ...(d.byNumber || {}) };
    const byCarrier = { tmobile: 0, att: 0, verizon: 0, other: 0, ...(d.byCarrier || {}) };
    // Counters written before the fix sit in literal "byNumber.+1…" / "byCarrier.x" fields: add them
    for (const [k, v] of Object.entries(d)) {
        if (k.startsWith('byNumber.')) { const n = k.slice(9); byNumber[n] = Number(byNumber[n] || 0) + Number(v || 0); }
        if (k.startsWith('byCarrier.')) { const c = k.slice(10); byCarrier[c] = Number(byCarrier[c] || 0) + Number(v || 0); }
    }
    return {
        dateKey,
        usTotal: Number(d.usTotal || 0),
        caTotal: Number(d.caTotal || 0),
        tmobileBlocked: !!d.tmobileBlocked,
        byNumber,
        byCarrier
    };
}

/**
 * Records a sent SMS (segments + message count) into the Pacific-day quota doc.
 */
async function recordSentSms({ provider, fromNumber, segments = 1, carrierName = '' }) {
    const dateKey = pacificDateKey();
    const normFrom = normalizePhone(fromNumber);
    const segs = Math.max(1, Number(segments) || 1);
    const bucket = classifyCarrierBucket(carrierName);
    const isUs = provider === 'telnyx';
    const ref = db.collection('sms_daily_quotas').doc(dateKey);

    const patch = {
        dateKey,
        updatedAt: new Date().toISOString(),
        ...(isUs ? { usTotal: admin.firestore.FieldValue.increment(segs) } : { caTotal: admin.firestore.FieldValue.increment(segs) })
    };
    // Nested objects: set() takes "byNumber.+1…" as a literal field name, not a path (counters were never read back)
    if (normFrom) {
        patch.byNumber = { [normFrom]: admin.firestore.FieldValue.increment(segs) };
    }
    if (isUs) {
        patch.byCarrier = { [bucket]: admin.firestore.FieldValue.increment(segs) };
    }
    await ref.set(patch, { merge: true }).catch(e => console.warn('[SmsPool] Failed to record daily usage:', e.message));
}

async function markTmobileLimitHit() {
    const dateKey = pacificDateKey();
    await db.collection('sms_daily_quotas').doc(dateKey).set({
        dateKey, tmobileBlocked: true, tmobileBlockedAt: new Date().toISOString()
    }, { merge: true }).catch(() => {});
}

/**
 * Selects the best sender number for a sequence step:
 * 1. Checks global US/CA daily cap & T-Mobile carrier cap.
 * 2. Enforces Sticky Sender if `stickyPhone` is already assigned and active.
 * 3. For Step 1 (no stickyPhone), prefers a number matching the lead's US state, then least used today under its Auto-Ramp cap.
 */
async function selectSenderForStep({ provider, globalSettings = {}, stickyPhone = null, leadState = '', carrierName = '', segments = 1 }) {
    const isUs = provider === 'telnyx';
    const usage = await getDailyUsage();
    const segs = Math.max(1, Number(segments) || 1);

    // 1. Global cap check
    const globalCap = isUs
        ? Number(globalSettings.usGlobalDailyCap ?? DEFAULT_POOL_SETTINGS.usGlobalDailyCap)
        : Number(globalSettings.caGlobalDailyCap ?? DEFAULT_POOL_SETTINGS.caGlobalDailyCap);
    const globalUsed = isUs ? usage.usTotal : usage.caTotal;
    if (globalCap > 0 && globalUsed + segs > globalCap) {
        return { allowed: false, reason: 'GLOBAL_DAILY_CAP', detail: `Plafond global ${isUs ? 'USA' : 'Canada'} atteint (${globalUsed}/${globalCap} segments).` };
    }

    // 2. T-Mobile specific guardrail (US only)
    const carrierBucket = classifyCarrierBucket(carrierName);
    if (isUs && carrierBucket === 'tmobile') {
        const tmCap = Number(globalSettings.tmobileDailyCap ?? DEFAULT_POOL_SETTINGS.tmobileDailyCap);
        const tmUsed = Number(usage.byCarrier?.tmobile || 0);
        if (usage.tmobileBlocked || (tmCap > 0 && tmUsed + segs > tmCap)) {
            return { allowed: false, reason: 'TMOBILE_DAILY_CAP', detail: `Garde-fou T-Mobile atteint (${tmUsed}/${tmCap} segments — reset minuit PT).` };
        }
    }

    // 3. Build active pool
    // Same lists as the ERP pool screen (getPoolDashboardStats): the defaults until the pool is saved there
    const rawPool = isUs
        ? (Array.isArray(globalSettings.usTelnyxPhones) && globalSettings.usTelnyxPhones.length
            ? globalSettings.usTelnyxPhones
            : DEFAULT_US_TELNYX_PHONES)
        : (Array.isArray(globalSettings.caTwilioPhones) && globalSettings.caTwilioPhones.length
            ? globalSettings.caTwilioPhones
            : DEFAULT_CA_TWILIO_PHONES);

    const activePool = rawPool
        .filter(p => p && p.active !== false && normalizePhone(p.number))
        .map(p => {
            const norm = normalizePhone(p.number);
            const ramp = effectiveDailyCap(p);
            const used = Number(usage.byNumber?.[norm] || 0);
            return { ...p, number: norm, effectiveCap: ramp.cap, stage: ramp.stage, usedToday: used, remaining: Math.max(0, ramp.cap - used) };
        });

    if (!activePool.length) {
        return { allowed: false, reason: 'NO_ACTIVE_SENDER', detail: `Aucun numéro actif dans le pool ${isUs ? 'Telnyx USA' : 'Twilio Canada'}.` };
    }

    // 4. Sticky Sender: always keep the same number for follow-ups in a conversation
    const normSticky = normalizePhone(stickyPhone);
    if (normSticky) {
        const match = activePool.find(p => p.number === normSticky);
        if (match) {
            if (match.usedToday + segs > match.effectiveCap) {
                return { allowed: false, reason: 'SENDER_DAILY_CAP', detail: `Numéro sticky ${match.number} (${match.label || ''}) au plafond du jour (${match.usedToday}/${match.effectiveCap}).` };
            }
            return { allowed: true, from: match.number, sticky: true, senderMeta: match, carrierBucket };
        }
    }

    // 5. New prospect: pick available numbers under their Auto-Ramp daily cap
    const available = activePool.filter(p => p.usedToday + segs <= p.effectiveCap);
    if (!available.length) {
        return { allowed: false, reason: 'ALL_SENDERS_AT_CAP', detail: `Tous les numéros du pool ont atteint leur quota Auto-Ramp du jour.` };
    }

    // Prefer local state match if available, otherwise least-used ratio today
    const stateCode = normalizeStateCode(leadState);
    const stateMatches = stateCode ? available.filter(p => normalizeStateCode(p.state) === stateCode) : [];
    const candidates = stateMatches.length ? stateMatches : available;
    candidates.sort((a, b) => (a.usedToday / a.effectiveCap) - (b.usedToday / b.effectiveCap));
    const chosen = candidates[0];

    return { allowed: true, from: chosen.number, sticky: false, stateMatched: stateMatches.length > 0, senderMeta: chosen, carrierBucket };
}

/**
 * Full status snapshot for the ERP Settings UI (gauges, per-number ramp stage & usage).
 */
async function getPoolDashboardStats(globalSettings = {}) {
    const usage = await getDailyUsage();
    const mapPool = (list) => (list || []).map(p => {
        const norm = normalizePhone(p.number);
        const ramp = effectiveDailyCap(p);
        const usedToday = Number(usage.byNumber?.[norm] || 0);
        return { ...p, number: norm, effectiveCap: ramp.cap, stage: ramp.stage, dayNumber: ramp.dayNumber, usedToday };
    });

    const usPhones = mapPool(Array.isArray(globalSettings.usTelnyxPhones) && globalSettings.usTelnyxPhones.length ? globalSettings.usTelnyxPhones : DEFAULT_US_TELNYX_PHONES);
    const caPhones = mapPool(Array.isArray(globalSettings.caTwilioPhones) && globalSettings.caTwilioPhones.length ? globalSettings.caTwilioPhones : DEFAULT_CA_TWILIO_PHONES);

    return {
        dateKey: usage.dateKey,
        usGlobalDailyCap: Number(globalSettings.usGlobalDailyCap ?? DEFAULT_POOL_SETTINGS.usGlobalDailyCap),
        usTotalToday: usage.usTotal,
        tmobileDailyCap: Number(globalSettings.tmobileDailyCap ?? DEFAULT_POOL_SETTINGS.tmobileDailyCap),
        tmobileBlocked: usage.tmobileBlocked,
        byCarrier: usage.byCarrier,
        caGlobalDailyCap: Number(globalSettings.caGlobalDailyCap ?? DEFAULT_POOL_SETTINGS.caGlobalDailyCap),
        caTotalToday: usage.caTotal,
        usCapacityToday: usPhones.filter(p => p.active !== false).reduce((a, p) => a + p.effectiveCap, 0),
        caCapacityToday: caPhones.filter(p => p.active !== false).reduce((a, p) => a + p.effectiveCap, 0),
        usPhones,
        caPhones
    };
}

module.exports = {
    DEFAULT_US_TELNYX_PHONES,
    DEFAULT_CA_TWILIO_PHONES,
    DEFAULT_POOL_SETTINGS,
    normalizePhone,
    analyzeSmsSegments,
    cleanForGsm7,
    resolveSpintax,
    pickStepTemplate,
    effectiveDailyCap,
    pacificDateKey,
    classifyCarrierBucket,
    getDailyUsage,
    recordSentSms,
    markTmobileLimitHit,
    selectSenderForStep,
    getPoolDashboardStats
};
