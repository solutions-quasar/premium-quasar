// Light motion-graphics illustrations that replace the stock photos of the visual sections (renderVisualSection).
// Each scene is pure HTML + CSS (classes mo-*), lasts 3 seconds and replays every time it comes back into view
// (/industry-motion.js adds im-play / im-on on [data-mo]). Without JS or with reduced motion, the final frame is shown.
// Mock-ups show the client's future site ("Your firm"), never numbers or results we can't prove.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const I = {
  cursor: '<svg viewBox="0 0 24 24"><path d="M4 2.5v17.2l4.6-4.3 3 6.6 3-1.4-3-6.4h6.3z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
  person: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8.5" r="4.2"/><path d="M3.5 21.5c.8-4.6 4.2-7 8.5-7s7.7 2.4 8.5 7z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.2" y2="16.2"/></svg>',
  sync: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><polyline points="21 3 21 8 16 8"/><polyline points="3 21 3 16 8 16"/></svg>',
  scale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><line x1="7" y1="21" x2="17" y2="21"/><line x1="4" y1="7" x2="20" y2="7"/><path d="M4 7l-3 6a3 3 0 0 0 6 0z"/><path d="M20 7l-3 6a3 3 0 0 0 6 0z"/></svg>'
};

const T = {
  en: {
    firm: 'Your firm', firmB: 'Votre cabinet', url: 'yourfirm.com', book: 'Book a consultation', bookB: 'Prendre rendez-vous', send: 'Send request',
    heroA: 'Trusted legal counsel', heroB: 'Conseil juridique de confiance', togA: 'EN', togB: 'FR',
    practice: 'Corporate law', request: 'Consultation request', matter: 'Matter · Corporate', toast: 'New consultation request', ga: 'GA4 · request tracked',
    team: 'Our attorneys', roles: ['Partner', 'Associate', 'Counsel'], bar: 'Bar admitted', langs: 'EN · FR', focus: ['Corporate', 'Litigation', 'Family'], profile: 'View profile',
    home: 'Home', areas: ['Corporate law', 'Family law', 'Real estate', 'Employment'], slugs: ['/corporate-law', '/family-law', '/real-estate', '/employment'], query: 'family lawyer near me',
    seoTitle: 'Launch SEO', seoChecks: ['Lean, fast code', 'XML sitemap', 'hreflang EN / FR', 'Structured data'], gsc: 'Search Console', indexed: 'Page indexed',
    cal: 'Consultations', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], received: 'Request received', slot: 'Thu · 2:00 PM', emailed: 'Confirmation sent by email', gcal: 'Calendar synced',
    incoming: 'Incoming call', intake: 'Intake summary', adminOnly: 'Administrative intake only', fields: [['Name', ''], ['Phone', ''], ['Language', 'French'], ['Matter', 'Family law']], sentTeam: 'Sent to your team',
    privacy: ['TLS · HSTS', 'Security headers', 'Cookie consent']
  },
  fr: {
    firm: 'Votre cabinet', firmB: 'Your firm', url: 'votrecabinet.ca', book: 'Prendre rendez-vous', bookB: 'Book a consultation', send: 'Envoyer',
    heroA: 'Conseil juridique de confiance', heroB: 'Trusted legal counsel', togA: 'FR', togB: 'EN',
    practice: 'Droit des affaires', request: 'Demande de consultation', matter: 'Dossier · Affaires', toast: 'Nouvelle demande de consultation', ga: 'GA4 · demande mesurée',
    team: 'Nos avocats', roles: ['Associée', 'Avocat', 'Conseillère'], bar: 'Membre du Barreau', langs: 'FR · EN', focus: ['Affaires', 'Litige', 'Famille'], profile: 'Voir le profil',
    home: 'Accueil', areas: ['Droit des affaires', 'Droit de la famille', 'Immobilier', 'Droit du travail'], slugs: ['/droit-affaires', '/droit-famille', '/immobilier', '/droit-travail'], query: 'avocat droit de la famille',
    seoTitle: 'SEO de lancement', seoChecks: ['Code léger et rapide', 'Sitemap XML', 'hreflang FR / EN', 'Données structurées'], gsc: 'Search Console', indexed: 'Page indexée',
    cal: 'Consultations', days: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'], received: 'Demande reçue', slot: 'Jeu · 14 h 00', emailed: 'Confirmation envoyée par courriel', gcal: 'Agenda synchronisé',
    incoming: 'Appel entrant', intake: 'Résumé de l’appel', adminOnly: 'Accueil administratif seulement', fields: [['Nom', ''], ['Téléphone', ''], ['Langue', 'Français'], ['Dossier', 'Droit de la famille']], sentTeam: 'Envoyé à votre équipe',
    privacy: ['TLS · HSTS', 'En-têtes de sécurité', 'Consentement cookies']
  }
};

// Positioned block: style="left:..;top:..;--t:delay"
const at = (pos, t) => `style="${pos}${t !== undefined ? `;--t:${t}` : ''}"`;
const winBar = (url, extra = '') => `<div class="mo-wbar"><i></i><i></i><i></i><span class="mo-url">${esc(url)}</span>${extra}</div>`;
const line = (w, t, cls = '') => `<span class="mo-l a-grow ${cls}" style="width:${w}%;--t:${t}"></span>`;
const cursor = (t, cx, cy, extra = '') => `<span class="mo-cur" style="--t:${t};--cx:${cx}em;--cy:${cy}em;${extra}">${I.cursor}</span>`;

const SCENES = {
  // Credibility + mobile + bilingual: the site builds itself and the phone version slides in, strictly in the page language
  why: (s) => `
    <div class="mo-win a-up" ${at('left:5%;top:11%;width:66%;height:76%', 0)}>
      ${winBar(s.url, `<span class="mo-tog"><b>${s.togA}</b><b>${s.togB}</b><em class="mo-knob-on"></em></span>`)}
      <div class="mo-hero a-fade" style="--t:.25">
        <span class="mo-brand"><span class="mo-ico">${I.scale}</span>${esc(s.firm)}</span>
        <span class="mo-h a-fade" style="--t:.45">${esc(s.heroA)}</span>
        ${line(62, .7)}
        <span class="mo-btn a-pop" style="--t:1.15">${esc(s.book)}</span>
      </div>
      <div class="mo-cols">${[.95, 1.05, 1.15].map(t => `<span class="mo-mini a-up" style="--t:${t}"><span class="mo-l g" style="width:35%"></span><span class="mo-l" style="width:90%"></span><span class="mo-l" style="width:70%"></span></span>`).join('')}</div>
    </div>
    <div class="mo-phone a-left" ${at('right:5%;top:21%;width:23%;height:70%', 1.4)}>
      <div class="mo-ps">
        <span class="mo-brand sm"><span class="mo-ico">${I.scale}</span></span>
        <div class="mo-hero sm"><span class="mo-h">${esc(s.heroA)}</span><span class="mo-btn">${esc(s.book)}</span></div>
        <span class="mo-l" style="width:90%"></span><span class="mo-l" style="width:70%"></span><span class="mo-l" style="width:80%"></span>
      </div>
    </div>`,

  // Conversion: a visitor clicks "Book a consultation", the short intake form fills, the firm is notified, GA4 counts it
  conversion: (s) => `
    <div class="mo-win a-up" ${at('left:5%;top:16%;width:62%;height:72%', 0)}>
      ${winBar(s.url + s.slugs[0])}
      <div class="mo-wb">
        <span class="mo-tag">${esc(s.practice)}</span>
        ${line(80, .3, 'big')}${line(92, .45)}${line(74, .55)}${line(84, .65)}
        <span class="mo-btn mo-target a-pop" style="--t:.8">${esc(s.book)}<i class="mo-rip" style="--t:1.4"></i>${cursor(.5, 7, 4.5, 'left:62%;top:58%;--tc:1.3')}</span>
        ${line(66, .75)}${line(50, .8)}
      </div>
    </div>
    <div class="mo-card mo-form a-left" ${at('right:5%;top:30%;width:44%', 1.6)}>
      <span class="mo-ct">${esc(s.request)}</span>
      ${[1.9, 2.02, 2.14].map(t => `<span class="mo-field"><span class="mo-l a-grow" style="width:${t === 2.14 ? 48 : 70}%;--t:${t}"></span></span>`).join('')}
      <span class="mo-chip g a-pop" style="--t:2.25">${esc(s.matter)}</span>
      <span class="mo-btn sm">${esc(s.send)}</span>
    </div>
    <div class="mo-toast a-pop" ${at('right:5%;top:7%', 2.5)}><span class="mo-bell a-live" style="--t:3">${I.bell}</span>${esc(s.toast)}</div>
    <span class="mo-chip mo-ga a-pop" ${at('left:7%;bottom:5%', 2.75)}>${esc(s.ga)}</span>`,

  // Attorneys: three structured profiles appear, credentials pop in, one profile comes forward
  team: (s) => `
    <span class="mo-tag a-fade" ${at('left:6%;top:8%', 0)}>${esc(s.team)}</span>
    ${s.roles.map((role, n) => `
    <div class="a-up" ${at(`left:${5 + n * 31}%;top:17%;width:28%;height:70%`, .15 + n * .2)}>
      <div class="mo-card mo-pro${n === 1 ? ' a-lift' : ''}" style="--t:2.25">
        <span class="mo-av a-pop" style="--t:${.45 + n * .2}">${I.person}</span>
        <span class="mo-l big" style="width:78%"></span>
        <span class="mo-role">${esc(role)}</span>
        <span class="mo-chip ok a-pop" style="--t:${1.2 + n * .12}">${I.check}${esc(s.bar)}</span>
        <span class="mo-chip a-pop" style="--t:${1.4 + n * .12}">${esc(s.langs)}</span>
        <span class="mo-chip g a-pop" style="--t:${1.6 + n * .12}">${esc(s.focus[n])}</span>
        <span class="mo-link">${esc(s.profile)} →</span>
      </div>
    </div>`).join('')}`,

  // Practice areas: Home branches into one page per practice area; a real search lands on the matching page
  practice: (s) => `
    <div class="mo-row" ${at('top:7%;left:0;right:0')}><span class="mo-node root a-pop" style="--t:0">${I.scale}${esc(s.home)}</span></div>
    <svg class="mo-links" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true">
      ${[64, 158, 252, 346].map((x, n) => `<path class="a-draw" pathLength="1" style="--t:${.35 + n * .08}" d="M200 52 V82 H${x} V118"/>`).join('')}
    </svg>
    ${s.areas.map((a, n) => `
    <div class="a-pop" ${at(`left:${5.5 + n * 23.5}%;top:40%;width:21%`, .85 + n * .14)}>
      <div class="mo-card mo-page${n === 1 ? ' a-hl' : ''}" style="--t:2.5">
        <span class="mo-pt">${esc(a)}</span>
        <span class="mo-l" style="width:90%"></span><span class="mo-l" style="width:65%"></span>
        <span class="mo-slug">${esc(s.slugs[n])}</span>
        ${n === 1 ? `<span class="mo-badge a-pop" style="--t:2.6">${I.check}</span>` : ''}
      </div>
    </div>`).join('')}
    <div class="mo-row" ${at('bottom:9%;left:0;right:0')}>
      <span class="mo-search a-up" style="--t:1.65">${I.search}<span class="mo-type" style="--t:1.9">${esc(s.query)}</span><i class="mo-caret"></i></span>
    </div>`,

  // Technical SEO: a clean page structure, the launch checklist ticks itself, Search Console confirms indexing
  seo: (s) => `
    <div class="mo-win a-up" ${at('left:5%;top:11%;width:51%;height:78%', 0)}>
      ${winBar(s.url)}
      <div class="mo-wb mo-code">
        ${[['&lt;title&gt;', 70, ''], ['&lt;h1&gt;', 80, 'big'], ['&lt;p&gt;', 90, ''], ['&lt;h2&gt;', 66, ''], ['&lt;p&gt;', 84, ''], ['&lt;h2&gt;', 72, ''], ['&lt;h3&gt;', 58, ''], ['&lt;img alt&gt;', 50, ''], ['hreflang', 70, ''], ['JSON-LD', 62, '']].map(([tag, w, c], n) => `<span class="mo-crow a-up" style="--t:${.25 + n * .09}"><b>${tag}</b><span class="mo-l ${c}" style="width:${w}%"></span></span>`).join('')}
      </div>
    </div>
    <div class="mo-card mo-list a-left" ${at('right:5%;top:11%;width:37%', .6)}>
      <span class="mo-ct">${esc(s.seoTitle)}</span>
      ${s.seoChecks.map((c, n) => `<span class="mo-li"><span class="mo-tick a-pop" style="--t:${1.15 + n * .25}">${I.check}</span>${esc(c)}</span>`).join('')}
    </div>
    <div class="mo-card mo-gsc a-up" ${at('right:5%;bottom:11%;width:37%', 2.3)}>
      <span class="mo-g">G</span><span class="mo-gt">${esc(s.gsc)}</span>
      <span class="mo-ok a-pop" style="--t:2.6"><span class="a-live" style="--t:3.1">${I.check}</span>${esc(s.indexed)}</span>
    </div>`,

  // Booking: only the slots the firm opens are offered, the visitor picks one, the request is confirmed
  booking: (s) => {
    const open = [1, 4, 7, 8, 12];
    const times = ['9:00', '10:30', '11:00', '13:30', '14:00', '15:30', '9:30', '11:30', '14:00', '16:00', '10:00', '13:00', '15:00', '9:00', '16:30'];
    const cells = times.map((tm, n) => {
      const on = open.includes(n), pick = n === 8; // Thu 14:00, the slot named in the confirmation
      return `<span class="mo-slot${on ? ' on a-pop' : ''}${pick ? ' mo-target a-pick' : ''}" style="--t:${on ? .55 + open.indexOf(n) * .12 : 0}">${tm}${pick ? `<i class="mo-rip" style="--t:2.05"></i>${cursor(1.15, 6, 5, 'left:55%;top:55%;--tc:1.95')}` : ''}</span>`;
    }).join('');
    return `
    <div class="mo-card mo-cal a-up" ${at('left:5%;top:10%;width:57%;height:80%', 0)}>
      <span class="mo-ct">${esc(s.cal)}</span>
      <div class="mo-days">${s.days.map(d => `<b>${d}</b>`).join('')}</div>
      <div class="mo-grid">${cells}</div>
    </div>
    <span class="mo-chip g a-pop" ${at('right:5%;top:12%', .3)}>${I.sync}${esc(s.gcal)}</span>
    <div class="mo-card mo-conf a-left" ${at('right:5%;top:32%;width:34%', 2.3)}>
      <span class="mo-ok"><span class="a-live" style="--t:3">${I.check}</span>${esc(s.received)}</span>
      <span class="mo-when">${esc(s.slot)}</span>
      <span class="mo-l" style="width:88%"></span>
      <span class="mo-small">${esc(s.emailed)}</span>
    </div>`;
  },

  // AI receptionist: a call comes in while attorneys are busy, the intake summary fills, it goes to the team
  ai: (s) => `
    <div class="mo-card mo-callc a-up" ${at('left:5%;top:14%;width:36%;height:72%', 0)}>
      <span class="mo-ring a-pop" style="--t:.25">${I.phone}</span>
      <span class="mo-ct">${esc(s.incoming)}</span>
      <span class="mo-small">${esc(s.firm)}</span>
      <span class="mo-wave a-fade" style="--t:.9">${'<i></i>'.repeat(9)}</span>
    </div>
    <div class="mo-card mo-intake a-left" ${at('right:5%;top:10%;width:51%', .5)}>
      <span class="mo-ct">${esc(s.intake)}</span>
      <span class="mo-chip g">${esc(s.adminOnly)}</span>
      ${s.fields.map(([k, v], n) => `<span class="mo-kv a-up" style="--t:${1.1 + n * .25}"><b>${esc(k)}</b>${v ? `<span>${esc(v)}</span>` : `<span class="mo-l" style="width:${n ? 58 : 70}%"></span>`}</span>`).join('')}
      <span class="mo-ok a-pop" style="--t:2.5"><span class="a-live" style="--t:3">${I.check}</span>${esc(s.sentTeam)}</span>
    </div>`,

  // Privacy: the connection locks to HTTPS, the shield draws itself, each safeguard pops in
  privacy: (s) => `
    <div class="mo-row" ${at('top:9%;left:0;right:0')}>
      <span class="mo-addr a-up" style="--t:0">
        <span class="mo-lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path class="a-out" style="--t:.7" d="M8 11V7a4 4 0 0 1 7.6-1.8"/><path class="a-fade" style="--t:.75" d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span>
        <b class="a-secure" style="--t:.8">https://</b>${esc(s.url)}
      </span>
    </div>
    <div class="mo-row" ${at('top:27%;left:0;right:0;height:48%')}>
      <svg class="mo-shield a-glow" style="--t:3" viewBox="0 0 100 110" aria-hidden="true">
        <path class="mo-sh-fill a-fade" style="--t:1.55" d="M50 6 L88 20 V52 C88 78 70 96 50 104 C30 96 12 78 12 52 V20 Z"/>
        <path class="mo-sh-line a-draw" pathLength="1" style="--t:.85;--d:.8s" d="M50 6 L88 20 V52 C88 78 70 96 50 104 C30 96 12 78 12 52 V20 Z"/>
        <path class="mo-sh-check a-draw" pathLength="1" style="--t:1.8;--d:.35s" d="M33 55 L45 67 L68 42"/>
      </svg>
    </div>
    <span class="mo-chip ok a-pop" ${at('left:6%;top:46%', 2.05)}>${I.check}${esc(s.privacy[0])}</span>
    <span class="mo-chip ok a-pop" ${at('right:6%;top:46%', 2.25)}>${I.check}${esc(s.privacy[1])}</span>
    <div class="mo-row" ${at('bottom:8%;left:0;right:0')}><span class="mo-chip ok a-pop" style="--t:2.45">${I.check}${esc(s.privacy[2])}</span></div>`
};

const OVERRIDES = {
  realtors: {
    en: {
      firm: 'Your brokerage brand', url: 'yourname.ca', book: 'Book a valuation',
      heroA: 'Buy & sell with confidence',
      home: 'Home', areas: ['Sell a home', 'Buy a home', 'Listings', 'Valuation'], slugs: ['/sell', '/buy', '/listings', '/valuation'], query: 'top realtor near me',
      cal: 'Consultations', received: 'Inquiry received', slot: 'Thu · 2:00 PM', emailed: 'Confirmation sent by email',
      intake: 'Lead summary', adminOnly: '24/7 buyer & seller intake', fields: [['Name', ''], ['Phone', ''], ['Language', 'English'], ['Goal', 'Selling a home']]
    },
    fr: {
      firm: 'Votre marque immobilière', url: 'votrenom.ca', book: 'Demander une évaluation',
      heroA: 'Vendez et achetez en confiance',
      home: 'Accueil', areas: ['Vendre', 'Acheter', 'Propriétés', 'Évaluation'], slugs: ['/vendre', '/acheter', '/proprietes', '/evaluation'], query: 'courtier immobilier près de moi',
      cal: 'Rendez-vous', received: 'Demande reçue', slot: 'Jeu · 14 h 00', emailed: 'Confirmation envoyée par courriel',
      intake: 'Résumé du prospect', adminOnly: 'Qualification 24h/24', fields: [['Nom', ''], ['Téléphone', ''], ['Langue', 'Français'], ['Projet', 'Vente de propriété']]
    }
  },
  dentists: {
    en: {
      firm: 'Your dental clinic', url: 'yourclinic.ca', book: 'Book appointment',
      heroA: 'Gentle care. Modern dentistry.',
      home: 'Home', areas: ['Implants', 'Orthodontics', 'Whitening', 'Emergencies'], slugs: ['/implants', '/orthodontics', '/whitening', '/emergency'], query: 'dentist accepting new patients',
      cal: 'Appointments', received: 'Request received', slot: 'Thu · 2:00 PM', emailed: 'Confirmation sent by email',
      intake: 'Patient intake', adminOnly: 'Administrative only · No diagnosis', fields: [['Name', ''], ['Phone', ''], ['Language', 'English'], ['Visit', 'New patient exam']]
    },
    fr: {
      firm: 'Votre clinique dentaire', url: 'votreclinique.ca', book: 'Prendre rendez-vous',
      heroA: 'Des soins doux et modernes',
      home: 'Accueil', areas: ['Implants', 'Orthodontie', 'Blanchiment', 'Urgences'], slugs: ['/implants', '/orthodontie', '/blanchiment', '/urgences'], query: 'clinique dentaire nouveaux patients',
      cal: 'Rendez-vous', received: 'Demande reçue', slot: 'Jeu · 14 h 00', emailed: 'Confirmation envoyée par courriel',
      intake: 'Résumé administratif', adminOnly: 'Administratif · Aucun diagnostic', fields: [['Nom', ''], ['Téléphone', ''], ['Langue', 'Français'], ['Motif', 'Examen nouveau patient']]
    }
  },
  medspas: {
    en: {
      firm: 'Your medspa clinic', url: 'yourmedspa.ca', book: 'Book consultation',
      heroA: 'Refined aesthetic treatments',
      home: 'Home', areas: ['Injectables', 'Laser care', 'Facials', 'Skin renewal'], slugs: ['/injectables', '/laser', '/facials', '/rejuvenation'], query: 'medspa laser facial consultation',
      cal: 'Consultations', received: 'Request received', slot: 'Thu · 2:00 PM', emailed: 'Confirmation sent by email',
      intake: 'Client intake', adminOnly: 'Administrative only · No medical advice', fields: [['Name', ''], ['Phone', ''], ['Language', 'English'], ['Interest', 'Laser consultation']]
    },
    fr: {
      firm: 'Votre clinique esthétique', url: 'votreclinique.ca', book: 'Réserver un soin',
      heroA: 'Soins médico-esthétiques sur mesure',
      home: 'Accueil', areas: ['Injections', 'Laser', 'Visage', 'Rajeunissement'], slugs: ['/injections', '/laser', '/visage', '/rajeunissement'], query: 'clinique médico-esthétique laser',
      cal: 'Consultations', received: 'Demande reçue', slot: 'Jeu · 14 h 00', emailed: 'Confirmation envoyée par courriel',
      intake: 'Résumé client', adminOnly: 'Administratif · Aucun avis médical', fields: [['Nom', ''], ['Téléphone', ''], ['Langue', 'Français'], ['Soin', 'Consultation laser']]
    }
  },
  accountants: {
    en: {
      firm: 'Your CPA firm', url: 'yourcpa.ca', book: 'Book consultation',
      heroA: 'Clear accounting for businesses',
      home: 'Home', areas: ['Corporate tax', 'Bookkeeping', 'Payroll', 'Advisory'], slugs: ['/corporate-tax', '/bookkeeping', '/payroll', '/advisory'], query: 'cpa corporate tax accountant',
      cal: 'Consultations', received: 'Request received', slot: 'Thu · 2:00 PM', emailed: 'Confirmation sent by email',
      intake: 'Client intake', adminOnly: 'Administrative only · No tax advice', fields: [['Name', ''], ['Phone', ''], ['Language', 'English'], ['Need', 'Corporate tax']]
    },
    fr: {
      firm: 'Votre cabinet CPA', url: 'votrecpa.ca', book: 'Demander une rencontre',
      heroA: 'Fiscalité et comptabilité rigoureuses',
      home: 'Accueil', areas: ['Impôt sociétés', 'Tenue de livres', 'Paie', 'Conseil'], slugs: ['/impot-societes', '/tenue-livres', '/paie', '/conseil'], query: 'cabinet comptable cpa pme',
      cal: 'Rendez-vous', received: 'Demande reçue', slot: 'Jeu · 14 h 00', emailed: 'Confirmation envoyée par courriel',
      intake: 'Résumé administratif', adminOnly: 'Administratif · Aucun avis fiscal', fields: [['Nom', ''], ['Téléphone', ''], ['Langue', 'Français'], ['Besoin', 'Fiscalité PME']]
    }
  },
  contractors: {
    en: {
      firm: 'Your contracting co.', url: 'yourbuilds.ca', book: 'Request estimate',
      heroA: 'Quality renovations built right',
      home: 'Home', areas: ['Kitchens', 'Bathrooms', 'Additions', 'Commercial'], slugs: ['/kitchens', '/bathrooms', '/additions', '/commercial'], query: 'kitchen remodeling contractor',
      cal: 'Estimates', received: 'Quote request received', slot: 'Thu · 2:00 PM', emailed: 'Confirmation sent by email',
      intake: 'Project summary', adminOnly: '24/7 on-site call answering', fields: [['Name', ''], ['Phone', ''], ['Language', 'English'], ['Project', 'Kitchen remodel']]
    },
    fr: {
      firm: 'Votre entreprise', url: 'vosrenovations.ca', book: 'Demander une soumission',
      heroA: 'Rénovations durables et soignées',
      home: 'Accueil', areas: ['Cuisines', 'Salles de bain', 'Agrandissement', 'Commercial'], slugs: ['/cuisines', '/salles-de-bain', '/agrandissement', '/commercial'], query: 'entrepreneur rénovation cuisine',
      cal: 'Soumissions', received: 'Demande reçue', slot: 'Jeu · 14 h 00', emailed: 'Confirmation envoyée par courriel',
      intake: 'Résumé du projet', adminOnly: 'Réponse 24h/24 sur chantier', fields: [['Nom', ''], ['Téléphone', ''], ['Langue', 'Français'], ['Projet', 'Rénovation cuisine']]
    }
  },
  hvac: {
    en: {
      firm: 'Your HVAC company', url: 'yourhvac.ca', book: 'Request a quote',
      heroA: 'Fast heating & cooling service',
      home: 'Home', areas: ['Heat pumps', 'AC repair', 'Furnaces', 'Maintenance'], slugs: ['/heat-pumps', '/ac-repair', '/furnaces', '/maintenance'], query: 'heat pump installation near me',
      cal: 'Service calls', received: 'Request received', slot: 'Thu · 2:00 PM', emailed: 'Confirmation sent by email',
      intake: 'Service dispatch', adminOnly: '24/7 peak-season intake', fields: [['Name', ''], ['Phone', ''], ['Language', 'English'], ['System', 'Heat pump quote']]
    },
    fr: {
      firm: 'Votre entreprise CVAC', url: 'votrecvac.ca', book: 'Demander une soumission',
      heroA: 'Chauffage et climatisation fiables',
      home: 'Accueil', areas: ['Thermopompes', 'Climatisation', 'Chauffage', 'Entretien'], slugs: ['/thermopompes', '/climatisation', '/chauffage', '/entretien'], query: 'installation thermopompe près de moi',
      cal: 'Interventions', received: 'Demande reçue', slot: 'Jeu · 14 h 00', emailed: 'Confirmation envoyée par courriel',
      intake: 'Fiche d’appel', adminOnly: 'Accueil 24h/24 haute saison', fields: [['Nom', ''], ['Téléphone', ''], ['Langue', 'Français'], ['Appareil', 'Soumission thermopompe']]
    }
  },
  quebec: {
    en: {
      firm: 'Your Quebec business', url: 'yourbusiness.ca', book: 'Book a call',
      heroA: 'Websites & software built to grow',
      home: 'Home', areas: ['Websites', 'Local SEO', 'Custom ERP', 'AI Reception'], slugs: ['/websites', '/local-seo', '/erp', '/ai'], query: 'web agency quebec city',
      cal: 'Consultations', received: 'Request confirmed', slot: 'Thu · 2:00 PM', emailed: 'Confirmation sent by email',
      intake: 'Call summary', adminOnly: '24/7 bilingual AI reception', fields: [['Name', ''], ['Phone', ''], ['Language', 'English'], ['Project', 'Website & SEO']]
    },
    fr: {
      firm: 'Votre entreprise · Québec', url: 'votreentreprise.ca', book: 'Réserver un appel',
      heroA: 'Un site rapide qui attire des clients',
      home: 'Accueil', areas: ['Sites web', 'SEO local', 'Logiciel ERP', 'Accueil IA'], slugs: ['/sites-web', '/seo-quebec', '/erp', '/ia'], query: 'agence web ville de québec',
      cal: 'Rendez-vous', received: 'Demande confirmée', slot: 'Jeu · 14 h 00', emailed: 'Confirmation envoyée par courriel',
      intake: 'Résumé d’appel', adminOnly: 'Accueil IA bilingue 24h/24', fields: [['Nom', ''], ['Téléphone', ''], ['Langue', 'Français'], ['Projet', 'Site web & SEO']]
    }
  }
};

export function renderVisualMotion(scene, lang, vertical = 'law_firms') {
  const base = T[lang] || T.en;
  const ov = OVERRIDES[vertical]?.[lang] || {};
  const s = { ...base, ...ov };
  return `<div class="mo im-scene mo-${scene}" data-mo aria-hidden="true">${SCENES[scene](s)}</div>`;
}

export const VISUAL_MOTION_CSS = `
.mo-host{container-type:inline-size}
.mo{position:relative;aspect-ratio:4/3;overflow:hidden;font-size:clamp(8.5px,2.75cqw,16px);line-height:1.25;color:var(--text-main);background:radial-gradient(120% 90% at 85% 0%,rgba(223,165,58,.15),transparent 55%),radial-gradient(90% 80% at 0% 100%,rgba(223,165,58,.07),transparent 60%),#0d1015}
.mo::before{content:'';position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1px);background-size:1.6em 1.6em;-webkit-mask-image:linear-gradient(to bottom,#000,transparent 85%);mask-image:linear-gradient(to bottom,#000,transparent 85%)}
.mo>*{position:absolute}
.mo svg{display:block}
.mo-row{display:flex;justify-content:center;align-items:center}
.mo-win{display:flex;flex-direction:column;overflow:hidden;background:#14171d;border:1px solid rgba(255,255,255,.1);border-radius:.7em;box-shadow:0 1.2em 3em rgba(0,0,0,.55)}
.mo-wbar{display:flex;align-items:center;gap:.35em;padding:.5em .7em;background:#1a1d24;border-bottom:1px solid rgba(255,255,255,.06);font-size:.7em;color:var(--text-muted)}
.mo-wbar>i{width:.6em;height:.6em;border-radius:50%;background:rgba(255,255,255,.18)}
.mo-url{flex:1;margin-left:.5em;padding:.2em .7em;border-radius:1em;background:rgba(255,255,255,.06);white-space:nowrap;overflow:hidden}
.mo-wb{flex:1;display:flex;flex-direction:column;gap:.5em;padding:.9em}
.mo-l{display:block;flex-shrink:0;height:.45em;border-radius:.3em;background:rgba(255,255,255,.14);transform-origin:left}
.mo-l.big{height:.75em;background:rgba(255,255,255,.72)}
.mo-l.g{background:var(--gold)}
.mo-btn{position:relative;align-self:flex-start;display:inline-flex;align-items:center;justify-content:center;padding:.55em .95em;border-radius:.45em;background:var(--gold);color:#111;font-weight:700;font-size:.78em;white-space:nowrap}
.mo-btn.sm{font-size:.66em;align-self:stretch}
.mo-card{display:flex;flex-direction:column;gap:.45em;padding:.85em;background:#151820;border:1px solid rgba(255,255,255,.1);border-radius:.7em;box-shadow:0 .8em 2em rgba(0,0,0,.45)}
.mo-ct{font-weight:700;font-size:.82em;color:var(--text-main)}
.mo-tag,.mo-role,.mo-slug,.mo-small{font-size:.66em;color:var(--text-muted)}
.mo-tag{text-transform:uppercase;letter-spacing:.08em;color:var(--gold-light)}
.mo-chip{align-self:flex-start;display:inline-flex;align-items:center;gap:.35em;padding:.3em .65em;border-radius:2em;font-size:.66em;white-space:nowrap;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.13);color:var(--text-main)}
.mo-chip svg{width:1.05em;height:1.05em}
.mo-chip.g{color:var(--gold-light);border-color:var(--border-gold);background:rgba(223,165,58,.08)}
.mo-chip.ok{color:#7ee0a1;border-color:rgba(46,160,90,.45);background:rgba(46,160,90,.12)}
.mo-ok{align-self:flex-start;display:inline-flex;align-items:center;gap:.4em;padding:.4em .8em;border-radius:2em;font-weight:600;font-size:.74em;white-space:nowrap;color:#7ee0a1;background:rgba(46,160,90,.14);border:1px solid rgba(46,160,90,.45)}
.mo-ok svg{width:1.1em;height:1.1em}
.mo-ok>span{display:inline-flex;border-radius:50%}
.mo-cur{position:absolute;z-index:5;width:1.5em;height:1.5em;filter:drop-shadow(0 .2em .3em rgba(0,0,0,.6))}
.mo-cur svg{width:100%;height:100%}
.mo-rip{position:absolute;left:62%;top:58%;width:2.6em;height:2.6em;margin:-1.3em 0 0 -1.3em;border-radius:50%;border:2px solid #fff;opacity:0;pointer-events:none}
.mo-slot .mo-rip{left:55%;top:55%}
.mo-brand{display:flex;align-items:center;gap:.4em;font-weight:700;font-size:.72em;color:var(--gold-light)}
.mo-ico{display:inline-grid;place-items:center;width:1.6em;height:1.6em;border-radius:.4em;background:rgba(223,165,58,.15);color:var(--gold)}
.mo-ico svg{width:1.1em;height:1.1em}
.mo-hero{display:flex;flex-direction:column;gap:.6em;padding:1em;background:linear-gradient(135deg,#1d2028,#12141a);border-bottom:1px solid var(--border-gold)}
.mo-hero.sm{padding:.55em;gap:.45em;border-radius:.45em;border:1px solid var(--border-gold)}
.mo-hero.sm .mo-btn{font-size:.5em;align-self:stretch;padding:.5em}
.mo-h{font-weight:700;font-size:1.05em;line-height:1.15;color:#fff}
.mo-hero.sm .mo-h{font-size:.62em}
.mo-swap{display:grid}
.mo-swap>*{grid-area:1/1}
.mo-swap>:first-child{opacity:0}
.mo-cols{display:grid;grid-template-columns:repeat(3,1fr);gap:.6em;padding:.8em}
.mo-mini{display:flex;flex-direction:column;gap:.4em;padding:.6em;border-radius:.5em;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07)}
.mo-tog{position:relative;display:inline-grid;grid-template-columns:1fr 1fr;border-radius:2em;background:rgba(255,255,255,.06);font-weight:700;color:var(--gold-light)}
.mo-tog b{position:relative;z-index:1;padding:.15em .55em;text-align:center}
.mo-tog em{position:absolute;top:0;bottom:0;left:0;width:50%;border-radius:2em;border:1px solid var(--gold);background:rgba(223,165,58,.2);transform:translateX(0)}
.mo-phone{padding:.35em;border-radius:1.3em;background:#050608;border:1px solid rgba(255,255,255,.14);box-shadow:0 1.2em 3em rgba(0,0,0,.6),0 0 0 1px rgba(223,165,58,.15)}
.mo-ps{height:100%;display:flex;flex-direction:column;gap:.45em;padding:.6em .5em;border-radius:1em;background:#14171d;overflow:hidden}
.mo-toast{display:flex;align-items:center;gap:.5em;padding:.6em .85em;border-radius:.6em;font-size:.72em;font-weight:600;white-space:nowrap;background:#1b1f27;border:1px solid var(--border-gold);box-shadow:0 .8em 2em rgba(0,0,0,.5)}
.mo-bell{display:inline-grid;place-items:center;width:1.7em;height:1.7em;border-radius:50%;background:var(--gold);color:#111}
.mo-bell svg{width:1em;height:1em}
.mo-field{display:flex;align-items:center;height:1.6em;padding:0 .5em;border-radius:.35em;border:1px solid rgba(255,255,255,.13)}
.mo-pro{height:100%;align-items:flex-start}
.mo-av{display:grid;place-items:center;width:2.8em;height:2.8em;border-radius:50%;background:linear-gradient(135deg,#2a2e38,#1a1d24);border:1px solid var(--border-gold);color:rgba(240,196,104,.75)}
.mo-av svg{width:1.7em;height:1.7em}
.mo-link{margin-top:auto;font-size:.64em;font-weight:600;color:var(--gold)}
.mo-pro.a-lift,.mo-page.a-hl{border-color:var(--gold);box-shadow:0 0 0 1px var(--gold),0 1em 2.4em rgba(0,0,0,.55),0 0 1.6em rgba(223,165,58,.3)}
.mo-pro.a-lift{transform:translateY(-.6em)}
.mo-node{display:inline-flex;align-items:center;gap:.4em;padding:.5em 1em;border-radius:.6em;font-weight:700;font-size:.8em;background:var(--gold);color:#111}
.mo-node svg{width:1.2em;height:1.2em}
.mo-links{inset:0;width:100%;height:100%;overflow:visible}
.mo-links path{fill:none;stroke:var(--border-gold);stroke-width:1.4;stroke-dasharray:1}
.mo-page{position:relative;gap:.4em;padding:.7em}
.mo-pt{font-weight:700;font-size:.68em;line-height:1.2;min-height:2.4em;color:var(--text-main)}
.mo-slug{font-size:.56em;color:#7ee0a1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mo-badge{position:absolute;top:-.6em;right:-.6em;display:grid;place-items:center;width:1.6em;height:1.6em;border-radius:50%;background:#2ea05a;color:#fff}
.mo-badge svg{width:.95em;height:.95em}
.mo-search{display:inline-flex;align-items:center;gap:.5em;height:2.4em;padding:0 1.1em;border-radius:2em;background:#fff;color:#222;font-size:.8em;white-space:nowrap;box-shadow:0 .8em 2em rgba(0,0,0,.45)}
.mo-search svg{width:1.1em;height:1.1em;color:#666}
.mo-type{display:inline-block;overflow:hidden;white-space:nowrap;max-width:30ch}
.mo-caret{width:1.5px;height:1.1em;background:#222}
.mo-code{gap:.55em}
.mo-crow{display:flex;align-items:center;gap:.6em}
.mo-crow b{flex:0 0 4.6em;font:600 .62em/1 ui-monospace,Consolas,monospace;color:var(--gold-light)}
.mo-crow .mo-l{flex:0 1 auto}
.mo-list{gap:.6em}
.mo-li{display:flex;align-items:center;gap:.55em;font-size:.7em;color:var(--text-main)}
.mo-tick{display:grid;place-items:center;flex-shrink:0;width:1.6em;height:1.6em;border-radius:50%;background:#2ea05a;color:#fff}
.mo-tick svg{width:.9em;height:.9em}
.mo-gsc{display:grid;grid-template-columns:auto 1fr;align-items:center;column-gap:.6em;row-gap:.5em}
.mo-gsc .mo-ok{grid-column:1/-1}
.mo-g{display:grid;place-items:center;width:1.9em;height:1.9em;border-radius:50%;background:#fff;color:#4285f4;font-weight:800;font-size:.85em}
.mo-gt{font-weight:600;font-size:.74em}
.mo-days,.mo-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:.45em}
.mo-days b{font-size:.62em;font-weight:600;text-align:center;color:var(--text-muted)}
.mo-grid{flex:1;grid-auto-rows:1fr}
.mo-slot{position:relative;display:grid;place-items:center;border-radius:.45em;font-size:.62em;color:rgba(255,255,255,.22);border:1px dashed rgba(255,255,255,.1)}
.mo-slot.on{color:var(--gold-light);border:1px solid var(--border-gold);background:rgba(223,165,58,.07)}
.mo-slot.a-pick{background:var(--gold);color:#111;font-weight:700;border-color:var(--gold)}
.mo-when{font-weight:700;font-size:.86em}
.mo-callc{align-items:center;justify-content:center;text-align:center;gap:.5em}
.mo-ring{position:relative;display:grid;place-items:center;width:3.4em;height:3.4em;margin-bottom:.4em;border-radius:50%;background:#2ea05a;color:#fff}
.mo-ring svg{width:1.4em;height:1.4em}
.mo-ring::before,.mo-ring::after{content:'';position:absolute;inset:0;border-radius:50%;border:2px solid #2ea05a;opacity:0}
.mo-wave{display:flex;align-items:center;gap:.22em;height:2.2em;margin-top:.5em}
.mo-wave i{width:.28em;height:100%;border-radius:.2em;background:var(--gold);transform:scaleY(.35)}
.mo-wave i:nth-child(odd){transform:scaleY(.6)}
.mo-intake{gap:.55em}
.mo-kv{display:flex;align-items:center;gap:.6em;padding:.45em .6em;border-radius:.4em;background:rgba(255,255,255,.04);font-size:.7em}
.mo-kv b{flex:0 0 5.4em;font-weight:600;color:var(--text-muted)}
.mo-kv span{color:var(--text-main)}
.mo-kv .mo-l{height:.6em}
.mo-addr{display:inline-flex;align-items:center;gap:.45em;padding:.6em 1.1em;border-radius:2em;font-size:.8em;white-space:nowrap;color:var(--text-main);background:#1a1d24;border:1px solid rgba(255,255,255,.12);box-shadow:0 .8em 2em rgba(0,0,0,.45)}
.mo-addr b{font-weight:600;color:#7ee0a1}
.mo-lock{display:inline-flex;color:#7ee0a1}
.mo-lock svg{width:1.15em;height:1.15em}
.mo-lock path:first-of-type{opacity:0}
.mo-shield{height:100%;width:auto;overflow:visible;border-radius:40%}
.mo-sh-fill{fill:rgba(223,165,58,.1)}
.mo-sh-line{fill:none;stroke:var(--gold);stroke-width:3;stroke-linejoin:round;stroke-dasharray:1}
.mo-sh-check{fill:none;stroke:var(--gold-light);stroke-width:6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1}

@keyframes mo-up{from{opacity:0;transform:translateY(1em)}}
@keyframes mo-left{from{opacity:0;transform:translateX(2em)}}
@keyframes mo-pop{0%{opacity:0;transform:scale(.6)}60%{opacity:1;transform:scale(1.06)}100%{opacity:1;transform:scale(1)}}
@keyframes mo-fade{from{opacity:0}to{opacity:1}}
@keyframes mo-out{from{opacity:1}to{opacity:0}}
@keyframes mo-grow{from{transform:scaleX(0)}}
@keyframes mo-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes mo-knob{from{transform:none}}
@keyframes mo-type{from{max-width:0}}
@keyframes mo-blink{50%{opacity:0}}
@keyframes mo-cur{0%{opacity:0;transform:translate(var(--cx),var(--cy))}20%{opacity:1}80%,100%{opacity:1;transform:none}}
@keyframes mo-press{0%,100%{transform:none}50%{transform:scale(.8)}}
@keyframes mo-rip{0%{opacity:0;transform:scale(.2)}1%{opacity:.9;transform:scale(.2)}100%{opacity:0;transform:scale(1.7)}}
@keyframes mo-lift{from{transform:none;border-color:rgba(255,255,255,.1);box-shadow:0 .8em 2em rgba(0,0,0,.45)}}
@keyframes mo-hl{from{border-color:rgba(255,255,255,.1);box-shadow:0 .8em 2em rgba(0,0,0,.45)}}
@keyframes mo-pick{from{background:rgba(223,165,58,.07);color:var(--gold-light);border-color:var(--border-gold)}}
@keyframes mo-secure{from{color:var(--text-muted)}}
@keyframes mo-live{0%,100%{box-shadow:0 0 0 0 rgba(223,165,58,0)}50%{box-shadow:0 0 0 .3em rgba(223,165,58,.22),0 0 1.2em rgba(223,165,58,.35)}}
@keyframes mo-glow{0%,100%{filter:drop-shadow(0 0 0 rgba(223,165,58,0))}50%{filter:drop-shadow(0 0 .8em rgba(223,165,58,.45))}}
@keyframes mo-ringw{0%{transform:scale(1);opacity:.7}100%{transform:scale(1.9);opacity:0}}
@keyframes mo-wave{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}

@media (prefers-reduced-motion:no-preference){
.mo.im-play .a-up{animation:mo-up .6s cubic-bezier(.2,.8,.2,1) calc(var(--t,0)*1s) both}
.mo.im-play .a-left{animation:mo-left .65s cubic-bezier(.2,.8,.2,1) calc(var(--t,0)*1s) both}
.mo.im-play .a-pop{animation:mo-pop .5s cubic-bezier(.2,.8,.2,1) calc(var(--t,0)*1s) both}
.mo.im-play .a-fade{animation:mo-fade .45s ease calc(var(--t,0)*1s) both}
.mo.im-play .a-out{animation:mo-out .3s ease calc(var(--t,0)*1s) both}
.mo.im-play .a-grow{animation:mo-grow .55s cubic-bezier(.2,.8,.2,1) calc(var(--t,0)*1s) both}
.mo.im-play .a-draw{animation:mo-draw var(--d,.5s) ease-in-out calc(var(--t,0)*1s) both}
.mo.im-play .a-knob{animation:mo-knob .35s cubic-bezier(.6,0,.3,1) calc(var(--t,0)*1s) both}
.mo.im-play .a-lift{animation:mo-lift .5s cubic-bezier(.2,.8,.2,1) calc(var(--t,0)*1s) both}
.mo.im-play .a-hl{animation:mo-hl .45s ease calc(var(--t,0)*1s) both}
.mo.im-play .a-pick{animation:mo-pick .3s ease 2s both}
.mo.im-play .a-pop.a-pick{animation:mo-pop .5s cubic-bezier(.2,.8,.2,1) calc(var(--t,0)*1s) both,mo-pick .3s ease 2s both}
.mo.im-play .a-secure{animation:mo-secure .4s ease calc(var(--t,0)*1s) both}
.mo.im-play .mo-type{animation:mo-type .6s steps(16) calc(var(--t,0)*1s) both}
.mo.im-play .mo-caret{animation:mo-blink 1s steps(1) infinite}
.mo.im-play .mo-cur{animation:mo-cur .85s cubic-bezier(.45,0,.2,1) calc(var(--t,0)*1s) both}
.mo.im-play .mo-cur svg{animation:mo-press .25s ease calc(var(--tc,0)*1s) both}
.mo.im-play .mo-rip{animation:mo-rip .55s ease-out calc(var(--t,0)*1s) both}
.mo.im-play .a-live{animation:mo-live 2.4s ease-in-out calc(var(--t,3)*1s) infinite}
.mo.im-play .a-glow{animation:mo-glow 2.8s ease-in-out calc(var(--t,3)*1s) infinite}
.mo.im-play .mo-ring::before{animation:mo-ringw 1.6s ease-out infinite}
.mo.im-play .mo-ring::after{animation:mo-ringw 1.6s .8s ease-out infinite}
.mo.im-play .mo-wave i{animation:mo-wave .9s ease-in-out infinite}
.mo.im-play .mo-wave i:nth-child(2n){animation-delay:.15s}
.mo.im-play .mo-wave i:nth-child(3n){animation-delay:.3s}
.mo.im-play .mo-wave i:nth-child(4n){animation-delay:.45s}
.im-js .mo:not(.im-play) .a-grow{transform:scaleX(0)}
}
.im-js .mo:not(.im-play) :is(.a-up,.a-left,.a-pop,.a-fade,.mo-cur){opacity:0}
.im-js .mo:not(.im-play) .a-draw{stroke-dashoffset:1}
.im-js .mo:not(.im-play) .a-out{opacity:1}

/* Reduced motion: same 3-second story told with fades and colour only (no movement, no loops) */
@media (prefers-reduced-motion:reduce){
.mo.im-play :is(.a-up,.a-left,.a-pop,.a-fade,.a-grow){animation:mo-fade .45s ease calc(var(--t,0)*1s) both}
.mo.im-play .a-out{animation:mo-out .3s ease calc(var(--t,0)*1s) both}
.mo.im-play .a-draw{animation:mo-draw var(--d,.5s) ease-in-out calc(var(--t,0)*1s) both}
.mo.im-play :is(.a-hl,.a-lift){animation:mo-hl .45s ease calc(var(--t,0)*1s) both}
.mo.im-play .a-pick{animation:mo-pick .3s ease 2s both}
.mo.im-play .a-pop.a-pick{animation:mo-fade .45s ease calc(var(--t,0)*1s) both,mo-pick .3s ease 2s both}
.mo.im-play .a-secure{animation:mo-secure .4s ease calc(var(--t,0)*1s) both}
.mo-cur,.mo-rip{display:none}
.im-js .mo:not(.im-play) .a-grow{opacity:0}
}
`;
