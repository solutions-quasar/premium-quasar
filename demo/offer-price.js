// Price shown on the demos: the website of the Quasar price list (ERP › Ventes › Paramètres), never a copy of it.
// USD: the CAD price at the Bank of Canada daily rate, rounded to the nearest 10 (same rule as the quotes to US clients).
const API = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const round10 = (n) => Math.round(n / 10) * 10;
// Used only until the price list is loaded, or when it cannot be reached
let LIST = { site: 2499, host: 49, rate: 1.43 };
let loading = null;

export function loadOfferPrice(wait = 1500) {
    loading ||= fetch(`${API}/api/quotes/catalog/offer`).then(r => r.json()).then(j => {
        const p = j.prices || {};
        LIST = { site: Number(p.site_launch?.price) || LIST.site, host: Number(p.host_site?.monthly) || LIST.host, rate: Number(j.usdRate) || LIST.rate };
    }).catch(() => { });
    return Promise.race([loading, new Promise(r => setTimeout(r, wait))]);
}

/** { amount, monthly } of the price list in a currency. */
export const catalogPrice = (cur) => (cur === 'USD' ? { amount: round10(LIST.site / LIST.rate), monthly: Math.round(LIST.host / LIST.rate) } : { amount: LIST.site, monthly: LIST.host });

/** Amounts to show: the price list, unless this demo has its own price (pricing.source === 'custom'). */
export function demoPrice(pricing, cur) {
    if (pricing?.source === 'custom' && (Number(pricing.amount) || Number(pricing.monthlyAmount)) > 0) return { amount: Number(pricing.amount) || 0, monthly: Number(pricing.monthlyAmount) || 0, period: pricing.period || 'one-time' };
    return { ...catalogPrice(cur), period: pricing?.period === 'both' ? 'both' : 'one-time' };
}
