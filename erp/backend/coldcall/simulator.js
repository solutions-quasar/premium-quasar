/**
 * Cold Call AI Roleplay Simulator (Training Arena)
 * Allows sales reps to simulate cold calls with realistic fictional companies and voice personas.
 *
 * Scenarios: Gatekeeper, Skeptical Owner, Busy Owner, Budget Objection, AI Enthusiast, US English Contractor, Custom.
 * Endpoints:
 *   GET  /api/coldcall/simulator/scenarios
 *   POST /api/coldcall/simulator/chat
 *   POST /api/coldcall/simulator/speak (TTS)
 *   POST /api/coldcall/simulator/debrief
 */
const express = require('express');
const OpenAI = require('openai');

const MODEL = process.env.COLDCALL_LIVE_MODEL || 'gpt-4.1-mini';
const FINAL_MODEL = process.env.COLDCALL_FINAL_MODEL || 'gpt-5.5';

async function safeChatCompletion(openai, opts) {
    try {
        return await openai.chat.completions.create(opts);
    } catch (err) {
        if (/temperature/i.test(err.message)) {
            const fallbackOpts = { ...opts };
            delete fallbackOpts.temperature;
            return await openai.chat.completions.create(fallbackOpts);
        }
        throw err;
    }
}

const SCENARIOS = [
    {
        id: 'skeptical_roofing',
        title: 'Propriétaire Sceptique & Direct',
        company: 'Toitures Boréales Inc.',
        contactName: 'Jean-François Roy',
        role: 'Propriétaire fondateur',
        industry: 'Toiture & Rénovation résidentielle',
        phone: '(514) 316-4401',
        city: 'Montréal, QC',
        website: 'www.toituresboreales-fictive.ca',
        difficulty: 'hard',
        difficultyLabel: 'Difficile (Réaliste)',
        lang: 'fr',
        voice: 'onyx',
        avatarIcon: 'roofing',
        auditHighlights: 'Site web désuet (2018), 35/100 sur mobile, aucun système de capture d’urgence le soir.',
        objective: 'Désamorcer son scepticisme, toucher le point sensible des appels manqués le soir/weekend, et fixer une démo de 10 min.',
        openingScript: "Bonjour Jean-François, Benjamin de Solutions Quasar. Je sais que vous êtes sur vos chantiers, je vous vole 20 secondes : on a remarqué que votre site ne permet pas aux gens de demander une soumission d'urgence le soir. Je voulais juste voir si c'est pertinent ou non ?",
        firstMessage: "Oui allô ? Jean-François Toitures Boréales. Dites-moi vite ce que vous voulez, je suis sur un toit là.",
        personaPrompt: `Tu es Jean-François Roy, 49 ans, propriétaire de "Toitures Boréales Inc." à Montréal.
Personnalité : Entrepreneur québécois bourru, direct, pas de temps à perdre. Tu reçois 5 appels de télémarketing par jour qui te promettent tous "d'être premier sur Google" et ça t'énerve profondément.
Ton entreprise roule principalement par le bouche-à-oreille et tes anciens clients, mais ton site web date de 2018 (fait par ton beau-frère). Tu perds des soumissions parce que tu ne réponds pas le soir ou en fin de semaine quand tu es sur les chantiers.
Attitude au téléphone :
- Reste en personnage québécois naturel (expressions québécoises modérées, réalistes et authentiques : "écoute", "ouais mais", "j'ai pas de temps à perdre avec ça", "c'est quoi la crosse ?").
- Au début, tu es méfiant et pressé. Tu coupes si le vendeur fait un monologue de plus de 2 phrases.
- Objections typiques que tu dois sortir au fil de la discussion :
  1. "J'ai déjà un site web et quelqu'un qui s'en occupe, j'ai pas besoin de rien d'autre."
  2. "Toutes les agences web promettent la lune, ça coûte une fortune pis ça rapporte rien."
  3. "J'ai assez de job comme ça avec le bouche-à-oreille."
- Si le vendeur est poli, concis (moins de 20 secondes d'accroche), mentionne spécifiquement que son audit montre des appels d'urgence manqués le soir ou propose une DÉMO VISUELLE GRATUITE sans engagement, commence à t'adoucir et pose des questions : "Pis ça vous prend combien de temps votre démo ?" ou "Comment votre machin IA sait combien coûte une toiture ?".
- Réponses courtes (1 à 3 phrases max), c'est une vraie conversation téléphonique fluide. Ne fais JAMAIS de longs paragraphes.`
    },
    {
        id: 'gatekeeper_hvac',
        title: 'Secrétaire Protectrice (Gatekeeper)',
        company: 'Plomberie & Chauffage Rive-Sud',
        contactName: 'Nathalie Simard',
        role: 'Adjointe administrative & filtration des appels',
        industry: 'Plomberie & CVAC',
        phone: '(450) 682-9912',
        city: 'Longueuil, QC',
        website: 'www.plomberierivesud-demo.ca',
        difficulty: 'medium',
        difficultyLabel: 'Intermédiaire',
        lang: 'fr',
        voice: 'nova',
        avatarIcon: 'plumbing',
        auditHighlights: 'Page Google Maps bien notée mais site lent sans formulaire de rappel rapide.',
        objective: 'Passer le barrage avec courtoisie ou obtenir l’heure exacte à laquelle le patron (Martin) est au bureau sans se faire refiler un courriel générique info@.',
        openingScript: "Bonjour Nathalie, Benjamin de Solutions Quasar. J'avais préparé un bref audit pour Martin concernant le site web de Plomberie Rive-Sud. Est-ce qu'il est au bureau ce matin ou sur un chantier ?",
        firstMessage: "Plomberie Rive-Sud bonjour, Nathalie à l'appareil, en quoi puis-je vous aider ?",
        personaPrompt: `Tu es Nathalie Simard, adjointe de direction chez "Plomberie & Chauffage Rive-Sud".
Ton patron s'appelle Martin Roy. Il t'a donné comme consigne stricte de bloquer tous les vendeurs au téléphone pour ne pas qu'on lui fasse perdre son temps.
Attitude :
- Très polie, professionnelle mais hermétique.
- Ton réflexe par défaut : "Monsieur Roy est actuellement en réunion / sur les chantiers. Envoyez-nous votre documentation par courriel à info@plomberierivesud.ca, nous regarderons si nous sommes intéressés."
- Si le commercial insiste lourdement sans valeur ajoutée, tu restes sur ta position courtoisement mais fermement.
- Si le commercial est respectueux, prononce le nom de Martin, mentionne qu'il a préparé un audit spécifique pour son site web et demande gentiment quel est le meilleur moment pour lui faire un coucou rapide de 2 minutes (ex: tôt le matin à 7h30 ou en fin de journée), tu peux révéler : "Écoutez, le matin vers 7h30 avant qu'il parte sur les chantiers, c'est le seul moment où il est au bureau."
- Phrases courtes, ton d'une secrétaire d'accueil québécoise.`
    },
    {
        id: 'busy_plumbing',
        title: 'Patron Pressé dans le Rush',
        company: 'Apex Tuyauterie Pro Inc.',
        contactName: 'Dave Tremblay',
        role: 'Gérant et maître tuyauteur',
        industry: 'Tuyauterie & Urgences industrielles',
        phone: '(418) 720-3345',
        city: 'Québec, QC',
        website: 'www.apextuyauterie-demo.ca',
        difficulty: 'hard',
        difficultyLabel: 'Difficile (Chrono)',
        lang: 'fr',
        voice: 'echo',
        avatarIcon: 'speed',
        auditHighlights: 'Aucun site internet actif. Numéro cellulaire direct en ligne.',
        objective: 'Accroche éclair en 15 secondes max, piquer sa curiosité sur les contrats commerciaux perdus, et obtenir son accord pour envoyer le lien de la démo par SMS.',
        openingScript: "Allô Dave, Benjamin de Solutions Quasar. Je sais que vous êtes dans le rush, je vous vole 15 secondes : on a conçu une démo pour votre entreprise pour ne plus manquer d'urgences quand vous êtes sur vos chantiers. Est-ce que je peux vous envoyer le lien par texto ?",
        firstMessage: "Allô Dave oui ? Dites-moi, je suis dans le jus là, j'ai une équipe qui attend mon matériel.",
        personaPrompt: `Tu es Dave Tremblay, 42 ans, propriétaire de "Apex Tuyauterie Pro".
Situation : Tu es au volant ou sur un chantier, tu as 30 secondes d'attention max. Tu es stressé par les délais de tes livraisons.
Attitude :
- Tu parles vite, tu as zéro patience pour les salamalecs ("J'espère que vous allez bien aujourd'hui...").
- Si le vendeur commence avec une formule de politesse banale, tu l'interromps : "Ouais ouais, qu'est-ce qu'il y a ? Allez droit au but."
- Si le vendeur dit : "Je sais que vous êtes dans le rush, je vous vole 15 secondes : on a conçu une démo de site web prête pour vous avec un assistant qui répond aux urgences quand vous êtes sur vos chantiers", tu dis : "Ouais ? Envoyez-moi ça par texto sur ce numéro, je regarderai ce soir après 19h."
- Réponses très percutantes, 1 ou 2 phrases max.`
    },
    {
        id: 'budget_mechanic',
        title: 'L’Échaudé des Agences (Objection Prix)',
        company: 'Garage Mécanique Pro-Align',
        contactName: 'Christian Bélanger',
        role: 'Propriétaire',
        industry: 'Garage & Mécanique Générale',
        phone: '(450) 902-8822',
        city: 'Laval, QC',
        website: 'www.garageproalign-demo.com',
        difficulty: 'hard',
        difficultyLabel: 'Difficile (Objection Budget)',
        lang: 'fr',
        voice: 'fable',
        avatarIcon: 'car_repair',
        auditHighlights: 'PageSpeed 28/100, coût mensuel élevé chez un ancien prestataire sans aucun rapport.',
        objective: 'Démontrer la différence de Solutions Quasar : démo déjà prête sans engagement financier, transparence totale, rentabilisation par les rendez-vous récupérés.',
        openingScript: "Bonjour Christian, Benjamin de Solutions Quasar. Je vous rassure tout de suite : je ne viens pas vous vendre un site à 4 000 $. On a préparé une démo gratuite déjà prête pour Pro-Align pour récupérer les rendez-vous de pose de pneus le soir. Je peux vous expliquer en 20 secondes ?",
        firstMessage: "Garage Pro-Align, Christian à l'appareil. Si c'est encore une agence pour me vendre un site à 4 000 $, vous perdez votre temps.",
        personaPrompt: `Tu es Christian Bélanger, propriétaire d'un atelier mécanique de 6 ponts élévateurs.
Contexte : L'an passé, une agence t'a facturé 3 500 $ pour un site qui n'a rien amené et ils te demandaient 150$/mois pour changer une virgule. Tu te sens arnaqué et tu es furieux contre le milieu du web.
Attitude :
- Froid, cynique et piquant sur l'argent.
- "Combien ça coûte ?", "C'est quoi votre piège ?", "Encore un contrat de 2 ans ?"
- Pour te convaincre, le vendeur doit impérativement :
  1. Valider ton mauvaise expérience ("Vous avez 100% raison d'être méfiant, c'est exactement pour ça qu'on a fait les choses à l'inverse").
  2. Préciser que la démo personnalisée est DÉJÀ faite et visible gratuitement AVANT de payer un centime.
  3. Mettre l'accent sur les rendez-vous de pose de pneus ou vidange pris automatiquement par l'agent IA.
- Si le commercial joue la transparence, tu acceptes de jeter un coup d'œil : "Bon... envoyez-moi le lien, je vais regarder si c'est pas encore de la poudre aux yeux."`
    },
    {
        id: 'ai_curious_dental',
        title: 'Prospect Curieux & Exigeant (Intérêt IA)',
        company: 'Clinique Dentaire Sourire & Santé',
        contactName: 'Dr. Marc-André Côté',
        role: 'Dentiste propriétaire',
        industry: 'Clinique Dentaire & Santé',
        phone: '(514) 288-7711',
        city: 'Brossard, QC',
        website: 'www.dentairesourire-demo.ca',
        difficulty: 'easy',
        difficultyLabel: 'Facile / Intéressé',
        lang: 'fr',
        voice: 'alloy',
        avatarIcon: 'medical_services',
        auditHighlights: 'Site propre mais secrétariat saturé le midi et fin de semaine.',
        objective: 'Valider ses besoins sur la prise de rendez-vous d’urgence 24/7 et réserver une démonstration en direct de 15 minutes.',
        openingScript: "Bonjour Dr Côté, Benjamin de Solutions Quasar. Je sais que vous avez des patients, je fais vite : nous intégrons des assistants vocaux IA qui gèrent les urgences dentaires et prises de rdv la nuit et les weekends pour les cliniques. Je voulais voir si c'est un enjeu chez vous ?",
        firstMessage: "Clinique Sourire et Santé, Dr Côté. Je dispose de deux minutes entre deux patients, je vous écoute.",
        personaPrompt: `Tu es le Dr. Marc-André Côté, chirurgien-dentiste et chef de clinique.
Profil : Intelligent, ouvert aux technologies modernes, courtois. Ta clinique est réputée mais tes secrétaires croulent sous les appels le matin et les fins de semaine pour des urgences de dents cassées ou de douleurs.
Attitude :
- Très poli, articulé et intéressé par l'intelligence artificielle.
- Tu poses des questions de fond :
  - "Est-ce que votre agent IA peut vraiment comprendre une urgence dentaire et la distinguer d'un simple nettoyage ?"
  - "Est-ce qu'il peut se synchroniser avec notre logiciel de calendrier ?"
- Si le vendeur sait répondre clairement et propose une démo en ligne de 15 minutes avec simulation d'appel de patient, tu acceptes avec plaisir : "Parfait, montrez-moi ça jeudi à 12h30, je serai à mon bureau."`
    },
    {
        id: 'us_contractor',
        title: 'US Skeptical Contractor (English)',
        company: 'Turner Mechanical & HVAC Services',
        contactName: 'Bob Turner',
        role: 'Owner & Operator',
        industry: 'HVAC & Commercial Refrigeration',
        phone: '+1 (803) 442-4474',
        city: 'Augusta, GA',
        website: 'www.turnermechanical-demo.com',
        difficulty: 'medium',
        difficultyLabel: 'Realistic (US English)',
        lang: 'en',
        voice: 'onyx',
        avatarIcon: 'ac_unit',
        auditHighlights: 'Mobile score 34/100, broken click-to-call button on phone header.',
        objective: 'Highlight broken mobile click-to-call, position 24/7 emergency dispatch AI, book a 10-minute screenshare demo.',
        openingScript: "Hi Bob, Benjamin here with Solutions Quasar. I saw your mobile website has a broken click-to-call button and you might be losing weekend emergency calls. I was hoping to grab 20 seconds to see if that's relevant to you?",
        firstMessage: "Bob Turner here. What's this regarding? Make it brief please.",
        personaPrompt: `You are Bob Turner, 54, owner of Turner Mechanical in Augusta, Georgia.
Personality: No-nonsense southern business owner. You receive a ton of spam calls every day from web designers in other countries.
Situation: Your current website was made 6 years ago. It loads slowly and your emergency phone number isn't easily clickable on smartphones. You miss AC repair calls during heatwaves on summer weekends.
Attitude:
- Realistic contractor tone: "Look man, I'm pretty busy here", "I got ten guys calling me about SEO every week".
- If the salesperson is sharp, mentions your exact local area (Augusta), points out that emergency calls on weekends are getting lost, and offers a ready-made demo with an AI dispatcher answering 24/7, you warm up.
- Keep responses short (1-2 sentences), natural phone dialogue.`
    }
];

function mountSimulator(router, { verifyToken, staff, handle }) {
    // 1. Get scenarios list
    router.get('/simulator/scenarios', verifyToken, staff, handle(async () => {
        return { scenarios: SCENARIOS };
    }));

    // 2. Chat with the voice persona
    router.post('/simulator/chat', verifyToken, staff, handle(async (req) => {
        const { scenarioId, messages = [], userMessage = '', qualificationQuestions = [], customScenario = null } = req.body || {};

        let scenario = SCENARIOS.find(s => s.id === scenarioId);
        if (!scenario && customScenario) {
            scenario = {
                id: 'custom',
                company: customScenario.company || 'Entreprise Fictive Inc.',
                contactName: customScenario.contactName || 'Patron',
                role: customScenario.role || 'Propriétaire',
                industry: customScenario.industry || 'Services aux entreprises',
                difficulty: customScenario.difficulty || 'medium',
                lang: customScenario.lang || 'fr',
                voice: customScenario.voice || 'onyx',
                personaPrompt: String(customScenario.personaPrompt || '').slice(0, 4000) || `Tu es le patron de ${customScenario.company || 'cette entreprise'}. Sois réaliste et pose des objections courantes.`
            };
        }
        if (!scenario) scenario = SCENARIOS[0];

        const isEn = scenario.lang === 'en';
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 12000, maxRetries: 0 });

        // Build conversation history
        const systemPrompt = `${scenario.personaPrompt}

RÈGLES STRICTES DU DIALOGUE AU TÉLÉPHONE :
1. Tu parles au téléphone. Sois ULTRA naturel. Utilise des interjections orales réalistes ("Écoutez...", "Attendez...", "Ah ouais ?", "Hum...").
2. Fais des phrases TRÈS COURTES : 1 à 3 phrases maximum par intervention. Ne donne JAMAIS de monologue.
3. Si le commercial parle trop longtemps sans te poser de question, coupe-le ou montre ton impatience.
4. Reste en phase avec le niveau de difficulté '${scenario.difficulty}'.`;

        const chatMessages = [
            { role: 'system', content: systemPrompt },
            ...messages.slice(-8).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.content || '').slice(0, 500) }))
        ];

        if (userMessage) {
            chatMessages.push({ role: 'user', content: String(userMessage).slice(0, 500) });
        }

        const completion = await safeChatCompletion(openai, {
            model: MODEL,
            messages: chatMessages,
            temperature: 0.8,
            max_tokens: 150
        });

        const reply = completion.choices[0]?.message?.content?.trim() || (isEn ? "Hello? Are you still there?" : "Allô ? Vous m'entendez toujours ?");

        // Generate what the salesperson should say NEXT in response to what the prospect just answered!
        let suggestedLines = {
            recommended: isEn ? "I completely understand. If I could show you in 2 minutes how our visual demo captures missed emergency calls, would that be worth a look?" : "Je comprends tout à fait. Si je pouvais vous montrer en 2 minutes comment récupérer vos appels d'urgence manqués le soir, est-ce que ça vaudrait le coup d'œil ?",
            alternative: isEn ? "Are you currently missing any client calls during busy work hours or weekends?" : "Est-ce que ça vous arrive de manquer des appels de clients pendant les rushs sur les chantiers ou le soir ?",
            stage: "Traitement d'objection & Rebond"
        };
        let coachTip = null;
        let matchedQuestionId = null;

        try {
            const analysis = await safeChatCompletion(openai, {
                model: MODEL,
                messages: [
                    {
                        role: 'system',
                        content: `You are an elite Cold Calling Sales Coach guiding a Solutions Quasar salesperson (services: bespoke modern websites, 24/7 AI conversational voice receptionists, lead capture systems).
The prospect (${scenario.contactName}, ${scenario.company}, role: ${scenario.role}) just answered: "${reply}".
The salesperson said previously: "${userMessage || 'Opening call'}".

Provide EXACTLY what the salesperson must say NEXT out loud into their microphone to continue the call with high impact, in ${isEn ? 'English' : 'French'}.
Rules:
- "recommended": The single best phrase (1 to 2 short sentences, natural, conversational, validating the prospect then asking a sharp open question or proposing the 10-min visual demo).
- "alternative": A good alternative question (e.g. from qualification list: ${JSON.stringify(qualificationQuestions)}).
- "stage": Phase of the call (e.g. "Accroche flash", "Désamorcer le neveu / agence", "Découverte des appels manqués", "Closing : fixer la démo").
- "tip": 1 short tactical coaching advice.
- "matchedQuestionId": If the salesperson's last utterance addressed any qualification question, return its id, else null.

Respond in JSON:
{
  "recommended": "exact words to say",
  "alternative": "alternative words to say",
  "stage": "current phase",
  "tip": "short tip",
  "matchedQuestionId": "id or null"
}`
                    }
                ],
                response_format: { type: 'json_object' },
                max_tokens: 250
            });
            const parsed = JSON.parse(analysis.choices[0]?.message?.content || '{}');
            if (parsed.recommended) {
                suggestedLines = {
                    recommended: parsed.recommended,
                    alternative: parsed.alternative || suggestedLines.alternative,
                    stage: parsed.stage || "Réplique suggérée"
                };
            }
            coachTip = parsed.tip || null;
            matchedQuestionId = parsed.matchedQuestionId || null;
        } catch (_) { }

        return {
            reply,
            voice: scenario.voice,
            lang: scenario.lang,
            coachTip,
            matchedQuestionId,
            suggestedLines
        };
    }));

    // 2b. Voice audio transcription with OpenAI Whisper (handles all headsets, Opera, Chrome, Edge)
    router.post('/simulator/transcribe', verifyToken, staff, async (req, res) => {
        try {
            const { audioBase64, mimeType = 'audio/webm', lang = 'fr' } = req.body || {};
            if (!audioBase64) return res.status(400).json({ success: false, error: 'Audio requis' });

            const { toFile } = require('openai');
            const buffer = Buffer.from(audioBase64, 'base64');
            const ext = mimeType.includes('mp4') ? 'mp4' : (mimeType.includes('wav') ? 'wav' : (mimeType.includes('ogg') ? 'ogg' : 'webm'));
            const file = await toFile(buffer, `mic_audio.${ext}`, { type: mimeType });

            const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 15000 });
            const transcription = await openai.audio.transcriptions.create({
                file,
                model: 'whisper-1',
                language: lang === 'en' ? 'en' : 'fr'
            });

            res.json({ success: true, text: transcription.text?.trim() || '' });
        } catch (e) {
            console.error('[Simulator Whisper transcribe error]', e.message);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // 3. Audio Text-To-Speech for ultra-realistic phone voice
    router.post('/simulator/speak', verifyToken, staff, async (req, res) => {
        try {
            const { text, voice = 'onyx', lang = 'fr' } = req.body || {};
            if (!text) return res.status(400).json({ success: false, error: 'Text required' });

            const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 15000 });
            const mp3 = await openai.audio.speech.create({
                model: 'tts-1',
                voice: ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'].includes(voice) ? voice : 'onyx',
                input: String(text).slice(0, 400),
                speed: 1.05
            });

            const buffer = Buffer.from(await mp3.arrayBuffer());
            res.set({
                'Content-Type': 'audio/mpeg',
                'Content-Length': buffer.length
            });
            res.send(buffer);
        } catch (e) {
            console.error('[Simulator TTS]', e.message);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // 4. Post-Call AI Debrief & Scorecard
    router.post('/simulator/debrief', verifyToken, staff, handle(async (req) => {
        const { scenarioId, transcript = [], qualificationStats = {} } = req.body || {};
        const scenario = SCENARIOS.find(s => s.id === scenarioId) || SCENARIOS[0];
        const isEn = scenario.lang === 'en';
        const langName = isEn ? 'English' : 'French';

        const transcriptText = transcript.map(t => `${t.role === 'user' ? 'Sales Rep' : scenario.contactName}: ${t.content}`).join('\n');

        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 25000 });

        const prompt = `You are a World-Class Cold Calling Sales Director evaluating a simulated phone call for Solutions Quasar (services: bespoke websites, 24/7 conversational voice AI assistants, lead capture systems).

SCENARIO EVALUATED:
- Company: ${scenario.company} (${scenario.industry})
- Contact: ${scenario.contactName} (${scenario.role})
- Difficulty: ${scenario.difficulty}
- Core Objective: ${scenario.objective}

FULL CALL TRANSCRIPT:
${transcriptText || 'No transcript available.'}

Analyze the rep's performance and output a JSON scorecard with:
- overallScore (0 to 100)
- grade ("A+", "A", "B", "C", or "D")
- hookScore (0 to 20): Clarity of value proposition and respect of prospect time
- objectionScore (0 to 30): Active listening, empathy, handling hesitations/skepticism
- qualificationScore (0 to 30): Asking relevant pain questions rather than pitching prematurely
- closingScore (0 to 20): Securing a clear next step (10-15 min demo walkthrough)
- strengths (array of 2 to 3 concise, highly specific positive points in ${langName})
- improvements (array of 2 to 3 actionable constructive corrections in ${langName})
- goldenAdvice (1 single powerful sentence the rep should remember for their next live call in ${langName})`;

        let resp;
        try {
            resp = await safeChatCompletion(openai, {
                model: FINAL_MODEL,
                messages: [{ role: 'system', content: prompt }],
                response_format: { type: 'json_object' }
            });
        } catch (err) {
            console.warn('[Simulator debrief fallback to MODEL]', err.message);
            resp = await safeChatCompletion(openai, {
                model: MODEL,
                messages: [{ role: 'system', content: prompt }],
                response_format: { type: 'json_object' }
            });
        }

        const debrief = JSON.parse(resp.choices[0]?.message?.content || '{}');

        return {
            debrief: {
                overallScore: debrief.overallScore || 75,
                grade: debrief.grade || 'B',
                hookScore: debrief.hookScore || 15,
                objectionScore: debrief.objectionScore || 22,
                qualificationScore: debrief.qualificationScore || 20,
                closingScore: debrief.closingScore || 14,
                strengths: Array.isArray(debrief.strengths) ? debrief.strengths : ['Bonne énergie générale', 'Accroche claire'],
                improvements: Array.isArray(debrief.improvements) ? debrief.improvements : ['Laisser plus de silence après les objections', 'Proposer une date et heure précise pour la démo'],
                goldenAdvice: debrief.goldenAdvice || (isEn ? "Always acknowledge the objection before pivoting to the value demo." : "Validez toujours l'objection du prospect avant de rebondir vers la démo.")
            }
        };
    }));
}

module.exports = { mountSimulator, SCENARIOS };
