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
  },
  {
    key: 'realtors',
    slug: { en: 'realtors', fr: 'courtiers-immobiliers' },
    heroBgPng: 'hero_bg_websites.png',
    name: { en: 'Realtors', fr: 'Courtiers immobiliers' },
    title: {
      en: 'Realtor Website Design Services | Solutions Quasar',
      fr: 'Création de sites web pour courtiers immobiliers | Quasar'
    },
    description: {
      en: 'Stand out with a professional real estate website designed to build trust, attract buyers and sellers, and generate qualified leads.',
      fr: 'Démarquez-vous grâce à un site web immobilier professionnel conçu pour attirer des acheteurs et des vendeurs et générer des rendez-vous.'
    },
    hero: {
      tag: { en: 'Real Estate Website Design', fr: 'Site web courtier immobilier' },
      h1: { en: 'Realtor Websites That Turn Visitors Into Clients', fr: 'Un site web immobilier qui transforme vos visiteurs en clients' },
      desc: {
        en: 'Own your personal brand beyond your brokerage profile, showcase your properties and expertise, and capture qualified buyer and seller appointments in both English and French.',
        fr: 'Développez votre propre marque au-delà de la fiche de votre agence, mettez en valeur vos propriétés et générez des rendez-vous acheteurs et vendeurs en français et en anglais.'
      }
    },
    checks: {
      tag: { en: 'First impression', fr: 'Première impression' },
      title: { en: 'What buyers and sellers check in 10 seconds', fr: 'Ce qu’un acheteur ou vendeur vérifie en 10 secondes' },
      items: [
        {
          t: { en: 'Can I reach this agent quickly?', fr: 'Puis-je joindre ce courtier facilement ?' },
          d: { en: 'Direct call, consultation form and appointment booking right on screen.', fr: 'Appel direct, demande d’évaluation et prise de rendez-vous accessibles en un clic.' }
        },
        {
          t: { en: 'Do they know my type of property?', fr: 'Maîtrise-t-il mon type de propriété ?' },
          d: { en: 'Clear buyer, seller and neighborhood positioning written in your voice.', fr: 'Services acheteurs, vendeurs et présentation claire de votre approche.' }
        },
        {
          t: { en: 'Can I trust them with a major transaction?', fr: 'Puis-je lui confier une transaction importante ?' },
          d: { en: 'Client testimonials, video introductions and real featured listings.', fr: 'Témoignages clients, vidéos de présentation et propriétés mises en valeur.' }
        }
      ]
    },
    build: {
      tag: { en: 'Site architecture', fr: 'Architecture du site' },
      title: { en: 'Your custom realtor website, structured for leads', fr: 'Votre site web immobilier, structuré pour convertir' },
      intro: {
        en: 'Independent English and French pages built around how real estate clients search and decide.',
        fr: 'Des pages indépendantes en français et en anglais pensées autour des recherches réelles des acheteurs et des vendeurs.'
      },
      items: [
        { t: { en: 'Personal brand home page', fr: 'Accueil centré sur votre marque' }, d: { en: 'Your positioning, featured listings and direct consultation CTA.', fr: 'Votre positionnement, propriétés en vedette et appel à l’action direct.' } },
        { t: { en: 'Dedicated seller & buyer pages', fr: 'Pages vendeurs et acheteurs dédiées' }, d: { en: 'Clear process for home valuations, selling strategy and buying support.', fr: 'Approche claire pour l’évaluation marchande, la vente et l’achat.' } },
        { t: { en: 'Lead capture forms', fr: 'Formulaires vendeurs et acheteurs' }, d: { en: 'Structured inquiries for property valuations, visits and consultations.', fr: 'Demandes qualifiées pour évaluation, visite ou appel conseil.' } },
        { t: { en: 'Reviews, videos & Google profile', fr: 'Avis, vidéos et fiche Google' }, d: { en: 'Google reviews displayed, video embeds and Search Console configured.', fr: 'Avis Google intégrés, vidéos de présentation et Search Console configurée.' } },
        { t: { en: 'Optional 24/7 AI assistant', fr: 'Assistant IA 24/7 en option' }, d: { en: 'Qualifies buyer/seller questions and books calls while you are in showings.', fr: 'Qualifie les demandes et réserve des rendez-vous pendant vos visites.' } }
      ]
    },
    journey: {
      tag: { en: 'From search to consultation', fr: 'De la recherche au rendez-vous' },
      title: { en: 'How a buyer or seller chooses you', fr: 'Comment un acheteur ou vendeur vous choisit' },
      steps: [
        { t: { en: 'They search online', fr: 'Il cherche sur Google' }, d: { en: 'Looking for a trusted realtor before calling.', fr: 'Il compare les courtiers avant de téléphoner.' } },
        { t: { en: 'They land on your site', fr: 'Il arrive sur votre site' }, d: { en: 'Fast, polished and focused on your brand.', fr: 'Rapide, soigné et centré sur votre marque.' } },
        { t: { en: 'They verify your credibility', fr: 'Il vérifie votre crédibilité' }, d: { en: 'Testimonials, videos and featured properties.', fr: 'Témoignages, vidéos et propriétés présentées.' } },
        { t: { en: 'They book a call', fr: 'Il prend rendez-vous' }, d: { en: 'Consultation request or instant calendar booking.', fr: 'Demande d’évaluation ou rendez-vous direct.' } }
      ]
    },
    assistant: {
      tag: { en: 'AI Lead Qualification', fr: 'Qualification & rendez-vous IA' },
      title: { en: 'Capture buyer and seller inquiries while you are in showings', fr: 'Qualifiez vos prospects et réservez vos rendez-vous pendant vos visites' },
      text: {
        en: 'A bilingual AI chat or voice assistant answers common questions about your selling and buying process, asks whether they want to buy or sell, and books a consultation straight into your calendar.',
        fr: 'Un assistant IA bilingue (clavardage ou vocal) répond aux questions courantes, identifie si le prospect veut acheter ou vendre et propose directement vos plages disponibles.'
      }
    },
    motion: {
      query: { en: 'real estate agent home valuation', fr: 'courtier immobilier évaluation maison' },
      resultTitle: { en: 'Sell Your Home — Your Real Estate Brand', fr: 'Vendre votre propriété — Votre nom de courtier' },
      mainPage: { en: 'Real estate services', fr: 'Services immobiliers' },
      servicePages: { en: ['Sell a home', 'Buy a home', 'Featured listings', 'Home valuation'], fr: ['Vendre une propriété', 'Acheter une maison', 'Propriétés en vedette', 'Évaluation marchande'] },
      area: { en: 'Your market', fr: 'Votre secteur' },
      licence: { en: 'Licensed Realtor', fr: 'Courtier agréé' },
      chatQ: { en: 'I am thinking about selling this spring.', fr: 'Je pense vendre ma maison ce printemps.' },
      chatA: { en: 'Great! Would you like to book a valuation call?', fr: 'Parfait ! Voulez-vous réserver un appel d’évaluation ?' },
      slots: { en: ['Thu 10:00 AM', 'Fri 3:00 PM'], fr: ['Jeu. 10 h', 'Ven. 15 h'] },
      booked: { en: 'Consultation confirmed', fr: 'Rendez-vous confirmé' }
    },
    offerKeys: ['site_launch', 'site_service_page', 'chat_site', 'assist_booking', 'voice_site'],
    offerHead: { en: 'Transparent fixed pricing for your real estate website.', fr: 'Des tarifs fixes transparents pour votre site web immobilier.' },
    faq: [
      {
        q: { en: 'Why do I need my own website if my brokerage already gives me a profile page?', fr: 'Pourquoi avoir mon propre site si mon agence me fournit déjà une page profil ?' },
        a: {
          en: 'A brokerage profile belongs to the brokerage, looks identical to every other agent, and puts your SEO and traffic under someone else’s domain. Your own custom realtor website builds lasting brand equity that stays with you throughout your career.',
          fr: 'Une page d’agence appartient à la bannière, ressemble à celle de tous les autres courtiers et profite au domaine de l’agence. Votre propre site web courtier immobilier bâtit un actif durable qui vous appartient tout au long de votre carrière.'
        }
      },
      {
        q: { en: 'Does the website include an automatic MLS or IDX feed?', fr: 'Le site inclut-il une intégration automatique MLS ou IDX ?' },
        a: {
          en: 'No—we do not include an automatic MLS/IDX feed in the standard package. Instead, we design clean featured property showcases, sold highlights, and direct links to your official brokerage or listing portals so your site stays fast, uncluttered, and focused on generating direct client consultations.',
          fr: 'Non — le forfait standard n’inclut pas de flux automatique MLS ou IDX. Nous mettons plutôt en valeur vos propriétés vedettes, vos ventes marquantes et des liens directs vers vos fiches officielles, afin de garder un site rapide, soigné et centré sur la prise de rendez-vous.'
        }
      },
      {
        q: { en: 'Is bilingual English and French support included?', fr: 'Le bilinguisme français et anglais est-il inclus ?' },
        a: {
          en: 'Yes. Your real estate website includes independent English and French pages with clean URLs and hreflang tags so you can serve both English- and French-speaking buyers and sellers seamlessly.',
          fr: 'Oui. Votre site web immobilier professionnel inclut des pages indépendantes en français et en anglais (URLs distinctes et balises hreflang) pour accueillir vos clients dans la langue de leur choix.'
        }
      },
      {
        q: { en: 'Can I showcase client testimonials and property videos?', fr: 'Puis-je intégrer mes témoignages clients et des vidéos de propriétés ?' },
        a: {
          en: 'Yes. We integrate your Google reviews and clean, fast-loading video embeds (property tours, agent introduction, or market updates) without slowing down mobile load times.',
          fr: 'Oui. Nous intégrons vos avis Google ainsi que des vidéos légères et bien présentées (présentation du courtier, visites vidéo ou conseils) sans ralentir l’affichage mobile.'
        }
      },
      {
        q: { en: 'How can AI help qualify real estate leads while I am busy?', fr: 'Comment l’IA peut-elle qualifier mes prospects quand je suis en visite ?' },
        a: {
          en: 'With our optional website chatbot or AI voice agent and booking add-on, visitors get immediate bilingual answers based on your approved information and can book a buyer or seller consultation directly into your calendar.',
          fr: 'Avec notre chatbot de site web ou agent vocal IA en option et le module de prise de rendez-vous, vos visiteurs obtiennent des réponses bilingues immédiates selon vos informations validées et peuvent réserver un appel acheteur ou vendeur directement dans votre agenda.'
        }
      }
    ]
  },
  {
    key: 'law_firms',
    slug: { en: 'law-firms', fr: 'avocats' },
    heroBgPng: 'hero_bg_websites.png',
    name: { en: 'Law Firms', fr: 'Avocats & Cabinets' },
    title: {
      en: 'Law Firm Web Design Services | Solutions Quasar',
      fr: 'Création de sites web pour avocats | Solutions Quasar'
    },
    description: {
      en: 'Grow your law firm with a professional website designed to establish credibility, showcase your legal expertise and generate qualified inquiries.',
      fr: "Développez votre cabinet d'avocats grâce à un site web professionnel qui valorise votre expertise et génère des demandes de consultation."
    },
    hero: {
      tag: { en: 'Legal Website Design', fr: 'Site web cabinet d’avocats' },
      h1: { en: 'Professional Law Firm Websites That Build Trust and Attract Clients', fr: 'Des sites web pour avocats qui inspirent confiance et attirent des clients' },
      desc: {
        en: 'Sober, authoritative bilingual websites engineered to highlight your attorneys, structure each practice area clearly, and convert visitors into consultation inquiries.',
        fr: "Des sites web bilingues sobres et rigoureux, conçus pour valoriser vos avocats, structurer chaque domaine de pratique et transformer vos visiteurs en demandes de consultation."
      }
    },
    checks: {
      tag: { en: 'Client evaluation', fr: 'Évaluation client' },
      title: { en: 'What prospective clients verify before contacting a lawyer', fr: 'Ce qu’un client vérifie avant de contacter un avocat' },
      items: [
        {
          t: { en: 'Does this firm handle my legal issue?', fr: 'Ce cabinet pratique-t-il dans mon domaine ?' },
          d: { en: 'Clear practice area pages that explain how the firm can help.', fr: 'Des pages dédiées par domaine juridique pour orienter immédiatement le visiteur.' }
        },
        {
          t: { en: 'Who are the attorneys behind the firm?', fr: 'Qui sont les avocats derrière le cabinet ?' },
          d: { en: 'Structured attorney profiles, credentials and areas of focus.', fr: 'Fiches d’avocats claires présentant parcours, compétences et domaines d’intervention.' }
        },
        {
          t: { en: 'How do I request a consultation?', fr: 'Comment demander une consultation ?' },
          d: { en: 'Direct phone number, structured intake form and calendar booking.', fr: 'Numéro direct, formulaire de prise de contact structuré et prise de rendez-vous.' }
        }
      ]
    },
    build: {
      tag: { en: 'Firm architecture', fr: 'Architecture du cabinet' },
      title: { en: 'Your law firm website, structured for clarity and trust', fr: 'Votre site web de cabinet, structuré pour inspirer confiance' },
      intro: {
        en: 'Independent English and French pages built to reflect the seriousness of your practice.',
        fr: 'Des pages indépendantes en français et en anglais pensées pour refléter le sérieux de votre pratique.'
      },
      items: [
        { t: { en: 'Authoritative home page', fr: 'Accueil sobre et crédible' }, d: { en: 'Clear positioning, core practice areas and direct consultation CTA.', fr: 'Positionnement clair, domaines clés et appel à la consultation.' } },
        { t: { en: 'One page per practice area', fr: 'Une page par domaine juridique' }, d: { en: 'Helps Google match specific legal searches to the right service page.', fr: 'Aide Google à associer chaque recherche juridique à la bonne page.' } },
        { t: { en: 'Attorney & team profiles', fr: 'Profils des avocats' }, d: { en: 'Background, admissions, languages spoken and specializations.', fr: 'Parcours, compétences, langues parlées et domaines de pratique.' } },
        { t: { en: 'Structured intake & booking', fr: 'Prise de contact & rendez-vous' }, d: { en: 'Captures matter type and contact details cleanly without clutter.', fr: 'Recueille le sujet et les coordonnées clairement et sans friction.' } },
        { t: { en: 'Optional AI intake receptionist', fr: 'Réceptionniste IA d’accueil en option' }, d: { en: 'Answers administrative questions and books calls—never gives legal advice.', fr: 'Gère l’accueil administratif et les rendez-vous — sans jamais donner d’avis juridique.' } }
      ]
    },
    journey: {
      tag: { en: 'From search to consultation', fr: 'De la recherche à la consultation' },
      title: { en: 'How a prospective client chooses your firm', fr: 'Comment un client potentiel choisit votre cabinet' },
      steps: [
        { t: { en: 'They search a specific legal need', fr: 'Il recherche un besoin juridique précis' }, d: { en: 'Looking for experienced counsel in their language.', fr: 'Il cherche un avocat compétent dans sa langue.' } },
        { t: { en: 'They land on your practice page', fr: 'Il arrive sur la page du domaine visé' }, d: { en: 'Clear explanation of your approach and scope.', fr: 'Présentation claire de votre domaine d’intervention.' } },
        { t: { en: 'They review your attorneys', fr: 'Il consulte le profil des avocats' }, d: { en: 'Credentials, tone and professionalism build trust.', fr: 'Sérieux, sobriété et clarté renforcent sa confiance.' } },
        { t: { en: 'They request a consultation', fr: 'Il demande une consultation' }, d: { en: 'Phone call, intake form or booked time slot.', fr: 'Appel direct, formulaire ou créneau réservé.' } }
      ]
    },
    assistant: {
      tag: { en: 'Administrative Intake Only', fr: 'Accueil administratif uniquement' },
      title: { en: 'Answer calls during hearings and client meetings—without giving legal advice', fr: 'Répondez aux appels pendant vos audiences et rencontres — sans jamais donner de conseil juridique' },
      text: {
        en: 'Our optional bilingual AI phone receptionist and website chatbot are strictly scoped to administrative intake: firm hours, practice areas, contact details, and booking an initial consultation with your team.',
        fr: 'Notre réceptionniste téléphonique IA et notre chatbot en option sont strictement limités à l’accueil administratif : horaires, domaines de pratique, collecte des coordonnées et prise de rendez-vous pour une consultation avec votre équipe.'
      }
    },
    motion: {
      query: { en: 'business law attorney consultation', fr: 'avocat droit des affaires consultation' },
      resultTitle: { en: 'Business & Corporate Law — Your Law Firm', fr: 'Droit des affaires — Votre cabinet d’avocats' },
      mainPage: { en: 'Practice areas', fr: 'Domaines de pratique' },
      servicePages: { en: ['Corporate law', 'Civil litigation', 'Family law', 'Real estate law'], fr: ['Droit des affaires', 'Litige civil', 'Droit familial', 'Droit immobilier'] },
      area: { en: 'Bilingual EN / FR', fr: 'Bilingue FR / EN' },
      licence: { en: 'Licensed Attorneys', fr: 'Cabinet d’avocats' },
      chatQ: { en: 'Do you handle commercial contracts?', fr: 'Traitez-vous les contrats commerciaux ?' },
      chatA: { en: 'Yes. Would you like to book a consultation?', fr: 'Oui. Souhaitez-vous réserver une consultation ?' },
      slots: { en: ['Tue 11:00 AM', 'Thu 2:00 PM'], fr: ['Mar. 11 h', 'Jeu. 14 h'] },
      booked: { en: 'Consultation request confirmed', fr: 'Demande de consultation confirmée' }
    },
    offerKeys: ['site_launch', 'site_service_page', 'chat_site', 'voice_site', 'assist_booking'],
    offerHead: { en: 'Transparent fixed pricing for your law firm website.', fr: 'Des tarifs fixes transparents pour le site web de votre cabinet.' },
    faq: [
      {
        q: { en: 'Does the AI receptionist ever give legal advice?', fr: 'La réceptionniste IA donne-t-elle des conseils juridiques ?' },
        a: {
          en: 'Never. Any optional AI phone or chat assistant is strictly limited to administrative intake—sharing approved firm information (hours, practice areas, intake steps), collecting contact details, and offering open consultation slots with your attorneys.',
          fr: 'Jamais. Tout assistant téléphonique ou chatbot IA en option est strictement limité à l’accueil administratif : partager les informations validées par le cabinet (horaires, domaines de pratique, étapes de prise de contact), recueillir les coordonnées et proposer des créneaux de consultation avec vos avocats.'
        }
      },
      {
        q: { en: 'Why should each practice area have its own dedicated page?', fr: 'Pourquoi créer une page dédiée pour chaque domaine juridique ?' },
        a: {
          en: 'Prospective clients search for a specific legal issue rather than a generic firm list. Dedicated pages help search engines understand each specialization clearly and reassure visitors that your firm handles their exact type of matter.',
          fr: 'Les clients recherchent un besoin juridique précis plutôt qu’une liste générique. Des pages dédiées permettent à Google de comprendre clairement chaque spécialisation et rassurent le visiteur sur la pertinence de votre cabinet.'
        }
      },
      {
        q: { en: 'How is client intake information protected on the website?', fr: 'Comment la confidentialité des demandes clients est-elle protégée sur le site ?' },
        a: {
          en: 'We build every site with HTTPS encryption, security headers, anti-spam protection, and clear intake notices advising visitors not to submit sensitive confidential details before a formal engagement. Your firm remains responsible for validating all content against its applicable professional and bar rules.',
          fr: 'Chaque site intègre le chiffrement HTTPS, des en-têtes de sécurité, une protection anti-pourriel et des mentions claires invitant le visiteur à ne pas transmettre de renseignements sensibles avant l’ouverture officielle d’un dossier. Le cabinet valide toujours l’ensemble des textes selon ses obligations déontologiques applicables.'
        }
      },
      {
        q: { en: 'Is bilingual English and French support included?', fr: 'Le bilinguisme français et anglais est-il inclus ?' },
        a: {
          en: 'Yes. Your law firm website includes independent English and French pages with distinct URLs and hreflang tags so clients can read about your practice and request a consultation in either language.',
          fr: 'Oui. Le site de votre cabinet inclut des pages indépendantes en français et en anglais (URLs distinctes et balises hreflang) afin d’accueillir vos clients dans les deux langues.'
        }
      },
      {
        q: { en: 'Can we start with core practice areas and add more pages later?', fr: 'Pouvons-nous commencer avec nos domaines principaux et ajouter d’autres pages ensuite ?' },
        a: {
          en: 'Yes. You can launch with the core bilingual website package and add additional practice area pages, SEO & Google Ads campaigns, or an AI intake receptionist whenever your firm grows.',
          fr: 'Oui. Vous pouvez lancer le forfait bilingue de base puis ajouter des pages de domaines juridiques, des campagnes SEO/Google Ads ou une réceptionniste IA au rythme de votre cabinet.'
        }
      }
    ]
  },
  {
    key: 'dentists',
    slug: { en: 'dentists', fr: 'dentistes' },
    heroBgPng: 'hero_bg_websites.png',
    name: { en: 'Dentists & Clinics', fr: 'Dentistes & Cliniques' },
    title: {
      en: 'Dental Website Design Services | Solutions Quasar',
      fr: 'Création de sites web pour dentistes | Solutions Quasar'
    },
    description: {
      en: 'Grow your dental practice with a professional website designed to build patient trust, improve Google visibility and generate more appointments.',
      fr: 'Développez votre clinique dentaire grâce à un site web professionnel qui rassure vos patients, améliore votre visibilité et facilite la prise de rendez-vous.'
    },
    hero: {
      tag: { en: 'Dental Practice Website Design', fr: 'Site web clinique dentaire' },
      h1: { en: 'Professional Dental Websites That Attract More Patients', fr: 'Des sites web pour dentistes qui attirent de nouveaux patients' },
      desc: {
        en: 'Warm, reassuring bilingual websites built to showcase your dentists and treatments, improve visibility on Google and Google Maps, and make booking an appointment effortless.',
        fr: "Des sites web bilingues rassurants et humains, conçus pour présenter votre équipe et vos traitements, améliorer votre visibilité sur Google et faciliter la prise de rendez-vous."
      }
    },
    checks: {
      tag: { en: 'Patient first impression', fr: 'Première impression patient' },
      title: { en: 'What new patients check before booking a dental visit', fr: 'Ce qu’un nouveau patient vérifie avant de réserver' },
      items: [
        {
          t: { en: 'Do they offer the treatment I need?', fr: 'Offrent-ils le traitement dont j’ai besoin ?' },
          d: { en: 'Clear pages for cleanings, implants, orthodontics, whitening and emergencies.', fr: 'Des pages claires pour implants, orthodontie, blanchiment et urgences.' }
        },
        {
          t: { en: 'Will I feel comfortable with this team?', fr: 'Vais-je me sentir en confiance avec l’équipe ?' },
          d: { en: 'Warm presentation of your dentists, hygienists, clinic photos and authentic reviews.', fr: 'Présentation humaine de vos dentistes, photos de la clinique et vrais avis patients.' }
        },
        {
          t: { en: 'Can I book an appointment easily?', fr: 'Puis-je prendre rendez-vous facilement ?' },
          d: { en: 'One-tap call on mobile and simple online appointment requests 24/7.', fr: 'Appel en un clic sur mobile et demande de rendez-vous en ligne 24h/24.' }
        }
      ]
    },
    build: {
      tag: { en: 'Clinic architecture', fr: 'Architecture de la clinique' },
      title: { en: 'Your dental clinic website, built around patient clarity', fr: 'Votre site web dentaire, pensé pour rassurer vos patients' },
      intro: {
        en: 'Independent English and French pages built for mobile speed, clear treatments and easy booking.',
        fr: 'Des pages indépendantes en français et en anglais pensées pour la vitesse mobile, la clarté des soins et la prise de rendez-vous.'
      },
      items: [
        { t: { en: 'Welcoming home page', fr: 'Accueil rassurant et clair' }, d: { en: 'Your clinic’s philosophy, key treatments and direct booking button.', fr: 'Votre approche humaine, soins phares et bouton de rendez-vous direct.' } },
        { t: { en: 'Dedicated treatment pages', fr: 'Pages dédiées aux traitements' }, d: { en: 'Implants, orthodontics, whitening, exams and emergency dental care.', fr: 'Implants, orthodontie, blanchiment, examens et urgences dentaires.' } },
        { t: { en: 'Dentists & clinic presentation', fr: 'Équipe et clinique' }, d: { en: 'Profiles of your dentists and staff to build human trust early.', fr: 'Présentation de vos dentistes et hygiénistes pour créer un lien de confiance.' } },
        { t: { en: 'Google Maps & patient reviews', fr: 'Google Maps et avis patients' }, d: { en: 'Google Business Profile set up and authentic reviews displayed cleanly.', fr: 'Fiche Google configurée et avis patients authentiques mis en valeur.' } },
        { t: { en: 'Optional AI administrative receptionist', fr: 'Réceptionniste IA administrative en option' }, d: { en: 'Answers clinic hours and booking questions—never medical diagnosis.', fr: 'Répond aux questions d’horaires et rendez-vous — sans jamais faire de diagnostic.' } }
      ]
    },
    journey: {
      tag: { en: 'From search to booked visit', fr: 'De la recherche au rendez-vous' },
      title: { en: 'How a new patient finds and chooses your clinic', fr: 'Comment un nouveau patient trouve et choisit votre clinique' },
      steps: [
        { t: { en: 'They search a dental need', fr: 'Il cherche un soin dentaire' }, d: { en: 'Routine checkup, whitening, implants or urgent care.', fr: 'Nettoyage, blanchiment, implants ou urgence dentaire.' } },
        { t: { en: 'They find your clinic on Google', fr: 'Il trouve votre clinique sur Google' }, d: { en: 'Through your treatment page or Google Maps profile.', fr: 'Via votre page de traitement ou votre fiche Google Maps.' } },
        { t: { en: 'They feel reassured', fr: 'Il se sent rassuré' }, d: { en: 'Your team, clinic atmosphere and real patient reviews.', fr: 'Votre équipe, vos photos et les avis authentiques.' } },
        { t: { en: 'They book an appointment', fr: 'Il prend rendez-vous' }, d: { en: 'Online booking request or one-tap phone call.', fr: 'Rendez-vous en ligne ou appel en un toucher.' } }
      ]
    },
    assistant: {
      tag: { en: 'Administrative Reception Only', fr: 'Accueil administratif uniquement' },
      title: { en: 'Free your front desk from repetitive calls—without medical advice', fr: 'Allégez votre réception des appels répétitifs — sans jamais poser de diagnostic' },
      text: {
        en: 'Our optional bilingual AI phone receptionist and website chatbot handle strictly administrative questions—clinic hours, parking, accepted inquiry steps, and booking requests—never medical diagnosis or clinical recommendations.',
        fr: 'Notre réceptionniste téléphonique IA et notre chatbot en option gèrent uniquement les questions administratives — horaires, stationnement, traitements offerts et prise de rendez-vous — sans jamais faire de diagnostic médical.'
      }
    },
    motion: {
      query: { en: 'dental implants appointment', fr: 'clinique dentaire implants rendez-vous' },
      resultTitle: { en: 'Dental Implants & Care — Your Dental Clinic', fr: 'Implants & soins dentaires — Votre clinique' },
      mainPage: { en: 'Dental treatments', fr: 'Soins dentaires' },
      servicePages: { en: ['Dental implants', 'Orthodontics', 'Teeth whitening', 'Emergency care'], fr: ['Implants dentaires', 'Orthodontie', 'Blanchiment', 'Urgences dentaires'] },
      area: { en: 'Bilingual EN / FR', fr: 'Bilingue FR / EN' },
      licence: { en: 'Licensed Dentists', fr: 'Clinique dentaire' },
      chatQ: { en: 'Are you accepting new patients?', fr: 'Acceptez-vous de nouveaux patients ?' },
      chatA: { en: 'Yes! Would you like to book an exam?', fr: 'Oui ! Voulez-vous réserver un examen ?' },
      slots: { en: ['Wed 9:30 AM', 'Fri 1:30 PM'], fr: ['Mer. 9 h 30', 'Ven. 13 h 30'] },
      booked: { en: 'Appointment request confirmed', fr: 'Demande de rendez-vous confirmée' }
    },
    offerKeys: ['site_launch', 'site_service_page', 'chat_site', 'voice_site', 'assist_booking'],
    offerHead: { en: 'Transparent fixed pricing for your dental clinic website.', fr: 'Des tarifs fixes transparents pour le site web de votre clinique dentaire.' },
    faq: [
      {
        q: { en: 'Does the AI receptionist ever provide medical or dental diagnosis?', fr: 'La réceptionniste IA pose-t-elle des diagnostics médicaux ou dentaires ?' },
        a: {
          en: 'Never. Any optional AI phone or chat assistant is strictly limited to administrative tasks—sharing clinic-approved information (hours, location, treatments offered, new-patient steps) and helping book appointments with your front desk.',
          fr: 'Jamais. Tout assistant téléphonique ou chatbot IA en option est strictement limité aux tâches administratives : partager les informations validées par la clinique (horaires, adresse, soins offerts, accueil des nouveaux patients) et faciliter la prise de rendez-vous.'
        }
      },
      {
        q: { en: 'Why create separate pages for implants, orthodontics, whitening, and emergencies?', fr: 'Pourquoi créer des pages séparées pour implants, orthodontie, blanchiment et urgences ?' },
        a: {
          en: 'Patients search for the exact treatment they need. Dedicated pages help Google match your clinic to high-intent searches and let patients clearly understand what to expect before booking.',
          fr: 'Les patients cherchent le traitement précis dont ils ont besoin. Des pages dédiées aident Google à associer votre clinique à ces recherches et permettent aux patients de bien comprendre vos soins avant de réserver.'
        }
      },
      {
        q: { en: 'How is patient privacy respected on the website?', fr: 'Comment la confidentialité des données patients est-elle respectée ?' },
        a: {
          en: 'We build every site with HTTPS encryption, security headers, spam protection, and clear intake notices reminding visitors not to submit sensitive medical history through a public web form. Your clinic remains responsible for reviewing all content against its applicable health and regulatory rules.',
          fr: 'Chaque site utilise le chiffrement HTTPS, des en-têtes de sécurité, une protection anti-pourriel et des mentions claires invitant les patients à ne pas transmettre de renseignements médicaux sensibles via un formulaire public. La clinique valide toujours ses textes selon ses obligations réglementaires.'
        }
      },
      {
        q: { en: 'Can we connect our existing online dental booking tool?', fr: 'Pouvons-nous connecter notre outil actuel de prise de rendez-vous ?' },
        a: {
          en: 'Yes. We can link or integrate your existing booking portal cleanly, or connect Google Calendar / our optional booking assistant for appointment requests.',
          fr: 'Oui. Nous pouvons relier proprement votre portail de réservation existant ou connecter Google Agenda et notre module de prise de rendez-vous en option.'
        }
      },
      {
        q: { en: 'Is bilingual English and French support included?', fr: 'Le bilinguisme français et anglais est-il inclus ?' },
        a: {
          en: 'Yes. Your dental website is delivered with independent English and French pages so every patient can read about your treatments and request an appointment in their preferred language.',
          fr: 'Oui. Votre site web de clinique dentaire est livré avec des pages indépendantes en français et en anglais afin d’accueillir chaque patient dans sa langue.'
        }
      }
    ]
  },
  {
    key: 'medspas',
    slug: { en: 'medspas', fr: 'cliniques-esthetiques' },
    heroBgPng: 'hero_bg_websites.png',
    name: { en: 'MedSpas & Aesthetic Clinics', fr: 'Cliniques médico-esthétiques' },
    title: {
      en: 'MedSpa Website Design Services | Solutions Quasar',
      fr: 'Création de sites web pour cliniques esthétiques | Quasar'
    },
    description: {
      en: 'Attract high-value aesthetic clients with a luxury medspa website built for treatment pages, Google visibility, online booking, and 24/7 AI reception.',
      fr: 'Attirez une clientèle qualifiée grâce à un site web de clinique médico-esthétique élégant, optimisé pour Google, la prise de rendez-vous et l’accueil IA.'
    },
    hero: {
      tag: { en: 'MedSpa Website Design', fr: 'Site web clinique esthétique' },
      h1: { en: 'Luxury MedSpa Websites That Turn Visitors Into Booked Consultations', fr: 'Des sites web médico-esthétiques qui remplissent votre agenda' },
      desc: {
        en: 'Refined, mobile-first bilingual websites built to showcase your aesthetic treatments, elevate brand perception, rank on Google, and make booking a consultation effortless.',
        fr: 'Des sites web bilingues raffinés conçus pour présenter vos soins esthétiques, inspirer confiance, améliorer votre visibilité Google et faciliter la prise de rendez-vous.'
      }
    },
    checks: {
      tag: { en: 'Client Evaluation', fr: 'Ce que vos clients vérifient' },
      title: { en: 'What aesthetic clients check before booking a consultation', fr: 'Ce qu’un client vérifie avant de réserver un soin' },
      items: [
        { t: { en: 'Do they offer the exact treatment I want?', fr: 'Offrent-ils précisément le soin recherché ?' }, d: { en: 'Dedicated pages for injectables, laser, facials, and skin rejuvenation.', fr: 'Des pages dédiées pour les injections, le laser, les soins du visage et le rajeunissement.' } },
        { t: { en: 'Does the clinic look safe and reputable?', fr: 'La clinique inspire-t-elle confiance ?' }, d: { en: 'Refined design, real practitioner bios, and authentic Google reviews.', fr: 'Design soigné, présentation des professionnels et vrais avis Google.' } },
        { t: { en: 'Can I book a consultation in seconds?', fr: 'Puis-je réserver facilement en ligne ?' }, d: { en: 'Direct booking button, fast mobile intake, and optional 24/7 AI receptionist.', fr: 'Réservation directe, formulaire rapide sur mobile et réceptionniste IA en option.' } }
      ]
    },
    motion: {
      query: { en: 'medspa laser facial consultation', fr: 'clinique médico-esthétique soins laser' },
      resultTitle: { en: 'Aesthetic Treatments — Your MedSpa', fr: 'Soins esthétiques — Votre clinique' },
      mainPage: { en: 'Treatments', fr: 'Soins & traitements' },
      servicePages: { en: ['Injectables', 'Laser treatments', 'Medical facials', 'Skin rejuvenation'], fr: ['Injections', 'Soins au laser', 'Soins du visage', 'Rajeunissement'] },
      area: { en: 'Bilingual EN / FR', fr: 'Bilingue FR / EN' },
      licence: { en: 'Qualified Practitioners', fr: 'Clinique médico-esthétique' },
      chatQ: { en: 'Can I book a laser consultation?', fr: 'Puis-je réserver une consultation laser ?' },
      chatA: { en: 'Of course! Which time works best for you?', fr: 'Avec plaisir ! Quel créneau vous convient ?' },
      slots: { en: ['Wed 11:00 AM', 'Fri 2:00 PM'], fr: ['Mer. 11 h', 'Ven. 14 h'] },
      booked: { en: 'Consultation request confirmed', fr: 'Demande de consultation confirmée' }
    },
    offerKeys: ['site_launch', 'site_service_page', 'chat_site', 'voice_site', 'assist_booking'],
    offerHead: { en: 'Transparent fixed pricing for your medspa website.', fr: 'Des tarifs fixes transparents pour le site de votre clinique esthétique.' },
    faq: [
      {
        q: { en: 'Does the AI receptionist give medical or cosmetic treatment advice?', fr: 'La réceptionniste IA donne-t-elle des conseils médicaux ou esthétiques ?' },
        a: {
          en: 'Never. Any optional AI assistant is strictly scoped to administrative intake—sharing clinic-approved hours, locations, listed services, and booking an initial consultation with your practitioners.',
          fr: 'Jamais. Tout assistant IA en option est strictement limité à l’accueil administratif : horaires, adresse, liste des soins validés et prise de rendez-vous pour une consultation avec votre équipe.'
        }
      },
      {
        q: { en: 'Can we connect Jane App, Boulevard, Fresha, or our booking portal?', fr: 'Pouvons-nous relier notre plateforme de réservation existante ?' },
        a: {
          en: 'Yes. We link or integrate your existing booking portal cleanly so clients move seamlessly from treatment pages to booking.',
          fr: 'Oui. Nous intégrons proprement le lien vers votre portail de réservation actuel afin que vos clients réservent sans friction.'
        }
      },
      {
        q: { en: 'Why should each aesthetic treatment have its own page?', fr: 'Pourquoi créer une page dédiée pour chaque soin esthétique ?' },
        a: {
          en: 'Clients search for specific treatments (such as laser resurfacing, neuromodulators, or microneedling). Dedicated pages help Google match those searches while explaining your consultation process clearly.',
          fr: 'Les clients recherchent un soin précis (laser, injections, microneedling). Des pages dédiées améliorent votre pertinence sur Google tout en expliquant clairement le déroulement de la consultation.'
        }
      },
      {
        q: { en: 'Is bilingual English and French included?', fr: 'Le bilinguisme français et anglais est-il inclus ?' },
        a: {
          en: 'Yes. Every page is delivered in both English and French with independent URLs and hreflang tags.',
          fr: 'Oui. Chaque page est livrée en français et en anglais avec des URLs distinctes et des balises hreflang.'
        }
      }
    ]
  },
  {
    key: 'accountants',
    slug: { en: 'accountants', fr: 'comptables' },
    heroBgPng: 'hero_bg_websites.png',
    name: { en: 'Accountants & CPA Firms', fr: 'Comptables & Cabinets CPA' },
    title: {
      en: 'Accounting & CPA Firm Website Design | Solutions Quasar',
      fr: 'Création de sites web pour comptables & CPA | Quasar'
    },
    description: {
      en: 'Attract business and individual clients with a professional CPA firm website designed for credibility, Google SEO, consultation booking, and client portals.',
      fr: 'Attirez des PME et particuliers grâce à un site web de cabinet comptable CPA professionnel, rapide, optimisé pour Google et bilingue.'
    },
    hero: {
      tag: { en: 'CPA & Accounting Website Design', fr: 'Site web cabinet comptable CPA' },
      h1: { en: 'Professional Accounting Websites That Attract High-Value Clients', fr: 'Des sites web pour comptables qui attirent des clients d’affaires' },
      desc: {
        en: 'Clear, authoritative bilingual websites engineered to highlight your CPA services, reduce tax-season phone overload, and turn business searches into booked consultations.',
        fr: 'Des sites web bilingues sobres et structurés pour valoriser vos services CPA, alléger vos appels en période fiscale et générer des demandes de consultation qualifiées.'
      }
    },
    checks: {
      tag: { en: 'Client Evaluation', fr: 'Ce que vos prospects vérifient' },
      title: { en: 'What business owners verify before contacting an accountant', fr: 'Ce qu’un dirigeant vérifie avant d’appeler un comptable' },
      items: [
        { t: { en: 'Do they handle my exact accounting needs?', fr: 'Offrent-ils les services adaptés à mon entreprise ?' }, d: { en: 'Dedicated pages for corporate tax, bookkeeping, payroll, and advisory.', fr: 'Pages claires pour fiscalité corporative, tenue de livres, paie et conseil.' } },
        { t: { en: 'Are they credible, responsive, and organized?', fr: 'Le cabinet inspire-t-il rigueur et sérieux ?' }, d: { en: 'Clean design, CPA team credentials, and transparent consultation steps.', fr: 'Présentation sobre de l’équipe CPA et processus d’accueil clair.' } },
        { t: { en: 'How do I book an initial consultation?', fr: 'Comment demander une première rencontre ?' }, d: { en: 'Direct consultation form, calendar booking, and optional 24/7 AI intake.', fr: 'Formulaire structuré, prise de rendez-vous et accueil téléphonique IA en option.' } }
      ]
    },
    motion: {
      query: { en: 'cpa corporate tax accountant', fr: 'cabinet comptable cpa fiscalité pme' },
      resultTitle: { en: 'Corporate Tax & Advisory — Your CPA Firm', fr: 'Fiscalité & conseil PME — Votre cabinet CPA' },
      mainPage: { en: 'Accounting Services', fr: 'Services comptables' },
      servicePages: { en: ['Corporate tax', 'Bookkeeping', 'Payroll', 'Tax advisory'], fr: ['Impôt sociétés', 'Tenue de livres', 'Gestion paie', 'Conseil fiscal'] },
      area: { en: 'Bilingual EN / FR', fr: 'Bilingue FR / EN' },
      licence: { en: 'CPA Accounting Firm', fr: 'Cabinet comptable CPA' },
      chatQ: { en: 'Are you accepting new corporate clients?', fr: 'Acceptez-vous de nouveaux clients PME ?' },
      chatA: { en: 'Yes. Would you like to book a consultation?', fr: 'Oui. Souhaitez-vous réserver une rencontre ?' },
      slots: { en: ['Tue 10:00 AM', 'Thu 3:00 PM'], fr: ['Mar. 10 h', 'Jeu. 15 h'] },
      booked: { en: 'Consultation request confirmed', fr: 'Demande de rencontre confirmée' }
    },
    offerKeys: ['site_launch', 'site_service_page', 'chat_site', 'voice_site', 'assist_booking'],
    offerHead: { en: 'Transparent fixed pricing for your accounting firm website.', fr: 'Des tarifs fixes transparents pour le site web de votre cabinet comptable.' },
    faq: [
      {
        q: { en: 'Does the AI receptionist give tax or accounting advice?', fr: 'La réceptionniste IA donne-t-elle des conseils fiscaux ou comptables ?' },
        a: {
          en: 'Never. Any optional AI assistant is strictly scoped to administrative intake—answering firm-approved logistics (hours, services offered, document deadlines you publish) and scheduling initial consultations.',
          fr: 'Jamais. Tout assistant IA en option est strictement limité à l’accueil administratif : horaires, liste des services, informations pratiques validées par le cabinet et prise de rendez-vous.'
        }
      },
      {
        q: { en: 'Can we link our secure client portal for document uploads?', fr: 'Pouvons-nous relier notre portail client sécurisé pour les documents ?' },
        a: {
          en: 'Yes. We add clear client-portal access right in the header so existing clients find it immediately, or we can build a custom client portal if needed.',
          fr: 'Oui. Nous intégrons un accès clair vers votre portail client existant dès le menu, ou pouvons concevoir un portail sur mesure au besoin.'
        }
      },
      {
        q: { en: 'How does the website help during peak tax season?', fr: 'Comment le site aide-t-il pendant la période des impôts ?' },
        a: {
          en: 'Clear service pages, intake checklists, online scheduling, and an optional AI receptionist filter routine questions so your CPAs stay focused on client files.',
          fr: 'Des pages claires, un formulaire structuré, la prise de rendez-vous et une réceptionniste IA en option filtrent les questions répétitives pour libérer vos CPA.'
        }
      },
      {
        q: { en: 'Is bilingual English and French included?', fr: 'Le bilinguisme français et anglais est-il inclus ?' },
        a: {
          en: 'Yes. Every page includes independent English and French versions with proper hreflang tags.',
          fr: 'Oui. Chaque page dispose de sa version française et anglaise indépendante avec balises hreflang.'
        }
      }
    ]
  },
  {
    key: 'contractors',
    slug: { en: 'contractors', fr: 'entrepreneurs-renovation' },
    heroBgPng: 'hero_bg_websites.png',
    name: { en: 'Contractors & Remodeling', fr: 'Entrepreneurs & Rénovation' },
    title: {
      en: 'General Contractor Website Design | Solutions Quasar',
      fr: 'Création de sites web pour entrepreneurs & rénovation | Quasar'
    },
    description: {
      en: 'Win higher-value renovation and construction projects with a fast contractor website built to showcase your work, rank on Google, and capture qualified quote requests.',
      fr: 'Décrochez plus de projets de rénovation et construction grâce à un site web d’entrepreneur rapide, optimisé pour Google et conçu pour générer des soumissions qualifiées.'
    },
    hero: {
      tag: { en: 'Contractor & Remodeling Web Design', fr: 'Site web entrepreneur général' },
      h1: { en: 'Contractor Websites That Showcase Your Craft and Win Better Projects', fr: 'Des sites web pour entrepreneurs qui génèrent des soumissions qualifiées' },
      desc: {
        en: 'Built for general contractors and remodelers: crisp project galleries, dedicated service pages, Google local SEO, structured quote forms, and optional 24/7 AI reception while you are on site.',
        fr: 'Pensés pour les entrepreneurs généraux et rénovateurs : galeries de projets nettes, pages par service, SEO local, demandes de soumission structurées et accueil IA pendant vos chantiers.'
      }
    },
    checks: {
      tag: { en: 'Homeowner Evaluation', fr: 'Ce que les propriétaires vérifient' },
      title: { en: 'What homeowners check before requesting a renovation quote', fr: 'Ce qu’un propriétaire vérifie avant de demander une soumission' },
      items: [
        { t: { en: 'Do they handle my type of project?', fr: 'Réalisent-ils mon type de projet ?' }, d: { en: 'Clear pages for kitchens, bathrooms, extensions, and commercial build-outs.', fr: 'Pages dédiées pour cuisines, salles de bain, agrandissements et rénovation complète.' } },
        { t: { en: 'Can I trust their workmanship?', fr: 'Puis-je voir la qualité de leurs travaux ?' }, d: { en: 'Fast WebP project photos, licensing details, and authentic Google reviews.', fr: 'Photos de chantiers rapides en WebP, licences et vrais avis Google.' } },
        { t: { en: 'Can I request a quote quickly?', fr: 'Puis-je demander une soumission facilement ?' }, d: { en: 'Structured quote form, tap-to-call phone, and optional 24/7 AI call answering.', fr: 'Formulaire de soumission structuré, appel en un clic et réceptionniste IA en option.' } }
      ]
    },
    motion: {
      query: { en: 'kitchen remodeling general contractor', fr: 'entrepreneur général rénovation cuisine' },
      resultTitle: { en: 'Custom Renovations — Your Construction Co.', fr: 'Rénovation sur mesure — Votre entreprise' },
      mainPage: { en: 'Remodeling Services', fr: 'Services de rénovation' },
      servicePages: { en: ['Kitchens', 'Bathrooms', 'Additions', 'Commercial'], fr: ['Cuisines', 'Salles de bain', 'Agrandissements', 'Commercial'] },
      area: { en: 'Bilingual EN / FR', fr: 'Bilingue FR / EN' },
      licence: { en: 'Licensed & Insured', fr: 'Licencié & assuré' },
      chatQ: { en: 'Can I book an estimate for a kitchen remodel?', fr: 'Puis-je demander une soumission cuisine ?' },
      chatA: { en: 'Yes! Let’s pick a time for a quick discovery call.', fr: 'Oui ! Choisissons un créneau pour en discuter.' },
      slots: { en: ['Wed 4:00 PM', 'Fri 9:30 AM'], fr: ['Mer. 16 h', 'Ven. 9 h 30'] },
      booked: { en: 'Estimate call confirmed', fr: 'Appel de soumission confirmé' }
    },
    offerKeys: ['site_launch', 'site_service_page', 'chat_site', 'voice_site', 'assist_booking'],
    offerHead: { en: 'Transparent fixed pricing for your contractor website.', fr: 'Des tarifs fixes transparents pour le site web de votre entreprise de construction.' },
    faq: [
      {
        q: { en: 'How does the website help filter out unqualified quote requests?', fr: 'Comment le site aide-t-il à filtrer les demandes de soumission ?' },
        a: {
          en: 'Your quote form captures project type, approximate timeline, and contact details upfront (with built-in anti-spam protection) so you spend time on real projects.',
          fr: 'Le formulaire recueille le type de projet, l’échéancier souhaité et les coordonnées dès le départ (avec protection anti-pourriel) pour vous concentrer sur les vrais projets.'
        }
      },
      {
        q: { en: 'What happens when prospects call while I am on a job site?', fr: 'Que se passe-t-il quand un client appelle pendant que je suis sur chantier ?' },
        a: {
          en: 'With our optional 24/7 AI phone receptionist, calls are answered professionally in English or French, project details are logged, and an estimate call can be scheduled automatically.',
          fr: 'Avec notre réceptionniste téléphonique IA en option, chaque appel reçoit une réponse courtoise 24h/24, les détails du projet sont consignés et un rappel peut être planifié.'
        }
      },
      {
        q: { en: 'Will high-resolution project photos slow down the website?', fr: 'Les photos de nos chantiers vont-elles ralentir le site ?' },
        a: {
          en: 'No. We convert and serve all project photography in responsive WebP format with lazy loading so your portfolio looks sharp while loading fast on mobile.',
          fr: 'Non. Toutes les photos sont optimisées en WebP adaptatif avec chargement différé pour rester nettes et rapides sur mobile.'
        }
      },
      {
        q: { en: 'Is bilingual English and French included?', fr: 'Le bilinguisme français et anglais est-il inclus ?' },
        a: {
          en: 'Yes. Independent English and French pages are included in the standard package.',
          fr: 'Oui. Les versions française et anglaise indépendantes sont incluses dans le forfait de base.'
        }
      }
    ]
  },
  {
    key: 'hvac',
    slug: { en: 'hvac', fr: 'chauffage-climatisation' },
    heroBgPng: 'hero_bg_websites.png',
    name: { en: 'HVAC & Heating / Cooling', fr: 'Chauffage & Climatisation' },
    title: {
      en: 'HVAC Website Design & Local SEO | Solutions Quasar',
      fr: 'Création de sites web chauffage & climatisation | Quasar'
    },
    description: {
      en: 'Generate more heating, cooling, and heat pump calls with a fast HVAC website built for local SEO, Google Maps visibility, quote requests, and 24/7 AI reception.',
      fr: 'Générez plus d’appels en chauffage, climatisation et thermopompes grâce à un site web HVAC rapide, optimisé pour Google Maps et l’accueil 24/7.'
    },
    hero: {
      tag: { en: 'HVAC Website Design', fr: 'Site web chauffage & climatisation' },
      h1: { en: 'HVAC Websites Built to Capture Urgent Calls and Installations', fr: 'Des sites web chauffage & climatisation qui génèrent des appels' },
      desc: {
        en: 'Fast, mobile-first bilingual websites engineered for heating, AC, and heat pump companies—clear service pages, local SEO foundations, one-tap calling, and optional 24/7 AI answering.',
        fr: 'Des sites web bilingues ultra-rapides pour entreprises en chauffage, climatisation et thermopompes : pages par service, SEO local, appel en un clic et réceptionniste IA 24/7 en option.'
      }
    },
    checks: {
      tag: { en: 'Customer Evaluation', fr: 'Ce que vos clients vérifient' },
      title: { en: 'What homeowners check when their heating or AC needs service', fr: 'Ce qu’un client vérifie quand son chauffage ou sa clim tombe en panne' },
      items: [
        { t: { en: 'Can I reach them right now?', fr: 'Puis-je les joindre immédiatement ?' }, d: { en: 'Tap-to-call button above the fold and optional 24/7 AI call answering during peak seasons.', fr: 'Bouton d’appel immédiat dès l’ouverture et réceptionniste IA 24h/24 en haute saison.' } },
        { t: { en: 'Do they service or install my system?', fr: 'Installent-ils ou réparent-ils mon appareil ?' }, d: { en: 'Dedicated pages for heat pumps, furnaces, central AC, and maintenance.', fr: 'Pages dédiées pour thermopompes, fournaises, climatiseurs et entretien.' } },
        { t: { en: 'Are they licensed and reliable?', fr: 'Sont-ils certifiés et fiables ?' }, d: { en: 'Credentials, warranty info, and authentic Google reviews visible right away.', fr: 'Certifications, garanties et vrais avis Google visibles sans chercher.' } }
      ]
    },
    motion: {
      query: { en: 'heat pump installation near me', fr: 'installation thermopompe près de moi' },
      resultTitle: { en: 'Heat Pumps & HVAC — Your Comfort Co.', fr: 'Thermopompes & CVAC — Votre entreprise' },
      mainPage: { en: 'HVAC Services', fr: 'Services CVAC' },
      servicePages: { en: ['Heat pumps', 'AC repair', 'Furnaces', 'Maintenance'], fr: ['Thermopompes', 'Climatisation', 'Chauffage', 'Entretien'] },
      area: { en: 'Bilingual EN / FR', fr: 'Bilingue FR / EN' },
      licence: { en: 'Certified Technicians', fr: 'Techniciens certifiés' },
      chatQ: { en: 'Can I get a quote for a new heat pump?', fr: 'Puis-je avoir une soumission pour une thermopompe ?' },
      chatA: { en: 'Yes! When is the best time for an assessment?', fr: 'Oui ! Quel moment vous convient pour l’évaluation ?' },
      slots: { en: ['Tomorrow 9:00 AM', 'Thu 1:30 PM'], fr: ['Demain 9 h', 'Jeu. 13 h 30'] },
      booked: { en: 'Assessment call confirmed', fr: 'Rendez-vous d’évaluation confirmé' }
    },
    offerKeys: ['site_launch', 'site_service_page', 'chat_site', 'voice_site', 'assist_booking'],
    offerHead: { en: 'Transparent fixed pricing for your HVAC website.', fr: 'Des tarifs fixes transparents pour votre site web chauffage & climatisation.' },
    faq: [
      {
        q: { en: 'Why separate pages for heat pumps, AC repair, and furnaces?', fr: 'Pourquoi séparer les pages thermopompes, climatisation et chauffage ?' },
        a: {
          en: 'Homeowners search for the exact system they need repaired or installed. Dedicated pages match each search intent clearly on Google and drive higher-converting quote requests.',
          fr: 'Les clients recherchent l’équipement précis à réparer ou installer. Des pages dédiées répondent exactement à chaque recherche sur Google et génèrent des demandes plus qualifiées.'
        }
      },
      {
        q: { en: 'How does the AI receptionist help during heat waves or cold snaps?', fr: 'Comment la réceptionniste IA aide-t-elle lors des canicules ou grands froids ?' },
        a: {
          en: 'When phones ring nonstop, our optional 24/7 bilingual AI receptionist answers every call immediately, logs the urgency and address, and schedules callbacks so no lead goes to a competitor.',
          fr: 'Quand les lignes saturent, notre réceptionniste IA bilingue en option répond immédiatement 24h/24, note l’urgence et les coordonnées et planifie les rappels pour ne perdre aucun client.'
        }
      },
      {
        q: { en: 'Does the website work well with Google Ads for HVAC?', fr: 'Le site est-il adapté aux campagnes Google Ads en CVAC ?' },
        a: {
          en: 'Yes. Fast page speed, focused service pages, and clean GA4 conversion tracking (calls and forms) make every ad click work harder.',
          fr: 'Oui. La vitesse de chargement, les pages dédiées par service et le suivi GA4 (appels et formulaires) optimisent la rentabilité de vos campagnes.'
        }
      },
      {
        q: { en: 'Is bilingual English and French included?', fr: 'Le bilinguisme français et anglais est-il inclus ?' },
        a: {
          en: 'Yes. Independent English and French pages are included from launch.',
          fr: 'Oui. Des pages indépendantes en français et en anglais sont incluses dès le lancement.'
        }
      }
    ]
  }
];
