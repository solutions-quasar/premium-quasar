/** Google PageSpeed Insights (Lighthouse): 4 scores and the Core Web Vitals, phone and computer. */
const axios = require('axios');
const CATS = ['performance', 'accessibility', 'best-practices', 'seo'];
const METRICS = { fcp: 'first-contentful-paint', lcp: 'largest-contentful-paint', tbt: 'total-blocking-time', cls: 'cumulative-layout-shift', si: 'speed-index' };

function parse(data) {
    const lh = data?.lighthouseResult;
    if (!lh || lh.runtimeError?.code && lh.runtimeError.code !== 'NO_ERROR' || !lh.categories) return null;
    const scores = {};
    for (const c of CATS) { const s = lh.categories[c]?.score; scores[c] = typeof s === 'number' ? Math.round(s * 100) : null; }
    const metrics = {};
    for (const [k, id] of Object.entries(METRICS)) { const a = lh.audits?.[id]; metrics[k] = typeof a?.numericValue === 'number' ? { value: a.numericValue, text: a.displayValue || '', score: a.score } : null; }
    const issues = Object.values(lh.audits || {}).filter(a => typeof a.score === 'number' && a.score < 0.9 && (a.details?.overallSavingsMs > 100 || a.scoreDisplayMode === 'binary'))
        .sort((a, b) => (b.details?.overallSavingsMs || 0) - (a.details?.overallSavingsMs || 0)).slice(0, 12)
        .map(a => ({ id: a.id, title: a.title, savingsMs: Math.round(a.details?.overallSavingsMs || 0), text: a.displayValue || '' }));
    // Real visitors (Chrome field data, 75th percentile over 28 days): this page, else the whole site. Only sites with enough traffic.
    const pick = (x) => (x?.metrics?.LARGEST_CONTENTFUL_PAINT_MS ? x : null);
    const own = pick(data.loadingExperience), f = own || pick(data.originLoadingExperience);
    const m = (k) => f?.metrics?.[k]?.percentile ?? null;
    const field = f ? { lcpMs: m('LARGEST_CONTENTFUL_PAINT_MS'), inpMs: m('INTERACTION_TO_NEXT_PAINT'), cls: m('CUMULATIVE_LAYOUT_SHIFT_SCORE') === null ? null : m('CUMULATIVE_LAYOUT_SHIFT_SCORE') / 100, scope: own && !own.origin_fallback ? 'page' : 'site' } : null;
    return { scores, metrics, issues, field, testedUrl: lh.finalDisplayedUrl || lh.finalUrl || '', at: lh.fetchTime || '' };
}
async function run(url, strategy, key) {
    let last = '';
    for (let i = 0; i < 2; i++) {
        try {
            const p = new URLSearchParams({ url, strategy, key });
            CATS.forEach(c => p.append('category', c));
            const r = await axios.get(`https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${p}`, { headers: { Referer: 'https://solutionsquasar.ca/' }, timeout: 90000 });
            const out = parse(r.data);
            if (out && out.scores.performance !== null) return out;
            last = r.data?.lighthouseResult?.runtimeError?.code || 'no score';
        } catch (e) { last = String(e.response?.data?.error?.message || e.message).slice(0, 160); if (e.response?.status === 403) break; }
    }
    return { error: last };
}
async function pageSpeed(url, key) {
    if (!key) return { mobile: { error: 'no key' }, desktop: { error: 'no key' } };
    const [mobile, desktop] = await Promise.all([run(url, 'mobile', key), run(url, 'desktop', key)]);
    return { mobile, desktop };
}
module.exports = { pageSpeed, parse };
