/**
 * Marketing › the industries the videos target: US businesses where competition is high and one answered call
 * is worth a lot (professions, real estate, mortgage, contractors, aesthetics). One recurring character per family.
 * Each family carries its advertising rules: what the AI is told (rulesText) and what guard.js flags (REGULATED).
 *   FAMILIES[id]   { label, owner, industries[], rule, realcall }   realcall: false = no real call recording (privacy)
 *   rulesText      the block the AI prompts include (cartoon, SMS)
 *   REGULATED      [{ re, level, family, message }] wording that breaks an advertising rule
 */
const FAMILIES = {
    legal: {
        label: 'Avocats', owner: 'linda', realcall: false,
        industries: ['personal injury lawyer', 'immigration lawyer', 'family and divorce lawyer', 'criminal defense lawyer', 'estate planning attorney', 'bankruptcy attorney'],
        rule: 'Avocats : jamais de garantie de résultat (« we\'ll win », « guaranteed settlement »), jamais « best lawyer » ni de montant obtenu, pas de faux client. Q ne donne JAMAIS de conseil juridique : il prend les infos et réserve la consultation avec l\'avocat. La légende commence par « Attorney Advertising. ».'
    },
    aesthetics: {
        label: 'Med spas, injections, chirurgie esthétique', owner: 'nina', realcall: false,
        industries: ['med spa', 'Botox and fillers clinic', 'laser and skin clinic', 'plastic surgeon', 'weight loss clinic', 'IV therapy and wellness clinic', 'hair restoration clinic'],
        rule: 'Esthétique et santé : aucune promesse de résultat (« look 10 years younger », « painless », « no downtime », « permanent »), pas d\'avant/après, pas d\'allégation médicale, jamais un vrai patient. Q ne donne JAMAIS d\'avis médical : il répond aux questions pratiques et réserve la consultation.'
    },
    realestate: {
        label: 'Agents et courtiers immobiliers', owner: 'tony', realcall: true,
        industries: ['real estate agent', 'real estate team', 'property manager', 'new home builder'],
        rule: 'Immobilier (Fair Housing) : jamais de préférence ou d\'exclusion liée à la famille, aux enfants, à la religion, à l\'origine, au sexe, à l\'âge ou au handicap (pas de « perfect for young families », « safe neighborhood », « no kids », « walking distance to church »). On parle de la maison et du service, pas des gens. Le nom du courtier apparaît dans la légende (« Brokered by … » si connu).'
    },
    mortgage: {
        label: 'Mortgage loan officers', owner: 'marcus', realcall: false,
        industries: ['mortgage loan officer', 'mortgage broker', 'refinance specialist', 'first-time home buyer lender'],
        rule: 'Hypothèque : JAMAIS de taux, d\'APR, de mensualité, de mise de fonds chiffrée ni de « lowest rate » ; jamais « guaranteed approval », « no credit check » ou « pre-approved in minutes ». Q prend les infos et réserve un appel avec le loan officer, qui seul parle de taux. La légende finit par « NMLS #____ · Equal Housing Opportunity » (Benjamin remplit le numéro).'
    },
    contractors: {
        label: 'Contracteurs', owner: 'dave', realcall: true,
        industries: ['roofing contractor', 'kitchen and bath remodeler', 'HVAC company', 'foundation and waterproofing', 'pool builder', 'solar installer', 'plumber', 'electrician', 'general contractor'],
        rule: 'Contracteurs : pas de prix ni de délai inventés (Q propose une soumission gratuite ou un rappel), pas de licence ou d\'assurance inventée.'
    },
    dental: {
        label: 'Dentistes (implants, Invisalign, esthétique)', owner: 'priya', realcall: false,
        industries: ['cosmetic dentist', 'dental implants clinic', 'Invisalign and orthodontics', 'family dentist'],
        rule: 'Dentistes : aucune promesse de résultat (« perfect smile », « painless »), pas de faux patient, jamais un vrai patient. Q réserve et répond aux questions pratiques, pas d\'avis médical.'
    },
    finance: {
        label: 'Comptables, CPA, conseillers', owner: 'frank', realcall: false,
        industries: ['CPA firm', 'tax preparer', 'bookkeeping firm', 'financial advisor', 'insurance agency'],
        rule: 'Finances : jamais « maximum refund », « guaranteed refund » ni d\'économie ou de rendement chiffré ; pas de témoignage de client. Q réserve le rendez-vous et dit quels documents apporter, pas de conseil fiscal ou financier.'
    }
};
const OWNER_FAMILY = Object.fromEntries(Object.entries(FAMILIES).map(([id, f]) => [f.owner, id]));
const ALL = Object.values(FAMILIES).flatMap(f => f.industries);

const rulesText = `Industries visées (États-Unis, forte concurrence, un client vaut cher) : ${Object.values(FAMILIES).map(f => `${f.label} (${f.industries.join(', ')})`).join(' ; ')}.
Règles de publicité de chaque industrie (obligatoires) :
${Object.values(FAMILIES).map(f => `- ${f.rule}`).join('\n')}`;

// Wording that breaks an advertising rule (any family: the same words are wrong everywhere)
const REGULATED = [
    { re: /\b\d+(?:\.\d+)?\s?%\s*(?:APR|rate|interest|fixed|ARM)\b|\b(?:rates?|APR)\s+(?:as low as|from|of|at|starting at)\s+\d/i, level: 'error', family: 'mortgage', message: 'taux affiché : un taux en publicité exige des mentions légales complètes. Retirez-le, le loan officer en parle au téléphone.' },
    { re: /\$\s?\d[\d,]*\s*(?:\/\s?mo\b|a month|per month|monthly)|\b(?:down payment of|only)\s+\d+\s?%\s*down\b/i, level: 'error', family: 'mortgage', message: 'mensualité ou mise de fonds chiffrée : interdite sans mentions légales. Retirez-la.' },
    { re: /\b(?:guaranteed|instant)\s+(?:approval|pre-?approval)|\bno credit check\b|\blowest rates?\b|\bpre-?approved in \d+/i, level: 'error', family: 'mortgage', message: 'promesse d\'approbation ou de meilleur taux : interdite en publicité hypothécaire.' },
    { re: /\b(?:we(?:'ll| will)\s+win|guaranteed?\s+(?:win|settlement|outcome|results?|refund)|best (?:lawyer|attorney)s?|maximum refund)\b/i, level: 'error', family: 'legal', message: 'garantie de résultat : interdite (avocats, santé, impôts). Dites ce que le cabinet fait, pas ce qu\'il obtiendra.' },
    { re: /\b(?:look|feel)\s+\d+\s+years?\s+younger\b|\bpainless\b|\bno downtime\b|\bpermanent results?\b|\bperfect smile\b|\bbefore\s*(?:&|and|\/)\s*after\b/i, level: 'warn', family: 'aesthetics', message: 'promesse de résultat ou avant/après : seulement avec de vraies photos et l\'accord écrit du patient. Sinon retirez-la.' },
    { re: /\b(?:perfect|ideal|great) for (?:young )?(?:families|couples|singles|retirees|kids)\b|\bsafe neighborhood\b|\bno (?:kids|children)\b|\b(?:christian|exclusive) (?:community|neighborhood)\b|\bwalking distance to (?:church|mosque|synagogue)\b/i, level: 'error', family: 'realestate', message: 'Fair Housing : décrivez la maison, pas le type de personne qui devrait l\'habiter.' }
];

/** The legal mentions a family's caption must carry (added if the AI forgot them). */
function withNotes(family, caption = '') {
    let c = String(caption || '').trim();
    if (family === 'legal' && !/attorney advertising/i.test(c)) c = 'Attorney Advertising. ' + c;
    if (family === 'mortgage' && !/NMLS/i.test(c)) c += '\n\nNMLS #____ · Equal Housing Opportunity';   // Benjamin fills the number (guard flags ____)
    else if (family === 'mortgage' && !/equal housing/i.test(c)) c += ' · Equal Housing Opportunity';
    return c.trim();
}

module.exports = { FAMILIES, OWNER_FAMILY, ALL, rulesText, REGULATED, withNotes };
