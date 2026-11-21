/**
 * Visit tracking of the video page and the demo site (what the prospect opened, watched, clicked).
 * Server side: erp/backend/demos/tracking.js (POST /api/demos/:id/track).
 *
 * Not tracked: the team (flag set by the ERP on this domain, or a link with ?staff=1) and automated browsers
 * (the video renderer records the demo site with a headless browser).
 * The personal link of a sending (?r=<sendId>) is remembered for the visit, so "Explore the demo" from the video
 * page counts for the same sending.
 */
const qs = new URLSearchParams(location.search);
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } };
const sstore = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (_) { return null; } };
if (qs.get('staff') === '1') store('qStaff', '1');

export const isStaff = () => store('qStaff') === '1' || navigator.webdriver === true || /HeadlessChrome/.test(navigator.userAgent);

/** Personal sending id of this visit (from the link, or from the page visited just before in this tab). */
export function sendRef(demoId) {
    const r = qs.get('r');
    if (r && /^[A-Za-z0-9]{15,30}$/.test(r)) { sstore(`qr:${demoId}`, r); return r; }
    return sstore(`qr:${demoId}`) || '';
}

/**
 * Starts tracking one visit. kind: 'video' | 'site'. Returns { event(type, data), beacon(type, data) } — no-ops for the team.
 */
export function startVisit(demoId, kind, api = '') {
    const noop = { event() { }, beacon() { }, active: false };
    if (!demoId || isStaff()) return noop;
    const s = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
    const r = sendRef(demoId);
    const url = `${api}/api/demos/${encodeURIComponent(demoId)}/track`;
    const payload = (type, data) => JSON.stringify({ s, r, kind, type, ...data });
    // Same browser id as the quote page (one device = one id across the demo, its video and the quote)
    const vid = store('qVid') || store('qVid', Math.random().toString(36).slice(2, 12) + Date.now().toString(36)) || '';
    let ref = '';
    try { const h = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; ref = h && h !== location.hostname.replace(/^www\./, '') ? h : ''; } catch (_) { }
    const first = { vid, ref, lang: (navigator.language || '').slice(0, 10), screen: `${screen.width}×${screen.height}` };
    const event = (type, data = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: payload(type, data), keepalive: true }).catch(() => { });
    const beacon = (type, data = {}) => {
        const body = payload(type, data);
        if (!(navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' })))) event(type, data);
    };
    event('open', first);
    return { event, beacon, active: true };
}

/** Watch time of a <video>: real seconds played, furthest point reached, end. */
export function trackVideo(visit, vid) {
    if (!visit.active || !vid || vid.__tracked) return;
    vid.__tracked = true;
    let watched = 0, maxPos = 0, last = null, started = false, timer = null;
    const data = () => ({ watched: Math.round(watched), pos: Math.round(maxPos), dur: Math.round(vid.duration || 0) });
    vid.addEventListener('timeupdate', () => {
        const t = vid.currentTime;
        // Count only normal playback (not jumps): small steps between two updates
        if (last != null && !vid.paused && t > last && t - last < 1.5) watched += t - last;
        last = t;
        if (t > maxPos && !vid.seeking) maxPos = t;
    });
    vid.addEventListener('seeking', () => { last = null; });
    vid.addEventListener('play', () => {
        if (!started) { started = true; visit.event('play', data()); }
        clearInterval(timer);
        timer = setInterval(() => visit.event('progress', data()), 10000);
    });
    vid.addEventListener('pause', () => { clearInterval(timer); visit.event('progress', data()); });
    vid.addEventListener('ended', () => { clearInterval(timer); maxPos = vid.duration || maxPos; visit.event('ended', data()); });
    const flush = () => { if (started) visit.beacon('progress', data()); };
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}

/** Time spent on the demo site (visible tab only) + how far down the page the visitor scrolled. */
export function trackTime(visit) {
    if (!visit.active) return;
    let seconds = 0, since = document.visibilityState === 'visible' ? Date.now() : 0, depth = 0;
    const total = () => Math.round(seconds + (since ? (Date.now() - since) / 1000 : 0));
    const look = () => { const h = document.documentElement; depth = Math.max(depth, Math.round(100 * Math.min(1, (scrollY + innerHeight) / Math.max(1, h.scrollHeight)))); };
    addEventListener('scroll', look, { passive: true });
    setTimeout(look, 3000);
    setInterval(() => { if (since) visit.event('progress', { seconds: total(), depth }); }, 20000);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') { seconds = total(); since = 0; visit.beacon('progress', { seconds, depth }); }
        else since = Date.now();
    });
    addEventListener('pagehide', () => visit.beacon('progress', { seconds: total(), depth }));
}
