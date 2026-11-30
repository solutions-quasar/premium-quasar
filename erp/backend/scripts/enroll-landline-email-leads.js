/**
 * Enrolls the leads blocked because of a landline (sequenceStatus BLOCKED_LANDLINE) into their mixed sequence:
 * their SMS steps are skipped, they get only the email steps (when the "Courriels réels" switch is on).
 *
 *   node --use-system-ca scripts/enroll-landline-email-leads.js            → counts only
 *   node --use-system-ca scripts/enroll-landline-email-leads.js --apply    → enrolls
 */
process.chdir(require('path').join(__dirname, '..'));
const { db } = require('../firebase-admin');
const seq = require('../sms-sequence-service');
const { emailEligibility } = require('../email-outreach-service');

const apply = process.argv.includes('--apply');
const STOP_STATUS = ['REPLIED', 'INTERESTED', 'MEETING_SCHEDULED', 'MEETING SCHEDULED', 'CLIENT', 'REJECTED', 'ARCHIVED', 'UNSUBSCRIBED', 'EXCLUDED / FRANCHISE', 'EXCLUDED_FRANCHISE'];

(async () => {
    const sequences = await seq.getSequences();
    const snap = await db.collection('leads').where('sequenceStatus', '==', 'BLOCKED_LANDLINE').get();
    const reasons = {};
    const ok = [];
    const no = (r) => { reasons[r] = (reasons[r] || 0) + 1; };
    for (const d of snap.docs) {
        const l = d.data();
        if (!(l.email || l.public_email)) { no('pas de courriel'); continue; }
        if (STOP_STATUS.includes(String(l.status || '').toUpperCase().trim())) { no(`statut ${l.status}`); continue; }
        if (l.smsOptOut || l.doNotContact) { no('ne pas contacter / STOP'); continue; }
        const target = seq.pickSequence(sequences, l);
        if (!target) { no('aucune séquence pour ce pays'); continue; }
        if (!seq.hasEmailSteps(target)) { no('séquence sans courriel'); continue; }
        const el = emailEligibility(l, seq.resolveLeadCountry(l));
        if (!el.ok) { no(el.label); continue; }
        ok.push({ id: d.id, name: l.business_name || l.name, country: seq.resolveLeadCountry(l), seqId: target.id });
    }
    const byCountry = ok.reduce((a, x) => ((a[x.country] = (a[x.country] || 0) + 1), a), {});
    const bySeq = ok.reduce((a, x) => ((a[x.seqId] = (a[x.seqId] || 0) + 1), a), {});
    console.log(`Prospects bloqués (ligne fixe) : ${snap.size}`);
    console.log(`Admissibles : ${ok.length}`, byCountry);
    console.log('Par séquence :', bySeq);
    console.log('Exclus :', reasons);
    if (!apply) { console.log('Aperçu seulement : relancez avec --apply pour inscrire.'); process.exit(0); }

    let enrolled = 0, skipped = 0;
    for (const x of ok) {
        try {
            const r = await seq.triggerLeadSequence({ leadId: x.id, sequenceId: x.seqId });
            if (r?.success) enrolled++;
            else { skipped++; console.log(`  - ${x.name} : ${r?.reason || 'non inscrit'}`); }
        } catch (e) {
            skipped++;
            console.log(`  ! ${x.name} : ${e.message}`);
        }
    }
    console.log(`Inscrits : ${enrolled} · non inscrits : ${skipped}`);
    process.exit(0);
})().catch(e => { console.error('ERREUR', e.message); process.exit(1); });
