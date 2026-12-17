/**
 * Solutions Quasar Inc. — Prospection Analytics & Forecast Engine
 * Aggregates real SMS (Telnyx USA / Twilio CA), Email outreach, upcoming scheduled sends (Forecast),
 * Funnel metrics, Sequence/Variant performance, Pool 10DLC & Carrier quotas, and Custom Charts.
 */

const { db } = require('./firebase-admin');
const smsPool = require('./sms-pool-service');

const CACHE_TTL_MS = 60 * 1000;
const statsCache = new Map();

const DEFAULT_CUSTOM_CHARTS = [
    {
        id: 'default_cost_daily',
        title: 'Coût SMS quotidien estimé ($ USD)',
        type: 'bar',
        metrics: ['sms_cost_usd'],
        granularity: 'day',
        dateMode: 'global',
        country: 'ALL'
    },
    {
        id: 'default_pool_share',
        title: 'Répartition des SMS par numéro / canal',
        type: 'doughnut',
        metrics: ['sms_by_provider'],
        granularity: 'day',
        dateMode: 'global',
        country: 'ALL'
    }
];

const DEFAULT_DASHBOARD_KPIS = {
    periodDays: 7,
    selected: ['sms_sent', 'sms_forecast_7d', 'emails_sent', 'replies', 'stop_rate', 'meetings']
};

const toIso = (v) => {
    if (!v) return null;
    if (typeof v === 'string') return v;
    if (typeof v.toDate === 'function') return v.toDate().toISOString();
    if (v._seconds) return new Date(v._seconds * 1000).toISOString();
    return null;
};

const ymdOf = (iso) => (iso ? String(iso).slice(0, 10) : null);

function bucketKey(ymd, granularity = 'day') {
    if (!ymd) return '';
    if (granularity === 'month') return ymd.slice(0, 7);
    if (granularity === 'week') {
        const d = new Date(`${ymd}T12:00:00Z`);
        const day = d.getUTCDay();
        const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), diff));
        return monday.toISOString().slice(0, 10);
    }
    return ymd;
}

function listBuckets(fromYmd, toYmd, granularity = 'day') {
    const out = [];
    const seen = new Set();
    const cur = new Date(`${fromYmd}T12:00:00Z`);
    const end = new Date(`${toYmd}T12:00:00Z`);
    let guard = 0;
    while (cur <= end && guard++ < 400) {
        const ymd = cur.toISOString().slice(0, 10);
        const bk = bucketKey(ymd, granularity);
        if (!seen.has(bk)) { seen.add(bk); out.push(bk); }
        cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return out;
}

function emptyBucket(key) {
    return {
        key,
        sms_sent: 0,
        sms_telnyx: 0,
        sms_twilio: 0,
        sms_segments: 0,
        sms_unicode: 0,
        sms_failed: 0,
        sms_cost_usd: 0,
        emails_sent: 0,
        emails_failed: 0,
        leads_hunted: 0,
        replies: 0,
        opt_outs: 0,
        meetings: 0
    };
}

const TOLL_FREE = new Set(['800', '833', '844', '855', '866', '877', '888']);
// 'US' or 'CA' for an instance: a +1 geographic area code decides; otherwise the stored target / provider
/**
 * Day (YYYY-MM-DD) each waiting step of an ACTIVE sequence can really go out, keyed by step index.
 * The current step goes at its date (overdue = today); each later step waits for the one before it plus its
 * interval, since the engine sends one step at a time. Steps before the current one never go out.
 */
function projectWaitingSteps(inst, now = new Date(), intervalHours = () => 24) {
    const steps = Array.isArray(inst?.steps) ? inst.steps : [];
    const cur = Math.max(0, Number(inst?.currentStep || 1) - 1);
    const out = {};
    let prevMs = null;
    for (let i = cur; i < steps.length; i++) {
        const st = steps[i];
        if (st.status !== 'PENDING' && st.status !== 'SCHEDULED') { prevMs = null; break; }
        const ownMs = new Date(st.scheduledFor || 0).getTime();
        let t;
        if (prevMs === null) t = Math.max(Number.isFinite(ownMs) ? ownMs : now.getTime(), now.getTime());
        else {
            const gapMs = intervalHours(st.stepNumber || i + 1, st.delayHours, steps[i - 1]?.delayHours) * 3600000;
            t = Math.max(Number.isFinite(ownMs) ? ownMs : 0, prevMs + gapMs);
        }
        out[i] = new Date(t).toISOString().slice(0, 10);
        prevMs = t;
    }
    return out;
}

function instanceCountry(inst) {
    const d = String(inst.phone || '').replace(/\D/g, '');
    const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : (d.length === 10 ? d : '');
    if (ten && !TOLL_FREE.has(ten.slice(0, 3))) {
        return require('./telnyx-service').isCanadianDestination(`+1${ten}`, {}) ? 'CA' : 'US';
    }
    return String(inst.targetCountry || (inst.smsProvider === 'telnyx' ? 'US' : 'CA')).toUpperCase();
}

function estimateSmsCost(provider, segments) {
    const rate = provider === 'telnyx' ? 0.0078 : 0.0125;
    return Number((Math.max(1, segments) * rate).toFixed(4));
}

async function computeProspectionStats({
    from = null,
    to = null,
    granularity = 'day',
    country = 'ALL',
    channel = 'ALL',
    provider = 'ALL',
    sequenceId = 'ALL',
    forecastDays = 14,
    refresh = false
} = {}) {
    const now = new Date();
    const toYmd = /^\d{4}-\d{2}-\d{2}$/.test(String(to || '')) ? to : now.toISOString().slice(0, 10);
    const defaultFrom = new Date(now.getTime() - 29 * 86400000).toISOString().slice(0, 10);
    const fromYmd = /^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) ? from : defaultFrom;
    const gran = ['day', 'week', 'month'].includes(granularity) ? granularity : 'day';
    const fDays = Math.min(30, Math.max(7, parseInt(forecastDays, 10) || 14));

    const cacheKey = `${fromYmd}|${toYmd}|${gran}|${country}|${channel}|${provider}|${sequenceId}|${fDays}`;
    if (!refresh && statsCache.has(cacheKey)) {
        const cached = statsCache.get(cacheKey);
        if (Date.now() - cached.at < CACHE_TTL_MS) return cached.data;
    }

    const smsSequenceService = require('./sms-sequence-service');
    const [instSnap, leadsSnap, seqSnap, settings] = await Promise.all([
        db.collection('sequence_instances').get(),
        db.collection('leads').select('created_at', 'phone_type', 'sms_eligible', 'status', 'country', 'state', 'province').get().catch(() => db.collection('leads').get()),
        db.collection('sms_sequences').get(),
        smsSequenceService.getSequenceSettings()
    ]);

    const poolStats = await smsPool.getPoolDashboardStats(settings);

    const seqNames = {};
    seqSnap.forEach(d => { seqNames[d.id] = d.data().name || d.id; });

    // Prepare historical buckets
    const bucketKeys = listBuckets(fromYmd, toYmd, gran);
    const seriesMap = {};
    bucketKeys.forEach(k => { seriesMap[k] = emptyBucket(k); });

    // Prepare forecast buckets (today .. today + fDays - 1)
    const todayYmd = now.toISOString().slice(0, 10);
    const tomorrowYmd = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
    const forecastEndYmd = new Date(now.getTime() + (fDays - 1) * 86400000).toISOString().slice(0, 10);
    const forecastKeys = listBuckets(todayYmd, forecastEndYmd, 'day');
    const forecastMap = {};
    forecastKeys.forEach(k => {
        forecastMap[k] = { key: k, sms_us: 0, sms_ca: 0, sms_total: 0, emails: 0 };
    });

    const totals = {
        sms_sent: 0, sms_telnyx: 0, sms_twilio: 0, sms_segments: 0, sms_unicode: 0, sms_failed: 0, sms_cost_usd: 0,
        emails_sent: 0, emails_failed: 0,
        prospects_contacted: 0, replies: 0, opt_outs: 0, meetings: 0,
        leads_hunted: 0, leads_mobile: 0, leads_landline: 0,
        sms_forecast_today: 0, sms_forecast_tomorrow: 0, sms_forecast_7d: 0, sms_forecast_total: 0,
        emails_forecast_7d: 0, emails_forecast_total: 0,
        active_instances: 0
    };

    const bySequence = {};
    const bySenderNumber = {};
    const byStepNumber = {};
    const contactedPhones = new Set();

    const week7EndYmd = new Date(now.getTime() + 6 * 86400000).toISOString().slice(0, 10);
    let deferredEmails = 0;

    instSnap.forEach(doc => {
        const inst = doc.data();
        // Country from the phone's area code first (714 instances have no targetCountry and were all counted as CA)
        const instCountry = instanceCountry(inst);
        if (country !== 'ALL' && instCountry !== country) return;
        if (sequenceId !== 'ALL' && inst.sequenceId !== sequenceId) return;

        const seqId = inst.sequenceId || 'unknown';
        const seqName = inst.sequenceName || seqNames[seqId] || seqId;
        if (!bySequence[seqId]) {
            bySequence[seqId] = { id: seqId, name: seqName, smsSent: 0, emailsSent: 0, contacted: 0, replies: 0, optOuts: 0, meetings: 0, variants: {} };
        }

        if (inst.status === 'ACTIVE') totals.active_instances++;

        const steps = Array.isArray(inst.steps) ? inst.steps : [];
        let touchedInRange = false;
        // When each waiting step can really go out: a sequence sends one step at a time, so a later step
        // never goes before the current one (+ its interval), even if its stored date is in the past
        const projected = inst.status === 'ACTIVE' ? projectWaitingSteps(inst, now, smsSequenceService.calculateStepIntervalHours) : {};

        for (const [stIdx, st] of steps.entries()) {
            const isEmail = st.channel === 'email';
            if (channel === 'sms' && isEmail) continue;
            if (channel === 'email' && !isEmail) continue;

            const stProv = isEmail ? 'email' : (st.provider || (instCountry === 'US' ? 'telnyx' : 'twilio'));
            if (!isEmail && provider !== 'ALL' && stProv !== provider) continue;

            if (st.status === 'SENT') {
                const iso = toIso(st.sentAt);
                const ymd = ymdOf(iso);
                if (!ymd || ymd < fromYmd || ymd > toYmd) continue;

                touchedInRange = true;
                const bk = bucketKey(ymd, gran);
                const b = seriesMap[bk];
                if (isEmail) {
                    totals.emails_sent++;
                    bySequence[seqId].emailsSent++;
                    if (b) b.emails_sent++;
                } else {
                    const body = st.executedBody || st.body || '';
                    const segInfo = st.segments ? { segments: Number(st.segments) || 1, encoding: body && smsPool.analyzeSmsSegments(body).encoding === 'Unicode' ? 'Unicode' : 'GSM-7' } : smsPool.analyzeSmsSegments(body);
                    const segs = Math.max(1, segInfo.segments || 1);
                    const isUni = segInfo.encoding === 'Unicode';
                    const cost = estimateSmsCost(stProv, segs);

                    totals.sms_sent++;
                    totals.sms_segments += segs;
                    if (isUni) totals.sms_unicode++;
                    totals.sms_cost_usd += cost;
                    if (stProv === 'telnyx') totals.sms_telnyx++;
                    else totals.sms_twilio++;

                    bySequence[seqId].smsSent++;
                    const vKey = `v${Number(st.variantIndex || 0) + 1}`;
                    bySequence[seqId].variants[vKey] = (bySequence[seqId].variants[vKey] || 0) + 1;

                    const sn = String(st.stepNumber || 1);
                    byStepNumber[sn] = (byStepNumber[sn] || 0) + 1;

                    const fromNum = smsPool.normalizePhone(st.from || inst.assignedFromPhone) || (stProv === 'telnyx' ? '+18327436292' : '+18193002831');
                    bySenderNumber[fromNum] = bySenderNumber[fromNum] || { number: fromNum, provider: stProv, sent: 0, segments: 0 };
                    bySenderNumber[fromNum].sent++;
                    bySenderNumber[fromNum].segments += segs;

                    if (b) {
                        b.sms_sent++;
                        b.sms_segments += segs;
                        if (isUni) b.sms_unicode++;
                        b.sms_cost_usd = Number((b.sms_cost_usd + cost).toFixed(4));
                        if (stProv === 'telnyx') b.sms_telnyx++;
                        else b.sms_twilio++;
                    }
                }
            } else if (st.status === 'FAILED') {
                const iso = toIso(st.updatedAt || st.scheduledFor || inst.updatedAt);
                const ymd = ymdOf(iso);
                if (ymd && ymd >= fromYmd && ymd <= toYmd) {
                    const bk = bucketKey(ymd, gran);
                    const b = seriesMap[bk];
                    if (isEmail) {
                        totals.emails_failed++;
                        if (b) b.emails_failed++;
                    } else {
                        totals.sms_failed++;
                        if (b) b.sms_failed++;
                    }
                }
            } else if (st.status === 'DEFERRED' && isEmail && ['ACTIVE', 'COMPLETED'].includes(inst.status)) {
                // Email waiting in the email queue: spread over the next days at the daily email cap (below)
                deferredEmails++;
            } else if ((st.status === 'PENDING' || st.status === 'SCHEDULED') && inst.status === 'ACTIVE') {
                // Both statuses are waiting steps that the worker sends (isWaiting in sms-sequence-service)
                const effectiveYmd = projected[stIdx];
                if (!effectiveYmd) continue;
                if (effectiveYmd >= todayYmd && effectiveYmd <= forecastEndYmd) {
                    const fb = forecastMap[effectiveYmd];
                    if (isEmail) {
                        totals.emails_forecast_total++;
                        if (effectiveYmd <= week7EndYmd) totals.emails_forecast_7d++;
                        if (fb) fb.emails++;
                    } else {
                        totals.sms_forecast_total++;
                        if (effectiveYmd === todayYmd) totals.sms_forecast_today++;
                        if (effectiveYmd === tomorrowYmd) totals.sms_forecast_tomorrow++;
                        if (effectiveYmd <= week7EndYmd) totals.sms_forecast_7d++;
                        if (fb) {
                            fb.sms_total++;
                            if (stProv === 'telnyx') fb.sms_us++;
                            else fb.sms_ca++;
                        }
                    }
                }
            }
        }

        if (touchedInRange) {
            const ph = String(inst.phone || doc.id).replace(/\D/g, '').slice(-10) || doc.id;
            contactedPhones.add(ph);
            bySequence[seqId].contacted++;
        }

        // Outcomes attributed to the date of stop/reply within range
        const outIso = toIso(inst.stoppedAt || inst.updatedAt);
        const outYmd = ymdOf(outIso);
        if (outYmd && outYmd >= fromYmd && outYmd <= toYmd) {
            const bk = bucketKey(outYmd, gran);
            const b = seriesMap[bk];
            if (inst.status === 'STOPPED_REPLIED') {
                totals.replies++;
                bySequence[seqId].replies++;
                if (b) b.replies++;
            } else if (inst.status === 'STOPPED_MEETING') {
                totals.meetings++;
                totals.replies++;
                bySequence[seqId].meetings++;
                bySequence[seqId].replies++;
                if (b) { b.meetings++; b.replies++; }
            } else if (inst.status === 'STOPPED_OPT_OUT') {
                totals.opt_outs++;
                bySequence[seqId].optOuts++;
                if (b) b.opt_outs++;
            }
        }
    });

    // Queued emails go out at the daily email cap, after the email steps already planned that day
    const emailCap = Math.max(1, Number(settings?.emailDailyCap) || 40);
    let queueLeft = deferredEmails;
    for (const k of forecastKeys) {
        if (queueLeft <= 0) break;
        const fb = forecastMap[k];
        const take = Math.min(queueLeft, Math.max(0, emailCap - fb.emails));
        fb.emails += take;
        totals.emails_forecast_total += take;
        if (k <= week7EndYmd) totals.emails_forecast_7d += take;
        queueLeft -= take;
    }
    totals.emails_queued = deferredEmails;

    totals.prospects_contacted = contactedPhones.size;
    totals.sms_cost_usd = Number(totals.sms_cost_usd.toFixed(2));

    // Leads hunted in range
    leadsSnap.forEach(doc => {
        const l = doc.data();
        const iso = toIso(l.created_at);
        const ymd = ymdOf(iso);
        if (!ymd || ymd < fromYmd || ymd > toYmd) return;
        totals.leads_hunted++;
        if (l.phone_type === 'landline' || l.sms_eligible === false) totals.leads_landline++;
        else if (l.phone_type === 'mobile') totals.leads_mobile++;
        const bk = bucketKey(ymd, gran);
        if (seriesMap[bk]) seriesMap[bk].leads_hunted++;
    });

    const denom = Math.max(1, totals.prospects_contacted);
    const rates = {
        replyRate: Number(((totals.replies / denom) * 100).toFixed(2)),
        stopRate: Number(((totals.opt_outs / denom) * 100).toFixed(2)),
        meetingRate: Number(((totals.meetings / denom) * 100).toFixed(2)),
        avgSegments: totals.sms_sent ? Number((totals.sms_segments / totals.sms_sent).toFixed(2)) : 1,
        gsm7Pct: totals.sms_sent ? Number((((totals.sms_sent - totals.sms_unicode) / totals.sms_sent) * 100).toFixed(1)) : 100
    };

    const result = {
        range: { from: fromYmd, to: toYmd, granularity: gran, forecastDays: fDays },
        totals,
        rates,
        series: bucketKeys.map(k => seriesMap[k]),
        forecast: forecastKeys.map(k => forecastMap[k]),
        bySequence: Object.values(bySequence).filter(s => s.smsSent + s.emailsSent + s.replies + s.meetings > 0).sort((a, b) => (b.smsSent + b.emailsSent) - (a.smsSent + a.emailsSent)),
        bySenderNumber: Object.values(bySenderNumber).sort((a, b) => b.sent - a.sent),
        byStepNumber,
        sequencesList: Object.entries(seqNames).map(([id, name]) => ({ id, name })),
        poolStats
    };

    statsCache.set(cacheKey, { at: Date.now(), data: result });
    return result;
}

async function getCustomCharts() {
    const snap = await db.collection('settings').doc('prospection_custom_charts').get();
    if (snap.exists && Array.isArray(snap.data()?.charts)) {
        return snap.data().charts;
    }
    return DEFAULT_CUSTOM_CHARTS;
}

async function saveCustomChart(chart) {
    const charts = await getCustomCharts();
    const id = chart.id && String(chart.id).trim() ? String(chart.id).trim().slice(0, 60) : `chart_${Date.now()}`;
    const clean = {
        id,
        title: String(chart.title || 'Graphique personnalisé').trim().slice(0, 80),
        type: ['line', 'area', 'bar', 'stacked', 'doughnut'].includes(chart.type) ? chart.type : 'bar',
        metrics: (Array.isArray(chart.metrics) ? chart.metrics : ['sms_sent']).slice(0, 3).map(m => String(m).slice(0, 40)),
        granularity: ['day', 'week', 'month'].includes(chart.granularity) ? chart.granularity : 'day',
        dateMode: ['global', '7d', '14d', '30d', '90d', 'custom'].includes(chart.dateMode) ? chart.dateMode : 'global',
        from: /^\d{4}-\d{2}-\d{2}$/.test(String(chart.from || '')) ? chart.from : '',
        to: /^\d{4}-\d{2}-\d{2}$/.test(String(chart.to || '')) ? chart.to : '',
        country: ['ALL', 'US', 'CA'].includes(chart.country) ? chart.country : 'ALL',
        updatedAt: new Date().toISOString()
    };
    const idx = charts.findIndex(c => c.id === id);
    const next = [...charts];
    if (idx >= 0) next[idx] = clean;
    else next.push(clean);
    await db.collection('settings').doc('prospection_custom_charts').set({ charts: next, updatedAt: new Date().toISOString() }, { merge: true });
    return next;
}

async function deleteCustomChart(id) {
    const charts = await getCustomCharts();
    const next = charts.filter(c => c.id !== id);
    await db.collection('settings').doc('prospection_custom_charts').set({ charts: next, updatedAt: new Date().toISOString() }, { merge: true });
    return next;
}

async function getDashboardKpiPrefs() {
    const snap = await db.collection('settings').doc('dashboard_prospection_kpis').get();
    if (snap.exists) return { ...DEFAULT_DASHBOARD_KPIS, ...snap.data() };
    return { ...DEFAULT_DASHBOARD_KPIS };
}

async function saveDashboardKpiPrefs(prefs = {}) {
    const allowed = ['sms_sent', 'sms_telnyx', 'sms_twilio', 'emails_sent', 'sms_forecast_today', 'sms_forecast_7d', 'emails_forecast_7d', 'replies', 'reply_rate', 'stop_rate', 'meetings', 'sms_cost_usd', 'leads_hunted'];
    const selected = (Array.isArray(prefs.selected) ? prefs.selected : DEFAULT_DASHBOARD_KPIS.selected)
        .filter(k => allowed.includes(k)).slice(0, 8);
    const periodDays = [7, 14, 30, 90].includes(Number(prefs.periodDays)) ? Number(prefs.periodDays) : 7;
    const clean = { periodDays, selected: selected.length ? selected : DEFAULT_DASHBOARD_KPIS.selected, updatedAt: new Date().toISOString() };
    await db.collection('settings').doc('dashboard_prospection_kpis').set(clean, { merge: true });
    return clean;
}

module.exports = {
    computeProspectionStats,
    projectWaitingSteps,
    getCustomCharts,
    saveCustomChart,
    deleteCustomChart,
    getDashboardKpiPrefs,
    saveDashboardKpiPrefs
};
