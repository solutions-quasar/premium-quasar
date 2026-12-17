/**
 * Tests of the email queue: an email that cannot go today (daily cap, emails off) never holds back the SMS
 * after it; it waits in the queue (status DEFERRED) and goes out later, without moving the sequence.
 * No Firestore, no SMS, no email: everything is mocked.
 *   cd erp/backend && node --test --test-force-exit test-email-queue.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

// ---------- In-memory Firestore ----------
const store = new Map();
const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const ARRAY_UNION = Symbol('arrayUnion');
const INCREMENT = Symbol('increment');
const DELETE = Symbol('delete');
// Stands in for the sequenceQueueFields Firestore trigger (index.js): set after each write of a sequence
let onSequenceWrite = null;
const afterWrite = (key) => { if (onSequenceWrite && key.startsWith('sequence_instances/') && store.has(key)) onSequenceWrite(store.get(key)); };
function applyPatch(target, patch) {
    for (const [k, v] of Object.entries(patch)) {
        if (v && v[DELETE]) delete target[k];
        else if (v && v[ARRAY_UNION]) target[k] = [...new Set([...(target[k] || []), ...v[ARRAY_UNION]])];
        else if (v && v[INCREMENT] !== undefined) target[k] = Number(target[k] || 0) + v[INCREMENT];
        else target[k] = clone(v);
    }
}
function docRef(col, id) {
    const key = `${col}/${id}`;
    const ref = {
        id, key,
        get: async () => ({ id, ref, exists: store.has(key), data: () => clone(store.get(key)) }),
        set: async (data, opts) => {
            if (opts?.merge && store.has(key)) applyPatch(store.get(key), data);
            else { const o = {}; applyPatch(o, data); store.set(key, o); }
            afterWrite(key);
        },
        update: async (data) => {
            if (!store.has(key)) throw new Error(`no document ${key}`);
            applyPatch(store.get(key), data);
            afterWrite(key);
        },
        delete: async () => { store.delete(key); }
    };
    return ref;
}
let autoId = 0;
// Queries: where (==, in, <=, <, >=, >), orderBy (docs without the field are left out, like Firestore), startAfter, limit
const OPS = { '==': (a, b) => a === b, 'in': (a, b) => b.includes(a), '<=': (a, b) => a !== undefined && a <= b, '<': (a, b) => a !== undefined && a < b, '>=': (a, b) => a !== undefined && a >= b, '>': (a, b) => a !== undefined && a > b };
function makeQuery(col, st = { filters: [], order: null, after: null, max: Infinity }) {
    const next = (patch) => makeQuery(col, { ...st, ...patch });
    return {
        where: (field, op, value) => next({ filters: [...st.filters, [field, op, value]] }),
        orderBy: (field) => next({ order: field }),
        startAfter: (snap) => next({ after: snap }),
        limit: (n) => next({ max: n }),
        get: async () => {
            let keys = [...store.keys()].filter(k => k.startsWith(`${col}/`) && st.filters.every(([f, op, v]) => OPS[op](store.get(k)[f], v)));
            if (st.order) {
                keys = keys.filter(k => store.get(k)[st.order] !== undefined)
                    .sort((a, b) => String(store.get(a)[st.order]).localeCompare(String(store.get(b)[st.order])) || a.localeCompare(b));
                if (st.after) { const i = keys.indexOf(`${col}/${st.after.id}`); keys = keys.slice(i + 1); }
            }
            const docs = keys.slice(0, st.max)
                .map(k => { const id = k.slice(col.length + 1); const ref = docRef(col, id); return { id, ref, data: () => clone(store.get(k)) }; });
            return { docs, empty: !docs.length, size: docs.length, forEach: (fn) => docs.forEach(fn) };
        }
    };
}
const fakeDb = {
    collection: (col) => ({
        doc: (id) => docRef(col, id),
        add: async (data) => { const r = docRef(col, `auto${++autoId}`); await r.set(data); return r; },
        ...(({ where, orderBy, limit }) => ({ where, orderBy, limit }))(makeQuery(col))
    }),
    batch: () => {
        const ops = [];
        return { update: (ref, data) => ops.push([ref, data]), commit: async () => { for (const [r, d] of ops) await r.update(d); } };
    },
    runTransaction: async (fn) => fn({
        get: (ref) => ref.get(),
        update: (ref, data) => { applyPatch(store.get(ref.key), data); afterWrite(ref.key); },
        set: (ref, data, opts) => ref.set(data, opts),
        delete: (ref) => ref.delete()
    })
};
const fakeAdmin = { firestore: { FieldValue: { arrayUnion: (...v) => ({ [ARRAY_UNION]: v }), increment: (n) => ({ [INCREMENT]: n }), delete: () => ({ [DELETE]: true }) } } };

const mock = (rel, exports) => {
    const file = require.resolve(path.join(__dirname, rel));
    require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
mock('firebase-admin.js', { db: fakeDb, admin: fakeAdmin });
mock('ai-activity-service.js', { log: () => { } });
mock('twilio-service.js', {
    sendSms: async () => { throw new Error('no SMS in tests'); },
    normalizePhone: (p) => String(p || ''),
    getPhoneVariations: (p) => [String(p || '')]
});
mock('phone-validator-service.js', {});
mock('email-alert-service.js', {});

const emailOutreach = require('./email-outreach-service');
let emailsSentToday = 0;
const gmailSent = [];
emailOutreach.sentToday = async () => emailsSentToday;
emailOutreach.countSent = async () => { emailsSentToday++; };
emailOutreach.sendFromQuasarGmail = async (opts) => {
    gmailSent.push(opts);
    return { from: 'quasar@test', gmailId: `g${gmailSent.length}`, messageIdHeader: `<m${gmailSent.length}@test>`, threadId: null };
};

const seq = require('./sms-sequence-service');
onSequenceWrite = (inst) => {
    const want = seq.computeQueueFields(inst);
    for (const [k, v] of Object.entries(want)) { if (v === null) delete inst[k]; else inst[k] = v; }
};
const { projectWaitingSteps } = require('./prospection-stats-service');

// Wednesday 2026-12-09, 11:00 in Toronto: inside the legal window
const NOW = Date.parse('2026-12-09T16:00:00.000Z');
const H = 3600e3;
const iso = (ms) => new Date(ms).toISOString();

function seed({ emailCap = 40, sentToday = 40, emailLive = true, lead = {}, steps, currentStep = 2, status = 'ACTIVE', extra = {} } = {}) {
    store.clear();
    gmailSent.length = 0;
    emailsSentToday = sentToday;
    store.set('settings/sms_sequence_config', { dryRun: false, emailLiveEnabled: emailLive, emailDailyCap: emailCap, emailPerTick: 3, emailPostalAddress: '1 rue Test, Québec', autoSendEnabled: true });
    store.set('sms_sequences/seqA', { name: 'Seq A', targetCountry: 'ALL' });
    store.set('crm_leads/lead1', { business_name: 'Plomberie Test', name: 'Test', phone: '+15145550000', email: 'owner@plomberie.test', public_email: 'owner@plomberie.test', country: 'CA', status: 'CONTACTED', ...lead });
    store.set('sequence_instances/inst1', {
        leadId: 'lead1', sequenceId: 'seqA', sequenceName: 'Seq A', status, currentStep, totalSteps: steps.length,
        timezone: 'America/Toronto', phone: '+15145550000', targetCountry: 'CA', steps, ...extra
    });
    afterWrite('sequence_instances/inst1');
}
const inst = () => store.get('sequence_instances/inst1');
const sms = (n, status, at, delayHours = 24) => ({ stepNumber: n, channel: 'sms', template: 'Bonjour {{name}}', delayHours, status, scheduledFor: iso(at), ...(status === 'SENT' ? { sentAt: iso(at) } : {}) });
const email = (n, status, at, delayHours = 24) => ({ stepNumber: n, channel: 'email', subject: 'Votre site', template: 'Bonjour {{name}}', delayHours, status, scheduledFor: iso(at) });

test.beforeEach((t) => { t.mock.timers.enable({ apis: ['Date'], now: NOW }); });

test('plafond de courriels atteint : le courriel passe en file et le SMS suivant est programmé', async () => {
    const emailDue = NOW - 30 * H;
    seed({ steps: [sms(1, 'SENT', NOW - 60 * H), email(2, 'SCHEDULED', emailDue), sms(3, 'PENDING', NOW - 5 * H, 48)] });
    await seq.executeInstanceStep('inst1', 2);
    const i = inst();
    assert.equal(i.steps[1].status, 'DEFERRED');
    assert.equal(i.steps[1].deferReason, 'email_daily_cap');
    assert.equal(i.currentStep, 3, 'la séquence passe au SMS');
    assert.equal(i.status, 'ACTIVE');
    assert.equal(i.steps[2].status, 'SCHEDULED');
    assert.equal(i.hasDeferredEmail, true);
    // timed from when the email was due, not from now
    const next = Date.parse(i.steps[2].scheduledFor);
    assert.ok(next < NOW + 48 * H, `SMS pas repoussé de 48 h après maintenant (${i.steps[2].scheduledFor})`);
    assert.equal(gmailSent.length, 0, 'aucun courriel envoyé');
});

test('courriels désactivés : même chose, le SMS n\'attend pas', async () => {
    seed({ sentToday: 0, emailLive: false, steps: [sms(1, 'SENT', NOW - 60 * H), email(2, 'SCHEDULED', NOW - H), sms(3, 'PENDING', NOW + H)] });
    await seq.executeInstanceStep('inst1', 2);
    assert.equal(inst().steps[1].status, 'DEFERRED');
    assert.equal(inst().steps[1].deferReason, 'emails_off');
    assert.equal(inst().currentStep, 3);
});

test('dernier pas = courriel (aucun SMS après) : il reste en place et est simplement reporté', async () => {
    seed({ steps: [sms(1, 'SENT', NOW - 60 * H), email(2, 'SCHEDULED', NOW - H)] });
    await seq.executeInstanceStep('inst1', 2);
    assert.equal(inst().steps[1].status, 'SCHEDULED');
    assert.equal(inst().currentStep, 2);
    assert.ok(Date.parse(inst().steps[1].scheduledFor) > NOW);
    assert.notEqual(inst().hasDeferredEmail, true);
});

test('place sous le plafond : le courriel part normalement, sans passer par la file', async () => {
    seed({ sentToday: 5, steps: [sms(1, 'SENT', NOW - 60 * H), email(2, 'SCHEDULED', NOW - H), sms(3, 'PENDING', NOW + 24 * H)] });
    await seq.executeInstanceStep('inst1', 2);
    assert.equal(inst().steps[1].status, 'SENT');
    assert.equal(inst().currentStep, 3);
    assert.equal(gmailSent.length, 1);
});

test('un 2e courriel passe derrière le 1er déjà en file (ordre gardé)', async () => {
    seed({
        sentToday: 5,
        steps: [sms(1, 'SENT', NOW - 200 * H), { ...email(2, 'DEFERRED', NOW - 150 * H), sentAt: iso(NOW - 150 * H) }, sms(3, 'SENT', NOW - 100 * H), email(4, 'SCHEDULED', NOW - H), sms(5, 'PENDING', NOW + 24 * H)],
        currentStep: 4, extra: { hasDeferredEmail: true, deferredEmailSince: iso(NOW - 150 * H) }
    });
    await seq.executeInstanceStep('inst1', 4);
    assert.equal(inst().steps[3].status, 'DEFERRED');
    assert.equal(inst().steps[3].deferReason, 'queue_order');
    assert.equal(gmailSent.length, 0);
});

test('file : le courriel en attente part quand il reste de la place, sans bouger la séquence', async () => {
    seed({
        sentToday: 10,
        steps: [sms(1, 'SENT', NOW - 60 * H), { ...email(2, 'DEFERRED', NOW - 30 * H), sentAt: iso(NOW - 30 * H) }, sms(3, 'SCHEDULED', NOW + 5 * H)],
        currentStep: 3, extra: { hasDeferredEmail: true, deferredEmailSince: iso(NOW - 30 * H) }
    });
    const res = await seq.processDeferredEmails();
    assert.equal(res.sent, 1);
    const i = inst();
    assert.equal(i.steps[1].status, 'SENT');
    assert.equal(i.currentStep, 3, 'la séquence reste sur son SMS');
    assert.equal(i.steps[2].status, 'SCHEDULED');
    assert.equal(i.hasDeferredEmail, false);
    assert.equal(emailsSentToday, 11, 'compté dans le plafond du jour');
    assert.equal(gmailSent[0].to, 'owner@plomberie.test');
});

test('file : séquence terminée normalement, le courriel en attente part quand même', async () => {
    seed({
        sentToday: 0, status: 'COMPLETED', currentStep: 3,
        steps: [sms(1, 'SENT', NOW - 60 * H), { ...email(2, 'DEFERRED', NOW - 30 * H), sentAt: iso(NOW - 30 * H) }, sms(3, 'SENT', NOW - 2 * H)],
        extra: { hasDeferredEmail: true }
    });
    await seq.processDeferredEmails();
    assert.equal(inst().steps[1].status, 'SENT');
    assert.equal(inst().status, 'COMPLETED');
});

test('file : plafond atteint, rien ne part', async () => {
    seed({
        sentToday: 40, currentStep: 3,
        steps: [sms(1, 'SENT', NOW - 60 * H), { ...email(2, 'DEFERRED', NOW - 30 * H) }, sms(3, 'SCHEDULED', NOW + 5 * H)],
        extra: { hasDeferredEmail: true }
    });
    const res = await seq.processDeferredEmails();
    assert.equal(res.capReached, true);
    assert.equal(inst().steps[1].status, 'DEFERRED');
    assert.equal(gmailSent.length, 0);
});

test('file : le prospect a répondu ou la séquence est arrêtée, les courriels en file sont annulés', async () => {
    for (const [lead, status] of [[{ status: 'REPLIED' }, 'ACTIVE'], [{}, 'STOPPED_REPLIED'], [{ smsOptOut: true }, 'ACTIVE']]) {
        seed({
            sentToday: 0, lead, status, currentStep: 3,
            steps: [sms(1, 'SENT', NOW - 60 * H), { ...email(2, 'DEFERRED', NOW - 30 * H) }, sms(3, 'SCHEDULED', NOW + 5 * H)],
            extra: { hasDeferredEmail: true }
        });
        await seq.processDeferredEmails();
        assert.equal(inst().steps[1].status, 'CANCELLED', JSON.stringify({ lead, status }));
        assert.equal(inst().hasDeferredEmail, false);
        assert.equal(gmailSent.length, 0);
    }
});

test('file : adresse devenue invalide (rebond), le courriel sort de la file sans être envoyé', async () => {
    seed({
        sentToday: 0, lead: { emailBounced: true }, currentStep: 3,
        steps: [sms(1, 'SENT', NOW - 60 * H), { ...email(2, 'DEFERRED', NOW - 30 * H) }, sms(3, 'SCHEDULED', NOW + 5 * H)],
        extra: { hasDeferredEmail: true }
    });
    await seq.processDeferredEmails();
    assert.equal(inst().steps[1].status, 'SKIPPED');
    assert.equal(inst().hasDeferredEmail, false);
    assert.equal(gmailSent.length, 0);
});

test('prévision : une étape en retard derrière l\'étape courante n\'est pas comptée aujourd\'hui', () => {
    const now = new Date(NOW);
    const i = {
        currentStep: 2,
        steps: [sms(1, 'SENT', NOW - 200 * H), email(2, 'SCHEDULED', NOW - 100 * H), sms(3, 'PENDING', NOW - 90 * H, 48), sms(4, 'PENDING', NOW - 20 * H, 72)]
    };
    const p = projectWaitingSteps(i, now, seq.calculateStepIntervalHours);
    assert.equal(p[0], undefined, 'étape déjà envoyée');
    assert.equal(p[1], '2026-12-09', 'étape courante en retard = aujourd\'hui');
    assert.ok(p[2] > '2026-12-09', `étape 3 après l'étape 2 (${p[2]})`);
    assert.ok(p[3] > p[2], `étape 4 après l'étape 3 (${p[3]})`);
});

test('réponse du prospect : la séquence terminée avec courriels en file est arrêtée et la file annulée', async () => {
    seed({
        sentToday: 0, status: 'COMPLETED', currentStep: 3,
        steps: [sms(1, 'SENT', NOW - 60 * H), { ...email(2, 'DEFERRED', NOW - 30 * H) }, sms(3, 'SENT', NOW - 2 * H)],
        extra: { hasDeferredEmail: true }
    });
    // reply by SMS: found by phone
    await seq.cancelSequenceOnReply({ phone: '+15145550000' });
    assert.equal(inst().status, 'STOPPED_REPLIED');
    assert.equal(inst().steps[1].status, 'CANCELLED');
    assert.equal(inst().hasDeferredEmail, false);
    await seq.processDeferredEmails();
    assert.equal(gmailSent.length, 0, 'rien ne part après la réponse');
});

test('réponse du prospect : séquence active, le courriel en file et les étapes à venir sont annulés', async () => {
    seed({
        sentToday: 0, currentStep: 3,
        steps: [sms(1, 'SENT', NOW - 60 * H), { ...email(2, 'DEFERRED', NOW - 30 * H) }, sms(3, 'SCHEDULED', NOW + 5 * H)],
        extra: { hasDeferredEmail: true }
    });
    await seq.cancelSequenceOnReply({ leadId: 'lead1' });
    assert.deepEqual(inst().steps.map(s => s.status), ['SENT', 'CANCELLED', 'CANCELLED']);
    await seq.processDeferredEmails();
    assert.equal(gmailSent.length, 0);
});

test('arrêt manuel : la file de courriels d\'une séquence terminée est annulée', async () => {
    seed({
        sentToday: 0, status: 'COMPLETED', currentStep: 3,
        steps: [sms(1, 'SENT', NOW - 60 * H), { ...email(2, 'DEFERRED', NOW - 30 * H) }, sms(3, 'SENT', NOW - 2 * H)],
        extra: { hasDeferredEmail: true }
    });
    await seq.stopLeadSequence({ leadId: 'lead1' });
    assert.equal(inst().status, 'STOPPED_MANUAL');
    assert.equal(inst().steps[1].status, 'CANCELLED');
    await seq.processDeferredEmails();
    assert.equal(gmailSent.length, 0);
});

// ---------- Queue fields: the 2-minute worker reads only the sequences it has something to do on ----------
test('champs de file : étape à venir, envoi bloqué, séquence arrêtée, fil courriel, courriel en file', () => {
    const steps = [sms(1, 'SENT', NOW - 48 * H), sms(2, 'SCHEDULED', NOW + 24 * H)];
    assert.equal(seq.computeQueueFields({ status: 'ACTIVE', currentStep: 2, steps }).nextDueAt, iso(NOW + 24 * H));
    const sending = [sms(1, 'SENT', NOW - 48 * H), { ...sms(2, 'SENDING', NOW - H), claimedAt: iso(NOW - 2 * 60e3) }];
    assert.equal(seq.computeQueueFields({ status: 'ACTIVE', currentStep: 2, steps: sending }).nextDueAt, iso(NOW + 8 * 60e3));
    const stopped = seq.computeQueueFields({ status: 'STOPPED_REPLIED', currentStep: 2, steps, emailThreadId: 't1' });
    assert.deepEqual(stopped, { nextDueAt: null, emailCheckKey: null, deferredKey: null });
    assert.equal(seq.computeQueueFields({ status: 'ACTIVE', currentStep: 2, steps, emailThreadId: 't1' }).emailCheckKey, '');
    assert.equal(seq.computeQueueFields({ status: 'COMPLETED', steps, emailThreadId: 't1', hasDeferredEmail: true, emailCheckedAt: 'x' }).emailCheckKey, 'x');
    assert.equal(seq.computeQueueFields({ status: 'COMPLETED', steps, hasDeferredEmail: true, deferredEmailSince: 'd' }).deferredKey, 'd');
});

test('worker : une séquence pas encore due n\'est pas traitée et son champ périmé est réparé', async () => {
    seed({ sentToday: 0, currentStep: 2, steps: [sms(1, 'SENT', NOW - 48 * H), sms(2, 'SCHEDULED', NOW + 24 * H)] });
    store.set('system_state/sequence_queue_sweep', { at: iso(NOW) });
    inst().nextDueAt = iso(NOW - H); // trigger not caught up yet
    const res = await seq.processDueSequenceSteps();
    assert.equal(res.processedCount, 0);
    assert.equal(inst().steps[1].status, 'SCHEDULED');
    assert.equal(inst().nextDueAt, iso(NOW + 24 * H));
});

test('worker : le balayage horaire remplit les champs des séquences qui n\'en ont pas (premier passage)', async () => {
    seed({ sentToday: 0, currentStep: 2, steps: [sms(1, 'SENT', NOW - 48 * H), sms(2, 'SCHEDULED', NOW + 24 * H)] });
    delete inst().nextDueAt;
    store.delete('system_state/sequence_queue_sweep');
    await seq.processDueSequenceSteps();
    assert.equal(inst().nextDueAt, iso(NOW + 24 * H));
    assert.ok(store.get('system_state/sequence_queue_sweep')?.at);
});
