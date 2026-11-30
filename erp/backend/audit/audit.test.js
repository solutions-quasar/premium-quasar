// node --test audit/   (no network, no Firestore)
const test = require('node:test');
const a = require('node:assert');
const { urlKind, sameSite, isBusinessSite, privateIp, hostStatus } = require('./util');
const { bookingOf, blocksAll } = require('./site');
const { buildFacts, scores } = require('./facts');
const { verify } = require('./context');
const { parse } = require('./pagespeed');
const P = (o) => ({ url: 'https://x.com/', depth: 0, frames: [], links: [], scripts: [], buttons: [], forms: [], ...o });

test('kinds of URL', () => {
    a.equal(urlKind('').kind, 'none'); a.equal(urlKind('https://www.facebook.com/abc').kind, 'social');
    a.equal(urlKind('https://www.fresha.com/a/b').kind, 'directory'); a.equal(urlKind('https://clinic-own.com/clinic/montreal').kind, 'site');
    a.ok(sameSite('https://www.a.com/x', 'a.com')); a.ok(!sameSite('https://nota.com', 'https://a.com')); a.ok(!isBusinessSite('https://www.yelp.com/biz/x'));
});
test('never reaches the private network', async () => {
    for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.1.1', '172.20.0.1', '::1', '::ffff:10.0.0.1', '::ffff:7f00:1']) a.ok(privateIp(ip), ip);
    a.ok(!privateIp('8.8.8.8')); a.equal(await hostStatus('http://169.254.169.254/x'), 'private'); a.equal(await hostStatus('file:///etc/passwd'), 'private');
});
test('booking', () => {
    a.equal(bookingOf([P({ links: [{ href: 'https://www.vagaro.com/abc', text: 'Go' }] })]).state, 'online');
    a.equal(bookingOf([P({ frames: ['https://calendly.com/a'] })]).depth, 0);
    a.equal(bookingOf([P({ links: [{ href: 'https://x.com/contact', text: 'Book Now' }] })]).state, 'link');
    a.equal(bookingOf([P({ links: [{ href: 'https://x.com/facebook.com', text: 'Our facebook page' }, { href: 'https://medical.com/', text: 'Blog' }] })]).state, 'not_found');
    a.equal(bookingOf([P({ forms: [{ date: true, contact: true }] })]).state, 'form');
});
test('robots.txt', () => {
    a.ok(blocksAll('User-agent: *\nDisallow: /')); a.ok(!blocksAll('User-agent: *\nDisallow: /wp-admin/')); a.ok(!blocksAll('User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow:'));
    a.ok(blocksAll('User-agent: GoogleBot\nUser-agent: *\nDisallow: /'));
});
test('a failed measure is unavailable: no value, no score', () => {
    const f = buildFacts({ kind: 'site', site: { state: 'blocked', reason: 'HTTP 403' }, speed: { mobile: { error: 'x' }, desktop: { error: 'x' } }, serp: { keywords: [{ keyword: 'k', position: null, complete: false, depth: 0, error: 'quota', maps: { position: null, checked: 0, error: 'quota' } }] } });
    for (const x of f.filter(x => x.id !== 'site.state')) { a.equal(x.status, 'unavailable', x.id); a.equal(x.value, null); a.equal(x.good, null); }
    for (const s of Object.values(scores(f))) a.equal(s, null);
});
test('no website: one short report, no website facts', () => {
    const f = buildFacts({ kind: 'no_website', place: { rating: 4.8, reviews: 20, hours: true, status: 'OPERATIONAL' }, serp: { keywords: [] } });
    a.ok(!f.some(x => /^(seo|mobile|speed|conv|track)\./.test(x.id))); a.equal(f.find(x => x.id === 'gbp.website').value, false);
});
test('nothing without a source is listed (volume, backlinks, Search Console)', () => {
    const f = buildFacts({ kind: 'site', site: { state: 'blocked' }, serp: { keywords: [{ keyword: 'k', position: 4, depth: 10, complete: true, maps: { position: 1, checked: 10 } }] } });
    a.ok(!f.some(x => /volume|backlinks|track\.gsc/.test(x.id))); a.equal(f.find(x => x.id === 'kw.1').value, 4);
});
test('web context keeps only what the right page proves', async () => {
    const lead = { business_name: 'Glow Spa', city: 'Laval', phone: '514-555-1234' };
    const pages = { 'https://ok.com/a': 'Glow Spa Laval (514) 555-1234. Founded in 2012 by Ann Roy.', 'https://other.com/a': 'Glow Spa Boston. Founded in 2012 by Ann Roy.' };
    const r = await verify({ decisionMaker: { name: 'Ann Roy', role: 'Owner', url: 'https://other.com/a' }, facts: [{ text: 'x', quote: 'Founded in 2012', url: 'https://ok.com/a' }, { text: 'y', quote: 'Won a big award', url: 'https://ok.com/a' }, { text: 'z', quote: 'Founded in 2012', url: 'https://other.com/a' }], profiles: [{ name: 'p', url: 'https://gone.com' }] }, lead, '', u => pages[u] || '');
    a.equal(r.facts.length, 1); a.equal(r.decisionMaker, null); a.equal(r.profiles.length, 0); a.equal(r.rejected, 4);
});
test('pagespeed: an errored run is not a zero', () => {
    a.equal(parse({ lighthouseResult: { runtimeError: { code: 'NO_FCP' }, categories: { performance: { score: 0 } } } }), null);
    a.equal(parse({ lighthouseResult: { categories: { performance: { score: 0.42 } }, audits: {} } }).scores.performance, 42);
});
test('index absence, FAQ text and listing builders are not conclusions', () => {
    const f = buildFacts({ kind: 'site', site: { state: 'blocked' }, indexed: false, serp: { keywords: [] } });
    a.equal(f.find(x => x.id === 'seo.indexed').status, 'unavailable');
    a.equal(bookingOf([P({ buttons: ['How do I book a consultation?'] })]).state, 'not_found');
    a.equal(bookingOf([P({ links: [{ href: 'https://www.yocale.com/x', text: 'Book Now' }] })]).state, 'online');
    a.equal(urlKind('https://abc.wheree.com').kind, 'directory');
});
test('positions: median and range; absent needs every read', () => {
    const { combine } = require('./serp');
    const r = (position, o = {}) => ({ position, depth: 28, complete: true, error: '', url: position ? 'u' : '', ...o });
    let c = combine([r(6), r(16), r(3)]); a.equal(c.position, 6); a.deepEqual(c.range, [3, 16]); a.equal(c.stable, false);
    c = combine([r(4), r(5), r(4)]); a.equal(c.position, 4); a.equal(c.stable, true);
    c = combine([r(null), r(null), r(12)]); a.equal(c.position, 12); a.equal(c.stable, false);
    c = combine([r(null), r(null), r(null)]); a.equal(c.position, null); a.equal(c.complete, true);
    c = combine([r(null), r(null), r(null, { error: 'quota' })]); a.equal(c.complete, false);
    c = combine([r(null, { error: 'quota' })]); a.equal(c.error, 'quota'); a.equal(c.complete, false);
});
test('a listing that links to Facebook is not linked to a website', () => {
    const f = buildFacts({ kind: 'no_website', place: { rating: 5, website: 'https://m.facebook.com/x', hours: true }, serp: { keywords: [] } });
    a.equal(f.find(x => x.id === 'gbp.website').good, false); a.equal(scores(f).local, null);
});
test('an unstable position is shown as a range, not as one number, and not scored', () => {
    const k = { keyword: 'k', position: 10, stable: false, reads: [10, null, null], depth: 25, complete: true, maps: { position: 1, checked: 10 } };
    const f = buildFacts({ kind: 'site', site: { state: 'blocked' }, serp: { keywords: [k, k, k] } });
    a.equal(f.find(x => x.id === 'kw.1').value, 'variable : 10, absent, absent'); a.equal(f.find(x => x.id === 'kw.1').good, null); a.equal(scores(f).keywords, null);
});
test('Maps: absent needs three clean reads; a lead pointing to a duplicate uses the real listing', () => {
    const { combineMaps } = require('./serp'), { mainListing, sameBusiness } = require('./local');
    const m = (position, checked = 20, error = '') => ({ maps: { position, checked, error, top: [] } });
    a.equal(combineMaps([m(null), m(8), m(13)]).position, 8); a.equal(combineMaps([m(null), m(null), m(null)]).checked, 20);
    a.equal(combineMaps([m(null), m(null), m(null, 0, 'x')]).checked, 0);
    const old = { id: 'o', name: 'Atlas Heating & Air Conditioning', reviews: 4, website: '', address: 'Augusta, GA', phone: '(706) 855-7921' }, real = { id: 'r', name: 'Atlas Heating and Air Conditioning Inc', reviews: 2310, website: 'https://atlasaugusta.com/?x', address: '411 Beverly Rd, Augusta, GA', phone: '(706) 303-0091' };
    const lead = { business_name: 'Atlas Heating & Air Conditioning', website: 'https://www.atlasaugusta.com', phone: '7068557921' };
    a.ok(sameBusiness(real, { lead, place: old, siteUrl: '', city: 'Augusta' })); a.equal(mainListing([old, real], lead.website).id, 'r');
    a.ok(!sameBusiness({ ...real, name: 'Other', website: 'https://z.com' }, { lead, place: old, siteUrl: '', city: 'Augusta' }));
});
test('a slow-network simulation is never scored nor measured', () => {
    const f = buildFacts({ kind: 'site', site: { state: 'ok', finalUrl: 'x' }, speed: { mobile: { scores: { performance: 10 }, metrics: { lcp: { value: 17900, text: '17.9 s', score: 0 } }, field: null }, desktop: {} }, serp: { keywords: [] } });
    a.equal(f.find(x => x.id === 'speed.mobile.lcp').status, 'estimated'); a.equal(scores(f).technical, null);
});
test('no Serper credits: said as such, never as "no keyword" and never as absent from Google', () => {
    const f = buildFacts({ kind: 'site', site: { state: 'blocked' }, serp: { error: 'Crédits Serper épuisés : recharger le compte serper.dev' } });
    const k = f.find(x => x.id === 'kw.none');
    a.equal(k.status, 'unavailable'); a.match(k.evidence, /Crédits Serper/); a.ok(!f.some(x => x.id === 'kw.1'));
});
