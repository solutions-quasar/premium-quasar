/**
 * Tests of the 2 email steps added to the existing sequences (no Firestore write, no email sent).
 *   cd erp/backend && node --test --test-force-exit test-sequence-email-steps.js
 * BACKUP_JSON (optional): the sequences read from Firestore, to check the real ones.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { mixSteps, COPY } = require('./sequence-email-steps');
const seqSvc = require('./sms-sequence-service');

const backupPath = process.env.BACKUP_JSON || '../../.claude/backups/sequences-avant-courriels/sequences-backup-2026-11-26.json';
const LIVE = fs.existsSync(backupPath) ? JSON.parse(fs.readFileSync(backupPath, 'utf8')) : [];

// Real send times (hours from enrollment) the engine will use, without legal-hours shifts
function timeline(steps) {
    let t = 0;
    return steps.map((st, i) => {
        t += seqSvc.calculateStepIntervalHours(st.stepNumber || i + 1, st.delayHours, i ? steps[i - 1].delayHours : undefined);
        return t;
    });
}

test('les 8 séquences en production reçoivent chacune 2 courriels', () => {
    assert.equal(LIVE.length, 8, 'sauvegarde des 8 séquences trouvée');
    for (const seq of LIVE) {
        const mixed = mixSteps(seq);
        assert.ok(mixed, `${seq.id} : courriels ajoutés`);
        assert.equal(mixed.filter(s => s.channel === 'email').length, 2, seq.id);
        assert.equal(mixed.length, seq.steps.length + 2, seq.id);
        mixed.forEach((s, i) => assert.equal(s.stepNumber, i + 1, `${seq.id} numérotation`));
    }
});

test('le texte des SMS existants ne change pas, ni leur ordre', () => {
    for (const seq of LIVE) {
        const sms = mixSteps(seq).filter(s => s.channel !== 'email');
        assert.deepEqual(sms.map(s => [s.template, s.template_en]), seq.steps.map(s => [s.template, s.template_en]), seq.id);
    }
});

test('calendrier réel : courriels à J+1 et vers J+7/J+14, jamais en même temps qu\'un SMS', () => {
    for (const seq of LIVE) {
        const mixed = mixSteps(seq);
        const times = timeline(mixed);
        mixed.forEach((s, i) => {
            if (s.channel !== 'email') return;
            const gapBefore = times[i] - (times[i - 1] ?? 0);
            const gapAfter = i + 1 < times.length ? times[i + 1] - times[i] : Infinity;
            assert.ok(gapBefore >= 20, `${seq.id} étape ${i + 1} : ${gapBefore} h après l'étape d'avant`);
            assert.ok(gapAfter >= 20, `${seq.id} étape ${i + 1} : ${gapAfter} h avant l'étape d'après`);
        });
        const emailTimes = mixed.map((s, i) => s.channel === 'email' ? Math.round(times[i]) : null).filter(v => v !== null);
        assert.ok(emailTimes[0] >= 20 && emailTimes[0] <= 30, `${seq.id} 1er courriel vers J+1 (${emailTimes[0]} h)`);
        assert.ok(emailTimes[1] >= 160, `${seq.id} 2e courriel à J+7 ou plus (${emailTimes[1]} h)`);
        // the SMS calendar stays increasing (no step goes back in time)
        for (let i = 1; i < times.length; i++) assert.ok(times[i] > times[i - 1], `${seq.id} ordre ${i}`);
    }
});

test('relance dans le même fil : le 2e courriel n\'a pas d\'objet propre', () => {
    for (const seq of LIVE) {
        const emails = mixSteps(seq).filter(s => s.channel === 'email');
        assert.ok(emails[0].subject && emails[0].subject_en, `${seq.id} objet du 1er courriel`);
        assert.equal(emails[1].subject, '', `${seq.id} 2e courriel = « Re: »`);
    }
});

test('ajout une seule fois : une séquence qui a déjà des courriels ne bouge pas', () => {
    for (const seq of LIVE) assert.equal(mixSteps({ ...seq, steps: mixSteps(seq) }), null, seq.id);
});

test('les textes : FR et EN, une seule question à la fin, aucune allusion au SMS, variables connues', () => {
    const known = new Set(['name', 'company', 'city', 'industry', 'platform_name']);
    for (const [key, emails] of Object.entries(COPY)) {
        for (const e of emails) {
            for (const t of [e.template, e.template_en]) {
                assert.ok(t && t.length > 80, `${key} texte présent`);
                assert.doesNotMatch(t, /texto|SMS|text message|\[STOP/i, `${key} tient seul`);
                assert.match(t.trim(), /\?( Un simple « oui » suffit\.| A simple "yes" is all I need\.)?$/, `${key} finit par une question`);
                for (const v of t.matchAll(/{{\s*([a-z_]+)\s*}}/g)) assert.ok(known.has(v[1]), `${key} variable {{${v[1]}}}`);
            }
        }
    }
});

test('rendu final avec le vrai moteur : aucune variable restante, langue respectée', () => {
    const eo = require('./email-outreach-service');
    const lead = { id: 'x', business_name: 'Garage Exemple', city: 'Lévis', directory_platform: 'Yelp' };
    for (const seq of LIVE) {
        const emails = mixSteps(seq).filter(s => s.channel === 'email');
        for (const isFr of [true, false]) {
            const first = eo.renderEmail({ step: emails[0], lead, isFr, settings: {}, interpolate: seqSvc.interpolateTemplate, leadId: 'x' });
            const second = eo.renderEmail({ step: emails[1], lead, isFr, settings: {}, interpolate: seqSvc.interpolateTemplate, leadId: 'x', firstSubject: first.subject });
            for (const m of [first, second]) {
                assert.doesNotMatch(m.subject + m.body, /{{|}}/, `${seq.id} ${isFr ? 'FR' : 'EN'}`);
                assert.ok(m.html, 'version HTML avec signature');
                assert.equal(m.missingPostalAddress, false, 'adresse postale par défaut présente');
            }
            assert.match(second.subject, /^Re: /, `${seq.id} relance dans le fil`);
        }
    }
});

test('les modèles du code (bouton Réinitialiser) contiennent aussi les courriels', () => {
    for (const seq of seqSvc.DEFAULT_SEQUENCES) {
        if (!COPY[seq.targetCategory]) continue;
        assert.equal(seq.steps.filter(s => s.channel === 'email').length, 2, seq.id);
    }
});
