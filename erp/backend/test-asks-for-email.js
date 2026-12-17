// node --test --test-force-exit test-asks-for-email.js
const test = require('node:test');
const assert = require('node:assert');
const { asksForEmail } = require('./twilio-service');

test('AI asking for the email is detected (bot stops after it)', () => {
    for (const s of [
        'Which email should I send it to?',
        "Great! What's the best email to send it to?",
        'Perfect. What email address should I use?',
        "Parfait ! À quel courriel je peux l'envoyer ?",
        "Super, c'est quoi ton adresse courriel ?",
        '¡Genial! ¿A qué correo te lo envío?',
        'Could you share your e-mail? I will send it right away.'
    ]) assert.strictEqual(asksForEmail(s), true, s);
});

test('Other replies do not stop the bot', () => {
    for (const s of [
        "I've got you scheduled for Wednesday at 10:00 AM Eastern Time!",
        'Thanks, I will send it over to your email shortly.',
        'You can email us at info@solutionsquasar.ca if you prefer?',
        'Would you be available for a quick 10-15 minute chat?',
        'Can I send the demo to you?',
        '',
        null
    ]) assert.strictEqual(asksForEmail(s), false, String(s));
});
