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
    // Texts are short on purpose: each block sits next to an animation that shows it (scripts/industry-motion.mjs)
    // What the trade's customers check before they call (3 items, in sync with the phone animation)
    checks: {
      tag: { en: 'Before they call', fr: 'Avant d’appeler' },
      title: { en: 'What homeowners check in 10 seconds', fr: 'Ce que le client vérifie en 10 secondes' },
      items: [
        {
          t: { en: 'Can I call right now?', fr: 'Puis-je appeler tout de suite ?' },
          d: { en: 'Your number stays on screen and dials in one tap.', fr: 'Votre numéro reste à l’écran et compose en un toucher.' }
        },
        {
          t: { en: 'Do they fix my problem, here?', fr: 'Règle-t-il mon problème, ici ?' },
          d: { en: 'Your services and service area, spelled out.', fr: 'Vos services et votre territoire, écrits en clair.' }
        },
        {
          t: { en: 'Can I trust them?', fr: 'Puis-je lui faire confiance ?' },
          d: { en: 'Licences, real photos and your Google reviews.', fr: 'Licences RBQ et CMMTQ, vraies photos et avis Google.' }
        }
      ]
    },
    // What goes on the site, mapped to the real offer (shown as a site map that builds itself)
    build: {
      tag: { en: 'What we build', fr: 'Ce que nous construisons' },
      title: { en: 'Your plumbing website, page by page', fr: 'Votre site de plomberie, page par page' },
      intro: {
        en: 'Four main pages in English and French, plus one page per service you want more calls for.',
        fr: 'Quatre pages principales en français et en anglais, plus une page par service qui doit rapporter des appels.'
      },
      items: [
        { t: { en: 'Home page for the urgent visitor', fr: 'Accueil pour le visiteur pressé' }, d: { en: 'What you fix, where, and how to reach you.', fr: 'Ce que vous réparez, où, et comment vous joindre.' } },
        { t: { en: 'One page per service', fr: 'Une page par service' }, d: { en: 'Each one targets what people actually search.', fr: 'Chacune vise ce que les gens cherchent vraiment.' } },
        { t: { en: 'Complete quote requests', fr: 'Demandes de soumission complètes' }, d: { en: 'Address, problem, best time to call back.', fr: 'Adresse, problème, moment pour rappeler.' } },
        { t: { en: 'Google profile and reviews', fr: 'Fiche Google et avis' }, d: { en: 'Set up, linked to the site, reviews displayed.', fr: 'Configurée, reliée au site, avis affichés.' } },
        { t: { en: 'Calls you can count', fr: 'Appels mesurés' }, d: { en: 'Requests and taps on your number, tracked in GA4.', fr: 'Demandes et clics sur votre numéro, suivis dans GA4.' } }
      ]
    },
    // How a customer reaches you through the site (4 frames of the journey animation)
    journey: {
      tag: { en: 'From search to service call', fr: 'De la recherche à l’appel' },
      title: { en: 'How a customer finds you and calls', fr: 'Comment un client vous trouve et vous appelle' },
      steps: [
        { t: { en: 'They search their problem', fr: 'Il cherche son problème' }, d: { en: 'On their phone, in their language.', fr: 'Sur son téléphone, dans sa langue.' } },
        { t: { en: 'They find your service page', fr: 'Il trouve votre page' }, d: { en: 'The page about their exact problem.', fr: 'La page qui parle de son problème.' } },
        { t: { en: 'They check you out', fr: 'Il vous évalue' }, d: { en: 'Licences, reviews, real photos.', fr: 'Licences, avis, vraies photos.' } },
        { t: { en: 'They call', fr: 'Il appelle' }, d: { en: 'One tap, or a short form.', fr: 'Un toucher, ou un court formulaire.' } }
      ]
    },
    // Optional assistant (only offers that exist: website chat + booking)
    assistant: {
      tag: { en: 'Option', fr: 'Option' },
      title: { en: 'Requests that come in while you are under a sink', fr: 'Les demandes qui arrivent pendant que vous êtes sous un évier' },
      text: {
        en: 'A bilingual chat assistant answers routine questions from information you approve, and with the booking option it offers your open slots for estimates.',
        fr: 'Un assistant bilingue répond aux questions courantes à partir de vos informations, et avec l’option réservation, il propose vos plages libres pour les estimations.'
      }
    },
    // Public showcase demo of the trade (a fictional company copied from the industry master, visits not tracked):
    // the EN page opens the English + Spanish demo (US), the FR page the French one
    demo: {
      slug: { en: 'example-plumbing', fr: 'plomberie-exemple' },
      name: { en: 'Example Plumbing', fr: 'Plomberie Exemple' },
      shot: '/demo/assets/verticals/plumber-hero.webp',
      title: { en: 'See a complete plumber website, with its software', fr: 'Voyez un site de plombier complet, avec son logiciel' },
      text: {
        en: 'A made-up company built the way we would build yours: browse the site, send a request, then open the ERP to see where it lands.',
        fr: 'Une entreprise fictive, bâtie comme on bâtirait la vôtre : parcourez le site, envoyez une demande, puis ouvrez l’ERP pour voir où elle arrive.'
      }
    },
    // Words shown inside the animations (illustrations of a client's future site, never claims about Quasar)
    motion: {
      query: { en: 'water heater leaking', fr: 'chauffe-eau qui coule' },
      resultTitle: { en: 'Water heater repair — Your company', fr: 'Réparation de chauffe-eau — Votre entreprise' },
      mainPage: { en: 'Residential plumbing', fr: 'Plomberie résidentielle' },
      servicePages: { en: ['Water heaters', 'Drain cleaning', 'Sump pumps', 'Backflow valves'], fr: ['Chauffe-eau', 'Débouchage', 'Pompe de puisard', 'Clapet antiretour'] },
      area: { en: 'Your service area', fr: 'Votre territoire' },
      licence: { en: 'Licensed & insured', fr: 'Licence RBQ · CMMTQ' },
      chatQ: { en: 'Do you replace water heaters?', fr: 'Vous remplacez les chauffe-eau ?' },
      chatA: { en: 'Yes. Would you like to book an estimate?', fr: 'Oui. Voulez-vous réserver une estimation ?' },
      slots: { en: ['Tue 9:00 AM', 'Wed 2:00 PM'], fr: ['Mar. 9 h', 'Mer. 14 h'] },
      booked: { en: 'Confirmation link sent', fr: 'Lien de confirmation envoyé' }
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
