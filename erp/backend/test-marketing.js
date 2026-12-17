/**
 * Tests of the Marketing module: automatic check, budget caps, library statuses (no Firestore, no OpenAI).
 *   cd erp/backend && node --test --test-force-exit test-marketing.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { check, detectLang } = require('./marketing/guard');
const budget = require('./marketing/budget');
const { moveError, cleanSchedule } = require('./marketing/library');

const meme = (top, bottom = '', extra = {}) => ({ kind: 'meme', spec: { caption: '', hashtags: [], meme: { template: 'classic', top, bottom, left: '', right: '' } }, ...extra });
const codes = (g) => g.issues.map(i => `${i.level}:${i.code}`);

test('un mème propre passe sans alerte', () => {
    const g = check(meme('Quand un client appelle à 22 h', 'Et que l\'agent prend le rendez-vous', { lang: 'fr', market: 'ca' }));
    assert.equal(g.ok, true, JSON.stringify(g.issues));
});

test('statistique inventée : erreur, pourcentage : alerte', () => {
    const g = check(meme('Selon une étude, 73 % des clients partent', 'Ne les perdez plus'));
    assert.ok(codes(g).includes('error:claim'));
    assert.ok(codes(g).includes('warn:figure'));
    assert.equal(g.ok, false);
    assert.ok(g.errors >= 1);
});

test('24/7, un numéro de téléphone et une année ne sont pas des chiffres à vérifier', () => {
    const g = check(meme('Votre site date de 2012 ?', 'On répond 24/7 au 506 555 0123'));
    assert.ok(!codes(g).includes('warn:figure'), JSON.stringify(g.issues));
});

test('prix et multiplicateur sont signalés', () => {
    const g = check({ kind: 'post', spec: { caption: '', hashtags: [], post: { platform: 'facebook', text: 'Un site à 499 $ qui ramène 3 fois plus d\'appels.' } } });
    const msgs = g.issues.filter(i => i.code === 'figure').map(i => i.message).join(' ');
    assert.match(msgs, /prix/);
    assert.match(msgs, /multiplicateur/);
});

test('jargon : SEO signalé, « roi » en minuscules ne l\'est pas', () => {
    assert.ok(codes(check(meme('Votre SEO est mort', ''))).includes('warn:jargon'));
    assert.ok(!codes(check(meme('Le client est roi', ''))).includes('warn:jargon'));
    assert.ok(codes(check(meme('Le client est roi', ''), { bannedWords: ['client'] })).includes('warn:jargon'));
});

test('marché américain : le français est bloqué', () => {
    const g = check(meme('Quand vous manquez les appels de vos clients le soir', 'Et que votre site ne répond pas', { lang: 'fr', market: 'us' }));
    assert.ok(codes(g).includes('error:lang'));
    const en = check(meme('When you miss your customers calls at night', 'And your website does not answer', { lang: 'en', market: 'us' }));
    assert.ok(!codes(en).includes('error:lang'), JSON.stringify(en.issues));
});

test('langue détectée différente de la langue déclarée : alerte', () => {
    assert.equal(detectLang('When you miss the calls of your customers and the website is old'), 'en');
    assert.equal(detectLang('Cuando pierde las llamadas de sus clientes por la noche y su sitio es viejo'), 'es');
    assert.equal(detectLang('Trop court'), null);
    const g = check(meme('When you miss the calls of your customers at night', 'and your website is old', { lang: 'es' }));
    assert.ok(codes(g).includes('warn:lang'));
});

test('vidéo : citation, chiffre de scène, texte trop long, fin sans appel à l\'action', () => {
    const g = check({ kind: 'video', spec: { caption: '', hashtags: [], video: { scenes: [
        { type: 'hook', title: 'Une accroche beaucoup beaucoup trop longue pour être lue en deux secondes', sub: '', items: [], value: '' },
        { type: 'stat', title: 'de clients en plus', sub: '', items: [], value: '62 %' },
        { type: 'stat', title: 'toujours là', sub: '', items: [], value: '24/7' },
        { type: 'quote', title: 'Meilleur service en ville', sub: 'Marie', items: [], value: '' }
    ] } } });
    const c = codes(g);
    assert.ok(c.includes('warn:length'));
    assert.ok(c.includes('warn:quote'));
    assert.ok(c.includes('warn:structure'));
    assert.equal(g.issues.filter(i => i.code === 'figure' && /62/.test(i.message)).length >= 1, true);
    assert.equal(g.issues.some(i => i.code === 'figure' && /24\/7/.test(i.message)), false);
});

test('publication vide : erreur', () => {
    const g = check({ kind: 'post', spec: { caption: '', hashtags: [], post: { platform: 'facebook', text: '' } } });
    assert.ok(codes(g).includes('error:empty'));
});

test('budget : coût d\'une réponse et d\'une image, plafonds', () => {
    const usd = budget.responseCost({ usage: { input_tokens: 10000, input_tokens_details: { cached_tokens: 2000 }, output_tokens: 1000 } });
    assert.equal(usd, Math.round((8000 * 5 + 2000 * 0.5 + 1000 * 30) / 1e6 * 10000) / 10000);
    assert.ok(budget.imageCost('portrait') > budget.imageCost('square'));
    const s = { monthlyBudgetUsd: 10, dailyBudgetUsd: 2 };
    assert.equal(budget.overCap({ day: 1.99, month: 9 }, s), null);
    assert.match(budget.overCap({ day: 2, month: 9 }, s), /jour/);
    assert.match(budget.overCap({ day: 0, month: 10 }, s), /mois/);
    assert.match(budget.overCap({ day: 0, month: 0 }, { monthlyBudgetUsd: 0, dailyBudgetUsd: 5 }), /mois/);
});

test('budget : réglages nettoyés, jour à l\'heure de Moncton', () => {
    const s = budget.cleanSettings({ monthlyBudgetUsd: '40', dailyBudgetUsd: -3, bannedWords: 'synergie, disruptif\n\n' });
    assert.deepEqual(s, { monthlyBudgetUsd: 40, dailyBudgetUsd: 0, bannedWords: ['synergie', 'disruptif'] });
    // 2026-12-08 02:00 UTC = 2026-12-07 22:00 à Moncton (UTC-4)
    assert.equal(budget.dayKey(new Date('2026-12-08T02:00:00Z')), '2026-12-07');
    assert.equal(budget.monthKey(new Date('2026-12-08T02:00:00Z')), '2026-12');
});

test('statuts : parcours permis et refusés', () => {
    const clean = { guard: { errors: 0, warnings: 0 } }, warn = { guard: { errors: 0, warnings: 2 } }, bad = { guard: { errors: 1, warnings: 0 } };
    assert.equal(moveError({ ...clean }, 'review'), null);                          // ancien contenu sans statut = brouillon
    assert.match(moveError({ ...bad, status: 'draft' }, 'review'), /erreurs/);
    assert.match(moveError({ ...clean, status: 'draft' }, 'approved'), /Impossible/);
    assert.equal(moveError({ ...clean, status: 'review' }, 'approved'), null);
    assert.match(moveError({ ...warn, status: 'review' }, 'approved'), /J'ai vérifié/);
    assert.equal(moveError({ ...warn, status: 'review' }, 'approved', { ack: true }), null);
    assert.match(moveError({ ...clean, status: 'review' }, 'rejected'), /raison/);
    assert.equal(moveError({ ...clean, status: 'review' }, 'rejected', { reason: 'Trop vendeur' }), null);
    assert.equal(moveError({ ...clean, status: 'approved' }, 'published'), null);
    assert.match(moveError({ ...clean, status: 'draft' }, 'published'), /Impossible/);
});

test('calendrier : date validée, réseau par défaut', () => {
    assert.equal(cleanSchedule(null), null);
    assert.deepEqual(cleanSchedule({ date: '2026-12-15', channel: 'instagram' }), { date: '2026-12-15', time: '', channel: 'instagram' });
    assert.deepEqual(cleanSchedule({ date: '2026-12-15', channel: 'myspace' }), { date: '2026-12-15', time: '', channel: 'facebook' });
    assert.throws(() => cleanSchedule({ date: '15/12/2026' }), /Date invalide/);
});

// ---------- "Créer" : lots (batch.js) ----------
const batch = require('./marketing/batch');

test('lot : plateformes et types permis', () => {
    assert.equal(batch.rulesFor('meme', 'facebook').label, 'Facebook');
    assert.throws(() => batch.rulesFor('meme', 'youtube'), /YouTube ne prend pas/);
    assert.throws(() => batch.rulesFor('post', 'instagram'), /Instagram ne prend pas/);
    assert.equal(batch.formatOf('image', 'instagram'), 'portrait');
    assert.equal(batch.formatOf('video', 'youtube'), 'vertical');
});

test('lot : langues selon le marché (jamais de français aux États-Unis)', () => {
    assert.deepEqual(batch.langsFor(['fr', 'en'], 'us'), ['en']);
    assert.deepEqual(batch.langsFor([], 'us'), ['en']);
    assert.deepEqual(batch.langsFor(['en', 'es', 'en'], 'us'), ['en', 'es']);
    assert.deepEqual(batch.langsFor(undefined, 'ca'), ['fr']);
});

test('lot : dates réparties, week-ends sautés', () => {
    assert.deepEqual(batch.planDates({ start: '2026-12-10', everyDays: 1 }, 3), ['2026-12-10', '2026-12-11', '2026-12-12']);
    // 2026-12-11 is a Friday: next ones skip Saturday and Sunday
    assert.deepEqual(batch.planDates({ start: '2026-12-11', everyDays: 1, skipWeekends: true }, 3), ['2026-12-11', '2026-12-14', '2026-12-15']);
    assert.deepEqual(batch.planDates({ start: '2026-12-01', everyDays: 2 }, 2), ['2026-12-01', '2026-12-03']);
    assert.throws(() => batch.planDates({ start: 'demain' }, 2), /Date de début invalide/);
});

test('lot : estimation avec et sans images', () => {
    const sans = batch.estimate({ jobs: 30, images: false, type: 'meme', platform: 'facebook' });
    const avec = batch.estimate({ jobs: 30, images: true, type: 'meme', platform: 'facebook' });
    assert.equal(sans.usd, Math.round(30 * batch.EST.text * 100) / 100);
    assert.ok(avec.usd > sans.usd);
    assert.equal(batch.estimate({ jobs: 5, images: true, type: 'video', platform: 'youtube' }).usd, Math.round(5 * batch.EST.text * 100) / 100);
});

test('calendrier : heure gardée si valide', () => {
    assert.equal(cleanSchedule({ date: '2026-12-10', time: '09:30' }).time, '09:30');
    assert.equal(cleanSchedule({ date: '2026-12-10', time: '25:00' }).time, '');
});

test('contrôle : le titre publié (YouTube) est vérifié', () => {
    const g = check({ kind: 'video', lang: 'fr', spec: { title: 'Le n° 1 du SEO à Moncton', caption: '', hashtags: [], video: { scenes: [{ type: 'cta', title: 'Appelez-nous', sub: '', items: [] }] } } });
    assert.ok(g.issues.some(i => i.field === 'titre'), JSON.stringify(g.issues));
});

// ---------- vidéo voix off ----------
test('voix off : la narration est contrôlée comme le texte à l\'écran', () => {
    const g = check({ kind: 'video', lang: 'en', market: 'us', spec: { caption: '', hashtags: [], video: { narrated: true, scenes: [
        { type: 'hook', title: 'Missed calls at night?', sub: '', items: [], narration: 'According to a study, 73% of callers never call back.' },
        { type: 'cta', title: 'Try it today', sub: 'solutionsquasar.ca', items: [], narration: 'Visit solutionsquasar.ca to try it.' }] } } });
    assert.ok(g.issues.some(i => i.field === 'scene 1 (voix)' && i.level === 'error'), JSON.stringify(g.issues));
    assert.ok(g.issues.some(i => i.field === 'scene 1 (voix)' && i.code === 'figure'));
});

test('voix off : estimation (texte + voix + images de scène) et anglais seulement', () => {
    const avec = batch.estimate({ jobs: 10, images: true, type: 'story', platform: 'youtube' });
    const sans = batch.estimate({ jobs: 10, images: false, type: 'story', platform: 'youtube' });
    assert.equal(sans.usd, Math.round(10 * (batch.EST.story + batch.EST.voice) * 100) / 100);
    assert.ok(avec.usd > sans.usd);
    assert.equal(batch.rulesFor('story', 'youtube').label, 'YouTube');
    assert.equal(batch.formatOf('story', 'instagram'), 'vertical');
});

test('voix off : durée d\'un MP3 lue par ffmpeg', async () => {
    const { durationOf } = require('./marketing/voice');
    const os = require('os'), path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
    const f = path.join(os.tmpdir(), `mk-test-${Date.now()}.mp3`);
    execFileSync(require('ffmpeg-static'), ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2.5', '-q:a', '5', f], { stdio: 'ignore' });
    const sec = await durationOf(f); fs.rmSync(f);
    assert.ok(Math.abs(sec - 2.5) < 0.15, String(sec));
});

// ---------- vidéo personnages ----------
const cartoon = require('./marketing/cartoon');
const sceneOf = (beat, extra = {}) => ({ beat, title: '', sub: '', chip: '', burst: '', value: '', speaker: '', line: '', cast: [], ...extra });

test('personnages : un épisode nettoyé commence par l\'accroche et finit par la fin', () => {
    const ep = cartoon.clean({ owner: 'tony', theme: 'gold', title: 'Ep', caption: 'c', hashtags: ['#Open house'], scenes: [
        sceneOf('chaos', { title: 'Open house', speaker: 'tony', line: 'Not now!' }),
        sceneOf('talk', { speaker: 'nobody', line: 'Hi', cast: [{ id: 'q', mood: 'ko', pose: 'juggle' }, { id: 'zorro', mood: 'happy', pose: 'idle' }] })] });
    assert.equal(ep.video.style, 'cartoon');
    assert.equal(ep.video.owner, 'tony');
    assert.deepEqual(ep.video.scenes.map(s => s.beat), ['hook', 'chaos', 'talk', 'payoff']);
    assert.equal(ep.video.scenes[1].narration, 'Not now!');
    assert.equal(ep.video.scenes[2].speaker, 'tony');   // unknown speaker → the owner says it
    assert.deepEqual(ep.video.scenes[2].cast, [{ id: 'q', mood: 'happy', pose: 'idle' }]);   // Q has no "ko" mood, unknown characters dropped
    assert.deepEqual(ep.hashtags, ['Openhouse']);
});

test('personnages : nouvelles industries (retraités hors de l IA, mentions légales, règles de pub)', () => {
    assert.deepEqual(cartoon.OWNERS, ['dave', 'linda', 'nina', 'tony', 'marcus', 'priya', 'frank']);
    assert.ok(!cartoon.PEOPLE.includes('walter') && cartoon.VOICES.walter);   // old episodes keep their voice
    assert.equal(cartoon.clean({ owner: 'marco', scenes: [] }).video.owner, 'dave');
    assert.match(cartoon.clean({ owner: 'linda', caption: 'Hurt in a crash?', scenes: [] }).caption, /^Attorney Advertising. /);
    assert.match(cartoon.clean({ owner: 'marcus', caption: 'Call Marcus.', scenes: [] }).caption, /NMLS #____ · Equal Housing Opportunity/);
    const g = (owner, scenes, caption = '') => check({ kind: 'video', lang: 'en', market: 'us', spec: { caption, hashtags: [], video: { style: 'cartoon', owner, scenes } } });
    const codes = (r) => r.issues.filter(i => i.code === 'regulated' || i.code === 'todo').map(i => i.level + ':' + i.code);
    assert.deepEqual(codes(g('marcus', [{ beat: 'hook', type: 'hook', burst: 'RING!' }, { beat: 'payoff', type: 'hook', title: 'Rates as low as 5.9%', chip: 'Guaranteed approval' }], 'NMLS #____')),
        ['error:todo', 'error:regulated', 'error:regulated']);
    assert.ok(codes(g('linda', [{ beat: 'realcall', type: 'hook', callPath: 'x.mp3', callOk: true }, { beat: 'payoff', type: 'hook', title: "We'll win your case" }])).filter(c => c === 'error:regulated').length === 2);
    assert.ok(codes(g('tony', [{ beat: 'payoff', type: 'hook', title: 'Perfect for young families' }])).includes('error:regulated'));
    assert.ok(codes(g('nina', [{ beat: 'payoff', type: 'hook', title: 'Look 10 years younger' }])).includes('warn:regulated'));
    assert.deepEqual(codes(g('dave', [{ beat: 'realcall', type: 'hook', callPath: 'x.mp3', callOk: true }, { beat: 'payoff', type: 'hook', title: 'Dave gets his evening back.' }])), []);
});

test('personnages : chaque personnage a sa voix, différente des autres', () => {
    const ids = Object.keys(cartoon.CAST);
    assert.equal(new Set(ids.map(id => cartoon.VOICES[id])).size, ids.length);
    for (const id of ids) assert.match(cartoon.VOICES[id], /^Telnyx\.Ultra\./);
});

test('personnages : contrôle (bandeau et cri vérifiés, fin attendue, accord pour un vrai appel)', () => {
    const v = (scenes) => check({ kind: 'video', lang: 'en', market: 'us', spec: { caption: '', hashtags: [], video: { style: 'cartoon', scenes } } });
    const ok = v([{ beat: 'hook', type: 'hook', burst: 'RING!' }, { beat: 'payoff', type: 'hook', title: 'Dave relaxes.', chip: 'Solutions Quasar' }]);
    assert.ok(!ok.issues.some(i => i.code === 'structure'), JSON.stringify(ok.issues));
    const bad = v([{ beat: 'magic', type: 'hook', chip: '3x more bookings' }, { beat: 'realcall', type: 'hook', callPath: 'marketing/calls/x/y.mp3', callOk: false }]);
    assert.ok(bad.issues.some(i => i.code === 'structure'));
    assert.ok(bad.issues.some(i => i.code === 'consent' && i.level === 'error'));
    assert.ok(bad.issues.some(i => i.field === 'scene 1' && i.code === 'figure'), JSON.stringify(bad.issues));
});

test('personnages : type de lot, anglais seulement, estimation', () => {
    assert.equal(batch.rulesFor('cartoon', 'instagram').label, 'Instagram');
    assert.equal(batch.formatOf('cartoon', 'youtube'), 'vertical');
    assert.equal(batch.estimate({ jobs: 4, type: 'cartoon', platform: 'facebook' }).usd, Math.round(4 * (batch.EST.story + batch.EST.voice) * 100) / 100);
    assert.equal(batch.TYPES.cartoon.kind, 'video');
});

// ---------- conversation SMS ----------
const sms = require('./marketing/sms');

test('conversation SMS : nettoyée en vidéo (accroche, textos, fin)', () => {
    const c = sms.clean({ title: 't', caption: 'c', hashtags: ['#Dentist'], contact: 'Bright Smile Dental', theme: 'dark', hook: '11 p.m.', time: '11:02 p.m.',
        messages: [{ from: 'customer', text: 'Are you open Saturday?' }, { from: 'q', text: 'Yes, 9 to noon. Want me to book you?' }, { from: 'q', text: '' }], endTitle: 'Every text answered.', endChip: '' });
    assert.equal(c.video.style, 'sms');
    assert.equal(c.video.theme, 'dark');
    assert.deepEqual(c.video.scenes.map(s => s.sms), ['intro', 'in', 'out', 'end']);
    assert.equal(c.video.scenes[3].chip, 'Solutions Quasar · solutionsquasar.ca');
});

test('conversation SMS : chaque texto est contrôlé, une réponse de Q est obligatoire', () => {
    const v = (scenes) => check({ kind: 'video', lang: 'en', market: 'us', spec: { caption: '', hashtags: [], video: { style: 'sms', scenes } } });
    const bad = v([{ sms: 'intro', title: 'Hi' }, { sms: 'in', text: 'How much?' }, { sms: 'end', title: 'Bye', chip: 'x' }]);
    assert.ok(bad.issues.some(i => i.code === 'empty' && i.level === 'error'));
    const price = v([{ sms: 'in', text: 'How much?' }, { sms: 'out', text: 'Only $49, 3x cheaper than others!' }, { sms: 'end', title: 'Bye' }]);
    assert.ok(price.issues.some(i => i.field === 'texto 1'), JSON.stringify(price.issues));
    assert.ok(!price.issues.some(i => i.code === 'structure'));
});

test('conversation SMS : type de lot, toutes les langues permises', () => {
    assert.equal(batch.rulesFor('sms', 'youtube').label, 'YouTube');
    assert.equal(batch.formatOf('sms', 'facebook'), 'vertical');
    assert.deepEqual(batch.langsFor(['fr', 'en', 'es'], 'us'), ['en', 'es']);
});

test('conversation SMS : un propriétaire écrit à Quasar (objections), le contact est toujours Quasar', () => {
    const c = sms.clean({ contact: 'Fake Co', messages: [{ from: 'customer', text: 'Why you?' }, { from: 'q', text: 'Good question!' }] }, { audience: 'quasar' });
    assert.equal(c.video.contact, 'Solutions Quasar');
    assert.match(sms.rulesFor('quasar'), /PROPRIÉTAIRE DE PME/);
    assert.ok(sms.OBJECTIONS.some(o => /IA/.test(o)));
    assert.equal(sms.rulesFor('client'), sms.rules);
});

// ---------- illustrations des motion graphics ----------
test('motion graphic : l illustration de chaque scène est gardée si elle existe, retirée sinon', () => {
    const { _clean, ART_KEYS } = require('./marketing/index');
    const v = _clean([{ kind: 'video', video: { scenes: [{ type: 'hook', title: 'a', art: 'clock' }, { type: 'bullets', title: 'b', art: 'unicorn' }, { type: 'cta', title: 'c', art: '' }] } }])[0].video;
    assert.deepEqual(v.scenes.map(s => s.art || ''), ['clock', '', '']);
    assert.ok(ART_KEYS.includes('calendar') && ART_KEYS.includes('robot') && ART_KEYS.length >= 12);
});
// ---------- vidéo pixel art ----------
const pixel = require('./marketing/pixel');
test('pixel art : le niveau se lit toujours obstacles → power-up Q → combo → drapeau', () => {
    const c = pixel.clean({ owner: 'frank', theme: 'night', world: '4-15', day: 'tax season', hook: 'Frank vs. April.', caption: 'c', hashtags: ['#tax time'],
        levels: [{ kind: 'combo', title: 'Booked.' }, { kind: 'run', title: 'Shoebox of receipts', label: 'Receipts', enemy: 'paper', hit: true }, { kind: 'run', title: 'Boss', label: 'Tax season', enemy: 'boss', hit: false }, { kind: 'run', title: 'x', label: 'y', enemy: 'dragon', hit: false }],
        endTitle: 'Frank gets his evenings back.', endChip: '' });
    assert.deepEqual(c.video.scenes.map(s => s.px), ['select', 'start', 'run', 'run', 'run', 'powerup', 'combo', 'goal']);
    assert.equal(c.video.style, 'pixel'); assert.equal(c.video.day, 'TAX SEASON'); assert.equal(c.video.theme, 'night');
    assert.equal(c.video.scenes[4].enemy, 'phone');   // unknown sprite → phone
    assert.match(c.video.scenes[7].chip, /solutionsquasar\.ca/);
    assert.equal(pixel.clean({ owner: 'walter', levels: [] }).video.owner, 'dave');   // retired owners are not offered
    assert.ok(!/mario|mushroom|champignon/i.test(JSON.stringify(c)));
});
test('pixel art : le décor suit le métier (couvreur sur le toit puis dans son pick-up)', () => {
    const c = pixel.clean({ owner: 'dave', job: 'roofer', levels: [{ kind: 'run', place: 'roof', title: 'a', enemy: 'phone' }, { kind: 'run', place: 'drive', title: 'b', enemy: 'missed', hit: true },
        { kind: 'run', place: 'court', title: 'c' }, { kind: 'powerup', place: 'drive' }, { kind: 'combo', place: 'site' }] });
    assert.equal(c.video.job, 'ROOFER');
    assert.deepEqual(c.video.scenes.map(s => s.place || ''), ['', 'roof', 'roof', 'drive', 'roof', 'drive', 'site', 'site']);   // a court is not a roofer's place
    const l = pixel.clean({ owner: 'linda', levels: [{ kind: 'run', place: 'roof' }] });
    assert.ok(l.video.scenes.slice(1).every(s => pixel.FAMILY_PLACES.legal.includes(s.place)));
    assert.match(pixel.rules, /roofer/i); assert.ok(pixel.rules.includes('contractors (dave) : roof, drive'));
});
test('pixel art : contrôle (fin attendue, power-up, étiquettes vérifiées)', () => {
    const g = (scenes) => check({ kind: 'video', lang: 'en', market: 'us', spec: { caption: '', hashtags: [], video: { style: 'pixel', owner: 'tony', scenes } } });
    const ok = g([{ px: 'start', title: 'Tony vs. Saturday.' }, { px: 'run', title: 'Open house.', label: 'Five calls', enemy: 'phone' }, { px: 'powerup', title: 'Q!' }, { px: 'goal', title: 'Weekend.', chip: 'Solutions Quasar' }]);
    assert.ok(!ok.issues.some(i => i.code === 'structure'), JSON.stringify(ok.issues));
    const bad = g([{ px: 'run', title: 'x', label: 'Perfect for young families', enemy: 'phone' }]);
    assert.equal(bad.issues.filter(i => i.code === 'structure').length, 2);
    assert.ok(bad.issues.some(i => i.code === 'regulated' && i.level === 'error'));
});

// ---------- histoire illustrée ----------
const tale = require('./marketing/tale');
const shot = (x = {}) => ({ kind: 'person', who: 'owner', emotion: 'worried', gesture: 'tool', prop: 'none', propText: '', propState: 'none', big: false, bubble: '', title: 'Hands full.', bg: 'sky', accent: false, voice: 'Dave is under a sink.', ...x });
test('histoire illustrée : les plans de l\'IA deviennent une vidéo { style tale } qui finit toujours par la fin', () => {
    const c = tale.clean({ owner: 'dave', title: 't', caption: 'c', hashtags: ['#plumber life'], shots: [
        shot(), shot({ kind: 'prop', prop: 'phone', propState: 'ringing', propText: '3', bubble: 'Missed call', title: 'Ring.|Ring.' }),
        shot({ kind: 'q', bubble: 'Hi! What\'s leaking?' }), shot({ kind: 'q' }), shot({ emotion: 'bogus', gesture: 'dance', bg: 'neon', prop: 'leak', big: true })] });
    const s = c.video.scenes;
    assert.equal(c.video.style, 'tale'); assert.equal(c.video.owner, 'dave'); assert.equal(c.video.narrated, true);
    assert.equal(s.filter(x => x.st === 'q').length, 1);   // Q answers once
    assert.equal(s[s.length - 1].st, 'end');   // the end card is added when missing
    assert.equal(s[1].title, 'Ring.\nRing.'); assert.deepEqual(s[1].prop, { kind: 'phone', text: '3', state: 'ringing' });
    const odd = s[3]; assert.equal(odd.emotion, 'neutral'); assert.equal(odd.gesture, 'none'); assert.equal(odd.bg, 'sky'); assert.equal(odd.prop.big, true);
    assert.deepEqual(c.hashtags, ['plumberlife']);
    assert.equal(tale.clean({ owner: 'walter', shots: [] }).video.owner, 'dave');   // retired owners are not offered
});
test('histoire illustrée : contrôle (bulles vérifiées, fin et Q attendus)', () => {
    const g = (scenes) => check({ kind: 'video', lang: 'en', market: 'us', spec: { caption: '', hashtags: [], video: { style: 'tale', owner: 'dave', scenes } } });
    const ok = g([{ st: 'person', title: 'No answer.', bubble: 'Voicemail...', narration: 'She calls Dave. Voicemail.' }, { st: 'q', title: 'Q answers.', bubble: 'Hi!', narration: 'Q answers every call.' }, { st: 'end', title: 'Every call,\nanswered.', narration: 'Every call, answered.' }]);
    assert.deepEqual(codes(ok).filter(c => c !== 'warn:lang'), [], JSON.stringify(ok.issues));
    const bad = g([{ st: 'person', title: 'Booked.', bubble: '73% more bookings guaranteed every single day', narration: 'x' }]);
    assert.ok(codes(bad).includes('warn:structure'));
    assert.ok(bad.issues.some(i => i.field === 'scene 1' && i.code === 'length'));
    assert.ok(bad.issues.some(i => i.field === 'scene 1' && (i.code === 'figure' || i.code === 'claim')));
});
