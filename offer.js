/**
 * The Quasar offer on the public site. Each page lists its cards: <div data-offer="site_launch site_service_page"></div>
 * (data-offer-compact folds everything but the price, hosting and summary, data-offer-images shows offer-img/<key>.webp on top of each card).
 * Texts live here (fr / en). Prices come from the ERP price list (Ventes › Paramètres) via /api/quotes/catalog/offer;
 * PRICES below is only the fallback when the API can't be reached. In texts, {key} is replaced by that item's price.
 */
(function () {
    var PRICES = {
        site_launch: { price: 2499 }, site_service_page: { price: 799 }, ads_search: { price: 599 }, ads_search_manage: { monthly: 349 }, erp_core: { price: 3899 },
        chat_site: { monthly: 99, setup: 590 }, chat_site_extra: { price: 10 }, voice_site: { monthly: 299, setup: 790 }, voice_site_min: { price: 0.35 }, assist_booking: { monthly: 49, setup: 399 },
        chat_internal: { monthly: 149, setup: 990 }, chat_internal_extra: { price: 15 }, voice_internal: { monthly: 399, setup: 1290 }, voice_internal_min: { price: 0.35 },
        host_site: { monthly: 49 }, erp_hosting: { monthly: 89 }, erp_extra_user: { monthly: 12 }, erp_extra_storage: { monthly: 10 }, erp_extra_email: { price: 10 }, domain: { price: 49 }, domain_transfer: { price: 79 }, mailbox: { price: 99 }, mailbox_migration: { price: 149 },
        outreach_essential: { monthly: 490, setup: 790 }, outreach_growth: { monthly: 890, setup: 790 }, outreach_scale: { monthly: 1490, setup: 790 }
    };
    var FIXED = { fr: 'Prix fixe', en: 'Fixed price' };
    // blocks: [title, paragraph]; more: [text, item key the text depends on]
    var OFFER = {
        site_launch: {
            fr: {
                title: 'Site web bilingue + SEO de lancement', unit: FIXED.fr,
                intro: 'Présentez votre entreprise en français et en anglais, mettez en valeur votre service phare et facilitez les demandes de devis et les prises de rendez-vous.',
                list: [
                    'Quatre pages principales en français et en anglais — Accueil, À propos, Contact et une page dédiée à votre service phare.',
                    'Rédaction dans les deux langues, design adapté aux mobiles et optimisation SEO pour votre service principal et un marché local.',
                    'Un formulaire bilingue sur la page Contact, accessible depuis les autres pages, et une intégration standard de votre outil de réservation au besoin.',
                    'Jusqu’à deux pages légales en complément, intégrées dans les deux langues à partir des textes que vous fournissez.',
                    'Affichage de vos avis Google sur le site.',
                    'Deux séries de révisions sur le design et le contenu.',
                    'Optimisation des titres, des contenus, des images et des liens entre les pages. Vérification de la vitesse, de l’affichage mobile et des réglages d’indexation.',
                    'Jusqu’à 20 redirections en cas de refonte.',
                    'Création ou optimisation d’une fiche Google Business Profile si votre entreprise est éligible, avec accompagnement à la validation et ajout des liens vers le site et la réservation lorsque l’option est disponible.',
                    'Configuration de Google Search Console et soumission du sitemap. Suivi de l’indexation, des impressions, des clics et des positions moyennes.',
                    'Configuration de Google Analytics 4, relié à Search Console, pour mesurer le trafic et jusqu’à trois actions clés, comme un formulaire envoyé, un clic pour appeler ou une réservation confirmée si votre outil permet de la mesurer.',
                    'Relevé initial selon les données disponibles et premier bilan 30 jours après la mise en ligne, couvrant jusqu’à 10 recherches prioritaires au total dans les deux langues, les actions mesurées sur le site et les interactions avec votre fiche Google.'
                ],
                blocks: [['Ce que cela change pour vous', 'Vos prospects comprennent rapidement ce que vous proposez et peuvent vous contacter dans la langue de leur choix. Le premier bilan vous montre sur quelles recherches le site apparaît et quelles actions les visiteurs effectuent.']],
                more: [['<strong>Hébergement du site</strong> — {host_site} par mois.', 'host_site']]
            },
            en: {
                title: 'Bilingual website + launch SEO', unit: FIXED.en,
                intro: 'Present your business in French and English, highlight your main service and make it easy to request a quote or book an appointment.',
                list: [
                    'Four main pages in French and English — Home, About, Contact and a page dedicated to your main service.',
                    'Copywriting in both languages, mobile-friendly design and SEO for your main service and one local market.',
                    'A bilingual form on the Contact page, reachable from the other pages, and a standard integration of your booking tool if needed.',
                    'Up to two additional legal pages, added in both languages from the texts you provide.',
                    'Your Google reviews displayed on the site.',
                    'Two rounds of revisions on design and content.',
                    'Optimization of titles, content, images and links between pages. Checks on speed, mobile display and indexing settings.',
                    'Up to 20 redirects for a redesign.',
                    'Creation or optimization of a Google Business Profile if your business is eligible, with help through verification and links to your site and booking when the option is available.',
                    'Google Search Console setup and sitemap submission. Tracking of indexing, impressions, clicks and average positions.',
                    'Google Analytics 4 setup, linked to Search Console, to measure traffic and up to three key actions, such as a form sent, a click to call or a confirmed booking if your tool can measure it.',
                    'Initial snapshot based on available data and a first report 30 days after launch, covering up to 10 priority searches in total across both languages, the actions measured on the site and interactions with your Google profile.'
                ],
                blocks: [['What it changes for you', 'Your prospects quickly understand what you offer and can contact you in the language they prefer. The first report shows which searches the site appears for and what visitors do.']],
                more: [['<strong>Website hosting</strong> — {host_site} per month.', 'host_site']]
            }
        },
        site_service_page: {
            fr: { tag: 'Option', title: 'Page de service supplémentaire', unit: 'par page bilingue · Prix fixe', intro: 'Donnez à un autre service important sa propre page pour répondre aux recherches de vos prospects et les orienter vers une demande de devis ou un rendez-vous.', text: 'Chaque page comprend la rédaction en français et en anglais, l’optimisation SEO, l’intégration au site et les liens vers le formulaire de contact ou la réservation. Vous pouvez commander ces pages avec votre site ou les ajouter plus tard.' },
            en: { tag: 'Option', title: 'Additional service page', unit: 'per bilingual page · Fixed price', intro: 'Give another important service its own page to match what your prospects search for and lead them to a quote request or an appointment.', text: 'Each page includes copywriting in French and English, SEO, integration into the site and links to the contact form or booking. You can order these pages with your site or add them later.' }
        },
        domain: {
            fr: { tag: 'Option', title: 'Nom de domaine géré par Quasar', from: true, per: ' par an', text: 'Quasar achète votre nom de domaine chez Namecheap, le connecte à votre site et gère son renouvellement. Le tarif est confirmé avant l’achat selon le nom et l’extension choisis.', more: [['<strong>Transfert vers votre compte ou celui d’un autre prestataire</strong> — à partir de {domain_transfer}. Ce montant couvre la préparation et l’accompagnement au transfert. Les éventuels frais du fournisseur destinataire s’ajoutent.', 'domain_transfer']] },
            en: { tag: 'Option', title: 'Domain name managed by Quasar', from: true, per: ' per year', text: 'Quasar buys your domain name from Namecheap, connects it to your site and manages its renewal. The price is confirmed before purchase based on the name and extension chosen.', more: [['<strong>Transfer to your account or another provider’s</strong> — from {domain_transfer}. This covers preparation and help with the transfer. Any fees from the receiving provider are extra.', 'domain_transfer']] }
        },
        mailbox: {
            fr: { tag: 'Option', title: 'Boîte courriel professionnelle', from: true, per: ' par an pour une boîte', text: 'Quasar souscrit et configure votre messagerie chez Namecheap. Vous obtenez une adresse à votre nom de domaine, comme contact@votreentreprise.ca. La configuration de l’authentification et les tests d’envoi et de réception sont inclus.', more: [['<strong>Reprise ou migration de la boîte vers votre compte ou un autre fournisseur</strong> — à partir de {mailbox_migration} par boîte. Le tarif est confirmé selon le volume de courriels à transférer et la configuration de destination. Le nouvel abonnement est facturé séparément.', 'mailbox_migration']] },
            en: { tag: 'Option', title: 'Professional mailbox', from: true, per: ' per year for one mailbox', text: 'Quasar subscribes to and sets up your email with Namecheap. You get an address at your own domain, such as contact@yourbusiness.ca. Authentication setup and sending and receiving tests are included.', more: [['<strong>Mailbox takeover or migration to your account or another provider</strong> — from {mailbox_migration} per mailbox. The price is confirmed based on the volume of email to transfer and the destination setup. The new subscription is billed separately.', 'mailbox_migration']] }
        },
        ads_search: {
            fr: {
                title: 'Pack Google Search — un service, une zone', unit: 'Lancement et 30 jours de gestion',
                intro: 'Présentez un service précis aux personnes qui le recherchent déjà sur Google. Vos annonces dirigent les prospects vers la page du service pour leur permettre de vous contacter.',
                list: [
                    'Analyse des recherches et estimation du coût des clics avant le lancement.',
                    'Création d’une campagne Google Search pour un service dans une zone géographique, sur votre compte Google Ads.',
                    'Sélection des mots-clés, rédaction des annonces et configuration du suivi des demandes.',
                    'Vérification hebdomadaire des recherches qui déclenchent les annonces et ajustements de la campagne.',
                    'Bilan après 30 jours sur les dépenses, les demandes mesurées et leur qualité selon vos retours.'
                ],
                blocks: [['Budget publicitaire indicatif', '600 à 1 200 $ CAD pour 30 jours, payé directement à Google. Le budget est défini avec vous selon le service et la zone ciblés.']],
                more: [['Gestion après les 30 premiers jours — {ads_search_manage} par mois, en option.', 'ads_search_manage']]
            },
            en: {
                title: 'Google Search package — one service, one area', unit: 'Launch and 30 days of management',
                intro: 'Present a specific service to people already searching for it on Google. Your ads lead prospects to the service page so they can contact you.',
                list: [
                    'Search analysis and estimated cost per click before launch.',
                    'Creation of one Google Search campaign for one service in one geographic area, on your Google Ads account.',
                    'Keyword selection, ad writing and tracking setup for requests.',
                    'Weekly review of the searches that trigger the ads and campaign adjustments.',
                    'Report after 30 days on spending, measured requests and their quality based on your feedback.'
                ],
                blocks: [['Indicative ad budget', '$600 to $1,200 CAD for 30 days, paid directly to Google. The budget is set with you based on the service and area targeted.']],
                more: [['Management after the first 30 days — {ads_search_manage} per month, optional.', 'ads_search_manage']]
            }
        },
        outreach_essential: {
            noImg: true,
            fr: {
                title: 'Prospection commerciale par courriel', from: true, plans: true,
                intro: 'Développez votre clientèle grâce à des campagnes de prospection commerciale ciblées, entièrement gérées par Solutions Quasar.',
                list: ['Définition de la clientèle cible.', 'Recherche et sélection des prospects.', 'Vérification des coordonnées professionnelles.', 'Création de messages personnalisés.', 'Configuration des campagnes de prospection.', 'Envoi depuis votre adresse courriel professionnelle.', 'Gestion des séquences de relance.', 'Surveillance de la délivrabilité.', 'Suivi des réponses et opportunités commerciales.', 'Transmission des prospects intéressés.', 'Optimisation continue des campagnes.', 'Rapports de performance.'],
                blocks: [['Liste de prospects', 'Fournie par Quasar à partir de sources publiques, incluse. Une base de données spécialisée peut être ajoutée au besoin et avec votre accord, en sus.'], ['Sans logiciel', 'Les campagnes sont entièrement administrées par Solutions Quasar. Aucun logiciel supplémentaire à installer ou à apprendre.']],
                more: [['<strong>Forfait Essential</strong> — {outreach_essential} par mois : jusqu’à 200 nouveaux prospects et 600 courriels par mois, 1 campagne, rapport mensuel.', 'outreach_essential'],
                    ['<strong>Forfait Growth</strong> — {outreach_growth} par mois : jusqu’à 400 nouveaux prospects et 1 200 courriels par mois, 2 campagnes, rapport aux deux semaines.', 'outreach_growth'],
                    ['<strong>Forfait Scale</strong> — {outreach_scale} par mois : jusqu’à 800 nouveaux prospects et 2 400 courriels par mois, 4 campagnes, rapport hebdomadaire.', 'outreach_scale']],
                note: 'Une campagne vise une clientèle et utilise une adresse d’envoi, avec un courriel et jusqu’à deux relances par prospect. Les volumes sont des maximums mensuels, non reportables. Les forfaits Growth et Scale demandent deux et quatre adresses d’envoi, en sus si vous ne les avez pas. Les campagnes sont réalisées dans le respect des règles antipourriel applicables. Aucun nombre de réponses ou de clients acquis n’est garanti.'
            },
            en: {
                title: 'Managed email outreach', from: true, plans: true,
                intro: 'Grow your clientele with targeted sales outreach campaigns, fully managed by Solutions Quasar.',
                list: ['Definition of your target clientele.', 'Prospect research and selection.', 'Verification of business contact details.', 'Personalized message writing.', 'Outreach campaign setup.', 'Sending from your business email address.', 'Follow-up sequence management.', 'Deliverability monitoring.', 'Tracking of replies and sales opportunities.', 'Hand-off of interested prospects.', 'Ongoing campaign optimization.', 'Performance reports.'],
                blocks: [['Prospect list', 'Provided by Quasar from public sources, included. A specialized database can be added if needed and with your approval, at extra cost.'], ['No software', 'Campaigns are fully run by Solutions Quasar. No extra software to install or learn.']],
                more: [['<strong>Essential plan</strong> — {outreach_essential} per month: up to 200 new prospects and 600 emails per month, 1 campaign, monthly report.', 'outreach_essential'],
                    ['<strong>Growth plan</strong> — {outreach_growth} per month: up to 400 new prospects and 1,200 emails per month, 2 campaigns, report every two weeks.', 'outreach_growth'],
                    ['<strong>Scale plan</strong> — {outreach_scale} per month: up to 800 new prospects and 2,400 emails per month, 4 campaigns, weekly report.', 'outreach_scale']],
                note: 'One campaign targets one clientele and uses one sending address, with one email and up to two follow-ups per prospect. Volumes are monthly maximums and do not roll over. The Growth and Scale plans need two and four sending addresses, extra if you do not have them. Campaigns follow applicable anti-spam rules. No number of replies or new clients is guaranteed.'
            }
        },
        erp_core: {
            fr: {
                title: 'Socle ERP Quasar — demandes, rendez-vous, devis et factures', unit: FIXED.fr,
                intro: 'Gérez vos demandes clients au même endroit, du premier contact au suivi du paiement.',
                list: [
                    'Tableau de bord avec les rendez-vous du jour, les nouvelles demandes, les devis et factures à envoyer et le total des paiements à recevoir.',
                    'Réception des demandes du formulaire de contact et suivi des prospects dans un pipeline simple, de la nouvelle demande au devis accepté.',
                    'Fiches clients regroupant leurs coordonnées, demandes, devis et factures.',
                    'Calendrier pour organiser vos rendez-vous clients et vos tâches internes, avec rappels simples.',
                    'Calendrier de réservation configurable pour les premiers rendez-vous, accessible depuis votre site et depuis votre fiche Google lorsque l’option est disponible.',
                    'Création et envoi des devis et des factures, suivi de leurs statuts et enregistrement des paiements reçus.'
                ],
                blocks: [['Ce que cela change pour vous', 'Vous voyez qui rappeler, quels devis envoyer et quels paiements restent à recevoir. Votre équipe retrouve l’historique de chaque client au même endroit.']],
                more: [['<strong>Hébergement de l’ERP</strong> — {erp_hosting} par mois.', 'erp_hosting'],
                    ['<strong>Inclus dans l’hébergement</strong> — 5 utilisateurs actifs, 25 Go de stockage et 2 000 courriels envoyés par mois. Clients, devis, factures et rendez-vous illimités en usage normal. Les SMS sont facturés à l’usage.', 'erp_hosting'],
                    ['Au-delà de 5 utilisateurs, {erp_extra_user} par utilisateur par mois.', 'erp_extra_user'],
                    ['Au-delà de 25 Go, {erp_extra_storage} par mois par bloc de 25 Go.', 'erp_extra_storage'],
                    ['Au-delà de 2 000 courriels par mois, {erp_extra_email} par bloc de 1 000.', 'erp_extra_email']],
                note: 'Tout bloc entamé est dû en entier. Le premier mois de dépassement n’est pas facturé et le service n’est jamais coupé automatiquement.'
            },
            en: {
                title: 'Quasar ERP core — requests, appointments, quotes and invoices', unit: FIXED.en,
                intro: 'Manage your client requests in one place, from first contact to payment tracking.',
                list: [
                    'Dashboard with today’s appointments, new requests, quotes and invoices to send and total payments to receive.',
                    'Contact form requests and prospects tracked in a simple pipeline, from new request to accepted quote.',
                    'Client records that bring together contact details, requests, quotes and invoices.',
                    'Calendar to organize client appointments and internal tasks, with simple reminders.',
                    'Configurable booking calendar for first appointments, reachable from your site and from your Google profile when the option is available.',
                    'Creation and sending of quotes and invoices, status tracking and recording of payments received.'
                ],
                blocks: [['What it changes for you', 'You see who to call back, which quotes to send and which payments are still due. Your team finds each client’s history in one place.']],
                more: [['<strong>ERP hosting</strong> — {erp_hosting} per month.', 'erp_hosting'],
                    ['<strong>Included in hosting</strong> — 5 active users, 25 GB of storage and 2,000 emails sent per month. Unlimited clients, quotes, invoices and appointments under normal use. Texts are billed by usage.', 'erp_hosting'],
                    ['Beyond 5 users, {erp_extra_user} per user per month.', 'erp_extra_user'],
                    ['Beyond 25 GB, {erp_extra_storage} per month per 25 GB block.', 'erp_extra_storage'],
                    ['Beyond 2,000 emails per month, {erp_extra_email} per block of 1,000.', 'erp_extra_email']],
                note: 'Any block started is billed in full. The first month over the limits is not billed, and service is never cut off automatically.'
            }
        },
        chat_site: {
            fr: { title: 'Chatbot bilingue du site web', text: 'Le chatbot répond aux questions des visiteurs en français et en anglais à partir des informations validées par votre entreprise. Il les oriente vers le bon service et, lorsqu’une demande nécessite un suivi, recueille leurs coordonnées et résume l’échange. Si le socle ERP Quasar est connecté, la demande est ajoutée à votre pipeline de prospects.', blocks: [['Usage inclus', '500 réponses IA par mois.']], more: [['Au-delà, {chat_site_extra} par bloc de 100 réponses.', 'chat_site_extra']] },
            en: { title: 'Bilingual website chatbot', text: 'The chatbot answers visitors’ questions in French and English using information approved by your business. It guides them to the right service and, when a request needs follow-up, collects their contact details and summarizes the conversation. If the Quasar ERP core is connected, the request is added to your prospect pipeline.', blocks: [['Included usage', '500 AI replies per month.']], more: [['Beyond that, {chat_site_extra} per block of 100 replies.', 'chat_site_extra']] }
        },
        voice_site: {
            fr: { title: 'Agent vocal bilingue du site web', text: 'Vos visiteurs cliquent sur « Parler à l’assistant » et posent leurs questions à voix haute depuis leur navigateur. L’agent répond en français ou en anglais et peut afficher un lien vers le service ou le formulaire approprié.', blocks: [['Usage inclus', '500 minutes par mois. Chaque session vocale connectée est arrondie à la minute supérieure.']], more: [['Au-delà, {voice_site_min} par minute.', 'voice_site_min']] },
            en: { title: 'Bilingual website voice agent', text: 'Your visitors click “Talk to the assistant” and ask their questions out loud from their browser. The agent answers in French or English and can show a link to the right service or form.', blocks: [['Included usage', '500 minutes per month. Each connected voice session is rounded up to the next minute.']], more: [['Beyond that, {voice_site_min} per minute.', 'voice_site_min']] }
        },
        assist_booking: {
            fr: { tag: 'Option', title: 'Prise de rendez-vous par le chat ou la voix', text: 'L’assistant propose les créneaux disponibles et envoie un lien de confirmation par courriel ou par SMS. Le créneau est réservé pendant 15 minutes. Quand le visiteur clique sur le lien, le rendez-vous est confirmé. Passé ce délai, le créneau redevient disponible et la demande reste dans la section « RDV non confirmés » pour un éventuel rappel.', blocks: [['Facturation', 'L’option est facturée une seule fois lorsque le chatbot et l’agent vocal utilisent le même calendrier et le même parcours de réservation. Les SMS sont facturés à l’usage.']] },
            en: { tag: 'Option', title: 'Appointment booking by chat or voice', text: 'The assistant offers available times and sends a confirmation link by email or text. The time is held for 15 minutes. When the visitor clicks the link, the appointment is confirmed. After that, the time becomes available again and the request stays in the “Unconfirmed appointments” section for a possible callback.', blocks: [['Billing', 'The option is billed only once when the chatbot and the voice agent use the same calendar and booking flow. Texts are billed by usage.']] }
        },
        chat_internal: {
            fr: { title: 'Chatbot interne Quasar', text: 'Votre équipe peut interroger l’ERP par écrit et lui demander d’effectuer des tâches courantes dans les modules connectés. Par exemple, consulter les rendez-vous du jour, mettre à jour un prospect ou préparer un devis.', blocks: [['Usage inclus', '500 réponses IA par mois.']], more: [['Au-delà, {chat_internal_extra} par bloc de 100 réponses.', 'chat_internal_extra']] },
            en: { title: 'Quasar internal chatbot', text: 'Your team can query the ERP in writing and ask it to carry out everyday tasks in the connected modules. For example, check today’s appointments, update a prospect or prepare a quote.', blocks: [['Included usage', '500 AI replies per month.']], more: [['Beyond that, {chat_internal_extra} per block of 100 replies.', 'chat_internal_extra']] }
        },
        voice_internal: {
            fr: { title: 'Agent vocal interne Quasar', text: 'Votre équipe peut consulter et mettre à jour l’ERP à la voix depuis son espace connecté. Elle peut par exemple dicter une note après un rendez-vous, retrouver une demande client ou demander de déplacer une tâche.', blocks: [['Usage inclus', '500 minutes par mois. Chaque session vocale connectée est arrondie à la minute supérieure.']], more: [['Au-delà, {voice_internal_min} par minute.', 'voice_internal_min']] },
            en: { title: 'Quasar internal voice agent', text: 'Your team can view and update the ERP by voice from their signed-in workspace. For example, they can dictate a note after an appointment, find a client request or ask to move a task.', blocks: [['Included usage', '500 minutes per month. Each connected voice session is rounded up to the next minute.']], more: [['Beyond that, {voice_internal_min} per minute.', 'voice_internal_min']] }
        }
    };
    var T = {
        fr: {
            included: 'Ce qui est inclus', details: 'Voir les détails', from: 'À partir de ', setup: ' de mise en service', month: ' par mois', all: 'Voir toute l’offre', cta: 'Discuter de mon projet',
            access: ['Accès aux assistants internes', 'Les deux assistants internes nécessitent le socle ERP Quasar. Ils respectent les autorisations de chaque membre de l’équipe dans les modules connectés. Les données sensibles sont exclues de leur accès, y compris pour les administrateurs. Les actions sont journalisées et les opérations à conséquence, comme un envoi ou une suppression, demandent une validation explicite.'],
            fine: 'Tous les tarifs sont en dollars canadiens, taxes en sus. Les frais de mise en service sont payés une seule fois. Les abonnements et les frais d’utilisation sont indiqués pour chaque offre.'
        },
        en: {
            included: 'What is included', details: 'See details', from: 'From ', setup: ' setup', month: ' per month', all: 'See the full offer', cta: 'Discuss my project',
            access: ['Access to internal assistants', 'Both internal assistants require the Quasar ERP core. They follow each team member’s permissions in the connected modules. Sensitive data is excluded from their access, including for administrators. Actions are logged, and operations with consequences, such as sending or deleting, require explicit approval.'],
            fine: 'All prices are in Canadian dollars, plus taxes. Setup fees are paid once. Subscriptions and usage fees are shown for each offer.'
        }
    };

    var lang = function () {
        var htmlLang = (document.documentElement.lang || '').toLowerCase();
        if (htmlLang.indexOf('fr') === 0) return 'fr';
        if (htmlLang.indexOf('en') === 0 && document.documentElement.dataset.ssr === '1') return 'en';
        try { return localStorage.getItem('lang') === 'fr' ? 'fr' : 'en'; } catch (_) { return 'en'; }
    };
    var money = function (n, l) {
        var v = Number(n).toLocaleString(l === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
        return l === 'fr' ? v + ' $ CAD' : '$' + v + ' CAD';
    };
    var amount = function (k, l) { var p = PRICES[k]; return money(p.monthly != null ? p.monthly : p.price, l); };

    var style = document.createElement('style');
    style.textContent =
        '.of-section{padding:var(--section-pad,5rem) 0}.of-head{text-align:center;max-width:760px;margin:0 auto 2.5rem}.of-head h1,.of-head h2{font-size:var(--h2);line-height:1.2;margin:.5rem 0 1rem}.of-head p{color:var(--text-muted)}' +
        '.of-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:1.25rem}' +
        '.of-card,.of-access{background:var(--bg-card);border:1px solid var(--border-subtle);border-radius:16px;padding:clamp(1.25rem,3vw,2rem);color:var(--text-main)}.of-wide{grid-column:1/-1}.of-wide:not(.of-opt){border-color:var(--border-gold)}' +
        '[data-offer-images] .of-grid:has(details[open]){align-items:start}.of-card{overflow:hidden}.of-cover{position:relative;margin:-1.5rem -1.5rem 1.4rem}.of-img{display:block;width:100%;height:170px;object-fit:cover}' +
        '.of-noimg{background:radial-gradient(circle at 75% 20%,rgba(223,165,58,.35),transparent 60%),#0d0e11}' +
        '.of-cover-text{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;padding:1.1rem 1.5rem;background:linear-gradient(to top,rgba(10,11,14,.95),rgba(10,11,14,.7) 35%,rgba(10,11,14,0) 80%)}.of-cover-text h3{margin:.15rem 0 0;font-size:1.2rem;color:#fff;text-shadow:0 2px 12px #000}' +
        '[data-offer-images] .of-grid{grid-template-columns:repeat(6,minmax(0,1fr));gap:2rem}[data-offer-images] .of-card{grid-column:span 2}[data-offer-images] .of-card{padding:1.5rem;font-size:.95rem}[data-offer-images] .of-price{font-size:1.25rem}[data-offer-images] .of-card li{padding-top:.5rem;padding-bottom:.5rem}[data-offer-images]~.of-fine{margin-top:3rem}[data-offer-images] .of-access{margin:2rem auto 0;max-width:900px;text-align:center;background:none;border:0;padding:0}' +
        '@media(min-width:1051px){[data-offer-images] .of-card:nth-last-child(2):nth-child(3n+1){grid-column:2/span 2}}@media(max-width:1050px){[data-offer-images] .of-card{grid-column:auto}[data-offer-images] .of-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:700px){[data-offer-images] .of-grid{grid-template-columns:minmax(0,1fr)}}' +
        '.of-card>h3{font-size:1.35rem;line-height:1.3;margin:.2rem 0 .75rem}.of-tag{color:var(--gold);font-size:.8rem;text-transform:uppercase;letter-spacing:.08em}' +
        '.of-price{font-size:1.4rem;font-weight:800;color:var(--gold-light);line-height:1.3}.of-price small{display:block;font-size:.95rem;font-weight:400;color:var(--text-muted)}' +
        '.of-card p{margin-top:.9rem;line-height:1.55}.of-card p.of-soft,.of-access p{color:var(--text-muted)}.of-card p strong,.of-access strong{color:var(--gold-light)}' +
        '.of-card h4,.of-card summary{margin-top:1.25rem;color:var(--gold);font-size:1rem;font-weight:600}.of-card summary{cursor:pointer}' +
        '.of-card ul{list-style:none;margin:.75rem 0 0;padding:0}.of-wide ul{columns:2;column-gap:2rem}@media(max-width:860px){.of-wide ul{columns:1}}' +
        '.of-card li{position:relative;padding:.4rem 0 .4rem 1.6rem;line-height:1.5;break-inside:avoid}.of-card li::before{content:"✓";position:absolute;left:0;color:var(--gold)}' +
        '.of-access{margin-top:1.25rem}.of-access p{margin-top:.5rem;line-height:1.55}.of-fine{text-align:center;color:var(--text-muted);font-size:.9rem;margin:1.75rem auto 0;max-width:760px}.of-all{text-align:center;margin-top:1rem}.of-all a:not(.btn-primary){color:var(--gold)}';
    document.head.appendChild(style);

    function rest(o, list, more, l) {
        return (list ? '<h4>' + T[l].included + '</h4>' + list : '') +
            (o.blocks || []).map(function (b) { return '<p class="of-soft"><strong>' + b[0] + '</strong> — ' + b[1] + '</p>'; }).join('') +
            more.map(function (m) { return '<p class="of-soft">' + m + '</p>'; }).join('') + (o.note ? '<p class="of-soft">' + o.note + '</p>' : '');
    }
    function fold(html, l) { return html ? '<details><summary>' + T[l].details + '</summary>' + html + '</details>' : ''; }

    function card(k, l, compact, images, n) {
        var o = OFFER[k] && OFFER[k][l], p = PRICES[k];
        if (!o || !p) return '';
        var wide = !compact && (o.list || k === 'site_service_page');
        var price = p.monthly != null
            ? (p.setup ? money(p.setup, l) + T[l].setup + '<br>+ ' : '') + (o.from ? T[l].from.toLowerCase() : '') + money(p.monthly, l) + T[l].month
            : (o.from ? T[l].from : '') + money(p.price, l) + (o.per || '');
        var list = o.list ? '<ul>' + o.list.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '';
        var more = (o.more || []).filter(function (m) { return PRICES[m[1]]; }).map(function (m) { return m[0].replace('{' + m[1] + '}', amount(m[1], l)); });
        var hosting = o.more && PRICES[o.more[0][1]] && /^(host_site|erp_hosting)$/.test(o.more[0][1]);
        return '<article class="of-card' + (wide ? ' of-wide' + (o.list ? '' : ' of-opt') : '') + '" id="' + k + '">' +
            (images ? '<div class="of-cover' + (OFFER[k].noImg ? ' of-noimg' : '') + '">' + (OFFER[k].noImg ? '<div class="of-img"></div>' : '<img class="of-img" src="/offer-img/' + k + '-800.webp" srcset="/offer-img/' + k + '-800.webp 800w, /offer-img/' + k + '.webp 1600w" sizes="(max-width:700px) 100vw, (max-width:1050px) 50vw, 480px" width="1600" height="628" alt="' + o.title.replace(/"/g, '&quot;') + '"' + (n ? ' loading="lazy" decoding="async"' : ' fetchpriority="high" decoding="async"') + '>') + '<div class="of-cover-text">' : '') +
            (o.tag ? '<span class="of-tag">' + o.tag + '</span>' : '') + '<h3>' + o.title + '</h3>' + (images ? '</div></div>' : '') +
            '<div class="of-price">' + price + (o.unit ? '<small>' + o.unit + '</small>' : '') + '</div>' +
            (o.intro ? '<p>' + o.intro + '</p>' : '') + (o.text ? '<p class="of-soft">' + o.text + '</p>' : '') +
            (compact && (hosting || o.plans) ? more.splice(0, o.plans ? more.length : 1).map(function (m) { return '<p class="of-soft">' + m + '</p>'; }).join('') : '') + (compact ? fold(rest(o, list, more, l), l) : rest(o, list, more, l)) + '</article>';
    }

    function render() {
        var l = lang();
        document.querySelectorAll('[data-offer]').forEach(function (el) {
            var keys = el.dataset.offer.split(/\s+/), compact = el.hasAttribute('data-offer-compact'), images = el.hasAttribute('data-offer-images');
            var open = {};
            el.querySelectorAll('details[open]').forEach(function (d) { open[d.parentNode.id] = true; });
            var access = keys.indexOf('chat_internal') < 0 ? '' : '<div class="of-access"><strong>' + T[l].access[0] + '</strong><p>' + T[l].access[1] + '</p></div>';
            el.innerHTML = '<div class="of-grid">' + keys.map(function (k, n) { return card(k, l, compact, images, n); }).join('') + '</div>' + access;
            el.querySelectorAll('details').forEach(function (d) { if (open[d.parentNode.id]) d.open = true; });
        });
        document.querySelectorAll('[data-offer-fine]').forEach(function (el) { el.textContent = T[l].fine; });
        document.querySelectorAll('[data-offer-all]').forEach(function (el) { el.textContent = T[l].all; });
        document.querySelectorAll('[data-offer-cta]').forEach(function (el) { el.textContent = T[l].cta; });
        document.querySelectorAll('[data-fr]').forEach(function (el) { if (!el.dataset.en) el.dataset.en = el.textContent; el.textContent = el.dataset[l]; });
    }

    // Re-render when the site language changes
    var originalSetLanguage = window.setLanguage;
    if (typeof originalSetLanguage === 'function') window.setLanguage = function (l) { originalSetLanguage(l); render(); };
    // Only render on load if containers are not already statically pre-rendered
    var hasPrerendered = document.querySelector('[data-offer] .of-grid');
    if (!hasPrerendered) {
        render();
    }

    var isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    fetch((isLocal ? 'http://localhost:5000' : '') + '/api/quotes/catalog/offer')
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) {
            if (d.success && d.prices && Object.keys(d.prices).length) {
                var changed = JSON.stringify(d.prices) !== JSON.stringify(PRICES);
                PRICES = d.prices;
                if (changed || !hasPrerendered) render();
            }
        })
        .catch(function () { /* keep the fallback/pre-rendered prices */ });
})();
