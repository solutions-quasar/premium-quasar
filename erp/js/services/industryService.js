/**
 * Industry of a lead, grouped into families (ERP › Leads › filter "Industrie").
 * Lead categories come from Google Maps, spreadsheets and the AI in many spellings ("funeral", "Funeral home",
 * "services funéraires", "Salon funéraire"…): each family gathers them with one pattern. A lead whose category
 * matches no family keeps its own category (cleaned) as its group, so any industry can be filtered.
 * The family comes from the category first, then the business name when the category says nothing.
 */
export const FAMILIES = [
    ['funeral', 'Funéraire', 'Funeral', /fun[ée]r|funeral|mortuar|cr[ée]mat|thanato|embaum|embalm|cemet|cimeti|obituar|n[ée]crolog|funeraria|memorial home|columbari|pompes fun/i],
    ['dental', 'Dentaire', 'Dental', /\bdent(ist|aire|al|iste|ure|isterie)|orthodon|denturo|hygi[eè]n(e|iste) dent|endodon|periodon|parodon/i],
    ['roofing', 'Toiture', 'Roofing', /toit|couvreur|roof|bardeau|shingle|gutter|goutti[eè]re/i],
    ['plumbing', 'Plomberie', 'Plumbing', /plomb|plumb|drain|d[ée]bouch/i],
    ['electrical', 'Électricité', 'Electrical', /[ée]lectric|electrician|[ée]lectricien/i],
    ['hvac', 'Chauffage / climatisation', 'HVAC', /hvac|chauffage|heating|climatis|air condition|thermopomp|heat pump|ventilation|furnace|fournaise/i],
    ['landscaping', 'Paysagement', 'Landscaping', /paysag|landscap|lawn|pelouse|d[ée]neig|snow removal|arbor|[ée]lagu|tree service|jardin/i],
    ['construction', 'Construction / rénovation', 'Construction / renovation', /construct|r[ée]nov|renovat|contract|entrepreneur|charpent|carpent|menuis|b[ée]ton|concrete|masonry|ma[çc]onn|drywall|gypse|pav(age|ing)|excavat|fondation|foundation|isolation|insulation|fen[eê]tre|window|\bportes?\b|\bdoors?\b|armoires de cuisine|kitchen cabinet|[ée]b[ée]nist/i],
    ['painting', 'Peinture', 'Painting', /peint|paint/i],
    ['flooring', 'Plancher', 'Flooring', /plancher|floor|c[ée]ramique|tile|carrel|tapis|carpet/i],
    ['cleaning', 'Entretien / ménage', 'Cleaning', /m[ée]nage|clean|entretien|janitor|nettoy|pressure wash|lavage/i],
    ['auto', 'Automobile', 'Automotive', /auto|garage|m[ée]cani|mechanic|car (wash|repair|dealer)|carross|body shop|pneu|\btires?\b|concession|vehicle|v[ée]hicule|towing|remorqu/i],
    ['restaurant', 'Restauration', 'Food & restaurants', /restaurant|resto|caf[ée]|coffee|bistro|pizz|boulang|bakery|traiteur|catering|bar\b|brasserie|food|p[aâ]tisser|sushi|grill/i],
    ['beauty', 'Beauté / esthétique', 'Beauty / aesthetics', /coiff|\bhair|\bsalon\b|barb|esth[ée]ti|aesthetic|beaut|spa\b|med ?spa|ongle|nail|lash|cils|maquill|makeup|tattoo|tatou|laser|botox|injectab/i],
    ['wellness', 'Santé / bien-être', 'Health / wellness', /physio|chiro|ost[ée]o|massot|massage|naturo|acupunct|kin[ée]si|ergoth|psycho|th[ée]rap|wellness|mieux-[eê]tre|nutrition|di[ée]t[ée]t|yoga|pilates|hormon/i],
    ['medical', 'Médical / clinique', 'Medical / clinic', /m[ée]dic|clinic|clinique|doctor|m[ée]decin|optom|opticien|optic|audiolog|pharmac|podiat|podolog|dermat|sant[ée]/i],
    ['fitness', 'Sport / gym', 'Fitness / gym', /gym|fitness|entra[iî]neur|crossfit|martial|boxing|\bboxe\b|\bdanse\b|\bdance\b|\bsports?\b/i],
    ['veterinary', 'Vétérinaire / animaux', 'Veterinary / pets', /v[ée]t[ée]rin|veterin|animal|pet\b|toilett|grooming|chenil|kennel/i],
    ['legal', 'Juridique / notaire', 'Legal', /avocat|lawyer|law firm|legal|notai|notary|juridi|paralegal/i],
    ['finance', 'Comptabilité / finance', 'Accounting / finance', /compta|account|cpa\b|fiscal|tax\b|imp[oô]t|financ|bookkeep|tenue de livres|courtier hypoth|mortgage|planificat/i],
    ['insurance', 'Assurance', 'Insurance', /assur|insur/i],
    ['realestate', 'Immobilier', 'Real estate', /immobil|real estate|realt|courtier immo|property manag|gestion immo/i],
    ['events', 'Événements / photo', 'Events / photo', /[ée]v[ée]nement|\bevents?\b|mariage|wedding|photo|vid[ée]ograph|dj\b|d[ée]cor|location de salle|venue/i],
    ['hr', 'Conseil / RH', 'Consulting / HR', /consult|conseil|rh\b|ressources humaines|human resources|recrut|recruit|coach|formation|training/i],
    ['moving', 'Déménagement / transport', 'Moving / transport', /d[ée]m[ée]nag|moving|movers|transport|camionn|trucking|courier|livraison/i],
    ['security', 'Sécurité / serrurerie', 'Security / locksmith', /s[ée]curit|security|serrur|locksmith|alarm|surveillance/i],
    ['retail', 'Commerce de détail', 'Retail', /boutique|magasin|store|shop|d[ée]tail|retail|fleur|florist|bijou|jewel|v[eê]tement|clothing/i],
    ['education', 'Éducation / garderie', 'Education / childcare', /garderie|daycare|cpe\b|[ée]cole|school|tutor|tutorat|acad[ée]m/i],
    ['hospitality', 'Hébergement / tourisme', 'Hospitality / tourism', /h[oô]tel|motel|auberge|inn\b|g[iî]te|b&b|camping|tourism|touris/i],
];
const NONE = '_none';

const clean = (v) => String(v || '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

/** { key, label } of a lead's industry. key = a family key, 'cat:<category>' or '_none'. */
export function industryOf(lead, lang = 'fr') {
    const fam = (txt) => FAMILIES.find(f => f[3].test(txt));
    // The audit's diagnosis ("outdated_website"…) is not an industry: then the industry kept aside by the audit
    const PAIN = /^(no website|outdated website|directory only|missing gmb website|modern no ai|franchise|unclassified)$/i;
    const real = [lead?.industry, lead?.category, lead?.business_type].map(clean).find(c => c && !PAIN.test(c)) || '';
    const f = (real && fam(real)) || fam(clean(lead?.business_name || lead?.name || ''));
    if (f) return { key: f[0], label: lang === 'en' ? f[2] : f[1] };
    if (real) return { key: `cat:${real.toLowerCase()}`, label: real.charAt(0).toUpperCase() + real.slice(1) };
    return { key: NONE, label: lang === 'en' ? 'Not classified' : 'Non classé' };
}

/** The industries present in a list of leads, most common first: [{ key, label, count }]. */
export function industriesIn(leads, lang = 'fr') {
    const m = new Map();
    for (const l of leads || []) {
        const i = industryOf(l, lang);
        const cur = m.get(i.key) || { ...i, count: 0 };
        cur.count++; m.set(i.key, cur);
    }
    return [...m.values()].sort((a, b) => (a.key === NONE) - (b.key === NONE) || b.count - a.count || a.label.localeCompare(b.label));
}

/** Leads of one industry ('ALL' = every lead). */
export const ofIndustry = (leads, key) => (!key || key === 'ALL' ? leads : (leads || []).filter(l => industryOf(l).key === key));
