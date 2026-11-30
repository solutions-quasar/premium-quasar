/**
 * Funeral home vertical of the demo sites (demo.vertical === 'funeral'), loaded by /demo/template-loader.js.
 *
 * Adds sections a page can show (demo.pages[].sections, or the home page): obituaries, recent obituaries, immediate
 * need (24/7 call + "what to do now" checklist), plan-ahead estimator, price packages, faiths & traditions, grief
 * support. Everything is drawn with the demo's own brand (colours, fonts, corners from template-loader's CSS variables),
 * so every design, hero, logo, nav and custom-section setting still applies.
 *
 * Data: demo.funeral = { obits[], packages[], plan[], checklist[], faiths[], events[], ...labels } (see
 * /demo/verticals/funeral-preset.js for the full shape). Texts: `key` = English, `key_fr` = second language (French,
 * or Spanish when demo.lang2 === 'es'). Dates: "2026-12-03", or "+3" / "-5" = days from today (sample obituaries stay
 * current). Candles, guestbook and checklist are kept in the visitor's browser (localStorage).
 */

export const KEYS = ['f_recent', 'f_obits', 'f_immediate', 'f_plan', 'f_prices', 'f_faiths', 'f_grief'];
export const LABELS = {
    f_recent: ['Avis de décès récents (aperçu)', 'Recent obituaries (preview)'],
    f_obits: ['Avis de décès (liste + recherche)', 'Obituaries (list + search)'],
    f_immediate: ['Besoin immédiat (24/7 + étapes)', 'Immediate need (24/7 + steps)'],
    f_plan: ['Préarrangements (estimateur)', 'Plan ahead (estimator)'],
    f_prices: ['Forfaits et prix', 'Packages & prices'],
    f_faiths: ['Fois et traditions', 'Faiths & traditions'],
    f_grief: ['Soutien au deuil', 'Grief support']
};

const TX = {
    en: {
        help: 'I need help now', plan: 'I want to plan ahead', oncall: 'A director is available now, day or night',
        recentEyebrow: 'Obituaries', recentTitle: 'Remembering those we’ve recently lost', allObits: 'All obituaries',
        obitsEyebrow: 'Obituaries', obitsTitle: 'Celebrating lives, sharing memories', obitsSub: 'Find service times, watch a livestream, light a candle or leave a few words for the family.',
        search: 'Search by name or town', all: 'All', upcoming: 'Upcoming services', last30: 'Last 30 days', none: 'No one matches that search.', people: (n) => `${n} ${n === 1 ? 'person' : 'people'}`,
        sample: 'Sample', back: 'All obituaries', inMemory: 'In loving memory', age: (n) => `Age ${n}`,
        light: 'Light a candle', lit: 'Your candle is lit', litToast: 'Thank you. Your candle is lit.', candles: 'candles lit in memory',
        guestbook: 'Guestbook', gbSub: 'Share a memory or a few words for the family.', yourName: 'Your name', relation: 'Relationship (optional)', message: 'Your message', post: 'Post message', posted: 'Your message has been shared with the family.',
        share: 'Share', copied: 'Link copied.', services: 'Services', privateSvc: 'A private service was held with the family.', addCal: 'Add to calendar', directions: 'Directions',
        live: 'Livestream', liveTxt: 'Can’t be there? Join the service live from anywhere.', watch: 'Watch now', honour: 'Ways to honour', donate: 'In lieu of flowers, the family welcomes donations to', donateBtn: 'Make a donation', flowers: 'Send flowers',
        visitation: 'Visitation', funeral: 'Funeral service', celebration: 'Celebration of life', memorial: 'Memorial gathering', graveside: 'Graveside service',
        immEyebrow: 'Immediate need', immTitle: 'We’re so sorry. Let us take it from here.', immSub: 'You don’t need anything ready tonight. Call us, and we’ll gently guide you through each step.', answered: 'Answered by a person · 24/7', tap: 'Tap to call now', steps: 'What to do right now', mark: 'Mark as done', unmark: 'Mark as not done',
        planEyebrow: 'Plan ahead', planTitle: 'Your wishes, written down. Your family, at peace.', planSub: 'Answer a few gentle questions and see a clear estimate. Nothing is final and nothing is charged.',
        stepOf: (a, b) => `Step ${a} of ${b}`, next: 'Continue', prev: 'Back', choose: 'Choose an option to continue.', estimate: 'Your estimate', included: 'Included', choicesHere: 'Your choices will appear here', estNote: 'Before taxes. Cemetery and third-party fees not included.',
        keepTitle: 'Keep your plan safe', keepSub: 'We’ll send you a copy and a director will call at a time that suits you. No pressure, ever.', fname: 'First name', lname: 'Last name', phone: 'Phone', email: 'Email', notes: 'Anything else we should know?', send: 'Send my plan', sending: 'Sending…', sentTitle: 'Thank you. Your plan is with us.', sentTxt: 'We’ll reach out at a time that suits you. There is nothing more you need to do today.', error: 'Something went wrong. Please try again.',
        pricesEyebrow: 'Price list', pricesTitle: 'Clear prices, before you ever have to ask', from: 'from', print: 'Print price list', pick: 'Choose', popular: 'Most chosen',
        faithsEyebrow: 'Faith & culture', faithsTitle: 'Your traditions, honoured exactly', faithsSub: 'Tell us what matters and we will make sure it happens.',
        griefEyebrow: 'Grief support', griefTitle: 'You don’t have to grieve alone', join: 'Join', crisis: 'If you are in crisis', crisisTxt: (n) => `Call or text ${n} any time. In an emergency, call 911.`,
        careTitle: 'Gentle notes, when they’re needed most', careSub: 'Short letters at one week, one month, the first holidays and the first anniversary.', careBtn: 'Send me gentle notes', careOk: 'Thank you. Your first note will arrive in a few days.',
        prePlanning: 'Pre-planning', griefSvc: 'Grief support'
    },
    fr: {
        help: 'J’ai besoin d’aide maintenant', plan: 'Je veux planifier', oncall: 'Un directeur est disponible en ce moment, jour et nuit',
        recentEyebrow: 'Avis de décès', recentTitle: 'En mémoire de ceux qui nous ont quittés', allObits: 'Tous les avis',
        obitsEyebrow: 'Avis de décès', obitsTitle: 'Célébrer des vies, partager des souvenirs', obitsSub: 'Consultez l’horaire des cérémonies, suivez une diffusion en direct, allumez un lampion ou laissez quelques mots à la famille.',
        search: 'Rechercher par nom ou ville', all: 'Tous', upcoming: 'Cérémonies à venir', last30: '30 derniers jours', none: 'Aucun résultat pour cette recherche.', people: (n) => `${n} ${n === 1 ? 'personne' : 'personnes'}`,
        sample: 'Exemple', back: 'Tous les avis de décès', inMemory: 'En souvenir de', age: (n) => `${n} ans`,
        light: 'Allumer un lampion', lit: 'Votre lampion est allumé', litToast: 'Merci. Votre lampion est allumé.', candles: 'lampions allumés en sa mémoire',
        guestbook: 'Livre de condoléances', gbSub: 'Partagez un souvenir ou quelques mots pour la famille.', yourName: 'Votre nom', relation: 'Lien (facultatif)', message: 'Votre message', post: 'Publier le message', posted: 'Votre message a été transmis à la famille.',
        share: 'Partager', copied: 'Lien copié.', services: 'Cérémonies', privateSvc: 'Une cérémonie privée a eu lieu en famille.', addCal: 'Ajouter au calendrier', directions: 'Itinéraire',
        live: 'Diffusion en direct', liveTxt: 'Vous ne pouvez pas être présent? Assistez à la cérémonie en direct, où que vous soyez.', watch: 'Regarder', honour: 'Rendre hommage', donate: 'Au lieu de fleurs, la famille apprécierait des dons à', donateBtn: 'Faire un don', flowers: 'Envoyer des fleurs',
        visitation: 'Visites et condoléances', funeral: 'Funérailles', celebration: 'Célébration de la vie', memorial: 'Rassemblement commémoratif', graveside: 'Cérémonie au cimetière',
        immEyebrow: 'Besoin immédiat', immTitle: 'Nous sommes désolés. Laissez-nous prendre le relais.', immSub: 'Vous n’avez rien à préparer ce soir. Appelez-nous, et nous vous guiderons doucement à chaque étape.', answered: 'Une vraie personne répond · 24/7', tap: 'Touchez pour appeler', steps: 'Que faire maintenant', mark: 'Marquer comme fait', unmark: 'Marquer comme non fait',
        planEyebrow: 'Préarrangements', planTitle: 'Vos volontés, par écrit. Votre famille, en paix.', planSub: 'Répondez à quelques questions et voyez une estimation claire. Rien n’est définitif et rien n’est facturé.',
        stepOf: (a, b) => `Étape ${a} de ${b}`, next: 'Continuer', prev: 'Retour', choose: 'Choisissez une option pour continuer.', estimate: 'Votre estimation', included: 'Inclus', choicesHere: 'Vos choix apparaîtront ici', estNote: 'Avant taxes. Frais de cimetière et de tiers non inclus.',
        keepTitle: 'Conservez votre plan', keepSub: 'Nous vous enverrons une copie et un directeur vous appellera au moment qui vous convient. Jamais de pression.', fname: 'Prénom', lname: 'Nom', phone: 'Téléphone', email: 'Courriel', notes: 'Autre chose à nous dire?', send: 'Envoyer mon plan', sending: 'Envoi…', sentTitle: 'Merci. Votre plan nous a été transmis.', sentTxt: 'Nous vous joindrons au moment qui vous convient. Vous n’avez rien d’autre à faire aujourd’hui.', error: 'Une erreur est survenue. Veuillez réessayer.',
        pricesEyebrow: 'Liste de prix', pricesTitle: 'Des prix clairs, avant même de demander', from: 'à partir de', print: 'Imprimer la liste', pick: 'Choisir', popular: 'Le plus choisi',
        faithsEyebrow: 'Foi et culture', faithsTitle: 'Vos traditions, respectées à la lettre', faithsSub: 'Dites-nous ce qui compte et nous nous assurerons que ce soit fait.',
        griefEyebrow: 'Soutien au deuil', griefTitle: 'Vous n’avez pas à vivre votre deuil seul', join: 'Participer', crisis: 'Si vous êtes en détresse', crisisTxt: (n) => `Appelez ou textez le ${n} en tout temps. En cas d’urgence, composez le 911.`,
        careTitle: 'Des mots doux, au moment où on en a le plus besoin', careSub: 'De courtes lettres après une semaine, un mois, les premières Fêtes et le premier anniversaire.', careBtn: 'Recevoir les lettres', careOk: 'Merci. Votre première lettre arrivera dans quelques jours.',
        prePlanning: 'Préarrangements', griefSvc: 'Soutien au deuil'
    },
    es: {
        help: 'Necesito ayuda ahora', plan: 'Quiero planificar', oncall: 'Un director está disponible ahora, de día o de noche',
        recentEyebrow: 'Obituarios', recentTitle: 'En memoria de quienes nos dejaron', allObits: 'Todos los obituarios',
        obitsEyebrow: 'Obituarios', obitsTitle: 'Celebrar vidas, compartir recuerdos', obitsSub: 'Consulte los horarios, vea la transmisión en vivo, encienda una vela o deje unas palabras para la familia.',
        search: 'Buscar por nombre o ciudad', all: 'Todos', upcoming: 'Próximos servicios', last30: 'Últimos 30 días', none: 'Nadie coincide con esa búsqueda.', people: (n) => `${n} ${n === 1 ? 'persona' : 'personas'}`,
        sample: 'Ejemplo', back: 'Todos los obituarios', inMemory: 'En memoria de', age: (n) => `${n} años`,
        light: 'Encender una vela', lit: 'Su vela está encendida', litToast: 'Gracias. Su vela está encendida.', candles: 'velas encendidas en su memoria',
        guestbook: 'Libro de condolencias', gbSub: 'Comparta un recuerdo o unas palabras para la familia.', yourName: 'Su nombre', relation: 'Relación (opcional)', message: 'Su mensaje', post: 'Publicar mensaje', posted: 'Su mensaje fue compartido con la familia.',
        share: 'Compartir', copied: 'Enlace copiado.', services: 'Servicios', privateSvc: 'Se realizó un servicio privado con la familia.', addCal: 'Agregar al calendario', directions: 'Cómo llegar',
        live: 'Transmisión en vivo', liveTxt: '¿No puede asistir? Acompañe el servicio en vivo desde cualquier lugar.', watch: 'Ver ahora', honour: 'Formas de honrar', donate: 'En lugar de flores, la familia agradece donaciones a', donateBtn: 'Hacer una donación', flowers: 'Enviar flores',
        visitation: 'Velorio', funeral: 'Servicio fúnebre', celebration: 'Celebración de vida', memorial: 'Reunión conmemorativa', graveside: 'Servicio en el cementerio',
        immEyebrow: 'Necesidad inmediata', immTitle: 'Lo sentimos mucho. Déjenos encargarnos.', immSub: 'No necesita tener nada listo esta noche. Llámenos y lo guiaremos con calma en cada paso.', answered: 'Le atiende una persona · 24/7', tap: 'Toque para llamar', steps: 'Qué hacer ahora', mark: 'Marcar como hecho', unmark: 'Marcar como pendiente',
        planEyebrow: 'Planificación', planTitle: 'Sus deseos, por escrito. Su familia, en paz.', planSub: 'Responda unas preguntas y vea un estimado claro. Nada es definitivo y no se cobra nada.',
        stepOf: (a, b) => `Paso ${a} de ${b}`, next: 'Continuar', prev: 'Atrás', choose: 'Elija una opción para continuar.', estimate: 'Su estimado', included: 'Incluido', choicesHere: 'Sus elecciones aparecerán aquí', estNote: 'Antes de impuestos. No incluye cargos del cementerio ni de terceros.',
        keepTitle: 'Guarde su plan', keepSub: 'Le enviaremos una copia y un director le llamará cuando le convenga. Sin presión.', fname: 'Nombre', lname: 'Apellido', phone: 'Teléfono', email: 'Correo electrónico', notes: '¿Algo más que debamos saber?', send: 'Enviar mi plan', sending: 'Enviando…', sentTitle: 'Gracias. Recibimos su plan.', sentTxt: 'Le contactaremos cuando le convenga. No necesita hacer nada más hoy.', error: 'Ocurrió un error. Inténtelo de nuevo.',
        pricesEyebrow: 'Lista de precios', pricesTitle: 'Precios claros, antes de que tenga que preguntar', from: 'desde', print: 'Imprimir precios', pick: 'Elegir', popular: 'El más elegido',
        faithsEyebrow: 'Fe y cultura', faithsTitle: 'Sus tradiciones, respetadas fielmente', faithsSub: 'Díganos qué es importante y nos aseguraremos de cumplirlo.',
        griefEyebrow: 'Apoyo en el duelo', griefTitle: 'No tiene que vivir su duelo solo', join: 'Participar', crisis: 'Si está en crisis', crisisTxt: (n) => `Llame o envíe un texto al ${n} en cualquier momento. En una emergencia, llame al 911.`,
        careTitle: 'Palabras amables, cuando más se necesitan', careSub: 'Cartas breves a la semana, al mes, en las primeras fiestas y en el primer aniversario.', careBtn: 'Recibir las cartas', careOk: 'Gracias. Su primera carta llegará en unos días.',
        prePlanning: 'Planificación previa', griefSvc: 'Apoyo en el duelo'
    }
};

// ---------- context (set by template-loader at every render) ----------
let X = null;        // { lang: 'en'|'fr', es, preview, exportMode, raw, d, esc, pick, icon, safeUrl, pageHref, pages, go, sendLead, prettyPhone, telOf }
let OBIT = null;     // obituary shown in detail (id), or null for the list
let FILTER = 'all', QUERY = '';
export function setup(ctx) {
    X = ctx;
    // The obituary shown follows the address (?obit=…, back button); the ERP preview never changes its address
    if (!ctx.preview) OBIT = new URLSearchParams(location.search).get('obit') || null;
}
const ui = () => (X.lang === 'fr' ? (X.es ? 'es' : 'fr') : 'en');
const t = (k, ...a) => { const v = TX[ui()][k] ?? TX.en[k]; return typeof v === 'function' ? v(...a) : v; };
const F = () => X.raw.funeral || {};
const e = (s) => X.esc(s);
const p = (o, k) => X.pick(o || {}, k);
const label = (k) => p(F().labels || {}, k) || t(k);                      // a label the team rewrote, else the default
const locale = () => ({ en: 'en-CA', fr: 'fr-CA', es: 'es-US' }[ui()]);
const currency = () => (F().currency || X.raw.pricing?.currency || 'CAD');
const money = (n) => { const v = Number(n) || 0; try { return new Intl.NumberFormat(ui() === 'fr' ? 'fr-CA' : ui() === 'es' ? 'es-US' : 'en-CA', { style: 'currency', currency: currency(), maximumFractionDigits: 0, currencyDisplay: 'narrowSymbol' }).format(v); } catch { return `$${v}`; } };

// ---------- dates ----------
const today = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; };
const iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
/** "2026-12-03" or "+3" / "-5" (days from today) → "YYYY-MM-DD". */
export function resolveDate(v) {
    const s = String(v || '').trim();
    if (/^[+-]\d{1,4}$/.test(s)) { const d = today(); d.setDate(d.getDate() + Number(s)); return iso(d); }
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}
const dt = (v) => { const s = resolveDate(v); return s ? new Date(`${s}T12:00:00`) : null; };
const fmtDate = (v, o = { year: 'numeric', month: 'long', day: 'numeric' }) => { const d = dt(v); return d ? d.toLocaleDateString(locale(), o) : ''; };
const fmtTime = (hm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hm || ''); if (!m) return ''; const d = new Date(2000, 0, 1, +m[1], +m[2]); return d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }); };
const year = (v) => (resolveDate(v) || String(v || '')).slice(0, 4);
const ageOf = (o) => { const b = dt(o.born), d = dt(o.died); if (!b || !d) return null; let a = d.getFullYear() - b.getFullYear(); if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a--; return a; };

// ---------- data ----------
const obits = () => (Array.isArray(F().obits) ? F().obits : []).filter(o => o && o.name).map((o, i) => ({ ...o, id: o.id || `o${i}` })).sort((a, b) => (resolveDate(b.died) || '').localeCompare(resolveDate(a.died) || ''));
const nextSvc = (o) => (o.services || []).filter(s => s && dt(s.date)).find(s => dt(s.date) >= new Date(today().setHours(0, 0, 0, 0)));
const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map(w => w[0]).filter(c => /\p{L}/u.test(c)).slice(0, 2).join('').toUpperCase() || '?';
const kindLabel = (k) => t(['visitation', 'funeral', 'celebration', 'memorial', 'graveside'].includes(k) ? k : 'funeral');
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const key = (k) => `qf-${X.raw.id || X.raw.slug || 'x'}-${k}`;

/** Page of the site holding a section (to link to it), else null. */
function pageWith(sec) {
    const pages = Array.isArray(X.raw.pages) ? X.raw.pages : [];
    return pages.find(pg => !pg.isHome && Array.isArray(pg.sections) && pg.sections.includes(sec)) || null;
}
function linkTo(sec, anchor) {
    const pg = pageWith(sec);
    const home = (X.raw.pages || []).find(x => x.isHome);
    const onHome = !home || !Array.isArray(home.sections) || home.sections.includes(sec);
    if (pg && !(X.activePage?.id === pg.id)) return `href="${e(X.pageHref(pg))}" data-page-id="${e(pg.id)}"`;
    if (onHome || X.activePage?.sections?.includes(sec)) return `href="#${anchor}"`;
    return 'href="#contact"';
}
export function targets() { return { help: linkTo('f_immediate', 'immediate'), plan: linkTo('f_plan', 'plan') }; }

// ---------- pieces ----------
const TONES = ['#d9cbb8', '#c5ccd0', '#d6c6cf', '#c9d1c0', '#d8c2b6', '#c2c9d6'];
const toneOf = (o) => TONES[[...String(o.id || o.name || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length];
const portrait = (o, cls = '') => `<div class="fx-portrait ${cls}" style="--fx-tone:${toneOf(o)}">${X.safeUrl(o.photo) ? `<img src="${e(o.photo)}" alt="" loading="lazy" onerror="this.remove()">` : ''}<span aria-hidden="true">${e(initials(o.name))}</span></div>`;
const head = (eyebrow, title, sub, center) => `<div class="sec-head ${center ? 'center' : ''} reveal"><div><span class="eyebrow">${e(eyebrow)}</span><h2>${e(title)}</h2></div>${sub ? `<p>${e(sub)}</p>` : ''}</div>`;
const sampleTag = (o) => (o.sample && !X.exportMode ? `<span class="fx-sample">${e(t('sample'))}</span>` : '');
function card(o) {
    const n = nextSvc(o);
    return `<a class="fx-obit reveal" href="#obituaries" data-obit="${e(o.id)}">${portrait(o)}${sampleTag(o)}
        <h3>${e(o.name)}</h3><div class="fx-yrs">${e(year(o.born))} – ${e(year(o.died))}</div>
        ${n ? `<div class="fx-when">${e(kindLabel(n.kind))} · ${e(fmtDate(n.date, { month: 'short', day: 'numeric' }))}</div>` : o.city ? `<div class="fx-city">${e(o.city)}</div>` : ''}</a>`;
}
const candleSvg = (cls) => `<svg class="fx-candle ${cls}" viewBox="0 0 44 140" aria-hidden="true"><circle class="fx-halo" cx="22" cy="40" r="30"/><path class="fx-flame" d="M22 22c-6 8-7 13-7 17a7 7 0 0 0 14 0c0-4-1-9-7-17Z" fill="#F2B45E"/><path class="fx-flame" d="M22 31c-2.5 3.5-3 5.6-3 7.2a3 3 0 0 0 6 0c0-1.6-.5-3.7-3-7.2Z" fill="#FFF4DC"/><path d="M22 46v6" stroke="#3A3330" stroke-width="1.6"/><rect x="8" y="52" width="28" height="86" rx="3" class="fx-wax"/><ellipse cx="22" cy="52.5" rx="14" ry="2.5" fill="#F7F1E7"/></svg>`;

// ---------- sections ----------
const SECTIONS = {
    f_recent() {
        const list = obits().slice(0, 4);
        if (!list.length) return '';
        const pg = pageWith('f_obits');
        return `<section class="section fx" id="recent-obituaries"><div class="wrap">
            <div class="fx-head-row reveal">${head(label('recentEyebrow'), label('recentTitle'))}${pg ? `<a class="btn btn-sm fx-ghost" href="${e(X.pageHref(pg))}" data-page-id="${e(pg.id)}">${e(t('allObits'))}</a>` : ''}</div>
            <div class="fx-obits">${list.map(card).join('')}</div></div></section>`;
    },
    f_obits() {
        const o = OBIT && obits().find(x => x.id === OBIT);
        if (o) return detail(o);
        return `<section class="section fx" id="obituaries"><div class="wrap">
            ${head(label('obitsEyebrow'), label('obitsTitle'), label('obitsSub'))}
            <div class="fx-tools reveal"><label class="fx-search">${X.icon('search')}<input type="search" data-fx="q" value="${e(QUERY)}" placeholder="${e(t('search'))}" aria-label="${e(t('search'))}"></label>
                <div class="fx-chips" role="group">${[['all', t('all')], ['upcoming', t('upcoming')], ['recent', t('last30')]].map(([k, l]) => `<button type="button" class="fx-chip" data-fx-filter="${k}" aria-pressed="${FILTER === k}">${e(l)}</button>`).join('')}</div></div>
            <p class="fx-count" data-fx="count" aria-live="polite"></p>
            <div class="fx-obits" data-fx="grid"></div></div></section>`;
    },
    f_immediate() {
        const steps = (Array.isArray(F().checklist) ? F().checklist : []).filter(x => x && (x.title || x.title_fr));
        const tel = X.telOf(X.raw.phone);
        return `<section class="section fx tinted" id="immediate"><div class="wrap fx-imm">
            <div class="reveal"><span class="eyebrow">${e(label('immEyebrow'))}</span><h2 class="fx-h2">${e(label('immTitle'))}</h2><p class="fx-lead">${e(label('immSub'))}</p>
                ${tel ? `<a class="fx-bigcall" href="tel:${e(tel)}"><small>${e(t('answered'))}</small><b>${e(X.prettyPhone(X.raw.phone))}</b><span>${X.icon('call')} ${e(t('tap'))}</span></a>` : ''}</div>
            ${steps.length ? `<div class="reveal"><h3 class="fx-h3">${e(t('steps'))}</h3><ol class="fx-check">${steps.map((s, i) => `<li data-fx-step="${i}"><h4>${e(p(s, 'title'))}</h4><p>${e(p(s, 'text'))}</p><button type="button" data-fx-tick="${i}">${e(t('mark'))}</button></li>`).join('')}</ol></div>` : ''}
        </div></section>`;
    },
    f_plan() {
        const steps = (Array.isArray(F().plan) ? F().plan : []).filter(s => s && Array.isArray(s.options) && s.options.length);
        if (!steps.length) return '';
        const total = steps.length + 1;
        const opt = (s, si, o, oi) => { const id = `fxp-${si}-${oi}`; return `<div class="fx-opt"><input type="${s.multi ? 'checkbox' : 'radio'}" name="fxp-${si}" id="${id}" data-price="${Number(o.price) || 0}" data-label="${e(p(o, 'title'))}"><label for="${id}"><b>${e(p(o, 'title'))}</b>${p(o, 'desc') ? `<span class="fx-d">${e(p(o, 'desc'))}</span>` : ''}<span class="fx-p">${Number(o.price) ? `${s.multi ? '+ ' : ''}${e(money(o.price))}` : e(t('included'))}</span></label></div>`; };
        return `<section class="section fx" id="plan"><div class="wrap">
            ${head(label('planEyebrow'), label('planTitle'), label('planSub'))}
            <div class="fx-wiz" data-fx="wiz"><div>
                <div class="fx-bars" aria-hidden="true">${Array.from({ length: total }, () => '<span></span>').join('')}</div>
                ${steps.map((s, si) => `<div class="fx-step" data-fx-step-i="${si}" ${si ? 'hidden' : ''}><span class="eyebrow">${e(t('stepOf', si + 1, total))}</span><h3 class="fx-h3">${e(p(s, 'title'))}</h3>${p(s, 'sub') ? `<p class="fx-muted">${e(p(s, 'sub'))}</p>` : ''}<div class="fx-opts">${s.options.map((o, oi) => opt(s, si, o, oi)).join('')}</div></div>`).join('')}
                <div class="fx-step" data-fx-step-i="${steps.length}" hidden><span class="eyebrow">${e(t('stepOf', total, total))}</span><h3 class="fx-h3">${e(t('keepTitle'))}</h3><p class="fx-muted">${e(t('keepSub'))}</p>
                    <form class="fx-form" data-fx="planform" novalidate><div class="fx-2"><label>${e(t('fname'))}<input name="firstName" required autocomplete="given-name"></label><label>${e(t('lname'))}<input name="lastName" required autocomplete="family-name"></label></div>
                    <div class="fx-2"><label>${e(t('phone'))}<input name="phone" type="tel" required autocomplete="tel"></label><label>${e(t('email'))}<input name="email" type="email" required autocomplete="email"></label></div>
                    <label>${e(t('notes'))}<textarea name="message" rows="3"></textarea></label><div><button class="btn btn-primary" type="submit">${e(t('send'))} ${X.icon('arrow_forward')}</button></div></form></div>
                <div class="fx-stepnav"><button type="button" class="btn fx-ghost" data-fx="prev">${X.icon('arrow_back')} ${e(t('prev'))}</button><button type="button" class="btn btn-primary" data-fx="next">${e(t('next'))} ${X.icon('arrow_forward')}</button></div>
            </div>
            <aside class="fx-sum" aria-live="polite"><h3>${e(t('estimate'))}</h3><ul data-fx="lines"></ul><div class="fx-tot" data-fx="total"></div><small>${e(p(F(), 'estimateNote') || t('estNote'))}</small></aside></div>
        </div></section>`;
    },
    f_prices() {
        const pk = (Array.isArray(F().packages) ? F().packages : []).filter(x => x && (x.title || x.title_fr));
        if (!pk.length) return '';
        const items = (x) => (p(x, 'items') || '').split('\n').map(s => s.trim()).filter(Boolean);
        const planLink = targets().plan;
        return `<section class="section fx" id="prices"><div class="wrap">
            <div class="fx-head-row reveal">${head(label('pricesEyebrow'), label('pricesTitle'))}<button type="button" class="btn btn-sm fx-ghost fx-noprint" onclick="window.print()">${X.icon('print')} ${e(t('print'))}</button></div>
            <div class="fx-prices n${Math.min(pk.length, 4)}">${pk.map((x, i) => `<div class="fx-price reveal ${x.featured ? 'feat' : ''}" style="transition-delay:${i * 60}ms"><h3>${e(p(x, 'title'))}</h3>
                <div class="fx-amt">${Number(x.price) ? `<small>${e(t('from'))}</small>${e(money(x.price))}` : ''}</div>
                <ul>${items(x).map(s => `<li>${e(s)}</li>`).join('')}</ul>
                <a class="btn btn-sm ${x.featured ? 'btn-primary' : 'fx-ghost'}" ${planLink}>${e(x.featured ? t('popular') : t('pick'))}</a></div>`).join('')}</div>
            ${p(F(), 'priceNote') ? `<p class="fx-note">${e(p(F(), 'priceNote'))}</p>` : ''}
        </div></section>`;
    },
    f_faiths() {
        const list = (p(F(), 'faiths') || '').split('\n').map(s => s.trim()).filter(Boolean);
        if (!list.length) return '';
        return `<section class="section fx fx-dark"><div class="wrap fx-center reveal"><span class="eyebrow">${e(label('faithsEyebrow'))}</span><h2 class="fx-h2">${e(label('faithsTitle'))}</h2><p class="fx-lead">${e(label('faithsSub'))}</p>
            <div class="fx-faiths">${list.map(s => `<span>${e(s)}</span>`).join('')}</div></div></section>`;
    },
    f_grief() {
        const ev = (Array.isArray(F().events) ? F().events : []).filter(x => x && (x.title || x.title_fr));
        // Crisis line: 988 in the US and Canada (written 9-8-8 in Canada); the team can change it or leave it empty
        const line = F().crisisLine === undefined ? (currency() === 'USD' ? '988' : '9-8-8') : String(F().crisisLine || '');
        return `<section class="section fx tinted" id="grief"><div class="wrap">
            ${head(label('griefEyebrow'), label('griefTitle'), p(F(), 'griefSub'))}
            ${ev.length ? `<div class="fx-events">${ev.map(x => { const d = dt(x.date); return `<div class="fx-event reveal"><div class="fx-date">${d ? `<small>${e(d.toLocaleDateString(locale(), { month: 'short' }))}</small><b>${d.getDate()}</b>` : X.icon('event')}</div><div><h3>${e(p(x, 'title'))}</h3><p>${e(p(x, 'text'))}</p></div><a class="btn btn-sm fx-ghost" href="#grief-care">${e(t('join'))}</a></div>`; }).join('')}</div>` : ''}
            <div class="fx-split" id="grief-care"><div class="reveal"><h3 class="fx-h3">${e(t('careTitle'))}</h3><p class="fx-muted">${e(t('careSub'))}</p>
                ${line ? `<div class="fx-crisis">${X.icon('favorite')}<div><b>${e(t('crisis'))}</b><p>${e(t('crisisTxt', line))}</p></div></div>` : ''}</div>
                <div class="fx-card reveal"><form class="fx-form" data-fx="careform" novalidate><div class="fx-2"><label>${e(t('fname'))}<input name="firstName" required></label><label>${e(t('lname'))}<input name="lastName" required></label></div><label>${e(t('email'))}<input name="email" type="email" required></label><div><button class="btn btn-primary" type="submit">${e(t('careBtn'))}</button></div></form></div></div>
        </div></section>`;
    }
};

function detail(o) {
    const lit = store.get(key(`c-${o.id}`), false);
    const mine = store.get(key(`g-${o.id}`), []);
    const book = [...mine, ...(Array.isArray(o.guestbook) ? o.guestbook : []).map(g => ({ name: g.name, rel: p(g, 'rel'), msg: p(g, 'msg') }))].filter(g => g.name && g.msg);
    const svcs = (o.services || []).filter(s => s && dt(s.date));
    const story = (p(o, 'story') || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
    const a = ageOf(o);
    const live = o.livestream ? new Date(`${resolveDate(String(o.livestream).split('T')[0])}T${(String(o.livestream).split('T')[1] || '11:00')}`) : null;
    return `<section class="section fx fx-mem" id="obituaries"><div class="wrap">
        <button type="button" class="fx-backlink" data-fx="back">${X.icon('arrow_back')} ${e(t('back'))}</button>
        <div class="fx-mem-top"><div class="reveal">${portrait(o, 'lg')}</div><div class="reveal">${sampleTag(o)}
            <span class="eyebrow">${e(t('inMemory'))}</span><h2 class="fx-name">${e(o.name)}</h2>
            <div class="fx-yrs lg">${e(fmtDate(o.born))} — ${e(fmtDate(o.died))}</div>${a !== null || o.city ? `<div class="fx-muted">${[a !== null ? t('age', a) : '', o.city].filter(Boolean).map(e).join(' · ')}</div>` : ''}
            ${p(o, 'quote') ? `<blockquote class="fx-quote">${e(p(o, 'quote'))}</blockquote>` : ''}
            <div class="fx-acts"><a class="btn btn-primary" href="#fx-candles">${e(t('light'))}</a><a class="btn fx-ghost" href="#fx-guestbook">${e(t('guestbook'))}</a><button type="button" class="btn fx-ghost" data-fx="share">${X.icon('ios_share')} ${e(t('share'))}</button></div>
        </div></div>
        <div class="fx-mem-body"><div>
            ${story.length ? `<div class="fx-story reveal">${story.map(s => `<p>${e(s)}</p>`).join('')}</div>` : ''}
            <div class="fx-divider" aria-hidden="true">✦</div>
            <div class="fx-candles reveal" id="fx-candles"><div class="fx-cwrap">${candleSvg('sm lit')}${candleSvg('lit')}<span data-fx="mycandle">${candleSvg(`sm ${lit ? 'lit' : ''}`)}</span></div>
                <div class="fx-big" data-fx="cn">${(Number(o.candles) || 0) + (lit ? 1 : 0)}</div><p class="fx-muted">${e(t('candles'))}</p>
                <button type="button" class="btn ${lit ? 'fx-ghost' : 'btn-primary'}" data-fx="light" ${lit ? 'disabled' : ''}>${e(lit ? t('lit') : t('light'))}</button></div>
            <div class="fx-divider" aria-hidden="true">✦</div>
            <div class="reveal" id="fx-guestbook"><h3 class="fx-h3">${e(t('guestbook'))}</h3><p class="fx-muted">${e(t('gbSub'))}</p>
                <form class="fx-form" data-fx="gb" novalidate><div class="fx-2"><label>${e(t('yourName'))}<input name="name" required maxlength="80"></label><label>${e(t('relation'))}<input name="rel" maxlength="60"></label></div><label>${e(t('message'))}<textarea name="msg" rows="4" required maxlength="1500"></textarea></label><div><button class="btn btn-primary" type="submit">${e(t('post'))}</button></div></form>
                <div class="fx-gb" data-fx="gbl">${book.map(g => gbItem(g)).join('')}</div></div>
        </div>
        <aside class="fx-side">
            <div class="fx-card"><h3>${e(t('services'))}</h3>${svcs.length ? svcs.map((s, i) => `<div class="fx-svc"><small>${e(kindLabel(s.kind))}</small><b>${e(fmtDate(s.date, { weekday: 'long', month: 'long', day: 'numeric' }))}</b><div>${e([fmtTime(s.start), fmtTime(s.end)].filter(Boolean).join(' – '))}</div><div class="fx-muted">${e([s.place, s.addr].filter(Boolean).join(', '))}</div>
                <div class="fx-row"><button type="button" data-fx-ics="${i}">+ ${e(t('addCal'))}</button>${s.addr || s.place ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.addr || s.place)}" target="_blank" rel="noopener">${e(t('directions'))} ↗</a>` : ''}</div></div>`).join('') : `<p class="fx-muted">${e(t('privateSvc'))}</p>`}</div>
            ${live && !isNaN(live) ? `<div class="fx-card fx-live"><div class="fx-screen"><small>${e(t('live'))}</small><b data-fx="cd" data-at="${live.getTime()}">—</b></div><p>${e(t('liveTxt'))}</p></div>` : ''}
            ${p(o, 'donation') ? `<div class="fx-card"><h3>${e(t('honour'))}</h3><p>${e(t('donate'))} <b>${e(p(o, 'donation'))}</b>.</p><div class="fx-stack"><a class="btn btn-primary btn-sm" href="#contact">${e(t('donateBtn'))}</a><a class="btn btn-sm fx-ghost" href="#contact">${e(t('flowers'))}</a></div></div>` : ''}
        </aside></div>
    </div></section>`;
}
const gbItem = (g) => `<article class="fx-gbi"><p>${e(g.msg)}</p><footer><b>${e(g.name)}</b>${g.rel ? ` · ${e(g.rel)}` : ''}</footer></article>`;

/** A funeral section's HTML (or '' when it has nothing to show / is not a funeral key). */
export function section(k) {
    try { return SECTIONS[k] ? SECTIONS[k]() : ''; } catch (err) { console.error('[funeral]', k, err); return ''; }
}

/** Classic hero buttons: one main action (help now) + a quiet secondary one (plan ahead). */
export function heroActions() {
    const tg = targets();
    return `<div class="hero-actions fx-hero-acts"><a ${tg.help} class="btn btn-primary">${e(p(F(), 'ctaHelp') || t('help'))} ${X.icon('arrow_forward')}</a><a ${tg.plan} class="btn fx-hero-plan">${e(p(F(), 'ctaPlan') || t('plan'))}</a></div>`;
}

// ---------- behaviour ----------
let toastT = 0;
function toast(msg) {
    let el = document.getElementById('fx-toast');
    if (!el) { el = document.createElement('div'); el.id = 'fx-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3000);
}
function redraw(k) {
    const old = document.getElementById('obituaries');
    if (!old) return;
    const tmp = document.createElement('div'); tmp.innerHTML = section(k);
    const el = tmp.firstElementChild; if (!el) return;
    old.replaceWith(el);
    el.querySelectorAll('.reveal').forEach(r => r.classList.add('in'));
    wire(el);
    X.rewire?.(el);
    el.scrollIntoView({ block: 'start', behavior: 'instant' });
}
function openObit(id) {
    OBIT = id;
    // Shown here (the obituaries section is on this page), else on the page that holds it (one history step)
    if (document.querySelector('[data-fx="grid"]') || document.querySelector('.fx-mem')) {
        if (!X.preview) { const u = new URL(location.href); if (id) u.searchParams.set('obit', id); else u.searchParams.delete('obit'); history.pushState(history.state, '', u); }
        return redraw('f_obits');
    }
    const pg = pageWith('f_obits');
    if (pg) X.go(pg.id, id);
}

function wireList(root) {
    const grid = root.querySelector('[data-fx="grid"]');
    if (!grid) return;
    const q = root.querySelector('[data-fx="q"]');
    const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const draw = () => {
        const term = norm(QUERY.trim()), cut = today(); cut.setDate(cut.getDate() - 30);
        const list = obits().filter(o => (!term || norm(`${o.name} ${o.city || ''}`).includes(term)) && (FILTER === 'all' || (FILTER === 'upcoming' && nextSvc(o)) || (FILTER === 'recent' && dt(o.died) >= cut)));
        grid.innerHTML = list.length ? list.map(card).join('') : `<p class="fx-empty">${e(t('none'))}</p>`;
        grid.querySelectorAll('.reveal').forEach(r => r.classList.add('in'));
        root.querySelector('[data-fx="count"]').textContent = t('people', list.length);
    };
    q?.addEventListener('input', () => { QUERY = q.value; draw(); });
    root.querySelectorAll('[data-fx-filter]').forEach(b => b.addEventListener('click', () => { FILTER = b.dataset.fxFilter; root.querySelectorAll('[data-fx-filter]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); }));
    draw();
}

function wireDetail(root) {
    const sec = root.querySelector('.fx-mem') || (root.classList?.contains('fx-mem') ? root : null);
    if (!sec) return;
    const o = obits().find(x => x.id === OBIT);
    if (!o) return;
    sec.querySelector('[data-fx="back"]')?.addEventListener('click', () => openObit(null));
    sec.querySelector('[data-fx="light"]')?.addEventListener('click', (ev) => {
        store.set(key(`c-${o.id}`), true);
        sec.querySelector('[data-fx="mycandle"] .fx-candle')?.classList.add('lit');
        sec.querySelector('[data-fx="cn"]').textContent = (Number(o.candles) || 0) + 1;
        const b = ev.currentTarget; b.disabled = true; b.className = 'btn fx-ghost'; b.textContent = t('lit'); toast(t('litToast'));
    });
    sec.querySelector('[data-fx="gb"]')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.target), g = { name: String(f.get('name') || '').trim(), rel: String(f.get('rel') || '').trim(), msg: String(f.get('msg') || '').trim() };
        if (!g.name || !g.msg) return ev.target.querySelector(g.name ? '[name=msg]' : '[name=name]').focus();
        if (!X.preview) store.set(key(`g-${o.id}`), [g, ...store.get(key(`g-${o.id}`), [])]);
        sec.querySelector('[data-fx="gbl"]').insertAdjacentHTML('afterbegin', gbItem(g)); ev.target.reset(); toast(t('posted'));
    });
    sec.querySelectorAll('[data-fx-ics]').forEach(b => b.addEventListener('click', () => {
        const s = (o.services || []).filter(x => x && dt(x.date))[Number(b.dataset.fxIcs)]; if (!s) return;
        const d = resolveDate(s.date).replace(/-/g, ''), hm = (v, fb) => (/^\d{1,2}:\d{2}$/.test(v || '') ? v : fb).replace(':', '').padStart(4, '0');
        const clean = (v) => String(v || '').replace(/[\\,;]/g, m => `\\${m}`).replace(/\n/g, ' ');
        const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Solutions Quasar//Obituaries//EN', 'BEGIN:VEVENT', `UID:${o.id}-${b.dataset.fxIcs}@${location.hostname}`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART:${d}T${hm(s.start, '10:00')}00`, `DTEND:${d}T${hm(s.end || s.start, '11:00')}00`, `SUMMARY:${clean(`${kindLabel(s.kind)} – ${o.name}`)}`, `LOCATION:${clean([s.place, s.addr].filter(Boolean).join(', '))}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = `${o.id}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }));
    sec.querySelector('[data-fx="share"]')?.addEventListener('click', async () => {
        const url = location.href;
        if (navigator.share) { try { await navigator.share({ title: o.name, url }); } catch { } return; }
        try { await navigator.clipboard.writeText(url); toast(t('copied')); } catch { toast(url); }
    });
    const cd = sec.querySelector('[data-fx="cd"]');
    if (cd) { const at = Number(cd.dataset.at); const tick = () => { const ms = at - Date.now(); if (!cd.isConnected) return clearInterval(h); if (ms <= 0) { cd.textContent = t('watch'); return; } const d = Math.floor(ms / 864e5), hh = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60; cd.textContent = ui() === 'en' ? `${d}d ${hh}h ${String(m).padStart(2, '0')}m` : `${d} j ${hh} h ${String(m).padStart(2, '0')}`; }; const h = setInterval(tick, 30000); tick(); }
}

function wirePlan(root) {
    const wiz = root.querySelector('[data-fx="wiz"]');
    if (!wiz) return;
    const steps = [...wiz.querySelectorAll('.fx-step')], bars = [...wiz.querySelectorAll('.fx-bars span')];
    const prev = wiz.querySelector('[data-fx="prev"]'), next = wiz.querySelector('[data-fx="next"]');
    let cur = 0;
    const show = (n, scroll) => {
        cur = n; steps.forEach((s, i) => { s.hidden = i !== n; }); bars.forEach((b, i) => b.classList.toggle('on', i <= n));
        prev.style.visibility = n ? 'visible' : 'hidden'; next.hidden = n === steps.length - 1;
        if (scroll) wiz.closest('section').scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    const picked = () => [...wiz.querySelectorAll('.fx-opt input:checked')];
    const sum = () => {
        const list = picked(), total = list.reduce((n, i) => n + (Number(i.dataset.price) || 0), 0);
        wiz.querySelector('[data-fx="lines"]').innerHTML = list.length ? list.map(i => `<li><span>${e(i.dataset.label)}</span><span>${Number(i.dataset.price) ? e(money(i.dataset.price)) : e(t('included'))}</span></li>`).join('') : `<li><span>${e(t('choicesHere'))}</span></li>`;
        wiz.querySelector('[data-fx="total"]').textContent = money(total);
        return { list, total };
    };
    next.addEventListener('click', () => {
        const s = steps[cur];
        if (s.querySelector('input[type=radio]') && !s.querySelector('input:checked')) return toast(t('choose'));
        show(Math.min(cur + 1, steps.length - 1), true);
    });
    prev.addEventListener('click', () => show(Math.max(cur - 1, 0), true));
    wiz.addEventListener('change', sum);
    show(0); sum();
    const form = wiz.querySelector('[data-fx="planform"]');
    leadForm(form, () => { const { list, total } = sum(); return { service: t('prePlanning'), message: [`${t('estimate')}: ${money(total)}`, ...list.map(i => `• ${i.dataset.label}${Number(i.dataset.price) ? ` (${money(i.dataset.price)})` : ''}`), '', form.message.value.trim()].join('\n').trim() }; },
        `<h3 class="fx-h3">${e(t('sentTitle'))}</h3><p>${e(t('sentTxt'))}</p>`);
}

/** A form that becomes a request of the demo (like the contact form), with an in-page answer. */
function leadForm(form, extra, okHtml) {
    if (!form) return;
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const bad = [...form.querySelectorAll('[required]')].find(i => !i.value.trim() || (i.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.value)));
        if (bad) { bad.focus(); bad.classList.add('fx-bad'); return; }
        const btn = form.querySelector('[type=submit]'); btn.disabled = true; const label0 = btn.innerHTML; btn.textContent = t('sending');
        const f = Object.fromEntries(new FormData(form));
        try {
            await X.sendLead({ firstName: String(f.firstName || '').trim(), lastName: String(f.lastName || '').trim(), email: String(f.email || '').trim(), phone: String(f.phone || '').trim(), message: String(f.message || '').trim(), ...extra() });
            form.outerHTML = `<div class="fx-ok">${okHtml}</div>`;
        } catch (err) {
            console.error('[funeral] request failed', err);
            btn.disabled = false; btn.innerHTML = label0;
            let n = form.querySelector('.fx-err'); if (!n) { n = document.createElement('p'); n.className = 'fx-err'; n.setAttribute('role', 'alert'); form.appendChild(n); }
            n.textContent = t('error');
        }
    });
}

function wireChecklist(root) {
    const items = [...root.querySelectorAll('[data-fx-step]')];
    if (!items.length) return;
    const set = (li, on) => { li.classList.toggle('done', on); li.querySelector('button').textContent = on ? t('unmark') : t('mark'); };
    const done = store.get(key('check'), []);
    items.forEach(li => {
        const i = Number(li.dataset.fxStep); set(li, done.includes(i));
        li.querySelector('button').addEventListener('click', () => { const d = store.get(key('check'), []); const on = !d.includes(i); if (!X.preview) store.set(key('check'), on ? [...d, i] : d.filter(x => x !== i)); set(li, on); });
    });
}

let delegated = false;
function wire(root) {
    // Obituary cards (also the ones drawn later by the search): one listener for the whole page
    if (!delegated) { delegated = true; document.addEventListener('click', (ev) => { const a = ev.target.closest?.('[data-obit]'); if (!a || !X) return; ev.preventDefault(); openObit(a.dataset.obit); }); }
    wireList(root); wireDetail(root); wirePlan(root); wireChecklist(root);
    leadForm(root.querySelector('[data-fx="careform"]'), () => ({ service: t('griefSvc'), message: t('careTitle') }), `<h3 class="fx-h3">${e(t('careOk'))}</h3>`);
}

/** After each render: interactions, and the catalogue hero's button sent to "help now" + a "plan ahead" link beside it. */
export function afterRender(app) {
    injectCss();
    wire(app);
}
export function patchHero(el) {
    if (!el) return;
    const tg = targets();
    const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2].replace(/&amp;/g, '&').replace(/&quot;/g, '"')]));
    const help = attrs(tg.help), plan = attrs(tg.plan);
    el.querySelectorAll('a[href="#contact"]').forEach((a, i) => {
        Object.entries(help).forEach(([k, v]) => a.setAttribute(k, v));
        if (i === 0 && !el.querySelector('.fx-xplan')) {
            const b = document.createElement('a'); b.className = 'fx-xplan'; b.textContent = p(F(), 'ctaPlan') || t('plan');
            Object.entries(plan).forEach(([k, v]) => b.setAttribute(k, v));
            a.insertAdjacentElement('afterend', b);
        }
    });
    X.rewire?.(el);
}

// ---------- styles (brand variables from template-loader: --accent, --dark, --tint, --r-card, --font-head…) ----------
function injectCss() {
    if (document.getElementById('fx-css')) return;
    const st = document.createElement('style'); st.id = 'fx-css'; st.textContent = CSS; document.head.appendChild(st);
}
const CSS = `
.fx .sec-head{margin-bottom:clamp(32px,4vw,52px)}
.fx-head-row{display:flex;justify-content:space-between;align-items:end;gap:20px;flex-wrap:wrap;margin-bottom:clamp(32px,4vw,52px)}.fx-head-row .sec-head{margin:0;display:block;max-width:760px}
.fx-h2{font-size:calc(clamp(2rem,4vw,3.1rem)*var(--head-scale));margin:14px 0 16px;line-height:1.08}
.fx-h3{font-family:var(--font-head);font-weight:var(--head-weight);letter-spacing:var(--head-spacing);font-size:1.6rem;margin:10px 0 8px;line-height:1.15}
.fx-lead{font-size:1.15rem;color:var(--muted);max-width:44ch;line-height:1.6}.fx-muted{color:var(--muted);line-height:1.6}
.fx-center{text-align:center}.fx-center .fx-lead{margin-inline:auto}
.btn.fx-ghost{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 1px var(--line)}.btn.fx-ghost:hover{box-shadow:inset 0 0 0 1px var(--ink)}
.fx-hero-acts{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.btn.fx-hero-plan{background:transparent;color:inherit;box-shadow:inset 0 0 0 1px currentColor;opacity:.92}.btn.fx-hero-plan:hover{opacity:1;transform:translateY(-2px)}
.fx-xplan{display:inline-flex;align-items:center;margin-left:16px;padding:12px 4px;color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:5px;text-decoration-thickness:1px;opacity:.9}
.fx-xplan:hover{opacity:1}
.fx-portrait{position:relative;aspect-ratio:4/5;border-radius:999px 999px var(--r-img) var(--r-img);overflow:hidden;display:grid;place-items:center;isolation:isolate;background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 45%,var(--fx-tone,#d9cbb8)),color-mix(in srgb,var(--dark) 55%,var(--fx-tone,#d9cbb8)))}
.fx-portrait::before{content:'';position:absolute;inset:0;background:radial-gradient(80% 60% at 50% 28%,rgba(255,255,255,.32),transparent 70%);z-index:-1}
.fx-portrait::after{content:'';position:absolute;inset:10px;border:1px solid rgba(255,255,255,.38);border-radius:inherit;pointer-events:none}
.fx-portrait img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0}
.fx-portrait img+span{display:none}
.fx-portrait span{font-family:var(--font-head);font-style:italic;font-size:3.6rem;color:rgba(255,255,255,.92)}
.fx-portrait.lg span{font-size:5.4rem}
.fx-obits{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:28px}
.fx-obit{position:relative;display:block;color:inherit;text-decoration:none}
.fx-obit .fx-portrait{transition:transform .6s var(--ease)}.fx-obit:hover .fx-portrait{transform:scale(.985)}
.fx-obit h3{font-family:var(--font-head);font-weight:var(--head-weight);font-size:1.35rem;margin:16px 0 4px;line-height:1.2}
.fx-yrs{color:var(--muted);font-family:var(--font-head)}.fx-yrs.lg{font-size:1.35rem;margin-top:6px}
.fx-when{display:inline-flex;align-items:center;gap:8px;margin-top:10px;font-size:.86rem;font-weight:600;color:var(--accent-ink)}
.fx-when::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--deco)}
.fx-city{color:var(--muted);font-size:.9rem;margin-top:8px}
.fx-sample{position:absolute;top:12px;left:12px;z-index:2;background:rgba(255,255,255,.92);color:#333;font-size:.7rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;padding:5px 10px;border-radius:99px}
.fx-mem .fx-sample{position:static;display:inline-block;margin-bottom:12px;background:var(--tint)}
.fx-tools{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:16px}
.fx-search{flex:1 1 300px;display:flex;align-items:center;gap:10px;background:var(--bg);border:1px solid var(--line);border-radius:var(--r-btn);padding:0 18px;min-height:52px}
.fx-search input{border:0;background:none;font:inherit;color:var(--ink);flex:1;min-width:0;outline:none}
.fx-search:focus-within{border-color:var(--accent)}
.fx-chips{display:flex;gap:8px;flex-wrap:wrap}
.fx-chip{border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:999px;min-height:44px;padding:0 18px;font:500 .92rem var(--font-body);cursor:pointer}
.fx-chip[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.fx-count{color:var(--muted);font-size:.92rem;margin:0 0 26px}.fx-empty{color:var(--muted);grid-column:1/-1;padding:40px 0;text-align:center}
.fx-backlink{background:none;border:0;color:var(--muted);font:500 .95rem var(--font-body);display:inline-flex;align-items:center;gap:6px;cursor:pointer;margin-bottom:28px;padding:0}
.fx-backlink:hover{color:var(--ink)}
.fx-mem-top{display:grid;grid-template-columns:minmax(220px,320px) 1fr;gap:clamp(28px,5vw,72px);align-items:end}
.fx-name{font-size:calc(clamp(2.4rem,5vw,4.2rem)*var(--head-scale));margin:12px 0 6px;line-height:1.05}
.fx-quote{margin:24px 0 0;font-family:var(--font-head);font-style:italic;font-size:1.3rem;line-height:1.5;border-left:2px solid var(--deco);padding-left:18px;max-width:46ch;color:var(--ink)}
.fx-acts{display:flex;gap:10px;flex-wrap:wrap;margin-top:26px}
.fx-mem-body{display:grid;grid-template-columns:1fr 360px;gap:clamp(28px,5vw,64px);align-items:start;margin-top:clamp(48px,6vw,80px)}
.fx-story p{font-size:1.1rem;line-height:1.75;margin:0 0 1em}
.fx-story p:first-child::first-letter{font-family:var(--font-head);font-size:3.8rem;float:left;line-height:.85;margin:6px 10px 0 0;color:var(--accent-ink)}
.fx-divider{text-align:center;color:var(--deco);margin:56px 0;letter-spacing:.4em}
.fx-candles{text-align:center}.fx-cwrap{display:flex;justify-content:center;align-items:end;gap:6px;height:150px;margin-bottom:16px}
.fx-candle{width:44px}.fx-candle.sm{width:26px;opacity:.85}
.fx-wax{fill:#F3ECE1}.fx-halo{fill:rgba(246,200,134,.28);opacity:0;transition:opacity 1.2s}
.fx-flame{transform-origin:50% 90%;opacity:0;transition:opacity .8s}
.fx-candle.lit .fx-flame{opacity:1;animation:fxflick 2.6s ease-in-out infinite}.fx-candle.lit .fx-halo{opacity:1}
@keyframes fxflick{0%,100%{transform:scale(1) rotate(-1deg)}25%{transform:scale(1.06,.96) rotate(1.5deg)}50%{transform:scale(.96,1.05) rotate(-.5deg)}75%{transform:scale(1.03,.98) rotate(1deg)}}
.fx-big{font-family:var(--font-head);font-size:2.8rem}
.fx-side{position:sticky;top:calc(var(--header-h) + 24px);display:grid;gap:16px}
.fx-card{background:var(--bg);border:1px solid var(--line);border-radius:var(--r-card);padding:26px}
.fx-card h3{font-family:var(--font-head);font-weight:var(--head-weight);font-size:1.3rem;margin:0 0 10px}
.fx-svc{padding:16px 0;border-top:1px solid var(--line)}.fx-svc:first-of-type{border-top:0;padding-top:4px}
.fx-svc small{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--accent-ink);font-weight:700}
.fx-svc b{display:block;font-family:var(--font-head);font-weight:var(--head-weight);font-size:1.15rem;margin:6px 0 4px}
.fx-row{display:flex;gap:14px;flex-wrap:wrap;margin-top:10px}
.fx-row button,.fx-row a{background:none;border:0;padding:0;font:600 .88rem var(--font-body);color:var(--accent-ink);cursor:pointer;text-decoration:none}
.fx-live{background:var(--dark);color:var(--on-dark);border-color:var(--dark)}.fx-live p{color:color-mix(in srgb,var(--on-dark) 75%,transparent);margin:0;font-size:.95rem;line-height:1.55}
.fx-screen{aspect-ratio:16/9;border-radius:calc(var(--r-card) * .6);background:radial-gradient(70% 70% at 50% 100%,color-mix(in srgb,var(--accent) 35%,transparent),transparent),rgba(0,0,0,.35);display:grid;place-content:center;text-align:center;margin-bottom:14px;gap:6px}
.fx-screen small{font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;opacity:.7}.fx-screen b{font-family:var(--font-head);font-size:1.7rem;font-weight:400}
.fx-stack{display:grid;gap:10px;margin-top:16px}
.fx-form{display:grid;gap:14px;margin-top:18px}.fx-2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.fx-form label{display:grid;gap:6px;font-size:.88rem;font-weight:600;color:var(--muted)}
.fx-form input,.fx-form textarea{font:400 1rem var(--font-body);color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:calc(var(--r-card) * .5);padding:13px 15px;min-height:50px;width:100%;box-sizing:border-box}
.fx-form input:focus,.fx-form textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.fx-form .fx-bad{border-color:#d92d20}.fx-err{color:#b42318;font-weight:600;margin:0}
.fx-ok{padding:24px;border-radius:var(--r-card);background:var(--accent-soft);margin-top:18px}.fx-ok p{margin:6px 0 0;color:var(--muted)}
.fx-gb{display:grid;gap:14px;margin-top:26px}.fx-gbi{background:var(--bg);border:1px solid var(--line);border-radius:var(--r-card);padding:22px 24px}
.fx-gbi p{margin:0 0 10px;font-size:1.04rem;line-height:1.6}.fx-gbi footer{font-size:.9rem;color:var(--muted)}.fx-gbi b{color:var(--ink)}
.fx-imm{display:grid;grid-template-columns:1fr 1fr;gap:clamp(32px,6vw,80px);align-items:start}
.fx-bigcall{display:block;margin-top:28px;text-decoration:none;background:var(--dark);color:var(--on-dark);border-radius:var(--r-card);padding:30px;text-align:center;transition:transform .3s var(--ease)}
.fx-bigcall:hover{transform:translateY(-3px)}.fx-bigcall small{font-size:.74rem;letter-spacing:.14em;text-transform:uppercase;color:color-mix(in srgb,var(--accent) 50%,#fff);font-weight:700}
.fx-bigcall b{display:block;font-family:var(--font-head);font-weight:var(--head-weight);font-size:clamp(2rem,4vw,2.7rem);margin:10px 0 8px}
.fx-bigcall span{display:inline-flex;gap:6px;align-items:center;opacity:.75}
.fx-check{list-style:none;padding:0;margin:16px 0 0;display:grid;gap:12px;counter-reset:fx}
.fx-check li{background:var(--bg);border:1px solid var(--line);border-radius:var(--r-card);padding:20px 22px 20px 76px;position:relative;counter-increment:fx}
.fx-check li::before{content:counter(fx);position:absolute;left:20px;top:18px;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-family:var(--font-head);font-size:1.15rem;background:var(--accent-soft);color:var(--accent-ink)}
.fx-check li.done{border-color:color-mix(in srgb,var(--accent) 40%,transparent)}.fx-check li.done::before{content:'✓';background:var(--accent);color:var(--on-accent)}
.fx-check h4{font-family:var(--font-head);font-weight:var(--head-weight);font-size:1.15rem;margin:0 0 6px}.fx-check p{margin:0 0 8px;color:var(--muted);line-height:1.55}
.fx-check button{background:none;border:0;padding:0;font:600 .86rem var(--font-body);color:var(--accent-ink);cursor:pointer}
.fx-wiz{display:grid;grid-template-columns:1fr 340px;gap:36px;align-items:start}
.fx-bars{display:flex;gap:8px;margin-bottom:28px}.fx-bars span{flex:1;height:3px;border-radius:3px;background:var(--line);position:relative;overflow:hidden}
.fx-bars span::after{content:'';position:absolute;inset:0;background:var(--accent);transform:scaleX(0);transform-origin:left;transition:transform .5s var(--ease)}.fx-bars span.on::after{transform:scaleX(1)}
.fx-opts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:22px 0 28px}
.fx-opt{position:relative}.fx-opt input{position:absolute;opacity:0}
.fx-opt label{display:block;height:100%;box-sizing:border-box;background:var(--bg);border:1px solid var(--line);border-radius:var(--r-card);padding:20px 20px 18px 54px;cursor:pointer;transition:border-color .2s,box-shadow .2s}
.fx-opt label::before{content:'';position:absolute;left:20px;top:22px;width:20px;height:20px;border-radius:50%;border:1.5px solid var(--line);background:var(--bg)}
.fx-opt input[type=checkbox]+label::before{border-radius:5px}
.fx-opt input:checked+label{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.fx-opt input:checked+label::before{border-color:var(--accent);background:var(--accent);box-shadow:inset 0 0 0 4px var(--bg)}
.fx-opt input:focus-visible+label{outline:2px solid var(--accent);outline-offset:2px}
.fx-opt b{display:block;font-family:var(--font-head);font-weight:var(--head-weight);font-size:1.15rem;margin-bottom:4px}
.fx-d{display:block;font-size:.92rem;color:var(--muted);line-height:1.45}.fx-p{display:block;margin-top:8px;font-size:.86rem;font-weight:700;color:var(--accent-ink)}
.fx-stepnav{display:flex;justify-content:space-between;gap:12px}
.fx-sum{position:sticky;top:calc(var(--header-h) + 24px);background:var(--dark);color:var(--on-dark);border-radius:var(--r-card);padding:28px}
.fx-sum h3{font-family:var(--font-head);font-weight:var(--head-weight);font-size:1.3rem;margin:0;color:var(--on-dark)}
.fx-live h3,.fx-bigcall b,.fx-screen b{color:var(--on-dark)}
.fx-sum ul{list-style:none;padding:0;margin:16px 0;display:grid;gap:10px;font-size:.94rem}
.fx-sum li{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dashed rgba(255,255,255,.14);padding-bottom:10px;color:color-mix(in srgb,var(--on-dark) 78%,transparent)}
.fx-sum li span:last-child{color:var(--on-dark);white-space:nowrap}
.fx-tot{font-family:var(--font-head);font-size:2.4rem;margin:6px 0;color:color-mix(in srgb,var(--accent) 45%,#fff)}
.fx-sum small{display:block;font-size:.8rem;color:color-mix(in srgb,var(--on-dark) 60%,transparent);line-height:1.5}
.fx-prices{display:grid;gap:16px;grid-template-columns:repeat(4,minmax(0,1fr))}.fx-prices.n3{grid-template-columns:repeat(3,minmax(0,1fr))}.fx-prices.n2{grid-template-columns:repeat(2,minmax(0,1fr))}.fx-prices.n1{grid-template-columns:minmax(0,420px)}
.fx-price{background:var(--bg);border:1px solid var(--line);border-radius:var(--r-card);padding:28px 24px;display:flex;flex-direction:column}
.fx-price.feat{border-color:var(--accent);box-shadow:0 24px 50px -30px color-mix(in srgb,var(--accent) 70%,transparent)}
.fx-price h3{font-family:var(--font-head);font-weight:var(--head-weight);font-size:1.3rem;margin:0}
.fx-amt{font-family:var(--font-head);font-size:2.3rem;margin:12px 0 4px}.fx-amt small{font:500 .82rem var(--font-body);color:var(--muted);margin-right:6px}
.fx-price ul{list-style:none;padding:0;margin:16px 0 22px;display:grid;gap:8px;font-size:.94rem;color:var(--muted);flex:1}
.fx-price li{padding-left:18px;position:relative;line-height:1.45}.fx-price li::before{content:'';position:absolute;left:0;top:.7em;width:8px;height:1px;background:var(--deco)}
.fx-note{font-size:.88rem;color:var(--muted);border-top:1px solid var(--line);padding-top:18px;margin-top:28px;line-height:1.6}
.fx-dark{background:var(--dark);color:var(--on-dark);--ink:var(--on-dark);--muted:color-mix(in srgb,var(--on-dark) 70%,transparent);--line:rgba(255,255,255,.16)}
.fx-dark .eyebrow{color:color-mix(in srgb,var(--accent) 45%,#fff)}
.fx-faiths{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:30px}.fx-faiths span{padding:10px 18px;border:1px solid var(--line);border-radius:999px;font-size:.95rem}
.fx-events{margin-bottom:clamp(48px,6vw,80px)}
.fx-event{display:grid;grid-template-columns:84px 1fr auto;gap:22px;align-items:center;padding:22px 0;border-top:1px solid var(--line)}.fx-event:last-child{border-bottom:1px solid var(--line)}
.fx-date{text-align:center;border:1px solid var(--line);border-radius:calc(var(--r-card) * .5);padding:10px 0;background:var(--bg)}
.fx-date b{display:block;font-family:var(--font-head);font-size:1.9rem;font-weight:400}.fx-date small{font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;color:var(--accent-ink);font-weight:700}
.fx-event h3{font-family:var(--font-head);font-weight:var(--head-weight);font-size:1.25rem;margin:0 0 4px}.fx-event p{margin:0;color:var(--muted)}
.fx-split{display:grid;grid-template-columns:1fr 1fr;gap:clamp(28px,5vw,64px);align-items:start}
.fx-crisis{display:flex;gap:14px;align-items:flex-start;margin-top:24px;padding:20px 22px;border-radius:var(--r-card);background:var(--bg);border:1px solid var(--line)}
.fx-crisis .material-icons-round{color:var(--accent-ink)}.fx-crisis p{margin:4px 0 0;color:var(--muted);line-height:1.5}
#fx-toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,20px);background:var(--ink);color:var(--bg);padding:13px 22px;border-radius:999px;font-size:.95rem;opacity:0;pointer-events:none;transition:.35s var(--ease);z-index:2000}
#fx-toast.on{opacity:1;transform:translate(-50%,0)}
@media (max-width:980px){.fx-wiz,.fx-mem-body,.fx-imm,.fx-split{grid-template-columns:1fr}.fx-side,.fx-sum{position:static}.fx-prices,.fx-prices.n3{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:720px){.fx-mem-top{grid-template-columns:1fr}.fx-mem-top .fx-portrait{max-width:260px}#fx-toast{bottom:96px}}
@media (max-width:600px){.fx-obits{grid-template-columns:1fr 1fr;gap:18px 14px}.fx-obit h3{font-size:1.08rem;margin-top:12px}.fx-portrait span{font-size:2.4rem}.fx-portrait.lg span{font-size:4.2rem}.fx-sample{top:8px;left:8px;font-size:.6rem;padding:4px 7px}.fx-2,.fx-opts,.fx-prices,.fx-prices.n3,.fx-prices.n2{grid-template-columns:1fr}.fx-event{grid-template-columns:70px 1fr}.fx-event .btn{grid-column:2;justify-self:start}.fx-xplan{margin-left:0;display:flex}.fx-hero-acts .btn{width:100%}}
@media (prefers-reduced-motion:reduce){.fx *{animation:none!important;transition:none!important}.fx-candle.lit .fx-flame{opacity:1}}
@media print{.site-header,.footer,.mbar,.dswitch,.fx-noprint,.drawer{display:none!important}.fx-price{break-inside:avoid}}
`;
