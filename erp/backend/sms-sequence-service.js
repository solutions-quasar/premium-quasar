const { db, admin } = require('./firebase-admin');
const twilioService = require('./twilio-service');
const aiActivityService = require('./ai-activity-service');
const phoneValidatorService = require('./phone-validator-service');
const emailAlertService = require('./email-alert-service');
const emailOutreach = require('./email-outreach-service');
const smsPool = require('./sms-pool-service');
const replyIntent = require('./reply-intent');

// Default sequence settings
const DEFAULT_SETTINGS = {
    dryRun: true, // Safe testing by default!
    autoSendEnabled: true, // Master Switch for auto SMS sequences
    adminAlertPhone: '+15062337006',
    adminAlertsEnabled: true,
    adminAlertEmail: 'benjamin@solutionsquasar.ca',
    adminEmailAlertsEnabled: true,
    notifyOnReply: true,
    notifyOnBooking: true,
    notifyOnHunterBatch: true,
    notifyOnVapiCall: true,
    batchSize: 25,
    checkIntervalMinutes: 5,
    usSmsProvider: 'telnyx',
    usTelnyxPhone: process.env.TELNYX_PHONE_NUMBER || '+18327436292',
    caTwilioPhone: process.env.TWILIO_PHONE_NUMBER || '+18193002831',
    ...smsPool.DEFAULT_POOL_SETTINGS,
    ...emailOutreach.DEFAULT_EMAIL_SETTINGS
};

// A step is an email when channel === 'email'; anything else is an SMS (all steps before email support)
const isEmailStep = (step) => step?.channel === 'email';
const hasEmailSteps = (seqOrInst, fromIndex = 0) => (seqOrInst?.steps || []).slice(fromIndex).some(isEmailStep);
const hasSmsSteps = (seqOrInst, fromIndex = 0) => (seqOrInst?.steps || []).slice(fromIndex).some(st => !isEmailStep(st));

// Default seed sequences by lead category (Concise, Double-SMS & Long-Term Quebec/North America)
const DEFAULT_SEQUENCES = [
    {
        id: 'seq_missing_gmb_website',
        name: 'Connexion Google Maps & Fiche Incomplète',
        targetCategory: 'missing_gmb_website',
        targetCountry: 'ALL',
        description: 'Pour prospects ayant un site web actif mais absent de leur fiche Google Maps / Google Business.',
        active: true,
        steps: [
            {
                stepNumber: 1,
                delayHours: 0.25, // 15 min
                template: "Allo {{name}}, c'est Ben de Solutions Quasar !",
                template_en: "Hey {{name}}, Ben from Solutions Quasar here!"
            },
            {
                stepNumber: 2,
                delayHours: 0.033, // 2 min
                template: "Je regardais votre fiche Google à {{city}}, vous prenez encore des clients ces temps-ci ? [Rép. STOP pour cesser]",
                template_en: "Quick question about your Google listing in {{city}}, taking on new clients right now? [Reply STOP to opt out]"
            },
            {
                stepNumber: 3,
                delayHours: 24, // J+1
                template: "On peut ajouter votre site directement sur votre fiche Google Maps en 24h. Curieux de voir comment en 2 min ?",
                template_en: "We can link your website straight to your Google profile in 24h. Open to a 2-min preview?"
            },
            {
                stepNumber: 4,
                delayHours: 168, // J+7
                template: "Rebonjour {{name}}, voici un exemple récent : cliniquetn.ca . On pourrait faire la même chose pour {{company}} !",
                template_en: "Hi {{name}}, here's a live example: caissiecapeoasis.com . We could easily set this up for {{company}}!"
            },
            {
                stepNumber: 5,
                delayHours: 720, // J+30
                template: "Dernier petit mot {{name}}, je ne vous dérange plus. Gardez mon contact si vous voulez bonifier votre fiche plus tard !",
                template_en: "Last note {{name}}, won't bug you anymore! Feel free to keep my contact handy for {{company}}."
            },
            {
                stepNumber: 6,
                delayHours: 1440, // J+60 (2 mois)
                template: "Allo {{name}}, j'espère que les affaires vont bien chez {{company}} ! C'est toujours dans vos projets pour ce trimestre ?",
                template_en: "Hey {{name}}, hope all is well with {{company}}! Still on your roadmap for this quarter, or put on hold?"
            },
            {
                stepNumber: 7,
                delayHours: 2160, // J+90 (3 mois)
                template: "Bonjour {{name}}, juste pour prendre des nouvelles. Comment se passe la saison pour vous chez {{company}} ?",
                template_en: "Hi {{name}}, just checking in. How are things shaping up this season for {{company}}?"
            }
        ]
    },
    {
        id: 'seq_directory_only',
        name: 'Indépendance vs Annuaire & Plateforme Tierce',
        targetCategory: 'directory_only',
        targetCountry: 'ALL',
        description: 'Pour commerces hébergés uniquement sur Dash Booking, Fresha, Booksy, Pages Jaunes, etc.',
        active: true,
        steps: [
            {
                stepNumber: 1,
                delayHours: 0.25, // 15 min
                template: "Allo {{name}}, c'est Ben de Solutions Quasar !",
                template_en: "Hey {{name}}, Ben from Solutions Quasar here!"
            },
            {
                stepNumber: 2,
                delayHours: 0.033, // 2 min
                template: "J'ai vu la page de {{company}} sur {{platform_name}}. Vous voulez éviter que vos clients aillent voir vos concurrents ? [Rép. STOP pour cesser]",
                template_en: "Saw {{company}} on {{platform_name}}. Want to stop clients from clicking on local competitors? [Reply STOP to opt out]"
            },
            {
                stepNumber: 3,
                delayHours: 24, // J+1
                template: "Avoir votre propre site vous évite de payer des frais ou commissions à des tiers. Vous auriez 2 min pour jeter un œil ?",
                template_en: "Having your own branded portal cuts out booking fees and protects your regulars. Got 2 min to take a look?"
            },
            {
                stepNumber: 4,
                delayHours: 168, // J+7
                template: "Rebonjour {{name}}, voici un portail autonome qu'on a mis en place : caissiecapeoasis.com . Qu'en pensez-vous pour {{company}} ?",
                template_en: "Hi {{name}}, here is a custom direct-booking site we launched: caissiecapeoasis.com . What do you think for {{company}}?"
            },
            {
                stepNumber: 5,
                delayHours: 720, // J+30
                template: "Dernier message {{name}}, je vous laisse tranquille. Gardez nos coordonnées si vous prévoyez avoir votre propre vitrine !",
                template_en: "Final courtesy note {{name}}. Feel free to reach out whenever you want to own your brand and direct bookings!"
            },
            {
                stepNumber: 6,
                delayHours: 1440, // J+60 (2 mois)
                template: "Allo {{name}}, petite pensée pour {{company}}. Réduire vos frais de réservation, c'est toujours sur votre table ce trimestre ?",
                template_en: "Hey {{name}}, checking in for {{company}}! If cutting out booking platform fees is on your radar this quarter, let me know."
            },
            {
                stepNumber: 7,
                delayHours: 2160, // J+90 (3 mois)
                template: "Bonjour {{name}}, juste un petit coucou. Tout se passe bien avec votre clientèle chez {{company}} ?",
                template_en: "Hi {{name}}, just dropping a quick note. Hope you and {{company}} are having a great season!"
            }
        ]
    },
    {
        id: 'seq_no_website',
        name: 'Pack Création Web Clé en Main',
        targetCategory: 'no_website',
        targetCountry: 'ALL',
        description: 'Séquence pour prospects sans aucun site web détecté sur Google.',
        active: true,
        steps: [
            {
                stepNumber: 1,
                delayHours: 0.25, // 15 min
                template: "Allo {{name}}, c'est Ben de Solutions Quasar !",
                template_en: "Hey {{name}}, Ben from Solutions Quasar here!"
            },
            {
                stepNumber: 2,
                delayHours: 0.033, // 2 min
                template: "On a monté un concept de site web avec prise de rendez-vous pour {{company}} à {{city}}. Curieux de voir ce que ça donne ? [Rép. STOP pour cesser]",
                template_en: "We put together a website concept with online booking for {{company}} in {{city}}. Open to a quick peek? [Reply STOP to opt out]"
            },
            {
                stepNumber: 3,
                delayHours: 24, // J+1
                template: "On monte des sites modernes clé en main en 48h pour attirer de nouveaux clients locaux. Avez-vous 5 min cette semaine pour jaser ?",
                template_en: "We launch modern turnkey websites in 48h to bring you local clients. Free for a quick 5-min chat this week?"
            },
            {
                stepNumber: 4,
                delayHours: 168, // J+7
                template: "Bonjour {{name}}, voici deux exemples récents en ligne : cliniquetn.ca et caissiecapeoasis.com . Ça vous plairait pour {{company}} ?",
                template_en: "Hi {{name}}, here are two recent sites we launched: cliniquetn.ca and caissiecapeoasis.com . Would that fit {{company}}?"
            },
            {
                stepNumber: 5,
                delayHours: 720, // J+30
                template: "Dernier petit mot {{name}}. Gardez mon numéro si vous décidez de lancer votre site officiel plus tard. Bon succès avec {{company}} !",
                template_en: "Final note {{name}}. Keep my number handy whenever you're ready to launch your official site. Wishing you great success!"
            },
            {
                stepNumber: 6,
                delayHours: 1440, // J+60 (2 mois)
                template: "Allo {{name}}, j'espère que tout va bien chez {{company}} ! Lancer votre site web, est-ce toujours dans vos plans pour ce trimestre ?",
                template_en: "Hey {{name}}, hope business is good! Still thinking about getting your official website up this quarter?"
            },
            {
                stepNumber: 7,
                delayHours: 2160, // J+90 (3 mois)
                template: "Bonjour {{name}}, petite prise de nouvelles amicale. Comment se portent vos projets chez {{company}} ?",
                template_en: "Hi {{name}}, just a quick friendly check-in. How are things progressing at {{company}}?"
            }
        ]
    },
    {
        id: 'seq_outdated_website',
        name: 'Refonte Moderne & Vitesse Mobile',
        targetCategory: 'outdated_website',
        targetCountry: 'ALL',
        description: 'Pour prospects avec un site ancien, lent ou non optimisé pour mobile.',
        active: true,
        steps: [
            {
                stepNumber: 1,
                delayHours: 0.25, // 15 min
                template: "Allo {{name}}, c'est Ben de Solutions Quasar !",
                template_en: "Hey {{name}}, Ben from Solutions Quasar here!"
            },
            {
                stepNumber: 2,
                delayHours: 0.033, // 2 min
                template: "Le site de {{company}} prend pas mal de temps à charger sur cellulaire. Vous voulez voir comment le rendre instantané ? [Rép. STOP pour cesser]",
                template_en: "Notice {{company}}'s website takes a bit to load on mobile. Open to seeing how to make it load instantly? [Reply STOP to opt out]"
            },
            {
                stepNumber: 3,
                delayHours: 48, // J+2
                template: "Un site super rapide sur téléphone fait monter les appels directs dès la première semaine. On en jase 2 min ?",
                template_en: "A fast mobile experience directly boosts incoming calls and bookings. Open to a quick 2-min chat?"
            },
            {
                stepNumber: 4,
                delayHours: 168, // J+7
                template: "Rebonjour {{name}}, regardez la vitesse sur mobile de cliniquetn.ca . On pourrait vous bâtir la même chose pour {{company}} !",
                template_en: "Hi {{name}}, check out the mobile speed on caissiecapeoasis.com . We could easily do the same upgrade for {{company}}!"
            },
            {
                stepNumber: 5,
                delayHours: 720, // J+30
                template: "Dernier suivi {{name}}, je ne vous embête plus. Gardez mon contact si vous prévoyez moderniser votre site plus tard !",
                template_en: "Last check-in {{name}}, won't bother you anymore. Keep our contact if you ever plan a website refresh down the road!"
            },
            {
                stepNumber: 6,
                delayHours: 1440, // J+60 (2 mois)
                template: "Allo {{name}}, petite pensée pour {{company}}. Avez-vous eu le temps de retoucher votre site ou c'est remis à plus tard ?",
                template_en: "Hey {{name}}, checking in on {{company}}! Did you get around to refreshing your website, or is it on the back burner?"
            },
            {
                stepNumber: 7,
                delayHours: 2160, // J+90 (3 mois)
                template: "Bonjour {{name}}, juste pour prendre des nouvelles de {{company}}. Les affaires roulent bien ce trimestre ?",
                template_en: "Hi {{name}}, quick seasonal check-in. Hope business is treating you well at {{company}}!"
            }
        ]
    },
    {
        id: 'seq_modern_no_ai',
        name: 'Agent IA & Automatisation 24/7',
        targetCategory: 'modern_no_ai',
        targetCountry: 'ALL',
        description: 'Pour entreprises avec un site moderne mais sans répondeur automatique IA.',
        active: true,
        steps: [
            {
                stepNumber: 1,
                delayHours: 0.25, // 15 min
                template: "Allo {{name}}, c'est Ben de Solutions Quasar !",
                template_en: "Hey {{name}}, Ben from Solutions Quasar here!"
            },
            {
                stepNumber: 2,
                delayHours: 0.033, // 2 min
                template: "Super beau site pour {{company}} ! Qui répond à vos clients le soir et la fin de semaine quand vous êtes occupé ? [Rép. STOP pour cesser]",
                template_en: "Great website for {{company}}! Who handles customer messages on evenings & weekends when you're busy? [Reply STOP to opt out]"
            },
            {
                stepNumber: 3,
                delayHours: 24, // J+1
                template: "On installe des assistants IA qui qualifient les leads et réservent directement dans votre agenda 24/7. Curieux de tester une démo ?",
                template_en: "We plug in AI assistants that qualify leads and book appointments 24/7 straight into your calendar. Open to testing a quick demo?"
            },
            {
                stepNumber: 4,
                delayHours: 168, // J+7
                template: "Bonjour {{name}}, l'agent IA se branche sur votre site en moins de 48h. Avez-vous 5 min cette semaine pour voir une simulation ?",
                template_en: "Hi {{name}}, our AI receptionist connects to your existing site in under 48 hours. Got 5 min to test a live simulation?"
            },
            {
                stepNumber: 5,
                delayHours: 720, // J+30
                template: "Dernier mot {{name}}, je vous laisse aller ! Gardez mon contact si vous voulez automatiser vos réponses clients plus tard.",
                template_en: "Last note {{name}}, I'll leave you to it! Keep my number if you ever look to automate customer booking down the road."
            },
            {
                stepNumber: 6,
                delayHours: 1440, // J+60 (2 mois)
                template: "Allo {{name}}, j'espère que tout va bien chez {{company}} ! L'automatisation des demandes clients, toujours dans vos plans ce trimestre ?",
                template_en: "Hey {{name}}, hope things are thriving at {{company}}! Still considering automated booking this quarter, or still on hold?"
            },
            {
                stepNumber: 7,
                delayHours: 2160, // J+90 (3 mois)
                template: "Bonjour {{name}}, petite prise de nouvelles. Comment se déroule votre saison chez {{company}} ?",
                template_en: "Hi {{name}}, quick hello. How is the season going for you and the team at {{company}}?"
            }
        ]
    },
    {
        id: 'seq_social_only',
        name: 'Conversion Réseaux vers Portail Web',
        targetCategory: 'social_only',
        targetCountry: 'ALL',
        description: 'Pour prospects actifs sur Facebook/Instagram sans site web officiel.',
        active: true,
        steps: [
            {
                stepNumber: 1,
                delayHours: 0.25, // 15 min
                template: "Allo {{name}}, c'est Ben de Solutions Quasar !",
                template_en: "Hey {{name}}, Ben from Solutions Quasar here!"
            },
            {
                stepNumber: 2,
                delayHours: 0.033, // 2 min
                template: "Belle présence sur les réseaux pour {{company}} ! Vos abonnés peuvent réserver en ligne directement ou vous devez leur répondre un par un ? [Rép. STOP pour cesser]",
                template_en: "Great social page for {{company}}! Can followers book with you directly, or do you have to reply to DMs manually? [Reply STOP to opt out]"
            },
            {
                stepNumber: 3,
                delayHours: 24, // J+1
                template: "Ajouter un lien de réservation directe dans votre bio double les clients sans perdre de temps en messages. Curieux de voir un aperçu ?",
                template_en: "Adding an instant booking link in your bio doubles your bookings without losing hours in DMs. Open to seeing a quick concept?"
            },
            {
                stepNumber: 4,
                delayHours: 168, // J+7
                template: "Bonjour {{name}}, voici un portail qu'on a relié aux réseaux sociaux : cliniquetn.ca . Qu'en pensez-vous pour {{company}} ?",
                template_en: "Hi {{name}}, here is a clean web portal linked to social profiles: cliniquetn.ca . How would that look for {{company}}?"
            },
            {
                stepNumber: 5,
                delayHours: 720, // J+30
                template: "Dernier petit mot {{name}}, je vous laisse tranquille. Gardez nos coordonnées si vous voulez votre propre portail plus tard !",
                template_en: "Final note {{name}}. Keep our contact handy whenever you're ready to launch your official portal. Best of success!"
            },
            {
                stepNumber: 6,
                delayHours: 1440, // J+60 (2 mois)
                template: "Allo {{name}}, petite pensée pour {{company}}. Avez-vous eu l'occasion d'avancer sur votre vitrine web ce trimestre ?",
                template_en: "Hey {{name}}, thinking of {{company}}! Did you get a chance to build your direct booking link this quarter?"
            },
            {
                stepNumber: 7,
                delayHours: 2160, // J+90 (3 mois)
                template: "Bonjour {{name}}, juste pour prendre des nouvelles. Les affaires vont bien avec votre communauté chez {{company}} ?",
                template_en: "Hi {{name}}, quick check-in. Hope you're having an awesome season with {{company}}!"
            }
        ]
    }
];

// Default sequences carry the same 2 email steps as the live ones, so "Réinitialiser" never removes them
DEFAULT_SEQUENCES.forEach(seq => {
    const mixed = require('./sequence-email-steps').mixSteps(seq);
    if (mixed) seq.steps = mixed;
});

/**
 * Comprehensive 50 US States + Canadian Provinces Timezone Dictionary
 */
const STATE_PROVINCE_TIMEZONE_MAP = {
    // === CANADIAN PROVINCES & TERRITORIES ===
    'NL': 'America/St_Johns', 'NEWFOUNDLAND': 'America/St_Johns',
    'NS': 'America/Halifax',  'NOVA SCOTIA': 'America/Halifax',
    'PE': 'America/Halifax',  'PRINCE EDWARD ISLAND': 'America/Halifax',
    'NB': 'America/Moncton',  'NEW BRUNSWICK': 'America/Moncton',
    'QC': 'America/Toronto',  'QUEBEC': 'America/Toronto',
    'ON': 'America/Toronto',  'ONTARIO': 'America/Toronto',
    'MB': 'America/Winnipeg', 'MANITOBA': 'America/Winnipeg',
    'SK': 'America/Regina',   'SASKATCHEWAN': 'America/Regina',
    'AB': 'America/Edmonton', 'ALBERTA': 'America/Edmonton',
    'BC': 'America/Vancouver','BRITISH COLUMBIA': 'America/Vancouver',
    'YT': 'America/Whitehorse','YUKON': 'America/Whitehorse',
    'NT': 'America/Yellowknife','NORTHWEST TERRITORIES': 'America/Yellowknife',
    'NU': 'America/Iqaluit',  'NUNAVUT': 'America/Iqaluit',

    // === US STATES: EASTERN TIME ===
    'CT': 'America/New_York', 'CONNECTICUT': 'America/New_York',
    'DE': 'America/New_York', 'DELAWARE': 'America/New_York',
    'DC': 'America/New_York', 'DISTRICT OF COLUMBIA': 'America/New_York',
    'FL': 'America/New_York', 'FLORIDA': 'America/New_York',
    'GA': 'America/New_York', 'GEORGIA': 'America/New_York',
    'ME': 'America/New_York', 'MAINE': 'America/New_York',
    'MD': 'America/New_York', 'MARYLAND': 'America/New_York',
    'MA': 'America/New_York', 'MASSACHUSETTS': 'America/New_York',
    'MI': 'America/New_York', 'MICHIGAN': 'America/New_York',
    'NH': 'America/New_York', 'NEW HAMPSHIRE': 'America/New_York',
    'NJ': 'America/New_York', 'NEW JERSEY': 'America/New_York',
    'NY': 'America/New_York', 'NEW YORK': 'America/New_York',
    'NC': 'America/New_York', 'NORTH CAROLINA': 'America/New_York',
    'OH': 'America/New_York', 'OHIO': 'America/New_York',
    'PA': 'America/New_York', 'PENNSYLVANIA': 'America/New_York',
    'RI': 'America/New_York', 'RHODE ISLAND': 'America/New_York',
    'SC': 'America/New_York', 'SOUTH CAROLINA': 'America/New_York',
    'VT': 'America/New_York', 'VERMONT': 'America/New_York',
    'VA': 'America/New_York', 'VIRGINIA': 'America/New_York',
    'WV': 'America/New_York', 'WEST VIRGINIA': 'America/New_York',

    // === US STATES: CENTRAL TIME ===
    'AL': 'America/Chicago',  'ALABAMA': 'America/Chicago',
    'AR': 'America/Chicago',  'ARKANSAS': 'America/Chicago',
    'IL': 'America/Chicago',  'ILLINOIS': 'America/Chicago',
    'IA': 'America/Chicago',  'IOWA': 'America/Chicago',
    'KS': 'America/Chicago',  'KANSAS': 'America/Chicago',
    'KY': 'America/New_York', 'KENTUCKY': 'America/New_York',
    'LA': 'America/Chicago',  'LOUISIANA': 'America/Chicago',
    'MN': 'America/Chicago',  'MINNESOTA': 'America/Chicago',
    'MS': 'America/Chicago',  'MISSISSIPPI': 'America/Chicago',
    'MO': 'America/Chicago',  'MISSOURI': 'America/Chicago',
    'NE': 'America/Chicago',  'NEBRASKA': 'America/Chicago',
    'ND': 'America/Chicago',  'NORTH DAKOTA': 'America/Chicago',
    'OK': 'America/Chicago',  'OKLAHOMA': 'America/Chicago',
    'SD': 'America/Chicago',  'SOUTH DAKOTA': 'America/Chicago',
    'TN': 'America/Chicago',  'TENNESSEE': 'America/Chicago',
    'TX': 'America/Chicago',  'TEXAS': 'America/Chicago',
    'WI': 'America/Chicago',  'WISCONSIN': 'America/Chicago',

    // === US STATES: MOUNTAIN TIME ===
    'AZ': 'America/Phoenix',  'ARIZONA': 'America/Phoenix',
    'CO': 'America/Denver',   'COLORADO': 'America/Denver',
    'ID': 'America/Boise',    'IDAHO': 'America/Boise',
    'MT': 'America/Denver',   'MONTANA': 'America/Denver',
    'NM': 'America/Denver',   'NEW MEXICO': 'America/Denver',
    'UT': 'America/Denver',   'UTAH': 'America/Denver',
    'WY': 'America/Denver',   'WYOMING': 'America/Denver',

    // === US STATES: PACIFIC TIME ===
    'CA': 'America/Los_Angeles', 'CALIFORNIA': 'America/Los_Angeles',
    'NV': 'America/Los_Angeles', 'NEVADA': 'America/Los_Angeles',
    'OR': 'America/Los_Angeles', 'OREGON': 'America/Los_Angeles',
    'WA': 'America/Los_Angeles', 'WASHINGTON': 'America/Los_Angeles',

    // === US STATES: ALASKA & HAWAII ===
    'AK': 'America/Anchorage',   'ALASKA': 'America/Anchorage',
    'HI': 'America/Honolulu',    'HAWAII': 'America/Honolulu'
};

// Comprehensive NPA Area Code Sets for US & Canada
const NPA_PACIFIC = new Set([
    '209', '213', '310', '323', '408', '415', '424', '442', '510', '530', '559', '562', '619', '626', '628', '650', '657', '661', '669', '707', '714', '747', '760', '805', '818', '820', '831', '840', '858', '909', '916', '925', '949', '951',
    '702', '725', '775',
    '503', '541', '971', '458',
    '206', '253', '360', '425', '509', '564',
    '604', '778', '250', '236', '672', '867'
]);

const NPA_MOUNTAIN = new Set([
    '480', '520', '602', '623', '928',
    '303', '719', '720', '970',
    '208', '986',
    '406',
    '505', '575',
    '385', '435', '801',
    '307',
    '403', '780', '587', '825'
]);

const NPA_CENTRAL = new Set([
    '210', '214', '254', '281', '325', '346', '361', '409', '430', '432', '469', '512', '713', '726', '737', '806', '817', '830', '832', '903', '915', '936', '940', '956', '972', '979',
    '217', '224', '309', '312', '331', '618', '630', '708', '773', '779', '815', '847', '872',
    '225', '318', '337', '504', '985',
    '218', '320', '507', '612', '651', '763', '952',
    '314', '417', '573', '636', '660', '816',
    '262', '414', '534', '608', '715', '920',
    '423', '615', '629', '731', '865', '901', '931',
    '205', '251', '256', '334', '938',
    '479', '501', '870',
    '319', '515', '563', '641', '712',
    '316', '620', '785', '913',
    '228', '601', '662', '769',
    '308', '402', '531',
    '701', '605',
    '405', '539', '580', '918',
    '204', '431', '306', '639'
]);

const NPA_ATLANTIC = new Set([
    '506', '902', '782', '709'
]);

const NPA_EASTERN = new Set([
    // Quebec
    '418', '581', '367', '514', '438', '450', '579', '819', '873',
    // Ontario
    '416', '647', '437', '905', '289', '365', '519', '226', '548', '613', '343', '705', '249', '807',
    // US Eastern (NY, PA, NJ, MA, CT, RI, ME, NH, VT, MD, DE, DC, VA, WV, NC, SC, GA, FL, OH, MI, etc.)
    '201', '202', '203', '207', '212', '215', '216', '220', '229', '231', '234', '239', '240', '248', '252',
    '260', '267', '269', '272', '276', '301', '302', '304', '305', '313', '315', '321', '330', '332', '336',
    '339', '347', '351', '352', '380', '386', '401', '404', '407', '410', '412', '413', '419', '434', '440',
    '443', '463', '470', '475', '478', '484', '508', '513', '516', '517', '518', '540', '551', '561', '567',
    '570', '571', '585', '586', '603', '606', '607', '609', '610', '614', '616', '617', '631', '640', '646',
    '667', '678', '680', '681', '689', '703', '704', '706', '716', '717', '718', '724', '727', '732', '734',
    '740', '743', '754', '757', '762', '770', '772', '774', '781', '786', '802', '803', '804', '810', '814',
    '826', '828', '838', '843', '845', '848', '850', '854', '856', '857', '859', '860', '862', '863', '864',
    '878', '904', '908', '910', '912', '914', '917', '919', '929', '934', '937', '941', '947', '954', '959',
    '973', '978', '980', '984', '989'
]);

// Major Canadian Municipalities Timezone Dictionary
const CANADIAN_CITIES_TIMEZONE_MAP = {
    // Quebec -> America/Toronto
    'montreal': 'America/Toronto', 'montréal': 'America/Toronto',
    'quebec': 'America/Toronto', 'québec': 'America/Toronto',
    'laval': 'America/Toronto', 'gatineau': 'America/Toronto',
    'longueuil': 'America/Toronto', 'sherbrooke': 'America/Toronto',
    'saguenay': 'America/Toronto', 'levis': 'America/Toronto', 'lévis': 'America/Toronto',
    'trois-rivieres': 'America/Toronto', 'trois-rivières': 'America/Toronto',
    'terrebonne': 'America/Toronto', 'saint-jean-sur-richelieu': 'America/Toronto',
    'brossard': 'America/Toronto', 'repentigny': 'America/Toronto',
    'saint-jerome': 'America/Toronto', 'saint-jérôme': 'America/Toronto',
    'drummondville': 'America/Toronto', 'granby': 'America/Toronto',
    'mirabel': 'America/Toronto', 'saint-hyacinthe': 'America/Toronto',
    'blainville': 'America/Toronto', 'chateauguay': 'America/Toronto', 'châteauguay': 'America/Toronto',
    'shawinigan': 'America/Toronto', 'rimouski': 'America/Toronto',
    'victoriaville': 'America/Toronto', 'saint-georges': 'America/Toronto',
    'val-d-or': 'America/Toronto', "val-d'or": 'America/Toronto',
    'rouyn-noranda': 'America/Toronto', 'deschambault': 'America/Toronto',
    'portneuf': 'America/Toronto', 'saint-sauveur': 'America/Toronto',
    'vaudreuil-dorion': 'America/Toronto', 'sorel-tracy': 'America/Toronto',
    'saint-eustache': 'America/Toronto', 'mascouche': 'America/Toronto',
    'joliette': 'America/Toronto', 'alma': 'America/Toronto',
    'baie-comeau': 'America/Toronto', 'sept-iles': 'America/Toronto', 'sept-îles': 'America/Toronto',
    'magog': 'America/Toronto', 'mont-tremblant': 'America/Toronto',

    // New Brunswick -> America/Moncton
    'moncton': 'America/Moncton', 'dieppe': 'America/Moncton',
    'saint john': 'America/Moncton', 'fredericton': 'America/Moncton',
    'miramichi': 'America/Moncton', 'edmundston': 'America/Moncton',
    'bathurst': 'America/Moncton', 'riverview': 'America/Moncton',
    'shediac': 'America/Moncton', 'shédiac': 'America/Moncton',
    'caraquet': 'America/Moncton', 'campbellton': 'America/Moncton',

    // Nova Scotia & PEI -> America/Halifax
    'halifax': 'America/Halifax', 'dartmouth': 'America/Halifax',
    'sydney': 'America/Halifax', 'truro': 'America/Halifax',
    'new glasgow': 'America/Halifax', 'yarmouth': 'America/Halifax',
    'charlottetown': 'America/Halifax', 'summerside': 'America/Halifax',

    // Newfoundland -> America/St_Johns
    'st. john\'s': 'America/St_Johns', 'st johns': 'America/St_Johns',
    'mount pearl': 'America/St_Johns', 'corner brook': 'America/St_Johns',

    // Ontario -> America/Toronto
    'toronto': 'America/Toronto', 'ottawa': 'America/Toronto',
    'mississauga': 'America/Toronto', 'brampton': 'America/Toronto',
    'hamilton': 'America/Toronto', 'london': 'America/Toronto',
    'markham': 'America/Toronto', 'vaughan': 'America/Toronto',
    'kitchener': 'America/Toronto', 'windsor': 'America/Toronto',
    'burlington': 'America/Toronto', 'sudbury': 'America/Toronto',
    'barrie': 'America/Toronto', 'oshawa': 'America/Toronto',
    'kingston': 'America/Toronto', 'guelph': 'America/Toronto',
    'waterloo': 'America/Toronto', 'thunder bay': 'America/Toronto',
    'oakville': 'America/Toronto', 'richmond hill': 'America/Toronto',

    // Manitoba -> America/Winnipeg
    'winnipeg': 'America/Winnipeg', 'brandon': 'America/Winnipeg',

    // Saskatchewan -> America/Regina
    'saskatoon': 'America/Regina', 'regina': 'America/Regina',
    'prince albert': 'America/Regina', 'moose jaw': 'America/Regina',

    // Alberta -> America/Edmonton
    'calgary': 'America/Edmonton', 'edmonton': 'America/Edmonton',
    'red deer': 'America/Edmonton', 'lethbridge': 'America/Edmonton',
    'fort mcmurray': 'America/Edmonton', 'medicine hat': 'America/Edmonton',
    'grande prairie': 'America/Edmonton', 'banff': 'America/Edmonton',

    // British Columbia -> America/Vancouver
    'vancouver': 'America/Vancouver', 'surrey': 'America/Vancouver',
    'burnaby': 'America/Vancouver', 'richmond': 'America/Vancouver',
    'victoria': 'America/Vancouver', 'kelowna': 'America/Vancouver',
    'abbotsford': 'America/Vancouver', 'nanaimo': 'America/Vancouver',
    'kamloops': 'America/Vancouver', 'whistler': 'America/Vancouver'
};

function normalizeCityStr(str) {
    if (!str) return '';
    return String(str)
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/['’.-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Resolves recipient timezone with STRICT PRIORITY TO BUSINESS PHYSICAL LOCATION:
 * 
 * 1. Explicit timezone already verified (lead.timezone / lead.businessTimezone)
 * 2. Canadian Postal Code FSA (1st letter) or USA 5-digit ZIP prefix
 * 3. City & Civic Address Mapping (Quebec, Atlantic, Ontario, Prairies, West)
 * 4. State / Province Comprehensive Lookup (50 US States + 13 CA Provinces/Territories)
 * 5. Phone NPA Area Code (SECONDARY FALLBACK ONLY - if no business physical address exists)
 * 6. Conservative Failsafe Default (Pacific Time for USA / Toronto for Canada)
 */
function resolveTimezoneDetails(input = {}) {
    if (typeof input === 'string') {
        input = { phone: input };
    }
    const {
        phone,
        postalCode,
        postal_code,
        zip,
        zip_code,
        address,
        formattedAddress,
        street_address,
        city,
        state,
        province,
        country,
        timezone,
        businessTimezone
    } = input;

    const rawTz = String(timezone || businessTimezone || '').trim();
    const rawZip = String(postalCode || postal_code || zip || zip_code || '').trim().toUpperCase();
    const rawCity = String(city || '').trim();
    const rawProv = String(province || state || '').trim().toUpperCase();
    const rawAddr = String(address || formattedAddress || street_address || '').trim().toUpperCase();
    const rawCountry = String(country || '').trim().toUpperCase();
    const cleanPhone = String(phone || '').replace(/[^\d]/g, '');

    // Phone NPA calculation (for secondary fallback and divergence detection)
    let phoneTz = null;
    let npa = '';
    if (cleanPhone.startsWith('1') && cleanPhone.length === 11) {
        npa = cleanPhone.slice(1, 4);
    } else if (cleanPhone.length === 10) {
        npa = cleanPhone.slice(0, 3);
    }
    if (npa) {
        if (NPA_ATLANTIC.has(npa)) {
            phoneTz = ['709'].includes(npa) ? 'America/St_Johns' : (['902', '782'].includes(npa) ? 'America/Halifax' : 'America/Moncton');
        } else if (NPA_EASTERN.has(npa)) {
            phoneTz = 'America/Toronto';
        } else if (NPA_PACIFIC.has(npa)) {
            phoneTz = ['604', '778', '250', '236', '672'].includes(npa) ? 'America/Vancouver' : 'America/Los_Angeles';
        } else if (NPA_MOUNTAIN.has(npa)) {
            if (['403', '780', '587', '825'].includes(npa)) phoneTz = 'America/Edmonton';
            else if (['480', '520', '602', '623', '928'].includes(npa)) phoneTz = 'America/Phoenix';
            else phoneTz = 'America/Denver';
        } else if (NPA_CENTRAL.has(npa)) {
            if (['204', '431'].includes(npa)) phoneTz = 'America/Winnipeg';
            else if (['306', '639'].includes(npa)) phoneTz = 'America/Regina';
            else phoneTz = 'America/Chicago';
        }
    }

    // P1. Explicit valid IANA Timezone stored on lead
    if (rawTz && (rawTz.includes('/') || ['UTC', 'EST', 'EDT', 'CST', 'CDT', 'MST', 'MDT', 'PST', 'PDT', 'AST', 'ADT'].includes(rawTz))) {
        let validTz = rawTz;
        if (validTz === 'EDT' || validTz === 'EST') validTz = 'America/Toronto';
        if (validTz === 'ADT' || validTz === 'AST') validTz = 'America/Moncton';
        if (validTz === 'CDT' || validTz === 'CST') validTz = 'America/Chicago';
        if (validTz === 'MDT' || validTz === 'MST') validTz = 'America/Denver';
        if (validTz === 'PDT' || validTz === 'PST') validTz = 'America/Los_Angeles';
        return {
            timezone: validTz,
            source: 'explicit',
            isFallbackPhone: false,
            city: rawCity || null,
            state: rawProv || null,
            postalCode: rawZip || null,
            phoneTimezone: phoneTz,
            divergence: Boolean(phoneTz && phoneTz !== validTz)
        };
    }

    // P2. Canadian Postal Code FSA (1st letter) or US 5-digit ZIP
    const caZipMatch = rawZip.match(/^[A-Z]\d[A-Z]/i) || rawAddr.match(/\b([A-Z]\d[A-Z])(?:\s*\d[A-Z]\d)?\b/i);
    if (caZipMatch) {
        const firstChar = (caZipMatch[1] ? caZipMatch[1][0] : caZipMatch[0][0]).toUpperCase();
        const fsaMap = {
            'A': 'America/St_Johns', // NL
            'B': 'America/Halifax',  // NS
            'C': 'America/Halifax',  // PE
            'E': 'America/Moncton',  // NB
            'G': 'America/Toronto',  // QC East
            'H': 'America/Toronto',  // QC Montreal
            'J': 'America/Toronto',  // QC West
            'K': 'America/Toronto',  // ON East
            'L': 'America/Toronto',  // ON Central
            'M': 'America/Toronto',  // ON Toronto
            'N': 'America/Toronto',  // ON South
            'P': 'America/Toronto',  // ON North
            'R': 'America/Winnipeg', // MB
            'S': 'America/Regina',   // SK
            'T': 'America/Edmonton', // AB
            'V': 'America/Vancouver',// BC
            'X': 'America/Yellowknife',
            'Y': 'America/Whitehorse'
        };
        if (fsaMap[firstChar]) {
            const tz = fsaMap[firstChar];
            return {
                timezone: tz,
                source: 'postal_code',
                isFallbackPhone: false,
                city: rawCity || null,
                state: rawProv || null,
                postalCode: rawZip || caZipMatch[0],
                phoneTimezone: phoneTz,
                divergence: Boolean(phoneTz && phoneTz !== tz)
            };
        }
    }

    const usZipMatch = (rawZip.match(/\b\d{5}\b/) || rawAddr.match(/\b\d{5}\b/));
    if (usZipMatch) {
        const zipPrefix = parseInt(usZipMatch[0].slice(0, 3), 10);
        let tz = null;
        if (zipPrefix >= 0 && zipPrefix <= 499) tz = 'America/New_York';
        else if (zipPrefix >= 500 && zipPrefix <= 799) tz = 'America/Chicago';
        else if (zipPrefix >= 800 && zipPrefix <= 899) tz = (zipPrefix >= 850 && zipPrefix <= 865) ? 'America/Phoenix' : 'America/Denver';
        else if (zipPrefix >= 900 && zipPrefix <= 969) tz = 'America/Los_Angeles';
        else if (zipPrefix >= 967 && zipPrefix <= 968) tz = 'America/Honolulu';
        else if (zipPrefix >= 995 && zipPrefix <= 999) tz = 'America/Anchorage';

        if (tz) {
            return {
                timezone: tz,
                source: 'postal_code',
                isFallbackPhone: false,
                city: rawCity || null,
                state: rawProv || null,
                postalCode: usZipMatch[0],
                phoneTimezone: phoneTz,
                divergence: Boolean(phoneTz && phoneTz !== tz)
            };
        }
    }

    // P3. City & Civic Address Mapping (Physical Business Location)
    if (rawCity) {
        const normCity = normalizeCityStr(rawCity);
        for (const [cName, cTz] of Object.entries(CANADIAN_CITIES_TIMEZONE_MAP)) {
            if (normCity === normalizeCityStr(cName)) {
                return {
                    timezone: cTz,
                    source: 'city',
                    isFallbackPhone: false,
                    city: rawCity,
                    state: rawProv || null,
                    postalCode: rawZip || null,
                    phoneTimezone: phoneTz,
                    divergence: Boolean(phoneTz && phoneTz !== cTz)
                };
            }
        }
    }

    if (rawAddr) {
        const normAddr = normalizeCityStr(rawAddr);
        for (const [cName, cTz] of Object.entries(CANADIAN_CITIES_TIMEZONE_MAP)) {
            const re = new RegExp(`\\b${normalizeCityStr(cName)}\\b`, 'i');
            if (re.test(normAddr)) {
                return {
                    timezone: cTz,
                    source: 'address_city',
                    isFallbackPhone: false,
                    city: cName,
                    state: rawProv || null,
                    postalCode: rawZip || null,
                    phoneTimezone: phoneTz,
                    divergence: Boolean(phoneTz && phoneTz !== cTz)
                };
            }
        }
    }

    // P4. State / Province Comprehensive Lookup
    if (rawProv) {
        if (STATE_PROVINCE_TIMEZONE_MAP[rawProv]) {
            const tz = STATE_PROVINCE_TIMEZONE_MAP[rawProv];
            return {
                timezone: tz,
                source: 'province',
                isFallbackPhone: false,
                city: rawCity || null,
                state: rawProv,
                postalCode: rawZip || null,
                phoneTimezone: phoneTz,
                divergence: Boolean(phoneTz && phoneTz !== tz)
            };
        }
        for (const [st, tz] of Object.entries(STATE_PROVINCE_TIMEZONE_MAP)) {
            const re = new RegExp(`\\b${st}\\b`, 'i');
            if (re.test(rawProv) || re.test(rawAddr)) {
                return {
                    timezone: tz,
                    source: 'province',
                    isFallbackPhone: false,
                    city: rawCity || null,
                    state: st,
                    postalCode: rawZip || null,
                    phoneTimezone: phoneTz,
                    divergence: Boolean(phoneTz && phoneTz !== tz)
                };
            }
        }
    }

    // P5. Area Code (NPA 3 digits) FALLBACK ONLY - if no business physical address was provided
    if (phoneTz) {
        return {
            timezone: phoneTz,
            source: 'phone_fallback',
            isFallbackPhone: true,
            city: null,
            state: null,
            postalCode: null,
            phoneTimezone: phoneTz,
            divergence: false
        };
    }

    // P6. BULLETPROOF FAILSAFE DEFAULT:
    // Canada -> America/Toronto
    // USA / Unknown -> America/Los_Angeles (Pacific Time)
    const isCanada = rawCountry === 'CA' || rawCountry === 'CANADA' || rawCountry === 'CAN' || rawProv.includes('QUEBEC') || rawProv.includes('ONTARIO');
    const defaultTz = isCanada ? 'America/Toronto' : 'America/Los_Angeles';

    return {
        timezone: defaultTz,
        source: 'failsafe',
        isFallbackPhone: false,
        city: null,
        state: null,
        postalCode: null,
        phoneTimezone: phoneTz,
        divergence: false
    };
}

/**
 * Backward-compatible resolver returning string timezone identifier
 */
function resolveTimezone(input, returnDetails = false) {
    const details = resolveTimezoneDetails(input);
    return returnDetails ? details : details.timezone;
}

const CANADIAN_AREA_CODES = new Set([
    '204', '226', '236', '249', '250', '289', '306', '343', '365', '367', '368', '403', '416', '418',
    '428', '431', '437', '438', '450', '506', '514', '519', '548', '579', '581', '584', '587', '604', '613',
    '639', '647', '672', '683', '705', '709', '742', '753', '778', '780', '782', '807', '819', '825', '867', '873', '879', '902', '905'
]);

/**
 * Resolves lead country code ('CA', 'US', 'FR', 'GB', or 'ALL')
 */
function resolveLeadCountry(lead) {
    if (!lead) return 'ALL';
    const c = String(lead.country || '').toUpperCase().trim();
    if (c === 'CA' || c === 'CAN' || c.includes('CANADA')) return 'CA';
    if (c === 'US' || c === 'USA' || c.includes('UNITED STATES') || c.includes('ÉTATS-UNIS')) return 'US';
    if (c === 'FR' || c === 'FRA' || c.includes('FRANCE')) return 'FR';
    if (c === 'GB' || c === 'UK' || c.includes('ROYAUME-UNI') || c.includes('UNITED KINGDOM')) return 'GB';

    // Check Canadian Postal Code
    const postal = String(lead.postal_code || lead.postalCode || '').trim();
    if (/^[A-Z]\d[A-Z]/i.test(postal)) return 'CA';

    // Check Province / State
    const p = String(lead.province || lead.state || '').toUpperCase().trim();
    const caProvinces = ['QC', 'QUEBEC', 'QUÉBEC', 'PEI', 'ON', 'ONTARIO', 'BC', 'BRITISH COLUMBIA', 'AB', 'ALBERTA', 'MB', 'MANITOBA', 'SK', 'SASKATCHEWAN', 'NB', 'NEW BRUNSWICK', 'NS', 'NOVA SCOTIA', 'PE', 'PRINCE EDWARD ISLAND', 'NL', 'NEWFOUNDLAND', 'YT', 'YUKON', 'NT', 'NORTHWEST TERRITORIES', 'NU', 'NUNAVUT'];
    if (caProvinces.includes(p)) return 'CA';

    const cleanPhone = String(lead.phone || lead.phoneNumber || '').replace(/[^\d+]/g, '');
    if (cleanPhone.startsWith('+33') || cleanPhone.startsWith('0033')) return 'FR';
    if (cleanPhone.startsWith('+44') || cleanPhone.startsWith('0044')) return 'GB';

    // NPA check for North American +1 numbers
    let npa = '';
    const digitsOnly = cleanPhone.replace(/^\+/, '');
    if (digitsOnly.startsWith('1') && digitsOnly.length === 11) {
        npa = digitsOnly.slice(1, 4);
    } else if (digitsOnly.length === 10) {
        npa = digitsOnly.slice(0, 3);
    }

    if (npa) {
        if (CANADIAN_AREA_CODES.has(npa)) return 'CA';
        return 'US';
    }

    return 'ALL';
}

/**
 * Extracts zoned date parts using Intl.DateTimeFormat
 */
function getZonedParts(date, timezone) {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        weekday: 'short',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        hour12: false
    });
    const parts = {};
    formatter.formatToParts(date).forEach(p => { parts[p.type] = p.value; });
    return {
        weekday: parts.weekday,
        year: parseInt(parts.year, 10),
        month: parseInt(parts.month, 10),
        day: parseInt(parts.day, 10),
        hour: parseInt(parts.hour, 10),
        minute: parseInt(parts.minute, 10)
    };
}

/**
 * Returns true if the given date falls into legal business hours (09:30 - 17:30, Mon-Fri) in the target timezone
 * Strictly excludes Saturday and Sunday.
 */
function isWithinLegalWindow(date, timezone = 'America/Los_Angeles') {
    try {
        const { weekday, hour, minute } = getZonedParts(date, timezone);
        // Weekend check: Sat and Sun strictly excluded
        if (weekday === 'Sat' || weekday === 'Sun') return false;

        // Legal business hours: 09:30 to 17:30 in recipient timezone
        if (hour < 9 || (hour === 9 && minute < 30) || hour >= 18) return false;

        return true;
    } catch (_) {
        return false;
    }
}

/**
 * Calculates the next legal send timestamp in recipient timezone
 * Automatically bumps past night/weekend to Monday at 09:30 - 10:15 AM local time
 */
function getNextLegalSendTime(targetDate, timezone = 'America/Los_Angeles') {
    let d = new Date(targetDate);
    // Check up to 10 days ahead in 30-minute steps
    const maxSteps = 10 * 24 * 2; // 480 steps = 10 days
    for (let step = 0; step < maxSteps; step++) {
        if (isWithinLegalWindow(d, timezone)) {
            return d.toISOString();
        }
        d = new Date(d.getTime() + 30 * 60 * 1000);
    }
    return d.toISOString();
}

/**
 * Computes the relative delay in hours between two consecutive sequence steps.
 * Handles both relative and cumulative step delays safely, ensuring:
 * - Step 2 (Double SMS): minimum 2 minutes
 * - Step 3+ (Relances): minimum 20 hours to prevent same-day / immediate rapid firing
 */
function calculateStepIntervalHours(currStepNumber, currDelayHours, prevDelayHours) {
    let deltaHours = currDelayHours;
    if (prevDelayHours !== undefined && prevDelayHours !== null && currDelayHours > prevDelayHours) {
        deltaHours = currDelayHours - prevDelayHours;
    }
    // Step 2 (Double SMS): minimum 2 minutes
    if (currStepNumber === 2 && deltaHours < 0.033) {
        deltaHours = 0.033;
    }
    // Step 3+ (Relances / follow-ups): minimum 20 hours to prevent same-day rapid firing
    if (currStepNumber >= 3 && deltaHours < 20) {
        deltaHours = 24;
    }
    return deltaHours;
}

/**
 * Loads or initializes Sequence Settings from Firestore
 */
async function getSequenceSettings() {
    try {
        const docSnap = await db.collection('settings').doc('sms_sequence_config').get();
        if (docSnap.exists) {
            return { ...DEFAULT_SETTINGS, ...docSnap.data() };
        }
    } catch (err) {
        console.warn("[Sequences] Error reading config, using defaults:", err.message);
    }
    return { ...DEFAULT_SETTINGS };
}

/**
 * Saves Sequence Settings
 */
async function saveSequenceSettings(settings) {
    const current = await getSequenceSettings();
    const toSave = {
        dryRun: settings.dryRun !== undefined ? Boolean(settings.dryRun) : current.dryRun,
        autoSendEnabled: settings.autoSendEnabled !== undefined ? Boolean(settings.autoSendEnabled) : current.autoSendEnabled,
        adminAlertPhone: settings.adminAlertPhone || current.adminAlertPhone || DEFAULT_SETTINGS.adminAlertPhone,
        adminAlertsEnabled: settings.adminAlertsEnabled !== undefined ? Boolean(settings.adminAlertsEnabled) : current.adminAlertsEnabled,
        adminAlertEmail: settings.adminAlertEmail !== undefined ? String(settings.adminAlertEmail).trim() : (current.adminAlertEmail || DEFAULT_SETTINGS.adminAlertEmail),
        adminEmailAlertsEnabled: settings.adminEmailAlertsEnabled !== undefined ? Boolean(settings.adminEmailAlertsEnabled) : (current.adminEmailAlertsEnabled !== undefined ? current.adminEmailAlertsEnabled : true),
        notifyOnReply: settings.notifyOnReply !== undefined ? Boolean(settings.notifyOnReply) : current.notifyOnReply !== false,
        notifyOnBooking: settings.notifyOnBooking !== undefined ? Boolean(settings.notifyOnBooking) : current.notifyOnBooking !== false,
        notifyOnHunterBatch: settings.notifyOnHunterBatch !== undefined ? Boolean(settings.notifyOnHunterBatch) : current.notifyOnHunterBatch !== false,
        notifyOnVapiCall: settings.notifyOnVapiCall !== undefined ? Boolean(settings.notifyOnVapiCall) : current.notifyOnVapiCall !== false,
        batchSize: parseInt(settings.batchSize, 10) || current.batchSize || 25,
        usSmsProvider: settings.usSmsProvider === 'twilio' ? 'twilio' : (current.usSmsProvider || DEFAULT_SETTINGS.usSmsProvider),
        usTelnyxPhone: settings.usTelnyxPhone !== undefined
            ? (twilioService.normalizePhone(settings.usTelnyxPhone) || DEFAULT_SETTINGS.usTelnyxPhone)
            : (current.usTelnyxPhone || DEFAULT_SETTINGS.usTelnyxPhone),
        caTwilioPhone: settings.caTwilioPhone !== undefined
            ? (twilioService.normalizePhone(settings.caTwilioPhone) || DEFAULT_SETTINGS.caTwilioPhone)
            : (current.caTwilioPhone || DEFAULT_SETTINGS.caTwilioPhone),
        usTelnyxPhones: Array.isArray(settings.usTelnyxPhones)
            ? settings.usTelnyxPhones.slice(0, 49).map(p => ({
                number: smsPool.normalizePhone(p.number),
                label: String(p.label || '').trim().slice(0, 60),
                state: String(p.state || '').trim().toUpperCase().slice(0, 4),
                active: p.active !== false,
                warmedUp: Boolean(p.warmedUp),
                warmupStartDate: String(p.warmupStartDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
                dailyCap: Math.min(500, Math.max(10, parseInt(p.dailyCap, 10) || 200))
            })).filter(p => p.number)
            : (Array.isArray(current.usTelnyxPhones) && current.usTelnyxPhones.length ? current.usTelnyxPhones : DEFAULT_SETTINGS.usTelnyxPhones),
        caTwilioPhones: Array.isArray(settings.caTwilioPhones)
            ? settings.caTwilioPhones.slice(0, 20).map(p => ({
                number: smsPool.normalizePhone(p.number),
                label: String(p.label || '').trim().slice(0, 60),
                state: String(p.state || '').trim().toUpperCase().slice(0, 4),
                active: p.active !== false,
                warmedUp: Boolean(p.warmedUp),
                warmupStartDate: String(p.warmupStartDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
                dailyCap: Math.min(500, Math.max(10, parseInt(p.dailyCap, 10) || 250))
            })).filter(p => p.number)
            : (Array.isArray(current.caTwilioPhones) && current.caTwilioPhones.length ? current.caTwilioPhones : DEFAULT_SETTINGS.caTwilioPhones),
        usGlobalDailyCap: Math.min(10000, Math.max(50, parseInt(settings.usGlobalDailyCap, 10) || current.usGlobalDailyCap || DEFAULT_SETTINGS.usGlobalDailyCap)),
        tmobileDailyCap: Math.min(5000, Math.max(50, parseInt(settings.tmobileDailyCap, 10) || current.tmobileDailyCap || DEFAULT_SETTINGS.tmobileDailyCap)),
        caGlobalDailyCap: Math.min(5000, Math.max(50, parseInt(settings.caGlobalDailyCap, 10) || current.caGlobalDailyCap || DEFAULT_SETTINGS.caGlobalDailyCap)),
        emailFromName: settings.emailFromName !== undefined ? String(settings.emailFromName).trim().slice(0, 80) : (current.emailFromName || DEFAULT_SETTINGS.emailFromName),
        emailCompany: settings.emailCompany !== undefined ? String(settings.emailCompany).trim().slice(0, 80) : (current.emailCompany || DEFAULT_SETTINGS.emailCompany),
        emailPostalAddress: settings.emailPostalAddress !== undefined ? String(settings.emailPostalAddress).trim().slice(0, 200) : (current.emailPostalAddress || DEFAULT_SETTINGS.emailPostalAddress),
        emailDailyCap: Math.min(200, Math.max(1, parseInt(settings.emailDailyCap, 10) || current.emailDailyCap || DEFAULT_SETTINGS.emailDailyCap)),
        emailPerTick: Math.min(10, Math.max(1, parseInt(settings.emailPerTick, 10) || current.emailPerTick || DEFAULT_SETTINGS.emailPerTick)),
        emailLiveEnabled: settings.emailLiveEnabled !== undefined ? Boolean(settings.emailLiveEnabled) : current.emailLiveEnabled === true,
        emailPhone: settings.emailPhone !== undefined ? String(settings.emailPhone).trim().slice(0, 40) : (current.emailPhone ?? DEFAULT_SETTINGS.emailPhone),
        emailContactEmail: settings.emailContactEmail !== undefined ? String(settings.emailContactEmail).trim().slice(0, 120) : (current.emailContactEmail ?? DEFAULT_SETTINGS.emailContactEmail),
        emailWebsite: settings.emailWebsite !== undefined ? String(settings.emailWebsite).trim().slice(0, 120) : (current.emailWebsite ?? DEFAULT_SETTINGS.emailWebsite),
        emailSignatureImageUrl: settings.emailSignatureImageUrl !== undefined
            ? (/^https:\/\/\S+$/i.test(String(settings.emailSignatureImageUrl).trim()) ? String(settings.emailSignatureImageUrl).trim().slice(0, 500) : '')
            : (current.emailSignatureImageUrl ?? DEFAULT_SETTINGS.emailSignatureImageUrl),
        emailTestRecipient: settings.emailTestRecipient !== undefined ? String(settings.emailTestRecipient).trim().slice(0, 120) : (current.emailTestRecipient || ''),
        updatedAt: new Date().toISOString()
    };
    await db.collection('settings').doc('sms_sequence_config').set(toSave, { merge: true });

    // Sync dryRun across all ACTIVE sequence instances so upcoming steps respect the global switch
    if (settings.dryRun !== undefined) {
        const newDryRun = Boolean(settings.dryRun);
        try {
            const activeInstancesSnap = await db.collection('sequence_instances')
                .where('status', '==', 'ACTIVE')
                .get();
            if (!activeInstancesSnap.empty) {
                const batch = db.batch();
                activeInstancesSnap.docs.forEach(docSnap => {
                    batch.update(docSnap.ref, { dryRun: newDryRun, updatedAt: new Date().toISOString() });
                });
                await batch.commit();
                console.log(`[Sequences] Synchronized dryRun=${newDryRun} across ${activeInstancesSnap.size} active instances.`);
            }
        } catch (errSync) {
            console.warn("[Sequences] Error synchronizing dryRun across active instances:", errSync.message);
        }
    }

    return toSave;
}

/**
 * Detects whether a lead should receive French or English SMS sequences.
 * RULE: English by default, UNLESS in Quebec (QC) or clearly Francophone.
 */
function isLeadFrancophone(lead = {}) {
    // 1. Explicit preference on lead document takes top priority
    const explicitLang = lead.preferredLanguage || lead.language || lead.lang;
    if (explicitLang) {
        return String(explicitLang).toLowerCase().startsWith('fr');
    }

    const bizName = String(lead.business_name || lead.company || lead.name || '').trim();
    const cleanBiz = bizName.toLowerCase();

    // 2. Explicit French business naming patterns
    const frPatterns = /\b(clinique|rénovation|renovation|plomberie|toiture|menuiserie|électricien|electricite|avocat|notaire|comptable|esthétique|esthetique|coiffure|boutique|chiropratique|santé|sante|dentaire|ébénisterie|paysagiste)\b/i;
    if (frPatterns.test(cleanBiz)) {
        return true;
    }

    // 3. Clear English naming patterns or English possessive (e.g. Sasha's colors, Bob's Barbershop)
    const enPatterns = /\b(colors|colour|barbershop|bakery|cleaning|landscaping|roofing|plumbing|auto repair|beauty|lounge|studio|tattoo|fitness|wellness|spa|designs|consulting|nails|lashes|hair|barber)\b/i;
    const hasEnglishPossessive = /^[a-zA-Z0-9]+'s\s+[a-zA-Z]/i.test(bizName);
    if ((hasEnglishPossessive || enPatterns.test(cleanBiz)) && !frPatterns.test(cleanBiz)) {
        return false;
    }

    const prov = String(lead.province || lead.state || '').trim().toUpperCase();
    const city = String(lead.city || '').trim().toLowerCase();
    const address = String(lead.address || lead.formattedAddress || '').toUpperCase();
    const postal = String(lead.postal_code || lead.postalCode || '').trim().toUpperCase();
    const cleanPhone = String(lead.phone || '').replace(/[^\d]/g, '');

    // 4. Quebec province check
    if (prov === 'QC' || prov === 'QUEBEC' || prov === 'QUÉBEC' || 
        address.includes(' QC ') || address.includes(', QC') || address.includes('QUEBEC') || address.includes('QUÉBEC')) {
        return true;
    }

    // 5. Quebec Canadian Postal Code FSA (G, H, J)
    if (/^[GHJ]\d[A-Z]/.test(postal)) {
        return true;
    }

    // 6. Quebec Phone Area Codes (NPA)
    if (cleanPhone.length >= 10) {
        const areaCode = cleanPhone.length === 11 && cleanPhone.startsWith('1')
            ? cleanPhone.slice(1, 4)
            : cleanPhone.slice(0, 3);
        const qcAreaCodes = ['418', '581', '367', '514', '438', '450', '579', '819', '873'];
        if (qcAreaCodes.includes(areaCode)) {
            return true;
        }
    }

    // 7. Well-known Quebec cities
    const qcCities = [
        'montréal', 'montreal', 'québec', 'quebec', 'laval', 'gatineau', 'longueuil', 'sherbrooke',
        'lévis', 'levis', 'saguenay', 'trois-rivières', 'trois-rivieres', 'terrebonne', 'saint-jean-sur-richelieu',
        'brossard', 'repentigny', 'drummondville', 'saint-jérôme', 'saint-jerome', 'granby', 'blainville',
        'mirabel', 'shawinigan', 'rimouski', 'victoriaville', 'rouyn-noranda', 'châteauguay', 'saint-hyacinthe',
        'magog', 'val-d-or', 'alma', 'baie-comeau', 'sept-îles', 'deschambault'
    ];
    if (qcCities.some(c => city.includes(c))) {
        return true;
    }

    // 8. DEFAULT: English for all other Canada provinces and all US states!
    return false;
}

/**
 * Retrieves all available Sequences (from Firestore or default seed)
 */
async function getSequences() {
    // A failed read must not fall back to the defaults: they are open to every country
    {
        const snap = await db.collection('sms_sequences').get();
        if (!snap.empty) {
            let list = [];
            for (const d of snap.docs) {
                let data = { id: d.id, ...d.data() };
                const defaultSeq = DEFAULT_SEQUENCES.find(s => s.id === d.id);
                if (defaultSeq) {
                    let updated = false;
                    // Compare SMS steps only: email steps added in Firestore must not trigger a reset to the defaults
                    const smsOnly = (arr) => (arr || []).filter(st => !isEmailStep(st));
                    if (!data.steps || smsOnly(data.steps).length < smsOnly(defaultSeq.steps).length) {
                        data.steps = defaultSeq.steps;
                        data.targetCountry = data.targetCountry || defaultSeq.targetCountry;
                        data.name = defaultSeq.name;
                        data.description = defaultSeq.description;
                        updated = true;
                    } else {
                        const defSms = smsOnly(defaultSeq?.steps);
                        let smsIdx = -1;
                        data.steps.forEach((st) => {
                            if (isEmailStep(st)) return; // email steps are never patched from the SMS defaults
                            const defStep = defSms[++smsIdx];
                            if (st.template && st.template.includes('Maxime')) {
                                st.template = st.template.replace(/Maxime/g, 'Ben');
                                updated = true;
                            }
                            if (st.template && st.template.includes('solutionsquasar.ca/demo')) {
                                st.template = st.template.replace(/https?:\/\/solutionsquasar\.ca\/demo/g, 'https://cliniquetn.ca et https://caissiecapeoasis.com');
                                updated = true;
                            }
                            if (!st.template_en && defStep?.template_en) {
                                st.template_en = defStep.template_en;
                                updated = true;
                            }
                        });
                    }
                    if (data.targetCountry === 'FR' || data.targetCountry === 'GB') {
                        data.targetCountry = 'ALL';
                        updated = true;
                    }
                    if (updated) {
                        try {
                            await d.ref.update({
                                steps: data.steps,
                                targetCountry: data.targetCountry || 'ALL',
                                name: data.name,
                                description: data.description,
                                updatedAt: new Date().toISOString()
                            });
                        } catch (_) {}
                    }
                }
                list.push(data);
            }

            // Auto-seed any newly added default sequences (e.g. seq_missing_gmb_website)
            for (const defSeq of DEFAULT_SEQUENCES) {
                if (!list.some(s => s.id === defSeq.id)) {
                    try {
                        await db.collection('sms_sequences').doc(defSeq.id).set(defSeq);
                        list.push(defSeq);
                    } catch (_) {}
                }
            }

            return list;
        }
    }

    // Seed default sequences to Firestore if empty
    try {
        for (const seq of DEFAULT_SEQUENCES) {
            await db.collection('sms_sequences').doc(seq.id).set(seq);
        }
    } catch (_) {}

    return DEFAULT_SEQUENCES;
}

/**
 * Resolves the most relevant live demo link for a given lead
 */
function resolveDemoUrl(lead = {}) {
    const text = `${lead.industry || ''} ${lead.category || ''} ${lead.business_name || ''} ${lead.name || ''}`.toLowerCase();
    const isHealthOrMedical = /(santé|sante|clinique|clinic|dentist|dentiste|chiro|médic|medic|soin|spa|physio|avocat|lawyer|comptable|accountant|doctor|docteur)/i.test(text);
    return isHealthOrMedical ? 'https://cliniquetn.ca' : 'https://caissiecapeoasis.com';
}

/**
 * Detects and extracts a legitimate human first name from lead fields.
 * Returns null if the name is missing, equals the company name, or matches corporate keywords.
 * NEVER allows a company name, legal form, or stop-word (like "the") to be treated as a human name!
 */
function extractHumanFirstName(lead = {}) {
    if (!lead || typeof lead !== 'object') return null;

    const biz = String(lead.company || lead.business_name || '').trim().toLowerCase();
    
    // Explicit person name candidates in order of priority
    const candidates = [
        lead.first_name,
        lead.firstName,
        lead.contact_name,
        lead.contactName,
        lead.manager_name,
        lead.managerName,
        lead.dm_name,
        lead.dmName,
        lead.contactPerson,
        lead.contact_person,
        lead.owner_name,
        lead.ownerName,
        lead.name
    ];

    // Corporate keywords that must NEVER be treated as a human person's name
    const bizKeywords = /\b(inc|ltd|llc|corp|co|clinique|clinic|centre|center|spa|salon|garage|plomberie|toiture|rénovation|renovation|services|service|boutique|groupe|group|auto|esthetique|esthétique|chiro|dentaire|dentist|restaurant|bar|cafe|café|hôtel|hotel|motel|lavage|gym|studio|avocat|notaire|entrepôt|entrepot|tutorat|tutoring|school|academy|learning|wellness|nails|laser|solutions|consulting|marketing|agency|agence|management|transport|logistics|plumbing|roofing|construction|realty|realtor|electric|painting|landscaping|cleaning|security|physio|therapy|medical|dental|optical|florist|bakery|catering)\b/i;

    // Articles, prepositions, and generic stop-words
    const stopWords = /^(the|le|la|les|l'|un|une|des|a|an|du|de|d'|and|et|at|in|on|of|for|pour|par)$/i;

    for (const cand of candidates) {
        if (!cand || typeof cand !== 'string') continue;
        const trimmed = cand.trim();
        if (!trimmed) continue;
        const lower = trimmed.toLowerCase();

        // If candidate matches or is contained inside the company/business name, reject
        if (biz && (lower === biz || biz.startsWith(lower) || biz.endsWith(lower) || biz.includes(lower))) {
            continue;
        }

        // If candidate contains corporate/business naming keywords, reject
        if (bizKeywords.test(lower)) {
            continue;
        }

        // Extract first word
        const firstWord = trimmed.split(/\s+/)[0].replace(/[^a-zA-ZÀ-ÿ-]/g, '');
        if (!firstWord || firstWord.length < 2) continue;

        // Reject if first word is a stop-word (e.g. "the", "le", "la")
        if (stopWords.test(firstWord.toLowerCase())) {
            continue;
        }

        // Reject if first word itself matches corporate keywords
        if (bizKeywords.test(firstWord.toLowerCase())) {
            continue;
        }

        // Also check if first word is part of the company name
        if (biz && biz.includes(firstWord.toLowerCase())) {
            continue;
        }

        // Clean & capitalize properly (e.g. "stéphane" -> "Stéphane")
        return firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
    }

    return null;
}

/**
 * Replaces message placeholders {{name}}, {{company}}, {{city}}, {{industry}}, {{demo_url}}, {{demo_clinic}}, {{demo_oasis}}
 * with smart grammatical fallback when person name is unknown (e.g. "Bonjour," instead of "Bonjour Entreprise Inc,")
 */
function interpolateTemplate(template, lead = {}, isFr = true) {
    if (!template) return '';
    
    const humanName = extractHumanFirstName(lead);
    const defaultCompany = isFr ? 'votre entreprise' : 'your business';
    const defaultCity = isFr ? 'votre secteur' : 'your area';
    const defaultIndustry = isFr ? 'votre domaine' : 'your industry';

    const company = lead.company || lead.business_name || defaultCompany;
    const city = lead.city || defaultCity;
    const industry = lead.industry || lead.category || defaultIndustry;
    const platformName = lead.directory_platform || (isFr ? 'une plateforme tierce' : 'a third-party platform');

    let text = template;

    if (humanName) {
        text = text.replace(/{{name}}/g, humanName);
    } else {
        // French replacements without awkward repetitions or punctuation glitches
        text = text.replace(/Allo\s+{{name}}\s*([,!])?/gi, (_, p) => p ? `Allo ${p}` : 'Allo,');
        text = text.replace(/Bonjour\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Bonjour ${p}` : 'Bonjour,');
        text = text.replace(/Rebonjour\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Rebonjour ${p}` : 'Rebonjour,');
        text = text.replace(/Dernier\s+petit\s+mot\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Dernier petit mot ${p}` : 'Dernier petit mot,');
        text = text.replace(/Dernier\s+message\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Dernier message ${p}` : 'Dernier message,');
        text = text.replace(/Dernier\s+mot\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Dernier mot ${p}` : 'Dernier mot,');
        text = text.replace(/Dernier\s+suivi\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Dernier suivi ${p}` : 'Dernier suivi,');
        text = text.replace(/Dernier\s+suivi\s+de\s+courtoisie\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Dernier suivi de courtoisie ${p}` : 'Dernier suivi de courtoisie.');

        // English replacements
        text = text.replace(/Hey\s+{{name}}\s*([,!])?/gi, (_, p) => p ? `Hey ${p}` : 'Hey,');
        text = text.replace(/Hi\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Hi ${p}` : 'Hi,');
        text = text.replace(/Hello\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Hello ${p}` : 'Hello,');
        text = text.replace(/Final\s+note\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Final note ${p}` : 'Final note,');
        text = text.replace(/Final\s+courtesy\s+note\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Final courtesy note ${p}` : 'Final courtesy note.');
        text = text.replace(/Last\s+note\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Last note ${p}` : 'Last note,');
        text = text.replace(/Last\s+check-in\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Last check-in ${p}` : 'Last check-in,');
        text = text.replace(/Last\s+courtesy\s+(?:note|follow-up)\s+{{name}}\s*([,.\?!])?/gi, (_, p) => p ? `Last courtesy note ${p}` : 'Last courtesy note.');

        // Clean any standalone {{name}} tag
        text = text.replace(/{{name}}/g, '');
    }

    text = text
        .replace(/{{company}}/g, company)
        .replace(/{{city}}/g, city)
        .replace(/{{industry}}/g, industry)
        .replace(/{{platform_name}}/g, platformName)
        .replace(/{{demo_url}}/g, resolveDemoUrl(lead))
        .replace(/{{demo_clinic}}/g, 'https://cliniquetn.ca')
        .replace(/{{demo_oasis}}/g, 'https://caissiecapeoasis.com');

    // "[stop]" in a template marks where the opt-out notice goes: write the real sentence in the
    // prospect's language (it used to go out literally as "[stop]"). Already-written notices stay as they are.
    if (/\[\s*stop\s*\]/i.test(text)) {
        const hasNotice = /reply\s+stop|r[ée]p(?:\.|ondez|ondre)?\s+stop|stop\s+(?:to|pour)\b/i.test(text.replace(/\[\s*stop\s*\]/gi, ''));
        const notice = isFr ? 'Rép. STOP pour cesser' : 'Reply STOP to opt out';
        text = text.replace(/\s*\[\s*stop\s*\]/gi, hasNotice ? '' : ` ${notice}`);
    }

    // Clean up spaces before punctuation, double punctuation or double spaces
    text = text
        .replace(/\s+([,.\?!])/g, '$1')
        .replace(/,\s*,/g, ',')
        .replace(/\s{2,}/g, ' ')
        .trim();

    return text;
}

const VALID_SEQUENCE_CATEGORIES = new Set([
    'missing_gmb_website',
    'directory_only',
    'no_website',
    'outdated_website',
    'modern_no_ai',
    'social_only'
]);

/**
 * Resolves the accurate pain-point category for a lead, ignoring industry names in lead.category
 * and enforcing strict consistency with lead.website presence.
 */
function resolveLeadPainCategory(lead = {}) {
    const hasWeb = Boolean(lead.website && String(lead.website).trim() !== '');
    const isDir = Boolean(lead.has_directory_only || lead.is_directory_website);

    const candidates = [
        lead.leadCategory,
        lead.auditProfile,
        lead.sequenceCategory,
        lead.category
    ];

    for (const c of candidates) {
        if (!c) continue;
        const norm = String(c).toLowerCase().trim();
        if (VALID_SEQUENCE_CATEGORIES.has(norm)) {
            if (!hasWeb && (norm === 'modern_no_ai' || norm === 'outdated_website')) {
                return 'no_website';
            }
            if (hasWeb && !isDir && norm === 'no_website') {
                return 'modern_no_ai';
            }
            return norm;
        }
    }

    const signals = Array.isArray(lead.pain_signals) ? lead.pain_signals.map(s => String(s).toUpperCase()) : [];
    if (isDir || signals.includes('DIRECTORY_ONLY')) return 'directory_only';
    if (signals.includes('MISSING_GMB_WEBSITE')) return 'missing_gmb_website';
    if (signals.includes('SOCIAL_ONLY')) return 'social_only';
    if (!hasWeb || signals.includes('NO_WEBSITE')) return 'no_website';
    if (signals.includes('SLOW_SPEED') || signals.includes('OUTDATED_DESIGN') || signals.includes('NOT_MOBILE_FRIENDLY') || signals.includes('NO_SSL')) {
        return 'outdated_website';
    }
    return 'modern_no_ai';
}

const COUNTRY_LABELS = { CA: 'le Canada', US: 'les États-Unis', FR: 'la France', GB: 'le Royaume-Uni' };
const noSequenceReason = (lead) => `Aucune séquence SMS n'est ouverte pour ${COUNTRY_LABELS[resolveLeadCountry(lead)] || 'le pays de ce prospect (inconnu)'}.`;

/** A sequence reserved to a country never goes to a lead of another (or unknown) country */
const isOpenToCountry = (seq, country) => !seq.targetCountry || seq.targetCountry === 'ALL' || seq.targetCountry === country;

/**
 * Sequence of a lead: the requested one when it is open to the lead's country, otherwise one of the same
 * category for that country, then a universal one. null when none is open to this country.
 */
function pickSequence(sequences, lead, sequenceId) {
    const country = resolveLeadCountry(lead);
    const leadCat = resolveLeadPainCategory(lead);

    // sequenceId may be a category name, or contradict website presence
    let id = VALID_SEQUENCE_CATEGORIES.has(sequenceId) ? `seq_${sequenceId}` : sequenceId;
    if (id === 'seq_modern_no_ai' && leadCat === 'no_website') id = 'seq_no_website';
    else if (id === 'seq_no_website' && leadCat !== 'no_website') id = `seq_${leadCat}`;

    const requested = id ? sequences.find(s => s.id === id) : null;
    if (requested && isOpenToCountry(requested, country)) return requested;

    const open = sequences.filter(s => s.active !== false && isOpenToCountry(s, country));
    const cat = requested?.targetCategory || leadCat;
    const sameCat = open.filter(s => s.targetCategory === cat);
    return sameCat.find(s => s.targetCountry === country) || sameCat[0] || open.find(s => s.targetCountry === country) || open[0] || null;
}

/**
 * Binds and triggers a Sequence for a Lead
 */
async function triggerLeadSequence({ leadId, sequenceId, dryRunOverride, bypassPause = false, forceLive = false }) {
    if (!leadId) throw new Error("leadId is required");

    let leadRef = db.collection('crm_leads').doc(leadId);
    let leadSnap = await leadRef.get();
    if (!leadSnap.exists) {
        leadRef = db.collection('leads').doc(leadId);
        leadSnap = await leadRef.get();
    }
    if (!leadSnap.exists) throw new Error("Lead introuvable");

    const lead = leadSnap.data();

    // Sequence for this lead, always one open to its country (before anything is stopped or written)
    const targetSeq = pickSequence(await getSequences(), lead, sequenceId);
    if (!targetSeq) {
        console.log(`[Sequences] Lead ${leadId} (${lead.business_name || lead.name}): no sequence open to ${resolveLeadCountry(lead)}. Skipped.`);
        return { skipped: true, blockedCountry: true, reason: noSequenceReason(lead) };
    }

    // 0.0 Deduplication Protection: Prevent concurrent active sequences on the same lead or phone
    if (!forceLive) {
        if (lead.sequenceStatus === 'ACTIVE' && lead.sequenceInstanceId) {
            const existingInstSnap = await db.collection('sequence_instances').doc(lead.sequenceInstanceId).get();
            if (existingInstSnap.exists && existingInstSnap.data().status === 'ACTIVE') {
                console.log(`[Sequences] ⚠️ Lead ${leadId} (${lead.business_name || lead.name}) already has active instance ${lead.sequenceInstanceId}. Duplicate enrollment blocked.`);
                return {
                    skipped: true,
                    reason: 'Une séquence active est déjà en cours pour ce prospect.',
                    instanceId: lead.sequenceInstanceId
                };
            }
        }

        if (lead.phone) {
            // Every format of the number ("+1 819-…", "+1819…", "819…"): an exact match let the same phone get two sequences
            const variants = twilioService.getPhoneVariations(lead.phone).slice(0, 10);
            const activePhoneSnap = await db.collection('sequence_instances')
                .where('phone', 'in', variants.length ? variants : [lead.phone])
                .where('status', '==', 'ACTIVE')
                .get();
            for (const instDoc of activePhoneSnap.docs) {
                const other = instDoc.data();
                // A sequence whose lead was deleted is never sent: stop it instead of letting it block this number
                if (other.leadId && other.leadId !== leadId && !(await leadExists(other.leadId))) {
                    await stopOrphanInstance(instDoc.ref, other);
                    continue;
                }
                console.log(`[Sequences] ⚠️ Phone ${lead.phone} already has active instance ${instDoc.id}. Duplicate enrollment blocked.`);
                return {
                    skipped: true,
                    duplicate: other.leadId !== leadId,
                    reason: 'Une séquence active est déjà en cours pour ce numéro de téléphone.',
                    instanceId: instDoc.id
                };
            }
        }
    } else {
        // If forceLive is requested (manual user restart), supersede any older active instances to avoid duplicate concurrent workers
        if (lead.phone) {
            const activeOld = await db.collection('sequence_instances')
                .where('phone', '==', lead.phone)
                .where('status', '==', 'ACTIVE')
                .get();
            for (const oldDoc of activeOld.docs) {
                console.log(`[Sequences] Halting older active instance ${oldDoc.id} due to forceLive restart.`);
                await oldDoc.ref.update({
                    status: 'SUPERSEDED',
                    updatedAt: new Date().toISOString()
                });
            }
        }
    }

    // 0. Master Switch Check: Are automated SMS sequences globally enabled?
    const globalSettings = await getSequenceSettings();
    const canBypassPause = Boolean(bypassPause || forceLive);

    if (globalSettings.autoSendEnabled === false && !canBypassPause) {
        console.log(`[Sequences] ⏸️ Lead ${leadId} (${lead.business_name || lead.name}): Envois automatiques en pause (Master Switch). Séquence non déclenchée.`);
        return {
            skipped: true,
            paused: true,
            reason: 'Envois automatiques de SMS désactivés par le Master Switch dans le CRM.'
        };
    }

    if (canBypassPause && globalSettings.autoSendEnabled === false) {
        console.log(`[Sequences] ⚡ Bypass Pause activé pour Lead ${leadId} (${lead.business_name || lead.name}) : Test direct autorisé en situation réelle.`);
    }

    // 1. Franchise Exclusion Rule
    if (lead.isFranchise || lead.status === 'Excluded / Franchise') {
        console.log(`[Sequences] Lead ${leadId} (${lead.business_name}) is a Franchise. EXCLUDED from automated SMS sequences.`);
        return {
            skipped: true,
            reason: 'Franchise excluded from automated sequences.'
        };
    }

    // 2. Opt-out check
    if (lead.smsOptOut || lead.doNotContact) {
        return { skipped: true, reason: 'Lead has opted out.' };
    }

    // A sequence with email steps can run for a lead without a mobile: its SMS steps are skipped
    const emailCheck = hasEmailSteps(targetSeq) ? emailOutreach.emailEligibility(lead, resolveLeadCountry(lead)) : null;
    const canEmail = Boolean(emailCheck?.ok);
    if (!lead.phone && !canEmail) {
        return { skipped: true, reason: emailCheck ? `Pas de téléphone, et courriel impossible : ${emailCheck.label}.` : 'No valid phone number for lead.' };
    }

    // 2.1 CASL / LCAP Compliance Protection (Canadian Destinations)
    // Only block if an explicit anti-solicitation restriction was detected on the business website (INELIGIBLE).
    const { isCanadianDestination } = require('./telnyx-service');
    const isCanadian = isCanadianDestination(lead.phone, lead);
    if (isCanadian && !dryRunOverride && !canBypassPause) {
        if (lead.casl?.status === 'INELIGIBLE') {
            console.log(`[Sequences] 🛑 BLOCKED (CASL INELIGIBLE): Lead ${leadId} (${lead.business_name || lead.name}): Sollicitation interdite sur le site.`);
            return {
                skipped: true,
                reason: `Conformité LCAP / CASL : ${lead.casl?.notes || 'Sollicitation commerciale interdite par l\'entreprise sur son site web.'}`
            };
        }
    }

    // 3. Landline & Carrier Intelligence Protection (Telnyx)
    let phoneValidation = null;
    if (lead.phone) {
        try {
            phoneValidation = await phoneValidatorService.validatePhoneNumber(lead.phone, {
                ...lead,
                id: leadId
            });
        } catch (_) {}
    }

    if (phoneValidation && (!phoneValidation.sms_eligible || phoneValidation.phone_type === 'landline') && canEmail) {
        // Landline but the sequence also emails: keep going, the SMS steps will be skipped
        await leadRef.update({
            phone_type: phoneValidation.phone_type,
            carrier_name: phoneValidation.carrier_name || 'Ligne Fixe',
            sms_eligible: false,
            recommended_channel: 'email'
        });
        lead.phone_type = phoneValidation.phone_type;
        lead.sms_eligible = false;
    } else if (phoneValidation && (!phoneValidation.sms_eligible || phoneValidation.phone_type === 'landline')) {
        const carrier = phoneValidation.carrier_name || 'Ligne Fixe';
        console.log(`[Sequences] 🛑 BLOCKED: Lead ${leadId} (${lead.business_name || lead.name}) is a LANDLINE (${carrier}). Séquence SMS impossible.`);
        
        aiActivityService.log({
            category: 'sms',
            type: 'sms_blocked_landline',
            level: 'warning',
            title: `Séquence SMS bloquée (Ligne fixe)`,
            detail: `Le numéro ${lead.phone} (${carrier}) est une ligne fixe. L'envoi de SMS est bloqué pour protéger votre réputation télécom. Privilégier un appel vocal ou Gmail.`,
            leadName: lead.business_name || lead.name,
            phone: lead.phone
        });

        await leadRef.update({
            phone_type: phoneValidation.phone_type,
            carrier_name: carrier,
            sms_eligible: false,
            recommended_channel: 'call',
            sequenceStatus: 'BLOCKED_LANDLINE'
        });

        return {
            skipped: true,
            reason: `Ligne fixe détectée (${carrier}). Envoi de SMS bloqué pour protéger votre réputation télécom. Privilégiez un appel ou Gmail.`
        };
    }

    const settings = await getSequenceSettings();
    const isDryRun = forceLive ? false : (dryRunOverride !== undefined ? Boolean(dryRunOverride) : settings.dryRun);

    // Resolve Timezone with Business Address Priority
    const timezone = resolveTimezone({
        phone: lead.phone || lead.phone_number,
        city: lead.city,
        postalCode: lead.postal_code || lead.postalCode || lead.zip || lead.zip_code,
        address: lead.address || lead.formattedAddress || lead.street_address,
        province: lead.province || lead.state,
        country: lead.country,
        timezone: lead.timezone || lead.businessTimezone
    });

    // Schedule all steps with sequential cascading delays
    const now = new Date();
    let rollingBaseDate = new Date(now);
    const scheduledSteps = [];

    for (let idx = 0; idx < (targetSeq.steps || []).length; idx++) {
        const step = targetSeq.steps[idx];
        const stepNum = step.stepNumber || (idx + 1);
        const prevStep = idx > 0 ? targetSeq.steps[idx - 1] : null;
        const deltaHours = calculateStepIntervalHours(stepNum, step.delayHours, prevStep ? prevStep.delayHours : undefined);

        rollingBaseDate = new Date(rollingBaseDate.getTime() + (deltaHours * 3600000));
        const legalSendDate = getNextLegalSendTime(rollingBaseDate, timezone);
        rollingBaseDate = new Date(legalSendDate); // cascade from legal time of this step

        scheduledSteps.push({
            stepNumber: stepNum,
            delayHours: step.delayHours,
            channel: isEmailStep(step) ? 'email' : 'sms',
            ...(isEmailStep(step) ? { subject: step.subject || '', subject_en: step.subject_en || '' } : {}),
            template: step.template,
            template_en: step.template_en || null,
            // The step's anti-filtering variants (pickStepTemplate reads them from the instance)
            ...(Array.isArray(step.variants_fr) && step.variants_fr.length ? { variants_fr: step.variants_fr } : {}),
            ...(Array.isArray(step.variants_en) && step.variants_en.length ? { variants_en: step.variants_en } : {}),
            scheduledFor: legalSendDate,
            status: idx === 0 ? 'PENDING' : 'SCHEDULED',
            sentAt: null
        });
    }

    const leadPhone = lead.phone || lead.phone_number || '';
    const isUsCampaign = targetSeq.targetCountry === 'US' || resolveLeadCountry(lead) === 'US' || !isCanadianDestination(leadPhone, lead);
    const isFrancophone = isLeadFrancophone(lead);
    const instanceId = `seq_${leadId}_${Date.now()}`;
    const instanceData = {
        instanceId,
        leadId,
        sequenceId: targetSeq.id,
        sequenceName: targetSeq.name,
        targetCategory: targetSeq.targetCategory,
        targetCountry: targetSeq.targetCountry || (isUsCampaign ? 'US' : 'CA'),
        smsProvider: isUsCampaign ? 'telnyx' : 'twilio',
        phone: leadPhone,
        email: canEmail ? emailCheck.email : null,
        hasEmailSteps: hasEmailSteps(targetSeq),
        leadName: lead.name || lead.business_name || '',
        companyName: lead.company || lead.business_name || '',
        timezone,
        isFrancophone,
        dryRun: isDryRun,
        bypassPause: Boolean(bypassPause || forceLive),
        isManualLiveTest: Boolean(forceLive || (bypassPause && !isDryRun)),
        status: 'ACTIVE', // ACTIVE, STOPPED_REPLIED, STOPPED_OPT_OUT, COMPLETED
        currentStep: 1,
        totalSteps: scheduledSteps.length,
        steps: scheduledSteps,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
    };

    // Two processes enrolling the same number at once would each start a sequence
    if (!forceLive) {
        const phoneKey = String(leadPhone).replace(/\D/g, '').slice(-10) || leadId;
        if (!await acquireLease(`enroll_${phoneKey}`, newOwnerId(), ENROLL_GUARD_MS)) {
            return { skipped: true, reason: 'Une inscription est déjà en cours pour ce numéro de téléphone.' };
        }
    }
    await db.collection('sequence_instances').doc(instanceId).set(instanceData);

    // Update Lead Doc with active sequence link & normalized status
    const firstStepScheduledFor = scheduledSteps[0]?.scheduledFor || null;
    const curLeadStatusNorm = String(lead.status || 'NEW').toUpperCase().trim();
    const shouldPromoteToApproved = ['NEW', 'AUDITED', ''].includes(curLeadStatusNorm);

    const leadUpdatePayload = {
        activeSequenceId: targetSeq.id,
        sequenceName: targetSeq.name,
        sequenceInstanceId: instanceId,
        sequenceStatus: 'ACTIVE',
        sequenceCategory: targetSeq.targetCategory,
        timezone,
        isManualLiveTest: Boolean(forceLive || (bypassPause && !isDryRun)),
        smsSequenceStep: 0,
        nextStepDue: firstStepScheduledFor,
        nextStepNumber: 1,
        totalSequenceSteps: scheduledSteps.length,
        updatedAt: now.toISOString(),
        updated_at: now.toISOString()
    };
    if (shouldPromoteToApproved) {
        leadUpdatePayload.status = 'APPROVED';
    }
    await leadRef.update(leadUpdatePayload);

    console.log(`[Sequences] Triggered "${targetSeq.name}" on Lead ${leadId} (${lead.phone}) | Dry-Run: ${isDryRun} | BypassPause: ${instanceData.bypassPause} | TZ: ${timezone}`);

    aiActivityService.log({
        category: 'sms',
        type: 'seq_assigned',
        level: isDryRun ? 'info' : 'warning',
        title: `Séquence ${isDryRun ? 'simulée' : 'RÉELLE'} activée : ${targetSeq.name}`,
        detail: `Lead: "${lead.business_name || lead.name}" (${lead.phone}) • ${scheduledSteps.length} étapes planifiées • Mode : ${isDryRun ? 'Simulation Dry-Run' : '🚀 PRODUCTION LIVE (SMS Réel)'} • Bypass Pause : ${instanceData.bypassPause ? 'OUI' : 'NON'} • Fuseau : ${timezone}`,
        leadName: lead.business_name || lead.name,
        phone: lead.phone
    });

    // Only execute immediately if:
    // 1) The first step is explicitly forced by a manual live test (forceLive)
    // 2) OR if scheduled for right now AND within legal hours in the recipient's timezone
    const firstStep = scheduledSteps[0];
    if (firstStep) {
        const firstStepDueTime = new Date(firstStep.scheduledFor).getTime();
        const isDueNow = firstStepDueTime <= (now.getTime() + 60000);
        const isLegalNow = isWithinLegalWindow(now, timezone);

        if (forceLive || (isDueNow && isLegalNow)) {
            await executeInstanceStep(instanceId, 1);
        } else {
            console.log(`[Sequences] Step 1 deferred to legal window: ${firstStep.scheduledFor} (Local TZ: ${timezone})`);
        }
    }

    return {
        success: true,
        instanceId,
        sequenceId: targetSeq.id,
        sequenceName: targetSeq.name,
        dryRun: isDryRun,
        timezone,
        firstStepDue: firstStep ? firstStep.scheduledFor : null
    };
}

// ---------- Cross-process safety: `api` and `sequenceWorker` both run the sequences ----------

const isWaiting = (step) => Boolean(step) && (step.status === 'SCHEDULED' || step.status === 'PENDING');

const KILL_LEAD_STATUSES = ['REPLIED', 'INTERESTED', 'MEETING_SCHEDULED', 'MEETING SCHEDULED', 'CLIENT', 'REJECTED', 'ARCHIVED', 'EXCLUDED / FRANCHISE', 'EXCLUDED_FRANCHISE', 'UNSUBSCRIBED'];
/** The prospect replied, booked, opted out or was moved to a terminal CRM status: nothing more is sent. */
function isLeadKilled(lead = {}) {
    const st = String(lead.status || '').toUpperCase().trim();
    return Boolean(lead.smsOptOut || lead.doNotContact || lead.smsStatus === 'Replied' || KILL_LEAD_STATUSES.includes(st));
}

// ---------- Email queue: an email that cannot go today never holds back the SMS after it ----------
// The email step steps aside (status DEFERRED), the sequence moves on to its next SMS, and the email goes
// out later from the email queue (processDeferredEmails) as soon as the daily email cap leaves room.
const DEFERRED_EMAIL_INSTANCE_STATUSES = ['ACTIVE', 'COMPLETED'];
const hasDeferredEmail = (inst) => (inst?.steps || []).some(st => st.status === 'DEFERRED');
/** Step number of the oldest email still queued in this sequence, or null. */
function nextDeferredEmailStep(inst) {
    const idx = (inst?.steps || []).findIndex(st => st.status === 'DEFERRED' && isEmailStep(st));
    return idx < 0 ? null : idx + 1;
}
/** An email step steps aside only when an SMS comes after it (otherwise there is nothing to let through). */
const canDeferEmail = (inst, stepNumber) => hasSmsSteps(inst, stepNumber);
const STUCK_SENDING_MS = 10 * 60 * 1000;

// ---------- Queue fields: the worker reads only the sequences it has something to do on ----------
// Reading every ACTIVE sequence (5,000+) twice every 2 minutes cost ~10 million Firestore reads a day.
// Each sequence now carries when it next needs the worker; a Firestore trigger (index.js, sequenceQueueFields)
// keeps these fields in step with every write, and an hourly sweep repairs any the trigger missed.
//   nextDueAt      : ACTIVE only. When the current step is due (or when a SENDING step counts as stuck).
//   emailCheckKey  : sequences with an email thread to watch for replies, oldest check first ('' = never checked).
//   deferredKey    : sequences with an email waiting in the email queue, oldest first.
const QUEUE_FIELDS = ['nextDueAt', 'emailCheckKey', 'deferredKey'];
const QUEUE_SWEEP_MS = 60 * 60 * 1000;
function computeQueueFields(inst = {}) {
    let nextDueAt = null;
    if (inst.status === 'ACTIVE') {
        const step = (inst.steps || [])[(Number(inst.currentStep) || 1) - 1];
        if (step && step.status === 'SENDING') {
            const claimed = new Date(step.claimedAt || 0).getTime() || 0;
            nextDueAt = new Date(claimed + STUCK_SENDING_MS).toISOString();
        } else if (isWaiting(step)) {
            const t = new Date(step.scheduledFor || 0).getTime();
            nextDueAt = new Date(Number.isFinite(t) ? t : 0).toISOString();
        }
    }
    const watched = Boolean(inst.emailThreadId) && (inst.status === 'ACTIVE' || (inst.status === 'COMPLETED' && inst.hasDeferredEmail === true));
    return {
        nextDueAt,
        emailCheckKey: watched ? String(inst.emailCheckedAt || '') : null,
        deferredKey: inst.hasDeferredEmail === true ? String(inst.deferredEmailSince || '') : null
    };
}
/** Patch that brings a sequence's queue fields up to date, or null when they already are. */
function queueFieldsPatch(inst = {}) {
    const want = computeQueueFields(inst);
    const patch = {};
    for (const k of QUEUE_FIELDS) {
        const have = inst[k] === undefined ? null : inst[k];
        if (have !== want[k]) patch[k] = want[k] === null ? admin.firestore.FieldValue.delete() : want[k];
    }
    return Object.keys(patch).length ? patch : null;
}
/** Firestore trigger body: keep the queue fields of one sequence in step (no write when nothing changed). */
async function syncQueueFields(ref, inst) {
    const patch = queueFieldsPatch(inst);
    if (patch) await ref.update(patch).catch(e => console.warn('[Sequences Queue] sync:', e.message));
}
/**
 * Hourly safety net (and first fill after deploy): recompute the queue fields of every ACTIVE sequence and of
 * every one with a queued email. Returns the ACTIVE docs it read so the caller can use them this run, or null
 * when no sweep is due.
 */
async function sweepQueueFields({ force = false } = {}) {
    const ref = db.collection('system_state').doc('sequence_queue_sweep');
    const last = (await ref.get().catch(() => null))?.data()?.at;
    if (!force && last && Date.now() - new Date(last).getTime() < QUEUE_SWEEP_MS) return null;
    await ref.set({ at: new Date().toISOString() }, { merge: true });
    const [active, deferred] = await Promise.all([
        db.collection('sequence_instances').where('status', '==', 'ACTIVE').get(),
        db.collection('sequence_instances').where('hasDeferredEmail', '==', true).get()
    ]);
    const seen = new Set();
    const fixes = [];
    for (const d of [...active.docs, ...deferred.docs]) {
        if (seen.has(d.id)) continue;
        seen.add(d.id);
        const patch = queueFieldsPatch(d.data());
        if (patch) fixes.push([d.ref, patch]);
    }
    // Batched: the first fill after deploy touches every sequence (thousands of writes)
    for (let i = 0; i < fixes.length; i += 400) {
        const batch = db.batch();
        fixes.slice(i, i + 400).forEach(([r, p]) => batch.update(r, p));
        await batch.commit().catch(e => console.warn('[Sequences Queue] sweep batch:', e.message));
    }
    const fixed = fixes.length;
    console.log(`[Sequences Queue] Sweep: ${seen.size} sequence(s) checked, ${fixed} queue field(s) repaired.`);
    return active.docs;
}
const RUN_LEASE_MS = 3 * 60 * 1000;
const RUN_RENEW_MS = 45 * 1000;
const ENROLL_GUARD_MS = 2 * 60 * 1000;
const ENROLL_SCAN_PAGE = 200; // approved leads looked at per auto-enroll run (whole list covered every few runs)
const STEPS_BUDGET_MS = 60 * 1000; // sending time per worker run, so the worker's other jobs still run

async function leadExists(leadId) {
    const [a, b] = await Promise.all([db.collection('leads').doc(leadId).get(), db.collection('crm_leads').doc(leadId).get()]);
    return a.exists || b.exists;
}

/** A sequence whose lead was deleted: stopped (it can never send, and it blocked the number for a new lead). */
async function stopOrphanInstance(instRef, inst = {}) {
    const now = new Date().toISOString();
    const steps = (inst.steps || []).map(st => (st.status === 'SCHEDULED' || st.status === 'PENDING') ? { ...st, status: 'CANCELLED', cancelledAt: now } : st);
    await instRef.update({ status: 'STOPPED_LEAD_DELETED', stoppedAt: now, updatedAt: now, steps });
    console.warn(`[Sequences] Instance ${instRef.id}: lead ${inst.leadId} no longer exists. Sequence stopped.`);
}

/** Takes (or renews) a lease shared by every process. False when another owner holds it. */
async function acquireLease(name, owner, ms) {
    const ref = db.collection('system_locks').doc(name);
    return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const cur = snap.exists ? snap.data() : null;
        if (cur && cur.owner !== owner && Number(cur.expiresAt || 0) > Date.now()) return false;
        tx.set(ref, { owner, expiresAt: Date.now() + ms });
        return true;
    });
}

async function releaseLease(name, owner) {
    const ref = db.collection('system_locks').doc(name);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists && snap.data().owner === owner) tx.delete(ref);
    }).catch(() => {});
}

const newOwnerId = () => `${process.env.K_SERVICE || 'local'}_${require('crypto').randomUUID()}`;

/** Reserves a step before sending. Only one process can ever get it. */
async function claimStep(instRef, stepNumber) {
    const claimId = newOwnerId();
    return db.runTransaction(async (tx) => {
        const snap = await tx.get(instRef);
        if (!snap.exists) return null;
        const cur = snap.data();
        const steps = cur.steps || [];
        const step = steps[stepNumber - 1];
        if (cur.status !== 'ACTIVE' || Number(cur.currentStep || 1) !== stepNumber || !isWaiting(step)) return null;
        step.status = 'SENDING';
        step.claimId = claimId;
        step.claimedAt = new Date().toISOString();
        tx.update(instRef, { steps });
        return claimId;
    });
}

/** Reserves a queued (DEFERRED) email before sending it. Only one process can ever get it. */
async function claimDeferredStep(instRef, stepNumber) {
    const claimId = newOwnerId();
    return db.runTransaction(async (tx) => {
        const snap = await tx.get(instRef);
        if (!snap.exists) return null;
        const cur = snap.data();
        const steps = cur.steps || [];
        const step = steps[stepNumber - 1];
        if (!DEFERRED_EMAIL_INSTANCE_STATUSES.includes(cur.status) || !step || step.status !== 'DEFERRED') return null;
        step.status = 'SENDING';
        step.claimId = claimId;
        step.claimedAt = new Date().toISOString();
        tx.update(instRef, { steps });
        return claimId;
    });
}

/** Writes the outcome of a claimed step on fresh data. Never reactivates a sequence stopped meanwhile. */
async function finalizeStep(instRef, stepNumber, claimId, stepPatch, advance) {
    return db.runTransaction(async (tx) => {
        const snap = await tx.get(instRef);
        if (!snap.exists) return { active: false, nextDue: null };
        const cur = snap.data();
        const steps = cur.steps || [];
        const step = steps[stepNumber - 1];
        if (!step || step.claimId !== claimId) return { active: false, nextDue: null };
        Object.assign(step, stepPatch);
        const active = cur.status === 'ACTIVE';
        const patch = { steps, updatedAt: new Date().toISOString() };
        let nextDue = null;
        if (advance && active) {
            const completed = stepNumber >= cur.totalSteps;
            const next = completed ? null : steps[stepNumber];
            if (next) {
                const nextNum = next.stepNumber || (stepNumber + 1);
                const deltaHours = calculateStepIntervalHours(nextNum, next.delayHours, step.delayHours);
                nextDue = getNextLegalSendTime(new Date(new Date(stepPatch.sentAt).getTime() + (deltaHours * 3600000)), cur.timezone);
                next.scheduledFor = nextDue;
                next.status = 'SCHEDULED';
            }
            patch.currentStep = completed ? stepNumber : stepNumber + 1;
            patch.status = completed ? 'COMPLETED' : 'ACTIVE';
        }
        tx.update(instRef, patch);
        return { active, nextDue };
    });
}

/** Moves a still-waiting step, on fresh data. False when nothing had to change. */
async function rescheduleStep(instRef, stepNumber, scheduledFor) {
    return db.runTransaction(async (tx) => {
        const snap = await tx.get(instRef);
        if (!snap.exists) return false;
        const cur = snap.data();
        const steps = cur.steps || [];
        const step = steps[stepNumber - 1];
        if (cur.status !== 'ACTIVE' || Number(cur.currentStep || 1) !== stepNumber || !isWaiting(step)) return false;
        const same = new Date(step.scheduledFor).getTime() === new Date(scheduledFor).getTime();
        if (same) return false;
        step.scheduledFor = scheduledFor;
        step.status = 'SCHEDULED';
        tx.update(instRef, { steps });
        return true;
    });
}

/** A step left in SENDING may or may not have gone out: flag it, never send it again. */
async function flagStuckStep(instRef, stepNumber) {
    const flagged = await db.runTransaction(async (tx) => {
        const snap = await tx.get(instRef);
        if (!snap.exists) return null;
        const cur = snap.data();
        const steps = cur.steps || [];
        const step = steps[stepNumber - 1];
        if (!step || step.status !== 'SENDING' || Date.now() - new Date(step.claimedAt || 0).getTime() < STUCK_SENDING_MS) return null;
        step.status = 'UNCONFIRMED';
        step.error = 'Envoi interrompu : impossible de savoir si le SMS est parti. Non renvoyé.';
        tx.update(instRef, { steps, updatedAt: new Date().toISOString() });
        return cur;
    });
    if (!flagged) return;
    console.error(`[Sequences] Step ${stepNumber} of ${instRef.id} stuck in SENDING: flagged UNCONFIRMED, not resent.`);
    aiActivityService.log({
        category: 'sms', type: 'sms_unconfirmed', level: 'warning',
        title: `SMS Étape ${stepNumber} non confirmé`,
        detail: `Envoi interrompu vers ${flagged.phone} ("${flagged.companyName || flagged.leadName || ''}"). Le SMS n'est pas renvoyé pour éviter un doublon. À vérifier dans la conversation.`,
        leadName: flagged.companyName || flagged.leadName, phone: flagged.phone
    });
}

/**
 * Executes a single step of a Sequence Instance
 */
async function executeInstanceStep(instanceId, stepNumber) {
    const instRef = db.collection('sequence_instances').doc(instanceId);
    const instSnap = await instRef.get();
    if (!instSnap.exists) return;

    const inst = instSnap.data();
    if (inst.status !== 'ACTIVE') {
        console.log(`[Sequences] Instance ${instanceId} is not ACTIVE (${inst.status}). Skipping step.`);
        return;
    }

    let leadRef = db.collection('crm_leads').doc(inst.leadId);
    let leadSnap = await leadRef.get();
    if (!leadSnap.exists) {
        leadRef = db.collection('leads').doc(inst.leadId);
        leadSnap = await leadRef.get();
    }
    if (!leadSnap.exists) {
        // Lead deleted: stop for good (it used to stay ACTIVE and be skipped silently on every run)
        await stopOrphanInstance(instRef, inst);
        return;
    }
    const lead = leadSnap.data();

    // Kill switch: Check if prospect has replied, booked, opted out, or was moved to a terminal CRM status
    const normLeadStatus = String(lead.status || '').toUpperCase().trim();

    if (isLeadKilled(lead)) {
        const stopReason = (normLeadStatus === 'MEETING_SCHEDULED' || normLeadStatus === 'MEETING SCHEDULED')
            ? 'STOPPED_MEETING'
            : ((lead.smsStatus === 'Replied' || normLeadStatus === 'REPLIED' || normLeadStatus === 'INTERESTED')
                ? 'STOPPED_REPLIED'
                : 'STOPPED_MANUAL');

        console.log(`[Sequences] Kill-switch triggered for Lead ${inst.leadId} (Status: ${lead.status}, Reason: ${stopReason}). Halting sequence.`);
        aiActivityService.log({
            category: 'sms',
            type: 'seq_stopped',
            level: 'warning',
            title: `Séquence arrêtée (Kill-Switch)`,
            detail: `Le prospect "${lead.business_name || lead.name}" (${lead.phone}) a changé de statut (${lead.status}) ou répondu. Séquence immédiatement interrompue.`,
            leadName: lead.business_name || lead.name,
            phone: lead.phone
        });
        const stopIso = new Date().toISOString();
        await instRef.update({
            status: stopReason,
            stoppedAt: stopIso,
            updatedAt: stopIso
        });
        await leadRef.update({
            sequenceStatus: stopReason,
            nextStepDue: null,
            nextStepNumber: null,
            updatedAt: stopIso
        });
        return;
    }

    // Country guard: the sequence may have been reserved to another country since the enrollment
    const seqDoc = await db.collection('sms_sequences').doc(inst.sequenceId || '_').get();
    const seqCountry = seqDoc.exists ? seqDoc.data().targetCountry : inst.targetCountry;
    if (!isOpenToCountry({ targetCountry: seqCountry }, resolveLeadCountry(lead))) {
        console.warn(`[Sequences] Lead ${inst.leadId} (${resolveLeadCountry(lead)}) is outside "${inst.sequenceName}" (${seqCountry}). Sequence stopped.`);
        const stopIso = new Date().toISOString();
        await instRef.update({ status: 'STOPPED_COUNTRY', stoppedAt: stopIso, updatedAt: stopIso });
        if (!lead.sequenceInstanceId || lead.sequenceInstanceId === instanceId) {
            await leadRef.update({ sequenceStatus: 'STOPPED_COUNTRY', nextStepDue: null, nextStepNumber: null, updatedAt: stopIso });
        }
        aiActivityService.log({
            category: 'sms', type: 'seq_stopped', level: 'warning',
            title: 'Séquence arrêtée (pays)',
            detail: `"${lead.business_name || lead.name}" (${lead.phone}) n'est pas dans le pays de la séquence "${inst.sequenceName}" (${seqCountry}). Aucun SMS envoyé.`,
            leadName: lead.business_name || lead.name, phone: lead.phone
        });
        return;
    }

    // Email step: its own path (Quasar's Gmail)
    const currentStepDef = (inst.steps || [])[stepNumber - 1];
    if (isEmailStep(currentStepDef)) {
        return executeEmailStep({ instRef, inst, lead, leadRef, stepNumber, normLeadStatus });
    }

    // SMS step the lead cannot receive, in a sequence that still emails later: skip only this step
    const cannotSms = lead.phone_type === 'landline' || lead.sms_eligible === false || !(lead.phone || lead.phone_number || inst.phone);
    if (cannotSms && hasEmailSteps(inst, stepNumber)) {
        return skipStep({ instRef, inst, lead, leadRef, stepNumber, reason: 'sms_unavailable', label: lead.phone ? 'Ligne fixe : SMS impossible' : 'Aucun téléphone' });
    }

    // Landline Protection Check
    if (lead.phone_type === 'landline' || lead.sms_eligible === false) {
        console.log(`[Sequences] Step blocked: Lead ${inst.leadId} is a landline.`);
        const stopIso = new Date().toISOString();
        await instRef.update({
            status: 'STOPPED_LANDLINE',
            stoppedAt: stopIso,
            updatedAt: stopIso
        });
        await leadRef.update({
            sequenceStatus: 'BLOCKED_LANDLINE',
            nextStepDue: null,
            nextStepNumber: null,
            updatedAt: stopIso
        });
        return;
    }

    const stepIndex = stepNumber - 1;
    const step = inst.steps[stepIndex];
    if (!step) return;

    // Detect language: Lead preferredLanguage takes strict priority, followed by instance isFrancophone, followed by heuristic
    const isFr = (lead.preferredLanguage !== undefined)
        ? isLeadFrancophone(lead)
        : ((inst.isFrancophone !== undefined) ? inst.isFrancophone : isLeadFrancophone(lead));

    if (inst.isFrancophone !== isFr) {
        await instRef.update({ isFrancophone: isFr }).catch(() => {});
    }

    const picked = smsPool.pickStepTemplate(step, !isFr, `${inst.leadId || instanceId}:${stepNumber}`);
    const chosenTemplate = picked.template || ((isFr || !step.template_en) ? step.template : step.template_en);
    const messageBody = interpolateTemplate(chosenTemplate, lead, isFr);
    const segInfo = smsPool.analyzeSmsSegments(messageBody);

    const globalSettings = await getSequenceSettings();
    // Effective dryRun: forceLive or bypassPause overrides dryRun; otherwise respect global dryRun setting
    const isDryRunEffective = (inst.forceLive) ? false : (globalSettings.dryRun !== false);
    const isSequenceCompleted = stepNumber >= inst.totalSteps;
    const preserveAdvancedStatus = ['REPLIED', 'INTERESTED', 'MEETING_SCHEDULED', 'CLIENT', 'REJECTED', 'ARCHIVED'].includes(normLeadStatus);
    const nextCrmStatus = preserveAdvancedStatus
        ? lead.status
        : (isSequenceCompleted ? 'COLD_NURTURE' : 'CONTACTED');

    const targetPhone = lead.phone || lead.phone_number || inst.phone;
    const { isCanadianDestination } = require('./telnyx-service');
    const useTelnyx = inst.smsProvider === 'telnyx' || inst.targetCountry === 'US' || resolveLeadCountry(lead) === 'US' || !isCanadianDestination(targetPhone, lead);
    const simProvider = useTelnyx ? 'telnyx' : 'twilio';
    const stickyFrom = inst.assignedFromPhone || lead.assignedSmsPhone || null;
    const leadState = lead.state || lead.province || '';
    const leadCarrier = lead.carrier_name || '';

    const poolPreview = await smsPool.selectSenderForStep({
        provider: simProvider, globalSettings, stickyPhone: stickyFrom,
        leadState, carrierName: leadCarrier, segments: segInfo.segments || 1
    });
    const simFrom = poolPreview.from || (useTelnyx ? (globalSettings.usTelnyxPhone || '+18327436292') : (globalSettings.caTwilioPhone || '+18193002831'));

    console.log(`[Sequences] Executing Step ${stepNumber}/${inst.totalSteps} for ${targetPhone} (Lang: ${isFr ? 'FR' : 'EN'} | Provider: ${simProvider} | From: ${simFrom} | Var: ${picked.variantIndex + 1}/${picked.totalVariants || 1} | Seg: ${segInfo.segments} ${segInfo.encoding}) | Dry-Run Effective: ${isDryRunEffective}`);

    if (isDryRunEffective) {
        // --- DRY RUN MODE (SIMULATION) ---
        const claimId = await claimStep(instRef, stepNumber);
        if (!claimId) return;
        await db.collection('sms_simulation_logs').add({
            instanceId,
            leadId: inst.leadId,
            to: targetPhone,
            from: simFrom,
            provider: simProvider,
            stepNumber,
            variantIndex: picked.variantIndex,
            segments: segInfo.segments,
            encoding: segInfo.encoding,
            body: messageBody,
            timezone: inst.timezone,
            simulatedAt: new Date().toISOString()
        });

        if (!inst.assignedFromPhone && simFrom) {
            await instRef.update({ assignedFromPhone: simFrom }).catch(() => {});
        }

        // Update step status in instance
        const sentTime = new Date();
        const sentIso = sentTime.toISOString();
        const { active, nextDue } = await finalizeStep(instRef, stepNumber, claimId, {
            status: 'SIMULATED', sentAt: sentIso, provider: simProvider, from: simFrom,
            variantIndex: picked.variantIndex, segments: segInfo.segments, executedBody: messageBody
        }, true);

        const dryLeadPatch = {
            status: nextCrmStatus,
            sequenceStatus: isSequenceCompleted ? 'COMPLETED' : 'ACTIVE',
            lastSimulatedSms: sentIso,
            lastContactDate: sentIso,
            smsSequenceStep: stepNumber,
            smsStatus: 'Simulated',
            nextStepDue: isSequenceCompleted ? null : nextDue,
            nextStepNumber: isSequenceCompleted ? null : (stepNumber + 1),
            updatedAt: sentIso,
            updated_at: sentIso
        };
        if (isSequenceCompleted && !preserveAdvancedStatus) {
            dryLeadPatch.stalledStatus = 'COLD_NURTURE_SCHEDULED';
        }
        if (active) await leadRef.update(dryLeadPatch);

        aiActivityService.log({
            category: 'sms',
            type: 'sms_simulated',
            level: 'warning',
            title: `SMS Étape ${stepNumber}/${inst.totalSteps} SIMULÉ (Dry-Run) → Statut : ${nextCrmStatus}`,
            detail: `Destinataire : ${lead.phone} ("${lead.business_name || lead.name}")\n💬 Message : "${messageBody}"`,
            leadName: lead.business_name || lead.name,
            phone: lead.phone,
            metadata: { stepNumber, dryRun: true, isDryRun: true, smsBody: messageBody, phone: lead.phone, recipientPhone: lead.phone }
        });

    } else {
        // --- REAL PRODUCTION MODE (TWILIO / TELNYX DISPATCH) ---
        // STRICT LEGAL HOURS GUARDRAIL: Never send real SMS outside legal window unless explicitly forced by manual live test
        const now = new Date();
        if (!inst.forceLive && !isWithinLegalWindow(now, inst.timezone)) {
            console.warn(`[Sequences Guardrail] Blocked out-of-hours SMS to ${lead.phone} (TZ: ${inst.timezone}, Time: ${now.toISOString()}). Rescheduling to next legal window.`);
            const nextLegal = getNextLegalSendTime(now, inst.timezone);
            if (await rescheduleStep(instRef, stepNumber, nextLegal)) {
                await leadRef.update({ nextStepDue: nextLegal }).catch(() => {});
            }
            return;
        }

        // QUOTA & POOL GUARDRAIL (Auto-Ramp, Global Cap & T-Mobile Cap)
        if (!inst.forceLive && !poolPreview.allowed) {
            console.warn(`[Sequences Quota Guardrail] ${poolPreview.reason} for ${targetPhone}: ${poolPreview.detail}. Rescheduling to tomorrow.`);
            const tomorrow = new Date(now.getTime() + 14 * 3600 * 1000);
            const nextLegal = getNextLegalSendTime(tomorrow, inst.timezone);
            if (await rescheduleStep(instRef, stepNumber, nextLegal)) {
                await leadRef.update({ nextStepDue: nextLegal }).catch(() => {});
            }
            return;
        }

        const claimId = await claimStep(instRef, stepNumber);
        if (!claimId) {
            console.log(`[Sequences] Step ${stepNumber} of ${instanceId} already taken or no longer due. Skipping.`);
            return;
        }

        const chosenFrom = poolPreview.from || simFrom;
        let sendResult;
        try {
            sendResult = await twilioService.sendSms({
                to: targetPhone,
                message: messageBody,
                leadContext: { ...lead, targetCountry: inst.targetCountry, smsProvider: useTelnyx ? 'telnyx' : 'twilio', assignedSmsPhone: chosenFrom },
                forceProvider: useTelnyx ? 'telnyx' : null,
                from: chosenFrom
            });
        } catch (sendErr) {
            console.error(`[Sequences] Step ${stepNumber} send failed:`, sendErr.message);
            // Detect Telnyx T-Mobile 10DLC daily limit error (40016) and reschedule cleanly
            if (String(sendErr.message || '').includes('40016')) {
                await smsPool.markTmobileLimitHit();
                const tomorrow = new Date(Date.now() + 14 * 3600 * 1000);
                const nextLegal = getNextLegalSendTime(tomorrow, inst.timezone);
                await finalizeStep(instRef, stepNumber, claimId, { status: 'PENDING', scheduledFor: nextLegal, error: 'T-Mobile daily cap 40016 — reporté' }, false);
                return;
            }
            await finalizeStep(instRef, stepNumber, claimId, { status: 'FAILED', error: sendErr.message }, false);
            // The prospect sent STOP to the carrier / Telnyx (the ERP never saw it): stop for good
            // A code bug (ReferenceError, TypeError…) is never a STOP from the prospect
            if (!(sendErr instanceof ReferenceError || sendErr instanceof TypeError || sendErr instanceof SyntaxError) && isUnsubscribedError(sendErr.message)) {
                await markSmsUnsubscribed({ leadId: inst.leadId, phone: targetPhone });
            }
            return;
        }

        // Persist Sticky Sender on instance + lead, and increment Pacific-day quota counters
        const actualFrom = sendResult.from || chosenFrom;
        await smsPool.recordSentSms({
            provider: sendResult.provider || simProvider,
            fromNumber: actualFrom,
            segments: segInfo.segments || 1,
            carrierName: leadCarrier
        });
        if (!inst.assignedFromPhone && actualFrom) {
            await instRef.update({ assignedFromPhone: actualFrom }).catch(() => {});
        }
        if (actualFrom && lead.assignedSmsPhone !== actualFrom) {
            await leadRef.update({ assignedSmsPhone: actualFrom }).catch(() => {});
        }

        // The SMS is out: record it on the sequence first, so nothing below can cause a resend
        const sentIso = new Date().toISOString();
        const sentPatch = {
            status: 'SENT', sentAt: sentIso, messageSid: sendResult.messageSid || null,
            provider: sendResult.provider || null, from: actualFrom || null,
            variantIndex: picked.variantIndex, segments: segInfo.segments, executedBody: messageBody
        };
        let final;
        try {
            final = await finalizeStep(instRef, stepNumber, claimId, sentPatch, true);
        } catch (_) {
            final = await finalizeStep(instRef, stepNumber, claimId, sentPatch, true);
        }
        const { active, nextDue } = final;

        try {
            const providerLabel = sendResult.provider === 'telnyx' ? `Telnyx USA (${sendResult.from || ''})` : `Twilio Canada (${sendResult.from || ''})`;

            aiActivityService.log({
                category: 'sms',
                type: 'sms_sent',
                level: 'success',
                title: `SMS Étape ${stepNumber}/${inst.totalSteps} ENVOYÉ (${providerLabel})`,
                detail: `Délivré avec succès vers ${targetPhone} ("${lead.business_name || lead.name}") via ${providerLabel}\n💬 Message : "${messageBody}"`,
                leadName: lead.business_name || lead.name,
                phone: targetPhone,
                metadata: { stepNumber, sid: sendResult.messageSid, provider: sendResult.provider, from: sendResult.from, isDryRun: false, smsBody: messageBody, phone: targetPhone, recipientPhone: targetPhone }
            });

            // Synchronize with conversation thread
            const normalizedPhone = twilioService.normalizePhone(targetPhone);
            const sessionId = `sms_${normalizedPhone.replace('+', '')}`;
            const convRef = db.collection('conversations').doc(sessionId);
            await db.runTransaction(async (tx) => {
                const convSnap = await tx.get(convRef);
                const history = convSnap.exists ? (convSnap.data().messages || []) : [];
                history.push({
                    role: 'assistant',
                    author: 'sequence',
                    content: messageBody,
                    timestamp: sentIso,
                    sequenceStep: stepNumber
                });
                tx.set(convRef, {
                    sessionId,
                    channel: 'sms',
                    provider: sendResult.provider,
                    fromNumber: sendResult.from || null,
                    phoneNumber: normalizedPhone,
                    clientName: lead.name || lead.business_name || null,
                    companyName: lead.company || lead.business_name || null,
                    leadId: inst.leadId,
                    // The AI agent reads this sequence's script when the prospect replies
                    sequenceId: inst.sequenceId || null,
                    sequenceName: inst.sequenceName || null,
                    // A prospect who replied during the send keeps the mode set by that reply
                    ...(active ? { aiEnabled: true } : {}),
                    updatedAt: sentIso,
                    messages: history.slice(-50)
                }, { merge: true });
            });

            const liveLeadPatch = {
                status: nextCrmStatus,
                sequenceStatus: isSequenceCompleted ? 'COMPLETED' : 'ACTIVE',
                smsSequenceStep: stepNumber,
                smsStatus: 'Sent',
                lastSmsSent: sentIso,
                lastContactDate: sentIso,
                nextStepDue: isSequenceCompleted ? null : nextDue,
                nextStepNumber: isSequenceCompleted ? null : (stepNumber + 1),
                updatedAt: sentIso,
                updated_at: sentIso
            };
            if (isSequenceCompleted && !preserveAdvancedStatus) {
                liveLeadPatch.stalledStatus = 'COLD_NURTURE_SCHEDULED';
            }
            if (active) await leadRef.update(liveLeadPatch);

        } catch (syncErr) {
            // Sent and recorded; only the conversation or lead copy is missing
            console.error(`[Sequences] Step ${stepNumber} sent, sync failed:`, syncErr.message);
        }
    }
}

// ---------- Email steps (Quasar's Gmail) ----------

const KEEP_STATUS = ['REPLIED', 'INTERESTED', 'MEETING_SCHEDULED', 'CLIENT', 'REJECTED', 'ARCHIVED'];
const EMAIL_MAX_ATTEMPTS = 3;

async function updateLeadIfCurrent(leadRef, lead, instanceId, patch) {
    if (lead.sequenceInstanceId && lead.sequenceInstanceId !== instanceId) return;
    await leadRef.update(patch).catch(e => console.warn('[Sequences] lead update:', e.message));
}

/** Passes over a step the lead cannot receive (no email, landline…) without stopping the sequence. */
async function skipStep({ instRef, inst, lead, leadRef, stepNumber, reason, label }) {
    const claimId = await claimStep(instRef, stepNumber);
    if (!claimId) return;
    const nowIso = new Date().toISOString();
    const { active, nextDue } = await finalizeStep(instRef, stepNumber, claimId, { status: 'SKIPPED', skipReason: reason, skipLabel: label, sentAt: nowIso }, true);
    const completed = stepNumber >= inst.totalSteps;
    if (active) {
        await updateLeadIfCurrent(leadRef, lead, inst.instanceId || instRef.id, {
            sequenceStatus: completed ? 'COMPLETED' : 'ACTIVE',
            nextStepDue: completed ? null : nextDue,
            nextStepNumber: completed ? null : stepNumber + 1,
            updatedAt: nowIso
        });
    }
    const channel = isEmailStep(inst.steps?.[stepNumber - 1]) ? 'Courriel' : 'SMS';
    aiActivityService.log({
        category: 'sms', type: 'step_skipped', level: 'info',
        title: `${channel} Étape ${stepNumber}/${inst.totalSteps} sauté`,
        detail: `"${lead.business_name || lead.name}" : ${label}. La séquence continue.`,
        leadName: lead.business_name || lead.name, phone: lead.phone
    });
}

/**
 * The email step steps aside so the SMS after it keep their rhythm: the email waits in the email queue
 * (status DEFERRED) and the sequence moves on as if it had gone out when it was due.
 */
async function deferEmailStep({ instRef, inst, lead, leadRef, stepNumber, reason }) {
    const claimId = await claimStep(instRef, stepNumber);
    if (!claimId) return;
    const nowIso = new Date().toISOString();
    const step = (inst.steps || [])[stepNumber - 1] || {};
    const dueMs = new Date(step.scheduledFor || nowIso).getTime();
    // The next SMS is timed from when this email was due (never later than now), not from today
    const anchorIso = new Date(Number.isFinite(dueMs) ? Math.min(dueMs, Date.now()) : Date.now()).toISOString();
    const { active, nextDue } = await finalizeStep(instRef, stepNumber, claimId, {
        status: 'DEFERRED', deferReason: reason, deferredAt: nowIso, sentAt: anchorIso, claimId: null
    }, true);
    await instRef.update({ hasDeferredEmail: true, deferredEmailSince: inst.deferredEmailSince || nowIso }).catch(() => { });
    const completed = stepNumber >= inst.totalSteps;
    if (active) {
        await updateLeadIfCurrent(leadRef, lead, inst.instanceId || instRef.id, {
            sequenceStatus: completed ? 'COMPLETED' : 'ACTIVE',
            nextStepDue: completed ? null : nextDue,
            nextStepNumber: completed ? null : stepNumber + 1,
            updatedAt: nowIso
        });
    }
    console.log(`[Sequences Email] Step ${stepNumber} of ${inst.instanceId || instRef.id} queued (${reason}); the sequence goes on with step ${stepNumber + 1} at ${nextDue}.`);
}

/** No email left in the queue of this sequence: the flag goes, so the queue stops looking at it. */
async function clearDeferredFlagIfEmpty(instRef) {
    const snap = await instRef.get().catch(() => null);
    if (snap?.exists && !hasDeferredEmail(snap.data())) await instRef.update({ hasDeferredEmail: false }).catch(() => { });
}

async function executeEmailStep({ instRef, inst, lead, leadRef, stepNumber, normLeadStatus, deferred = false }) {
    const instanceId = inst.instanceId || instRef.id;
    const step = (inst.steps || [])[stepNumber - 1];
    if (!step) return;

    const elig = emailOutreach.emailEligibility({ id: inst.leadId, ...lead }, resolveLeadCountry(lead));
    if (!elig.ok && deferred) {
        // Queued email the lead can no longer receive (bounced, unsubscribed…): it leaves the queue
        const claim = await claimDeferredStep(instRef, stepNumber);
        if (claim) await finalizeStep(instRef, stepNumber, claim, { status: 'SKIPPED', skipReason: elig.reason, skipLabel: elig.label }, false);
        await clearDeferredFlagIfEmpty(instRef);
        return;
    }
    if (!elig.ok) return skipStep({ instRef, inst, lead, leadRef, stepNumber, reason: elig.reason, label: elig.label });

    const isFr = (lead.preferredLanguage !== undefined)
        ? isLeadFrancophone(lead)
        : ((inst.isFrancophone !== undefined) ? inst.isFrancophone : isLeadFrancophone(lead));
    const settings = await getSequenceSettings();
    const isDry = inst.forceLive ? false : (settings.dryRun !== false);
    const msg = emailOutreach.renderEmail({ step, lead, isFr, settings, interpolate: interpolateTemplate, leadId: inst.leadId, firstSubject: inst.emailFirstSubject || null });
    const completed = stepNumber >= inst.totalSteps;
    const keep = KEEP_STATUS.includes(normLeadStatus);
    const nextCrmStatus = keep ? lead.status : (completed ? 'COLD_NURTURE' : 'CONTACTED');
    const who = `"${lead.business_name || lead.name}" <${elig.email}>`;

    const leadPatch = (sentIso, nextDue, extra) => ({
        status: nextCrmStatus,
        sequenceStatus: completed ? 'COMPLETED' : 'ACTIVE',
        emailSequenceStep: stepNumber,
        lastContactDate: sentIso,
        nextStepDue: completed ? null : nextDue,
        nextStepNumber: completed ? null : stepNumber + 1,
        ...(completed && !keep ? { stalledStatus: 'COLD_NURTURE_SCHEDULED' } : {}),
        updatedAt: sentIso, updated_at: sentIso,
        ...extra
    });

    // Queued emails are only ever sent for real (Dry-Run on = they wait in the queue)
    if (isDry && deferred) return;
    if (isDry) {
        const claimId = await claimStep(instRef, stepNumber);
        if (!claimId) return;
        const sentIso = new Date().toISOString();
        await db.collection('sms_simulation_logs').add({
            instanceId, leadId: inst.leadId, channel: 'email', to: elig.email, from: 'gmail:quasar', provider: 'gmail',
            stepNumber, subject: msg.subject, body: msg.body, timezone: inst.timezone, simulatedAt: sentIso
        });
        const { active, nextDue } = await finalizeStep(instRef, stepNumber, claimId, {
            status: 'SIMULATED', sentAt: sentIso, provider: 'gmail', to: elig.email, subject: msg.subject, executedBody: msg.body
        }, true);
        if (!inst.emailFirstSubject) await instRef.update({ emailFirstSubject: msg.subject }).catch(() => { });
        if (active) await updateLeadIfCurrent(leadRef, lead, instanceId, leadPatch(sentIso, nextDue, { emailStatus: 'Simulated', lastSimulatedEmail: sentIso }));
        aiActivityService.log({
            category: 'sms', type: 'email_simulated', level: 'warning',
            title: `Courriel Étape ${stepNumber}/${inst.totalSteps} SIMULÉ (Dry-Run) → Statut : ${nextCrmStatus}`,
            detail: `Destinataire : ${who}\nObjet : ${msg.subject}\n\n${msg.body}`,
            leadName: lead.business_name || lead.name, phone: lead.phone,
            metadata: { stepNumber, channel: 'email', dryRun: true, isDryRun: true, email: elig.email, subject: msg.subject, emailBody: msg.body }
        });
        return;
    }

    // --- Real send ---
    const now = new Date();
    const later = async (when, why) => {
        if (deferred) return; // a queued email just stays in the queue
        if (await rescheduleStep(instRef, stepNumber, when)) await updateLeadIfCurrent(leadRef, lead, instanceId, { nextStepDue: when });
        if (why) console.warn(`[Sequences Email] Step ${stepNumber} of ${instanceId} postponed to ${when}: ${why}`);
    };
    // The email cannot go now: when SMS come after it, it steps aside into the email queue so they still go out
    const deferOr = (when, why, reason) => (!deferred && canDeferEmail(inst, stepNumber))
        ? deferEmailStep({ instRef, inst, lead, leadRef, stepNumber, reason })
        : later(when, why);
    if (!inst.forceLive && !isWithinLegalWindow(now, inst.timezone)) return later(getNextLegalSendTime(now, inst.timezone));
    // Master switch of prospecting emails (separate from SMS): off = the step waits, nothing is sent or used up.
    // A manual live test on one lead (forceLive) still sends.
    if (!inst.forceLive && settings.emailLiveEnabled !== true) {
        return deferOr(getNextLegalSendTime(new Date(now.getTime() + 6 * 3600e3), inst.timezone), 'emails switched off (Réglages → Courriels réels)', 'emails_off');
    }
    // An earlier email of this sequence is still queued: this one queues behind it (emails keep their order)
    if (!inst.forceLive && !deferred && hasDeferredEmail(inst) && canDeferEmail(inst, stepNumber)) {
        return deferEmailStep({ instRef, inst, lead, leadRef, stepNumber, reason: 'queue_order' });
    }
    if (msg.missingPostalAddress) {
        aiActivityService.log({
            category: 'sms', type: 'email_blocked_config', level: 'warning',
            title: 'Courriel non envoyé : adresse postale manquante',
            detail: `Ajoutez l'adresse postale de Quasar dans Séquences → Réglages → Courriels (obligatoire LCAP / CAN-SPAM). Étape ${stepNumber} de ${who} reportée de 6 h.`,
            leadName: lead.business_name || lead.name, phone: lead.phone
        });
        return later(getNextLegalSendTime(new Date(now.getTime() + 6 * 3600e3), inst.timezone), 'postal address missing');
    }
    if (!inst.forceLive && await emailOutreach.sentToday() >= (settings.emailDailyCap || 40)) {
        return deferOr(getNextLegalSendTime(new Date(now.getTime() + 12 * 3600e3), inst.timezone), 'daily cap reached', 'email_daily_cap');
    }

    const claimId = deferred ? await claimDeferredStep(instRef, stepNumber) : await claimStep(instRef, stepNumber);
    if (!claimId) return;

    const prevIds = inst.emailMessageIds || [];
    let sent;
    try {
        sent = await emailOutreach.sendFromQuasarGmail({
            to: elig.email, subject: msg.subject, body: msg.body, html: msg.html, unsubscribe: msg.unsubscribe, fromName: settings.emailFromName,
            threadId: inst.emailThreadId || null,
            inReplyTo: prevIds.length ? prevIds[prevIds.length - 1] : null,
            references: prevIds.length ? prevIds.join(' ') : null,
            tag: String(inst.leadId).slice(0, 20)
        });
    } catch (err) {
        const attempts = Number(step.attempts || 0) + 1;
        const giveUp = attempts >= EMAIL_MAX_ATTEMPTS;
        const retryAt = getNextLegalSendTime(new Date(Date.now() + 3600e3), inst.timezone);
        console.error(`[Sequences Email] Step ${stepNumber} of ${instanceId} send failed (${attempts}/${EMAIL_MAX_ATTEMPTS}):`, err.message);
        await finalizeStep(instRef, stepNumber, claimId, giveUp
            ? { status: 'FAILED', error: err.message, attempts }
            : (deferred
                ? { status: 'DEFERRED', error: err.message, attempts, claimId: null }
                : { status: 'SCHEDULED', scheduledFor: retryAt, error: err.message, attempts, claimId: null }), false);
        if (deferred && giveUp) await clearDeferredFlagIfEmpty(instRef);
        aiActivityService.log({
            category: 'sms', type: 'email_failed', level: 'error',
            title: `Courriel Étape ${stepNumber} : échec d'envoi${giveUp ? ' (abandon)' : ' (nouvel essai dans 1 h)'}`,
            detail: `${who} : ${err.message}`, leadName: lead.business_name || lead.name, phone: lead.phone
        });
        return;
    }

    // Out: record it first so nothing below can cause a resend
    const sentIso = new Date().toISOString();
    const sentPatch = { status: 'SENT', sentAt: sentIso, provider: 'gmail', from: sent.from, to: elig.email, subject: msg.subject, executedBody: msg.body, gmailId: sent.gmailId, messageIdHeader: sent.messageIdHeader, error: null };
    let final;
    // A queued email does not move the sequence: its SMS already went on without it
    try { final = await finalizeStep(instRef, stepNumber, claimId, sentPatch, !deferred); }
    catch (_) { final = await finalizeStep(instRef, stepNumber, claimId, sentPatch, !deferred); }
    await emailOutreach.countSent().catch(() => { });
    if (deferred) await clearDeferredFlagIfEmpty(instRef);

    try {
        await instRef.update({
            emailThreadId: sent.threadId || inst.emailThreadId || null,
            emailFirstSubject: inst.emailFirstSubject || msg.subject,
            emailFrom: sent.from,
            email: elig.email,
            emailMessageIds: admin.firestore.FieldValue.arrayUnion(sent.messageIdHeader)
        });

        // Same thread in the omnichannel inbox: the prospect's reply lands next to our email
        if (sent.threadId) {
            const convRef = db.collection('conversations').doc(`email_${sent.threadId}`);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(convRef);
                const history = snap.exists ? (snap.data().messages || []) : [];
                history.push({ role: 'assistant', author: 'sequence', channel: 'email', subject: msg.subject, content: `${msg.subject}\n\n${msg.text}`, timestamp: sentIso, messageId: sent.messageIdHeader, sequenceStep: stepNumber });
                tx.set(convRef, {
                    sessionId: `email_${sent.threadId}`, channel: 'email', senderId: elig.email, senderEmail: elig.email,
                    clientName: lead.name || lead.business_name || elig.email, companyName: lead.company || lead.business_name || null,
                    leadId: inst.leadId, subject: snap.exists ? (snap.data().subject || msg.subject) : msg.subject, gmailThreadId: sent.threadId,
                    lastMessageIdHeader: sent.messageIdHeader, lastReferences: [...prevIds, sent.messageIdHeader].join(' '),
                    sequenceId: inst.sequenceId || null, sequenceName: inst.sequenceName || null,
                    aiEnabled: false, updatedAt: sentIso, messages: history.slice(-50)
                }, { merge: true });
            });
        }

        if (deferred) {
            await updateLeadIfCurrent(leadRef, lead, instanceId, { emailSequenceStep: stepNumber, lastContactDate: sentIso, emailStatus: 'Sent', lastEmailSent: sentIso, updatedAt: sentIso, updated_at: sentIso });
        } else if (final.active) await updateLeadIfCurrent(leadRef, lead, instanceId, leadPatch(sentIso, final.nextDue, { emailStatus: 'Sent', lastEmailSent: sentIso }));
        aiActivityService.log({
            category: 'sms', type: 'email_sent', level: 'success',
            title: `Courriel Étape ${stepNumber}/${inst.totalSteps} ENVOYÉ (Gmail ${sent.from})`,
            detail: `Vers ${who}\nObjet : ${msg.subject}\n\n${msg.text}`,
            leadName: lead.business_name || lead.name, phone: lead.phone,
            metadata: { stepNumber, channel: 'email', isDryRun: false, email: elig.email, subject: msg.subject, gmailId: sent.gmailId }
        });
    } catch (syncErr) {
        console.error(`[Sequences Email] Step ${stepNumber} sent, sync failed:`, syncErr.message);
    }
}

/**
 * Worker: reads the Gmail threads of the sequences that emailed. A reply stops the sequence and alerts the team
 * (an "unsubscribe / not interested" reply also opts the lead out of emails); a bounce marks the address
 * undeliverable so later email steps are skipped.
 */
async function checkEmailSequenceReplies({ limit = 15 } = {}) {
    const ctx = await require('./gmail-inbox-service').getGmailClient().catch(() => null);
    if (!ctx) return { skipped: true, reason: 'Gmail non connecté' };
    const { gmail, cfg } = ctx;
    const me = String(cfg.email || '').toLowerCase();

    // ACTIVE sequences with an email thread, plus finished ones whose queued emails are still waiting (a reply must
    // cancel those): the `limit` checked longest ago, read straight from the emailCheckKey queue field
    const snap = await db.collection('sequence_instances').orderBy('emailCheckKey').limit(limit * 2).get();
    const docs = [];
    for (const d of snap.docs) {
        if (computeQueueFields(d.data()).emailCheckKey === null) { await syncQueueFields(d.ref, d.data()); continue; }
        if (docs.length < limit) docs.push(d);
    }
    let replied = 0, bounced = 0;
    const hdr = (m, name) => (m.payload?.headers || []).find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';

    for (const d of docs) {
        const inst = d.data();
        const checkedAt = new Date().toISOString();
        try {
            const { data: th } = await gmail.users.threads.get({ userId: 'me', id: inst.emailThreadId, format: 'metadata', metadataHeaders: ['From', 'Subject'] });
            const seen = inst.emailInboundIds || [];
            const fresh = (th.messages || []).filter(m => !seen.includes(m.id) && !String(hdr(m, 'From')).toLowerCase().includes(me));
            if (!fresh.length) { await d.ref.update({ emailCheckedAt: checkedAt }); continue; }
            await d.ref.update({ emailCheckedAt: checkedAt, emailInboundIds: [...seen, ...fresh.map(m => m.id)].slice(-30) });

            let leadRef = db.collection('leads').doc(inst.leadId);
            let leadSnap = await leadRef.get();
            if (!leadSnap.exists) { leadRef = db.collection('crm_leads').doc(inst.leadId); leadSnap = await leadRef.get(); }
            const lead = leadSnap.exists ? leadSnap.data() : {};

            const bounce = fresh.find(m => emailOutreach.isBounceFrom(hdr(m, 'From'), hdr(m, 'Subject')));
            const replies = fresh.filter(m => m !== bounce);
            if (bounce && !replies.length) {
                if (leadSnap.exists) await leadRef.update({ emailBounced: true, emailBouncedAt: checkedAt, emailStatus: 'Bounced' });
                bounced++;
                aiActivityService.log({
                    category: 'sms', type: 'email_bounced', level: 'warning', title: 'Courriel non livrable (rebond)',
                    detail: `${inst.email || ''} ("${inst.companyName || inst.leadName || ''}") : adresse marquée non livrable, les étapes courriel suivantes seront sautées.`,
                    leadName: inst.companyName || inst.leadName, phone: inst.phone
                });
                continue;
            }
            const last = replies[replies.length - 1];
            const snippet = String(last.snippet || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').slice(0, 400);
            const negative = emailOutreach.isNegativeReply(snippet);
            if (negative && leadSnap.exists) await leadRef.update({ emailOptOut: true, emailOptOutAt: checkedAt });
            // A reply is not interest: the classifier decides between Répondu (à qualifier), Intéressé and refus
            const intent = negative ? null : await replyIntent.classifyReply({
                messages: [{ role: 'user', content: `[Email] ${snippet}` }],
                companyName: inst.companyName || inst.leadName || ''
            });
            await cancelSequenceOnReply({ leadId: inst.leadId, reason: 'STOPPED_REPLIED', ...(negative ? { status: 'REJECTED' } : { intent }) });
            if (leadSnap.exists) await leadRef.update({ emailStatus: 'Replied', lastEmailReplyAt: checkedAt });
            replied++;
            aiActivityService.log({
                category: 'sms', type: 'email_replied', level: 'success',
                title: `Réponse par courriel${negative ? ' (refus / désabonnement)' : ''} : séquence arrêtée`,
                detail: `${inst.email || ''} ("${inst.companyName || inst.leadName || ''}") : "${snippet}"`,
                leadName: inst.companyName || inst.leadName, phone: inst.phone
            });
            if (!negative && replyIntent.shouldAlertOnReply(intent)) {
                await notifyAdminOnProspectAction({ leadId: inst.leadId, phoneNumber: inst.phone || lead.phone || inst.email, clientName: inst.leadName, companyName: inst.companyName, actionType: 'reply', text: `[Courriel] ${snippet}` }).catch(e => console.warn('[Sequences Email] notify:', e.message));
            }
        } catch (e) {
            await d.ref.update({ emailCheckedAt: checkedAt }).catch(() => { });
            if (/invalid_grant|unauthorized/i.test(e.message)) break;
        }
    }
    return { checked: docs.length, replied, bounced };
}

/** Lead clicked the unsubscribe link (or Gmail's one-click button). */
async function unsubscribeLeadEmail(leadId, token) {
    if (!leadId || !emailOutreach.verifyUnsubscribeToken(leadId, token)) return { ok: false };
    const nowIso = new Date().toISOString();
    let found = false;
    for (const col of ['leads', 'crm_leads']) {
        const ref = db.collection(col).doc(leadId);
        const snap = await ref.get().catch(() => null);
        if (snap?.exists) {
            found = true;
            await ref.update({ emailOptOut: true, emailOptOutAt: nowIso, emailStatus: 'Unsubscribed' });
            const l = snap.data();
            aiActivityService.log({
                category: 'sms', type: 'email_unsubscribed', level: 'warning', title: 'Désabonnement courriel',
                detail: `"${l.business_name || l.name || leadId}" ne recevra plus de courriels de prospection.`,
                leadName: l.business_name || l.name, phone: l.phone
            });
        }
    }
    return { ok: true, found };
}

let isProcessingDueSequenceSteps = false;

/**
 * Enrolls approved mobile leads that were previously left without an active sequence
 */
async function enrollApprovedUnsequencedLeads(maxToEnroll = 15) {
    try {
        const settings = await getSequenceSettings();
        if (settings.autoSendEnabled === false) {
            return { enrolledCount: 0, paused: true };
        }

        // Walk through ALL approved leads, a page per run (cursor), instead of always the same first 100:
        // those were mostly leads already in a sequence, so the others were never reached
        const cursorRef = db.collection('system_state').doc('enroll_cursor');
        const cursor = (await cursorRef.get()).data()?.lastId || null;
        let pageQuery = db.collection('leads')
            .where('status', '==', 'APPROVED')
            .orderBy(admin.firestore.FieldPath.documentId())
            .limit(ENROLL_SCAN_PAGE);
        if (cursor) pageQuery = pageQuery.startAfter(cursor);
        const snap = await pageQuery.get();
        // Where the next run starts: after the last lead looked at, or from the top when the list is done
        let resumeAt = snap.size < ENROLL_SCAN_PAGE ? null : snap.docs[snap.size - 1].id;

        if (snap.empty) {
            await cursorRef.set({ lastId: null, at: new Date().toISOString() }, { merge: true });
            return { enrolledCount: 0 };
        }

        const sequences = await getSequences();
        let enrolledCount = 0;
        for (const [i, docSnap] of snap.docs.entries()) {
            // Quota of this run reached: the next run resumes at this lead (startAfter the one before it)
            if (enrolledCount >= maxToEnroll) { resumeAt = i > 0 ? snap.docs[i - 1].id : cursor; break; }
            const d = docSnap.data();
            if (d.audit_pending === true) continue; // Lead Hunter audit not done yet (phone type, franchise)
            if (d.outreach_hold === true) continue; // imported / demo batch lead: the team starts it by hand
            const seqForLead = pickSequence(sequences, d);
            if (!seqForLead) continue; // no sequence open to this country

            // Auto-enroll verified mobile leads, or leads we may email when their sequence has email steps
            const mobileOk = d.phone_type === 'mobile' && d.sms_eligible !== false && Boolean(d.phone || d.phone_number);
            const emailOk = hasEmailSteps(seqForLead) && emailOutreach.emailEligibility(d, resolveLeadCountry(d)).ok;
            if (!mobileOk && !emailOk) continue;
            if (d.isFranchise || d.category === 'franchise' || d.leadCategory === 'franchise') continue;
            if (d.smsOptOut || d.doNotContact || d.casl?.status === 'INELIGIBLE') continue;

            const correctCat = resolveLeadPainCategory(d);
            const hasUnstartedMismatchedSeq = (
                d.sequenceStatus === 'ACTIVE' &&
                Number(d.smsSequenceStep || 0) === 0 &&
                d.sequenceCategory &&
                d.sequenceCategory !== correctCat &&
                // only when a better sequence exists: a fallback sequence of another category (e.g. "Generic all
                // leads") would otherwise be replaced by itself on every run, forever
                d.activeSequenceId !== seqForLead.id
            );

            if ((d.sequenceStatus || d.sequenceInstanceId) && !hasUnstartedMismatchedSeq) continue;

            try {
                if (hasUnstartedMismatchedSeq && d.sequenceInstanceId) {
                    await db.collection('sequence_instances').doc(d.sequenceInstanceId).update({
                        status: 'SUPERSEDED',
                        updatedAt: new Date().toISOString()
                    }).catch(() => {});
                    await docSnap.ref.update({
                        sequenceStatus: null,
                        sequenceInstanceId: null
                    });
                }
                const res = await triggerSequenceForLead(docSnap.id, correctCat);
                if (res && res.success) {
                    enrolledCount++;
                } else if (res?.duplicate) {
                    // Same number already in a sequence (duplicate lead): mark it, so it is not retried every run
                    await docSnap.ref.update({ sequenceStatus: 'DUPLICATE_PHONE', duplicateOfInstance: res.instanceId || null, updatedAt: new Date().toISOString() }).catch(() => {});
                }
            } catch (e) {
                console.warn(`[Sequences Auto-Enroll] Could not enroll lead ${docSnap.id}:`, e.message);
            }
        }
        await cursorRef.set({ lastId: resumeAt, at: new Date().toISOString() }, { merge: true });
        return { enrolledCount };
    } catch (err) {
        console.warn("[Sequences Auto-Enroll] Error:", err.message);
        return { enrolledCount: 0, error: err.message };
    }
}

/**
 * Cron / Worker: the email queue. Sends the emails that stepped aside for the SMS (status DEFERRED),
 * oldest first, a few per run, while the daily email cap leaves room. Runs next to the SMS: neither waits for the other.
 */
async function processDeferredEmails({ perRun } = {}) {
    const settings = await getSequenceSettings();
    if (settings.emailLiveEnabled !== true || settings.dryRun !== false) return { sent: 0, skipped: true, reason: 'emails off or Dry-Run' };
    const cap = settings.emailDailyCap || 40;
    let room = cap - await emailOutreach.sentToday();
    if (room <= 0) return { sent: 0, capReached: true };
    let budget = Math.min(room, perRun || settings.emailPerTick || 3);

    // Oldest first, read a page at a time from the deferredKey queue field (not all 3,000+ queued sequences every run):
    // only as far as needed to use this run's budget (sequences outside their send window are passed over)
    let sent = 0, cancelled = 0, scanned = 0;
    const now = new Date();
    const PAGE = 100, MAX_SCAN = 300;
    let after = null;
    const nextPage = async () => {
        let q = db.collection('sequence_instances').orderBy('deferredKey');
        if (after) q = q.startAfter(after);
        const s = await q.limit(PAGE).get();
        if (s.docs.length) after = s.docs[s.docs.length - 1];
        return s.docs.length < PAGE ? { docs: s.docs, last: true } : { docs: s.docs, last: false };
    };
    // Sequence stopped (reply, meeting, STOP, DNC…) or lead gone: its queued emails are cancelled, never sent
    const cancelQueued = async (doc) => {
        const nowIso = new Date().toISOString();
        await db.runTransaction(async (tx) => {
            const fresh = await tx.get(doc.ref);
            if (!fresh.exists) return;
            const steps = (fresh.data().steps || []).map(st => st.status === 'DEFERRED' ? { ...st, status: 'CANCELLED', cancelledAt: nowIso } : st);
            tx.update(doc.ref, { steps, hasDeferredEmail: false });
        }).catch(e => console.warn('[Email Queue] cancel:', e.message));
        cancelled++;
    };
    for (let page = await nextPage(); ; page = await nextPage()) {
        for (const doc of page.docs) {
            if (budget <= 0) break;
            scanned++;
            if (doc.data().hasDeferredEmail !== true) { await syncQueueFields(doc.ref, doc.data()); continue; }
            const inst = { ...doc.data(), instanceId: doc.id };
            const stepNumber = nextDeferredEmailStep(inst);
            if (!stepNumber) { await doc.ref.update({ hasDeferredEmail: false }).catch(() => { }); continue; }
            if (!DEFERRED_EMAIL_INSTANCE_STATUSES.includes(inst.status)) { await cancelQueued(doc); continue; }
            // Outside its send window: passed over before reading the lead (2 reads saved per sequence)
            if (!isWithinLegalWindow(now, inst.timezone)) continue;

            let leadRef = db.collection('crm_leads').doc(inst.leadId || '_');
            let leadSnap = await leadRef.get();
            if (!leadSnap.exists) { leadRef = db.collection('leads').doc(inst.leadId || '_'); leadSnap = await leadRef.get(); }
            const lead = leadSnap.exists ? leadSnap.data() : null;
            if (!lead || isLeadKilled(lead)) { await cancelQueued(doc); continue; }

            const normLeadStatus = String(lead.status || '').toUpperCase().trim();
            const before = await emailOutreach.sentToday();
            await executeEmailStep({ instRef: doc.ref, inst, lead, leadRef, stepNumber, normLeadStatus, deferred: true })
                .catch(e => console.error(`[Email Queue] ${doc.id} step ${stepNumber}:`, e.message));
            budget--;
            if (await emailOutreach.sentToday() > before) sent++;
        }
        if (budget <= 0 || page.last || scanned >= MAX_SCAN) break;
    }
    if (sent || cancelled) console.log(`[Email Queue] ${sent} queued email(s) sent, ${cancelled} sequence(s) cancelled (${scanned} looked at).`);
    return { sent, cancelled, scanned };
}

/**
 * Cron / Worker: Checks all pending scheduled steps across active sequence instances
 */
async function processDueSequenceSteps() {
    if (isProcessingDueSequenceSteps) {
        return { skipped: true, reason: 'Already processing' };
    }
    isProcessingDueSequenceSteps = true;
    const runStartedAt = Date.now();
    let processedCount = 0;
    let rescheduledCount = 0;
    let emailsThisRun = 0;
    const runOwner = newOwnerId();
    let leaseAt = 0;

    try {
        if (!await acquireLease('sequence_due_steps', runOwner, RUN_LEASE_MS)) {
            return { skipped: true, reason: 'Already processing in another process' };
        }
        leaseAt = Date.now();
        const settings = await getSequenceSettings();
        const isGlobalPaused = settings.autoSendEnabled === false;
        // No real email can go this run (emails off or daily cap reached): due email steps only step aside
        // into the email queue, which is quick, so they are not held to the few-emails-per-run pace
        const emailsBlocked = settings.dryRun === false && (settings.emailLiveEnabled !== true
            || await emailOutreach.sentToday().catch(() => 0) >= (settings.emailDailyCap || 40));

        // Only the sequences with something due (see computeQueueFields): not all 5,000+ ACTIVE ones every run.
        // Once an hour the sweep reads them all, repairs their queue fields and this run uses that full list.
        const nowIso = new Date().toISOString();
        const swept = await sweepQueueFields().catch(e => { console.warn('[Sequences Queue] sweep:', e.message); return null; });
        let docs;
        if (swept) {
            docs = swept.filter(d => { const due = computeQueueFields(d.data()).nextDueAt; return due && due <= nowIso; });
        } else if (isGlobalPaused) {
            // Paused: only the individual live tests (bypassPause) can go
            docs = (await db.collection('sequence_instances').where('status', '==', 'ACTIVE').where('bypassPause', '==', true).get()).docs;
        } else {
            docs = (await db.collection('sequence_instances').where('nextDueAt', '<=', nowIso).orderBy('nextDueAt').get()).docs;
        }

        if (!docs.length) return { processedCount: 0, rescheduledCount: 0, paused: isGlobalPaused };

        for (const doc of docs) {
            const now = new Date();
            // Time budget: when many steps are due at once (opening of the window), the rest go out next run
            // instead of the worker hitting its timeout (which also skipped its other jobs)
            if (now.getTime() - runStartedAt > STEPS_BUDGET_MS) {
                console.log(`[Sequences Engine] Time budget reached after ${processedCount} step(s); the rest go out next run.`);
                break;
            }
            if (now.getTime() - leaseAt > RUN_RENEW_MS) {
                if (!await acquireLease('sequence_due_steps', runOwner, RUN_LEASE_MS)) {
                    console.warn('[Sequences Engine] Run lease lost, stopping this pass.');
                    break;
                }
                leaseAt = now.getTime();
            }
            const inst = doc.data();
            // Stale queue field (the trigger had not caught up): the sequence stopped, nothing to do
            // Stale queue field (the trigger had not caught up yet): stopped, or not due after all → fix it and move on
            const dueAt = computeQueueFields(inst).nextDueAt;
            if (!dueAt || dueAt > nowIso) { await syncQueueFields(doc.ref, inst); continue; }

            // If global pause is ON, ONLY process instances flagged with bypassPause (individual live tests on a specific lead)
            if (isGlobalPaused && !inst.bypassPause) {
                continue;
            }

            const currStepIdx = (inst.currentStep || 1) - 1;
            const currStep = inst.steps[currStepIdx];

            if (currStep && currStep.status === 'SENDING') {
                await flagStuckStep(doc.ref, currStepIdx + 1);
                continue;
            }

            if (isWaiting(currStep)) {
                // Not due yet: nothing to check. Running the interval guardrail on every waiting step rewrote
                // hundreds of future steps each run (one Firestore transaction each), so a run never reached
                // the end of the list and due steps further down were never sent.
                if (new Date(currStep.scheduledFor) > now) continue;
                // Safeguard: Ensure minimum required delay since previous step sentAt has elapsed
                if (currStepIdx > 0) {
                    const prevStep = inst.steps[currStepIdx - 1];
                    if (prevStep && prevStep.sentAt) {
                        const prevSentMs = new Date(prevStep.sentAt).getTime();
                        const currStepNum = currStep.stepNumber || (currStepIdx + 1);
                        const requiredDeltaHours = calculateStepIntervalHours(currStepNum, currStep.delayHours, prevStep.delayHours);
                        const minAllowedMs = prevSentMs + (requiredDeltaHours * 3600000);

                        if (now.getTime() < minAllowedMs) {
                            const newSched = getNextLegalSendTime(new Date(minAllowedMs), inst.timezone);
                            if (!await rescheduleStep(doc.ref, currStepIdx + 1, newSched)) continue;
                            console.log(`[Sequences Guardrail] Delaying Step ${currStepNum} for ${inst.phone} (${inst.companyName || ''}): Minimum interval of ${requiredDeltaHours}h after Step ${currStepIdx} not yet elapsed. Rescheduled to ${newSched}`);
                            if (inst.leadId) {
                                await db.collection('leads').doc(inst.leadId).update({ nextStepDue: newSched }).catch(() => {});
                                await db.collection('crm_leads').doc(inst.leadId).update({ nextStepDue: newSched }).catch(() => {});
                            }
                            rescheduledCount++;
                            continue;
                        }
                    }
                }

                const scheduledTime = new Date(currStep.scheduledFor);
                if (scheduledTime <= now) {
                    // Check if right now is legal send window in recipient timezone
                    if (isWithinLegalWindow(now, inst.timezone)) {
                        // Emails go out a few per run, like a person writing them (the rest wait for the next run)
                        if (isEmailStep(currStep) && !emailsBlocked) {
                            if (emailsThisRun >= (settings.emailPerTick || 3)) continue;
                            emailsThisRun++;
                        }
                        await executeInstanceStep(doc.id, inst.currentStep);
                        processedCount++;
                    } else {
                        // Reschedule to next legal window
                        const nextLegal = getNextLegalSendTime(now, inst.timezone);
                        if (!await rescheduleStep(doc.ref, currStepIdx + 1, nextLegal)) continue;
                        if (inst.leadId) {
                            await db.collection('leads').doc(inst.leadId).update({
                                nextStepDue: nextLegal
                            }).catch(() => {});
                            await db.collection('crm_leads').doc(inst.leadId).update({
                                nextStepDue: nextLegal
                            }).catch(() => {});
                        }
                        rescheduledCount++;
                    }
                }
            }
        }
        return { processedCount, rescheduledCount, paused: isGlobalPaused };
    } catch (err) {
        console.error("[Sequences Engine] Error processing scheduled steps:", err.message);
        return { processedCount, rescheduledCount, error: err.message };
    } finally {
        if (leaseAt) await releaseLease('sequence_due_steps', runOwner);
        isProcessingDueSequenceSteps = false;
    }
}

// In-memory debounce cache to prevent alert flooding during active conversations
const adminAlertDebounceCache = new Map();
const ADMIN_ALERT_DEBOUNCE_MS = 15 * 60 * 1000; // 15 minutes window

/**
 * Sends an instant Admin SMS notification on lead reply or booking
 */
async function notifyAdminOnProspectAction({ leadId, phoneNumber, clientName, companyName, actionType = 'reply', text = '' }) {
    try {
        const settings = await getSequenceSettings();

        // Individual notification event checks
        if (actionType === 'booking' && settings.notifyOnBooking === false) {
            console.log("[Admin Alert] Skipping notification for booking (notifyOnBooking is disabled)");
            return;
        }
        if (actionType === 'reply' && settings.notifyOnReply === false) {
            console.log("[Admin Alert] Skipping notification for reply (notifyOnReply is disabled)");
            return;
        }

        // DEBOUNCE PROTECTION: Prevent alert storms on active conversations
        if (actionType === 'reply' && phoneNumber) {
            const lastAlertTime = adminAlertDebounceCache.get(phoneNumber) || 0;
            const nowMs = Date.now();
            if (nowMs - lastAlertTime < ADMIN_ALERT_DEBOUNCE_MS) {
                console.log(`[Admin Alert Debounce] Redundant reply alert skipped for ${phoneNumber} (${Math.round((nowMs - lastAlertTime) / 1000)}s since previous alert). Conversation is already active.`);
                return;
            }
            adminAlertDebounceCache.set(phoneNumber, nowMs);
        }

        const displayName = clientName || companyName || phoneNumber;
        // The ERP lives under /erp/; the phone opens that prospect's thread directly
        const digits = String(phoneNumber || '').replace(/\D/g, '');
        const threadUrl = `https://solutionsquasar.ca/erp/#sms${digits ? `?phone=${digits}` : ''}`;
        const calendarUrl = 'https://solutionsquasar.ca/erp/#calendar';
        const snippet = text ? text.replace(/\n/g, ' ').slice(0, 75) : '';

        // 1. Dispatch SMS alert if enabled
        if (settings.adminAlertsEnabled && settings.adminAlertPhone) {
            try {
                const alertMessage = actionType === 'booking'
                    ? `📅 QUASAR RDV RÉSERVÉ ! ${displayName} a confirmé un appel découverte. Ouvrez l'ERP : ${calendarUrl}`
                    : (actionType === 'demo_request' || actionType === 'demo_ready')
                    ? `🎁 QUASAR DÉMO : ${text.slice(0, 300)} ${actionType === 'demo_request' ? `Fil SMS : ${threadUrl}` : ''}`.trim()
                    : `🚨 QUASAR ALERT : ${displayName} vient de répondre par SMS ! Message : "${snippet}". L'IA est en pause (Reprise Humaine). Répondre : ${threadUrl}`;

                console.log(`[Admin Alert] Dispatching notification SMS to admin phone: ${settings.adminAlertPhone}`);
                await twilioService.sendSms({
                    to: settings.adminAlertPhone,
                    message: alertMessage
                });
            } catch (smsErr) {
                console.warn("[Admin Alert] Failed to dispatch admin SMS alert:", smsErr.message);
            }
        }

        // 2. Dispatch Email alert if enabled
        if (settings.adminEmailAlertsEnabled !== false && settings.adminAlertEmail) {
            try {
                const isBooking = actionType === 'booking';
                const isDemo = actionType === 'demo_request' || actionType === 'demo_ready';
                const subject = isDemo
                    ? `🎁 ${actionType === 'demo_request' ? 'Démo demandée par SMS' : 'Brouillon de démo'} : ${displayName}`
                    : isBooking
                    ? `📅 Nouveau Rendez-vous Réservé : ${displayName}`
                    : `🚨 Réponse SMS Reçue : ${displayName}`;
                const title = isDemo
                    ? (actionType === 'demo_request' ? `${displayName} veut recevoir sa démo` : `Démo de ${displayName}`)
                    : isBooking
                    ? `Nouveau Rendez-vous Confirmé avec ${displayName}`
                    : `Réponse entrante par SMS de ${displayName}`;
                const badgeText = isDemo ? 'Démo à envoyer' : isBooking ? 'Rendez-vous Confirmé' : 'Reprise Humaine Requise';
                const badgeColor = isBooking ? '#10B981' : '#EF4444';

                await emailAlertService.sendAdminAlertEmail({
                    to: settings.adminAlertEmail,
                    subject,
                    title,
                    badgeText,
                    badgeColor,
                    details: [
                        { label: 'Prospect / Client', value: displayName },
                        { label: 'Téléphone', value: phoneNumber || 'N/A' },
                        { label: 'Action IA', value: isBooking ? 'Google Calendar Synchronisé' : 'IA en pause (Prise en charge manuelle)' },
                        { label: 'Date & Heure', value: new Date().toLocaleString('fr-CA', { timeZone: 'America/Moncton' }) }
                    ],
                    snippet: text || (isBooking ? 'Appel découverte réservé via le bot commercial.' : ''),
                    ctaUrl: isBooking ? calendarUrl : threadUrl,
                    ctaText: isBooking ? 'Voir dans le Calendrier' : 'Répondre au SMS dans l\'ERP'
                });
            } catch (emailErr) {
                console.warn("[Admin Alert] Failed to dispatch admin Email alert:", emailErr.message);
            }
        }
    } catch (err) {
        console.warn("[Admin Alert] General alert handler error:", err.message);
    }
}

/**
 * Halts active sequence and updates CRM Lead status when a lead replies or books an appointment
 */
/** Telnyx / Twilio refusal because the recipient opted out (STOP) at the carrier or provider level. */
function isUnsubscribedError(message = '') {
    // "opted out" needs a space or dash: "isPhoneOptedOut is not defined" once matched and unsubscribed 131 leads
    return /unsubscribed recipient|\bopted[ -]out\b|\b21610\b|\b40300\b/i.test(String(message));
}

/**
 * The recipient is unsubscribed at Telnyx/Twilio: mark the lead opted out (like a STOP reply)
 * and stop every sequence of this lead / phone, so no further step is attempted.
 */
async function markSmsUnsubscribed({ leadId, phone }) {
    try {
        const now = new Date().toISOString();
        const patch = { smsOptOut: true, doNotContact: true, smsOptOutAt: now, smsOptOutSource: 'provider_unsubscribed' };
        if (leadId) {
            for (const c of ['leads', 'crm_leads']) {
                await db.collection(c).doc(leadId).update(patch).catch(() => {});
            }
        }
        if (phone) {
            const digits = twilioService.normalizePhone(phone).replace('+', '');
            await db.collection('conversations').doc(`sms_${digits}`)
                .set({ optedOut: true, aiEnabled: false, leadStatus: 'REJECTED' }, { merge: true }).catch(() => {});
        }
        await cancelSequenceOnReply({ leadId: leadId || undefined, phone, reason: 'STOPPED_OPT_OUT', status: 'REJECTED' });
        console.log(`[Sequences] ${phone || leadId} unsubscribed at the provider: lead opted out, sequence stopped.`);
    } catch (e) {
        console.error('[Sequences] markSmsUnsubscribed failed:', e.message);
    }
}

async function cancelSequenceOnReply(target, reason = 'STOPPED_REPLIED') {
    try {
        let phone = null;
        let leadId = null;
        let newLeadStatus = null;
        let intentResult = null; // reply-intent.js result: status is decided per lead from it

        if (typeof target === 'object' && target !== null) {
            intentResult = target.intent || null;
            phone = target.phone || target.phoneNumber;
            leadId = target.leadId || target.id;
            if (target.reason) reason = target.reason;
            newLeadStatus = target.status || target.newStatus;
        } else if (typeof target === 'string') {
            if (target.startsWith('+') || /^\d{10,15}$/.test(target.replace(/\D/g, ''))) {
                phone = target;
            } else {
                leadId = target;
            }
        }

        const now = new Date().toISOString();
        const formattedPhone = phone ? twilioService.normalizePhone(phone) : null;

        // Determine reason and pipeline lead status
        if (reason === 'Appointment Booked' || reason === 'MEETING_SCHEDULED' || reason === 'STOPPED_MEETING') {
            reason = 'STOPPED_MEETING';
            newLeadStatus = 'MEETING_SCHEDULED';
        } else if (!newLeadStatus) {
            // A reply alone goes to "Répondu · à qualifier"; only a confirmed interest reaches INTERESTED
            newLeadStatus = 'REPLIED';
        }

        // 1. Locate and halt matching sequence_instances
        const instanceDocs = [];
        const phoneVariations = phone ? (twilioService.getPhoneVariations ? twilioService.getPhoneVariations(phone) : [formattedPhone, phone].filter(Boolean)) : [];

        if (phoneVariations.length > 0) {
            const snap = await db.collection('sequence_instances')
                .where('phone', 'in', phoneVariations)
                .get();
            snap.forEach(d => {
                const data = d.data();
                // A finished sequence with emails still queued is stopped too (they must not go out after a reply)
                if (data.status === 'ACTIVE' || (data.status === 'COMPLETED' && data.hasDeferredEmail === true)
                    || (data.status === 'STOPPED_REPLIED' && reason === 'STOPPED_MEETING')) {
                    instanceDocs.push(d);
                }
            });
        }
        if (leadId) {
            const snapLead = await db.collection('sequence_instances')
                .where('leadId', '==', leadId)
                .get();
            snapLead.forEach(d => {
                if (!instanceDocs.some(i => i.id === d.id)) {
                    instanceDocs.push(d);
                }
            });
        }

        for (const instDoc of instanceDocs) {
            const instData = instDoc.data();
            console.log(`[Sequences] Auto-stopping instance ${instDoc.id} (Reason: ${reason})`);
            // Queued emails (DEFERRED) are cancelled too: nothing more goes to someone who replied
            const updatedSteps = (instData.steps || []).map(st => {
                if (st.status === 'SCHEDULED' || st.status === 'PENDING' || st.status === 'DEFERRED') {
                    return { ...st, status: 'CANCELLED', cancelledAt: now };
                }
                return st;
            });
            await instDoc.ref.update({
                status: reason,
                stoppedAt: now,
                updatedAt: now,
                hasDeferredEmail: false,
                steps: updatedSteps
            });
            if (!leadId && instData.leadId) {
                leadId = instData.leadId;
            }
        }

        // 2. Helper to protect advanced CRM lead statuses from downgrading
        const applyLeadStatusUpdate = (currentData) => {
            const updatePayload = {
                nextStepDue: null,
                nextStepNumber: null,
                updatedAt: now,
                updated_at: now
            };

            const curStatus = (currentData?.status || '').toUpperCase();
            const curSeqStatus = currentData?.sequenceStatus || '';
            const isAlreadyMeetingOrClient = curStatus === 'MEETING_SCHEDULED' || curStatus === 'CLIENT' || curSeqStatus === 'STOPPED_MEETING';

            if (isAlreadyMeetingOrClient && reason !== 'STOPPED_MEETING') {
                // NEVER downgrade an advanced pipeline status (Meeting booked or Client) on a follow-up reply!
                updatePayload.lastSmsInteraction = now;
                return updatePayload;
            }

            updatePayload.sequenceStatus = reason;
            let targetStatus = newLeadStatus;
            if (reason === 'STOPPED_REPLIED' && (intentResult || targetStatus === 'REPLIED' || targetStatus === 'INTERESTED')) {
                // Never lower a lead: INTERESTED stays INTERESTED on a neutral follow-up reply
                const res = intentResult || { intent: targetStatus === 'INTERESTED' ? 'INTERESTED' : 'NEUTRAL', confidence: 1 };
                targetStatus = replyIntent.statusForIntent(res, currentData?.status);
            }
            if (targetStatus) {
                updatePayload.status = targetStatus;
                updatePayload.stage = targetStatus;
            }
            if (intentResult) Object.assign(updatePayload, replyIntent.intentFields(intentResult, now));

            if (reason === 'STOPPED_REPLIED') {
                // An auto-reply or a reaction is not a reply: the lead stays in Contactés
                updatePayload.smsStatus = intentResult?.intent === 'AUTO_REPLY' && currentData?.smsStatus !== 'Replied' ? 'Auto Reply' : 'Replied';
                updatePayload.lastSmsInteraction = now;
            } else if (reason === 'STOPPED_MEETING') {
                updatePayload.smsStatus = 'Appointment Booked';
            }

            return updatePayload;
        };

        // 3. Update Lead in leads and/or crm_leads (syncing across both collections)
        const updatedDocKeys = new Set();

        if (leadId) {
            const lRef = db.collection('leads').doc(leadId);
            const lSnap = await lRef.get();
            if (lSnap.exists) {
                const patch = applyLeadStatusUpdate(lSnap.data());
                await lRef.update(patch);
                updatedDocKeys.add(`leads_${leadId}`);
                console.log(`[Sequences] Updated lead ${leadId} status to ${patch.status || lSnap.data()?.status} and sequenceStatus to ${patch.sequenceStatus || lSnap.data()?.sequenceStatus}`);
            }
            const crmRef = db.collection('crm_leads').doc(leadId);
            const crmSnap = await crmRef.get();
            if (crmSnap.exists) {
                const patch = applyLeadStatusUpdate(crmSnap.data());
                await crmRef.update(patch);
                updatedDocKeys.add(`crm_${leadId}`);
                console.log(`[Sequences] Updated crm_lead ${leadId} status to ${patch.status || crmSnap.data()?.status} and sequenceStatus to ${patch.sequenceStatus || crmSnap.data()?.sequenceStatus}`);
            }
        }

        // Always also update matching docs across leads and crm_leads by phone variations!
        if (phoneVariations.length > 0) {
            let huntSnap1 = await db.collection('leads')
                .where('phone', 'in', phoneVariations)
                .limit(10)
                .get();
            for (const d of huntSnap1.docs) {
                if (!updatedDocKeys.has(`leads_${d.id}`)) {
                    const patch = applyLeadStatusUpdate(d.data());
                    await d.ref.update(patch);
                    updatedDocKeys.add(`leads_${d.id}`);
                    console.log(`[Sequences] Updated lead ${d.id} by phone ${formattedPhone} to status ${patch.status || d.data()?.status}`);
                }
            }

            let huntSnap2 = await db.collection('leads')
                .where('phone_number', 'in', phoneVariations)
                .limit(10)
                .get();
            for (const d of huntSnap2.docs) {
                if (!updatedDocKeys.has(`leads_${d.id}`)) {
                    const patch = applyLeadStatusUpdate(d.data());
                    await d.ref.update(patch);
                    updatedDocKeys.add(`leads_${d.id}`);
                    console.log(`[Sequences] Updated lead ${d.id} by phone_number ${formattedPhone} to status ${patch.status || d.data()?.status}`);
                }
            }

            const crmSnap = await db.collection('crm_leads')
                .where('phone', 'in', phoneVariations)
                .limit(10)
                .get();
            for (const d of crmSnap.docs) {
                if (!updatedDocKeys.has(`crm_${d.id}`)) {
                    const patch = applyLeadStatusUpdate(d.data());
                    await d.ref.update(patch);
                    updatedDocKeys.add(`crm_${d.id}`);
                    console.log(`[Sequences] Updated crm_lead ${d.id} by phone ${formattedPhone} to status ${patch.status || d.data()?.status}`);
                }
            }
        }
    } catch (err) {
        console.error("[Sequences] Error cancelling sequence on reply:", err.message);
    }
}

/**
 * Manually stops an active sequence for a lead
 */
async function stopLeadSequence({ leadId, instanceId }) {
    if (!leadId && !instanceId) throw new Error("leadId or instanceId is required");

    let instances = [];
    if (instanceId) {
        const instRef = db.collection('sequence_instances').doc(instanceId);
        const instSnap = await instRef.get();
        if (instSnap.exists) instances.push({ id: instSnap.id, ref: instRef, ...instSnap.data() });
    } else {
        const snap = await db.collection('sequence_instances')
            .where('leadId', '==', leadId)
            .get();
        // ACTIVE, or finished with emails still queued (stopping must also stop those)
        snap.forEach(d => {
            const data = d.data();
            if (data.status === 'ACTIVE' || (data.status === 'COMPLETED' && data.hasDeferredEmail === true)) {
                instances.push({ id: d.id, ref: d.ref, ...data });
            }
        });
    }

    const now = new Date().toISOString();
    for (const inst of instances) {
        const patch = { status: 'STOPPED_MANUAL', stoppedAt: now, updatedAt: now };
        if (hasDeferredEmail(inst)) {
            patch.steps = (inst.steps || []).map(st => st.status === 'DEFERRED' ? { ...st, status: 'CANCELLED', cancelledAt: now } : st);
            patch.hasDeferredEmail = false;
        }
        await inst.ref.update(patch);
    }

    if (leadId) {
        let leadRef = db.collection('crm_leads').doc(leadId);
        let leadSnap = await leadRef.get();
        if (!leadSnap.exists) leadRef = db.collection('leads').doc(leadId);
        await leadRef.set({
            sequenceStatus: 'STOPPED_MANUAL',
            nextStepDue: null,
            updatedAt: now
        }, { merge: true });
    }

    aiActivityService.log({
        category: 'sms',
        type: 'seq_stopped_manual',
        level: 'info',
        title: `Séquence interrompue manuellement`,
        detail: `Séquence stoppée pour le Lead ID ${leadId || instanceId}.`,
        leadId
    });

    return { success: true, stoppedCount: instances.length };
}

/**
 * Convenience wrapper to trigger sequence by category for a lead
 */
async function triggerSequenceForLead(leadId, category) {
    const sequenceId = category ? `seq_${category}` : null;
    return triggerLeadSequence({ leadId, sequenceId });
}

/**
 * Synchronizes seed sequences into Firestore sms_sequences collection
 */
async function syncDefaultSequences() {
    for (const seq of DEFAULT_SEQUENCES) {
        await db.collection('sms_sequences').doc(seq.id).set(seq, { merge: true });
    }
    console.log(`[Sequences] Synchronized ${DEFAULT_SEQUENCES.length} default sequences into Firestore.`);
    return DEFAULT_SEQUENCES;
}

/**
 * Resolves the complete visual timeline (all 4 steps with actual or projected dates/times) for a lead
 */
async function getLeadSequenceTimeline(leadId) {
    if (!leadId) throw new Error("leadId is required");

    let leadRef = db.collection('crm_leads').doc(leadId);
    let leadSnap = await leadRef.get();
    if (!leadSnap.exists) {
        leadRef = db.collection('leads').doc(leadId);
        leadSnap = await leadRef.get();
    }
    if (!leadSnap.exists) {
        return { success: false, error: "Lead introuvable" };
    }
    const lead = { id: leadSnap.id, ...leadSnap.data() };

    const sequences = await getSequences();
    const globalSettings = await getSequenceSettings();
    const isFr = isLeadFrancophone(lead);
    const timezone = resolveTimezone({
        phone: lead.phone || lead.phone_number,
        city: lead.city,
        postalCode: lead.postal_code || lead.postalCode || lead.zip || lead.zip_code,
        address: lead.address || lead.formattedAddress || lead.street_address,
        province: lead.province || lead.state,
        country: lead.country,
        timezone: lead.timezone || lead.businessTimezone
    });

    // Check if there is an active sequence_instance
    let activeInstance = null;
    if (lead.sequenceInstanceId) {
        const instSnap = await db.collection('sequence_instances').doc(lead.sequenceInstanceId).get();
        if (instSnap.exists) {
            activeInstance = instSnap.data();
        }
    }

    if (!activeInstance && leadId) {
        // Fallback: look up by leadId in sequence_instances (no composite index required)
        const qSnap = await db.collection('sequence_instances')
            .where('leadId', '==', leadId)
            .limit(5)
            .get();
        if (!qSnap.empty) {
            const list = [];
            qSnap.forEach(d => list.push(d.data()));
            list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            activeInstance = list[0];
        }
    }

    const STEP_PURPOSES = [
        { label: "Prise de contact & Salutation", color: "#60A5FA" },
        { label: "Question directe & Consentement", color: "var(--gold)" },
        { label: "Relance Valeur & Appel Découverte", color: "#38BDF8" },
        { label: "Preuve Sociale & Démonstrateurs", color: "#A78BFA" },
        { label: "Dernier Suivi de Courtoisie", color: "#94A3B8" },
        { label: "Suivi Trimestriel (Mois +2)", color: "#34D399" },
        { label: "Prise de Nouvelles (Mois +3)", color: "#F472B6" }
    ];

    if (activeInstance) {
        const steps = (activeInstance.steps || []).map((st, idx) => {
            const purpose = STEP_PURPOSES[idx] || { label: `Étape ${st.stepNumber}`, color: 'var(--gold)' };
            const rawTemplate = (isFr || !st.template_en) ? st.template : st.template_en;
            const interpolated = interpolateTemplate(rawTemplate, lead, isFr);
            const isAlreadySent = (st.status === 'SENT' || st.status === 'COMPLETED');
            return {
                stepNumber: st.stepNumber || (idx + 1),
                delayHours: st.delayHours,
                purpose: purpose.label,
                purposeColor: purpose.color,
                channel: isEmailStep(st) ? 'email' : 'sms',
                subject: st.subject || null,
                skipLabel: st.skipLabel || null,
                scheduledFor: st.scheduledFor,
                status: st.status || 'SCHEDULED',
                sentAt: st.sentAt || null,
                error: (st.status === 'FAILED' || st.status === 'REJECTED') ? (st.error || null) : null,
                executedBody: isAlreadySent ? (st.executedBody || interpolated) : interpolated,
                template: interpolated
            };
        });

        return {
            success: true,
            hasActiveInstance: activeInstance.status === 'ACTIVE',
            instanceId: activeInstance.instanceId,
            sequenceId: activeInstance.sequenceId,
            sequenceName: activeInstance.sequenceName,
            status: activeInstance.status,
            currentStep: activeInstance.currentStep,
            totalSteps: activeInstance.totalSteps,
            timezone: activeInstance.timezone || timezone,
            dryRun: activeInstance.dryRun !== undefined ? activeInstance.dryRun : globalSettings.dryRun,
            isFrancophone: isFr,
            steps
        };
    }

    // No active instance yet: Generate PREVIEW prospective timeline
    const targetSeq = pickSequence(sequences, lead);
    if (!targetSeq) {
        return { success: true, hasActiveInstance: false, blockedCountry: true, reason: noSequenceReason(lead), status: 'NO_SEQUENCE', steps: [] };
    }

    const now = new Date();
    let rollingBaseDate = new Date(now);
    const previewSteps = (targetSeq.steps || []).map((step, idx) => {
        const stepNum = step.stepNumber || (idx + 1);
        const prevStep = idx > 0 ? targetSeq.steps[idx - 1] : null;
        const deltaHours = calculateStepIntervalHours(stepNum, step.delayHours, prevStep ? prevStep.delayHours : undefined);

        rollingBaseDate = new Date(rollingBaseDate.getTime() + (deltaHours * 3600000));
        const legalSendDate = getNextLegalSendTime(rollingBaseDate, timezone);
        rollingBaseDate = new Date(legalSendDate);

        const purpose = STEP_PURPOSES[idx] || { label: `Étape ${stepNum}`, color: 'var(--gold)' };
        const rawTemplate = (isFr || !step.template_en) ? step.template : step.template_en;
        const interpolated = interpolateTemplate(rawTemplate, lead, isFr);
        return {
            stepNumber: stepNum,
            delayHours: step.delayHours,
            purpose: purpose.label,
            purposeColor: purpose.color,
            channel: isEmailStep(step) ? 'email' : 'sms',
            scheduledFor: legalSendDate,
            status: 'PREVIEW',
            sentAt: null,
            executedBody: interpolated,
            template: interpolated
        };
    });

    return {
        success: true,
        hasActiveInstance: false,
        instanceId: null,
        sequenceId: targetSeq.id,
        sequenceName: targetSeq.name,
        status: 'PENDING_TRIGGER',
        currentStep: 1,
        totalSteps: previewSteps.length,
        timezone,
        dryRun: globalSettings.dryRun,
        isFrancophone: isFr,
        steps: previewSteps
    };
}

module.exports = {
    DEFAULT_SEQUENCES,
    DEFAULT_SETTINGS,
    resolveTimezone,
    resolveTimezoneDetails,
    CANADIAN_CITIES_TIMEZONE_MAP,
    isWithinLegalWindow,
    getNextLegalSendTime,
    calculateStepIntervalHours,
    getSequenceSettings,
    getSettings: getSequenceSettings,
    saveSequenceSettings,
    getSequences,
    syncDefaultSequences,
    triggerLeadSequence,
    triggerSequenceForLead,
    stopLeadSequence,
    executeInstanceStep,
    processDueSequenceSteps,
    processDeferredEmails,
    isLeadKilled,
    hasDeferredEmail,
    computeQueueFields,
    syncQueueFields,
    sweepQueueFields,
    nextDeferredEmailStep,
    canDeferEmail,
    enrollApprovedUnsequencedLeads,
    notifyAdminOnProspectAction,
    cancelSequenceOnReply,
    isLeadFrancophone,
    resolveDemoUrl,
    extractHumanFirstName,
    interpolateTemplate,
    getLeadSequenceTimeline,
    resolveLeadCountry,
    isOpenToCountry,
    pickSequence,
    resolveLeadPainCategory,
    isEmailStep,
    hasEmailSteps,
    checkEmailSequenceReplies,
    unsubscribeLeadEmail,
    acquireLease,
    releaseLease,
    isUnsubscribedError,
    markSmsUnsubscribed,
    handleSmsDeliveryFailure
};

/**
 * Handles asynchronous Twilio delivery failure callbacks (statusCallback):
 * - 30006 (Landline / unreachable carrier) & 30005 (Unknown destination handset):
 *   permanently caches the number as non-SMS-eligible and immediately cancels remaining SMS steps
 *   (preventing Step 2 from firing 2 min later and halting SMS-only sequences).
 * - 30003 (Unreachable destination handset): tracks consecutive failures and blocks on 2nd failure.
 * - 21610 (Unsubscribed): blacklists globally via Anti-21610 shield & stops sequence.
 */
async function handleSmsDeliveryFailure({ phone, messageSid, errorCode, errorMessage = '', messageStatus = 'undelivered' }) {
    const codeNum = Number(errorCode) || 0;
    const formattedPhone = phone ? twilioService.normalizePhone(phone) : null;
    const nowIso = new Date().toISOString();

    // 1. Update matching sms_logs entry if present
    if (messageSid) {
        try {
            const logSnap = await db.collection('sms_logs').where('messageSid', '==', messageSid).limit(1).get();
            if (!logSnap.empty) {
                await logSnap.docs[0].ref.set({
                    deliveryStatus: messageStatus,
                    errorCode: codeNum || null,
                    errorMessage: String(errorMessage || '').slice(0, 300),
                    deliveryUpdatedAt: nowIso
                }, { merge: true });
            }
        } catch (e) {
            console.warn('[Twilio Status] Failed to update sms_logs:', e.message);
        }
    }

    if (!formattedPhone || !codeNum) {
        return { handled: false, reason: 'missing_phone_or_code' };
    }

    // 2. Error 21610 (Unsubscribed recipient)
    if (codeNum === 21610) {
        if (typeof twilioService.registerSmsOptOut === 'function') {
            await twilioService.registerSmsOptOut(formattedPhone, 'twilio_status_21610');
        }
        await markSmsUnsubscribed({ phone: formattedPhone });
        return { handled: true, action: 'opted_out', errorCode: codeNum };
    }

    // 3. Determine whether this number should be permanently blocked for SMS
    let shouldBlockNumber = (codeNum === 30006 || codeNum === 30005);
    if (codeNum === 30003) {
        try {
            const cacheRef = db.collection('phone_cache').doc(formattedPhone);
            const snap = await cacheRef.get();
            const prevCount = snap.exists ? Number(snap.data()?.delivery_30003_count || 0) : 0;
            const nextCount = prevCount + 1;
            await cacheRef.set({
                phone: formattedPhone,
                delivery_30003_count: nextCount,
                last_twilio_error: 30003,
                last_twilio_error_at: nowIso
            }, { merge: true });
            if (nextCount >= 2) {
                shouldBlockNumber = true;
            }
        } catch (e) {
            console.warn('[Twilio Status] 30003 counter update note:', e.message);
        }
    }

    if (shouldBlockNumber) {
        await phoneValidatorService.markPhoneUndeliverable(formattedPhone, {
            errorCode: codeNum,
            errorMessage
        });
    }

    // 4. Locate ACTIVE sequence instances for this phone & cancel remaining SMS steps immediately
    const phoneVariations = twilioService.getPhoneVariations
        ? twilioService.getPhoneVariations(formattedPhone)
        : [formattedPhone];
    let instancesUpdated = 0;

    try {
        const snap = await db.collection('sequence_instances')
            .where('phone', 'in', phoneVariations)
            .get();

        for (const instDoc of snap.docs) {
            const inst = instDoc.data();
            if (inst.status !== 'ACTIVE') continue;

            const steps = Array.isArray(inst.steps) ? inst.steps.map(s => ({ ...s })) : [];
            let touched = false;

            for (const st of steps) {
                if (messageSid && st.messageSid === messageSid) {
                    st.deliveryStatus = 'UNDELIVERED';
                    st.deliveryErrorCode = codeNum;
                    st.deliveryErrorMessage = String(errorMessage || '').slice(0, 200);
                    touched = true;
                }
                if (shouldBlockNumber && !isEmailStep(st) && (st.status === 'PENDING' || st.status === 'SCHEDULED' || st.status === 'SENDING')) {
                    st.status = 'SKIPPED_LANDLINE';
                    st.cancelledAt = nowIso;
                    st.error = `Twilio Error ${codeNum} (${errorMessage || 'undeliverable'})`;
                    touched = true;
                }
            }

            if (!touched) continue;

            const remainingPending = steps.filter(st => st.status === 'PENDING' || st.status === 'SCHEDULED' || st.status === 'DEFERRED');
            if (shouldBlockNumber && remainingPending.length === 0) {
                await instDoc.ref.update({
                    status: 'STOPPED_LANDLINE',
                    stoppedAt: nowIso,
                    updatedAt: nowIso,
                    nextStepDue: null,
                    nextStepNumber: null,
                    steps
                });
                if (inst.leadId) {
                    for (const colName of ['leads', 'crm_leads']) {
                        await db.collection(colName).doc(inst.leadId).update({
                            sequenceStatus: 'BLOCKED_LANDLINE',
                            sms_eligible: false,
                            nextStepDue: null,
                            nextStepNumber: null,
                            updatedAt: nowIso
                        }).catch(() => {});
                    }
                }
            } else {
                const nextActive = steps.find(st => st.status === 'PENDING' || st.status === 'SCHEDULED');
                await instDoc.ref.update({
                    steps,
                    nextStepDue: nextActive ? nextActive.scheduledFor || null : null,
                    nextStepNumber: nextActive ? nextActive.stepNumber : null,
                    updatedAt: nowIso
                });
            }
            instancesUpdated++;
        }
    } catch (e) {
        console.error('[Twilio Status] Sequence cleanup error:', e.message);
    }

    if (shouldBlockNumber) {
        aiActivityService.log({
            category: 'sms',
            type: 'sms_undeliverable_blocked',
            level: 'warning',
            title: `SMS bloqué suite à erreur Twilio ${codeNum}`,
            detail: `Le numéro ${formattedPhone} a renvoyé Twilio ${codeNum} (${errorMessage || 'ligne fixe / injoignable'}). Mis en cache comme non-SMS et étapes SMS restantes annulées (${instancesUpdated} séquence(s) mise(s) à jour).`,
            phone: formattedPhone,
            metadata: { errorCode: codeNum, messageSid: messageSid || null, instancesUpdated }
        });
    }

    return { handled: true, blocked: shouldBlockNumber, errorCode: codeNum, instancesUpdated };
}
