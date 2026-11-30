/** Shared helpers of the lead audit: facts, hosts, safe public URLs. */
const dns = require('dns').promises;
const net = require('net');
const { detectDirectoryPlatform } = require('../directory-detector');

const nowIso = () => new Date().toISOString();
const str = (v, max = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Business name to compare: "&" = "and", no legal suffix. */
const nameKey = (s) => norm(String(s || '').replace(/&/g, ' and ')).replace(/\b(inc|llc|ltd|ltee|corp|co|enr)\b/g, '').replace(/\s+/g, ' ').trim();
const phone10 = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const hostOf = (u) => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase(); } catch (_) { return ''; } };
const sameSite = (a, b) => { const x = hostOf(a), y = hostOf(b); return !!x && !!y && (x === y || x.endsWith('.' + y) || y.endsWith('.' + x)); };
const SOCIAL = ['facebook.com', 'fb.com', 'instagram.com', 'linkedin.com', 'tiktok.com', 'youtube.com', 'x.com', 'twitter.com', 'linktr.ee', 'pinterest.com'];
const LISTS = ['yelp.com', 'yelp.ca', 'tripadvisor.com', 'bbb.org', 'reddit.com', 'wikipedia.org', 'google.com', 'mapquest.com', 'indeed.com', 'groupon.com', 'threebestrated.com', 'healthgrades.com', 'zocdoc.com', 'realself.com', 'webmd.com', 'ratemds.com', 'angi.com', 'thumbtack.com', 'expertise.com', 'amazon.com', 'quora.com', 'classpass.com', 'zillow.com', 'realtor.com', 'realtor.ca', 'redfin.com', 'trulia.com', 'homes.com', 'movoto.com', 'homelight.com', 'fastexpert.com', 'centris.ca', 'houzz.com', 'homeadvisor.com', 'bark.com', 'avvo.com', 'justia.com', 'findlaw.com', 'birdeye.com', 'nextdoor.com', 'pinterest.ca', 'youtube.com', 'sunlife.ca', 'canpages.ca', 'fqm.qc.ca', 'rmpq.ca'];
// Page builders for listings: a page there is a directory profile, not the business's own site
const PROFILES = ['wheree.com', 'business.site', 'edan.io', 'cmac.ws'];
const inList = (h, list) => list.some(d => h === d || h.endsWith('.' + d));

/** Kind of a lead's URL: 'none' | 'social' | 'directory' | 'site'. Only KNOWN platforms count as directories
 *  (the detector's path guesses would misread a business's own /clinic/... page). */
function urlKind(u) {
    const h = hostOf(u);
    if (!h || !h.includes('.')) return { kind: 'none' };
    if (inList(h, SOCIAL)) return { kind: 'social', platform: h };
    if (inList(h, PROFILES)) return { kind: 'directory', platform: h.split('.').slice(-2).join('.') };
    const d = detectDirectoryPlatform(/^https?:/i.test(u) ? u : `https://${u}`);
    if (d.isDirectory && (h !== d.domain || d.platformName !== h.split('.')[0].toUpperCase())) return { kind: 'directory', platform: d.platformName };
    return { kind: 'site' };
}
/** A competitor is a business's own site, never a directory, a list or a social network. */
const isBusinessSite = (u) => urlKind(u).kind === 'site' && !inList(hostOf(u), LISTS) && !/\.(gov|edu)$/.test(hostOf(u));

const privateIp = (ip) => {
    if (net.isIPv6(ip)) { const l = ip.toLowerCase(); return l === '::1' || l === '::' || /^(fc|fd|fe[89ab])/.test(l) || (l.startsWith('::ffff:') && (!net.isIPv4(l.slice(7)) || privateIp(l.slice(7)))); }
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
};
const dnsCache = new Map();
/** 'ok' | 'private' | 'notfound' | 'error': a lead's URL must never reach the server's own network. */
async function hostStatus(u) {
    let h; try { const p = new URL(u); if (!/^https?:$/.test(p.protocol)) return 'private'; h = p.hostname.replace(/^\[|\]$/g, ''); } catch (_) { return 'error'; }
    if (dnsCache.has(h)) return dnsCache.get(h);
    let st;
    try { const ips = net.isIP(h) ? [h] : (await dns.lookup(h, { all: true })).map(x => x.address); st = ips.some(privateIp) ? 'private' : 'ok'; }
    catch (e) { st = e.code === 'ENOTFOUND' ? 'notfound' : 'error'; }
    if (dnsCache.size > 2000) dnsCache.clear();
    if (st !== 'error') dnsCache.set(h, st);
    return st;
}

/** Fact list. status: measured | observed | estimated | web (found by Perplexity, page checked) | unavailable */
function factList() {
    const list = [];
    const add = (id, section, label, value, { status = 'measured', source = '', evidence = '', good = null } = {}) => {
        if (value === null || value === undefined || value === '') status = 'unavailable';
        const off = status === 'unavailable';
        list.push({ id, section, label, value: off ? null : value, status, source, evidence: str(evidence, 500), good: off ? null : good ?? null, at: nowIso() });
    };
    return { list, add };
}
module.exports = { nowIso, str, norm, nameKey, phone10, hostOf, sameSite, urlKind, isBusinessSite, hostStatus, privateIp, factList };
