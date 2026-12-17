/**
 * Marketing › illustrated story videos ("Histoire illustrée", style 'tale'): simple cartoon characters with big
 * emotions, in close-up, one idea per shot; the picture tells the story, Katie's voice (English) supports it.
 * The browser draws them (js/modules/marketing_tale.js); here: how the AI turns ANY script or idea into shot cards
 * (one call, strict JSON schema), for the Studio (POST /tale) and for a batch of "Créer" (type 'tale'),
 * and how its answer becomes a library video { style: 'tale', owner, site, scenes }.
 */
const text = (v, max = 2000) => String(v ?? '').slice(0, max);
const industries = require('./industries');
const { CAST, OWNERS } = require('./cartoon');

const KINDS = ['person', 'prop', 'q', 'end'];
const WHO = ['owner', 'owner_off', 'client', 'client2', 'rival'];
const EMOTIONS = ['neutral', 'happy', 'laugh', 'relieved', 'worried', 'sad', 'angry', 'surprised', 'smug', 'tired', 'ouch'];
const GESTURES = ['none', 'phone', 'tool', 'thumb', 'cheek', 'up'];
const PROPS = ['none', 'phone', 'clock', 'calendar', 'leak', 'stars', 'sun', 'house', 'paper'];
const STATES = ['none', 'ringing', 'done'];
const BGS = ['sky', 'mint', 'sun', 'butter', 'peach', 'orange', 'coral', 'lilac', 'slate', 'blue', 'teal', 'gold'];
const S = { type: 'string' };
const SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['title', 'caption', 'hashtags', 'owner', 'shots'],
    properties: {
        title: S, caption: S, hashtags: { type: 'array', items: S },
        owner: { type: 'string', enum: OWNERS },
        shots: {
            type: 'array', items: {
                type: 'object', additionalProperties: false,
                required: ['kind', 'who', 'emotion', 'gesture', 'prop', 'propText', 'propState', 'big', 'bubble', 'title', 'bg', 'accent', 'voice'],
                properties: {
                    kind: { type: 'string', enum: KINDS },
                    who: { type: 'string', enum: WHO },
                    emotion: { type: 'string', enum: EMOTIONS },
                    gesture: { type: 'string', enum: GESTURES },
                    prop: { type: 'string', enum: PROPS },
                    propText: { type: 'string', description: 'calendar: the time or day ("4 PM", "MON"), phone ringing: the missed calls ("3"), clock/house/paper: an optional 1-2 word label, stars: the number of stars. "" otherwise.' },
                    propState: { type: 'string', enum: STATES },
                    big: { type: 'boolean', description: 'person + prop: true when the object IS the event of the shot (the leak, the pile of papers), shown big beside the character.' },
                    bubble: { type: 'string', description: 'What the character says or the sign under the object, 1 to 5 words, 20 characters max. "" for none.' },
                    title: { type: 'string', description: 'The big title at the top: 1 or 2 lines separated by "|", 13 characters max per line ("Hands full.", "Next plumber|wins.").' },
                    bg: { type: 'string', enum: BGS },
                    accent: { type: 'boolean', description: 'true for the good-news shots after Q (gold title and bubble).' },
                    voice: { type: 'string', description: 'The ONE sentence Katie says over this shot, English, 4 to 14 words.' }
                }
            }
        }
    }
};

const rules = `Tu écris une HISTOIRE ILLUSTRÉE : une vidéo verticale de 25 à 40 secondes faite de plans fixes en gros plan. Des personnages de dessin animé très simples, avec de grosses émotions, racontent l'histoire ; la voix de Katie (anglais) l'accompagne, une phrase par plan.
Règle d'or : l'histoire se comprend SANS LE SON. Chaque plan = UNE idée, montrée par le visage (émotion), le geste, un objet et un titre court. La voix dit la même chose avec d'autres mots, jamais une info que l'image ne montre pas.
Le patron (owner) est un des personnages récurrents de Solutions Quasar :
${OWNERS.map(id => `- ${id} = ${CAST[id].name} : ${CAST[id].who}`).join('\n')}
owner = celui dont l'industrie correspond au script (dave si rien ne correspond ; dave couvre tous les métiers de la construction : plombier, électricien, couvreur…).
Les personnages (who) : owner = le patron au travail, habillé pour son métier ; owner_off = le patron après le travail ; client = une cliente ; client2 = un client ; rival = le concurrent du même métier. Nomme les gens dans la voix (le patron par son prénom, la cliente « Sarah », le client « Mike ») ou dis « a patient », « a buyer »…
Les plans (shots), dans l'ordre de l'histoire, 7 à 10 :
  person = un personnage en gros plan (who, emotion, gesture), une bulle facultative (ce qu'il dit), un objet facultatif à côté (prop).
  prop = un objet en gros plan, plein écran (le téléphone qui sonne, le calendrier) ; bubble = l'écriteau sous l'objet (« Missed call », « Back at 1 p.m. »).
  q = Q, l'assistant de Quasar (un robot doré avec un casque d'écoute), qui répond ; bubble = sa première phrase au client. Une seule fois.
  end = le dernier plan, toujours : le patron soulagé avec Q et le site ; title = ce qu'il faut retenir (ex. « Every call,|answered. »).
La structure qui marche : le patron est occupé (mains prises) → le téléphone sonne → le client a un vrai problème et tombe sur la messagerie → il appelle le concurrent, qui gagne → Q répond, même le soir → le client a son rendez-vous → le patron en profite (rendez-vous réservés pendant qu'il travaille, soirée retrouvée) → fin. Si Benjamin donne son propre script, SUIS SON SCRIPT : découpe-le en plans dans son ordre, garde ses idées et ses mots, et ajoute seulement ce qu'il faut pour que l'image raconte (émotions, objets, titres).
Émotions : ${EMOTIONS.join(', ')} (ouch = joue enflée, mal de dents). Gestes : phone = téléphone à l'oreille, tool = l'outil de son métier, thumb = pouce levé, cheek = main sur la joue, up = bras levés de joie, none.
Objets : phone (propState ringing = sonne avec un badge, done = coche verte), clock, calendar (propText = l'heure, propState done = coche), leak = fuite d'eau (plomberie), stars = étoiles d'avis, sun = soleil derrière (fin de journée, liberté), house, paper = pile de papiers. none sinon.
Fonds (bg) : couleurs vives différentes d'un plan à l'autre ; tons chauds ou ternes pour le problème (orange, coral, lilac, slate), clairs et vifs pour la solution (teal pour Q, blue, butter, gold pour la fin).
Textes : title = 1 ou 2 lignes séparées par « | », 13 caractères au plus par ligne, compréhensible d'un coup d'œil. bubble = 5 mots au plus, 20 caractères au plus. voice = une seule phrase simple et naturelle, 4 à 14 mots, les chiffres en lettres sauf l'heure.
Tout est en ANGLAIS (titres, bulles, voix, title, caption, hashtags), même si le script est en français : traduis naturellement.
${industries.rulesText}
Honnêteté : Q ne fait que ce que l'agent fait vraiment (répondre aux appels et aux textos 24/7, répondre aux questions, réserver les rendez-vous, faire les suivis et les rappels). Pas de pourcentage, de « X fois plus », de prix, de taux, de faux avis ni de faux témoignage ; un nombre de rendez-vous dans une bulle (« +3 booked ») est une image de l'histoire, jamais une promesse.`;

const pick = (v, list, fb) => (list.includes(v) ? v : fb);

/** The AI's shots → a library video item (kind video, style tale). */
function clean(out, { site = '' } = {}) {
    const owner = pick(out?.owner, OWNERS, 'dave');
    let shots = (Array.isArray(out?.shots) ? out.shots : []).slice(0, 12).map(s => {
        const prop = pick(s?.prop, PROPS, 'none');
        const card = {
            st: pick(s?.kind, KINDS, 'person'), who: pick(s?.who, WHO, 'owner'), emotion: pick(s?.emotion, EMOTIONS, 'neutral'), gesture: pick(s?.gesture, GESTURES, 'none'),
            bubble: text(s?.bubble, 24).trim(), title: text(s?.title, 40).split('|').map(x => x.trim()).filter(Boolean).slice(0, 2).join('\n'),
            bg: pick(s?.bg, BGS, 'sky'), narration: text(s?.voice, 220).trim()
        };
        if (s?.accent) card.accent = true;
        if (prop !== 'none') card.prop = { kind: prop, text: text(s?.propText, 10), state: pick(s?.propState, STATES, 'none') === 'none' ? '' : s.propState, ...(s?.big ? { big: true } : {}) };
        return card;
    }).filter(s => s.narration || s.title);
    // one Q shot at most, and the story always ends on the end card
    let seenQ = false;
    shots = shots.filter(s => (s.st === 'q' ? (seenQ ? false : (seenQ = true)) : true)).filter((s, i, a) => s.st !== 'end' || i === a.length - 1);
    if (!shots.length || shots[shots.length - 1].st !== 'end') shots.push({ st: 'end', who: 'owner', emotion: 'relieved', gesture: 'thumb', bubble: '', title: 'Every call,\nanswered.', bg: 'gold', narration: 'Solutions Quasar. Every call, answered.' });
    return {
        title: text(out?.title, 120), caption: industries.withNotes(industries.OWNER_FAMILY[owner], text(out?.caption, 2000)),
        hashtags: (out?.hashtags || []).slice(0, 12).map(h => text(h, 40).replace(/^#/, '').replace(/\s+/g, '')).filter(Boolean),
        video: { format: 'vertical', style: 'tale', owner, site: text(site, 26) || 'solutionsquasar.ca', narrated: true, scenes: shots }
    };
}

/** Studio: any script or idea → one video, in one AI call. deps: { respond, SYSTEM }. */
async function fromScript(deps, body = {}) {
    const script = text(body.script, 6000).trim();
    if (!script) throw Object.assign(new Error('Écrivez le script ou l\'idée de la vidéo.'), { status: 400 });
    const owner = OWNERS.includes(body.owner) ? body.owner : '';
    const brand = body.brand && typeof body.brand === 'object' ? `${text(body.brand.name, 120) || 'Solutions Quasar'}${body.brand.about ? ` — ${text(body.brand.about, 600)}` : ''}` : 'Solutions Quasar';
    const input = `Découpe ce script en plans d'histoire illustrée.
[Script ou idée de Benjamin]
${script}
${owner ? `[Patron imposé] owner = ${owner}` : '[Patron] choisis-le d\'après le métier du script.'}
[Contenu pour] ${brand}
[Marché] ${body.market === 'us' ? 'États-Unis' : 'Canada'}`;
    const r = await deps.respond({ instructions: `${deps.SYSTEM}\n\n${rules}`, input, schema: SCHEMA, name: 'marketing_tale' });
    const site = /\b[a-z0-9-]+\.[a-z]{2,}\b/i.exec(String(body.brand?.about || ''))?.[0] || '';
    const it = clean(owner ? { ...r.out, owner } : r.out, { site });
    return { item: { kind: 'video', lang: 'en', title: it.title, caption: it.caption, hashtags: it.hashtags, video: it.video }, cost: { usd: r.usd } };
}

module.exports = { SCHEMA, rules, clean, fromScript, KINDS, WHO, EMOTIONS, GESTURES, PROPS, BGS };
