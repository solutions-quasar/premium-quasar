/**
 * Tests of the email steps of Quasar's sequences (no Firestore, no email sent).
 *   cd erp/backend && node --test test-email-outreach.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const eo = require('./email-outreach-service');

const SETTINGS = { emailFromName: 'Benjamin · Solutions Quasar', emailCompany: 'Solutions Quasar Inc.', emailPostalAddress: '100 rue Exemple, Moncton NB' };
const simpleFill = (t, lead) => String(t || '').replace(/{{name}}/g, lead.name || '').replace(/{{company}}/g, lead.business_name || '').replace(/{{city}}/g, lead.city || '');
const LEAD = { id: 'lead123', name: 'Alex', business_name: 'Plomberie Exemple', city: 'Moncton' };

test('le courriel FR remplace les variables et ajoute signature, adresse et désabonnement', () => {
    const step = { channel: 'email', subject: '{{company}} · une question', template: 'Bonjour {{name}},\n\nPetite question pour {{company}} à {{city}}. [Rép. STOP pour cesser]' };
    const m = eo.renderEmail({ step, lead: LEAD, isFr: true, settings: SETTINGS, interpolate: simpleFill, leadId: LEAD.id });
    assert.equal(m.subject, 'Plomberie Exemple · une question');
    assert.match(m.body, /^Bonjour Alex,/);
    assert.match(m.body, /Petite question pour Plomberie Exemple à Moncton\./);
    assert.doesNotMatch(m.body, /STOP/, 'la mention STOP des SMS est retirée');
    assert.match(m.body, /Benjamin · Solutions Quasar/);
    assert.match(m.body, /Solutions Quasar Inc\. · 100 rue Exemple, Moncton NB/);
    assert.match(m.body, /Vous ne voulez plus de courriels de notre part \? https:\/\/.+\/api\/outreach\/u\/lead123\//);
    assert.equal(m.missingPostalAddress, false);
});

test('le courriel EN est en anglais, avec le lien de désabonnement en anglais', () => {
    const step = { channel: 'email', subject: 'FR', subject_en: 'Quick question for {{company}}', template: 'FR', template_en: 'Hi {{name}}, quick question.' };
    const m = eo.renderEmail({ step, lead: LEAD, isFr: false, settings: SETTINGS, interpolate: simpleFill, leadId: LEAD.id });
    assert.equal(m.subject, 'Quick question for Plomberie Exemple');
    assert.match(m.body, /^Hi Alex, quick question\./);
    assert.match(m.body, /Don't want emails from us\?/);
});

test('une relance sans objet répond dans le même fil (« Re: » + objet du 1er courriel)', () => {
    const step = { channel: 'email', subject: '', template: 'Je reviens vers vous.' };
    const m = eo.renderEmail({ step, lead: LEAD, isFr: true, settings: SETTINGS, interpolate: simpleFill, leadId: LEAD.id, firstSubject: 'Plomberie Exemple · une question' });
    assert.equal(m.subject, 'Re: Plomberie Exemple · une question');
    const again = eo.renderEmail({ step, lead: LEAD, isFr: true, settings: SETTINGS, leadId: LEAD.id, firstSubject: 'Re: déjà' });
    assert.equal(again.subject, 'Re: déjà', 'pas de « Re: Re: »');
});

test('sans adresse postale, le courriel est signalé comme non envoyable', () => {
    const m = eo.renderEmail({ step: { template: 'x' }, lead: LEAD, isFr: true, settings: { emailPostalAddress: '' }, leadId: LEAD.id });
    assert.equal(m.missingPostalAddress, true);
});

test('admissibilité : refus quand pas de courriel, désabonné, rebond, franchise ou « pas de sollicitation »', () => {
    assert.equal(eo.emailEligibility({}, 'US').reason, 'no_email');
    assert.equal(eo.emailEligibility({ email: 'pas-un-courriel' }, 'US').reason, 'no_email');
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca', emailOptOut: true }, 'US').reason, 'opt_out');
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca', doNotContact: true }, 'US').reason, 'opt_out');
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca', emailBounced: true }, 'US').reason, 'bounced');
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca', isFranchise: true }, 'US').reason, 'franchise');
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca', public_email: 'info@exemple.ca', casl: { status: 'INELIGIBLE' } }, 'CA').reason, 'casl_ineligible');
});

test('LCAP (Canada) : seulement une adresse publiée sur le site, ou avec consentement', () => {
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca' }, 'CA').reason, 'casl_unverified');
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca', public_email: 'autre@exemple.ca' }, 'CA').reason, 'casl_unverified');
    assert.equal(eo.emailEligibility({ email: 'Info@Exemple.ca', public_email: 'info@exemple.ca' }, 'CA').ok, true);
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca', casl: { status: 'ELIGIBLE' } }, 'CA').ok, true);
    assert.equal(eo.emailEligibility({ email: 'info@exemple.ca', emailConsent: true }, 'CA').ok, true);
});

test('CAN-SPAM (États-Unis) : une adresse valide suffit', () => {
    const r = eo.emailEligibility({ email: 'Owner@Example.com' }, 'US');
    assert.equal(r.ok, true);
    assert.equal(r.email, 'owner@example.com');
});

test('le lien de désabonnement est signé : un lien modifié est refusé', () => {
    const t = eo.unsubscribeToken('lead123');
    assert.equal(eo.verifyUnsubscribeToken('lead123', t), true);
    assert.equal(eo.verifyUnsubscribeToken('lead124', t), false, 'jeton d\'un autre prospect');
    assert.equal(eo.verifyUnsubscribeToken('lead123', t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A')), false);
    assert.equal(eo.verifyUnsubscribeToken('lead123', ''), false);
    assert.ok(eo.unsubscribeUrl('lead123').endsWith(`/api/outreach/u/lead123/${t}`));
});

test('MIME : désabonnement en un clic, fil Gmail et texte UTF-8 intacts', () => {
    const body = 'Bonjour Alex,\nÇa va ? Voici l\'idée.';
    const raw = eo.mime({
        from: 'quasar@exemple.ca', fromName: 'Benjamin · Solutions Quasar', to: 'info@exemple.ca', subject: 'Une idée pour vous',
        body, unsubscribe: 'https://exemple.ca/u/1', inReplyTo: '<a@x>', references: '<a@x>', messageId: '<b@x>'
    });
    const [head, b64] = raw.split('\r\n\r\n');
    assert.match(head, /^From: =\?UTF-8\?B\?.+\?= <quasar@exemple\.ca>$/m, 'nom avec accent encodé');
    assert.match(head, /^Subject: Une idée|^Subject: =\?UTF-8\?B\?/m);
    assert.match(head, /^List-Unsubscribe: <https:\/\/exemple\.ca\/u\/1>$/m);
    assert.match(head, /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m);
    assert.match(head, /^In-Reply-To: <a@x>$/m);
    assert.match(head, /^References: <a@x>$/m);
    assert.equal(Buffer.from(b64.replace(/\r\n/g, ''), 'base64').toString('utf8'), body);
});

test('signature image : version HTML avec image, texte échappé et mentions légales en texte', () => {
    const sig = { ...SETTINGS, emailSignatureImageUrl: 'https://solutionsquasar.ca/email-assets/signature-benjamin.jpg' };
    const step = { template: 'Bonjour {{name}},\n\nVoir https://cliniquetn.ca pour un exemple. <script>alert(1)</script>' };
    const m = eo.renderEmail({ step, lead: LEAD, isFr: true, settings: sig, interpolate: simpleFill, leadId: LEAD.id });
    assert.ok(m.html, 'une version HTML existe');
    assert.match(m.html, /<img src="https:\/\/solutionsquasar\.ca\/email-assets\/signature-benjamin\.jpg" alt="Benjamin · Solutions Quasar"/);
    assert.doesNotMatch(m.html, /<script>/, 'le texte est échappé');
    assert.match(m.html, /&lt;script&gt;/);
    assert.match(m.html, /<a href="https:\/\/cliniquetn\.ca"/, 'les liens sont cliquables');
    assert.match(m.html, /Solutions Quasar Inc\. · 100 rue Exemple, Moncton NB/, 'adresse postale en texte sous l\'image');
    assert.match(m.html, /<a href="tel:\+15062337006"[^>]*>\+1 \(506\) 233-7006<\/a>/, 'téléphone cliquable');
    assert.match(m.html, /<a href="mailto:[^"]+@solutionsquasar\.ca"/, 'courriel cliquable');
    assert.match(m.html, /<a href="https:\/\/solutionsquasar\.ca"[^>]*>solutionsquasar\.ca<\/a>/, 'site cliquable');
    assert.match(m.body, /\+1 \(506\) 233-7006 · \S+@solutionsquasar\.ca · solutionsquasar\.ca/, 'coordonnées aussi dans la version texte');
    assert.match(m.html, /<a href="https:\/\/[^"]+\/api\/outreach\/u\/lead123\/[^"]+"[^>]*>Se désabonner<\/a>/);
    assert.match(m.body, /Bonjour Alex/, 'la version texte reste là');
    const none = eo.renderEmail({ step, lead: LEAD, isFr: true, settings: { ...SETTINGS, emailSignatureImageUrl: '' }, leadId: LEAD.id });
    assert.equal(none.html, null, 'sans image : courriel en texte seulement');
});

test('MIME texte + HTML : deux parties, chacune lisible', () => {
    const raw = eo.mime({ from: 'q@exemple.ca', to: 'a@exemple.ca', subject: 'Test', body: 'Texte é', html: '<p>HTML é</p>', unsubscribe: 'https://x/u', messageId: '<m@x>' });
    const boundary = raw.match(/boundary="([^"]+)"/)[1];
    assert.match(raw, /^List-Unsubscribe: <https:\/\/x\/u>$/m);
    const parts = raw.split(`--${boundary}`).slice(1, -1);
    assert.equal(parts.length, 2);
    const decode = (p) => Buffer.from(p.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8');
    assert.match(parts[0], /Content-Type: text\/plain/);
    assert.equal(decode(parts[0]), 'Texte é');
    assert.match(parts[1], /Content-Type: text\/html/);
    assert.equal(decode(parts[1]), '<p>HTML é</p>');
    assert.ok(raw.trimEnd().endsWith(`--${boundary}--`));
});

test('rebonds et réponses négatives sont reconnus', () => {
    assert.equal(eo.isBounceFrom('Mail Delivery Subsystem <mailer-daemon@googlemail.com>', 'Delivery Status Notification (Failure)'), true);
    assert.equal(eo.isBounceFrom('Alex <alex@exemple.ca>', 'Re: une question'), false);
    assert.equal(eo.isNegativeReply('Non merci, pas intéressé'), true);
    assert.equal(eo.isNegativeReply('Please remove me from your list'), true);
    assert.equal(eo.isNegativeReply('Oui, envoyez-moi ça !'), false);
});

test('le module Campagnes utilise le même MIME (une seule version)', (t) => {
    let mailer;
    try { mailer = require('./campaigns/mailer'); } catch (e) { return t.skip(`campagnes non chargeables ici : ${e.message.split('\n')[0]}`); }
    assert.equal(mailer.mime, eo.mime);
});

test('avec le vrai moteur : variables du moteur de séquences et règles d\'étapes', (t) => {
    let seq;
    try { seq = require('./sms-sequence-service'); } catch (e) { return t.skip(`moteur non chargeable ici : ${e.message.split('\n')[0]}`); }
    const step = { channel: 'email', subject: '{{company}} · une question', template: 'Bonjour {{name}},\n\nUne idée pour {{company}}.' };
    const m = eo.renderEmail({ step, lead: { id: 'x', business_name: 'Garage Exemple', city: 'Dieppe' }, isFr: true, settings: SETTINGS, interpolate: seq.interpolateTemplate, leadId: 'x' });
    assert.equal(m.subject, 'Garage Exemple · une question');
    assert.doesNotMatch(m.body, /{{/, 'aucune variable laissée');
    assert.equal(seq.isEmailStep({ channel: 'email' }), true);
    assert.equal(seq.isEmailStep({ template: 'sms' }), false, 'les anciennes étapes restent des SMS');
    const s = { steps: [{ channel: 'sms' }, { channel: 'email' }, { channel: 'sms' }] };
    assert.equal(seq.hasEmailSteps(s), true);
    assert.equal(seq.hasEmailSteps(s, 2), false, 'plus de courriel après l\'étape 2');
});
