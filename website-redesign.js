(function () {
    'use strict';

    const FALLBACK_PRICES = {
        site_launch: 2499,
        site_service_page: 799,
        ads_search: 599,
        host_site: 49
    };

    const COPY = {
        fr: {
            metaTitle: 'Refonte de site web lent ou dépassé — Audit gratuit | Solutions Quasar',
            skip: 'Aller au contenu principal',
            header: { cta: 'Audit gratuit' },
            hero: {
                eyebrow: 'Refonte web haute performance · Québec & Nouveau-Brunswick',
                h1: "Votre site web est lent ou dépassé ? Transformez-le en outil d'acquisition rapide.",
                lead: "Nous remplaçons les anciens sites lourds par une architecture bilingue sur mesure, rapide sur mobile et prête pour Google — sans perdre votre référencement existant.",
                cta: 'Recevoir mon audit gratuit',
                secondaryCta: 'Voir le forfait dès 2 499 $',
                trust: [
                    'Audit personnalisé de votre site actuel sans engagement',
                    "Jusqu'à 20 redirections 301 incluses pour protéger votre SEO",
                    'Tarif fixe transparent dès 2 499 $ CAD'
                ],
                metrics: { lcpVal: '≤ 2,5 s', lcp: 'Cible LCP mobile', redirects: 'Redirections SEO', bilingual: 'Bilingue inclus' }
            },
            trust: [
                { title: 'Bureaux au QC & NB', desc: 'Deschambault (QC) & Trois-Ruisseaux (NB)' },
                { title: 'Code sur mesure', desc: 'Sans thèmes lourds ni surcharge de plugins' },
                { title: 'GA4 + Search Console', desc: 'Suivi complet + bilan inclus à 30 jours' },
                { title: 'Prix fixe clair', desc: 'Aucun frais caché, hébergement 49 $/mois' }
            ],
            problems: {
                eyebrow: "Le coût caché d'un site dépassé",
                title: 'Un site lent vous coûte des clients chaque semaine — souvent sans que vous le voyiez.',
                items: [
                    { title: 'Vos prospects quittent avant la fin du chargement', desc: "Sur cellulaire, un site lourd rempli de vieux plugins ou d'images non compressées fait fuir les visiteurs vers le concurrent suivant sur Google." },
                    { title: 'Une image datée freine la confiance', desc: 'Même si votre service est irréprochable, un design vieillissant ou mal adapté au mobile donne une première impression inférieure à votre niveau réel.' },
                    { title: 'Vos campagnes Google Ads et votre SEO sous-performent', desc: 'Un mauvais temps de réponse, une structure de titres brouillonne et des formulaires peu fiables réduisent directement le retour sur chaque clic payé.' },
                    { title: 'Impossible de mesurer ce qui rapporte vraiment', desc: "Sans suivi GA4, Search Console ni suivi d'appels et de formulaires, vous avancez à l'aveugle sans savoir quelles recherches génèrent vos demandes." }
                ]
            },
            solution: {
                eyebrow: 'La refonte selon Solutions Quasar',
                title: 'Ce qui change concrètement après votre refonte',
                sub: "Comparatif entre un site vieillissant typique et l'architecture livrée par notre équipe (objectifs techniques visés selon votre projet).",
                inlineNote: 'Vous voulez savoir exactement ce qui ralentit votre site actuel ?'
            },
            compare: {
                col: { aspect: 'Critère', before: 'Ancien site typique', after: 'Refonte Solutions Quasar' },
                rows: [
                    { k: 'Vitesse & Core Web Vitals', b: 'Thème lourd, scripts empilés, chargement lent sur 4G', a: 'Code léger sur mesure, images optimisées, cible LCP ≤ 2,5 s' },
                    { k: 'Expérience mobile', b: 'Textes serrés, boutons difficiles à cliquer, menus lourds', a: 'Conception mobile-first fluide avec appel et formulaire immédiats' },
                    { k: 'Continuité SEO', b: "Risque d'erreurs 404 et de perte de positions lors d'un changement", a: "Jusqu'à 20 redirections 301 incluses + Search Console & sitemap" },
                    { k: 'Conversion & Mesure', b: 'Formulaire basique non suivi, aucun bilan chiffré', a: 'Parcours bilingue orienté devis/RDV, GA4 + bilan à 30 jours' },
                    { k: 'Sécurité & Maintenance', b: 'Plugins à risque, formulaires envahis de pourriels', a: 'Architecture sécurisée, protection anti-spam et hébergement géré' }
                ]
            },
            work: {
                eyebrow: 'Réalisations récentes',
                title: 'Des sites conçus pour durer, charger vite et inspirer confiance.',
                items: [
                    'Présence médicale claire, parcours patient mobile-first et prise de contact directe.',
                    'Interface moderne, navigation simplifiée et mise en valeur visuelle rapide à charger.',
                    'Architecture institutionnelle structurée pour une lecture rapide et un SEO propre.',
                    'Expérience mobile pensée pour les membres et accès rapide aux informations clés.'
                ],
                item3Title: 'Association sportive'
            },
            reviews: [
                { text: '« Solutions Quasar a transformé notre image en ligne. Professionnel, rapide, et le design est tout simplement magnifique. »', author: "James M., Associé dans un cabinet d'avocats" },
                { text: "« Enfin une agence web qui comprend les besoins d'affaires. Le nouveau site a généré des demandes clients qualifiées dès la première semaine. »", author: 'Sarah L., Consultante financière' }
            ],
            process: {
                eyebrow: 'Simple et sans interruption',
                title: 'Comment se déroule votre refonte en 4 étapes',
                steps: [
                    { title: 'Audit gratuit de votre site actuel', desc: "Nous analysons la vitesse, l'affichage mobile, la structure SEO et les freins à la conversion, puis nous vous présentons un plan clair." },
                    { title: 'Architecture, design et textes bilingues', desc: 'Nous concevons une maquette adaptée à votre marque avec deux séries de révisions incluses sur le design et le contenu FR/EN.' },
                    { title: 'Développement rapide & redirections 301', desc: "Code propre, optimisation des images, jusqu'à 20 redirections 301 pour préserver votre référencement, et branchement GA4 + Search Console." },
                    { title: 'Mise en ligne & bilan à 30 jours', desc: 'Transition fluide sans coupure inutile, puis premier bilan 30 jours après lancement sur vos recherches prioritaires et les actions mesurées.' }
                ]
            },
            pricing: {
                eyebrow: 'Tarification transparente',
                title: 'Un forfait fixe complet pour repartir sur des bases solides',
                main: {
                    tag: 'Forfait refonte complet · Prix fixe',
                    name: 'Site web bilingue + SEO de lancement',
                    unit: 'CAD · Paiement unique',
                    list: [
                        "4 pages principales en français et en anglais (Accueil, À propos, Contact + 1 page service phare) + jusqu'à 2 pages légales.",
                        'Rédaction bilingue, design mobile-first et optimisation de la vitesse, des images et du SEO technique.',
                        "Jusqu'à 20 redirections 301 incluses pour préserver l'historique SEO de votre ancien site.",
                        'Formulaire bilingue sécurisé, affichage de vos avis Google et intégration standard de votre outil de réservation.',
                        "Configuration Google Search Console, GA4 (jusqu'à 3 actions clés mesurées), Google Business Profile et bilan complet à 30 jours.",
                        'Deux séries de révisions incluses sur le design et le contenu.'
                    ],
                    hosting: 'Hébergement géré : 49 $ / mois. Budget plus serré ? On peut aussi démarrer plus petit et faire évoluer votre site.',
                    cta: 'Demander mon audit gratuit'
                },
                options: {
                    title: 'Options disponibles selon vos besoins',
                    items: [
                        { name: 'Page de service supplémentaire (FR/EN)', desc: 'Rédaction, SEO et intégration par service clé.' },
                        { name: 'Pack Google Search (lancement + 30 j)', desc: '1 service, 1 zone, suivi des conversions inclus.' },
                        { name: 'Domaine ou boîte courriel pro', desc: 'Configuration, authentification et gestion annuelle.', price: 'dès 49 $/an' }
                    ],
                    excl: "Ce qui n'est pas inclus par défaut : budget publicitaire payé directement à Google, shooting photo sur place ou rédaction de pages additionnelles hors forfait."
                }
            },
            form: {
                eyebrow: 'Première étape gratuite',
                title: "Recevez l'audit de performance de votre site actuel",
                lead: "Indiquez l'adresse de votre site web. Notre équipe l'analyse manuellement et vous revient avec les points précis qui freinent votre vitesse, votre SEO et vos demandes clients.",
                points: [
                    'Diagnostic vitesse & expérience mobile de votre site actuel',
                    'Points bloquants SEO & plan de redirections 301 à prévoir',
                    'Estimation fixe et délai réaliste pour votre refonte'
                ],
                directLabel: 'Vous préférez en parler directement ?',
                bookLink: 'Réserver un créneau (/rdv)',
                fields: {
                    website: 'Adresse de votre site actuel *',
                    websitePh: 'https://votreentreprise.ca',
                    name: 'Nom complet *',
                    namePh: 'Jean Dupont',
                    email: 'Courriel professionnel *',
                    emailPh: 'jean@votreentreprise.ca',
                    phone: 'Téléphone (optionnel)',
                    phonePh: '+1 (506) 555-0199',
                    company: 'Entreprise (optionnel)',
                    companyPh: 'Nom de votre entreprise',
                    issue: 'Principal problème constaté (optionnel)'
                },
                issues: {
                    placeholder: 'Sélectionner…',
                    list: [
                        'Site trop lent sur mobile et ordinateur',
                        'Design dépassé / manque de crédibilité',
                        'Peu ou pas de demandes clients via le site',
                        'Mauvaise visibilité sur Google (SEO)',
                        'Refonte complète bilingue souhaitée'
                    ]
                },
                smsConsent: 'J\'accepte de recevoir des SMS de Solutions Quasar Inc. au numéro fourni concernant ma demande d\'audit et son suivi. Fréquence variable. Des frais standard peuvent s\'appliquer. Répondez STOP pour annuler. Voir notre <a href="privacy.html" target="_blank" rel="noopener">Politique de confidentialité</a> et nos <a href="terms.html" target="_blank" rel="noopener">Conditions</a>.',
                submit: 'Recevoir mon audit gratuit',
                sending: 'Envoi en cours…',
                micro: 'Sans engagement · Aucune donnée vendue à des tiers · Réponse directe par notre équipe.',
                successTitle: "Demande d'audit bien reçue",
                successDesc: 'Notre équipe va analyser votre site web et vous revenir directement avec les constats clés et les prochaines étapes.',
                successCta: 'Ou réserver un créneau dès maintenant',
                errors: {
                    website: 'Veuillez saisir l’adresse de votre site web (ex. votreentreprise.ca).',
                    name: 'Veuillez indiquer votre nom complet.',
                    email: 'Veuillez saisir une adresse courriel valide.',
                    network: "Impossible d'envoyer la demande pour le moment. Vos informations sont conservées — réessayez ou appelez le +1 506 233 7006."
                }
            },
            faq: {
                eyebrow: 'Questions fréquentes',
                title: 'Vos questions avant de lancer une refonte',
                items: [
                    { q: 'Est-ce que je vais perdre mon référencement Google actuel pendant la refonte ?', a: "Non, nous protégeons votre historique. Nous recensons vos URL existantes et mettons en place jusqu'à 20 redirections 301 incluses dans le forfait, ainsi que la soumission du nouveau sitemap dans Google Search Console." },
                    { q: 'Mon site actuel va-t-il être hors ligne pendant les travaux ?', a: "Non. Votre nouveau site est développé et validé sur un environnement de prévisualisation séparé. La bascule vers votre nom de domaine ne se fait qu'une fois votre validation obtenue." },
                    { q: 'Combien coûte réellement la refonte et y a-t-il des frais cachés ?', a: 'Le forfait complet bilingue + SEO de lancement est à prix fixe (2 499 $ CAD), avec hébergement géré à 49 $/mois. Toute option supplémentaire (page de service additionnelle, Google Ads, domaine) est confirmée par écrit avant le début du projet.' },
                    { q: 'Dois-je rédiger moi-même tous les textes en français et en anglais ?', a: "Non. La rédaction dans les deux langues est incluse dans le forfait, à partir d'un échange simple sur vos services et vos clients, avec deux séries de révisions comprises." },
                    { q: "Que contient exactement l'audit gratuit demandé sur cette page ?", a: "Nous examinons la vitesse de chargement, l'ergonomie mobile, la structure SEO de base et les frictions de conversion de votre site actuel, puis nous vous présentons des recommandations concrètes, sans obligation d'achat." }
                ]
            },
            footer: {
                privacy: 'Politique de confidentialité',
                terms: "Conditions d'utilisation",
                consent: 'Préférences de confidentialité',
                rights: 'Tous droits réservés.'
            },
            consent: {
                title: 'Préférences de confidentialité (Loi 25)',
                desc: "Nous utilisons uniquement des mesures techniques essentielles par défaut. Vous pouvez autoriser ou refuser les témoins d'analyse et de mesure publicitaire à tout moment.",
                analytics: "Mesure d'audience (GA4 — aucune donnée personnelle transmise)",
                ads: 'Mesure publicitaire (Google Ads / Meta)',
                deny: 'Refuser tout',
                save: 'Enregistrer'
            }
        },
        en: {
            metaTitle: 'Slow or Outdated Website Redesign — Free Audit | Solutions Quasar',
            skip: 'Skip to main content',
            header: { cta: 'Free Audit' },
            hero: {
                eyebrow: 'High-Performance Website Redesign · Quebec & New Brunswick',
                h1: 'Slow or outdated website? Turn it into a fast client acquisition tool.',
                lead: 'We replace bloated legacy sites with custom bilingual architecture that loads fast on mobile and ranks cleanly on Google — without losing your existing SEO.',
                cta: 'Get My Free Website Audit',
                secondaryCta: 'See Fixed Package from $2,499',
                trust: [
                    'Manual audit of your current site with zero obligation',
                    'Up to 20 301 redirects included to protect your Google rankings',
                    'Transparent fixed pricing starting at $2,499 CAD'
                ],
                metrics: { lcpVal: '≤ 2.5s', lcp: 'Mobile LCP target', redirects: 'SEO redirects', bilingual: 'Bilingual included' }
            },
            trust: [
                { title: 'QC & NB Offices', desc: 'Deschambault (QC) & Trois-Ruisseaux (NB)' },
                { title: 'Custom-Coded', desc: 'No bloated templates or heavy plugin stacks' },
                { title: 'GA4 + Search Console', desc: 'Full tracking setup + 30-day performance report' },
                { title: 'Clear Fixed Price', desc: 'No hidden fees, managed hosting $49/mo' }
            ],
            problems: {
                eyebrow: 'The hidden cost of an outdated site',
                title: 'A slow website costs you qualified inquiries every week — often silently.',
                items: [
                    { title: 'Prospects leave before the page finishes loading', desc: 'On mobile data, heavy themes, old plugins and uncompressed images push visitors straight back to your competitors on Google.' },
                    { title: 'A dated look undermines your credibility', desc: 'Even when your service is top-tier, a cluttered or outdated layout creates a first impression below your actual standard.' },
                    { title: 'Google Ads and SEO underperform', desc: 'Slow response times, messy headings and unreliable forms directly lower the return on every click you earn or pay for.' },
                    { title: 'No visibility into what actually converts', desc: 'Without GA4, Search Console and call/form conversion tracking, you cannot see which searches bring real client requests.' }
                ]
            },
            solution: {
                eyebrow: 'The Solutions Quasar redesign',
                title: 'What concretely changes after your redesign',
                sub: 'Comparison between a typical aging website and the architecture delivered by our team (technical targets adapted to your project).',
                inlineNote: 'Want to know exactly what is slowing down your current site?'
            },
            compare: {
                col: { aspect: 'Area', before: 'Typical legacy website', after: 'Solutions Quasar redesign' },
                rows: [
                    { k: 'Speed & Core Web Vitals', b: 'Heavy theme, stacked scripts, sluggish load on mobile', a: 'Lean custom code, optimized images, target LCP ≤ 2.5s' },
                    { k: 'Mobile experience', b: 'Cramped text, hard-to-tap buttons, clunky menus', a: 'Mobile-first layout with immediate call & inquiry flow' },
                    { k: 'SEO continuity', b: 'Risk of 404 errors and lost rankings after relaunch', a: 'Up to 20 301 redirects included + Search Console & sitemap' },
                    { k: 'Conversion & tracking', b: 'Untracked basic form, no measurable reporting', a: 'Bilingual quote/booking journey, GA4 + 30-day report' },
                    { k: 'Security & maintenance', b: 'Vulnerable plugins, spam-flooded contact forms', a: 'Hardened architecture, anti-spam protection & managed hosting' }
                ]
            },
            work: {
                eyebrow: 'Recent work',
                title: 'Websites built to load fast, age cleanly and earn trust.',
                items: [
                    'Clear medical presentation, mobile-first patient journey and direct contact flow.',
                    'Modern interface, simplified navigation and fast-loading visual presentation.',
                    'Structured institutional architecture built for fast reading and clean SEO.',
                    'Mobile experience designed for members with instant access to key details.'
                ],
                item3Title: 'Sports Association'
            },
            reviews: [
                { text: '“Solutions Quasar transformed our online image. Professional, fast, and the design is simply stunning.”', author: 'James M., Partner at Law Firm' },
                { text: '“Finally a web agency that understands business needs. The new site generated qualified client inquiries in week one.”', author: 'Sarah L., Financial Consultant' }
            ],
            process: {
                eyebrow: 'Clear & disruption-free',
                title: 'How your redesign works in 4 steps',
                steps: [
                    { title: 'Free audit of your current site', desc: 'We inspect speed, mobile usability, SEO structure and conversion friction, then walk you through a clear action plan.' },
                    { title: 'Architecture, design & bilingual copy', desc: 'We craft a design aligned with your brand including two revision rounds on layout and French/English copy.' },
                    { title: 'Fast build & 301 redirects', desc: 'Clean code, image optimization, up to 20 301 redirects to protect rankings, plus GA4 and Search Console setup.' },
                    { title: 'Smooth launch & 30-day report', desc: 'Zero unnecessary downtime, followed by a 30-day report covering priority searches and measured visitor actions.' }
                ]
            },
            pricing: {
                eyebrow: 'Transparent pricing',
                title: 'One fixed-price package to rebuild on solid foundations',
                main: {
                    tag: 'Complete redesign package · Fixed price',
                    name: 'Bilingual website + launch SEO',
                    unit: 'CAD · One-time fee',
                    list: [
                        '4 core pages in French and English (Home, About, Contact + 1 flagship service page) + up to 2 legal pages.',
                        'Bilingual copywriting, mobile-first design, speed, image and technical SEO optimization.',
                        'Up to 20 301 redirects included to preserve your existing website SEO history.',
                        'Secured bilingual contact form, Google reviews display and standard booking tool integration.',
                        'Google Search Console, GA4 (up to 3 tracked actions), Google Business Profile setup and 30-day report.',
                        'Two rounds of revisions included on design and content.'
                    ],
                    hosting: 'Managed hosting: $49 / month. Tighter budget? We can start smaller and grow your site over time.',
                    cta: 'Request My Free Audit'
                },
                options: {
                    title: 'Optional add-ons when needed',
                    items: [
                        { name: 'Additional service page (FR/EN)', desc: 'Bilingual copy, SEO and integration per key service.' },
                        { name: 'Google Search package (launch + 30d)', desc: '1 service, 1 area, conversion tracking included.' },
                        { name: 'Managed domain or pro mailbox', desc: 'Setup, authentication and annual management.', price: 'from $49/yr' }
                    ],
                    excl: 'Not included by default: ad spend paid directly to Google, on-site photography or extra pages outside the package.'
                }
            },
            form: {
                eyebrow: 'Free first step',
                title: 'Get a performance audit of your current website',
                lead: 'Share your current website URL. Our team reviews it manually and replies with the specific issues slowing down your speed, SEO and client inquiries.',
                points: [
                    'Speed & mobile usability review of your current site',
                    'SEO bottlenecks & 301 redirect plan to protect rankings',
                    'Clear fixed-price estimate and realistic redesign timeline'
                ],
                directLabel: 'Prefer to speak directly?',
                bookLink: 'Book a time slot (/rdv)',
                fields: {
                    website: 'Your current website URL *',
                    websitePh: 'https://yourbusiness.ca',
                    name: 'Full name *',
                    namePh: 'John Doe',
                    email: 'Business email *',
                    emailPh: 'john@yourbusiness.ca',
                    phone: 'Phone (optional)',
                    phonePh: '+1 (506) 555-0199',
                    company: 'Company (optional)',
                    companyPh: 'Your company name',
                    issue: 'Main issue noticed (optional)'
                },
                issues: {
                    placeholder: 'Select…',
                    list: [
                        'Site is too slow on mobile and desktop',
                        'Outdated design / hurts credibility',
                        'Few or no client inquiries from the site',
                        'Poor Google search visibility (SEO)',
                        'Full bilingual redesign needed'
                    ]
                },
                smsConsent: 'I consent to receive SMS messages from Solutions Quasar Inc. at the phone number provided regarding my audit request and follow-ups. Message frequency varies. Standard rates may apply. Reply STOP to cancel. View our <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="terms.html" target="_blank" rel="noopener">Terms of Service</a>.',
                submit: 'Get My Free Website Audit',
                sending: 'Sending…',
                micro: 'No obligation · Your data is never sold · Direct reply from our team.',
                successTitle: 'Audit Request Received',
                successDesc: 'Our team will review your website and get back to you directly with key findings and clear next steps.',
                successCta: 'Or book a call slot right now',
                errors: {
                    website: 'Please enter your current website address (e.g. yourbusiness.ca).',
                    name: 'Please enter your full name.',
                    email: 'Please enter a valid email address.',
                    network: 'Unable to send your request right now. Your details are kept intact — please try again or call +1 506 233 7006.'
                }
            },
            faq: {
                eyebrow: 'Frequently asked questions',
                title: 'Key questions before starting a redesign',
                items: [
                    { q: 'Will I lose my current Google rankings during the redesign?', a: 'No, we protect your SEO history. We map your existing URLs, implement up to 20 301 redirects included in the package, and submit your updated sitemap in Google Search Console.' },
                    { q: 'Will my current website go offline while you build the new one?', a: 'No. Your new website is built and reviewed on a separate preview environment. We switch your domain only once you approve the final site.' },
                    { q: 'What does the redesign actually cost, and are there hidden fees?', a: 'The complete bilingual + launch SEO package is a fixed $2,499 CAD, with managed hosting at $49/month. Any optional add-on is confirmed in writing before work starts.' },
                    { q: 'Do I have to write all French and English copy myself?', a: 'No. Copywriting in both languages is included based on a simple discussion about your services and clients, with two revision rounds included.' },
                    { q: 'What is included in the free audit requested on this page?', a: 'We review load speed, mobile usability, core SEO structure and conversion friction on your current site, then share concrete recommendations with zero obligation.' }
                ]
            },
            footer: {
                privacy: 'Privacy Policy',
                terms: 'Terms of Service',
                consent: 'Privacy Preferences',
                rights: 'All rights reserved.'
            },
            consent: {
                title: 'Privacy Preferences (Law 25)',
                desc: 'We only use essential technical measures by default. You can allow or decline analytics and advertising measurement cookies at any time.',
                analytics: 'Audience analytics (GA4 — no personal data sent)',
                ads: 'Advertising measurement (Google Ads / Meta)',
                deny: 'Decline all',
                save: 'Save preferences'
            }
        }
    };

    const urlParams = new URLSearchParams(window.location.search);
    const paramLang = urlParams.get('lang');
    let lang = (paramLang === 'en' || paramLang === 'fr')
        ? paramLang
        : (localStorage.getItem('quasar_lp_lang') || 'fr');

    let livePrices = Object.assign({}, FALLBACK_PRICES);
    let formStarted = false;

    function getByPath(obj, path) {
        return path.split('.').reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj);
    }

    function formatPrice(amount) {
        const n = Number(amount);
        if (!Number.isFinite(n)) return '';
        return lang === 'fr'
            ? n.toLocaleString('fr-CA') + ' $'
            : '$' + n.toLocaleString('en-CA');
    }

    function applyPrices() {
        document.querySelectorAll('[data-price]').forEach((el) => {
            const key = el.getAttribute('data-price');
            if (livePrices[key] !== undefined) {
                el.textContent = formatPrice(livePrices[key]);
            }
        });
    }

    function applyLanguage(nextLang) {
        lang = nextLang === 'en' ? 'en' : 'fr';
        localStorage.setItem('quasar_lp_lang', lang);
        document.documentElement.lang = lang;
        const dict = COPY[lang];
        document.title = dict.metaTitle;

        document.querySelectorAll('[data-set-lang]').forEach((btn) => {
            const active = btn.getAttribute('data-set-lang') === lang;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });

        document.querySelectorAll('[data-t]').forEach((el) => {
            const key = el.getAttribute('data-t');
            let val = getByPath(dict, key);
            if (val === undefined && key.startsWith('work.items.3Title')) val = dict.work.item3Title;
            if (val === undefined && key.startsWith('pricing.options.') && !key.endsWith('.title') && !key.endsWith('.excl')) {
                const m = key.match(/^pricing\.options\.(\d+)\.(\w+)$/);
                if (m && dict.pricing.options.items[Number(m[1])]) {
                    val = dict.pricing.options.items[Number(m[1])][m[2]];
                }
            }
            if (val === undefined && key.startsWith('form.issues.')) {
                const idx = key.replace('form.issues.', '');
                if (/^\d+$/.test(idx)) val = dict.form.issues.list[Number(idx)];
            }
            if (typeof val === 'string') {
                el.textContent = val;
            }
        });

        document.querySelectorAll('[data-t-html]').forEach((el) => {
            const val = getByPath(dict, el.getAttribute('data-t-html'));
            if (typeof val === 'string') el.innerHTML = val;
        });

        document.querySelectorAll('[data-t-ph]').forEach((el) => {
            const val = getByPath(dict, el.getAttribute('data-t-ph'));
            if (typeof val === 'string') el.setAttribute('placeholder', val);
        });

        applyPrices();
    }

    /* Attribution capture (UTM + Google Ads click IDs — zero PII) */
    function captureAttribution() {
        const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'gbraid', 'wbraid', 'variant'];
        const stored = JSON.parse(sessionStorage.getItem('quasar_lp_attr') || '{}');
        keys.forEach((k) => {
            const v = urlParams.get(k);
            if (v) stored[k] = v.slice(0, 120);
        });
        if (!stored.landing_page_url) {
            stored.landing_page_url = window.location.pathname;
        }
        sessionStorage.setItem('quasar_lp_attr', JSON.stringify(stored));
        return stored;
    }

    /* DataLayer helper (never pushes PII; respects Consent Mode v2) */
    function trackEvent(eventName, extra) {
        const consent = getConsent();
        if (!consent.analytics && !consent.ads) return;
        const attr = captureAttribution();
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push(Object.assign({
            event: eventName,
            lp_slug: 'website-redesign',
            lp_lang: lang,
            lp_variant: attr.variant || 'v1'
        }, extra || {}));
    }

    /* Consent Mode v2 (Loi 25 / RGPD) */
    function getConsent() {
        try {
            return JSON.parse(localStorage.getItem('quasar_consent_v2') || '{"analytics":false,"ads":false}');
        } catch {
            return { analytics: false, ads: false };
        }
    }

    function saveConsent(analytics, ads) {
        localStorage.setItem('quasar_consent_v2', JSON.stringify({ analytics: !!analytics, ads: !!ads }));
        if (typeof window.gtag === 'function') {
            window.gtag('consent', 'update', {
                analytics_storage: analytics ? 'granted' : 'denied',
                ad_storage: ads ? 'granted' : 'denied',
                ad_user_data: ads ? 'granted' : 'denied',
                ad_personalization: ads ? 'granted' : 'denied'
            });
        }
    }

    function setupConsentModal() {
        const modal = document.getElementById('consent-modal');
        const openBtn = document.getElementById('open-consent-btn');
        const denyBtn = document.getElementById('consent-deny');
        const saveBtn = document.getElementById('consent-save');
        const cbAnalytics = document.getElementById('consent-analytics');
        const cbAds = document.getElementById('consent-ads');

        if (!modal || !openBtn) return;

        const existing = getConsent();
        if (existing.analytics || existing.ads) {
            saveConsent(existing.analytics, existing.ads);
        }

        function openModal() {
            const c = getConsent();
            if (cbAnalytics) cbAnalytics.checked = !!c.analytics;
            if (cbAds) cbAds.checked = !!c.ads;
            modal.hidden = false;
            saveBtn && saveBtn.focus();
        }

        function closeModal() {
            modal.hidden = true;
            openBtn.focus();
        }

        openBtn.addEventListener('click', openModal);
        denyBtn && denyBtn.addEventListener('click', () => {
            saveConsent(false, false);
            closeModal();
        });
        saveBtn && saveBtn.addEventListener('click', () => {
            saveConsent(cbAnalytics && cbAnalytics.checked, cbAds && cbAds.checked);
            closeModal();
        });
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !modal.hidden) closeModal();
        });
    }

    /* Live price sync from Quasar ERP catalog (same endpoint as offer.js) */
    async function syncLivePrices() {
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        const apiBase = isLocal ? 'http://localhost:5000' : '';
        try {
            const res = await fetch(`${apiBase}/api/quotes/catalog/offer`, { headers: { Accept: 'application/json' } });
            if (!res.ok) return;
            const data = await res.json();
            if (data && typeof data === 'object') {
                ['site_launch', 'site_service_page', 'ads_search', 'host_site'].forEach((k) => {
                    const item = data[k];
                    if (item && typeof item.price === 'number') livePrices[k] = item.price;
                    else if (item && typeof item.monthly === 'number') livePrices[k] = item.monthly;
                });
                applyPrices();
            }
        } catch {
            // Silent fallback to FALLBACK_PRICES
        }
    }

    /* Sticky mobile CTA visibility (never covers form or footer) */
    function setupStickyBar() {
        const bar = document.getElementById('lp-sticky-bar');
        const formSection = document.getElementById('audit-form-section');
        const footer = document.querySelector('.lp-footer');
        if (!bar || !('IntersectionObserver' in window)) return;

        const visibleTargets = new Set();
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) visibleTargets.add(entry.target);
                else visibleTargets.delete(entry.target);
            });
            bar.classList.toggle('is-hidden', visibleTargets.size > 0);
        }, { threshold: 0.1 });

        if (formSection) observer.observe(formSection);
        if (footer) observer.observe(footer);
    }

    /* Form validation & secure submission (/api/contact) */
    function normalizeWebsiteUrl(raw) {
        const trimmed = (raw || '').trim();
        if (!trimmed) return '';
        if (/^https?:\/\//i.test(trimmed)) return trimmed;
        return 'https://' + trimmed;
    }

    function setupAuditForm() {
        const form = document.getElementById('audit-form');
        const submitBtn = document.getElementById('audit-submit-btn');
        const statusEl = document.getElementById('form-status');
        const successPanel = document.getElementById('audit-success');
        if (!form || !submitBtn) return;

        form.addEventListener('focusin', () => {
            if (!formStarted) {
                formStarted = true;
                trackEvent('form_start');
            }
        });

        function clearErrors() {
            ['website', 'name', 'email'].forEach((field) => {
                const input = document.getElementById('lp-' + field);
                const err = document.getElementById('err-' + field);
                if (input) input.classList.remove('is-invalid');
                if (err) err.textContent = '';
            });
            if (statusEl) {
                statusEl.hidden = true;
                statusEl.textContent = '';
            }
        }

        function setFieldError(field, msg) {
            const input = document.getElementById('lp-' + field);
            const err = document.getElementById('err-' + field);
            if (input) input.classList.add('is-invalid');
            if (err) err.textContent = msg;
        }

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            clearErrors();

            const dict = COPY[lang].form;
            const fd = new FormData(form);
            const gotcha = String(fd.get('_gotcha') || '').trim();
            const websiteRaw = String(fd.get('website') || '').trim();
            const website = normalizeWebsiteUrl(websiteRaw);
            const name = String(fd.get('name') || '').trim();
            const email = String(fd.get('email') || '').trim();
            const phone = String(fd.get('phone') || '').trim();
            const company = String(fd.get('company') || '').trim();
            const issue = String(fd.get('main_issue') || '').trim();
            const smsConsent = fd.get('sms_consent') === 'on';

            // Client-side validation
            let hasError = false;
            if (!websiteRaw || !/^https?:\/\/[^\s.]+\.[^\s]{2,}/i.test(website)) {
                setFieldError('website', dict.errors.website);
                hasError = true;
            }
            if (name.length < 2) {
                setFieldError('name', dict.errors.name);
                hasError = true;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                setFieldError('email', dict.errors.email);
                hasError = true;
            }
            if (hasError) {
                const firstInvalid = form.querySelector('.is-invalid');
                if (firstInvalid) firstInvalid.focus();
                return;
            }

            // Anti-spam client guard (honeypot or Cyrillic silent reject)
            const combined = [website, name, email, company, issue].join(' ');
            if (gotcha || /[\u0400-\u04FF]/.test(combined)) {
                form.hidden = true;
                if (successPanel) successPanel.hidden = false;
                return;
            }

            submitBtn.disabled = true;
            submitBtn.textContent = dict.sending;

            const attr = captureAttribution();
            const eventId = 'aud_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            const attrLines = Object.keys(attr)
                .filter((k) => attr[k])
                .map((k) => `${k}=${attr[k]}`)
                .join(' | ');

            const messageParts = [
                `[Landing Page Refonte — Audit gratuit]`,
                `Site actuel : ${website}`,
                issue ? `Problème principal : ${issue}` : null,
                attrLines ? `Attribution : ${attrLines}` : null,
                `Ref : ${eventId}`
            ].filter(Boolean);

            const payload = {
                name,
                email,
                phone,
                company,
                contact_method: email || phone,
                sms_consent: smsConsent,
                interest: 'Refonte Site Web — Audit Gratuit',
                message: messageParts.join('\n'),
                lang,
                _gotcha: gotcha
            };

            const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
            const apiBase = isLocal ? 'http://localhost:5000' : '';

            try {
                const response = await fetch(`${apiBase}/api/contact`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'x-quasar-client': 'pq-secure-form-v1'
                    },
                    body: JSON.stringify(payload)
                });

                if (!response.ok) {
                    throw new Error('HTTP ' + response.status);
                }

                // Confirmed server success only
                form.hidden = true;
                if (successPanel) successPanel.hidden = false;
                trackEvent('audit_requested', { event_id: eventId });
            } catch {
                // Keep all user inputs intact and show explicit error
                if (statusEl) {
                    statusEl.textContent = dict.errors.network;
                    statusEl.hidden = false;
                }
                submitBtn.disabled = false;
                submitBtn.textContent = dict.submit;
            }
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        const yearEl = document.getElementById('lp-year');
        if (yearEl) yearEl.textContent = String(new Date().getFullYear());

        captureAttribution();
        applyLanguage(lang);
        setupConsentModal();
        setupStickyBar();
        setupAuditForm();
        syncLivePrices();

        document.querySelectorAll('[data-set-lang]').forEach((btn) => {
            btn.addEventListener('click', () => applyLanguage(btn.getAttribute('data-set-lang')));
        });

        document.querySelectorAll('[data-track]').forEach((el) => {
            el.addEventListener('click', () => {
                trackEvent(el.getAttribute('data-track'), {
                    cta_location: el.getAttribute('data-cta-loc') || 'page'
                });
            });
        });

        trackEvent('landing_page_view');
    });
})();
