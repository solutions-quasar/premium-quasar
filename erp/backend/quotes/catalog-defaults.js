// Starting Quasar price list: every feature à la carte (CAD, before taxes).
// Official offer of 2026-11-24 (site, ERP core, assistants, Google Search); the rest proposed on 2026-11-17, edited afterwards in ERP Ventes › Paramètres (settings/quote_catalog).
// yearly: the price is per year (billed every year).
// Item: key, name, desc (what is included), why (plain sentence for the client, catalog-why.js), price (one-time) or monthly (per month), unit, setup (one-time for a monthly item), from (= "à partir de").
const i = (key, name, desc, price, extra = {}) => ({ key, name, desc, price, unit: 'forfait', ...extra });
const m = (key, name, desc, monthly, extra = {}) => ({ key, name, desc, monthly, unit: 'mois', ...extra });

const WHY = require('./catalog-why');
const withWhy = (cats) => cats.map(c => ({ ...c, items: c.items.map(o => ({ ...o, why: WHY[o.key] || '' })) }));

module.exports = {
    categories: withWhy([
        {
            key: 'site', name: 'Site web + SEO de lancement',
            note: 'Offre officielle. Le site (site_launch) et les pages de service ont un prix fixe : aucun rabais de forfait, aucun prix « à partir de ». Le SEO de lancement, la deuxième langue, la rédaction, Google Analytics, Search Console, la fiche Google et l\'affichage des avis Google sont déjà compris : ne les ajoute jamais en lignes payantes. Le site de démarrage (site_onepage) est une solution de repli, jamais affichée sur le site public : propose-le seulement si Benjamin le demande ou si le budget du client ne permet pas site_launch ; jamais d’office, jamais en même temps que site_launch, jamais en option. Prix fixe, sans rabais ; l’hébergement (host_site) s’ajoute. Il ne comprend pas ce qui est décrit comme compris dans site_launch.',
            items: [
                i('site_launch', 'Site web bilingue + SEO de lancement', 'Quatre pages principales en français et en anglais (Accueil, À propos, Contact, service phare) ; rédaction, design mobile et SEO pour un service et un marché local ; formulaire bilingue, réservation standard au besoin ; affichage des avis Google sur le site ; jusqu\'à 2 pages légales ; 2 séries de révisions ; jusqu\'à 20 redirections ; Google Business Profile si éligible, Search Console, Analytics 4 ; bilan à 30 jours', 2499, { core: true }),
                i('site_onepage', 'Site de démarrage (une page)', 'Une seule page, une seule langue, à partir d’un des designs présentés en démo ; adaptation mobile, textes mis en forme à partir de ce que le client fournit, formulaire de contact, affichage des avis Google ; 1 série de révisions. Non compris : SEO de lancement, deuxième langue, page de service, fiche Google, Analytics et Search Console, bilan à 30 jours. Le montant payé est déduit du site bilingue + SEO de lancement si le client y passe dans les 6 mois suivant la mise en ligne', 1290),
                i('site_service_page', 'Page de service supplémentaire bilingue', 'Rédaction en français et en anglais, SEO, intégration au site, liens vers le formulaire ou la réservation', 799, { unit: 'page bilingue' }),
                i('site_blog', 'Blogue / nouvelles (bilingue)', 'Section articles en français et en anglais avec catégories, que le client met à jour lui-même ; rédaction des articles en sus', 600),
                i('site_gallery', 'Galerie ou portfolio (bilingue)', 'Réalisations, avant / après, photos filtrables ; titres en français et en anglais', 350),
                i('site_members', 'Espace membre / connexion', 'Comptes clients, contenu réservé, mot de passe oublié', 1500, { from: true }),
                i('site_shop', 'Boutique en ligne', 'Catalogue, panier, paiement par carte (Stripe), courriels de commande, taxes', 2500, { from: true }),
                i('site_products', 'Ajout de produits (par lot de 50)', 'Saisie des fiches produits : photos, prix, variantes', 300, { unit: 'lot de 50' }),
                i('site_payment', 'Paiement en ligne', 'Paiement de factures, dépôts ou forfaits par carte (Stripe)', 500),
                i('site_animations', 'Animations et effets premium', 'Transitions, défilement animé, vidéo d\'en-tête', 450),
                i('site_photos', 'Images et visuels', 'Sélection d\'images libres de droits ou visuels générés, retouchés aux couleurs de la marque', 250),
                i('site_law25', 'Conformité Loi 25', 'Bannière de témoins et gestion du consentement ; la politique de confidentialité est intégrée avec les pages légales du site, à partir du texte fourni', 350),
                i('site_a11y', 'Accessibilité renforcée (WCAG)', 'Audit et corrections : contrastes, navigation au clavier, lecteurs d\'écran', 600)
            ]
        },
        {
            key: 'brand', name: 'Image de marque',
            items: [
                i('brand_logo', 'Logo', '3 pistes, 2 rondes de modifications, fichiers pour le web et l\'impression', 900),
                i('brand_guide', 'Charte graphique', 'Couleurs, typographies, règles d\'utilisation du logo, gabarits', 700),
                i('brand_cards', 'Cartes d\'affaires et papeterie', 'Cartes, signature courriel, en-tête', 300),
                i('brand_social', 'Habillage des réseaux sociaux', 'Photos de profil et couvertures Facebook, Instagram, LinkedIn, Google', 250)
            ]
        },
        {
            key: 'hosting', name: 'Hébergement et entretien du site',
            items: [
                m('host_site', 'Hébergement du site', 'Hébergement rapide (CDN), certificat SSL, surveillance 24/7 (nom de domaine en sus)', 49, { core: true }),
                m('host_maint', 'Maintenance et sauvegardes', 'Mises à jour, sauvegardes, correctifs de sécurité, rapport mensuel', 69),
                m('host_changes', 'Modifications mensuelles (1 h)', 'Une heure de changements par mois : textes, photos, promotions', 79),
                m('host_priority', 'Support prioritaire', 'Réponse en 4 h ouvrables, ligne directe', 49)
            ]
        },
        {
            key: 'domain_mail', name: 'Nom de domaine et courriel',
            note: 'Le domaine et la boîte courriel sont des lignes annuelles (yearly:true). Prix de départ, confirmés avant l\'achat ou la migration. Les transferts et migrations ne s\'ajoutent que si le client les demande ; les frais du nouveau fournisseur sont en sus.',
            items: [
                i('domain', 'Nom de domaine géré par Quasar', 'Achat chez Namecheap, connexion au site, gestion du renouvellement ; tarif confirmé avant l\'achat selon le nom et l\'extension', 49, { unit: 'an', yearly: true, from: true }),
                i('domain_transfer', 'Transfert du nom de domaine', 'Préparation et accompagnement au transfert vers le compte du client ou un autre prestataire ; frais du fournisseur destinataire en sus', 79, { from: true }),
                i('mailbox', 'Boîte courriel professionnelle', 'Messagerie Namecheap à votre nom de domaine : abonnement, configuration, authentification, tests d\'envoi et de réception', 99, { unit: 'boîte / an', yearly: true, from: true }),
                i('mailbox_migration', 'Reprise ou migration d\'une boîte courriel', 'Vers le compte du client ou un autre fournisseur ; tarif confirmé selon le volume et la configuration ; nouvel abonnement en sus', 149, { unit: 'boîte', from: true })
            ]
        },
        {
            key: 'outreach', name: 'Prospection commerciale par courriel',
            note: 'Offre officielle à prix fixes, sans rabais. Un seul forfait par client ; la configuration initiale (790 $) est payée une fois. La liste de prospects est fournie par Quasar à partir de sources publiques, incluse ; une base de données spécialisée est en sus, au besoin et avec l\'accord du client. Taxes en sus. Respect des règles antipourriel ; ne garantis jamais un nombre de réponses ou de clients, et ne dépasse pas les volumes mensuels de chaque forfait. Une campagne = une clientèle cible et une adresse d\'envoi, 3 courriels au plus par prospect. Les volumes sont des maximums, non reportés d\'un mois à l\'autre.',
            items: [
                m('outreach_essential', 'Prospection par courriel — forfait Essential', 'Jusqu’à 200 nouveaux prospects et 600 courriels par mois, 1 campagne, rapport mensuel ; clientèle cible, recherche et vérification des prospects, messages personnalisés, envoi depuis l\'adresse du client, relances, délivrabilité, suivi des réponses, transmission des prospects intéressés, optimisation et rapports ; base spécialisée en sus', 490, { setup: 790 }),
                m('outreach_growth', 'Prospection par courriel — forfait Growth', 'Jusqu’à 400 nouveaux prospects et 1 200 courriels par mois, 2 campagnes, rapport aux deux semaines ; clientèle cible, recherche et vérification des prospects, messages personnalisés, envoi depuis l\'adresse du client, relances, délivrabilité, suivi des réponses, transmission des prospects intéressés, optimisation et rapports ; base spécialisée en sus', 890, { setup: 790 }),
                m('outreach_scale', 'Prospection par courriel — forfait Scale', 'Jusqu’à 800 nouveaux prospects et 2 400 courriels par mois, 4 campagnes, rapport hebdomadaire ; clientèle cible, recherche et vérification des prospects, messages personnalisés, envoi depuis l\'adresse du client, relances, délivrabilité, suivi des réponses, transmission des prospects intéressés, optimisation et rapports ; base spécialisée en sus', 1490, { setup: 790 })
            ]
        },
        {
            key: 'assistants', name: 'Assistants IA',
            note: 'Offre officielle à prix fixes, sans rabais de forfait. Les deux assistants internes nécessitent le socle ERP Quasar. assist_booking est facturée une seule fois quand le chatbot et l\'agent vocal utilisent le même calendrier et le même parcours. Les SMS sont facturés à l\'usage. Chaque session vocale connectée est arrondie à la minute supérieure. Les lignes « au-delà » sont des tarifs d\'usage : mentionne-les dans details, ne les ajoute pas comme lignes.',
            items: [
                m('chat_site', 'Chatbot bilingue du site web', 'Répond aux visiteurs en français et en anglais, oriente vers le bon service, recueille les coordonnées et résume l\'échange ; demande ajoutée au pipeline si le socle ERP est connecté ; 500 réponses IA par mois', 99, { setup: 590 }),
                i('chat_site_extra', 'Chatbot du site : réponses au-delà de 500', 'Usage supplémentaire', 10, { unit: 'bloc de 100 réponses' }),
                m('voice_site', 'Agent vocal bilingue du site web', 'Les visiteurs parlent à l\'assistant depuis leur navigateur, en français ou en anglais ; affiche un lien vers le service ou le formulaire ; 500 minutes par mois', 299, { setup: 790 }),
                i('voice_site_min', 'Agent vocal du site : minutes au-delà de 500', 'Usage supplémentaire', 0.35, { unit: 'minute' }),
                m('assist_booking', 'Prise de rendez-vous par le chat ou la voix', 'Propose les créneaux, envoie un lien de confirmation par courriel ou SMS, réserve le créneau 15 minutes ; sans confirmation, la demande va dans « RDV non confirmés »', 49, { setup: 399 }),
                m('chat_internal', 'Chatbot interne Quasar', 'L\'équipe interroge l\'ERP par écrit et demande des tâches courantes dans les modules connectés ; 500 réponses IA par mois ; nécessite le socle ERP', 149, { setup: 990 }),
                i('chat_internal_extra', 'Chatbot interne : réponses au-delà de 500', 'Usage supplémentaire', 15, { unit: 'bloc de 100 réponses' }),
                m('voice_internal', 'Agent vocal interne Quasar', 'L\'équipe consulte et met à jour l\'ERP à la voix depuis son espace connecté ; 500 minutes par mois ; nécessite le socle ERP', 399, { setup: 1290 }),
                i('voice_internal_min', 'Agent vocal interne : minutes au-delà de 500', 'Usage supplémentaire', 0.35, { unit: 'minute' })
            ]
        },
        {
            key: 'erp', name: 'ERP Quasar',
            note: 'Le socle (erp_core) est à prix fixe, sans rabais, plus l\'hébergement mensuel (erp_hosting). L\'hébergement comprend 5 utilisateurs actifs, 25 Go et 2 000 courriels par mois. Les lignes « au-delà » sont des tarifs d\'usage : mentionne-les dans details ; ajoute erp_extra_user en ligne mensuelle seulement si le client prévoit plus de 5 utilisateurs. Tout bloc entamé est dû en entier, le premier mois de dépassement n\'est pas facturé, le service n\'est jamais coupé automatiquement et un usage anormal se discute avant d\'ajuster le prix. Les SMS sont facturés à l\'usage, sans tarif fixé. Le socle comprend déjà tableau de bord, prospects et pipeline, fiches clients, calendrier, réservation, devis et factures : ne les vends jamais à part. Aucun autre module n\'est au catalogue pour l\'instant : si le client en veut un, ne l\'estime pas au taux horaire ; dis à Benjamin que le prix est à confirmer et mets-le dans scope.excluded.',
            items: [
                i('erp_core', 'Socle ERP Quasar — demandes, rendez-vous, devis et factures', 'Tableau de bord du jour ; demandes du formulaire et pipeline de prospects ; fiches clients ; calendrier, tâches internes et rappels simples ; réservation des premiers rendez-vous depuis le site et la fiche Google si disponible ; devis et factures, statuts et paiements reçus', 3899, { core: true }),
                i('erp_integration', 'Intégration avec un outil existant', 'Connexion à QuickBooks, Google, Stripe, un logiciel métier… (par outil)', 800, { unit: 'outil' }),
                i('erp_migration', 'Migration des données', 'Import des clients, historique et documents depuis l\'ancien système', 600, { from: true }),
                m('erp_hosting', 'Hébergement de l\'ERP', 'Serveurs, base de données, sauvegardes, sécurité, mises à jour ; 5 utilisateurs actifs, 25 Go de stockage et 2 000 courriels envoyés par mois ; clients, devis, factures et rendez-vous illimités en usage normal', 89, { core: true }),
                m('erp_extra_user', 'ERP : utilisateur actif au-delà de 5', 'Usage supplémentaire', 12, { unit: 'utilisateur / mois' }),
                m('erp_extra_storage', 'ERP : stockage au-delà de 25 Go', 'Usage supplémentaire', 10, { unit: 'bloc de 25 Go / mois' }),
                i('erp_extra_email', 'ERP : courriels au-delà de 2 000 par mois', 'Usage supplémentaire', 10, { unit: 'bloc de 1 000 courriels' })
            ]
        },
        {
            key: 'seo', name: 'SEO et visibilité locale',
            items: [
                i('seo_citations', 'Inscription aux annuaires', '30 annuaires locaux avec nom, adresse et téléphone cohérents', 399),
                i('seo_article', 'Article de blogue SEO', 'Article de 800 à 1 200 mots sur un mot-clé visé', 200, { unit: 'article' }),
                m('seo_monthly', 'Suivi SEO mensuel', 'Positions, ajustements, 2 publications Google, rapport', 349),
                m('seo_gbp_posts', 'Publications Google mensuelles', '4 publications par mois sur la fiche Google', 99)
            ]
        },
        {
            key: 'marketing', name: 'Marketing et publicité',
            note: 'Les packs Google Search et Facebook / Instagram et leur gestion sont à prix fixes, sans rabais. Budget publicitaire en sus, payé directement à Google ou à Meta ; pour Google : 600 à 1 200 $ CAD à titre indicatif pour 30 jours.',
            items: [
                i('ads_search', 'Pack Google Search — un service, une zone', 'Analyse des recherches et estimation du coût des clics ; une campagne sur le compte Google Ads du client ; mots-clés, annonces et suivi des demandes ; vérification hebdomadaire ; bilan après 30 jours (budget publicitaire en sus)', 599),
                m('ads_search_manage', 'Gestion Google Search après 30 jours', 'En option : poursuite de la gestion de la campagne (budget publicitaire en sus)', 349),
                i('ads_meta_setup', 'Pack Facebook / Instagram — un service, une zone', 'Lancement et 30 jours de gestion : audiences, visuels, pixel et suivi, ajustements, bilan après 30 jours (budget publicitaire en sus, payé à Meta)', 599),
                m('ads_meta', 'Gestion Facebook / Instagram après 30 jours', 'En option : poursuite de la gestion de la campagne (budget publicitaire en sus)', 349),
                m('ads_retargeting', 'Reciblage', 'Publicités aux visiteurs du site qui n\'ont pas encore acheté', 149),
                m('social_posts', 'Gestion des réseaux sociaux', '12 publications par mois, visuels et textes, réponses aux commentaires', 499),
                i('social_video', 'Vidéo courte (Reels / TikTok)', 'Montage d\'une vidéo de 15 à 60 secondes', 150, { unit: 'vidéo' }),
                m('newsletter', 'Infolettre mensuelle', 'Rédaction, design et envoi d\'une infolettre par mois', 249),
                i('email_campaign', 'Campagne courriel à vos contacts existants', 'Conception et envoi d\'une campagne ponctuelle à la liste de contacts du client (différent de la prospection)', 400),
                i('reviews_kit', 'Trousse d\'avis Google', 'Code QR, cartes, courriel et texto prêts à envoyer pour obtenir des avis', 450)
            ]
        },
        {
            key: 'apps', name: 'Applications mobiles et web',
            items: [
                i('app_pwa', 'Application web installable (PWA)', 'Application qui s\'installe sur le téléphone, sans passer par les magasins', 3899, { from: true }),
                i('app_native', 'Application mobile iOS et Android', 'Une seule base de code (React Native / Flutter), design sur mesure', 15000, { from: true }),
                i('app_store', 'Publication sur l\'App Store et Google Play', 'Comptes, fiches, captures, soumission et suivi', 500),
                i('app_aso', 'Optimisation des fiches (ASO)', 'Mots-clés, textes et visuels des fiches de l\'application', 400),
                i('app_push', 'Notifications push', 'Envoi de notifications aux utilisateurs', 600),
                m('app_maint', 'Maintenance de l\'application', 'Mises à jour iOS / Android, correctifs, hébergement des services', 149)
            ]
        },
        {
            key: 'ai', name: 'IA et automatisation sur mesure',
            items: [
                i('ai_flow', 'Automatisation d\'un processus', 'Un flux automatisé entre deux outils externes, hors ERP Quasar (ex. formulaire → courriel)', 600, { unit: 'flux' }),
                i('ai_docs', 'Lecture automatique de documents', 'Extraction des données de factures, formulaires ou PDF (OCR et IA)', 2500, { from: true }),
                i('ai_content', 'Générateur de contenu à votre image', 'IA calibrée sur le ton de la marque : courriels, articles, publications', 800),
                i('ai_scoring', 'Score des prospects', 'IA qui évalue les chances d\'achat de chaque prospect', 2000, { from: true })
            ]
        },
        {
            key: 'services', name: 'Services à l\'heure',
            items: [
                i('h_dev', 'Développement sur mesure', 'Programmation de fonctionnalités particulières', 125, { unit: 'heure' }),
                i('h_design', 'Design', 'Maquettes, visuels, ajustements graphiques', 110, { unit: 'heure' }),
                i('h_strategy', 'Consultation stratégique', 'Stratégie numérique, plan de croissance', 150, { unit: 'heure' }),
                i('h_training', 'Formation', 'Formation individuelle ou d\'équipe, y compris la formation à l\'ERP', 100, { unit: 'heure' })
            ]
        }
    ]),
    // How the assistant builds packs (it creates them itself from the à la carte lines)
    packs: {
        minDiscount: 10, maxDiscount: 30,
        rule: 'Les offres à prix fixe (voir les règles des catégories) gardent leur prix, sans rabais. Pour le reste, regroupe les éléments qui vont ensemble en forfaits. Plus le forfait contient d\'éléments, plus le rabais est grand (10 % pour 2 éléments, jusqu\'à 30 % pour un forfait complet). Les mensualités et les frais uniques suivent la même logique.',
        examples: [
            { name: 'Entretien du site (hébergement, maintenance, modifications)', items: ['host_site', 'host_maint', 'host_changes'], monthly: 149 }
        ]
    }
};
