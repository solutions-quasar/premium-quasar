// Starting Quasar price list: every feature à la carte (CAD, before taxes).
// Proposed on 2026-11-17, edited afterwards in ERP Ventes › Paramètres (settings/quote_catalog).
// Item: key, name, desc (what is included), why (plain sentence for the client, catalog-why.js), price (one-time) or monthly (per month), unit, setup (one-time for a monthly item), from (= "à partir de").
const i = (key, name, desc, price, extra = {}) => ({ key, name, desc, price, unit: 'forfait', ...extra });
const m = (key, name, desc, monthly, extra = {}) => ({ key, name, desc, monthly, unit: 'mois', ...extra });

const WHY = require('./catalog-why');
const withWhy = (cats) => cats.map(c => ({ ...c, items: c.items.map(o => ({ ...o, why: WHY[o.key] || '' })) }));

module.exports = {
    categories: withWhy([
        {
            key: 'site', name: 'Site web', publicFrom: 1800,
            items: [
                i('site_base', 'Site vitrine (jusqu\'à 5 pages)', 'Accueil, services, à propos, avis, contact et formulaire ; design sur mesure, adapté au mobile, une langue, SEO de base (balises, schema.org, vitesse)', 1800, { core: true }),
                i('site_page', 'Page supplémentaire', 'Une page de plus, même design (service, ville, équipe…)', 250, { unit: 'page' }),
                i('site_lang', 'Deuxième langue', 'Toutes les pages en français et en anglais, sélecteur de langue, SEO dans les deux langues', 900),
                i('site_copy', 'Rédaction des textes', 'Textes écrits par Quasar à partir d\'un court questionnaire, optimisés pour Google', 150, { unit: 'page' }),
                i('site_blog', 'Blogue / nouvelles', 'Section articles avec catégories, que le client met à jour lui-même', 600),
                i('site_gallery', 'Galerie ou portfolio', 'Réalisations, avant / après, photos filtrables', 350),
                i('site_reviews', 'Avis Google affichés sur le site', 'Avis réels synchronisés automatiquement avec la fiche Google', 250),
                i('site_form', 'Formulaire avancé', 'Formulaire en plusieurs étapes (estimation, admission, demande de prix), pièces jointes, envoi au CRM', 400),
                i('site_booking', 'Réservation en ligne sur le site', 'Bouton et calendrier de rendez-vous intégrés, liés à Google Agenda', 350),
                i('site_members', 'Espace membre / connexion', 'Comptes clients, contenu réservé, mot de passe oublié', 1500, { from: true }),
                i('site_shop', 'Boutique en ligne', 'Catalogue, panier, paiement par carte (Stripe), courriels de commande, taxes', 2500, { from: true }),
                i('site_products', 'Ajout de produits (par lot de 50)', 'Saisie des fiches produits : photos, prix, variantes', 300, { unit: 'lot de 50' }),
                i('site_payment', 'Paiement en ligne', 'Paiement de factures, dépôts ou forfaits par carte (Stripe)', 500),
                i('site_landing', 'Page de campagne (landing page)', 'Page dédiée à une offre ou une publicité, formulaire et suivi des conversions', 600),
                i('site_animations', 'Animations et effets premium', 'Transitions, défilement animé, vidéo d\'en-tête', 450),
                i('site_photos', 'Images et visuels', 'Sélection d\'images libres de droits ou visuels générés, retouchés aux couleurs de la marque', 250),
                i('site_migration', 'Migration de l\'ancien site', 'Reprise du contenu, redirections 301 pour garder le référencement', 400),
                i('site_law25', 'Conformité Loi 25', 'Bannière de témoins, politique de confidentialité, gestion du consentement', 350),
                i('site_analytics', 'Suivi et statistiques', 'Google Analytics 4, Tag Manager, pixel Meta, objectifs de conversion', 300),
                i('site_a11y', 'Accessibilité renforcée (WCAG)', 'Audit et corrections : contrastes, navigation au clavier, lecteurs d\'écran', 600),
                i('site_domain', 'Nom de domaine et courriels pro', 'Achat ou transfert du domaine, mise en place des adresses courriel (Google Workspace ou Microsoft 365)', 200)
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
                m('host_site', 'Hébergement du site', 'Hébergement rapide (CDN), certificat SSL, nom de domaine renouvelé, surveillance 24/7', 49, { core: true }),
                m('host_maint', 'Maintenance et sauvegardes', 'Mises à jour, sauvegardes, correctifs de sécurité, rapport mensuel', 69),
                m('host_changes', 'Modifications mensuelles (1 h)', 'Une heure de changements par mois : textes, photos, promotions', 79),
                m('host_priority', 'Support prioritaire', 'Réponse en 4 h ouvrables, ligne directe', 49)
            ]
        },
        {
            key: 'harper', name: 'Harper, l\'agent IA',
            items: [
                m('harper_chat', 'Harper clavardage', 'Répond aux visiteurs du site, de Messenger et d\'Instagram, jour et nuit, en français et en anglais ; 1 000 conversations par mois', 349, { setup: 399 }),
                m('harper_voice', 'Harper vocal (téléphone)', 'Répond aux appels, comprend la demande, prend les messages, transfère à un humain ; 300 minutes par mois', 449, { setup: 399 }),
                m('harper_booking', 'Harper prise de rendez-vous', 'Réserve dans Google Agenda pendant la conversation ou l\'appel, confirme et rappelle', 149, { setup: 399 }),
                m('harper_whatsapp', 'Canal WhatsApp', 'Harper répond aussi sur WhatsApp Business', 99, { setup: 199 }),
                m('harper_sms', 'Numéro texto dédié (SMS)', 'Numéro local pour les textos, enregistré auprès des opérateurs', 39, { setup: 99 }),
                m('harper_sms_ai', 'Harper par texto', 'Harper répond aux textos des clients', 99),
                m('harper_leads', 'Qualification des prospects', 'Pose les bonnes questions, note le prospect, l\'ajoute au CRM et alerte l\'équipe', 99),
                m('harper_followup', 'Relances automatiques', 'Relance les prospects qui n\'ont pas répondu, par courriel et texto', 129),
                m('harper_reminders', 'Rappels de rendez-vous', 'Rappels par texto et courriel, confirmation ou report en un clic', 49),
                m('harper_reviews', 'Demande d\'avis Google', 'Après chaque service, invite le client à laisser un avis', 79),
                m('harper_quota', '+1 000 conversations', 'Quota mensuel supplémentaire de clavardage', 99),
                m('harper_minutes', '+300 minutes d\'appels', 'Quota mensuel supplémentaire pour l\'agent vocal', 129),
                i('harper_training', 'Entraînement avancé', 'Base de connaissances étendue : documents, FAQ, listes de prix, scénarios particuliers', 500)
            ]
        },
        {
            key: 'erp', name: 'ERP / logiciel de gestion sur mesure', publicFrom: 2500,
            items: [
                i('erp_core', 'Socle ERP', 'Connexion sécurisée, rôles et permissions, tableau de bord, fiches clients, notifications, application installable (PWA)', 2500, { core: true }),
                i('erp_crm', 'CRM et pipeline de ventes', 'Prospects, étapes de vente, historique, tâches de suivi', 1500),
                i('erp_leads', 'Prospection', 'Recherche de prospects, audit de leur présence en ligne, listes d\'appels', 1500),
                i('erp_coldcall', 'Module d\'appels', 'Liste d\'appels, scripts, notes et résultats d\'appel', 1000),
                i('erp_sequences', 'Séquences courriel et texto', 'Campagnes de suivi automatiques en plusieurs étapes', 1500),
                i('erp_inbox', 'Messagerie unifiée', 'Courriel, texto, Messenger, Instagram et WhatsApp dans une seule boîte, par client', 1800),
                i('erp_calendar', 'Calendrier et réservation en ligne', 'Agenda d\'équipe, page de réservation, liens à envoyer, rappels', 1200),
                i('erp_quotes', 'Soumissions', 'Soumissions en ligne avec acceptation et signature, assistant IA, relances', 1200),
                i('erp_invoices', 'Facturation et paiement en ligne', 'Factures, taxes par province, paiement par carte, relances de paiement', 1200),
                i('erp_subs', 'Abonnements récurrents', 'Facturation mensuelle automatique, portail de paiement du client', 1000),
                i('erp_cashflow', 'Trésorerie', 'Entrées, dépenses, prévisions, catégories', 1200),
                i('erp_portal', 'Portail client', 'Espace où le client voit ses projets, documents, factures et messages', 2000),
                i('erp_projects', 'Projets et tâches', 'Projets, tâches, échéances, responsables, vue tableau', 1500),
                i('erp_time', 'Feuilles de temps', 'Heures par employé et par projet, export pour la paie', 1000),
                i('erp_team', 'Gestion d\'équipe', 'Fiches employés, horaires, disponibilités, accès', 800),
                i('erp_docs', 'Documents et signature électronique', 'Contrats, formulaires, signature en ligne, archivage', 1000),
                i('erp_inventory', 'Inventaire', 'Produits, quantités, alertes de stock, fournisseurs', 1800),
                i('erp_automations', 'Automatisations', 'Règles « quand ceci arrive, faire cela » : relances, rappels, alertes, tâches', 1500),
                i('erp_reports', 'Rapports et indicateurs', 'Tableaux de bord de ventes, activité et rentabilité, exports', 1200),
                i('erp_ai', 'Assistant IA interne', 'IA qui répond aux questions de l\'équipe à partir des données de l\'entreprise', 1500),
                i('erp_integration', 'Intégration avec un outil existant', 'Connexion à QuickBooks, Google, Stripe, un logiciel métier… (par outil)', 800, { unit: 'outil' }),
                i('erp_migration', 'Migration des données', 'Import des clients, historique et documents depuis l\'ancien système', 600, { from: true }),
                i('erp_training', 'Formation de l\'équipe', 'Séance de 2 h, guide d\'utilisation', 300),
                m('erp_hosting', 'Hébergement de l\'ERP', 'Serveurs, base de données, sauvegardes, sécurité, mises à jour', 99, { core: true }),
                m('erp_user', 'Utilisateur ERP', 'Par utilisateur actif', 15, { unit: 'utilisateur / mois' })
            ]
        },
        {
            key: 'seo', name: 'SEO et visibilité locale',
            items: [
                i('seo_audit', 'Audit SEO', 'Analyse du site, des concurrents et des mots-clés, plan d\'action', 399),
                i('seo_onsite', 'Optimisation SEO du site', 'Mots-clés par page, balises, schema.org, maillage, vitesse', 699),
                i('seo_gbp', 'Fiche Google (Google Business)', 'Création ou optimisation : catégories, services, photos, horaires, premières publications', 499),
                i('seo_citations', 'Inscription aux annuaires', '30 annuaires locaux avec nom, adresse et téléphone cohérents', 399),
                i('seo_local_page', 'Page locale par ville', 'Page optimisée pour une ville ou un secteur desservi', 250, { unit: 'page' }),
                i('seo_article', 'Article de blogue SEO', 'Article de 800 à 1 200 mots sur un mot-clé visé', 200, { unit: 'article' }),
                m('seo_monthly', 'Suivi SEO mensuel', 'Positions, ajustements, 2 publications Google, rapport', 349),
                m('seo_gbp_posts', 'Publications Google mensuelles', '4 publications par mois sur la fiche Google', 99)
            ]
        },
        {
            key: 'marketing', name: 'Marketing et publicité',
            items: [
                i('ads_google_setup', 'Campagne Google Ads : mise en place', 'Recherche de mots-clés, annonces, suivi des conversions', 600),
                m('ads_google', 'Gestion Google Ads', 'Optimisation continue et rapport mensuel (budget publicitaire en sus)', 399),
                i('ads_meta_setup', 'Campagne Facebook / Instagram : mise en place', 'Audiences, visuels, pixel et suivi', 500),
                m('ads_meta', 'Gestion publicité Facebook / Instagram', 'Optimisation continue et rapport mensuel (budget publicitaire en sus)', 349),
                m('ads_retargeting', 'Reciblage', 'Publicités aux visiteurs du site qui n\'ont pas encore acheté', 149),
                m('social_posts', 'Gestion des réseaux sociaux', '12 publications par mois, visuels et textes, réponses aux commentaires', 499),
                i('social_video', 'Vidéo courte (Reels / TikTok)', 'Montage d\'une vidéo de 15 à 60 secondes', 150, { unit: 'vidéo' }),
                m('newsletter', 'Infolettre mensuelle', 'Rédaction, design et envoi d\'une infolettre par mois', 249),
                i('email_campaign', 'Campagne courriel', 'Conception et envoi d\'une campagne ponctuelle', 400),
                i('reviews_kit', 'Trousse d\'avis Google', 'Code QR, cartes, courriel et texto prêts à envoyer pour obtenir des avis', 450),
                i('tracking', 'Suivi des conversions et du rendement', 'Tableau de bord : d\'où viennent les clients et combien ils rapportent', 500)
            ]
        },
        {
            key: 'apps', name: 'Applications mobiles et web',
            items: [
                i('app_pwa', 'Application web installable (PWA)', 'Application qui s\'installe sur le téléphone, sans passer par les magasins', 4000, { from: true }),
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
                i('ai_flow', 'Automatisation d\'un processus', 'Un flux automatisé entre deux outils (ex. formulaire → CRM → courriel)', 600, { unit: 'flux' }),
                i('ai_docs', 'Lecture automatique de documents', 'Extraction des données de factures, formulaires ou PDF (OCR et IA)', 2500, { from: true }),
                i('ai_content', 'Générateur de contenu à votre image', 'IA calibrée sur le ton de la marque : courriels, articles, publications', 800),
                i('ai_scoring', 'Score des prospects', 'IA qui évalue les chances d\'achat de chaque prospect', 2000, { from: true }),
                i('ai_kb', 'Base de connaissances interne', 'IA qui répond aux employés à partir des procédures et documents', 1500)
            ]
        },
        {
            key: 'services', name: 'Services à l\'heure',
            items: [
                i('h_dev', 'Développement sur mesure', 'Programmation de fonctionnalités particulières', 125, { unit: 'heure' }),
                i('h_design', 'Design', 'Maquettes, visuels, ajustements graphiques', 110, { unit: 'heure' }),
                i('h_strategy', 'Consultation stratégique', 'Stratégie numérique, plan de croissance', 150, { unit: 'heure' }),
                i('h_training', 'Formation', 'Formation individuelle ou d\'équipe', 100, { unit: 'heure' }),
                i('h_bank', 'Banque de 10 heures', 'Heures prépayées, valides 12 mois, tous services', 1100)
            ]
        }
    ]),
    // How the assistant builds packs (it creates them itself from the à la carte lines)
    packs: {
        minDiscount: 10, maxDiscount: 30,
        rule: 'Regroupe les éléments qui vont ensemble en forfaits. Plus le forfait contient d\'éléments, plus le rabais est grand (10 % pour 2 éléments, jusqu\'à 30 % pour un forfait complet). Les mensualités et les frais uniques suivent la même logique.',
        examples: [
            { name: 'Harper complet (clavardage + vocal + rendez-vous)', items: ['harper_chat', 'harper_voice', 'harper_booking'], monthly: 677, setup: 799 },
            { name: 'SEO local complet (audit, site, fiche Google, annuaires)', items: ['seo_audit', 'seo_onsite', 'seo_gbp', 'seo_citations'], price: 1699 },
            { name: 'Entretien du site (hébergement, maintenance, modifications)', items: ['host_site', 'host_maint', 'host_changes'], monthly: 149 }
        ]
    }
};
