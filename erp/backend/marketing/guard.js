/**
 * Marketing › automatic check of every content (Studio and, later, niche videos). Pure functions, no I/O.
 *   check({ kind, spec, lang, market }, { bannedWords }) → { ok, errors, warnings, issues: [{ level, code, field, message }] }
 * level "error"  = blocks approval until the text is fixed (invented study, French for a US prospect…).
 * level "warn"   = Benjamin must tick "J'ai vérifié" to approve (a figure, a price, jargon, a quote, a text too long).
 * The rules mirror docs/plan-module-marketing.md §2: only what the prospect can verify, no jargon, US = English + Spanish.
 */

const { FAMILIES, OWNER_FAMILY, REGULATED } = require('./industries');   // advertising rules of the target industries

// Jargon the end customer does not use (FR / EN / ES). Matched as whole words, case ignored.
const JARGON = [
    'SEO', 'SERP', 'SERPs', 'Core Web Vitals', 'backlink', 'backlinks', 'CTA', 'call-to-action', 'call to action',
    'KPI', 'KPIs', 'ROI', 'taux de conversion', 'conversion rate', 'tasa de conversión', 'lead magnet', 'funnel',
    'entonnoir de conversion', 'growth hacking', 'omnicanal', 'omnichannel', 'B2B', 'B2C', 'UX', 'UI', 'site responsive', 'responsive design',
    'Lighthouse', 'PageSpeed', 'mots-clés longue traîne', 'long-tail', 'métadonnées', 'metadata', 'schema markup',
    'référencement naturel', 'posicionamiento SEO'
];

// Claims nobody can check: always an error.
const CLAIMS = [
    /\b(selon|d'après) (une|des|les) (étude|études|recherche|recherches|sondage)s?\b/i,
    /\b(les )?études (montrent|prouvent|démontrent)\b/i,
    /\bstudies (show|prove|find|found)\b/i,
    /\b(research|data) (shows?|proves?)\b/i,
    /\baccording to (a|an|the)? ?(study|survey|research|report)\b/i,
    /\b(los )?estudios (muestran|demuestran|indican)\b/i,
    /\bsegún (un|una|los|las)? ?(estudio|encuesta|investigación)s?\b/i,
    /\bstatistiquement\b/i, /\bstatistically\b/i, /\bestadísticamente\b/i,
    /\b(garanti|guaranteed|garantizado)s? (de |to |)?(doubler|tripler|double|triple|duplicar)\b/i,
    /\b(n[°o]\s?1|number one|#1|numéro un|número uno)\b/i
];

// Figures: a percentage, a multiplier, a price, or a big number. 24/7 and 7/7 are promises of the service, not figures.
const FIGURES = [
    { re: /\d+(?:[.,]\d+)?\s?%/g, what: 'un pourcentage' },
    { re: /\b\d+(?:[.,]\d+)?\s?(?:x|fois|times|veces)\b/gi, what: 'un multiplicateur' },
    { re: /(?:\$\s?\d[\d\s.,]*|\d[\d\s.,]*\s?\$|\b\d[\d.,]*\s?(?:USD|CAD|dollars?|dólares)\b)/gi, what: 'un prix ou un montant' },
    { re: /\b\d{1,3}(?:[ ,. ]\d{3})+\b|\b\d{4,}\b/g, what: 'un grand nombre' }
];
const SERVICE_FIGURES = /\b(24\s?\/\s?7|7\s?\/\s?7|24\s?h\s?\/\s?24|365)\b/gi;
// Phone numbers and years are not claims.
const PHONES = /\+?1?[\s.-]?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;
const YEAR = /^(19|20)\d{2}$/;

// Longest texts the drawings hold (in words), per zone.
const LIMITS = {
    meme: { top: 22, bottom: 16, left: 14, right: 14 },
    scene: { hook: 9, bullets: 8, stat: 10, compare: 8, quote: 30, cta: 9 },
    item: 7,          // one bullet or one side of a compare
    hashtags: 8,
    post: { facebook: 2000, instagram: 2200, linkedin: 3000, tiktok: 2200, google: 1500 }
};

const STOP = {
    fr: ['le', 'les', 'des', 'une', 'est', 'et', 'pour', 'vous', 'votre', 'vos', 'avec', 'pas', 'qui', 'dans', 'sur', 'au', 'aux', 'du', 'ce', 'cette', 'quand', 'nous', 'mais', 'ou', 'très', 'plus', 'être', 'avez'],
    en: ['the', 'and', 'you', 'your', 'for', 'with', 'is', 'are', 'to', 'of', 'on', 'that', 'this', 'it', 'not', 'when', 'we', 'our', 'but', 'have', 'get', 'can', 'more', 'what', 'will'],
    es: ['el', 'los', 'las', 'y', 'para', 'tu', 'su', 'con', 'es', 'que', 'una', 'por', 'más', 'cuando', 'nosotros', 'pero', 'tiene', 'usted', 'sus', 'del', 'al', 'está', 'como', 'muy']
};
const LANG_NAME = { fr: 'français', en: 'anglais', es: 'espagnol' };

const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Acronyms (SEO, ROI…) are matched in capitals only: « roi » is a French word.
function wordRe(w) { return new RegExp(`(^|[^\\p{L}\\p{N}])${escRe(w)}(?=$|[^\\p{L}\\p{N}])`, /^[A-Z0-9]+s?$/.test(w) ? 'u' : 'iu'); }

/** Guesses fr / en / es from common words; null when the text is too short to tell. */
function detectLang(text) {
    const ws = words(String(text || '').toLowerCase().replace(/[^\p{L}\s'-]/gu, ' '));
    if (ws.length < 6) return null;
    const score = {};
    for (const [l, list] of Object.entries(STOP)) { const set = new Set(list); score[l] = ws.filter(w => set.has(w)).length; }
    const [best, second] = Object.entries(score).sort((a, b) => b[1] - a[1]);
    if (best[1] < 2 || best[1] < second[1] * 1.5) return null;
    return best[0];
}

/** Every text of a content, with the field it comes from (for the alerts). */
function textsOf(kind, spec = {}) {
    const out = [];
    const add = (field, v) => { if (String(v || '').trim()) out.push({ field, text: String(v) }); };
    add('titre', spec.title);   // publication title (YouTube), when the content has one
    add('caption', spec.caption);
    if (kind === 'meme' && spec.meme) for (const k of ['top', 'bottom', 'left', 'right']) add(`meme.${k}`, spec.meme[k]);
    if (kind === 'video' && spec.video) (spec.video.scenes || []).forEach((s, i) => {
        add(`scene ${i + 1}`, s.title); add(`scene ${i + 1}`, s.sub);   // s.value: checked with the stat scene below
        add(`scene ${i + 1} (voix)`, s.narration);   // voice-over videos: what is said is checked like what is shown
        add(`scene ${i + 1}`, s.chip); add(`scene ${i + 1}`, s.burst);   // character videos: banner and shouts
        add(`scene ${i + 1}`, s.label);   // pixel-art videos: the obstacle's name
        add(`scene ${i + 1}`, s.bubble);   // illustrated stories: what a character says
        add(`texto ${i}`, s.text);   // SMS conversation videos: every text is checked
        (s.items || []).forEach(x => add(`scene ${i + 1}`, x));
    });
    if (kind === 'post' && spec.post) add('post', spec.post.text);
    return out;
}

function check({ kind, spec = {}, lang = '', market = '' } = {}, { bannedWords = [] } = {}) {
    const issues = [];
    const push = (level, code, field, message) => {
        if (!issues.some(i => i.code === code && i.field === field && i.message === message)) issues.push({ level, code, field, message });
    };
    const texts = textsOf(kind, spec);

    for (const { field, text } of texts) {
        for (const re of CLAIMS) {
            const m = text.match(re);
            if (m) push('error', 'claim', field, `« ${m[0].trim()} » : affirmation que le prospect ne peut pas vérifier. Retirez-la.`);
        }
        if (/_{3,}/.test(text)) push('error', 'todo', field, 'Un blanc « ____ » reste à remplir (ex. le numéro NMLS du loan officer).');
        for (const r of REGULATED) {
            const m = text.match(r.re);
            if (m) push(r.level, 'regulated', field, `« ${m[0].trim()} » : ${r.message}`);
        }
        const clean = text.replace(PHONES, ' ').replace(SERVICE_FIGURES, ' ');
        for (const { re, what } of FIGURES) {
            for (const m of clean.match(re) || []) if (!YEAR.test(m.trim())) push('warn', 'figure', field, `« ${m.trim()} » : ${what}. Gardez-le seulement si c'est un chiffre vrai que vous pouvez montrer.`);
        }
        for (const w of [...JARGON, ...bannedWords.map(String).filter(Boolean)]) {
            if (wordRe(w).test(text)) push('warn', 'jargon', field, `« ${w} » : jargon. Dites-le avec les mots du client.`);
        }
    }

    // Lengths the drawings can hold
    if (kind === 'meme' && spec.meme) for (const [k, max] of Object.entries(LIMITS.meme)) {
        const n = words(spec.meme[k]).length;
        if (n > max) push('warn', 'length', `meme.${k}`, `${n} mots : trop long pour être lu d'un coup d'œil (${max} au plus).`);
    }
    if (kind === 'video' && spec.video) {
        const scenes = spec.video.scenes || [];
        scenes.forEach((s, i) => {
            const n = words(s.title).length, max = s.sms ? 16 : s.px ? 12 : s.st ? 6 : LIMITS.scene[s.type] || 10;
            if (s.st && words(s.bubble).length > 5) push('warn', 'length', `scene ${i + 1}`, `Bulle de ${words(s.bubble).length} mots (5 au plus).`);   // SMS videos: the intro and ending titles run on two lines
            if (n > max) push('warn', 'length', `scene ${i + 1}`, `Titre de ${n} mots (${max} au plus pour cette scène).`);
            (s.items || []).forEach(x => { if (words(x).length > LIMITS.item) push('warn', 'length', `scene ${i + 1}`, `« ${x.slice(0, 40)}… » : ${LIMITS.item} mots au plus par point.`); });
            if (s.type === 'stat' && /\d/.test(s.value || '') && !/^\s*(24\s?\/\s?7|7\s?\/\s?7|24\s?h)\s*$/i.test(s.value || '')) push('warn', 'figure', `scene ${i + 1}`, `Chiffre « ${s.value} » : seulement s'il est vrai et que vous pouvez en montrer la source.`);
            if (s.type === 'quote' && String(s.title || '').trim()) push('warn', 'quote', `scene ${i + 1}`, 'Citation : seulement si une vraie personne l\'a dite et accepte qu\'on la publie. Sinon, tournez-la en question.');
        });
        const last = scenes[scenes.length - 1];
        if (spec.video.style === 'sms') {   // SMS conversations end on the "end" card (what to remember + the site)
            if (last && last.sms !== 'end') push('warn', 'structure', 'video', 'La conversation devrait finir par le message de fin (avec le site).');
            if (!scenes.some(s => s.sms === 'out' && String(s.text || '').trim())) push('error', 'empty', 'video', 'Il faut au moins une réponse de Q.');
        } else if (spec.video.style === 'cartoon') {   // character videos end on the "payoff" scene (the owner relaxed + the banner with the site)
            if (last && last.beat !== 'payoff') push('warn', 'structure', 'video', 'La dernière scène devrait être la fin (« La soirée retrouvée ») avec le site dans le bandeau.');
            if (scenes.some(s => s.beat === 'realcall' && s.callPath && !s.callOk)) push('error', 'consent', 'video', 'Vrai appel : confirmez que vous avez le droit de diffuser cet enregistrement.');
            const fam = FAMILIES[OWNER_FAMILY[spec.video.owner]];
            if (fam && !fam.realcall && scenes.some(s => s.beat === 'realcall')) push('error', 'regulated', 'video', `Vrai appel interdit pour ${fam.label.toLowerCase()} : un vrai client ou patient ne doit jamais être entendu. Retirez la scène.`);
        } else if (spec.video.style === 'tale') {   // illustrated stories end on the end card (the boss, Q and the site), Q answers once
            if (last && last.st !== 'end') push('warn', 'structure', 'video', 'L\'histoire devrait finir par le plan de fin (le patron, Q et le site).');
            if (!scenes.some(s => s.st === 'q')) push('warn', 'structure', 'video', 'Il manque le plan où Q répond.');
        } else if (spec.video.style === 'pixel') {   // pixel-art levels end on the WEEKEND flag (what to remember + the site), Q powers the boss up
            if (last && last.px !== 'goal') push('warn', 'structure', 'video', 'Le niveau devrait finir par le drapeau (ce qu\'il faut retenir, avec le site).');
            if (!scenes.some(s => s.px === 'powerup')) push('warn', 'structure', 'video', 'Il manque le power-up : Q qui arrive au secours du patron.');
        } else if (last && last.type !== 'cta') push('warn', 'structure', 'video', 'La dernière scène devrait dire quoi faire (appel à l\'action).');
    }
    if (kind === 'post' && spec.post) {
        const max = LIMITS.post[spec.post.platform] || 2000, n = String(spec.post.text || '').length;
        if (n > max) push('warn', 'length', 'post', `${n} caractères : ${spec.post.platform} en garde ${max} au plus.`);
        if (!n) push('error', 'empty', 'post', 'La publication est vide.');
    }
    if ((spec.hashtags || []).length > LIMITS.hashtags) push('warn', 'length', 'hashtags', `${spec.hashtags.length} mots-clics : ${LIMITS.hashtags} au plus.`);

    // Language: US prospects get English or Spanish, never French; the text must be in the declared language.
    const all = texts.map(t => t.text).join(' ');
    const found = detectLang(all);
    if (market === 'us' && (lang === 'fr' || found === 'fr')) push('error', 'lang', 'langue', 'Prospects américains : anglais ou espagnol, jamais de français.');
    if (lang && found && found !== lang) push('warn', 'lang', 'langue', `Le texte semble en ${LANG_NAME[found]}, le contenu est marqué ${LANG_NAME[lang] || lang}.`);
    if (!texts.length) push('error', 'empty', 'contenu', 'Aucun texte.');

    const errors = issues.filter(i => i.level === 'error').length;
    return { ok: issues.length === 0, errors, warnings: issues.length - errors, issues: issues.slice(0, 40) };
}

module.exports = { check, detectLang, JARGON, LIMITS };
