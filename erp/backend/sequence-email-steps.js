/**
 * Email steps added to Quasar's prospecting sequences (2 per sequence, "light" start, 2026-11-26).
 *
 * Layout of a 7-step SMS sequence once mixed (delays are cumulative hours from enrollment):
 *   SMS 1 (J0) · SMS 2 (J0 +2 min) · ✉️ A (J+1) · SMS 3 (J+2) · SMS 4 (J+7) · ✉️ B (J+14, same thread) · SMS 5-7
 * No email at J0: step 2 may follow step 1 by 2 minutes, so an email there would land with the SMS.
 * Every email stands on its own (a landline lead gets only the emails), says only what the prospect can check
 * and ends with one question. Signature, postal address and unsubscribe link are added when sending.
 *
 * Used by: the code defaults (so "Réinitialiser" keeps the emails) and scripts/add-email-steps.js (Firestore).
 */

const SEED = 'email-steps-2026-11';

const COPY = {
    directory_only: [
        {
            subject: '{{company}} : votre propre site',
            subject_en: '{{company}}: a website of your own',
            template: "Bonjour {{name}},\n\nJ'ai vu {{company}} sur {{platform_name}}. C'est une bonne vitrine, mais vos clients passent par la plateforme pour vous joindre.\n\nAvec un site à votre nom, ils vous trouvent sur Google et vous appellent ou réservent directement chez vous. Voici un site qu'on a réalisé dans le même esprit : https://caissiecapeoasis.com\n\nVoulez-vous que je vous montre à quoi ressemblerait le vôtre ? Un simple « oui » suffit.",
            template_en: "Hi {{name}},\n\nI saw {{company}} on {{platform_name}}. It's a good showcase, but your customers have to go through the platform to reach you.\n\nWith a website of your own, people find you on Google and call or book with you directly. Here's a site we built with the same idea: https://caissiecapeoasis.com\n\nWould you like to see what yours could look like? A simple \"yes\" is all I need."
        },
        {
            template: "Bonjour {{name}},\n\nJe reviens vers vous une dernière fois par courriel. Un site à votre nom, ce sont quelques pages claires : vos services, vos photos, vos coordonnées et un bouton pour vous joindre. On s'occupe de tout, vous n'avez qu'à nous envoyer quelques photos.\n\nEst-ce un projet pour {{company}} cette année ?",
            template_en: "Hi {{name}},\n\nOne last email from me. A website of your own is a few clear pages: your services, your photos, your contact details and a button to reach you. We handle everything, you just send us a few photos.\n\nIs this something for {{company}} this year?"
        }
    ],
    missing_gmb_website: [
        {
            subject: 'Votre fiche Google, {{company}}',
            subject_en: "{{company}}'s Google listing",
            template: "Bonjour {{name}},\n\nEn cherchant {{company}} sur Google Maps, je n'ai pas vu de lien vers votre site sur votre fiche.\n\nCe bouton « Site Web » permet à un client qui vous trouve sur Google de voir vos services avant de vous appeler. On peut s'en occuper pour vous, rapidement. Voici un exemple de site relié à sa fiche : https://cliniquetn.ca\n\nVoulez-vous que je vous explique comment ça fonctionne ? Un simple « oui » suffit.",
            template_en: "Hi {{name}},\n\nI looked up {{company}} on Google Maps and didn't see a link to your website on your listing.\n\nThat \"Website\" button lets someone who finds you on Google see your services before they call. We can take care of it for you, quickly. Here's an example of a site linked to its listing: https://cliniquetn.ca\n\nWould you like me to explain how it works? A simple \"yes\" is all I need."
        },
        {
            template: "Bonjour {{name}},\n\nPetite relance au sujet de votre fiche Google. De votre côté, ça prend quelques minutes : on relie votre site à votre fiche et on vérifie avec vous que vos heures et vos coordonnées sont à jour.\n\nVoulez-vous qu'on le fasse pour {{company}} ?",
            template_en: "Hi {{name}},\n\nA quick follow-up about your Google listing. It takes you a few minutes: we link your website to your listing and check with you that your hours and contact details are up to date.\n\nWould you like us to do it for {{company}}?"
        }
    ],
    modern_no_ai: [
        {
            subject: 'Les demandes reçues après les heures chez {{company}}',
            subject_en: 'After-hours inquiries at {{company}}',
            template: "Bonjour {{name}},\n\nJ'ai regardé le site de {{company}}. Il est bien fait, et c'est justement pour ça que je vous écris.\n\nOn ajoute à des sites comme le vôtre un assistant qui répond aux questions des visiteurs et prend leurs coordonnées à toute heure, même quand vous êtes occupé ou fermé. Les demandes arrivent ensuite directement chez vous.\n\nVoulez-vous que je vous montre comment il répondrait à vos clients ? Un simple « oui » suffit.",
            template_en: "Hi {{name}},\n\nI took a look at {{company}}'s website. It's well done, which is exactly why I'm writing.\n\nWe add an assistant to sites like yours that answers visitors' questions and takes their contact details at any hour, even when you're busy or closed. The requests then come straight to you.\n\nWould you like to see how it would answer your customers? A simple \"yes\" is all I need."
        },
        {
            template: "Bonjour {{name}},\n\nPetite relance au sujet de l'assistant pour votre site. Il s'ajoute à votre site actuel sans rien refaire, et c'est vous qui décidez de ce qu'il répond.\n\nEst-ce que ça pourrait aider {{company}} ?",
            template_en: "Hi {{name}},\n\nA quick follow-up about the assistant for your website. It plugs into your current site without rebuilding anything, and you decide what it says.\n\nCould it help {{company}}?"
        }
    ],
    no_website: [
        {
            subject: 'Un site web pour {{company}} ?',
            subject_en: 'A website for {{company}}?',
            template: "Bonjour {{name}},\n\nEn cherchant {{company}} sur Google, je n'ai pas trouvé de site web à votre nom.\n\nOn crée des sites simples et clairs pour les entreprises d'ici : vos services, vos photos, vos coordonnées et un bouton pour vous appeler ou demander une soumission. Deux exemples : https://cliniquetn.ca et https://caissiecapeoasis.com\n\nVoulez-vous que je vous montre à quoi ressemblerait celui de {{company}} ? Un simple « oui » suffit.",
            template_en: "Hi {{name}},\n\nI looked up {{company}} on Google and couldn't find a website for your business.\n\nWe build simple, clear websites for local businesses: your services, your photos, your contact details and a button to call you or ask for a quote. Two examples: https://cliniquetn.ca and https://caissiecapeoasis.com\n\nWould you like to see what {{company}}'s could look like? A simple \"yes\" is all I need."
        },
        {
            template: "Bonjour {{name}},\n\nJe reviens vers vous une dernière fois par courriel. On s'occupe de tout : les textes, la mise en ligne et le lien avec votre fiche Google. Vous n'avez qu'à nous envoyer quelques photos.\n\nEst-ce un projet pour {{company}} cette année ?",
            template_en: "Hi {{name}},\n\nOne last email from me. We handle everything: the text, getting it online and linking it to your Google listing. You just send us a few photos.\n\nIs this something for {{company}} this year?"
        }
    ],
    outdated_website: [
        {
            subject: 'Quelques idées pour le site de {{company}}',
            subject_en: "A few ideas for {{company}}'s website",
            template: "Bonjour {{name}},\n\nJ'ai regardé le site de {{company}} sur mon téléphone.\n\nJ'ai quelques idées simples pour que vos visiteurs trouvent plus vite vos services et vous joignent en un clic. Voici un site qu'on a refait récemment : https://caissiecapeoasis.com\n\nVoulez-vous que je vous envoie mes idées pour le vôtre ? Un simple « oui » suffit.",
            template_en: "Hi {{name}},\n\nI looked at {{company}}'s website on my phone.\n\nI have a few simple ideas to help your visitors find your services faster and reach you in one tap. Here's a site we redid recently: https://caissiecapeoasis.com\n\nWould you like me to send you my ideas for yours? A simple \"yes\" is all I need."
        },
        {
            template: "Bonjour {{name}},\n\nPetite relance : mes idées pour le site de {{company}} tiennent en quelques points, sans engagement. On garde ce qui fonctionne déjà chez vous.\n\nVoulez-vous que je vous les envoie ?",
            template_en: "Hi {{name}},\n\nA quick follow-up: my ideas for {{company}}'s website fit in a few points, no strings attached. We keep what already works for you.\n\nWould you like me to send them?"
        }
    ],
    social_only: [
        {
            subject: '{{company}} : un site en plus de vos réseaux',
            subject_en: '{{company}}: a website alongside your social pages',
            template: "Bonjour {{name}},\n\nJ'ai vu la page de {{company}} sur les réseaux sociaux.\n\nUn site à votre nom permet aux gens qui vous cherchent sur Google de trouver vos services et vos coordonnées, et de vous joindre, même s'ils ne sont pas sur Facebook ou Instagram. Voici un exemple qu'on a réalisé : https://caissiecapeoasis.com\n\nVoulez-vous que je vous montre à quoi ressemblerait le vôtre ? Un simple « oui » suffit.",
            template_en: "Hi {{name}},\n\nI saw {{company}}'s page on social media.\n\nA website of your own lets people who search for you on Google find your services and contact details and reach you, even if they're not on Facebook or Instagram. Here's one we built: https://caissiecapeoasis.com\n\nWould you like to see what yours could look like? A simple \"yes\" is all I need."
        },
        {
            template: "Bonjour {{name}},\n\nJe reviens vers vous une dernière fois par courriel. Votre site peut reprendre vos plus belles publications, et on s'occupe de tout le reste.\n\nEst-ce un projet pour {{company}} cette année ?",
            template_en: "Hi {{name}},\n\nOne last email from me. Your website can feature your best posts, and we take care of everything else.\n\nIs this something for {{company}} this year?"
        }
    ],
    generic_us: [
        {
            subject: 'Quick question for {{company}}',
            subject_en: 'Quick question for {{company}}',
            template: "Hi {{name}},\n\nI came across {{company}} and put together a few ideas to help more of your visitors call you or ask for a quote.\n\nHere's a site we built recently: https://caissiecapeoasis.com\n\nWould you like me to send you what I'd do for {{company}}? A simple \"yes\" is all I need.",
            template_en: "Hi {{name}},\n\nI came across {{company}} and put together a few ideas to help more of your visitors call you or ask for a quote.\n\nHere's a site we built recently: https://caissiecapeoasis.com\n\nWould you like me to send you what I'd do for {{company}}? A simple \"yes\" is all I need."
        },
        {
            template: "Hi {{name}},\n\nJust bringing this back to the top of your inbox. We handle everything: the website, the text and linking it to your Google listing.\n\nIs this something you'd like for {{company}} this year?",
            template_en: "Hi {{name}},\n\nJust bringing this back to the top of your inbox. We handle everything: the website, the text and linking it to your Google listing.\n\nIs this something you'd like for {{company}} this year?"
        }
    ]
};

// Which copy each sequence gets (by id first, then by category)
const BY_ID = { seq_custom_1795703836935: 'generic_us' };
const copyFor = (seq) => COPY[BY_ID[seq.id]] || COPY[seq.targetCategory] || null;

const isEmail = (st) => st?.channel === 'email';
const email = (c, delayHours) => ({ channel: 'email', delayHours, subject: c.subject || '', subject_en: c.subject_en || '', template: c.template, template_en: c.template_en, seededBy: SEED });

/**
 * Returns the sequence's steps with the 2 emails inserted (unchanged when it already has email steps or no copy fits).
 * SMS steps keep their text; only the SMS right after the first email moves to J+2 when it was earlier.
 */
function mixSteps(seq) {
    const steps = Array.isArray(seq.steps) ? seq.steps : [];
    const copy = copyFor(seq);
    if (!copy || steps.some(isEmail) || steps.length < 2) return null;
    const sms = steps.map(st => ({ ...st, channel: 'sms' }));
    let out;
    if (sms.length >= 5) {
        // SMS1 · SMS2 · ✉️A J+1 · SMS3 (≥ J+2) · SMS4 · ✉️B J+14 · rest
        const s3 = { ...sms[2], delayHours: Math.max(Number(sms[2].delayHours) || 0, 48) };
        out = [sms[0], sms[1], email(copy[0], 24), s3, sms[3], email(copy[1], Math.max(336, (Number(sms[3].delayHours) || 0) + 24)), ...sms.slice(4)];
    } else {
        // short sequence (3 steps): SMS1 · ✉️A J+1 · SMS2 J+2 · SMS3 J+4 · ✉️B J+7
        out = [sms[0], email(copy[0], 24), { ...sms[1], delayHours: 48 }, ...(sms[2] ? [{ ...sms[2], delayHours: 96 }] : []), email(copy[1], 168)];
    }
    return out.map((st, i) => ({ ...st, stepNumber: i + 1 }));
}

module.exports = { SEED, COPY, mixSteps, copyFor };
