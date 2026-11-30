// node --test audit/   (no network)
const test = require('node:test');
const a = require('node:assert');
const { brakes, questions, problems, plainScript } = require('./script');
const fact = (id, value, o = {}) => ({ id, value, status: 'measured', ...o });
const base = (o = {}) => ({ identity: 'ok', kind: 'site', presence: { url: 'https://x.com/' }, place: { website: 'https://x.com', rating: 4.8, reviews: 20 }, site: { state: 'ok', partial: false, booking: { state: 'online', platform: 'vagaro.com' }, contactForm: {}, tracking: ['GA'] }, speed: { mobile: { metrics: { lcp: { value: 17900 } }, field: { lcpMs: 5200 } } }, serp: { keywords: [] }, facts: [fact('speed.real.lcp', '5.2 s')], ...o });

test('brakes only come from facts that were read', () => {
    a.deepEqual(brakes(base()).map(b => b.id), ['speed']);
    a.deepEqual(brakes(base({ facts: [fact('speed.real.lcp', null, { status: 'unavailable' })] })), []);
    a.deepEqual(brakes(base({ speed: { mobile: { metrics: { lcp: { value: 17900 } }, field: null } }, facts: [fact('speed.mobile.lcp', '17.9 s')] })), []); // simulation only: never said
    a.deepEqual(brakes(base({ identity: 'unverified' })), []);
    a.deepEqual(brakes(base({ identity: 'unverified', place: { website: '', checked: true }, facts: [fact('gbp.website', false), fact('speed.mobile.lcp', '9 s')] })).map(b => b.id), ['gbp']);
});
test('no booking is only said when the whole site was read', () => {
    const site = { state: 'ok', booking: { state: 'not_found' }, contactForm: {}, tracking: [] }, facts = [fact('conv.booking', 'non trouvée')];
    a.ok(brakes(base({ site: { ...site, partial: false }, facts })).some(b => b.id === 'booking'));
    a.ok(!brakes(base({ site: { ...site, partial: true }, facts })).some(b => b.id === 'booking'));
});
test('a position that moves is never said', () => {
    const kw = (o) => ({ serp: { keywords: [1, 2].map(() => ({ keyword: 'k', depth: 28, maps: { position: 1, checked: 10 }, ...o })) }, facts: [fact('kw.1', 'x'), fact('kw.2', 'x')] });
    a.ok(!brakes(base(kw({ position: 18, stable: false, complete: true }))).length);
    a.ok(brakes(base(kw({ position: 18, stable: true, complete: true, maps: { position: 8, checked: 20 } }))).length);
    a.ok(brakes(base(kw({ position: null, stable: true, complete: true, maps: { position: 8, checked: 20 } }))).length); a.ok(!brakes(base(kw({ position: null, stable: true, complete: true, maps: { position: 2, checked: 20 } }))).length);
    a.ok(!brakes(base(kw({ position: null, stable: false, complete: false }))).length);
});
test('a script with an invented number, promise or demo is refused', () => {
    const list = brakes(base()), ok = plainScript({ lead: { business_name: 'Shop' }, list, lang: 'en', hasDemo: false });
    const p = (o, hasDemo = false) => problems({ ...ok, ...o }, { list, hasDemo });
    a.deepEqual(p({}), []); a.deepEqual(problems(plainScript({ lead: {}, list, lang: 'fr' }), { list }), []);
    a.ok(p({ observation: 'You get 450 visits' }).length); a.ok(p({ solution: 'We guarantee results' }).length); a.ok(p({ observation: 'You are losing clients' }).length);
    a.ok(p({ close: 'I built you a homepage.' }).length); a.deepEqual(p({ close: 'I built you a demo. 15 minutes?' }, true), []); a.deepEqual(p({ close: 'I have a demo of your new website to show you. 15 minutes?' }), []); a.ok(p({ close: '15 minutes tomorrow?' }).length);
    a.ok(p({ opening: 'Hi, quick question?' }).length); a.ok(p({ close: '' }).length);
});
test('questions: possible decision maker is asked, never asserted', () => {
    const q = questions(base({ web: { decisionMaker: { name: 'Ann Roy' } } }), brakes(base()), 'abc');
    a.match(q[0].en, /Am I speaking with Ann Roy\?/); a.ok(q.length <= 5 && q.every(x => x.id && x.fr && x.en));
});
test('speed that Google does not call poor is not said', () => {
    a.deepEqual(brakes(base({ speed: { mobile: { field: { lcpMs: 3200 } } }, facts: [fact('speed.real.lcp', '3.2 s')] })), []);
});
test('category comes from measures only', () => {
    const { categoryOf } = require('./script');
    a.equal(categoryOf(base({ kind: 'no_website' }), []), 'NO_WEBSITE'); a.equal(categoryOf(base({ site: { state: 'blocked' } }), []), null); a.equal(categoryOf(base({ identity: 'unverified' }), []), null);
    a.equal(categoryOf(base(), [{ id: 'chat' }]), 'GOOD_SITE'); a.equal(categoryOf(base(), [{ id: 'maps' }]), 'BAD_RANKING'); a.equal(categoryOf(base(), [{ id: 'tel' }]), 'DATED_DESIGN');
});
test('Maps absence and Google absence need more than one search', () => {
    const k = (position, maps) => ({ keyword: 'k', depth: 28, position, stable: true, complete: true, basis: 'site', maps: { position: maps, checked: 20 } });
    const au = (...ks) => base({ place: { website: 'https://x.com', checked: true }, serp: { keywords: ks }, facts: [1, 2, 3].flatMap(i => [fact('kw.' + i, 'x'), fact('kw.' + i + '.maps', 'x')]) });
    const ids = (x) => brakes(x).map(b => b.id);
    a.ok(!ids(au(k(5, null), k(5, 13), k(5, 8))).includes('maps')); a.ok(ids(au(k(5, null), k(5, null), k(5, null))).includes('maps'));
    a.ok(!ids(au(k(null, 9), k(5, 13), k(5, 8))).includes('rankings')); a.ok(ids(au(k(null, 9), k(null, 13), k(5, 8))).includes('rankings'));
});
