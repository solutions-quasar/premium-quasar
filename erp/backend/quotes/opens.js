/**
 * Who opened a quote: every open of the client page is logged in quotes/{id}/opens/{openId}
 *   { at, vid, device, staff, counted, geo, secs, depth, reached[] }
 * - Opens by the team (browser flagged by the ERP, or a draft) are logged but not counted.
 * - Devices are grouped by a random visitor id kept by the browser (quote.views.devices[vid]).
 * - The page sends the time spent and how far the client scrolled (ping).
 */
const { admin } = require('../firebase-admin');
const nowIso = () => new Date().toISOString();

const BOT = /bot|crawl|spider|preview|slurp|facebookexternalhit|HeadlessChrome|Lighthouse|GoogleImageProxy|python|curl|wget|axios|node-fetch/i;

function deviceLabel(ua = '') {
    const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android' : 'Tablette Android')
        : /Windows/.test(ua) ? 'Windows' : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Appareil inconnu';
    const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /FBAN|FBAV|Instagram/.test(ua) ? 'app Facebook/Instagram'
        : /GSA\//.test(ua) ? 'app Google' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
    return br ? `${os} · ${br}` : os;
}

// Location only when the hosting layer provides it (no external lookup of the visitor's address)
function geoOf(h = {}) {
    const city = h['x-appengine-city'] && h['x-appengine-city'] !== '?' ? h['x-appengine-city'] : '';
    const region = h['x-appengine-region'] && h['x-appengine-region'] !== '?' ? String(h['x-appengine-region']).toUpperCase() : '';
    const country = h['x-country-code'] || (h['x-appengine-country'] !== 'ZZ' ? h['x-appengine-country'] : '') || '';
    const label = [city.replace(/(^|\s)\S/g, c => c.toUpperCase()), region, country].filter(Boolean).join(', ');
    return label || null;
}

const cleanVid = (v) => String(v || '').replace(/[^\w-]/g, '').slice(0, 40);

/** Logs one open; returns { openId, counted }. */
async function recordOpen(ref, quote, { staff = false, vid = '', ua = '', headers = {} } = {}) {
    vid = cleanVid(vid);
    const bot = BOT.test(ua);
    const draft = !quote.sentAt;
    const counted = !staff && !bot && !draft;
    const device = deviceLabel(ua);
    const geo = geoOf(headers);
    const openRef = ref.collection('opens').doc();
    await openRef.set({ at: nowIso(), vid: vid || null, device, geo, staff: !!staff, bot, draft, counted, secs: 0, depth: 0, reached: [] });
    const views = quote.views || {};
    const devices = { ...(views.devices || {}) };
    let newDevice = false;
    if (counted) {
        const key = vid || `ua_${device.replace(/\W+/g, '_')}`;
        newDevice = !devices[key];
        if (newDevice && Object.keys(devices).length >= 20) delete devices[Object.keys(devices)[0]];
        const d = devices[key] || { device, firstAt: nowIso(), count: 0 };
        devices[key] = { ...d, device, geo: geo || d.geo || null, count: (d.count || 0) + 1, lastAt: nowIso() };
        await ref.set({ views: { count: (views.count || 0) + 1, firstAt: views.firstAt || nowIso(), lastAt: nowIso(), devices } }, { merge: true });
    } else if (staff) {
        await ref.set({ views: { staffCount: (views.staffCount || 0) + 1, staffLastAt: nowIso() } }, { merge: true });
    }
    return { openId: openRef.id, counted, first: counted && !views.count, newDevice: counted && newDevice && !!views.count, device, geo };
}

/** Time on page + scroll depth sent by the page (sendBeacon). Only grows. */
async function ping(ref, { openId, secs, depth, reached } = {}) {
    if (!/^[\w]{10,40}$/.test(String(openId || ''))) return;
    const o = ref.collection('opens').doc(String(openId));
    const cur = (await o.get()).data();
    if (!cur) return;
    const s = Math.max(cur.secs || 0, Math.min(6 * 3600, Math.round(Number(secs) || 0)));
    const d = Math.max(cur.depth || 0, Math.min(100, Math.round(Number(depth) || 0)));
    const r = [...new Set([...(cur.reached || []), ...(Array.isArray(reached) ? reached : []).map(x => String(x).slice(0, 20)).filter(x => /^[\w-]+$/.test(x))])].slice(0, 12);
    await o.set({ secs: s, depth: d, reached: r, lastPingAt: nowIso() }, { merge: true });
}

async function listOpens(ref) {
    const s = await ref.collection('opens').orderBy('at', 'desc').limit(200).get();
    return s.docs.map(d => ({ id: d.id, ...d.data() }));
}

/** Back to zero (the past opens, the team's included, are deleted). */
async function resetOpens(ref) {
    const s = await ref.collection('opens').get();
    const b = admin.firestore().batch();
    s.docs.slice(0, 450).forEach(d => b.delete(d.ref));
    await b.commit();
    await ref.update({ views: { count: 0, devices: {}, resetAt: nowIso() } });
}

module.exports = { recordOpen, ping, listOpens, resetOpens, deviceLabel, geoOf };
