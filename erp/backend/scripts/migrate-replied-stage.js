/**
 * One-off migration (audit of 2026-11-28): the 29 leads shown in "Intéressés" are re-sorted from what
 * the prospect really wrote. A reply alone now goes to REPLIED ("Répondu · à qualifier").
 *
 *   node --use-system-ca scripts/migrate-replied-stage.js            → shows the changes only
 *   node --use-system-ca scripts/migrate-replied-stage.js --apply    → writes them
 *
 * A lead whose status changed since the audit is skipped. Not touched: Origin Esthetics (archived copy),
 * Mentou Academy (archived, asked the price: Ben decides) and Asian Health Centre ("Ambiguous Match",
 * now shown in Répondus by the front without a write).
 */
process.chdir(require('path').join(__dirname, '..'));
const { db } = require('../firebase-admin');

const apply = process.argv.includes('--apply');

// [leadId, name, status at audit time, intent, short reason]
const PLAN = [
    ['VNmNKdZaOINYsVYSP9Lt', 'Arubah Health Spa', 'INTERESTED', 'INTERESTED', 'Veut une démo du logiciel de réservation avec son mari et demande des créneaux.'],
    ['iwY8wAYcEDWmyEhz2kLZ', 'POSH Medical Spa', 'INTERESTED', 'INTERESTED', 'A fait modifier la démo, demande le prix du site et accepte un appel.'],
    ['8qvIMVnbIVMupxulRbrv', 'Aleena Aesthetics', 'Ambiguous Match / Review', 'INTERESTED', '« Sure you can show me », a donné son courriel et reçu la démo.'],
    ['s7LV4ArwuZ0FnW91ix5L', 'MD Laser Clinic', 'INTERESTED', 'INTERESTED', 'Questions concrètes (SMS, numéro séparé) puis « I think I may be yes ».'],

    ['WCm9fJlDsD1py9kSIgvZ', 'Sugar And Spice Beauty Bar', 'INTERESTED', 'QUESTION', '« How much is it per month » : question de prix, à qualifier.'],
    ['nMpAj3iqjKTylvaMh7m0', 'Bodyglo.co', 'INTERESTED', 'QUESTION', '« Name and company please » : veut savoir qui écrit.'],
    ['BmnTSrRt0xZeNRalo78c', 'Bare Aesthetics Dallas', 'INTERESTED', 'NEUTRAL', 'Fermé pour le congé, rouvre lundi.'],
    ['Frf3AuG2IP618zMhB2yL', 'Skin Bliss The Laser Spa Clinic & Aesthetics Institute', 'INTERESTED', 'NEUTRAL', 'Fermé pour les fêtes, propose d’aider par texto.'],
    ['GGJmQ0YvJfe5sh5hWDOK', 'Five Star Spa', 'INTERESTED', 'NEUTRAL', '« Do you want come over? » : nous prend pour un client.'],
    ['NGSGyoWC207Pdp9WVdsv', '360 Body & Beauty', 'INTERESTED', 'NEUTRAL', 'Propose une annulation de rendez-vous : nous prend pour un client.'],
    ['Oi2EuITArbAac4lls8BB', 'ALTHEYA MED SPA', 'INTERESTED', 'NEUTRAL', '« Would you like to book an appointment? » : nous prend pour un client.'],
    ['OrWQmhtLP4Vh23N26Ls3', 'Fafkandi Aesthetics', 'INTERESTED', 'NEUTRAL', '« Hi » seulement.'],
    ['P1IBMd9alrB2ZyzSGBcR', 'house of preservation', 'INTERESTED', 'NEUTRAL', 'Donne ses heures d’ouverture.'],
    ['PBLPqhVNjKOeP1A0rGcM', 'Camellia Alise', 'INTERESTED', 'NEUTRAL', '« Yes we are open today ».'],
    ['kbwOXFkLA9f1bm4W0iGn', 'Derma Spa Laser Clinic', 'INTERESTED', 'NEUTRAL', '« Yes » à « êtes-vous ouverts ? ».'],
    ['lkHFb7F39Nq8K7TA2wW2', 'Bougie Aesthetics', 'INTERESTED', 'NEUTRAL', '« Yes we are! ».'],
    ['qZsYVlHTlbvU1vf5rePA', 'VizBo Med Spa', 'INTERESTED', 'NEUTRAL', '« Hello, yes ».'],
    ['CbBBzLSn4Y2Sl2dkCGX5', 'Réussite A+ - Tutorat', 'INTERESTED', 'NEUTRAL', 'Échange poli (probablement un robot), renvoie à info@.'],

    ['1UImilbNpKyJPWFpU7xc', 'Nirvana Wellness Centre', 'INTERESTED', 'AUTO_REPLY', 'Message automatique « we have received your message ».'],
    ['GEFoCVZGbrQdfA2lnX8x', 'Southern Comfort Heating & Air LLC', 'INTERESTED', 'AUTO_REPLY', '« [Auto Reply] … call us ».'],
    ['GkWRKZDo4qtw3Sf18MiQ', 'Fine Touch Medspa', 'INTERESTED', 'AUTO_REPLY', 'Réaction iMessage « Loved … » seulement.'],

    ['2NmFxD98nPkNvRHLvacP', 'Origin Esthetics', 'INTERESTED', 'NOT_INTERESTED', '« I do not want any AI… No thank you », répété le 26 novembre.'],
    ['CGOlguV2VdiAL9tufR1x', 'The Collective Wellness + Aesthetics', 'INTERESTED', 'NOT_INTERESTED', '« No ».'],
    ['Hwlyl5YKYi5lGyTLouc1', 'Mini Medi Spa', 'INTERESTED', 'NOT_INTERESTED', '« I am OK for now ».'],
    ['dekfZrLOa4HYrzLEkusL', 'Refresh Medical Aesthetics | Christa Moses, PA', 'INTERESTED', 'NOT_INTERESTED', '« I\'m not interested ».'],
    ['i8mgUPKqVM0qriV9psoY', 'Holistic Med Group', 'INTERESTED', 'NOT_INTERESTED', '« We already have AI reception, thanks anyways ».'],
];

const STATUS = { INTERESTED: 'INTERESTED', QUESTION: 'REPLIED', NEUTRAL: 'REPLIED', AUTO_REPLY: 'CONTACTED', NOT_INTERESTED: 'REJECTED' };

(async () => {
    const now = new Date().toISOString();
    const counts = {};
    for (const [id, name, auditStatus, intent, reason] of PLAN) {
        const ref = db.collection('leads').doc(id);
        const snap = await ref.get();
        if (!snap.exists) { console.log(`  ? ${name}: lead introuvable, ignoré`); continue; }
        const l = snap.data();
        if (String(l.status || '') !== auditStatus) { console.log(`  ↷ ${name}: statut changé depuis l'audit (${l.status}), ignoré`); continue; }
        const status = STATUS[intent];
        const patch = {
            status, stage: status,
            replyIntent: intent, replyIntentConfidence: 1, replyIntentReason: reason, replyIntentSource: 'audit_2026-11-28', replyIntentAt: now,
            updatedAt: now, updated_at: now
        };
        if (intent === 'AUTO_REPLY') patch.smsStatus = 'Auto Reply';
        else patch.smsStatus = 'Replied';
        counts[status] = (counts[status] || 0) + 1;
        console.log(`  ${apply ? '✔' : '→'} ${name}: ${l.status} → ${status} (${intent})`);
        if (apply) await ref.update(patch);
    }
    console.log(`\n${apply ? 'Appliqué' : 'Aperçu (rien écrit, relancer avec --apply)'} :`, counts);
    process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
