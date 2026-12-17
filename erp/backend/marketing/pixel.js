/**
 * Marketing › pixel-art videos ("Vidéo pixel art"): a retro platformer level where the boss runs through the daily
 * challenges of a business owner, and Q is the power-up. The browser draws it (js/modules/marketing_pixel.js, our own
 * sprites and 8-bit sounds); here: how the AI writes a level (one call, strict JSON schema) for a batch of "Créer",
 * and how it becomes a library video { style: 'pixel', owner, world, day, scenes }.
 */
const text = (v, max = 2000) => String(v ?? '').slice(0, max);
const industries = require('./industries');
const { CAST, OWNERS } = require('./cartoon');

const ENEMIES = ['phone', 'missed', 'paper', 'text', 'noshow', 'rival', 'boss'];
const KINDS = ['run', 'powerup', 'combo'];
// where a segment happens: the decor changes with the trade (a roofer on a roof and in his truck, a lawyer in court…)
const PLACES = ['street', 'roof', 'drive', 'site', 'suburb', 'office', 'court', 'spa', 'clinic'];
const PLACE_INFO = {
    street: 'la rue en ville', roof: 'sur le toit d\'une maison (bardeaux, cheminée)', drive: 'au volant sur la route (pick-up pour les contracteurs, voiture pour les autres)',
    site: 'un chantier (charpente, échafaudage, cônes)', suburb: 'un quartier résidentiel (maisons, pelouses, pancartes « à vendre »)',
    office: 'un bureau (classeurs, fenêtres sur la ville)', court: 'le palais de justice (colonnes, boiseries)', spa: 'le med spa (plantes, fauteuils de soin)', clinic: 'la clinique dentaire (fauteuil, lampe)'
};
// the places each family may use, the first ones first
const FAMILY_PLACES = {
    contractors: ['roof', 'drive', 'site', 'suburb', 'street'], legal: ['court', 'office', 'drive', 'street'],
    realestate: ['suburb', 'drive', 'office', 'street'], mortgage: ['office', 'suburb', 'drive', 'street'],
    aesthetics: ['spa', 'drive', 'street'], dental: ['clinic', 'drive', 'street'], finance: ['office', 'drive', 'street']
};
const placesOf = (owner) => FAMILY_PLACES[industries.OWNER_FAMILY[owner]] || ['street'];
const S = { type: 'string' };
const SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['title', 'caption', 'hashtags', 'owner', 'job', 'theme', 'world', 'day', 'hook', 'levels', 'endTitle', 'endChip'],
    properties: {
        title: S, caption: S, hashtags: { type: 'array', items: S },
        owner: { type: 'string', enum: OWNERS },
        job: { type: 'string', description: 'The boss\'s exact trade in the video\'s language, in capitals, 1 to 3 words (ROOFER, PERSONAL INJURY LAWYER, MED SPA OWNER…).' },
        theme: { type: 'string', enum: ['day', 'night'] },
        world: { type: 'string', description: 'Level number like "1-1", "2-3".' },
        day: { type: 'string', description: 'One word in capitals: the day or the moment (MONDAY, TAX SEASON, FRIDAY NIGHT…), 12 characters max.' },
        hook: { type: 'string', description: 'Opening line under the level card, 3 to 8 words (e.g. "Linda vs. a Monday in court.").' },
        levels: {
            type: 'array', items: {
                type: 'object', additionalProperties: false, required: ['kind', 'place', 'title', 'label', 'enemy', 'hit'],
                properties: {
                    kind: { type: 'string', enum: KINDS },
                    place: { type: 'string', enum: PLACES, description: 'Where this segment happens, one of the places of the boss\'s industry.' },
                    title: { type: 'string', description: 'The line at the top of the screen, 3 to 10 words.' },
                    label: { type: 'string', description: 'run only: the obstacle\'s name shown over it, 1 to 4 words (e.g. "Call during court"), "" otherwise.' },
                    enemy: { type: 'string', enum: ENEMIES, description: 'run only: the sprite of the obstacle.' },
                    hit: { type: 'boolean', description: 'run only: true = the boss gets hit (loses a life), false = jumps over it.' }
                }
            }
        },
        endTitle: { type: 'string', description: 'What to remember, 3 to 9 words.' },
        endChip: { type: 'string', description: 'Banner with the brand and site, e.g. "Solutions Quasar · solutionsquasar.ca".' }
    }
};

const rules = `Tu écris une VIDÉO PIXEL ART : un niveau de jeu de plateforme rétro (notre propre jeu : décors qui suivent le métier, personnages et sons originaux ; jamais de référence à un jeu, un personnage ou une marque existants, pas de champignon, tuyau, bloc « ? », princesse ou plombier moustachu célèbre).
La vidéo s'ouvre sur un menu de choix du héros (les sept patrons défilent comme dans un jeu, le curseur s'arrête sur owner, avec son nom et son métier) : le spectateur sait tout de suite qui joue.
Le héros = le patron de l'épisode (owner), un des personnages récurrents de Solutions Quasar :
${OWNERS.map(id => `- ${id} = ${CAST[id].name} : ${CAST[id].who}`).join('\n')}
owner = celui dont l'industrie correspond à l'idée (dave si rien ne correspond). job = son métier exact pour CETTE vidéo (ROOFER, PLUMBER, IMMIGRATION LAWYER…), affiché au menu et sur l'écran de départ.
Le DÉCOR suit le métier : chaque segment a un lieu (place) parmi ceux de l'industrie du héros, et l'aventure doit ressembler à SA vraie journée. Exemple : un couvreur (roofer) court sur un toit de maison puis roule dans son pick-up sur la route vers le prochain chantier ; un avocat passe du palais de justice à son bureau ; un agent immobilier va de visite en visite dans un quartier en voiture. Varie les lieux (au moins deux), dans un ordre logique.
Lieux possibles : ${PLACES.map(k => `${k} = ${PLACE_INFO[k]}`).join(' ; ')}.
Lieux par industrie : ${Object.entries(FAMILY_PLACES).map(([f, l]) => `${f} (${industries.FAMILIES[f].owner}) : ${l.join(', ')}`).join(' ; ')}.
${industries.rulesText}
Le niveau (levels), dans l'ordre, 4 à 7 segments :
  run = un obstacle : un VRAI défi quotidien du patron de cette industrie (le téléphone qui sonne pendant une audience, une injection, une visite libre ou sur un toit ; les soumissions à envoyer le soir ; le texto à 23 h ; le client qui ne se présente pas ; la paperasse ; le concurrent qui rappelle en premier ; la saison des impôts en boss). enemy = le sprite (phone, missed, paper, text, noshow, rival, boss), label = son nom court, hit = true s'il touche le patron (perte d'une vie, c'est une blague visible, pas une statistique), false s'il saute par-dessus. 2 à 4 obstacles, au moins un hit.
  powerup = Q arrive comme une étoile de power-up (une seule fois, après les obstacles). title ex. « Power-up: Q answers every call. »
  combo = avec Q, les appels deviennent des rendez-vous (des pièces) : 1 ou 2 segments après le powerup ; title = ce que Q fait VRAIMENT (répond aux appels et aux textos 24/7, qualifie, réserve, fait les suivis, envoie les rappels).
hook = l'accroche sous « WORLD 1-1 » ; day = le jour ou le moment ; endTitle = ce qu'il faut retenir (le patron retrouve son week-end, sa soirée…) ; endChip = « Solutions Quasar · solutionsquasar.ca » (ou le site du client).
Textes courts et lisibles en police pixel (le haut de l'écran : 3 à 10 mots), drôles et vrais. Les chiffres en lettres sauf l'heure.
Honnêteté : Q ne promet que ce que l'agent fait vraiment. Pas de pourcentage, de « X fois plus », de prix, de taux ni de faux témoignage.
theme : "day" ou "night" (night pour les scènes du soir).`;

const pick = (v, list, fb) => (list.includes(v) ? v : fb);

/** The AI's level → a library video item (kind video, style pixel). */
function clean(out, { format = 'vertical', accent = '#dfa53a' } = {}) {
    const owner = pick(out?.owner, OWNERS, 'dave');
    const levels = (Array.isArray(out?.levels) ? out.levels : []).slice(0, 8);
    // the story always reads: obstacles (2 to 4) → one Q power-up → 1 or 2 combos
    // a place the industry allows, else the industry's places in turn
    const allowed = placesOf(owner); let turn = 0;
    const where = (l) => (allowed.includes(l?.place) ? l.place : allowed[turn++ % allowed.length]);
    const runs = levels.filter(l => l?.kind === 'run').slice(0, 4)
        .map(l => ({ px: 'run', place: where(l), title: text(l.title, 90), label: text(l.label, 28), enemy: pick(l.enemy, ENEMIES, 'phone'), hit: !!l.hit }));
    if (!runs.length) runs.push({ px: 'run', place: allowed[0], title: 'The phone rings. Again.', label: 'Phone', enemy: 'phone', hit: true });
    const pu = levels.find(l => l?.kind === 'powerup');
    const combos = levels.filter(l => l?.kind === 'combo').slice(0, 2).map(l => ({ px: 'combo', place: where(l), title: text(l.title, 90) }));
    const last = runs[runs.length - 1].place;
    const mid = [...runs, { px: 'powerup', place: allowed.includes(pu?.place) ? pu.place : last, title: text(pu?.title, 90) || 'Power-up: Q answers every call.' },
        ...(combos.length ? combos : [{ px: 'combo', place: last, title: 'Calls answered. Appointments booked.' }])];
    const scenes = [{ px: 'select' }, { px: 'start', place: runs[0].place, title: text(out?.hook, 90) }, ...mid,
        { px: 'goal', place: mid[mid.length - 1].place, title: text(out?.endTitle, 90), chip: text(out?.endChip, 60) || 'Solutions Quasar · solutionsquasar.ca' }];
    return {
        title: text(out?.title, 120), caption: industries.withNotes(industries.OWNER_FAMILY[owner], text(out?.caption, 2000)),
        hashtags: (out?.hashtags || []).slice(0, 12).map(h => text(h, 40).replace(/^#/, '').replace(/\s+/g, '')).filter(Boolean),
        video: {
            format: format === 'square' ? 'square' : 'vertical', accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#dfa53a', style: 'pixel',
            theme: out?.theme === 'night' ? 'night' : 'day', owner, job: text(out?.job, 28).toUpperCase(), world: text(out?.world, 5) || '1-1', day: text(out?.day, 12).toUpperCase(), scenes
        }
    };
}

module.exports = { SCHEMA, rules, clean, ENEMIES, PLACES, FAMILY_PLACES };
