/**
 * Marketing › character videos ("Vidéo personnages"): the recurring Quasar cast acts a short episode, in English.
 * The browser draws it (js/modules/marketing_cartoon.js, same beats and fields); here: who the characters are,
 * the voice of each one (Telnyx), and how the AI writes an episode (one call, strict JSON schema) for a batch of "Créer".
 *   VOICES[id]            the Telnyx voice of a character (voice.js picks it from the scene's speaker)
 *   rules                 what the AI is told (series format, beats, humour, honesty)
 *   SCHEMA / clean(out)   the episode the AI returns → a library video item { style: 'cartoon', theme, owner, scenes }
 */
const text = (v, max = 2000) => String(v ?? '').slice(0, max);
const industries = require('./industries');

// One owner per target industry family (industries.js), plus Q (the Quasar assistant) and Ringo (the phone) in every episode.
// retired: kept only so older episodes still play and can be re-voiced; never offered to the AI.
const CAST = {
    dave: { name: 'Dave', who: 'contractor: roofing, remodeling, HVAC (orange cap, big mustache), always on a roof or in a crawl space when the phone rings', family: 'contractors' },
    linda: { name: 'Linda', who: 'attorney, runs a small law firm (injury, immigration, family law), sharp, in court when new clients call', family: 'legal' },
    nina: { name: 'Nina', who: 'owns a med spa (Botox, fillers, laser), glamorous and upbeat, hands busy with a client when people text to book', family: 'aesthetics' },
    tony: { name: 'Tony', who: 'real estate agent, big smile, always at a showing or an open house when buyers and sellers call', family: 'realestate' },
    marcus: { name: 'Marcus', who: 'mortgage loan officer, calm and trustworthy, knows the first lender to call back wins the client (never says a rate)', family: 'mortgage' },
    priya: { name: 'Dr. Priya', who: 'cosmetic dentist (implants, Invisalign), organised but drowning in calls between patients', family: 'dental' },
    frank: { name: 'Frank', who: 'CPA and tax preparer, buried in paperwork, tax season makes the phone explode', family: 'finance' },
    maggie: { name: 'Maggie', who: 'runs a care home and a daycare', family: 'care', retired: true },
    marco: { name: 'Chef Marco', who: 'owns a busy restaurant', family: 'food', retired: true },
    ray: { name: 'Ray', who: 'runs a trucking and auto repair shop', family: 'industry', retired: true },
    walter: { name: 'Walter', who: 'funeral director: ALWAYS calm, gentle and respectful', family: 'funeral', retired: true },
    q: { name: 'Q', who: 'the Quasar AI assistant: a small gold robot with a screen face and a red cape, cool, kind, a bit smug' },
    ringo: { name: 'Ringo', who: 'the phone: never stops ringing, dramatic, faints when calls pile up, falls in love with Q' }
};
const OWNERS = Object.keys(CAST).filter(id => CAST[id].family && !CAST[id].retired);
const PEOPLE = Object.keys(CAST).filter(id => !CAST[id].retired);   // who the AI may cast
const EVERYONE = Object.keys(CAST);
// Telnyx Ultra voices (en-US), picked to fit each character; MARKETING_VOICE_<ID> overrides one.
const VOICES = {
    dave: 'Telnyx.Ultra.3d83e30f-c31b-4f26-b442-7075feafa53a',    // Wade – warm country drawl
    priya: 'Telnyx.Ultra.c894559e-d529-4d70-a6fb-3330ecf7ef6b',   // Iris – friendly specialist
    maggie: 'Telnyx.Ultra.d7e54830-4754-4b17-952c-bcdb7e80a2fb',  // Mabel – grandmotherly
    marco: 'Telnyx.Ultra.7360f116-6306-4e9a-b487-1235f35a0f21',   // Marty – bold and loud
    linda: 'Telnyx.Ultra.0ee8beaa-db49-4024-940d-c7ea09b590b3',   // Morgan – executive
    nina: 'Telnyx.Ultra.10bd4af4-825b-49b8-b8bd-0ca11865536e',    // Rachel – polished, refined
    tony: 'Telnyx.Ultra.820a3788-2b37-4d21-847a-b65d8a68c99a',    // Tyler – friendly salesman
    marcus: 'Telnyx.Ultra.68fb6747-b6ea-4c44-a18e-4e29921424d3',  // Derek – deep, high-trust advisor
    frank: 'Telnyx.Ultra.50d6beb4-80ea-4802-8387-6c948fe84208',   // Alfred – playful, older
    ray: 'Telnyx.Ultra.23112795-d54e-4560-9568-791a87c30201',     // Darius – husky
    walter: 'Telnyx.Ultra.98a34ef2-2140-4c28-9c71-663dc4dd7022',  // Clyde – calm, gentle
    q: 'Telnyx.Ultra.2a17e905-8f14-4db7-9b9d-9223a8e3f278',       // Jane – crisp digital guide
    ringo: 'Telnyx.Ultra.8f490c09-3b8f-4108-ac0c-51288154fa05'    // Yippy – high-energy cartoon
};
for (const id of EVERYONE) { const env = process.env[`MARKETING_VOICE_${id.toUpperCase()}`]; if (env) VOICES[id] = env; }

const BEATS = ['hook', 'chaos', 'fail', 'rescue', 'magic', 'payoff', 'talk'];
const MOODS = ['happy', 'worried', 'stressed', 'surprised', 'shocked', 'relieved', 'chill', 'focused', 'proud', 'cool', 'ringing', 'sad', 'ko', 'love', 'sleep', 'calm'];
const POSES = ['idle', 'wave', 'panic', 'point', 'cheer', 'phone', 'facepalm', 'hold'];
const MOODS_OF = { q: ['happy', 'focused', 'proud', 'cool'], ringo: ['calm', 'ringing', 'happy', 'sad', 'ko', 'love', 'sleep'] };
const HUMAN_MOODS = ['happy', 'worried', 'stressed', 'surprised', 'shocked', 'relieved', 'chill', 'sleep'];
const POSES_OF = { q: ['idle', 'wave', 'point', 'cheer'], ringo: ['idle', 'wave', 'cheer'] };

const S = { type: 'string' };
const SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['title', 'caption', 'hashtags', 'owner', 'theme', 'scenes'],
    properties: {
        title: { type: 'string', description: 'Episode title for the library and YouTube (English).' },
        caption: S, hashtags: { type: 'array', items: S },
        owner: { type: 'string', enum: OWNERS },
        theme: { type: 'string', enum: ['light', 'gold'] },
        scenes: {
            type: 'array',
            items: {
                type: 'object', additionalProperties: false,
                required: ['beat', 'title', 'sub', 'chip', 'burst', 'value', 'speaker', 'line', 'cast'],
                properties: {
                    beat: { type: 'string', enum: BEATS },
                    title: { type: 'string', description: 'On-screen title, 2 to 7 words ("" for hook). A line break "\\n" can split it in two.' },
                    sub: { type: 'string', description: 'Tiny label above the title (a time like "6:07 p.m.", "Episode 3"), or "".' },
                    chip: { type: 'string', description: 'Short banner under the title (2 to 6 words), or "".' },
                    burst: { type: 'string', description: 'A shout drawn on screen, no voice (1 to 3 words, e.g. "RING!", "NOOO!"), or "".' },
                    value: { type: 'string', description: 'fail only: a joke counter like "99+" (cartoon exaggeration), or "".' },
                    speaker: { type: 'string', enum: ['', ...PEOPLE] },
                    line: { type: 'string', description: 'What the speaker says out loud, 2 to 14 words, or "".' },
                    cast: { type: 'array', description: 'talk only: 1 to 3 characters on stage, [] otherwise.', items: { type: 'object', additionalProperties: false, required: ['id', 'mood', 'pose'], properties: { id: { type: 'string', enum: PEOPLE }, mood: { type: 'string', enum: MOODS }, pose: { type: 'string', enum: POSES } } } }
                }
            }
        }
    }
};

const rules = `Tu écris un ÉPISODE de la série animée de Solutions Quasar, en ANGLAIS (tous les textes, la légende et les hashtags compris).
La série : toujours les mêmes personnages, que les gens reconnaissent d'une vidéo à l'autre.
${PEOPLE.map(id => `- ${id} = ${CAST[id].name} : ${CAST[id].who}${CAST[id].family ? ` (famille ${CAST[id].family})` : ''}`).join('\n')}
owner = LE patron de l'épisode : celui dont la famille correspond à l'idée (dave si rien ne correspond). Q et Ringo sont dans chaque épisode.
${industries.rulesText}
Dans l'épisode, Q ne donne jamais de taux, de conseil juridique, médical, fiscal ou financier : il répond, qualifie et réserve le rendez-vous avec le patron. La scène « Vrai appel » n'existe pas ici.
Les scènes (beat), chacune a déjà sa mise en scène animée et ses bruitages ; tu remplis les textes :
  hook = le téléphone hurle en gros plan (title "", burst = le cri, ex. "RING RING RING!" ; line facultative de Ringo). TOUJOURS la 1re scène : la première seconde décide si les gens restent.
  chaos = le patron jongle avec tout ; title = la situation, sub = l'heure ou le contexte, chip = la chute courte (ex. "Plumber. Boss. Receptionist."), burst = "RING!".
  fail = les appels manqués s'empilent, Ringo s'évanouit, le patron panique ; title (ex. "Missed calls:"), value facultatif (ex. "99+", exagération de dessin animé), line du patron, burst ("NOOO!").
  rescue = Q arrive en volant avec sa cape ; title (ex. "Meet Q."), line de Q, courte et cool.
  magic = le calendrier se remplit tout seul ; title, chip = ce que Q fait VRAIMENT (répond, prend les rendez-vous, fait les suivis, 24/7), burst = la réaction du patron ("It booked them?!"), line de Q facultative.
  payoff = la fin : le patron retrouve sa soirée ; title, chip = "Solutions Quasar · solutionsquasar.ca" ou une variante courte avec le site ; line facultative. TOUJOURS la dernière scène.
  talk = un dialogue libre (cast = 1 à 3 personnages avec humeur et pose, speaker = celui qui parle, line).
5 à 8 scènes, 18 à 35 secondes au total. Une seule réplique (line) par scène, 2 à 14 mots, à l'oral, drôle et naturelle ; speaker = qui la dit ("" si personne). Les chiffres en lettres sauf l'heure.
Humour : situations vraies des propriétaires (appels sur un toit, en pleine audience au tribunal, pendant une injection, à une visite libre, pendant la saison des impôts, entre deux patients, le soir), exagération de dessin animé, running gags de la série (Ringo dramatique qui s'évanouit puis tombe amoureux de Q, Q un peu frimeur, le patron qui finit en mode relax). Jamais méchant, jamais de vraie personne ou de marque, jamais de personnage connu.
Honnêteté : Q ne promet que ce que l'agent fait pour vrai (répond aux appels et aux messages 24/7, prend les rendez-vous, fait les suivis, résume les appels). Pas de pourcentage, pas de « X fois plus », pas de prix, pas de faux témoignage. Le compteur de fail est une blague visible, pas une statistique.
Linda (avocate) : on rit de la situation (le téléphone en pleine audience), jamais d'un accident, d'une arrestation ou d'un divorce.
theme : "light" (dessin animé clair) ou "gold" (noir et or, plus chic) ; varie selon l'idée (gold va bien aux avocats, au med spa, à l'hypothèque, aux sujets haut de gamme).`;

const pick = (v, list, fb) => (list.includes(v) ? v : fb);

/** The AI's episode → a library video item (kind video, style cartoon). */
function clean(out, { format = 'vertical', accent = '#dfa53a' } = {}) {
    const owner = pick(out?.owner, OWNERS, 'dave');
    let scenes = (Array.isArray(out?.scenes) ? out.scenes : []).slice(0, 10).map(sc => {
        const beat = pick(sc.beat, BEATS, 'talk');
        const speaker = pick(sc.speaker, PEOPLE, '');
        const line = text(sc.line, 220).replace(/\s+/g, ' ').trim();
        const cast = beat === 'talk' ? (Array.isArray(sc.cast) ? sc.cast : []).slice(0, 3).filter(c => PEOPLE.includes(c?.id)).map(c => ({
            id: c.id,
            mood: pick(c.mood, MOODS_OF[c.id] || HUMAN_MOODS, (MOODS_OF[c.id] || HUMAN_MOODS)[0]),
            pose: pick(c.pose, POSES_OF[c.id] || POSES, 'idle')
        })) : [];
        return {
            beat, type: 'hook', title: text(sc.title, 120), sub: text(sc.sub, 40), chip: text(sc.chip, 60), burst: text(sc.burst, 30),
            value: beat === 'fail' ? text(sc.value, 8) : '', speaker: line ? speaker || (beat === 'rescue' || beat === 'magic' ? 'q' : owner) : '',
            narration: line, cast, items: [], seconds: 0
        };
    });
    if (!scenes.length || scenes[0].beat !== 'hook') scenes.unshift({ beat: 'hook', type: 'hook', title: '', sub: '', chip: '', burst: 'RING RING RING!', value: '', speaker: '', narration: '', cast: [], items: [], seconds: 0 });
    if (scenes[scenes.length - 1].beat !== 'payoff') scenes.push({ beat: 'payoff', type: 'hook', title: `${CAST[owner].name} gets the evening back.`, sub: '', chip: 'Solutions Quasar · solutionsquasar.ca', burst: '', value: '', speaker: '', narration: '', cast: [], items: [], seconds: 0 });
    if (owner === 'walter') scenes = scenes.map(sc => ({ ...sc, value: '', burst: sc.beat === 'hook' ? sc.burst : '' }));
    return {
        title: text(out?.title, 120), caption: industries.withNotes(industries.OWNER_FAMILY[owner], text(out?.caption, 2000)),
        hashtags: (out?.hashtags || []).slice(0, 12).map(h => text(h, 40).replace(/^#/, '').replace(/\s+/g, '')).filter(Boolean),
        video: { format: format === 'square' ? 'square' : 'vertical', accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#dfa53a', style: 'cartoon', theme: pick(out?.theme, ['light', 'gold'], 'light'), owner, scenes }
    };
}

module.exports = { CAST, OWNERS, PEOPLE, EVERYONE, VOICES, BEATS, SCHEMA, rules, clean };
