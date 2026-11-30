/**
 * Adds the 2 email steps (sequence-email-steps.js) to every Quasar sequence in Firestore.
 * SMS texts are kept; a sequence that already has email steps is left alone.
 *
 *   node --use-system-ca scripts/add-email-steps.js            → shows what would change
 *   node --use-system-ca scripts/add-email-steps.js --apply    → writes (backup JSON first)
 */
process.chdir(require('path').join(__dirname, '..'));
const fs = require('fs');
const { db } = require('../firebase-admin');
const { mixSteps } = require('../sequence-email-steps');

const apply = process.argv.includes('--apply');

(async () => {
    const snap = await db.collection('sms_sequences').get();
    const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (apply) {
        const file = `../../.claude/backups/sequences-avant-courriels/sequences-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
        fs.mkdirSync(require('path').dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(all, null, 2));
        console.log('Sauvegarde :', file);
    }
    let changed = 0;
    for (const seq of all) {
        const mixed = mixSteps(seq);
        if (!mixed) { console.log(`= ${seq.id} : inchangée (déjà des courriels ou aucun texte prévu)`); continue; }
        console.log(`+ ${seq.id} (${seq.name}) : ${seq.steps.length} → ${mixed.length} étapes | ${mixed.map(s => (s.channel === 'email' ? '✉' : 's') + s.delayHours).join(' ')}`);
        if (apply) {
            await db.collection('sms_sequences').doc(seq.id).update({ steps: mixed, updatedAt: new Date().toISOString() });
            changed++;
        }
    }
    console.log(apply ? `${changed} séquence(s) mise(s) à jour.` : 'Aperçu seulement : relancez avec --apply pour écrire.');
    process.exit(0);
})().catch(e => { console.error('ERREUR', e.message); process.exit(1); });
