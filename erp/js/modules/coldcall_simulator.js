/**
 * AI Cold Call Roleplay Simulator (Training Arena)
 * Interactive voice training simulation with fictional companies and realistic prospect personas.
 * Features:
 *   - Live guided script ("Ce que vous devez dire maintenant") updated at every step
 *   - Dual speech capture: Native MediaRecorder + OpenAI Whisper (100% works in Opera, Chrome, Edge)
 *   - High-contrast visual teleprompter & 1-click reply sender
 *   - Real-time AI coaching and post-call performance scorecard
 */
import { api } from './coldcall_live.js?v=8';
import { erpAlert, erpConfirm } from '../services/uiService.js';

let activeSimulatorState = {
    view: 'SELECTION', // 'SELECTION' | 'CALL' | 'DEBRIEF'
    scenarios: [],
    selectedScenario: null,
    isRinging: false,
    isConnected: false,
    callStartTime: null,
    timerInterval: null,
    messages: [], // { role: 'user' | 'assistant', content: string, at: string }
    currentQIndex: 0,
    qualificationList: [],
    checkedQuestions: {},
    isMuted: false,
    isRecording: false,
    isTranscribing: false,
    isAiSpeaking: false,
    mediaRecorder: null,
    audioChunks: [],
    micStream: null,
    audioContext: null,
    analyser: null,
    silenceTimer: null,
    lastAiReply: '',
    coachTip: null,
    suggestedLines: { recommended: '', alternative: '', stage: '' },
    debriefData: null
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** extra: { scenario, questions } to practise on a real lead (its audit); see coldcall_audit.js */
export async function openColdCallSimulator(defaultScenarioId = null, extra = null) {
    let modalHost = document.getElementById('cc-modal-container');
    if (!modalHost) {
        modalHost = document.createElement('div');
        modalHost.id = 'cc-modal-container';
        document.body.appendChild(modalHost);
    }

    try {
        const [scenariosRes, qualifRes] = await Promise.all([
            api('/simulator/scenarios').catch(() => ({ scenarios: [] })),
            api('/qualification').catch(() => ({ config: { general: [] } }))
        ]);

        activeSimulatorState.scenarios = scenariosRes.scenarios || [];
        const isOldIndicationFormat = (list) => {
            if (!Array.isArray(list) || !list.length) return true;
            const txt = JSON.stringify(list).toLowerCase();
            const markers = [
                'leur plus grande',
                'sinon : qui et quand',
                'appels ou demandes manqu',
                'parle-t-on au d',
                'd\'où viennent leurs',
                'outils actuels',
                'intérêt pour un assistant',
                'budget ou investissement',
                'délai, urgence',
                'prochaine étape acceptée',
                'are we talking to the decision maker',
                'where do their customers come from',
                'their biggest difficulty',
                'missed calls or requests',
                'current tools:',
                'interest in an ai',
                'budget or investment'
            ];
            return markers.some(m => txt.includes(m));
        };

        const defaultRealQuestions = [
            { id: 'decision', fr: 'Bonjour, est-ce que c\'est bien vous qui gérez la direction ou le développement de l\'entreprise ?', en: 'Hi, are you the owner or the person in charge of business decisions here?' },
            { id: 'clients', fr: 'Vos nouveaux clients aujourd\'hui, ils arrivent surtout par le bouche-à-oreille ou directement sur Google ?', en: 'How do most of your new customers find you today—mostly word of mouth or through Google search?' },
            { id: 'pain', fr: 'Qu\'est-ce qui vous freine le plus en ce moment pour grossir : le manque de demandes entrantes, ou le manque de temps pour répondre à tout le monde ?', en: 'What costs you the most jobs or time right now: not getting enough requests, or not having time to answer them fast enough?' },
            { id: 'missed', fr: 'Quand vous êtes sur un chantier, en déplacement ou après vos heures d\'ouverture, qu\'est-ce qui arrive avec les clients qui essaient de vous joindre en urgence ?', en: 'When you\'re out in the field, busy with a client, or closed for the day, what happens when an urgent customer calls or leaves a message?' },
            { id: 'tools', fr: 'Votre site web actuel, est-ce qu\'il vous génère des soumissions régulières, ou vous trouvez qu\'il ne reflète pas vraiment la qualité de votre travail ?', en: 'Your current website—is it consistently bringing in qualified leads, or do you feel it doesn\'t represent the quality of your work?' },
            { id: 'ai', fr: 'Si un assistant intelligent répondait à vos appels 24/7, qualifiait l\'urgence et prenait le rendez-vous direct dans votre agenda, est-ce que ça vous ferait gagner du temps ?', en: 'If an AI assistant answered your phone 24/7, filtered emergencies, and booked appointments directly into your calendar, would that help take work off your plate?' },
            { id: 'budget', fr: 'Si un système comme ça vous permet de signer 2 à 3 contrats payants de plus chaque mois, est-ce que vous avez un budget mensuel pour automatiser ça ?', en: 'If a system like this lands you 2 to 3 extra jobs a month, do you have a modest monthly budget to put toward that?' },
            { id: 'timing', fr: 'Si ce qu\'on vous montre vous plaît, vous aimeriez avoir ça en place pour le mois prochain, ou vous regardez plutôt pour plus tard ?', en: 'Is this something you\'d want up and running within the next few weeks, or are you looking further down the road?' },
            { id: 'next', fr: 'On a préparé une courte démo visuelle personnalisée pour votre entreprise : est-ce que 10 minutes demain matin conviendraient pour qu\'on regarde ça ensemble sur écran ?', en: 'We put together a quick visual demo tailored to your company: would 10 minutes tomorrow morning work for a quick screen share so I can show it to you?' }
        ];

        const fetchedQs = qualifRes.config?.general;
        activeSimulatorState.qualificationList = (fetchedQs && !isOldIndicationFormat(fetchedQs)) ? fetchedQs : defaultRealQuestions;

        if (extra?.scenario) { activeSimulatorState.scenarios = [extra.scenario, ...activeSimulatorState.scenarios]; defaultScenarioId = extra.scenario.id; }
        if (extra?.questions?.length) activeSimulatorState.qualificationList = [...activeSimulatorState.qualificationList.slice(0, 1), ...extra.questions, ...activeSimulatorState.qualificationList.slice(1)];

        if (defaultScenarioId) {
            activeSimulatorState.selectedScenario = activeSimulatorState.scenarios.find(s => s.id === defaultScenarioId) || activeSimulatorState.scenarios[0];
        } else {
            activeSimulatorState.selectedScenario = activeSimulatorState.scenarios[0] || null;
        }

        activeSimulatorState.view = 'SELECTION';
        renderSimulatorModal(modalHost);
    } catch (err) {
        console.error('[Simulator open error]', err);
        erpAlert("Impossible de charger le simulateur d'entraînement : " + err.message);
    }
}

function renderSimulatorModal(container) {
    container.innerHTML = `
        <div class="crm-modal-overlay" id="cc-sim-overlay" onclick="if(event.target.id === 'cc-sim-overlay') closeSimulatorModal()">
            <div class="crm-modal-content" style="max-width:1080px; width:95%; height:90vh; display:flex; flex-direction:column; padding:0; overflow:hidden; border:1px solid var(--gold-dim); box-shadow:0 12px 40px rgba(0,0,0,0.85); background:linear-gradient(145deg, #121214 0%, #17181c 100%);">
                
                <!-- TOP HEADER -->
                <div style="padding:0.9rem 1.4rem; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; background:rgba(20,20,25,0.95);">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div style="width:36px; height:36px; border-radius:8px; background:linear-gradient(135deg, var(--gold) 0%, #d97706 100%); display:flex; align-items:center; justify-content:center; color:#000;">
                            <span class="material-icons" style="font-size:1.35rem;">psychology</span>
                        </div>
                        <div>
                            <div style="display:flex; align-items:center; gap:10px;">
                                <span class="text-h" style="font-size:1.15rem; margin:0; font-weight:700; letter-spacing:0.3px;">Simulateur Vocal d'Appels IA</span>
                                <span class="badge" style="background:rgba(56,189,248,0.15); color:#38bdf8; border:1px solid rgba(56,189,248,0.3); font-size:0.72rem; padding:2px 8px; border-radius:12px;">Mode Entraînement Guidé</span>
                            </div>
                            <div class="text-xs text-muted" style="margin-top:2px;">Entraînez-vous au micro avec télérupteur dynamique (ce que vous devez dire s'affiche en direct).</div>
                        </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:10px;">
                        ${activeSimulatorState.view === 'CALL' ? `
                            <button class="btn btn-xs btn-outline-danger" onclick="confirmEndCall()" style="border:1px solid #ef4444; color:#ef4444; background:rgba(239,68,68,0.1); padding:4px 10px; border-radius:4px; font-weight:600;">
                                <span class="material-icons" style="font-size:0.95rem; vertical-align:middle; margin-right:3px;">call_end</span> Raccrocher
                            </button>
                        ` : ''}
                        <button class="icon-btn" onclick="closeSimulatorModal()" title="Fermer"><span class="material-icons">close</span></button>
                    </div>
                </div>

                <!-- MAIN BODY -->
                <div id="cc-sim-content" style="flex:1; overflow-y:auto; display:flex; flex-direction:column;">
                    ${renderCurrentView()}
                </div>

            </div>
        </div>
    `;

    bindSimulatorEvents();
}

function renderCurrentView() {
    if (activeSimulatorState.view === 'SELECTION') {
        return renderSelectionView();
    } else if (activeSimulatorState.view === 'CALL') {
        return renderCallView();
    } else if (activeSimulatorState.view === 'DEBRIEF') {
        return renderDebriefView();
    }
    return '';
}

// ---------------------------------------------------------------------------
// VIEW 1: SCENARIO SELECTION
// ---------------------------------------------------------------------------
function renderSelectionView() {
    const scenarios = activeSimulatorState.scenarios;
    const selected = activeSimulatorState.selectedScenario;

    return `
        <div style="padding:1.5rem; display:flex; flex-direction:column; gap:1.25rem;">
            
            <div style="display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:10px;">
                <div>
                    <h3 style="margin:0; font-size:1.1rem; color:var(--text-main); font-weight:700;">Choisissez votre scénario d'entraînement</h3>
                    <p style="margin:4px 0 0; font-size:0.83rem; color:var(--text-muted);">L'IA vocale vous répondra et le téléprompteur vous indiquera exactement quoi dire pour chaque objection.</p>
                </div>
                <div style="display:flex; gap:8px;">
                    <button class="btn btn-sm btn-secondary" onclick="toggleCustomScenarioModal()" style="font-size:0.78rem; display:flex; align-items:center; gap:5px;">
                        <span class="material-icons" style="font-size:0.95rem;">add_circle_outline</span> Créer un scénario sur-mesure
                    </button>
                </div>
            </div>

            <!-- SCENARIO GRID -->
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap:14px;">
                ${scenarios.map(s => {
                    const isSel = selected && selected.id === s.id;
                    const diffColor = s.difficulty === 'hard' ? '#ef4444' : (s.difficulty === 'medium' ? '#f59e0b' : '#10b981');
                    return `
                        <div class="card scenario-card" data-scenario-id="${esc(s.id)}" onclick="selectSimulatorScenario('${esc(s.id)}')" 
                             style="cursor:pointer; border:1px solid ${isSel ? 'var(--gold)' : 'var(--border)'}; background:${isSel ? 'linear-gradient(145deg, rgba(223,165,58,0.12) 0%, rgba(20,20,25,0.95) 100%)' : 'rgba(255,255,255,0.02)'}; border-radius:10px; padding:1.1rem; transition:all 0.2s ease; display:flex; flex-direction:column; justify-content:space-between;">
                            
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                                    <div style="display:flex; align-items:center; gap:8px;">
                                        <span class="material-icons text-gold" style="font-size:1.3rem;">${esc(s.avatarIcon || 'business')}</span>
                                        <span style="font-weight:700; font-size:0.96rem; color:var(--text-main);">${esc(s.title)}</span>
                                    </div>
                                    <span style="font-size:0.7rem; font-weight:600; padding:2px 7px; border-radius:10px; border:1px solid ${diffColor}; color:${diffColor}; background:${diffColor}15;">
                                        ${esc(s.difficultyLabel || s.difficulty)}
                                    </span>
                                </div>

                                <div style="font-size:0.86rem; font-weight:600; color:var(--gold); margin-bottom:4px;">
                                    ${esc(s.company)} · <span style="color:var(--text-muted); font-size:0.8rem; font-weight:400;">${esc(s.city)}</span>
                                </div>

                                <div style="font-size:0.78rem; color:var(--text-muted); margin-bottom:8px;">
                                    <strong>Contact :</strong> ${esc(s.contactName)} (${esc(s.role)})
                                </div>

                                <div style="font-size:0.78rem; color:#cbd5e1; background:rgba(0,0,0,0.25); border-left:3px solid var(--gold-dim); padding:6px 9px; border-radius:0 6px 6px 0; margin-bottom:10px;">
                                    🎯 <strong>Objectif :</strong> ${esc(s.objective)}
                                </div>

                                <div style="font-size:0.74rem; color:var(--text-muted);">
                                    🔍 <strong>Signaux audit :</strong> ${esc(s.auditHighlights || 'Audit non spécifié')}
                                </div>
                            </div>

                            <div style="margin-top:14px; padding-top:10px; border-top:1px solid rgba(255,255,255,0.06); display:flex; justify-content:space-between; align-items:center;">
                                <span style="font-size:0.72rem; color:var(--text-muted); display:flex; align-items:center; gap:4px;">
                                    <span class="material-icons" style="font-size:0.9rem;">language</span> ${s.lang === 'en' ? 'English (US)' : 'Français (QC)'}
                                </span>
                                <div style="display:flex; align-items:center; gap:4px; font-size:0.78rem; color:${isSel ? 'var(--gold)' : 'var(--text-muted)'}; font-weight:600;">
                                    ${isSel ? '<span class="material-icons" style="font-size:1.1rem;">check_circle</span> Sélectionné' : 'Choisir'}
                                </div>
                            </div>

                        </div>
                    `;
                }).join('')}
            </div>

            <!-- SELECTED SCENARIO DETAILS & START ACTION -->
            ${selected ? `
                <div class="card" style="margin-top:8px; padding:1.25rem; background:linear-gradient(135deg, rgba(20,20,25,0.95) 0%, rgba(30,30,38,0.95) 100%); border:1px solid var(--gold-dim); border-radius:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
                    <div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span class="material-icons text-gold" style="font-size:1.3rem;">phone_in_talk</span>
                            <span style="font-weight:700; font-size:1.02rem; color:var(--text-main);">Prêt pour l'appel simulé avec ${esc(selected.contactName)} (${esc(selected.company)})</span>
                        </div>
                        <div style="font-size:0.8rem; color:var(--text-muted); margin-top:3px;">
                            Le prospect décrochera au téléphone virtuel. L'écran affichera exactement la phrase à dire dans votre micro (ou à envoyer en un clic).
                        </div>
                    </div>
                    <button class="btn btn-primary" onclick="startSimulatedCall()" style="font-weight:700; padding:10px 26px; font-size:0.94rem; display:flex; align-items:center; gap:8px; box-shadow:0 4px 15px rgba(223,165,58,0.35);">
                        <span class="material-icons" style="font-size:1.25rem;">ring_volume</span> DÉMARRER LA SIMULATION VOCALE
                    </button>
                </div>
            ` : ''}

        </div>
    `;
}

// ---------------------------------------------------------------------------
// VIEW 2: ACTIVE CALL SIMULATION (WITH PROMINENT WHAT-TO-SAY PROMPTER)
// ---------------------------------------------------------------------------
function renderCallView() {
    const s = activeSimulatorState.selectedScenario;
    const isEn = s.lang === 'en';
    const qs = activeSimulatorState.qualificationList || [];
    const curQIndex = activeSimulatorState.currentQIndex;
    const curQ = qs[curQIndex] || qs[0];

    const currentToSay = activeSimulatorState.suggestedLines?.recommended || s.openingScript || (isEn ? "Hello Bob, Benjamin from Solutions Quasar..." : "Bonjour, Benjamin de Solutions Quasar...");
    const currentStage = activeSimulatorState.suggestedLines?.stage || (activeSimulatorState.messages.length <= 1 ? "1. Accroche d'Ouverture" : "Réplique Recommandée");

    return `
        <div style="display:grid; grid-template-columns: 1fr 340px; height:100%; overflow:hidden;">
            
            <!-- LEFT COLUMN: LIVE CONVERSATION & PROMPTER & AUDIO DASHBOARD -->
            <div style="display:flex; flex-direction:column; height:100%; border-right:1px solid var(--border); overflow:hidden; background:rgba(15,15,18,0.6);">
                
                <!-- CALL HEADER BAR -->
                <div style="padding:0.75rem 1.25rem; border-bottom:1px solid var(--border); background:rgba(20,20,25,0.95); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div id="sim-status-dot" style="width:12px; height:12px; border-radius:50%; background:${activeSimulatorState.isConnected ? '#10b981' : '#f59e0b'}; box-shadow:0 0 10px ${activeSimulatorState.isConnected ? '#10b981' : '#f59e0b'};"></div>
                        <div>
                            <div style="font-weight:700; font-size:0.96rem; color:var(--text-main); display:flex; align-items:center; gap:8px;">
                                ${esc(s.company)} · <span style="color:var(--gold);">${esc(s.contactName)}</span>
                            </div>
                            <div style="font-size:0.74rem; color:var(--text-muted);">
                                ${esc(s.phone)} · ${esc(s.city)} · ${esc(s.industry)}
                            </div>
                        </div>
                    </div>

                    <div style="display:flex; align-items:center; gap:12px;">
                        <div style="display:flex; align-items:center; gap:6px; font-family:monospace; font-size:0.92rem; font-weight:700; color:var(--text-main); background:rgba(0,0,0,0.3); padding:4px 10px; border-radius:6px; border:1px solid var(--border);">
                            <span class="material-icons" style="font-size:1rem; color:${activeSimulatorState.isConnected ? '#10b981' : 'var(--text-muted)'};">timer</span>
                            <span id="sim-timer-display">00:00</span>
                        </div>
                        <button class="btn btn-xs btn-outline-danger" onclick="confirmEndCall()" style="font-weight:700; display:flex; align-items:center; gap:4px; padding:5px 12px; border-radius:6px;">
                            <span class="material-icons" style="font-size:0.95rem;">call_end</span> Raccrocher
                        </button>
                    </div>
                </div>

                <!-- LIVE TRANSCRIPTION FEED -->
                <div id="sim-transcript-feed" style="flex:1; overflow-y:auto; padding:1rem; display:flex; flex-direction:column; gap:12px;">
                    ${activeSimulatorState.isRinging ? `
                        <div style="text-align:center; padding:3rem 1rem; color:var(--text-muted); display:flex; flex-direction:column; align-items:center; gap:12px;">
                            <div class="ring-pulse-animation" style="width:60px; height:60px; border-radius:50%; background:rgba(223,165,58,0.2); display:flex; align-items:center; justify-content:center; color:var(--gold);">
                                <span class="material-icons" style="font-size:2rem;">ring_volume</span>
                            </div>
                            <div style="font-weight:600; font-size:1rem; color:var(--text-main);">Appel en cours... Sonnerie chez ${esc(s.company)}</div>
                            <div style="font-size:0.8rem;">Le prospect décroche dans quelques instants...</div>
                        </div>
                    ` : activeSimulatorState.messages.map((m, idx) => {
                        const isUser = m.role === 'user';
                        return `
                            <div style="display:flex; flex-direction:column; align-items:${isUser ? 'flex-end' : 'flex-start'};">
                                <div style="display:flex; align-items:center; gap:6px; margin-bottom:2px; font-size:0.72rem; color:var(--text-muted);">
                                    <span class="material-icons" style="font-size:0.85rem; color:${isUser ? '#38bdf8' : 'var(--gold)'};">${isUser ? 'headset_mic' : 'record_voice_over'}</span>
                                    <span>${isUser ? 'Vous (Commercial)' : esc(s.contactName)}</span>
                                    <span>· ${m.at || ''}</span>
                                </div>
                                <div style="max-width:85%; padding:0.65rem 0.95rem; border-radius:${isUser ? '12px 12px 2px 12px' : '12px 12px 12px 2px'}; background:${isUser ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.06)'}; border:1px solid ${isUser ? 'rgba(56,189,248,0.35)' : 'rgba(255,255,255,0.1)'}; color:#f8fafc; font-size:0.88rem; line-height:1.45;">
                                    ${esc(m.content)}
                                </div>
                            </div>
                        `;
                    }).join('')}

                    ${activeSimulatorState.isTranscribing ? `
                        <div style="display:flex; align-items:center; gap:8px; padding:6px 12px; border-radius:8px; background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.3); color:#38bdf8; font-size:0.8rem; width:fit-content; margin-left:auto;">
                            <div class="spinner-border text-info" style="width:14px; height:14px; border-width:2px;"></div>
                            <span>Transcription de votre voix en cours (Whisper IA)...</span>
                        </div>
                    ` : ''}
                </div>

                <!-- 🌟 HIGH-VISIBILITY GUIDED SCRIPT: "CE QUE VOUS DEVEZ DIRE MAINTENANT" -->
                <div id="sim-guided-script-card" style="margin:0 1rem 8px; padding:0.95rem 1.25rem; border-radius:10px; border:2px solid var(--gold); background:linear-gradient(135deg, rgba(223,165,58,0.18) 0%, rgba(26,26,35,0.98) 100%); box-shadow:0 4px 20px rgba(0,0,0,0.6);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; flex-wrap:wrap; gap:6px;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span class="badge" style="background:var(--gold); color:#000; font-weight:800; font-size:0.75rem; padding:3px 8px; border-radius:4px; letter-spacing:0.5px;">
                                🎯 CE QUE VOUS DEVEZ DIRE MAINTENANT
                            </span>
                            <span style="font-size:0.78rem; color:#fde047; font-weight:700;">
                                [${esc(currentStage)}]
                            </span>
                        </div>
                        <span style="font-size:0.72rem; color:var(--text-muted);">
                            Dites cette phrase au micro ou cliquez sur le bouton
                        </span>
                    </div>

                    <!-- Exact text to speak -->
                    <div id="sim-what-to-say-text" style="font-size:1.02rem; font-weight:700; color:#ffffff; line-height:1.45; margin:6px 0 10px; text-shadow:0 1px 3px rgba(0,0,0,0.8);">
                        « ${esc(currentToSay)} »
                    </div>

                    <!-- Quick Action Buttons -->
                    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                        <button class="btn btn-sm btn-primary" onclick="useSuggestedLineDirectly()" style="font-weight:700; font-size:0.82rem; display:flex; align-items:center; gap:6px; padding:6px 14px; box-shadow:0 2px 10px rgba(223,165,58,0.35);">
                            <span class="material-icons" style="font-size:1.05rem;">send</span> Envoyer / Dire cette réplique
                        </button>
                        ${activeSimulatorState.suggestedLines?.alternative ? `
                            <button class="btn btn-xs btn-secondary" onclick="useAlternativeLineDirectly()" style="font-size:0.76rem; padding:5px 10px;" title="Option alternative">
                                Option 2 : « ${esc(activeSimulatorState.suggestedLines.alternative.slice(0, 48))}... »
                            </button>
                        ` : ''}
                    </div>
                </div>

                <!-- LIVE COACH TIP BOX (Instant tactical advice) -->
                ${activeSimulatorState.coachTip ? `
                    <div style="margin:0 1rem 8px; padding:6px 12px; border-radius:6px; background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.3); display:flex; align-items:center; gap:8px;">
                        <span class="material-icons" style="font-size:1rem; color:#10b981;">lightbulb</span>
                        <span style="font-size:0.78rem; color:#a7f3d0;"><strong>Conseil Coach :</strong> ${esc(activeSimulatorState.coachTip)}</span>
                    </div>
                ` : ''}

                <!-- AUDIO CONTROLS & MIC BAR -->
                <div style="padding:0.75rem 1rem; border-top:1px solid var(--border); background:rgba(20,20,25,0.95); display:flex; flex-direction:column; gap:8px;">
                    
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        
                        <!-- Mic Status and Record Toggle -->
                        <div style="display:flex; align-items:center; gap:10px;">
                            
                            <button id="sim-record-toggle-btn" class="btn btn-sm ${activeSimulatorState.isRecording ? 'btn-danger' : 'btn-primary'}" 
                                    onclick="toggleVoiceRecording()" 
                                    style="font-weight:700; font-size:0.82rem; display:flex; align-items:center; gap:6px; padding:6px 14px; border-radius:20px; transition:all 0.2s;">
                                <span class="material-icons" style="font-size:1.1rem; ${activeSimulatorState.isRecording ? 'animation:pulse 1s infinite;' : ''}">
                                    ${activeSimulatorState.isRecording ? 'stop_circle' : 'mic'}
                                </span>
                                <span id="sim-record-btn-text">
                                    ${activeSimulatorState.isRecording ? 'Arrêter de parler (Envoyer)' : 'Parler au micro'}
                                </span>
                            </button>

                            <div id="sim-mic-status-pill" style="display:flex; align-items:center; gap:6px; padding:4px 10px; border-radius:20px; font-size:0.76rem; font-weight:600; background:${activeSimulatorState.isRecording ? 'rgba(239,68,68,0.15)' : 'rgba(16,185,129,0.15)'}; border:1px solid ${activeSimulatorState.isRecording ? '#ef4444' : '#10b981'}; color:${activeSimulatorState.isRecording ? '#fca5a5' : '#86efac'};">
                                <span class="material-icons" style="font-size:0.9rem;">${activeSimulatorState.isMuted ? 'mic_off' : 'hearing'}</span>
                                <span id="sim-mic-text">${activeSimulatorState.isMuted ? 'Micro coupé' : (activeSimulatorState.isRecording ? 'Enregistrement de votre voix...' : 'Micro prêt')}</span>
                            </div>

                            ${activeSimulatorState.isAiSpeaking ? `
                                <div style="display:flex; align-items:center; gap:6px; font-size:0.78rem; color:var(--gold);">
                                    <span class="material-icons" style="font-size:1rem; animation:pulse 1s infinite;">volume_up</span>
                                    <span>L'interlocuteur parle...</span>
                                </div>
                            ` : ''}
                        </div>

                        <!-- Repeat Voice & Mute Buttons -->
                        <div style="display:flex; gap:6px;">
                            <button class="btn btn-xs btn-secondary" onclick="repeatLastAiAudio()" title="Réécouter ce que vient de dire le prospect" style="font-size:0.75rem; display:flex; align-items:center; gap:4px;">
                                <span class="material-icons" style="font-size:0.9rem;">replay</span> Répéter audio
                            </button>
                            <button class="btn btn-xs btn-secondary" onclick="toggleSimMicMute()" style="font-size:0.75rem; display:flex; align-items:center; gap:4px;">
                                <span class="material-icons" style="font-size:0.9rem;">${activeSimulatorState.isMuted ? 'mic' : 'mic_off'}</span>
                                ${activeSimulatorState.isMuted ? 'Activer micro' : 'Couper micro'}
                            </button>
                        </div>

                    </div>

                    <!-- Manual text fallback input -->
                    <div style="display:flex; gap:6px;">
                        <input type="text" id="sim-manual-input" placeholder="Ou tapez votre réponse personnalisée puis Entrée..." 
                               class="form-input" style="flex:1; font-size:0.82rem; padding:6px 10px; border-radius:6px;"
                               onkeydown="if(event.key === 'Enter') sendManualUserMessage()">
                        <button class="btn btn-primary btn-sm" onclick="sendManualUserMessage()" style="padding:6px 14px;">
                            <span class="material-icons" style="font-size:1rem;">send</span>
                        </button>
                    </div>

                </div>

            </div>

            <!-- RIGHT COLUMN: TELEPROMPTER SUBTITLE QUESTIONS & SCORECARD PROGRESS -->
            <div style="display:flex; flex-direction:column; height:100%; overflow-y:auto; background:rgba(18,18,22,0.9); padding:1rem; gap:14px;">
                
                <!-- TELEPROMPTER SUBTITLES (QUESTIONS ONE BY ONE) -->
                <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span style="font-size:0.75rem; font-weight:700; color:var(--gold); text-transform:uppercase; letter-spacing:0.5px;">Télérupteur Questions (${curQIndex + 1}/${qs.length})</span>
                    </div>

                    <div class="card" style="padding:0.9rem 1rem; border-radius:8px; border:1px solid var(--gold-dim); background:rgba(0,0,0,0.4); margin-bottom:8px;">
                        <div style="font-size:0.9rem; font-weight:700; color:#f8fafc; line-height:1.45; min-height:44px;">
                            ${esc(isEn ? (curQ.en || curQ.fr) : (curQ.fr || curQ.en))}
                        </div>
                    </div>

                    <!-- Teleprompter Navigation Buttons -->
                    <div style="display:flex; gap:6px;">
                        <button class="btn btn-xs btn-secondary" onclick="prevSimQuestion()" style="font-size:0.74rem;">◀ Précédent</button>
                        <button class="btn btn-xs btn-primary" onclick="markSimQuestionAnswered()" style="flex:1; font-size:0.74rem; font-weight:700; display:flex; align-items:center; justify-content:center; gap:4px;">
                            <span class="material-icons" style="font-size:0.85rem;">check</span> Validé (Espace)
                        </button>
                        <button class="btn btn-xs btn-secondary" onclick="nextSimQuestion()" style="font-size:0.74rem;">Passer ▶</button>
                    </div>
                </div>

                <!-- ALL QUESTIONS CHECKLIST -->
                <div style="flex:1; border-top:1px solid rgba(255,255,255,0.08); padding-top:12px;">
                    <div style="font-size:0.75rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; margin-bottom:8px;">
                        Questions Clés à Couvrir
                    </div>
                    <div style="display:flex; flex-direction:column; gap:6px;">
                        ${qs.map((q, idx) => {
                            const isDone = !!activeSimulatorState.checkedQuestions[q.id];
                            const isCur = idx === curQIndex;
                            const text = isEn ? (q.en || q.fr) : (q.fr || q.en);
                            return `
                                <div onclick="goToSimQuestion(${idx})" 
                                     style="cursor:pointer; display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:6px; font-size:0.78rem; transition:all 0.15s ease; border:1px solid ${isCur ? 'var(--gold)' : (isDone ? 'rgba(16,185,129,0.3)' : 'transparent')}; background:${isCur ? 'rgba(223,165,58,0.1)' : (isDone ? 'rgba(16,185,129,0.06)' : 'transparent')}; color:${isDone ? '#86efac' : (isCur ? 'var(--gold)' : 'var(--text-muted)')};">
                                    <span class="material-icons" style="font-size:0.95rem; color:${isDone ? '#10b981' : (isCur ? 'var(--gold)' : 'var(--text-muted)')};">
                                        ${isDone ? 'check_circle' : 'radio_button_unchecked'}
                                    </span>
                                    <span style="flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(text)}</span>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- PROSPECT AUDIT CHEAT SHEET -->
                <div style="border-top:1px solid rgba(255,255,255,0.08); padding-top:12px;">
                    <div style="font-size:0.75rem; font-weight:700; color:var(--gold); text-transform:uppercase; margin-bottom:6px;">
                        Fiche Diagnostic IA
                    </div>
                    <div style="font-size:0.75rem; color:var(--text-muted); line-height:1.4; background:rgba(0,0,0,0.3); padding:8px; border-radius:6px; border:1px solid var(--border);">
                        <div>• <strong>Site web :</strong> ${esc(s.website)}</div>
                        <div>• <strong>Problème :</strong> ${esc(s.auditHighlights)}</div>
                        <div>• <strong>Angle recommandé :</strong> Démo visuelle prête sans engagement et agent IA 24/7.</div>
                    </div>
                </div>

            </div>

        </div>
    `;
}

// ---------------------------------------------------------------------------
// VIEW 3: POST-CALL DEBRIEF & SCORECARD
// ---------------------------------------------------------------------------
function renderDebriefView() {
    const s = activeSimulatorState.selectedScenario;
    const d = activeSimulatorState.debriefData || {};
    const score = d.overallScore || 75;
    const grade = d.grade || 'B';
    const scoreColor = score >= 80 ? '#10b981' : (score >= 60 ? 'var(--gold)' : '#ef4444');

    return `
        <div style="padding:1.5rem; display:flex; flex-direction:column; gap:1.25rem; max-width:850px; margin:0 auto; width:100%;">
            
            <!-- HEADER SCORECARD BANNER -->
            <div class="card" style="padding:1.5rem; border-radius:12px; border:1px solid var(--gold-dim); background:linear-gradient(135deg, rgba(223,165,58,0.12) 0%, rgba(20,20,25,0.98) 100%); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:20px;">
                <div>
                    <div style="font-size:0.8rem; font-weight:700; color:var(--gold); text-transform:uppercase; letter-spacing:0.5px;">Bilan de performance d'appel</div>
                    <h2 style="margin:4px 0 0; font-size:1.35rem; color:var(--text-main); font-weight:700;">Simulation : ${esc(s.contactName)} (${esc(s.company)})</h2>
                    <div style="font-size:0.82rem; color:var(--text-muted); margin-top:4px;">
                        Scénario : ${esc(s.title)} · Durée : ${formatDuration(Math.max(15, activeSimulatorState.messages.length * 15))}
                    </div>
                </div>

                <div style="display:flex; align-items:center; gap:16px;">
                    <div style="text-align:right;">
                        <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase; font-weight:600;">Note Globale</div>
                        <div style="font-size:2rem; font-weight:800; color:${scoreColor}; line-height:1;">${score}<span style="font-size:1rem; color:var(--text-muted);">/100</span></div>
                    </div>
                    <div style="width:50px; height:50px; border-radius:10px; background:${scoreColor}20; border:2px solid ${scoreColor}; display:flex; align-items:center; justify-content:center; font-size:1.4rem; font-weight:800; color:${scoreColor};">
                        ${grade}
                    </div>
                </div>
            </div>

            <!-- SCORE BREAKDOWN BARS -->
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:12px;">
                <div class="card" style="padding:0.9rem; text-align:center; border:1px solid var(--border);">
                    <div style="font-size:0.74rem; color:var(--text-muted); margin-bottom:4px;">Accroche & Énergie</div>
                    <div style="font-size:1.15rem; font-weight:700; color:var(--text-main);">${d.hookScore || 15}/20</div>
                </div>
                <div class="card" style="padding:0.9rem; text-align:center; border:1px solid var(--border);">
                    <div style="font-size:0.74rem; color:var(--text-muted); margin-bottom:4px;">Gestion des Objections</div>
                    <div style="font-size:1.15rem; font-weight:700; color:var(--text-main);">${d.objectionScore || 22}/30</div>
                </div>
                <div class="card" style="padding:0.9rem; text-align:center; border:1px solid var(--border);">
                    <div style="font-size:0.74rem; color:var(--text-muted); margin-bottom:4px;">Qualification & Écoute</div>
                    <div style="font-size:1.15rem; font-weight:700; color:var(--text-main);">${d.qualificationScore || 20}/30</div>
                </div>
                <div class="card" style="padding:0.9rem; text-align:center; border:1px solid var(--border);">
                    <div style="font-size:0.74rem; color:var(--text-muted); margin-bottom:4px;">Closing & Prochaine Étape</div>
                    <div style="font-size:1.15rem; font-weight:700; color:var(--text-main);">${d.closingScore || 14}/20</div>
                </div>
            </div>

            <!-- STRENGTHS & IMPROVEMENTS -->
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:14px;">
                <div class="card" style="padding:1.1rem; border:1px solid rgba(16,185,129,0.3); background:rgba(16,185,129,0.04); border-radius:10px;">
                    <div style="display:flex; align-items:center; gap:6px; font-weight:700; font-size:0.92rem; color:#10b981; margin-bottom:8px;">
                        <span class="material-icons" style="font-size:1.1rem;">check_circle</span> Points Forts
                    </div>
                    <ul style="margin:0; padding-left:1.2rem; font-size:0.83rem; color:#e2e8f0; line-height:1.5;">
                        ${(d.strengths || ['Bonne accroche', 'Écoute active']).map(s => `<li>${esc(s)}</li>`).join('')}
                    </ul>
                </div>

                <div class="card" style="padding:1.1rem; border:1px solid rgba(245,158,11,0.3); background:rgba(245,158,11,0.04); border-radius:10px;">
                    <div style="display:flex; align-items:center; gap:6px; font-weight:700; font-size:0.92rem; color:#f59e0b; margin-bottom:8px;">
                        <span class="material-icons" style="font-size:1.1rem;">trending_up</span> Axes d'Amélioration
                    </div>
                    <ul style="margin:0; padding-left:1.2rem; font-size:0.83rem; color:#e2e8f0; line-height:1.5;">
                        ${(d.improvements || ['Poser plus de questions ouvertes', 'Proposer une heure précise pour la démo']).map(s => `<li>${esc(s)}</li>`).join('')}
                    </ul>
                </div>
            </div>

            <!-- GOLDEN ADVICE -->
            ${d.goldenAdvice ? `
                <div style="padding:1rem 1.25rem; border-radius:8px; border:1px solid var(--gold); background:rgba(223,165,58,0.1); display:flex; align-items:center; gap:12px;">
                    <span class="material-icons text-gold" style="font-size:1.5rem;">auto_awesome</span>
                    <div>
                        <div style="font-size:0.75rem; font-weight:700; color:var(--gold); text-transform:uppercase;">Le Conseil Maître du Coach IA</div>
                        <div style="font-size:0.88rem; color:#f8fafc; margin-top:2px; font-weight:500;">${esc(d.goldenAdvice)}</div>
                    </div>
                </div>
            ` : ''}

            <!-- ACTIONS -->
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
                <button class="btn btn-secondary" onclick="returnToScenarioSelection()" style="display:flex; align-items:center; gap:6px;">
                    <span class="material-icons" style="font-size:1rem;">arrow_back</span> Changer de scénario
                </button>
                <button class="btn btn-primary" onclick="startSimulatedCall()" style="font-weight:700; display:flex; align-items:center; gap:6px; padding:8px 20px;">
                    <span class="material-icons" style="font-size:1.1rem;">replay</span> Recommencer ce scénario
                </button>
            </div>

        </div>
    `;
}

// ---------------------------------------------------------------------------
// CALL LIFECYCLE & AUDIO RECORDING / WHISPER
// ---------------------------------------------------------------------------

window.selectSimulatorScenario = (id) => {
    activeSimulatorState.selectedScenario = activeSimulatorState.scenarios.find(s => s.id === id) || null;
    const content = document.getElementById('cc-sim-content');
    if (content) content.innerHTML = renderCurrentView();
};

window.startSimulatedCall = async () => {
    const s = activeSimulatorState.selectedScenario;
    if (!s) return;

    activeSimulatorState.view = 'CALL';
    activeSimulatorState.isRinging = true;
    activeSimulatorState.isConnected = false;
    activeSimulatorState.messages = [];
    activeSimulatorState.currentQIndex = 0;
    activeSimulatorState.checkedQuestions = {};
    activeSimulatorState.coachTip = null;
    activeSimulatorState.debriefData = null;
    activeSimulatorState.isRecording = false;
    activeSimulatorState.isTranscribing = false;

    // Set initial prompt: what to say as soon as prospect answers
    activeSimulatorState.suggestedLines = {
        recommended: s.openingScript || (s.lang === 'en' ? "Hi, Benjamin from Solutions Quasar..." : "Bonjour, Benjamin de Solutions Quasar..."),
        alternative: s.lang === 'en' ? "I noticed your emergency call button is broken on mobile, hoping to grab 20 seconds?" : "J'ai remarqué un point important sur vos appels d'urgence manqués le soir, je vous vole 20 secondes ?",
        stage: "1. Accroche d'Ouverture"
    };

    const content = document.getElementById('cc-sim-content');
    if (content) content.innerHTML = renderCurrentView();

    // Request microphone access ahead of time so browser asks permission immediately
    initMicrophoneStream();

    // Start timer display
    let elapsedSec = 0;
    if (activeSimulatorState.timerInterval) clearInterval(activeSimulatorState.timerInterval);

    // Simulate 2 rings (approx 2.4s) then pickup
    setTimeout(async () => {
        activeSimulatorState.isRinging = false;
        activeSimulatorState.isConnected = true;
        activeSimulatorState.callStartTime = Date.now();

        activeSimulatorState.timerInterval = setInterval(() => {
            elapsedSec++;
            const timerEl = document.getElementById('sim-timer-display');
            if (timerEl) {
                const m = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
                const sec = String(elapsedSec % 60).padStart(2, '0');
                timerEl.textContent = `${m}:${sec}`;
            }
        }, 1000);

        // Add prospect's first opening message
        const firstMsg = s.firstMessage || (s.lang === 'en' ? `Hello, ${s.contactName} here. What can I do for you?` : `Oui allô, ${s.contactName} ${s.company}, je vous écoute.`);
        activeSimulatorState.messages.push({
            role: 'assistant',
            content: firstMsg,
            at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });

        if (content) content.innerHTML = renderCurrentView();
        scrollTranscriptToBottom();

        // Speak the prospect's opening message
        await playAiAudioResponse(firstMsg, s.voice, s.lang);

        // Auto start recording user's turn
        startVoiceRecording();

    }, 2400);
};

async function initMicrophoneStream() {
    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            console.warn('[Microphone] getUserMedia non supporté.');
            return null;
        }
        if (activeSimulatorState.micStream) return activeSimulatorState.micStream;

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        activeSimulatorState.micStream = stream;
        return stream;
    } catch (e) {
        console.warn('[Microphone access permission error]', e.message);
        return null;
    }
}

window.toggleVoiceRecording = () => {
    if (activeSimulatorState.isRecording) {
        stopVoiceRecordingAndTranscribe();
    } else {
        startVoiceRecording();
    }
};

async function startVoiceRecording() {
    if (activeSimulatorState.isMuted || !activeSimulatorState.isConnected || activeSimulatorState.isAiSpeaking) return;

    try {
        const stream = await initMicrophoneStream();
        if (!stream) {
            console.warn('[Record] Microphone non disponible, écriture manuelle ou 1-clic possible.');
            return;
        }

        activeSimulatorState.audioChunks = [];
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : 'audio/webm');
        const recorder = new MediaRecorder(stream, { mimeType });

        recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
                activeSimulatorState.audioChunks.push(e.data);
            }
        };

        recorder.onstop = async () => {
            activeSimulatorState.isRecording = false;
            updateRecordingUI();
            if (activeSimulatorState.audioChunks.length > 0) {
                const audioBlob = new Blob(activeSimulatorState.audioChunks, { type: mimeType });
                await sendAudioForWhisperTranscription(audioBlob, mimeType);
            }
        };

        recorder.start(250); // collect chunks every 250ms
        activeSimulatorState.mediaRecorder = recorder;
        activeSimulatorState.isRecording = true;
        updateRecordingUI();

    } catch (err) {
        console.warn('[startVoiceRecording error]', err);
    }
}

function stopVoiceRecordingAndTranscribe() {
    if (activeSimulatorState.mediaRecorder && activeSimulatorState.mediaRecorder.state !== 'inactive') {
        try {
            activeSimulatorState.mediaRecorder.stop();
        } catch (_) { }
    }
    activeSimulatorState.isRecording = false;
    updateRecordingUI();
}

async function sendAudioForWhisperTranscription(blob, mimeType) {
    if (!activeSimulatorState.isConnected) return;
    
    activeSimulatorState.isTranscribing = true;
    const content = document.getElementById('cc-sim-content');
    if (content) content.innerHTML = renderCurrentView();
    scrollTranscriptToBottom();

    try {
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        reader.onloadend = async () => {
            const base64Audio = reader.result.split(',')[1];
            const s = activeSimulatorState.selectedScenario;

            const res = await api('/simulator/transcribe', {
                method: 'POST',
                body: JSON.stringify({
                    audioBase64: base64Audio,
                    mimeType: blob.type || mimeType || 'audio/webm',
                    lang: s.lang
                })
            });

            activeSimulatorState.isTranscribing = false;
            const text = res.text?.trim();
            if (text && text.length > 1) {
                await processUserTurn(text);
            } else {
                if (content) content.innerHTML = renderCurrentView();
            }
        };
    } catch (e) {
        console.error('[Whisper error]', e);
        activeSimulatorState.isTranscribing = false;
        if (content) content.innerHTML = renderCurrentView();
    }
}

function updateRecordingUI() {
    const btn = document.getElementById('sim-record-toggle-btn');
    const btnText = document.getElementById('sim-record-btn-text');
    const pill = document.getElementById('sim-mic-status-pill');
    const textEl = document.getElementById('sim-mic-text');

    if (btn && btnText) {
        if (activeSimulatorState.isRecording) {
            btn.className = 'btn btn-sm btn-danger';
            btn.style.boxShadow = '0 0 12px rgba(239,68,68,0.5)';
            btnText.textContent = 'Arrêter de parler (Envoyer)';
        } else {
            btn.className = 'btn btn-sm btn-primary';
            btn.style.boxShadow = 'none';
            btnText.textContent = 'Parler au micro';
        }
    }

    if (pill && textEl) {
        if (activeSimulatorState.isMuted) {
            pill.style.background = 'rgba(100,116,139,0.2)';
            pill.style.borderColor = '#64748b';
            pill.style.color = '#94a3b8';
            textEl.textContent = 'Micro coupé';
        } else if (activeSimulatorState.isRecording) {
            pill.style.background = 'rgba(239,68,68,0.15)';
            pill.style.borderColor = '#ef4444';
            pill.style.color = '#fca5a5';
            textEl.textContent = 'Enregistrement de votre voix...';
        } else if (activeSimulatorState.isAiSpeaking) {
            pill.style.background = 'rgba(223,165,58,0.15)';
            pill.style.borderColor = 'var(--gold)';
            pill.style.color = 'var(--gold)';
            textEl.textContent = "L'IA répond...";
        } else {
            pill.style.background = 'rgba(16,185,129,0.15)';
            pill.style.borderColor = '#10b981';
            pill.style.color = '#86efac';
            textEl.textContent = 'Micro prêt';
        }
    }
}

// ---------------------------------------------------------------------------
// 1-CLICK REPLY EXECUTION & USER TURN PROCESSING
// ---------------------------------------------------------------------------

window.useSuggestedLineDirectly = async () => {
    const text = activeSimulatorState.suggestedLines?.recommended || activeSimulatorState.selectedScenario?.openingScript;
    if (text) {
        if (activeSimulatorState.isRecording) stopVoiceRecordingAndTranscribe();
        await processUserTurn(text);
    }
};

window.useAlternativeLineDirectly = async () => {
    const text = activeSimulatorState.suggestedLines?.alternative;
    if (text) {
        if (activeSimulatorState.isRecording) stopVoiceRecordingAndTranscribe();
        await processUserTurn(text);
    }
};

window.sendManualUserMessage = async () => {
    const input = document.getElementById('sim-manual-input');
    if (!input) return;
    const val = input.value.trim();
    if (!val) return;
    input.value = '';
    if (activeSimulatorState.isRecording) stopVoiceRecordingAndTranscribe();
    await processUserTurn(val);
};

async function processUserTurn(userText) {
    if (!activeSimulatorState.isConnected || !userText) return;

    // Add user message to conversation
    const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    activeSimulatorState.messages.push({ role: 'user', content: userText, at });

    // Re-render feed
    const content = document.getElementById('cc-sim-content');
    if (content) content.innerHTML = renderCurrentView();
    scrollTranscriptToBottom();

    // Call backend simulator chat
    try {
        const s = activeSimulatorState.selectedScenario;
        const res = await api('/simulator/chat', {
            method: 'POST',
            body: JSON.stringify({
                scenarioId: s.id,
                customScenario: /^(custom|lead)_/.test(s.id) ? s : null,
                messages: activeSimulatorState.messages,
                userMessage: userText,
                qualificationQuestions: activeSimulatorState.qualificationList
            })
        });

        if (res.matchedQuestionId) {
            activeSimulatorState.checkedQuestions[res.matchedQuestionId] = true;
        }

        if (res.coachTip) {
            activeSimulatorState.coachTip = res.coachTip;
        }

        if (res.suggestedLines) {
            activeSimulatorState.suggestedLines = res.suggestedLines;
        }

        const reply = res.reply || "...";
        activeSimulatorState.messages.push({
            role: 'assistant',
            content: reply,
            at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });

        if (content) content.innerHTML = renderCurrentView();
        scrollTranscriptToBottom();

        // Speak the reply
        await playAiAudioResponse(reply, s.voice, s.lang);

        // Resume mic recording for user's turn
        startVoiceRecording();

    } catch (err) {
        console.error('[Simulator chat turn error]', err);
    }
}

async function playAiAudioResponse(text, voice = 'onyx', lang = 'fr') {
    activeSimulatorState.isAiSpeaking = true;
    activeSimulatorState.lastAiReply = text;
    updateRecordingUI();

    try {
        const token = await (window.auth?.currentUser ? window.auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
        const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
        
        const res = await fetch(`${API_BASE}/api/coldcall/simulator/speak`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ text, voice, lang })
        });

        if (res.ok) {
            const blob = await res.blob();
            const audioUrl = URL.createObjectURL(blob);
            const audio = new Audio(audioUrl);
            activeSimulatorState.currentAudio = audio;

            await new Promise((resolve) => {
                audio.onended = () => resolve();
                audio.onerror = () => resolve();
                audio.play().catch(() => resolve());
            });
        } else {
            await speakWithBrowserSynthesis(text, lang);
        }
    } catch (e) {
        console.warn('[Simulator audio fallback]', e.message);
        await speakWithBrowserSynthesis(text, lang);
    } finally {
        activeSimulatorState.isAiSpeaking = false;
        updateRecordingUI();
    }
}

function speakWithBrowserSynthesis(text, lang = 'fr') {
    return new Promise((resolve) => {
        if (!window.speechSynthesis) return resolve();
        window.speechSynthesis.cancel();

        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang === 'en' ? 'en-US' : 'fr-CA';
        utter.rate = 1.05;
        utter.pitch = 0.95;

        const voices = window.speechSynthesis.getVoices();
        const matchingVoice = voices.find(v => v.lang.startsWith(lang === 'en' ? 'en' : 'fr'));
        if (matchingVoice) utter.voice = matchingVoice;

        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
    });
}

window.repeatLastAiAudio = async () => {
    if (!activeSimulatorState.lastAiReply) return;
    const s = activeSimulatorState.selectedScenario;
    await playAiAudioResponse(activeSimulatorState.lastAiReply, s.voice, s.lang);
};

window.toggleSimMicMute = () => {
    activeSimulatorState.isMuted = !activeSimulatorState.isMuted;
    if (activeSimulatorState.isMuted && activeSimulatorState.isRecording) {
        stopVoiceRecordingAndTranscribe();
    }
    updateRecordingUI();
};

function scrollTranscriptToBottom() {
    const feed = document.getElementById('sim-transcript-feed');
    if (feed) {
        setTimeout(() => { feed.scrollTop = feed.scrollHeight; }, 30);
    }
}

// ---------------------------------------------------------------------------
// TELEPROMPTER QUESTION NAVIGATION
// ---------------------------------------------------------------------------
window.prevSimQuestion = () => {
    if (activeSimulatorState.currentQIndex > 0) {
        activeSimulatorState.currentQIndex--;
        const content = document.getElementById('cc-sim-content');
        if (content) content.innerHTML = renderCurrentView();
    }
};

window.nextSimQuestion = () => {
    const qs = activeSimulatorState.qualificationList || [];
    if (activeSimulatorState.currentQIndex < qs.length - 1) {
        activeSimulatorState.currentQIndex++;
    } else {
        activeSimulatorState.currentQIndex = 0;
    }
    const content = document.getElementById('cc-sim-content');
    if (content) content.innerHTML = renderCurrentView();
};

window.markSimQuestionAnswered = () => {
    const qs = activeSimulatorState.qualificationList || [];
    const cur = qs[activeSimulatorState.currentQIndex];
    if (cur) {
        activeSimulatorState.checkedQuestions[cur.id] = true;
    }
    window.nextSimQuestion();
};

window.goToSimQuestion = (idx) => {
    activeSimulatorState.currentQIndex = idx;
    const content = document.getElementById('cc-sim-content');
    if (content) content.innerHTML = renderCurrentView();
};

// ---------------------------------------------------------------------------
// END CALL & DEBRIEF GENERATION
// ---------------------------------------------------------------------------
window.confirmEndCall = async () => {
    const confirmed = await erpConfirm("Voulez-vous terminer l'appel simulé et générer votre bilan de performance ?", "Terminer l'appel");
    if (!confirmed) return;

    endSimulatedCall();
};

async function endSimulatedCall() {
    if (activeSimulatorState.timerInterval) {
        clearInterval(activeSimulatorState.timerInterval);
        activeSimulatorState.timerInterval = null;
    }

    if (activeSimulatorState.isRecording) {
        try { activeSimulatorState.mediaRecorder?.stop(); } catch (_) { }
    }

    if (activeSimulatorState.currentAudio) {
        try { activeSimulatorState.currentAudio.pause(); } catch (_) { }
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();

    activeSimulatorState.isConnected = false;

    const content = document.getElementById('cc-sim-content');
    if (content) {
        content.innerHTML = `
            <div style="text-align:center; padding:4rem 1rem; color:var(--text-muted); display:flex; flex-direction:column; align-items:center; gap:16px;">
                <div class="spinner-border text-gold" style="width:48px; height:48px; border-width:3px;"></div>
                <div style="font-weight:700; font-size:1.15rem; color:var(--text-main);">Analyse de votre appel par l'IA en cours...</div>
                <div style="font-size:0.84rem; max-width:400px;">Évaluation de votre accroche, maîtrise des objections, questions de qualification et note globale /100.</div>
            </div>
        `;
    }

    try {
        const s = activeSimulatorState.selectedScenario;
        const res = await api('/simulator/debrief', {
            method: 'POST',
            body: JSON.stringify({
                scenarioId: s.id,
                transcript: activeSimulatorState.messages,
                qualificationStats: activeSimulatorState.checkedQuestions
            })
        });

        activeSimulatorState.debriefData = res.debrief || {};
        activeSimulatorState.view = 'DEBRIEF';
        if (content) content.innerHTML = renderCurrentView();
    } catch (err) {
        console.warn('[Debrief API fallback]', err);
        const answeredCount = Object.keys(activeSimulatorState.checkedQuestions || {}).length;
        const totalMsgs = activeSimulatorState.messages.length;
        const baseScore = Math.min(95, Math.max(50, 60 + answeredCount * 4 + Math.min(20, totalMsgs * 2)));
        
        activeSimulatorState.debriefData = {
            overallScore: baseScore,
            grade: baseScore >= 85 ? 'A' : (baseScore >= 70 ? 'B' : 'C'),
            hookScore: Math.round(baseScore * 0.2),
            objectionScore: Math.round(baseScore * 0.3),
            qualificationScore: Math.min(30, answeredCount * 4 + 10),
            closingScore: Math.round(baseScore * 0.2),
            strengths: ["Bonne écoute globale", "Accroche claire et respect du temps du prospect"],
            improvements: ["Creuser davantage sur les appels perdus le soir", "Proposer une heure précise pour la démonstration"],
            goldenAdvice: "Validez toujours l'objection du prospect avant de rebondir vers la démo de son site."
        };
        activeSimulatorState.view = 'DEBRIEF';
        if (content) content.innerHTML = renderCurrentView();
    }
}

window.returnToScenarioSelection = () => {
    activeSimulatorState.view = 'SELECTION';
    const content = document.getElementById('cc-sim-content');
    if (content) content.innerHTML = renderCurrentView();
};

window.closeSimulatorModal = () => {
    if (activeSimulatorState.isConnected) {
        erpConfirm("Un appel est en cours. Voulez-vous vraiment quitter ?", "Quitter la simulation").then(yes => {
            if (yes) {
                cleanupSimulatorSession();
                const container = document.getElementById('cc-modal-container');
                if (container) container.innerHTML = '';
            }
        });
        return;
    }

    cleanupSimulatorSession();
    const container = document.getElementById('cc-modal-container');
    if (container) container.innerHTML = '';
};

function cleanupSimulatorSession() {
    if (activeSimulatorState.timerInterval) clearInterval(activeSimulatorState.timerInterval);
    if (activeSimulatorState.mediaRecorder && activeSimulatorState.mediaRecorder.state !== 'inactive') {
        try { activeSimulatorState.mediaRecorder.stop(); } catch (_) { }
    }
    if (activeSimulatorState.micStream) {
        activeSimulatorState.micStream.getTracks().forEach(t => t.stop());
        activeSimulatorState.micStream = null;
    }
    if (activeSimulatorState.currentAudio) {
        try { activeSimulatorState.currentAudio.pause(); } catch (_) { }
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
}

function formatDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s < 10 ? '0' : ''}${s}s`;
}

// ---------------------------------------------------------------------------
// CUSTOM SCENARIO CREATION
// ---------------------------------------------------------------------------
window.toggleCustomScenarioModal = () => {
    const modalHost = document.getElementById('cc-modal-container');
    if (!modalHost) return;

    const overlay = document.createElement('div');
    overlay.className = 'crm-modal-overlay';
    overlay.id = 'cc-custom-sc-overlay';
    overlay.style.zIndex = '10005';
    overlay.innerHTML = `
        <div class="crm-modal-content" style="max-width:540px; width:92%; padding:1.25rem; border:1px solid var(--gold-dim); background:#18191f; border-radius:10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                <div style="font-weight:700; font-size:1.05rem; color:var(--text-main); display:flex; align-items:center; gap:8px;">
                    <span class="material-icons text-gold">add_business</span> Créer une entreprise fictive
                </div>
                <button class="icon-btn" onclick="document.getElementById('cc-custom-sc-overlay').remove()"><span class="material-icons">close</span></button>
            </div>
            
            <div style="display:flex; flex-direction:column; gap:10px; font-size:0.83rem;">
                <div>
                    <label style="color:var(--text-muted); font-size:0.75rem; font-weight:600;">Nom de l'entreprise :</label>
                    <input type="text" id="custom-sc-company" class="form-input" placeholder="ex: Toiture Express Laval" style="width:100%; margin-top:2px;">
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                    <div>
                        <label style="color:var(--text-muted); font-size:0.75rem; font-weight:600;">Contact :</label>
                        <input type="text" id="custom-sc-contact" class="form-input" placeholder="ex: Patrick Tremblay" style="width:100%; margin-top:2px;">
                    </div>
                    <div>
                        <label style="color:var(--text-muted); font-size:0.75rem; font-weight:600;">Secteur :</label>
                        <input type="text" id="custom-sc-industry" class="form-input" placeholder="ex: Électricien commercial" style="width:100%; margin-top:2px;">
                    </div>
                </div>
                <div>
                    <label style="color:var(--text-muted); font-size:0.75rem; font-weight:600;">Niveau de difficulté :</label>
                    <select id="custom-sc-diff" class="form-input" style="width:100%; margin-top:2px; background:var(--bg-dark);">
                        <option value="easy">Facile (Écoute et ouvert)</option>
                        <option value="medium" selected>Intermédiaire (Objections classiques)</option>
                        <option value="hard">Difficile (Froid, sceptique, pressé)</option>
                    </select>
                </div>
                <div>
                    <label style="color:var(--text-muted); font-size:0.75rem; font-weight:600;">Objection principale du prospect :</label>
                    <textarea id="custom-sc-obj" class="form-input" rows="2" placeholder="ex: J'ai déjà quelqu'un qui gère mon site et j'ai pas le temps." style="width:100%; margin-top:2px;"></textarea>
                </div>
            </div>

            <div style="margin-top:16px; display:flex; justify-content:flex-end; gap:8px;">
                <button class="btn btn-secondary btn-sm" onclick="document.getElementById('cc-custom-sc-overlay').remove()">Annuler</button>
                <button class="btn btn-primary btn-sm" onclick="saveCustomScenario()" style="font-weight:700;">Ajouter et Choisir</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
};

window.saveCustomScenario = () => {
    const company = document.getElementById('custom-sc-company')?.value?.trim() || 'Entreprise Fictive';
    const contact = document.getElementById('custom-sc-contact')?.value?.trim() || 'Propriétaire';
    const industry = document.getElementById('custom-sc-industry')?.value?.trim() || 'Services';
    const diff = document.getElementById('custom-sc-diff')?.value || 'medium';
    const obj = document.getElementById('custom-sc-obj')?.value?.trim() || "Je n'ai pas le temps pour ça.";

    const newScenario = {
        id: 'custom_' + Date.now(),
        title: `Sur-mesure : ${company}`,
        company,
        contactName: contact,
        role: 'Propriétaire',
        industry,
        phone: '(514) 555-0199',
        city: 'Montréal, QC',
        website: 'www.demo-fictive.ca',
        difficulty: diff,
        difficultyLabel: diff === 'hard' ? 'Difficile' : (diff === 'medium' ? 'Intermédiaire' : 'Facile'),
        lang: 'fr',
        voice: 'onyx',
        avatarIcon: 'store',
        objective: 'Surmonter son objection principale et fixer une démo de 10 min.',
        openingScript: `Bonjour ${contact}, Benjamin de Solutions Quasar. Je vous vole 20 secondes juste pour voir si c'est pertinent ou non ?`,
        firstMessage: `Oui allô, ${contact} ${company}, qu'est-ce que vous voulez ?`,
        personaPrompt: `Tu es ${contact}, propriétaire de "${company}" (${industry}). Ton objection majeure : "${obj}". Reste réaliste, phrases courtes.`
    };

    activeSimulatorState.scenarios.unshift(newScenario);
    activeSimulatorState.selectedScenario = newScenario;

    document.getElementById('cc-custom-sc-overlay')?.remove();
    const content = document.getElementById('cc-sim-content');
    if (content) content.innerHTML = renderCurrentView();
};

function bindSimulatorEvents() {
    window.addEventListener('keydown', (e) => {
        if (activeSimulatorState.view === 'CALL' && e.code === 'Space' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
            e.preventDefault();
            window.markSimQuestionAnswered();
        }
    });
}

window.openColdCallSimulator = openColdCallSimulator;
