/**
 * Marketing › SMS conversation videos ("Conversation SMS"): a customer texts a business, Q (the Quasar assistant) answers.
 * The browser draws it (js/modules/marketing_sms.js, labelled "Example conversation"); here: how the AI writes one
 * (one call, strict JSON schema) for a batch of "Créer", and how it becomes a library video { style: 'sms', contact, scenes }.
 * Two audiences: 'client' = a customer texts a business (Q answers for it); 'quasar' = a business owner texts
 * Solutions Quasar with a question or an objection ("why you?", "I can build my site with AI").
 */
const text = (v, max = 2000) => String(v ?? '').slice(0, max);
const industries = require('./industries');
const FAMILY_IDS = Object.keys(industries.FAMILIES);

// The kinds of questions a conversation can answer (the idea picks one or mixes two or three)
const QUESTIONS = ['prix / soumission', 'heures d\'ouverture', 'disponibilité et prise de rendez-vous', 'urgence le soir ou la fin de semaine',
    'adresse, stationnement, zone desservie', 'assurances et paiement', 'suivi d\'un rendez-vous (déplacer, annuler, rappel)', 'question technique simple avant de venir'];

const S = { type: 'string' };
const SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['title', 'caption', 'hashtags', 'family', 'contact', 'theme', 'hook', 'time', 'messages', 'endTitle', 'endChip'],
    properties: {
        title: S, caption: S, hashtags: { type: 'array', items: S },
        family: { type: 'string', enum: FAMILY_IDS, description: 'The industry family of the business in the conversation.' },
        contact: { type: 'string', description: 'The business name shown at the top of the chat (a made-up, plausible local business; never a real brand).' },
        theme: { type: 'string', enum: ['light', 'dark'] },
        hook: { type: 'string', description: 'Opening line over the chat, 4 to 10 words; "\\n" may split it in two (e.g. "11:42 p.m.\\nA customer texts a dentist.").' },
        time: { type: 'string', description: 'Time of the first text, e.g. "11:42 p.m." or "23 h 42".' },
        messages: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['from', 'text'], properties: { from: { type: 'string', enum: ['customer', 'q'] }, text: S } } },
        endTitle: { type: 'string', description: 'Ending line, 4 to 10 words; "\\n" may split it in two.' },
        endChip: { type: 'string', description: 'Banner with the brand and site, e.g. "Solutions Quasar · solutionsquasar.ca".' }
    }
};

const rules = `Tu écris une VIDÉO « CONVERSATION SMS » : l'écran d'un téléphone, un client écrit par texto à une entreprise et Q, l'assistant IA de Solutions Quasar, répond pour l'entreprise. La vidéo porte la mention « Exemple de conversation ».
contact = le nom de l'entreprise en haut de la conversation : un nom inventé et crédible du métier de l'idée (jamais une vraie marque), ou le nom du client de Quasar s'il est donné.
${industries.rulesText}
family = la famille de l'entreprise de la conversation. Q ne donne jamais de taux, de conseil juridique, médical, fiscal ou financier : il répond aux questions pratiques, qualifie et réserve avec le professionnel.
Types de questions possibles : ${QUESTIONS.join(', ')}. L'idée dit lequel ; sinon, choisis-en un et fais-le bien.
messages : 4 à 8 textos, le client commence, ils alternent (Q peut envoyer 2 textos de suite). Textos courts et naturels comme de vrais SMS (5 à 30 mots), un émoji au plus de temps en temps.
Q répond vite, poliment, concrètement, et finit par une action : réserver, confirmer, rappeler, envoyer un rappel. Le client repart satisfait.
Honnêteté (obligatoire) : Q ne promet que ce que l'agent fait vraiment (répondre 24/7 par texto et au téléphone, donner les infos de l'entreprise, prendre et déplacer les rendez-vous, envoyer des rappels, transmettre au propriétaire). JAMAIS de prix, de tarif, de rabais ou de délai chiffré inventé : à une question de prix, Q explique que ça dépend du travail et propose une soumission gratuite ou une visite, ou dit que le propriétaire rappelle avec le prix. Pas de diagnostic médical ou juridique. Pas de vraie personne. Un conseil de sécurité simple est permis (ex. fermer la valve d'eau).
hook = la situation en une phrase (l'heure et qui écrit à qui), time = l'heure du premier texto, endTitle = ce qu'il faut retenir (ex. « Every text answered.\\nEven at 11 p.m. »), endChip = « Solutions Quasar · solutionsquasar.ca » (ou le site du client).
theme : "light" ou "dark" (dark va bien aux scènes de nuit).`;

// Second audience: a business owner texts Solutions Quasar itself (questions and objections of a prospect)
const OBJECTIONS = ['pourquoi vous choisir plutôt qu\'un autre', 'je peux faire mon site tout seul avec l\'IA (Wix, ChatGPT…)', 'c\'est trop cher pour moi',
    'mon neveu / un ami me fait ça', 'je n\'ai pas le temps de m\'en occuper', 'est-ce que l\'agent IA au téléphone marche vraiment, les clients vont-ils raccrocher ?',
    'j\'ai déjà un site', 'je reçois assez d\'appels', 'qu\'est-ce qui arrive après la livraison (suivi, modifications)', 'comment ça se passe, concrètement'];

const quasarRules = `Tu écris une VIDÉO « CONVERSATION SMS » : l'écran d'un téléphone, un PROPRIÉTAIRE DE PME écrit par texto à SOLUTIONS QUASAR et Q, l'assistant IA de Quasar, lui répond. La vidéo porte la mention « Exemple de conversation ».
contact = "Solutions Quasar" (toujours).
Le propriétaire est dans une de ces industries (family = la sienne) : ${Object.values(industries.FAMILIES).map(f => f.label).join(', ')}.
Le propriétaire pose une vraie question ou une objection : ${OBJECTIONS.join(', ')}. L'idée dit laquelle.
messages : 4 à 8 textos, le propriétaire commence (ton direct, parfois sceptique, comme un vrai texto), ils alternent (Q peut envoyer 2 textos de suite). Textos courts (5 à 35 mots).
Q répond avec respect et honnêteté : il donne raison à ce qui est vrai (« Oui, vous pouvez faire un site avec l'IA ! ») puis explique concrètement ce que Quasar ajoute, en mots simples : on fait tout pour vous (site, textes, photos, mise en ligne), être trouvé sur Google dans votre ville, un agent IA qui répond aux appels et aux textos 24/7 et prend les rendez-vous, un ERP/CRM pour suivre clients et soumissions, quelqu'un à Moncton qui s'en occupe après la livraison. Jamais de dénigrement des outils, des concurrents ou du neveu.
Honnêteté (obligatoire) : pas de statistique, de pourcentage, de « X fois plus », de garantie de résultat ni de faux client. Aucun prix sauf ceux que Benjamin donne dans le thème ; sinon Q propose de voir le prix ensemble selon ce dont l'entreprise a besoin. Pas de jargon (SEO, CTA, conversion…).
Q finit par une action simple : un appel de 15 minutes, une démo sur l'entreprise du propriétaire, ou « je vous montre ce que ça donnerait ». Le propriétaire repart intéressé (pas forcément convaincu à 100 % : reste crédible).
hook = la situation en une phrase (ex. « A plumber texts us:\\n"I can just build my site with AI." »), time = l'heure du premier texto, endTitle = ce qu'il faut retenir, endChip = « Solutions Quasar · solutionsquasar.ca ».
theme : "light" ou "dark".`;
const rulesFor = (audience) => (audience === 'quasar' ? quasarRules : rules);

/** The AI's conversation → a library video item (kind video, style sms). */
function clean(out, { format = 'vertical', accent = '#dfa53a', audience = 'client' } = {}) {
    if (audience === 'quasar') out = { ...out, contact: 'Solutions Quasar' };
    const msgs = (Array.isArray(out?.messages) ? out.messages : []).slice(0, 12)
        .map(m => ({ sms: m?.from === 'q' ? 'out' : 'in', text: text(m?.text, 400).trim() })).filter(m => m.text);
    return {
        title: text(out?.title, 120), caption: audience === 'quasar' ? text(out?.caption, 2000) : industries.withNotes(out?.family, text(out?.caption, 2000)),
        hashtags: (out?.hashtags || []).slice(0, 12).map(h => text(h, 40).replace(/^#/, '').replace(/\s+/g, '')).filter(Boolean),
        video: {
            format: format === 'square' ? 'square' : 'vertical', accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#dfa53a', style: 'sms',
            theme: out?.theme === 'dark' ? 'dark' : 'light', contact: text(out?.contact, 60) || 'Solutions Quasar',
            scenes: [
                { sms: 'intro', title: text(out?.hook, 120), sub: text(out?.time, 20) },
                ...msgs,
                { sms: 'end', title: text(out?.endTitle, 120), chip: text(out?.endChip, 60) || 'Solutions Quasar · solutionsquasar.ca' }
            ]
        }
    };
}

module.exports = { SCHEMA, rules, rulesFor, clean, QUESTIONS, OBJECTIONS };
