// USD → CAD at the Bank of Canada daily rate (team screens only), kept 6 h in the tab. null when unavailable.
const KEY = 'qe_fx_usdcad';
export async function usdCadRate() {
    try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.at < 6 * 3600e3) return c.rate; } catch (_) { }
    try {
        const o = (await fetch('https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1').then(r => r.json())).observations?.[0];
        const rate = Number(o?.FXUSDCAD?.v);
        if (!(rate > 0)) return null;
        try { sessionStorage.setItem(KEY, JSON.stringify({ rate, date: o.d, at: Date.now() })); } catch (_) { }
        return rate;
    } catch (_) { return null; }
}
