// Industry landing pages ("Websites for plumbers", "Sites web pour plombiers"…), built by build-seo-site.mjs.
// One entry = one bilingual page pair. Each page must carry content specific to its trade (what that trade's
// customers check, which pages its site needs, its own FAQ): Google drops pages that only swap a word.
// Claims: only what Quasar's offer really includes (offer.js). No statistics, no client results we can't show.

export const INDUSTRY_PAGES = [
  {
    key: 'plumbers',
    slug: { en: 'plumbers', fr: 'plombiers' },
    heroBgPng: 'hero_bg_ind_plumbers.png',
    // Scene for scripts/generate-industry-heroes.mjs (the style and the rules are added there)
    heroScene: 'A professional plumber at work in a clean, modern residential utility room: installing copper pipes and a new water heater, seen from behind and slightly to the side, hands and tools in focus (pipe wrench, copper fittings, a torch resting on a toolbag).',
    name: { en: 'Plumbers', fr: 'Plombiers' },
    title: {
      en: 'Websites for Plumbers & Plumbing Companies | Solutions Quasar',
      fr: 'Site web pour plombier et entreprise de plomberie | Solutions Quasar'
    },
    description: {
      en: 'Bilingual websites for plumbers: click-to-call on every screen, one page per plumbing service, quote requests and Google Business Profile set up. Fixed price, Canada & US.',
      fr: 'Sites web bilingues pour plombiers : appel en un clic sur chaque écran, une page par service de plomberie, demandes de soumission et fiche Google configurée. Prix fixe.'
    },
    hero: {
      tag: { en: 'Websites for plumbers', fr: 'Site web pour plombiers' },
      h1: { en: 'Plumber Websites That Bring In Calls', fr: 'Des sites de plombier qui font sonner le téléphone' },
      desc: {
        en: 'Fast on mobile, clear about your services, your number one tap away.',
        fr: 'Rapide sur mobile, clair sur vos services, votre numéro à portée de pouce.'
      }
    },
    // What the trade's customers check before they call (3 cards)
    checks: {
      tag: { en: 'Before they call', fr: 'Avant d’appeler' },
      title: { en: 'What homeowners check on a plumber’s website', fr: 'Ce que les clients vérifient sur le site d’un plombier' },
      items: [
        {
          t: { en: 'Can I call right now?', fr: 'Puis-je appeler tout de suite ?' },
          d: {
            en: 'Most plumbing searches happen on a phone, often in a hurry. Your number stays visible on every screen and opens the dialer in one tap — no menu to dig through.',
            fr: 'La plupart des recherches de plomberie se font sur un téléphone, souvent dans l’urgence. Votre numéro reste visible sur chaque écran et compose l’appel en un toucher, sans menu à fouiller.'
          }
        },
        {
          t: { en: 'Do they do my job, in my area?', fr: 'Fait-il ce travail, dans mon secteur ?' },
          d: {
            en: 'Drain cleaning, water heaters, renovation plumbing, sump pumps: visitors look for their exact problem and their town. Your services and service area are spelled out plainly.',
            fr: 'Débouchage, chauffe-eau, plomberie de rénovation, pompe de puisard : le visiteur cherche son problème précis et sa ville. Vos services et votre territoire sont écrits clairement.'
          }
        },
        {
          t: { en: 'Can I trust them in my home?', fr: 'Puis-je le laisser entrer chez moi ?' },
          d: {
            en: 'Your licence numbers, insurance, years in business, real photos of your team and trucks, and your Google reviews shown on the site answer that question before it is asked.',
            fr: 'Vos numéros de licence (RBQ, CMMTQ au Québec), vos assurances, vos années d’expérience, de vraies photos de l’équipe et des camions, et vos avis Google affichés sur le site répondent à la question avant qu’elle soit posée.'
          }
        }
      ]
    },
    // What goes on the site, mapped to the real offer
    build: {
      tag: { en: 'What we build', fr: 'Ce que nous construisons' },
      title: { en: 'Your plumbing website, page by page', fr: 'Votre site de plomberie, page par page' },
      intro: {
        en: 'The bilingual website package covers four main pages in English and French. Each extra plumbing service can get its own page so it can be found on Google on its own.',
        fr: 'Le forfait site bilingue comprend quatre pages principales en français et en anglais. Chaque service de plomberie supplémentaire peut avoir sa propre page pour être trouvé seul sur Google.'
      },
      items: [
        {
          t: { en: 'Home page built for the urgent visitor', fr: 'Accueil pensé pour le visiteur pressé' },
          d: {
            en: 'Who you are, what you fix, where you work and how to reach you, readable in a few seconds on a phone.',
            fr: 'Qui vous êtes, ce que vous réparez, où vous travaillez et comment vous joindre, lisible en quelques secondes sur un téléphone.'
          }
        },
        {
          t: { en: 'Your main service page', fr: 'La page de votre service phare' },
          d: {
            en: 'The work you want more of — residential service, new construction, commercial — with the questions customers ask about it.',
            fr: 'Le travail que vous voulez faire davantage — résidentiel, construction neuve, commercial — avec les questions que vos clients posent à son sujet.'
          }
        },
        {
          t: { en: 'One page per extra service', fr: 'Une page par service supplémentaire' },
          d: {
            en: 'Water heaters, drain cleaning, sump pumps, backflow valves, bathroom renovations: each page targets the search people actually type.',
            fr: 'Chauffe-eau, débouchage de drain, pompe de puisard, clapet antiretour, rénovation de salle de bain : chaque page vise la recherche que les gens tapent vraiment.'
          }
        },
        {
          t: { en: 'Quote requests with the details you need', fr: 'Demandes de soumission complètes' },
          d: {
            en: 'A bilingual contact form asks for the address, the problem and the best time to call back, so you can call back with the right answer.',
            fr: 'Un formulaire bilingue demande l’adresse, le problème et le meilleur moment pour rappeler, pour que vous rappeliez avec la bonne réponse.'
          }
        },
        {
          t: { en: 'Google Business Profile and reviews', fr: 'Fiche Google et avis clients' },
          d: {
            en: 'We create or optimize your Google Business Profile when eligible, link it to your site and display your Google reviews on your pages.',
            fr: 'Nous créons ou optimisons votre fiche Google Business Profile si vous êtes admissible, la relions au site et affichons vos avis Google sur vos pages.'
          }
        },
        {
          t: { en: 'Calls and requests you can measure', fr: 'Appels et demandes mesurés' },
          d: {
            en: 'Search Console and Google Analytics 4 are set up to count form requests and taps on your phone number, so you see what the site brings in.',
            fr: 'Search Console et Google Analytics 4 sont configurés pour compter les demandes envoyées et les clics sur votre numéro, pour voir ce que le site rapporte.'
          }
        }
      ]
    },
    // How a customer reaches you through the site
    journey: {
      tag: { en: 'From search to service call', fr: 'De la recherche à l’appel' },
      title: { en: 'How a customer finds you and calls', fr: 'Comment un client vous trouve et vous appelle' },
      steps: [
        {
          t: { en: 'They search their problem', fr: 'Il cherche son problème' },
          d: { en: '“Water heater leaking” or “plumber near me”, on their phone.', fr: '« Chauffe-eau qui coule » ou « plombier près de moi », sur son téléphone.' }
        },
        {
          t: { en: 'They land on the right page', fr: 'Il arrive sur la bonne page' },
          d: { en: 'Your water heater page, in their language, not a generic home page.', fr: 'Votre page chauffe-eau, dans sa langue, pas une page d’accueil générique.' }
        },
        {
          t: { en: 'They check you out in seconds', fr: 'Il vous évalue en quelques secondes' },
          d: { en: 'Service area, licences, reviews and photos of real jobs.', fr: 'Territoire, licences, avis et photos de vrais chantiers.' }
        },
        {
          t: { en: 'They call or send a request', fr: 'Il appelle ou envoie une demande' },
          d: { en: 'One tap to call, or a short form when you are on a job.', fr: 'Un toucher pour appeler, ou un court formulaire quand vous êtes sur un chantier.' }
        }
      ]
    },
    // Optional assistant section (only offers that exist: website chat + booking)
    assistant: {
      tag: { en: 'Option', fr: 'Option' },
      title: { en: 'Requests that come in while you are under a sink', fr: 'Les demandes qui arrivent pendant que vous êtes sous un évier' },
      text: {
        en: 'A bilingual chat assistant on your site can answer the routine questions — service area, types of work, how to get a quote — from information you approve, and with the booking option it offers your open time slots for estimates.',
        fr: 'Un assistant de clavardage bilingue sur votre site peut répondre aux questions courantes — territoire, types de travaux, comment obtenir une soumission — à partir des informations que vous validez, et avec l’option de réservation, il propose vos plages libres pour les estimations.'
      }
    },
    offerKeys: ['site_launch', 'site_service_page', 'chat_site', 'assist_booking'],
    offerHead: { en: 'Fixed prices for your plumbing website.', fr: 'Des prix fixes pour votre site de plomberie.' },
    faq: [
      {
        q: { en: 'How much does a website for a plumber cost?', fr: 'Combien coûte un site web pour un plombier ?' },
        a: {
          en: 'The bilingual website with launch SEO is a fixed price, shown in the offer above, and each extra service page has its own fixed price. Hosting is billed monthly. You know the total before we start.',
          fr: 'Le site bilingue avec SEO de lancement est à prix fixe, indiqué dans l’offre ci-dessus, et chaque page de service supplémentaire a aussi son prix fixe. L’hébergement est facturé au mois. Vous connaissez le total avant le début du projet.'
        }
      },
      {
        q: { en: 'Do I need a separate page for each plumbing service?', fr: 'Ai-je besoin d’une page pour chaque service de plomberie ?' },
        a: {
          en: 'Not to start. The package includes one page for your main service. Add pages for the services you want more calls for: Google matches a search like “water heater replacement” with a page about exactly that more easily than with a list on the home page.',
          fr: 'Pas pour commencer. Le forfait inclut une page pour votre service phare. Ajoutez des pages pour les services dont vous voulez plus d’appels : Google associe plus facilement une recherche comme « remplacement de chauffe-eau » à une page qui en parle précisément qu’à une liste sur l’accueil.'
        }
      },
      {
        q: { en: 'Why bilingual, if most of my customers speak one language?', fr: 'Pourquoi un site bilingue si mes clients parlent surtout une langue ?' },
        a: {
          en: 'Each language gets its own pages, so you appear in searches made in English and in French. In Quebec, New Brunswick and Ottawa-Gatineau, that is customers a single-language competitor misses.',
          fr: 'Chaque langue a ses propres pages : vous apparaissez dans les recherches faites en français et en anglais. Au Québec, au Nouveau-Brunswick et à Ottawa-Gatineau, ce sont des clients qu’un concurrent unilingue manque.'
        }
      },
      {
        q: { en: 'I already have a website. Will I lose my Google rankings?', fr: 'J’ai déjà un site. Vais-je perdre mon classement Google ?' },
        a: {
          en: 'The package includes up to 20 permanent redirects from your old addresses to the new pages, so the visibility your current site has earned carries over.',
          fr: 'Le forfait comprend jusqu’à 20 redirections permanentes de vos anciennes adresses vers les nouvelles pages, pour conserver la visibilité acquise par votre site actuel.'
        }
      },
      {
        q: { en: 'Can customers book an estimate online?', fr: 'Mes clients peuvent-ils réserver une estimation en ligne ?' },
        a: {
          en: 'Yes. We can integrate the booking tool you already use, or add the Quasar assistant’s booking option, which offers your open time slots and confirms the appointment by email or text.',
          fr: 'Oui. Nous pouvons intégrer l’outil de réservation que vous utilisez déjà, ou ajouter l’option de réservation de l’assistant Quasar, qui propose vos plages libres et confirme le rendez-vous par courriel ou SMS.'
        }
      }
    ]
  }
];
