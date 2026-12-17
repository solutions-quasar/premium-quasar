// Veo hero video (demos/hero-veo.js) and the Team section (assistant + export). No real Google / Firestore call:
// a fake Vertex client and an in-memory Firestore stand in.
// Run: node --test --test-force-exit erp/backend/test-demo-veo-team.js
const test = require('node:test');
const assert = require('node:assert/strict');
const veo = require('./demos/hero-veo');

// ---------- in-memory Firestore (merge like Firestore: nested objects merged, arrays replaced) ----------
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !Buffer.isBuffer(x);
const merge = (a, b) => { const o = { ...(a || {}) }; for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(o[k]) ? merge(o[k], v) : v; return o; };
function fakeDb(docs) {
    const ref = (id) => ({
        get: async () => ({ exists: !!docs[id], data: () => (docs[id] ? JSON.parse(JSON.stringify(docs[id])) : undefined) }),
        set: async (v, opt) => { docs[id] = opt?.merge ? merge(docs[id], v) : v; }
    });
    return {
        collection: () => ({ doc: ref }),
        runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, v, o) => r.set(v, o) })
    };
}
function setup(docs, responses) {
    const calls = [], saved = [], compressed = [];
    veo._setClient({ request: async (o) => { calls.push(o); const r = responses.shift(); if (r instanceof Error) throw r; return r; } });
    Object.assign(veo._deps, {
        db: () => fakeDb(docs),
        storage: () => ({ bucket: () => ({ file: (p) => ({ save: async (b) => saved.push({ p, size: b.length }), download: async () => [Buffer.from('gcs-video')] }) }) }),
        compress: async (o) => { compressed.push(o); return { url: 'https://cdn/hero.mp4', posterUrl: 'https://cdn/poster.webp', sourceUrl: 'https://cdn/source.mp4', start: 0, end: 8 }; },
        fetchImage: async () => Buffer.from('webp-bytes'),
        toJpeg: async () => Buffer.from('jpeg-bytes')
    });
    return { calls, saved, compressed };
}
const demo = () => ({ clinicName: 'Timeless Beauty', industry: 'medical spa', address: '1000 Main St, Suite 200, Franklin, TN 37064', heroImage: 'https://cdn/hero.webp', services: [{ title: 'Botox' }, { title: 'Facials' }] });

test('prompt: built from the demo (industry, city, services), no text in the video', () => {
    const p = veo.buildPrompt(demo(), { withImage: true });
    assert.match(p, /medical spa in Franklin/);
    assert.match(p, /Botox, Facials/);
    assert.match(p, /photo/);
    assert.match(p, /No text/);
    assert.doesNotMatch(veo.buildPrompt(demo()), /this photo/);
});

test('cost: shown before the run, per generated second', () => {
    assert.deepEqual(veo.estimate('fast'), { quality: 'fast', model: veo.MODELS.fast, seconds: 8, usdPerSecond: veo.PRICE.fast, usd: Math.round(veo.PRICE.fast * 8 * 100) / 100 });
    assert.equal(veo.estimate('standard').usd, Math.round(veo.PRICE.standard * 8 * 100) / 100);
    assert.equal(veo.estimate('fast', 5).seconds, 8);   // only 4, 6 or 8 s
    assert.equal(veo.estimate('fast', 6).seconds, 6);
});

test('request: hero photo sent as the first frame, muted 16:9 720p', () => {
    const b = veo.requestBody({ prompt: 'x', seconds: 8, image: Buffer.from('jpg') });
    assert.equal(b.instances[0].image.bytesBase64Encoded, Buffer.from('jpg').toString('base64'));
    assert.equal(b.instances[0].image.mimeType, 'image/jpeg');
    assert.equal(b.parameters.generateAudio, false);
    assert.equal(b.parameters.aspectRatio, '16:9');
    assert.equal(b.parameters.durationSeconds, 8);
    assert.equal(veo.requestBody({ prompt: 'x' }).instances[0].image, undefined);
});

test('operation result: video bytes, Storage URI, safety refusal, error', () => {
    assert.equal(veo.readOperation({ done: true, response: { videos: [{ bytesBase64Encoded: Buffer.from('mp4').toString('base64') }] } }).video.toString(), 'mp4');
    assert.equal(veo.readOperation({ done: true, response: { videos: [{ gcsUri: 'gs://b/v.mp4' }] } }).gcsUri, 'gs://b/v.mp4');
    assert.match(veo.readOperation({ done: true, response: { raiMediaFilteredCount: 1, raiMediaFilteredReasons: ['person'] } }).error, /filtre de sécurité/);
    assert.match(veo.readOperation({ done: true, error: { message: 'quota' } }).error, /quota/);
});

test('flow: start → still running → done: MP4 stored, compressed, set as the hero video, cost saved', async () => {
    const docs = { d1: demo() };
    const { calls, saved, compressed } = setup(docs, [{ name: 'projects/p/ops/42' }, { done: false }, { done: true, response: { videos: [{ bytesBase64Encoded: Buffer.from('mp4-bytes').toString('base64') }] } }]);
    const job = await veo.start('d1', { email: 'team@x' }, { quality: 'fast', useImage: true });
    assert.equal(job.status, 'running');
    assert.equal(job.withImage, true);
    assert.match(calls[0].url, /veo-3\.1-fast-generate-001:predictLongRunning$/);
    assert.equal(calls[0].data.instances[0].image.bytesBase64Encoded, Buffer.from('jpeg-bytes').toString('base64'));
    await assert.rejects(veo.start('d1', null, {}), /déjà en cours/);   // one at a time

    assert.equal((await veo.poll('d1')).status, 'running');
    assert.match(calls[1].url, /:fetchPredictOperation$/);
    assert.equal(calls[1].data.operationName, 'projects/p/ops/42');

    const done = await veo.poll('d1');
    assert.equal(done.status, 'done');
    assert.equal(saved.length, 1);
    assert.match(saved[0].p, /^demos\/raw-videos\/veo-d1-\d+\.mp4$/);
    assert.equal(compressed[0].storagePath, saved[0].p);
    assert.equal(compressed[0].keepSource, true);
    assert.equal(docs.d1.heroVideo, 'https://cdn/hero.mp4');
    assert.equal(docs.d1.heroVideoSource, 'https://cdn/source.mp4');
    assert.equal(docs.d1.heroImage, 'https://cdn/hero.webp');   // the photo stays
    assert.equal(docs.d1.heroVeo.costUsd, veo.estimate('fast').usd);
    assert.equal(docs.d1.heroVeo.previous, '');
    assert.equal(calls.length, 3);                                // start + 2 polls; finished: no more calls
    assert.equal((await veo.poll('d1')).status, 'done');
    assert.equal(calls.length, 3);
});

test('flow: refused by the safety filter → error, not billed, hero video unchanged', async () => {
    const docs = { d2: { ...demo(), heroVideo: 'https://cdn/old.mp4' } };
    setup(docs, [{ name: 'ops/1' }, { done: true, response: { raiMediaFilteredCount: 1 } }]);
    await veo.start('d2', null, { useImage: false });
    const j = await veo.poll('d2');
    assert.equal(j.status, 'error');
    assert.equal(j.costUsd, undefined);
    assert.equal(docs.d2.heroVideo, 'https://cdn/old.mp4');
});

test('missing API: info says what is needed, start refuses (nothing faked)', async () => {
    const off = Object.assign(new Error('x'), { response: { data: { error: { code: 403, message: 'Vertex AI API has not been used in project 1 before or it is disabled.' } } } });
    const docs = { d3: demo() };
    setup(docs, [off, off]);
    const info = await veo.info('d3');
    assert.equal(info.available, false);
    assert.match(info.missing, /Vertex AI API/);
    assert.equal(info.hasImage, true);
    assert.ok(info.estimates.fast.usd > 0);
    await assert.rejects(veo.start('d3', null, { useImage: false }), /Vertex AI API/);
    assert.equal(docs.d3.heroVeo, undefined);
});

// ---------- Team ----------
test('team: the assistant keeps real members only, photos from the allowed images', () => {
    const { _sanitize } = require('./demos/assistant');
    const allowed = new Set(['https://cdn/julie.jpg']);
    const v = _sanitize('team', JSON.stringify([
        { name: 'Dr. Julie Roy', role: 'Founder', role_fr: 'Fundadora', bio: 'x'.repeat(900), bio_fr: 'Odontóloga.', photo: 'https://cdn/julie.jpg' },
        { name: 'Marc Tremblay', role: 'Hygienist', role_fr: '', bio: '', bio_fr: '', photo: 'https://stock/fake-face.jpg' },
        { name: '', role: 'Assistant', role_fr: '', bio: '', bio_fr: '', photo: '' }
    ]), { allowed, google: null, fonts: [], copyKeys: [], current: {}, heroes: [] });
    assert.equal(v.length, 2);
    assert.equal(v[0].photo, 'https://cdn/julie.jpg');
    assert.equal(v[0].bio.length, 500);
    assert.equal(v[1].photo, '');          // a photo not from the business: dropped
    assert.deepEqual(_sanitize('team', '[]', { allowed }), []);
    assert.equal(_sanitize('team', '"x"', { allowed }), undefined);
});

test('team: part of the exported site', () => {
    const { _CONTENT } = require('./demos/export');
    assert.ok(_CONTENT.includes('team'));
});
