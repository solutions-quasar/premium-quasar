/**
 * Applies a sequence's current content to the leads already running it.
 * A lead's sequence instance holds a frozen copy of the steps (taken at enrollment): this resync rewrites
 * only the steps not executed yet (SCHEDULED / PENDING), so nothing already sent, skipped or in progress changes.
 * It never sends anything: it only rewrites the instance's waiting steps (and the lead's next due date when it moves).
 */
const { db } = require('./firebase-admin');
const seqSvc = require('./sms-sequence-service');

const CONTENT_FIELDS = ['channel', 'delayHours', 'template', 'template_en', 'subject', 'subject_en', 'variants_fr', 'variants_en'];
const isWaiting = (st) => Boolean(st) && (st.status === 'SCHEDULED' || st.status === 'PENDING');

/** Content of a sequence step as an instance stores it. */
function stepContent(def) {
    const email = seqSvc.isEmailStep(def);
    const out = {
        channel: email ? 'email' : 'sms',
        delayHours: def.delayHours,
        template: def.template || '',
        template_en: def.template_en || null
    };
    if (email) { out.subject = def.subject || ''; out.subject_en = def.subject_en || ''; }
    if (Array.isArray(def.variants_fr) && def.variants_fr.length) out.variants_fr = def.variants_fr;
    if (Array.isArray(def.variants_en) && def.variants_en.length) out.variants_en = def.variants_en;
    return out;
}

const sameContent = (a = {}, b = {}) => CONTENT_FIELDS.every(f => JSON.stringify(a[f] ?? null) === JSON.stringify(b[f] ?? null));

/**
 * Plans the new steps of one instance (pure: no Firestore).
 * Returns { action: 'update' | 'unchanged' | 'skip', reason?, patch?, nextDue?, dueMoved?, changedSteps? }.
 */
function planInstanceResync(inst, seq, now = new Date()) {
    const oldSteps = Array.isArray(inst.steps) ? inst.steps : [];
    const defs = Array.isArray(seq.steps) ? seq.steps : [];
    if (oldSteps.some(st => st && st.status === 'SENDING')) return { action: 'skip', reason: 'sending' };
    if (!defs.length) return { action: 'skip', reason: 'empty_sequence' };

    const current = Number(inst.currentStep || 1);
    const steps = [];
    let changedSteps = 0;
    let anchor = new Date(inst.createdAt || now);
    const len = Math.max(oldSteps.length, defs.length);

    for (let idx = 0; idx < len; idx++) {
        const old = oldSteps[idx];
        const def = defs[idx];
        const stepNumber = idx + 1;

        // Executed (sent, skipped, simulated, failed, cancelled): kept exactly as it is
        if (old && !isWaiting(old)) {
            steps.push(old);
            anchor = new Date(old.sentAt || old.scheduledFor || anchor);
            continue;
        }
        // Waiting step the sequence no longer has: dropped
        if (!def) { changedSteps++; continue; }

        const content = stepContent(def);
        const prev = steps[idx - 1];
        const delayMoved = !old
            || JSON.stringify(old.delayHours ?? null) !== JSON.stringify(content.delayHours ?? null)
            || (prev && isWaiting(prev) && prev._delayMoved);

        let scheduledFor = old?.scheduledFor || null;
        if (delayMoved) {
            const interval = seqSvc.calculateStepIntervalHours(stepNumber, content.delayHours, prev ? prev.delayHours : undefined);
            // Never earlier than now: a shorter delay never makes a whole batch due at once
            const base = new Date(Math.max(anchor.getTime() + interval * 3600000, now.getTime()));
            scheduledFor = seqSvc.getNextLegalSendTime(base, inst.timezone);
        }

        const base = old ? { ...old } : { stepNumber, status: stepNumber === current ? 'PENDING' : 'SCHEDULED', sentAt: null };
        for (const f of CONTENT_FIELDS) delete base[f];
        const next = { ...base, ...content, stepNumber, scheduledFor };
        if (!old || !sameContent(old, next) || old.scheduledFor !== scheduledFor) changedSteps++;
        Object.defineProperty(next, '_delayMoved', { value: Boolean(delayMoved), enumerable: false });
        steps.push(next);
        anchor = new Date(scheduledFor || anchor);
    }

    const sequenceName = seq.name || inst.sequenceName || '';
    if (!changedSteps && steps.length === oldSteps.length && sequenceName === inst.sequenceName) return { action: 'unchanged' };

    const clean = steps.map(st => JSON.parse(JSON.stringify(st)));
    const completed = current > clean.length;
    const curStep = clean[current - 1];
    const nextDue = (!completed && isWaiting(curStep)) ? curStep.scheduledFor : null;
    const oldCur = oldSteps[current - 1];
    const patch = {
        steps: clean,
        totalSteps: clean.length,
        sequenceName,
        hasEmailSteps: seqSvc.hasEmailSteps({ steps: clean }),
        ...(completed ? { status: 'COMPLETED', completedAt: now.toISOString() } : {})
    };
    return {
        action: 'update',
        patch,
        completed,
        nextDue,
        dueMoved: completed || (oldCur?.scheduledFor || null) !== nextDue,
        changedSteps
    };
}

async function runPool(items, size, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
        while (i < items.length) { const it = items[i++]; await fn(it); }
    }));
}

/**
 * Resyncs every ACTIVE instance of a sequence. apply=false only counts (preview).
 */
async function resyncSequenceInstances(sequenceId, { apply = false, now = new Date() } = {}) {
    if (!sequenceId) throw new Error('sequenceId requis');
    const seqSnap = await db.collection('sms_sequences').doc(sequenceId).get();
    if (!seqSnap.exists) throw new Error('Séquence introuvable');
    const seq = { id: seqSnap.id, ...seqSnap.data() };

    const snap = await db.collection('sequence_instances')
        .where('sequenceId', '==', sequenceId)
        .where('status', '==', 'ACTIVE')
        .get();

    const summary = {
        sequenceId, sequenceName: seq.name, targetCountry: seq.targetCountry || 'ALL', applied: apply,
        active: snap.size, toUpdate: 0, updated: 0, unchanged: 0, skipped: 0, completed: 0, dueMoved: 0,
        byCurrentStep: {}, executedStepsKept: 0, errors: []
    };

    await runPool(snap.docs, 15, async (doc) => {
        const inst = doc.data();
        const cs = String(inst.currentStep || 1);
        summary.byCurrentStep[cs] = (summary.byCurrentStep[cs] || 0) + 1;
        summary.executedStepsKept += (inst.steps || []).filter(st => st && !isWaiting(st)).length;
        const plan = planInstanceResync(inst, seq, now);
        if (plan.action === 'unchanged') { summary.unchanged++; return; }
        if (plan.action === 'skip') { summary.skipped++; return; }
        summary.toUpdate++;
        if (plan.completed) summary.completed++;
        if (plan.dueMoved) summary.dueMoved++;
        if (!apply) return;

        try {
            // On fresh data: a step the worker claimed meanwhile is never overwritten
            const res = await db.runTransaction(async (tx) => {
                const fresh = await tx.get(doc.ref);
                if (!fresh.exists || fresh.data().status !== 'ACTIVE') return null;
                const p = planInstanceResync(fresh.data(), seq, now);
                if (p.action !== 'update') return null;
                tx.update(doc.ref, { ...p.patch, sequenceSyncedAt: now.toISOString(), updatedAt: now.toISOString() });
                return p;
            });
            if (!res) return;
            summary.updated++;
            if (res.dueMoved && inst.leadId) {
                const leadPatch = res.completed
                    ? { sequenceStatus: 'COMPLETED', nextStepDue: null, nextStepNumber: null }
                    : { nextStepDue: res.nextDue };
                for (const col of ['crm_leads', 'leads']) {
                    const ref = db.collection(col).doc(inst.leadId);
                    const l = await ref.get();
                    if (l.exists && (!l.data().sequenceInstanceId || l.data().sequenceInstanceId === doc.id)) {
                        await ref.update(leadPatch);
                        break;
                    }
                }
            }
        } catch (e) {
            summary.errors.push({ instanceId: doc.id, error: e.message });
        }
    });

    summary.errors = summary.errors.slice(0, 20);
    return summary;
}

module.exports = { planInstanceResync, resyncSequenceInstances, stepContent };
