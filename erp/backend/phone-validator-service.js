/**
 * Solutions Quasar Inc. - Phone Validator & Carrier Intelligence Service
 * 
 * Uses Telnyx Number Lookup v2 API to classify phone numbers (Mobile, Landline, VoIP)
 * to guarantee 100% SMS deliverability, prevent telecom filtering (10DLC / Bell / Telus / Rogers),
 * and smartly route landlines to voice call / cold call workflows.
 * 
 * Caches results in Firestore ('phone_cache' collection and lead documents) to never query twice.
 */

const axios = require('axios');
const { db } = require('./firebase-admin');
const aiActivityService = require('./ai-activity-service');

const TELNYX_API_KEY = process.env.TELNYX_API_KEY;

/**
 * Standardizes a phone number to E.164 format (+1XXXXXXXXXX)
 */
function formatE164(phone) {
    if (!phone || typeof phone !== 'string') return null;
    const digits = phone.replace(/\D/g, '');
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    if (phone.trim().startsWith('+')) return phone.trim();
    return digits.length >= 10 ? `+${digits}` : null;
}

/**
 * Classifies a carrier payload into standardized line types: 'mobile' | 'landline' | 'voip' | 'toll_free' | 'unknown'
 */
function classifyCarrier(carrier) {
    if (!carrier) return 'unknown';

    const type = (carrier.type || '').toLowerCase().trim();
    const name = (carrier.name || '').toLowerCase().trim();

    // 1. Definite Mobile Indicators (Wireless / Cellular)
    // Note: Do NOT match 'Bell & Virgin' as mobile because Bell wireline has normalized_carrier 'Bell & Virgin'
    if (
        type === 'mobile' ||
        type === 'wireless' ||
        name.includes('mobility') ||
        name.includes('wireless') ||
        name.includes('cellular') ||
        name.includes('fido') ||
        name.includes('freedom') ||
        name.includes('koodo') ||
        name.includes('virgin mobile') ||
        name.includes('chatr') ||
        name.includes('fizz') ||
        name.includes('public mobile') ||
        name.includes('lucky mobile') ||
        name.includes('sasktel mobility') ||
        name.includes('t-mobile') ||
        name.includes('verizon wireless') ||
        name.includes('at&t mobility')
    ) {
        return 'mobile';
    }

    // 2. VoIP (Twilio Lookup v2 returns fixedVoip / nonFixedVoip; Telnyx returns voip)
    if (
        type.includes('voip') ||
        name.includes('voip') ||
        name.includes('ringcentral') ||
        name.includes('vonage') ||
        name.includes('ooma') ||
        name.includes('cloudli') ||
        name.includes('fibernetics') ||
        name.includes('comwave') ||
        name.includes('distributel') ||
        name.includes('bandwidth') ||
        name.includes('8x8') ||
        name.includes('nextiva') ||
        name.includes('dialpad') ||
        name.includes('grasshopper') ||
        name.includes('iristel')
    ) {
        return 'voip';
    }

    // 3. Toll Free
    if (type.includes('toll')) return 'toll_free';

    // 4. Fixed Line / Wireline / Landline
    if (
        type === 'landline' ||
        type === 'wireline' ||
        type.includes('fixed') ||
        type.includes('landline') ||
        type.includes('wireline')
    ) {
        return 'landline';
    }

    // 5. Default wireline providers without 'mobility' / 'wireless' tag
    if (
        name.includes('bell quebec') ||
        name.includes('bell canada') ||
        name.includes('bell aliant') ||
        name.includes('bell mts') ||
        name.includes('videotron') ||
        name.includes('cogeco') ||
        name.includes('eastlink') ||
        name.includes('telebec') ||
        name.includes('shaw') ||
        name.includes('allstream') ||
        name.includes('primus') ||
        name.includes('fibrenoire') ||
        name.includes('oricom') ||
        name.includes('navigue') ||
        name.includes('telus communications') ||
        name.includes('rogers communications') ||
        name.includes('northwestel') ||
        name.includes('northern tel')
    ) {
        return 'landline';
    }

    return type || 'unknown';
}

/**
 * Query Twilio Lookup v2 (line_type_intelligence) — authoritative for Twilio Canadian SMS routing.
 * Returns normalized lookup payload or null if unavailable / errored.
 */
async function lookupWithTwilio(e164) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token) return null;

    try {
        console.log(`[PhoneValidator] Querying Twilio Lookup v2 (line_type_intelligence) for ${e164}...`);
        const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
        const resp = await axios.get(
            `https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(e164)}?Fields=line_type_intelligence`,
            {
                headers: {
                    'Authorization': `Basic ${authHeader}`,
                    'Accept': 'application/json'
                },
                timeout: 6000
            }
        );

        const data = resp.data || {};
        if (data.valid === false) {
            return {
                phone: e164,
                national_format: data.national_format || e164,
                country_code: data.country_code || 'CA',
                phone_type: 'invalid',
                carrier_name: null,
                normalized_carrier: null,
                raw_type: 'invalid',
                sms_eligible: false,
                recommended_channel: 'email',
                checked_at: new Date().toISOString(),
                source: 'twilio_lookup_v2'
            };
        }

        const lti = data.line_type_intelligence || {};
        const phoneType = classifyCarrier({ type: lti.type, name: lti.carrier_name });
        const smsEligible = phoneType === 'mobile';

        return {
            phone: e164,
            national_format: data.national_format || e164,
            country_code: data.country_code || 'CA',
            phone_type: phoneType,
            carrier_name: lti.carrier_name || null,
            normalized_carrier: lti.carrier_name || null,
            raw_type: lti.type || null,
            sms_eligible: smsEligible,
            recommended_channel: smsEligible ? 'sms' : 'call',
            checked_at: new Date().toISOString(),
            source: 'twilio_lookup_v2'
        };
    } catch (err) {
        console.warn('[PhoneValidator] Twilio Lookup v2 error:', err.response?.status, err.response?.data?.message || err.message);
        return null;
    }
}

/**
 * Query Telnyx Number Lookup v2 API.
 * Returns normalized lookup payload or null if unavailable / errored.
 */
async function lookupWithTelnyx(e164, rawPhone) {
    const key = process.env.TELNYX_API_KEY || TELNYX_API_KEY;
    if (!key) return null;

    try {
        console.log(`[PhoneValidator] Querying Telnyx Number Lookup for ${e164}...`);
        const resp = await axios.get(`https://api.telnyx.com/v2/number_lookup/${encodeURIComponent(e164)}?type=carrier`, {
            headers: {
                'Authorization': `Bearer ${key}`,
                'Accept': 'application/json'
            },
            timeout: 6000
        });

        const data = resp.data?.data;
        const carrier = data?.carrier;
        const phoneType = classifyCarrier(carrier);
        const smsEligible = phoneType === 'mobile';

        return {
            phone: e164,
            national_format: data?.national_format || rawPhone,
            country_code: data?.country_code || 'CA',
            phone_type: phoneType,
            carrier_name: carrier?.name || null,
            normalized_carrier: carrier?.normalized_carrier || null,
            raw_type: carrier?.type || null,
            sms_eligible: smsEligible,
            recommended_channel: smsEligible ? 'sms' : 'call',
            checked_at: new Date().toISOString(),
            source: 'telnyx_live'
        };
    } catch (err) {
        console.error('[PhoneValidator] Telnyx API error:', err.response?.status, err.response?.data || err.message);
        return null;
    }
}

/**
 * Validates and qualifies a phone number using Telnyx Number Lookup with Firestore caching.
 * @param {string} rawPhone 
 * @param {object} leadContext Optional lead object with id, business_name, etc.
 * @returns {Promise<{ phone: string, phone_type: string, carrier_name: string, sms_eligible: boolean, recommended_channel: string }>}
 */
async function validatePhoneNumber(rawPhone, leadContext = {}) {
    const e164 = formatE164(rawPhone);
    if (!e164) {
        return {
            phone: rawPhone,
            phone_type: 'invalid',
            carrier_name: null,
            sms_eligible: false,
            recommended_channel: 'email',
            error: 'Invalid phone format'
        };
    }

    // 1. Check Firestore 'phone_cache' collection FIRST (Never pay twice, and always respect 30006/30005 blocks!)
    try {
        const cacheDoc = await db.collection('phone_cache').doc(e164).get();
        if (cacheDoc.exists) {
            const cached = cacheDoc.data();
            const isCachedBlocked = cached.sms_eligible === false || cached.delivery_failed === true;
            // Re-check legacy unknown entries if we have live lookup available, otherwise return cache
            if (isCachedBlocked || (cached.phone_type && cached.phone_type !== 'unknown')) {
                if (leadContext.id) {
                    const updatePayload = {
                        phone_type: cached.phone_type,
                        carrier_name: cached.carrier_name || null,
                        sms_eligible: cached.sms_eligible,
                        recommended_channel: cached.recommended_channel || (cached.sms_eligible ? 'sms' : 'call'),
                        phone_validated_at: cached.checked_at || new Date().toISOString()
                    };
                    try {
                        let leadRef = db.collection('crm_leads').doc(leadContext.id);
                        let leadSnap = await leadRef.get();
                        if (!leadSnap.exists) {
                            leadRef = db.collection('leads').doc(leadContext.id);
                        }
                        await leadRef.set(updatePayload, { merge: true });
                    } catch (saveErr) {
                        console.warn('[PhoneValidator] Error updating lead from cache:', saveErr.message);
                    }
                }
                return {
                    ...cached,
                    source: 'cache'
                };
            }
        }
    } catch (cacheErr) {
        console.warn('[PhoneValidator] Cache lookup note:', cacheErr.message);
    }

    // 2. Check in-memory / leadContext cache (only if already definitively classified)
    if (leadContext.phone_type && leadContext.phone_type !== 'unknown' && leadContext.sms_eligible !== undefined) {
        const smsEligible = leadContext.phone_type === 'mobile' && leadContext.sms_eligible !== false;
        return {
            phone: e164,
            phone_type: leadContext.phone_type,
            carrier_name: leadContext.carrier_name || null,
            sms_eligible: smsEligible,
            recommended_channel: smsEligible ? 'sms' : 'call',
            source: 'lead_context'
        };
    }

    // 3. Live Carrier Intelligence:
    //    - Canada: prefer Twilio Lookup v2 (exact match for Twilio Canadian SMS routing), fallback to Telnyx
    //    - USA / Other: prefer Telnyx Lookup v2, fallback to Twilio Lookup v2 if unknown or failed
    let isCanadian = Boolean(leadContext.isCanadian);
    if (!isCanadian) {
        try {
            isCanadian = require('./telnyx-service').isCanadianDestination(e164, leadContext);
        } catch (_) {}
    }

    let result = null;
    if (isCanadian) {
        result = await lookupWithTwilio(e164);
        if (!result || result.phone_type === 'unknown') {
            const telnyxRes = await lookupWithTelnyx(e164, rawPhone);
            if (telnyxRes && (!result || telnyxRes.phone_type !== 'unknown')) {
                result = telnyxRes;
            }
        }
    } else {
        result = await lookupWithTelnyx(e164, rawPhone);
        if (!result || result.phone_type === 'unknown') {
            const twilioRes = await lookupWithTwilio(e164);
            if (twilioRes && (!result || twilioRes.phone_type !== 'unknown')) {
                result = twilioRes;
            }
        }
    }

    if (!result) {
        const hasAnyKey = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) || Boolean(process.env.TELNYX_API_KEY || TELNYX_API_KEY);
        console.warn(`[PhoneValidator] No lookup result for ${e164} (hasAnyKey=${hasAnyKey}).`);
        return {
            phone: e164,
            phone_type: 'unknown',
            carrier_name: null,
            // Fail-closed for Canada when API keys are configured to prevent Error 30006 spikes
            sms_eligible: hasAnyKey && isCanadian ? false : true,
            recommended_channel: hasAnyKey && isCanadian ? 'call' : 'sms',
            source: hasAnyKey ? 'error_fallback' : 'fallback_no_key'
        };
    }

    // Cache into Firestore 'phone_cache'
    try {
        await db.collection('phone_cache').doc(e164).set(result, { merge: true });
    } catch (_) {}

    // If leadId is provided, update the lead document directly
    if (leadContext.id) {
        const updatePayload = {
            phone_type: result.phone_type,
            carrier_name: result.carrier_name,
            sms_eligible: result.sms_eligible,
            recommended_channel: result.recommended_channel,
            phone_validated_at: result.checked_at
        };

        try {
            let leadRef = db.collection('crm_leads').doc(leadContext.id);
            let leadSnap = await leadRef.get();
            if (!leadSnap.exists) {
                leadRef = db.collection('leads').doc(leadContext.id);
            }
            await leadRef.set(updatePayload, { merge: true });
        } catch (_) {}
    }

    console.log(`[PhoneValidator] 🎯 ${e164} -> Type: ${String(result.phone_type).toUpperCase()} (${result.carrier_name}) | SMS Eligible: ${result.sms_eligible} [${result.source}]`);

    // Log to AI activity stream
    aiActivityService.log({
        category: 'system',
        type: 'phone_validated',
        level: result.sms_eligible ? 'info' : 'warning',
        title: `Ligne ${result.phone_type === 'mobile' ? 'Mobile' : 'Non-SMS (' + result.phone_type + ')'} qualifiée (${result.carrier_name || 'Inconnu'})`,
        detail: `${e164} pour "${leadContext.business_name || 'Prospect'}": classé en ${result.phone_type} (${result.source}). Canal recommandé : ${result.recommended_channel.toUpperCase()}.`,
        phone: e164
    });

    return result;
}

/**
 * Permanently marks a phone number as non-SMS-eligible in phone_cache & lead docs
 * after an authoritative carrier delivery failure (Twilio 30006 landline, 30005 unknown, repeated 30003).
 */
async function markPhoneUndeliverable(rawPhone, { errorCode = 30006, errorMessage = '', carrierName = null } = {}) {
    const e164 = formatE164(rawPhone);
    if (!e164) return null;

    const codeNum = Number(errorCode) || 30006;
    const phoneType = codeNum === 30005 ? 'invalid' : 'landline';
    const recommendedChannel = codeNum === 30005 ? 'email' : 'call';
    const nowIso = new Date().toISOString();

    const cachePayload = {
        phone: e164,
        phone_type: phoneType,
        carrier_name: carrierName || (codeNum === 30006 ? 'Landline / Unreachable Carrier (30006)' : `Undeliverable (${codeNum})`),
        sms_eligible: false,
        recommended_channel: recommendedChannel,
        delivery_failed: true,
        last_twilio_error: codeNum,
        last_twilio_error_message: String(errorMessage || '').slice(0, 300),
        checked_at: nowIso,
        source: 'twilio_status_callback'
    };

    try {
        await db.collection('phone_cache').doc(e164).set(cachePayload, { merge: true });
    } catch (e) {
        console.warn('[PhoneValidator] Failed to write undeliverable phone_cache:', e.message);
    }

    // Update matching leads across both collections
    try {
        const digits = e164.replace(/\D/g, '');
        const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
        const variations = [...new Set([
            e164,
            digits,
            last10,
            last10.length === 10 ? `(${last10.slice(0, 3)}) ${last10.slice(3, 6)}-${last10.slice(6)}` : null,
            last10.length === 10 ? `${last10.slice(0, 3)}-${last10.slice(3, 6)}-${last10.slice(6)}` : null
        ].filter(Boolean))];

        const leadUpdate = {
            phone_type: phoneType,
            carrier_name: cachePayload.carrier_name,
            sms_eligible: false,
            recommended_channel: recommendedChannel,
            last_twilio_error: codeNum,
            phone_validated_at: nowIso
        };

        for (const colName of ['leads', 'crm_leads']) {
            for (const field of ['phone', 'phone_number']) {
                const snap = await db.collection(colName).where(field, 'in', variations).get().catch(() => null);
                if (snap && !snap.empty) {
                    const batch = db.batch();
                    snap.forEach(d => batch.set(d.ref, leadUpdate, { merge: true }));
                    await batch.commit().catch(() => {});
                }
            }
        }
    } catch (e) {
        console.warn('[PhoneValidator] Failed to propagate undeliverable status to leads:', e.message);
    }

    return cachePayload;
}

module.exports = {
    formatE164,
    classifyCarrier,
    validatePhoneNumber,
    markPhoneUndeliverable
};
