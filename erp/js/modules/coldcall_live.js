// Cold call panel: calls the prospect through the ERP (Twilio rings your headset WebRTC or cell phone),
// live transcript, teleprompter subtitle qualification questions, AI coaching, then summary + follow-up.
// Backend: erp/backend/coldcall/index.js (cc_calls/{id} + segments).
import { db, auth } from '../firebase-config.js';
import { collection, query, where, getDocs, getDoc, doc, onSnapshot, orderBy, updateDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { erpConfirm, erpAlert } from '../services/uiService.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { } } };
export async function api(path, opts = {}) {
    const res = await fetch(`${API_BASE}/api/coldcall${path}`, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}`, ...(opts.headers || {}) } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error(j.error || `Erreur ${res.status}`);
    return j;
}

// Global WebRTC Device state
let twilioDevice = null;
let activeWebRtcCall = null;
let isWebRtcReady = false;

export async function getWebRtcDevice() {
    if (twilioDevice && isWebRtcReady) return twilioDevice;
    if (!window.Twilio?.Device) {
        console.warn('[Twilio WebRTC] SDK Twilio Voice en attente de chargement...');
        return null;
    }
    try {
        const res = await api('/webrtc/token');
        if (!res?.token) return null;

        twilioDevice = new window.Twilio.Device(res.token, {
            codecPreferences: ['opus', 'pcmu'],
            fakeLocalDTMF: true,
            enableRingingState: true
        });

        twilioDevice.on('registered', () => {
            console.log('[Twilio WebRTC] Enregistré et prêt pour le casque/micro.');
            isWebRtcReady = true;
            document.querySelectorAll('[data-webrtc-dot]').forEach(el => el.classList.add('on'));
            document.querySelectorAll('[data-webrtc-status]').forEach(el => el.textContent = 'Casque prêt 🎧');
        });

        twilioDevice.on('incoming', (call) => {
            console.log('[Twilio WebRTC] Appel entrant capté, réponse automatique dans le casque...');
            activeWebRtcCall = call;
            call.accept();
            document.querySelectorAll('[data-webrtc-status]').forEach(el => el.textContent = 'En ligne 🎧');

            call.on('disconnect', () => {
                activeWebRtcCall = null;
                document.querySelectorAll('[data-webrtc-status]').forEach(el => el.textContent = 'Casque prêt 🎧');
            });
            call.on('error', (err) => {
                console.error('[Twilio WebRTC Call Error]', err);
                activeWebRtcCall = null;
                document.querySelectorAll('[data-webrtc-status]').forEach(el => el.textContent = 'Casque prêt 🎧');
            });
        });

        twilioDevice.on('error', (err) => {
            console.error('[Twilio Device Error]', err);
            isWebRtcReady = false;
        });

        await twilioDevice.register();
        return twilioDevice;
    } catch (e) {
        console.warn('[Twilio WebRTC Init Failed]', e.message);
        return null;
    }
}

export const CCL_I18N = {
    fr: {
        status: {
            'dialing-webrtc': 'Connexion à votre casque…',
            'ringing-me': 'Votre cellulaire sonne… répondez pour lancer l’appel',
            'me-ringing': 'Votre cellulaire sonne… répondez pour lancer l’appel',
            'me-initiated': 'Appel en préparation…',
            dialing: 'Composition du numéro du prospect…',
            connected: 'En ligne avec le prospect',
            ended: 'Appel terminé',
            failed: 'Échec de l’appel',
            'me-busy': 'Votre ligne était occupée',
            'me-no-answer': 'Vous n’avez pas répondu',
            'me-failed': 'Impossible de joindre votre appareil',
            'me-canceled': 'Appel annulé',
            ready: 'Prêt'
        },
        outcomes: {
            INTERESTED: 'Intéressé',
            CALLBACK: 'Rappeler',
            NOT_INTERESTED: 'Pas intéressé',
            VOICEMAIL: 'Boîte vocale',
            WRONG_NUMBER: 'Mauvais numéro',
            NO_ANSWER: 'Pas de réponse'
        },
        callBtn: (phone) => `Appeler ${phone || '(pas de numéro)'}`,
        callBackBtn: (phone) => `Rappeler ${phone || ''}`,
        hangupBtn: 'Raccrocher',
        headsetModeLabel: '🎧 Casque (WebRTC)',
        phoneModeLabel: '📱 Cellulaire',
        myPhoneLabel: 'Mon cellulaire',
        myPhonePlaceholder: '+1 514 555 1234',
        liveTranscript: 'Transcription en direct',
        transcriptNotice: 'La transcription apparaît ici en direct pendant l’appel.',
        waitingSpeech: 'En attente de paroles…',
        you: 'Vous',
        prospect: 'Prospect',
        qualificationQuestions: 'Questions de qualification',
        teleprompterBadge: 'Script d’appel', parts: { opening: 'Accroche', observation: 'Constat', solution: 'Solution', close: 'Démo', q: 'Question' }, said: 'Dit (Espace)', objections: 'Objections', editStep: 'Modifier', saveStep: 'Enregistrer', cancelStep: 'Annuler', rewrite: 'Réécrire avec l’IA', writing: 'Écriture du script…', edited: 'modifié à la main', aiVersion: 'Revenir à l’IA', staleScript: 'L’audit a changé depuis vos modifications : vérifiez les chiffres.', upNext: 'Ensuite', noAudit: 'Script général : lancez l’audit pour un script propre à ce lead.',
        prevBtn: 'Précédente',
        nextBtn: 'Suivante',
        markDoneBtn: '✓ Répondu (Espace)',
        skipBtn: 'Passer',
        viewAllBtn: '▾ Voir tout le script',
        hideAllBtn: '▴ Masquer la liste complète',
        answerDetected: 'Réponse détectée par l’IA :',
        editQuestionsBtn: 'Modifier les questions',
        loadingQuestions: 'Chargement des questions…',
        noQuestions: 'Aucune question configurée.',
        objectionLabel: 'Objection détectée :',
        tipLabel: '💡 Conseil IA :',
        postCallTitle: 'Après l’appel',
        fitScore: 'Adéquation',
        summaryRunning: '⏳ Résumé IA en préparation (après l’enregistrement, ~30 s)…',
        summaryError: 'Résumé impossible :',
        nextStepLabel: 'Prochaine étape :',
        suggestedOutcome: 'Résultat suggéré :',
        saveOutcomeBtn: 'Enregistrer ce résultat',
        followupEmail: 'Courriel de suivi',
        followupSms: 'SMS de suivi',
        copyBtn: 'Copier',
        copiedBtn: 'Copié ✓',
        recordedPill: '● enregistré',
        previousCalls: 'Appels précédents',
        noDemoYet: 'Pas encore de démo web pour ce prospect.',
        createDemoBtn: 'Créer une démo',
        webDemo: 'Démo web',
        openDemo: 'Ouvrir la démo ↗',
        copyLink: 'Copier le lien',
        siteVisited: (count) => `site visité ${count}×`,
        siteNotVisited: 'site pas encore visité',
        videoStats: (sends, opens, pct) => `vidéo${sends ? ` envoyée ${sends}×` : ''}${opens ? `, vue ${opens}×` : ''}${pct ? ` (${pct} %)` : ''}`,
        bookingClicks: (count) => `a cliqué « Réserver » ${count}×`,
        confirmCallback: (biz) => `Rappeler ${biz} ?`,
        enterMyPhoneErr: 'Indiquez votre numéro de cellulaire.',
        editModalTitle: 'Questions de qualification',
        editModalHelp: 'Une question par ligne : <code>id: question en français | question in English</code>. L’IA les remplit pendant l’appel.',
        editAllCompanies: 'Toutes les entreprises',
        editCategoryExtra: (cat) => `En plus pour la catégorie <b>${cat}</b>`,
        defaultValuesBtn: 'Valeurs par défaut',
        cancelBtn: 'Annuler',
        saveBtn: 'Enregistrer'
    },
    en: {
        status: {
            'dialing-webrtc': 'Connecting to your headset…',
            'ringing-me': 'Your cell is ringing… answer to connect the call',
            'me-ringing': 'Your cell is ringing… answer to connect the call',
            'me-initiated': 'Preparing call…',
            dialing: 'Dialing prospect number…',
            connected: 'Connected with prospect',
            ended: 'Call ended',
            failed: 'Call failed',
            'me-busy': 'Your line was busy',
            'me-no-answer': 'You did not answer',
            'me-failed': 'Could not reach your device',
            'me-canceled': 'Call canceled',
            ready: 'Ready'
        },
        outcomes: {
            INTERESTED: 'Interested',
            CALLBACK: 'Call Back',
            NOT_INTERESTED: 'Not Interested',
            VOICEMAIL: 'Voicemail',
            WRONG_NUMBER: 'Wrong Number',
            NO_ANSWER: 'No Answer'
        },
        callBtn: (phone) => `Call ${phone || '(no number)'}`,
        callBackBtn: (phone) => `Call Back ${phone || ''}`,
        hangupBtn: 'Hang Up',
        headsetModeLabel: '🎧 Headset (WebRTC)',
        phoneModeLabel: '📱 Cell Phone',
        myPhoneLabel: 'My cell phone',
        myPhonePlaceholder: '+1 514 555 1234',
        liveTranscript: 'Live Transcription',
        transcriptNotice: 'Live transcription appears here during the call.',
        waitingSpeech: 'Waiting for speech…',
        you: 'You',
        prospect: 'Prospect',
        qualificationQuestions: 'Qualification Questions',
        teleprompterBadge: 'Call script', parts: { opening: 'Opening', observation: 'Finding', solution: 'Solution', close: 'Demo', q: 'Question' }, said: 'Said (Space)', objections: 'Objections', editStep: 'Edit', saveStep: 'Save', cancelStep: 'Cancel', rewrite: 'Rewrite with AI', writing: 'Writing the script…', edited: 'edited by hand', aiVersion: 'Back to AI', staleScript: 'The audit changed since your edits: check the numbers.', upNext: 'Next', noAudit: 'General script: run the audit to get a script for this lead.',
        prevBtn: 'Previous',
        nextBtn: 'Next',
        markDoneBtn: '✓ Answered (Space)',
        skipBtn: 'Skip',
        viewAllBtn: '▾ View whole script',
        hideAllBtn: '▴ Hide full list',
        answerDetected: 'AI detected answer:',
        editQuestionsBtn: 'Edit questions',
        loadingQuestions: 'Loading questions…',
        noQuestions: 'No questions configured.',
        objectionLabel: 'Detected Objection:',
        tipLabel: '💡 AI Tip:',
        postCallTitle: 'Post-Call Review',
        fitScore: 'Fit Score',
        summaryRunning: '⏳ Generating AI summary (after recording, ~30s)…',
        summaryError: 'Summary failed:',
        nextStepLabel: 'Next Step:',
        suggestedOutcome: 'Suggested Outcome:',
        saveOutcomeBtn: 'Save this outcome',
        followupEmail: 'Follow-up Email',
        followupSms: 'Follow-up SMS',
        copyBtn: 'Copy',
        copiedBtn: 'Copied ✓',
        recordedPill: '● recorded',
        previousCalls: 'Previous Calls',
        noDemoYet: 'No web demo yet for this prospect.',
        createDemoBtn: 'Create demo',
        webDemo: 'Web Demo',
        openDemo: 'Open demo ↗',
        copyLink: 'Copy link',
        siteVisited: (count) => `site visited ${count}×`,
        siteNotVisited: 'site not visited yet',
        videoStats: (sends, opens, pct) => `video${sends ? ` sent ${sends}×` : ''}${opens ? `, viewed ${opens}×` : ''}${pct ? ` (${pct}%)` : ''}`,
        bookingClicks: (count) => `clicked "Book" ${count}×`,
        confirmCallback: (biz) => `Call back ${biz}?`,
        enterMyPhoneErr: 'Enter your cell phone number.',
        editModalTitle: 'Qualification Questions',
        editModalHelp: 'One question per line: <code>id: question in French | question in English</code>. The AI fills them during the call.',
        editAllCompanies: 'All companies',
        editCategoryExtra: (cat) => `Additional for category <b>${cat}</b>`,
        defaultValuesBtn: 'Default values',
        cancelBtn: 'Cancel',
        saveBtn: 'Save'
    }
};

export const DEFAULT_QUALIFICATION_QUESTIONS = [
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

export const isOldIndicationFormat = (list) => {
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

window.openQualificationManager = async () => {
    let modalHost = document.getElementById('cc-modal-container');
    if (!modalHost) {
        modalHost = document.createElement('div');
        modalHost.id = 'cc-modal-container';
        document.body.appendChild(modalHost);
    }

    modalHost.innerHTML = `
        <div class="crm-modal-overlay" id="cc-qm-overlay" onclick="if(event.target.id === 'cc-qm-overlay') document.getElementById('cc-modal-container').innerHTML=''">
            <div class="crm-modal-content" style="max-width:700px; width:94%; max-height:86vh; display:flex; flex-direction:column; padding:0; overflow:hidden;" onclick="event.stopPropagation()">
                <div class="crm-modal-header" style="padding:1rem 1.25rem; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <div class="text-h" style="font-size:1.15rem; margin:0; display:flex; align-items:center; gap:8px;">
                            <span class="material-icons text-gold" style="font-size:1.3rem;">tune</span>
                            Questions de Qualification
                        </div>
                        <div class="text-xs text-muted" style="margin-top:2px;">Ces questions défilent comme sous-titres et sont analysées en temps réel par l'IA.</div>
                    </div>
                    <button class="icon-btn" onclick="document.getElementById('cc-modal-container').innerHTML=''"><span class="material-icons">close</span></button>
                </div>
                <div class="crm-modal-body" id="cc-qm-body" style="flex:1; overflow-y:auto; padding:1.25rem; display:flex; flex-direction:column; gap:12px;">
                    <div class="text-center p-3 text-muted"><div class="spinner-border text-gold"></div></div>
                </div>
                <div class="crm-modal-footer" style="padding:0.9rem 1.25rem; border-top:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; background:var(--bg-card);">
                    <button class="btn btn-sm btn-outline-danger" id="cc-qm-reset-btn" style="border:1px solid var(--border); font-size:0.78rem;">
                        <span class="material-icons" style="font-size:0.95rem;">restart_alt</span> Restaurer défauts
                    </button>
                    <div style="display:flex; gap:8px;">
                        <button class="btn btn-sm" onclick="document.getElementById('cc-modal-container').innerHTML=''" style="border:1px solid var(--border);">Annuler</button>
                        <button class="btn btn-primary btn-sm" id="cc-qm-save-btn" style="font-weight:700; display:flex; align-items:center; gap:5px;">
                            <span class="material-icons" style="font-size:1rem;">save</span> Enregistrer
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;

    // Fetch current questions
    let currentQs = [];
    try {
        if (!questionsCache) {
            try {
                const res = await api('/qualification');
                if (res?.config?.general) questionsCache = res.config;
            } catch (_) { }
        }
        if (!questionsCache?.general?.length) {
            const sDoc = await getDoc(doc(db, 'settings', 'coldcall_qualification'));
            if (sDoc.exists() && Array.isArray(sDoc.data()?.general) && sDoc.data().general.length) {
                questionsCache = sDoc.data();
            }
        }
        if (questionsCache?.general && isOldIndicationFormat(questionsCache.general)) {
            questionsCache.general = DEFAULT_QUALIFICATION_QUESTIONS;
            // Background save the upgraded questions so Firestore stays in sync
            api('/qualification', { method: 'PUT', body: JSON.stringify({ general: DEFAULT_QUALIFICATION_QUESTIONS }) }).catch(() => {});
        }
        currentQs = (questionsCache?.general || DEFAULT_QUALIFICATION_QUESTIONS).map((x, i) => ({
            id: x.id || `q_${i + 1}`,
            fr: x.fr || '',
            en: x.en || x.fr || ''
        }));
    } catch (e) {
        console.warn('Error loading qualification questions:', e);
        currentQs = DEFAULT_QUALIFICATION_QUESTIONS.map(x => ({ ...x }));
    }

    const renderList = () => {
        const body = document.getElementById('cc-qm-body');
        if (!body) return;
        body.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span style="font-size:0.8rem; font-weight:700; color:var(--gold); text-transform:uppercase; letter-spacing:0.5px;">Questions séquentielles (${currentQs.length})</span>
                <button class="btn btn-xs btn-primary" id="cc-qm-add-btn" style="font-size:0.75rem; display:flex; align-items:center; gap:4px;">
                    <span class="material-icons" style="font-size:0.9rem;">add</span> Ajouter une question
                </button>
            </div>
            ${currentQs.map((item, idx) => `
                <div class="card" style="background:var(--bg-dark); border:1px solid var(--border); border-radius:8px; padding:10px 12px; margin-bottom:8px;" data-q-index="${idx}">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span style="font-size:0.75rem; font-weight:700; color:var(--text-muted);">Question ${idx + 1} • <span style="font-family:monospace; color:var(--gold);">${esc(item.id)}</span></span>
                        <span class="material-icons text-danger hover-icon" style="font-size:1.15rem; cursor:pointer;" data-q-delete="${idx}" title="Supprimer cette question">delete_outline</span>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:6px;">
                        <div>
                            <label style="font-size:0.72rem; color:var(--text-muted); display:block; margin-bottom:2px;">🇨🇦 Question en Français :</label>
                            <input type="text" class="form-input" data-q-fr="${idx}" value="${esc(item.fr)}" placeholder="Texte de la question en français..." style="font-size:0.82rem; padding:6px 10px; width:100%; border-radius:4px;">
                        </div>
                        <div>
                            <label style="font-size:0.72rem; color:var(--text-muted); display:block; margin-bottom:2px;">🇺🇸 Question in English (US / ROC) :</label>
                            <input type="text" class="form-input" data-q-en="${idx}" value="${esc(item.en)}" placeholder="Question text in English..." style="font-size:0.82rem; padding:6px 10px; width:100%; border-radius:4px;">
                        </div>
                    </div>
                </div>
            `).join('')}
        `;

        // Wire Add
        const addBtn = document.getElementById('cc-qm-add-btn');
        if (addBtn) addBtn.onclick = () => {
            currentQs.push({ id: `q_${Date.now().toString().slice(-4)}`, fr: '', en: '' });
            renderList();
            const body = document.getElementById('cc-qm-body');
            if (body) body.scrollTop = body.scrollHeight;
        };

        // Wire Delete
        body.querySelectorAll('[data-q-delete]').forEach(btn => {
            btn.onclick = () => {
                const i = parseInt(btn.dataset.qDelete, 10);
                currentQs.splice(i, 1);
                renderList();
            };
        });

        // Sync inputs on edit
        body.querySelectorAll('[data-q-fr]').forEach(inp => {
            inp.oninput = () => {
                const i = parseInt(inp.dataset.qFr, 10);
                if (currentQs[i]) currentQs[i].fr = inp.value;
            };
        });
        body.querySelectorAll('[data-q-en]').forEach(inp => {
            inp.oninput = () => {
                const i = parseInt(inp.dataset.qEn, 10);
                if (currentQs[i]) currentQs[i].en = inp.value;
            };
        });
    };

    renderList();

    // Wire Reset
    const resetBtn = document.getElementById('cc-qm-reset-btn');
    if (resetBtn) resetBtn.onclick = async () => {
        if (await erpConfirm('Rétablir les 9 questions de qualification par défaut ?')) {
            currentQs = DEFAULT_QUALIFICATION_QUESTIONS.map(x => ({ ...x }));
            renderList();
        }
    };

    // Wire Save
    const saveBtn = document.getElementById('cc-qm-save-btn');
    if (saveBtn) saveBtn.onclick = async () => {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Enregistrement...';
        try {
            const valid = currentQs
                .map((x, i) => ({
                    id: (x.id || `q_${i + 1}`).trim(),
                    fr: (x.fr || '').trim(),
                    en: (x.en || x.fr || '').trim()
                }))
                .filter(x => x.fr || x.en);

            if (!valid.length) {
                erpAlert('Vous devez conserver au moins une question.');
                saveBtn.disabled = false;
                saveBtn.innerHTML = '<span class="material-icons" style="font-size:1rem;">save</span> Enregistrer';
                return;
            }

            // Save to Firestore settings
            await setDoc(doc(db, 'settings', 'coldcall_qualification'), { general: valid }, { merge: true });

            // Also notify backend if online
            try {
                await api('/qualification', {
                    method: 'PUT',
                    body: JSON.stringify({ general: valid })
                });
            } catch (_) { }

            questionsCache = { general: valid };

            // Update live questions in active teleprompter if mounted
            if (window._activeColdCallState) {
                window._activeColdCallState.questions = valid;
                if (window._rerenderTeleprompter) window._rerenderTeleprompter();
            }

            erpAlert('Questions de qualification enregistrées avec succès !');
            document.getElementById('cc-modal-container').innerHTML = '';
        } catch (err) {
            console.error('Error saving qualification questions:', err);
            erpAlert('Erreur lors de l’enregistrement : ' + err.message);
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<span class="material-icons" style="font-size:1rem;">save</span> Enregistrer';
        }
    };
};

const isLive = (s) => ['ringing-me', 'me-ringing', 'me-initiated', 'dialing-webrtc', 'me-in-progress', 'dialing', 'connected'].includes(s);

let unsub = [];
let questionsCache = null;
const stopListening = () => { unsub.forEach(f => { try { f(); } catch (_) { } }); unsub = []; };

const CSS = `
.ccl{border:1px solid var(--gold-dim,#5a4520);border-radius:12px;background:rgba(223,165,58,.03);padding:14px;margin-bottom:1rem;position:relative}
.ccl-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.ccl input,.ccl select{background:var(--bg-dark);color:var(--text-main);border:1px solid var(--border);border-radius:6px;padding:7px 10px;font-size:.85rem}
.ccl-call{background:#16a34a;border:0;color:#fff;border-radius:8px;padding:9px 18px;font-weight:700;cursor:pointer;display:inline-flex;gap:6px;align-items:center;transition:all .2s;box-shadow:0 2px 10px rgba(22,163,74,.3)}
.ccl-call:hover{background:#15803d}
.ccl-call:disabled{opacity:.5;cursor:default}
.ccl-hang{background:#dc2626!important;box-shadow:0 2px 10px rgba(220,38,38,.3)!important}
.ccl-hang:hover{background:#b91c1c!important}
.ccl-status{font-size:.85rem;color:var(--text-muted);display:flex;align-items:center;gap:6px}
.ccl-dot{width:9px;height:9px;border-radius:50%;background:#888}
.ccl-dot.on{background:#16a34a;box-shadow:0 0 0 0 rgba(22,163,74,.6);animation:cclp 1.4s infinite}
@keyframes cclp{70%{box-shadow:0 0 0 8px rgba(22,163,74,0)}100%{box-shadow:0 0 0 0 rgba(22,163,74,0)}}

/* Teleprompter Subtitle Banner */
.ccl-teleprompter{background:linear-gradient(145deg, rgba(20,20,25,0.96) 0%, rgba(35,30,22,0.92) 100%);border:1px solid var(--gold-dim);border-radius:12px;padding:18px 20px;box-shadow:0 8px 32px rgba(0,0,0,0.45);margin:12px 0;position:relative}
.ccl-tp-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.ccl-tp-badge{font-size:.72rem;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:var(--gold);background:rgba(223,165,58,.12);padding:3px 10px;border-radius:20px;border:1px solid rgba(223,165,58,.3)}
.ccl-tp-bar{width:140px;height:5px;background:rgba(255,255,255,.1);border-radius:3px;overflow:hidden}
.ccl-tp-bar-fill{height:100%;background:var(--gold);transition:width .25s ease}
.ccl-tp-text{font-size:1.35rem;font-weight:600;line-height:1.45;color:#fff;min-height:50px;display:flex;align-items:center;margin:8px 0;text-shadow:0 2px 4px rgba(0,0,0,0.5)}
.ccl-tp-answer{display:flex;align-items:center;gap:8px;font-size:.88rem;color:#86efac;background:rgba(22,163,74,.12);border:1px solid rgba(22,163,74,.3);padding:6px 12px;border-radius:6px;margin:8px 0}
.ccl-tp-next{font-size:.82rem;color:var(--text-muted);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ccl-tp-note{font-size:.8rem;color:var(--text-muted);margin:4px 0}
.ccl-tp-edit{width:100%;min-height:110px;font-size:1.05rem!important;line-height:1.5;margin:8px 0}
.ccl-obj{margin-top:12px;font-size:.9rem}.ccl-obj summary{cursor:pointer;font-weight:700;color:var(--gold);font-size:.82rem}.ccl-obj div{padding:6px 0;border-bottom:1px solid rgba(255,255,255,.06);line-height:1.45}.ccl-obj b{display:block}
.ccl-kind{font-size:.68rem;color:var(--text-muted);flex-shrink:0;width:70px;padding-top:2px}
.ccl-tp-controls{display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap}

.ccl-btn{background:transparent;border:1px solid var(--border);color:var(--text-main);border-radius:6px;padding:6px 12px;font-size:.82rem;cursor:pointer;transition:all .2s;display:inline-flex;align-items:center;gap:5px}
.ccl-btn:hover{border-color:var(--gold);color:var(--gold)}
.ccl-btn-primary{background:var(--gold)!important;color:#000!important;font-weight:700!important;border:none!important;box-shadow:0 2px 8px rgba(223,165,58,.3)}
.ccl-btn-primary:hover{background:#f0b445!important}

/* Live Coaching Banner */
.ccl-coach-card{border-left:4px solid var(--gold);padding:10px 14px;margin:10px 0;font-size:.88rem;background:rgba(223,165,58,.08);border-radius:6px}
.ccl-coach-obj{color:#f87171;font-weight:700;display:flex;align-items:center;gap:6px}
.ccl-coach-rep{color:#fef08a;margin-top:4px;font-weight:500;display:flex;align-items:flex-start;gap:6px}

/* Transcription Stream */
.ccl-tr-drawer{margin-top:12px;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:var(--bg-card)}
.ccl-tr-toggle{padding:8px 12px;cursor:pointer;background:rgba(255,255,255,.02);display:flex;justify-content:space-between;align-items:center;font-size:.78rem;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:var(--text-muted)}
.ccl-tr{max-height:220px;overflow-y:auto;padding:10px;font-size:.86rem;line-height:1.45;display:flex;flex-direction:column;gap:5px}
.ccl-l{padding:5px 9px;border-radius:8px;max-width:92%}
.ccl-l.me{align-self:flex-end;background:rgba(96,165,250,.13);color:#bfdbfe}
.ccl-l.prospect{align-self:flex-start;background:rgba(223,165,58,.13);color:#fef08a}
.ccl-l.partial{opacity:.6;font-style:italic}
.ccl-l b{font-size:.68rem;display:block;opacity:.7;font-weight:600}

/* Qualification Questions checklist (unfolded) */
.ccl-qs-all{margin-top:12px;display:flex;flex-direction:column;gap:4px;max-height:250px;overflow-y:auto;padding:4px}
.ccl-q{display:flex;gap:7px;align-items:flex-start;padding:6px 8px;border-radius:6px;font-size:.84rem;cursor:pointer;transition:all .15s}
.ccl-q:hover{background:rgba(255,255,255,.05)}
.ccl-q .material-icons{font-size:1.05rem;color:var(--text-muted);margin-top:1px}
.ccl-q.done .material-icons{color:#16a34a}
.ccl-q.active-q{border-left:3px solid var(--gold);background:rgba(223,165,58,.08)}
.ccl-q small{display:block;color:#93c5fd;font-size:.78rem}

.ccl-pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:.72rem;font-weight:700;background:rgba(255,255,255,.08)}
.ccl-sum{white-space:pre-wrap;font-size:.88rem;line-height:1.5}
.ccl textarea{width:100%;background:var(--bg-dark);color:var(--text-main);border:1px solid var(--border);border-radius:6px;padding:8px;font-size:.84rem;font-family:inherit}
`;

async function loadQuestions(lead) {
    if (!questionsCache) {
        try {
            const res = await api('/qualification');
            if (res?.config) questionsCache = res.config;
        } catch (_) {}
    }
    if (!questionsCache?.general || isOldIndicationFormat(questionsCache.general)) {
        questionsCache = { ...(questionsCache || {}), general: DEFAULT_QUALIFICATION_QUESTIONS };
        api('/qualification', { method: 'PUT', body: JSON.stringify({ general: DEFAULT_QUALIFICATION_QUESTIONS }) }).catch(() => {});
    }
    const general = questionsCache.general || [], own = Array.isArray(lead.audit_questions) ? lead.audit_questions : [];
    return [...general.slice(0, 1), ...own, ...general.slice(1), ...(!lead.full_audit?.doneId && !lead.website ? (questionsCache.byCategory || {}).NO_WEBSITE || [] : [])];
}

/** Mounts the call panel for a lead in `host` (an element of the cold call workspace). */
export async function mountCallPanel(host, lead) {
    stopListening();
    if (!document.getElementById('ccl-css')) { const s = document.createElement('style'); s.id = 'ccl-css'; s.textContent = CSS; document.head.appendChild(s); }
    const phone = lead.dm_phone || lead.phone || '';

    // Auto-detect lead language (default: en for US / outside QC)
    let currentLang = store.get('ccLang:' + lead.id) || (/\b(QC|Qu[ée]bec)\b/i.test(`${lead.address || ''} ${lead.province || ''} ${lead.state || ''}`) || lead.language === 'fr' ? 'fr' : 'en');
    const t = () => CCL_I18N[currentLang] || CCL_I18N.fr;

    // Audio mode preference: default to webrtc (headset & mic)
    let audioMode = store.get('cc_audio_mode', 'webrtc');

    // Pre-initialize WebRTC in background if headset mode is active
    if (audioMode === 'webrtc') {
        getWebRtcDevice().catch(e => console.warn('WebRTC pre-init:', e.message));
    }

    host.innerHTML = `<div class="ccl">
        <div data-demo style="margin-bottom:10px"></div>
        
        <!-- Call Control Header -->
        <div class="ccl-row" style="justify-content:space-between; border-bottom:1px solid var(--border); padding-bottom:12px; margin-bottom:12px;">
            <div class="ccl-row">
                <button class="ccl-call" data-call ${phone ? '' : 'disabled'}><span class="material-icons" style="font-size:1.15rem">call</span> <span data-call-label>${esc(t().callBtn(phone))}</span></button>
                <select data-lang title="Language of call & qualification">
                    <option value="en" ${currentLang === 'en' ? 'selected' : ''}>🇺🇸 English</option>
                    <option value="fr" ${currentLang === 'fr' ? 'selected' : ''}>🇨🇦 Français</option>
                </select>
                <span class="ccl-status"><span class="ccl-dot" data-dot></span><span data-status>${esc(t().status.ready)}</span> <span data-timer></span></span>
            </div>
            
            <!-- Audio Mode: Headset (WebRTC) vs Phone -->
            <div class="ccl-row">
                <div style="display:flex; gap:4px; background:rgba(255,255,255,0.05); padding:3px; border-radius:8px; border:1px solid var(--border);">
                    <button class="ccl-btn ${audioMode === 'webrtc' ? 'ccl-btn-primary' : ''}" data-mode="webrtc" style="font-size:0.75rem; padding:4px 8px;">
                        ${esc(t().headsetModeLabel)}
                    </button>
                    <button class="ccl-btn ${audioMode === 'phone' ? 'ccl-btn-primary' : ''}" data-mode="phone" style="font-size:0.75rem; padding:4px 8px;">
                        ${esc(t().phoneModeLabel)}
                    </button>
                </div>
                <div data-cell-box style="display:${audioMode === 'phone' ? 'flex' : 'none'}; align-items:center; gap:6px;">
                    <input data-me placeholder="${esc(t().myPhonePlaceholder)}" style="width:140px" value="${esc(store.get('ccMyPhone'))}">
                </div>
            </div>
        </div>

        <div data-err style="color:var(--danger);font-size:.8rem;margin-top:6px;display:none"></div>

        <!-- Teleprompter / Dynamic Subtitles Component -->
        <div data-teleprompter-mount></div>

        <!-- Live AI Coach Alerts -->
        <div data-coach></div>

        <!-- Collapsible Live Transcription -->
        <div class="ccl-tr-drawer">
            <div class="ccl-tr-toggle" data-tr-toggle>
                <span>🎙️ ${esc(t().liveTranscript)} <span data-rec></span></span>
                <span class="material-icons" data-tr-icon style="font-size:1.1rem">expand_more</span>
            </div>
            <div class="ccl-tr" data-tr style="display:none;">
                <div data-tr-notice style="color:var(--text-muted);font-size:.82rem">${esc(t().transcriptNotice)}</div>
            </div>
        </div>

        <div data-after></div>
        <div data-hist class="ccl-hist"></div>
    </div>`;

    const $ = (s) => host.querySelector(s);
    const state = { leadId: lead.id, questions: [], qa: { ...(lead.qualification || {}) }, coach: {}, callId: null, call: null };
    let currentId = '', showAllQuestions = false, objOpen = false, editing = false;
    const saidSteps = new Set();

    // General script, until the lead has its own (audit)
    const general = (en) => (en ? {
        opening: `Hi${lead.dm_name ? ' ' + lead.dm_name : ''}, Benjamin from Solutions Quasar. Can I take 20 seconds to tell you why I'm calling, and you tell me if it's relevant?`, observation: '',
        solution: 'We build modern websites with an assistant that answers your customers 24/7, by chat and by phone.', close: 'I have a demo of your new website to show you. Do you have 15 minutes tomorrow for a screen share?'
    } : {
        opening: `Bonjour${lead.dm_name ? ' ' + lead.dm_name : ''}, Benjamin de Solutions Quasar. Je prends 20 secondes pour vous dire pourquoi j’appelle, et vous me direz si c’est pertinent. Ça va ?`, observation: '',
        solution: 'On fait des sites modernes avec un assistant qui répond à vos clients 24/7, par chat et au téléphone.', close: 'J’ai une démo de votre nouveau site à vous montrer. Avez-vous 15 minutes demain pour un partage d’écran ?'
    });
    const own = () => (window.callScript?.leadId === lead.id ? window.callScript.get(currentLang) : null);
    // A question of the audit replaces the general question that asks the same thing
    const REPLACES = { rankings: 'clients', speed: 'tools', down: 'tools', viewport: 'tools', overflow: 'tools', chat: 'missed', booking: 'missed' };
    /** The whole call in order: opening, who decides, finding, questions, solution, demo (answers the "next step" question). */
    const buildSteps = () => {
        const s = own(), en = currentLang === 'en', p = s?.parts || general(en);
        const all = state.questions || [], audit = all.filter(q => /^a_/.test(q.id));
        const hidden = new Set(['next', ...audit.map(q => REPLACES[q.id.split('_').pop()])]);
        const qs = all.filter(q => !hidden.has(q.id)).map(q => ({ kind: 'q', id: q.id, text: en ? (q.en || q.fr) : (q.fr || q.en) }));
        const say = (id) => (p[id] ? [{ kind: 'say', id, text: p[id], qid: id === 'close' && all.some(q => q.id === 'next') ? 'next' : '' }] : []);
        return [...say('opening'), ...qs.slice(0, 1), ...say('observation'), ...qs.slice(1), ...say('solution'), ...say('close')];
    };

    // Script and questions in one place
    const renderTeleprompter = () => {
        const mount = $('[data-teleprompter-mount]');
        if (!mount || !host.isConnected) return;
        window._activeColdCallState = state;
        window._rerenderTeleprompter = renderTeleprompter;
        if (editing && mount.querySelector('textarea')) return; // never lose what is being typed
        const curT = t(), steps = buildSteps(), s = own();
        let i = steps.findIndex(x => x.id === currentId);
        if (i < 0) { i = 0; currentId = steps[0].id; }
        const step = steps[i], a = state.qa[step.kind === 'q' ? step.id : step.qid] || {};
        const isDone = (x) => (x.kind === 'q' ? !!state.qa[x.id]?.done : saidSteps.has(x.id));
        const label = (x) => (x.kind === 'q' ? curT.parts.q : curT.parts[x.id]);
        const objections = s?.objections || [];
        const go = (n) => { editing = false; currentId = steps[Math.max(0, Math.min(steps.length - 1, n))].id; renderTeleprompter(); };
        const b = (act, icon, txt, cls = '', more = '') => `<button class="ccl-btn ${cls}" data-tp="${act}" ${more}><span class="material-icons" style="font-size:.95rem">${icon}</span> ${esc(txt)}</button>`;

        mount.innerHTML = `
            <div class="ccl-teleprompter">
                <div class="ccl-tp-header">
                    <span class="ccl-tp-badge">${esc(curT.teleprompterBadge)} • ${esc(label(step))} • ${i + 1} / ${steps.length}</span>
                    <div class="ccl-tp-bar"><div class="ccl-tp-bar-fill" style="width:${Math.round((i + 1) / steps.length * 100)}%"></div></div>
                </div>
                ${s?.writing ? `<div class="ccl-tp-note">${esc(curT.writing)}</div>` : !s ? `<div class="ccl-tp-note">${esc(curT.noAudit)}</div>` : ''}
                ${s?.edited ? `<div class="ccl-tp-note">${esc(curT.edited)}${s.stale ? ' · ' + esc(curT.staleScript) : ''}</div>` : ''}
                ${editing ? `<textarea class="ccl-tp-edit"></textarea>` : `<div class="ccl-tp-text">${esc(step.text)}</div>`}
                ${a.answer ? `<div class="ccl-tp-answer"><span class="material-icons" style="font-size:1rem;color:#16a34a">check_circle</span> <span>${esc(curT.answerDetected)} <b>${esc(a.answer)}</b></span></div>` : ''}
                ${!editing && steps[i + 1] ? `<div class="ccl-tp-next">${esc(curT.upNext)} : ${esc(steps[i + 1].text)}</div>` : ''}
                <div class="ccl-tp-controls">
                    ${editing ? b('save', 'save', curT.saveStep, 'ccl-btn-primary') + b('cancel', 'close', curT.cancelStep) : `
                    ${b('prev', 'chevron_left', curT.prevBtn, '', i === 0 ? 'disabled' : '')}
                    <button class="ccl-btn ccl-btn-primary" data-tp="done" data-tp-done><span class="material-icons" style="font-size:.95rem">${isDone(step) ? 'done_all' : 'check'}</span> ${esc(isDone(step) ? curT.nextBtn : step.kind === 'q' ? curT.markDoneBtn : curT.said)}</button>
                    ${b('skip', 'skip_next', curT.skipBtn)}
                    <span style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">
                    ${step.kind === 'q' ? b('questions', 'tune', curT.editQuestionsBtn) : s ? b('edit', 'edit', curT.editStep) : ''}
                    ${s && !s.writing ? b('rewrite', 'autorenew', curT.rewrite) : ''}${s?.edited ? b('ai', 'undo', curT.aiVersion) : ''}
                    <button class="ccl-btn" data-tp="all">${showAllQuestions ? esc(curT.hideAllBtn) : esc(curT.viewAllBtn)}</button></span>`}
                </div>
                ${objections.length ? `<details class="ccl-obj" ${objOpen ? 'open' : ''}><summary>${esc(curT.objections)} (${objections.length})</summary>${objections.map(o => `<div><b>${esc(o.objection)}</b>${esc(o.reply)}</div>`).join('')}</details>` : ''}
                ${showAllQuestions ? `<div class="ccl-qs-all" style="max-height:none;border-top:1px solid rgba(255,255,255,0.08);margin-top:14px;padding-top:10px;">${steps.map((x, n) => {
            const ans = state.qa[x.kind === 'q' ? x.id : x.qid] || {};
            return `<div class="ccl-q ${isDone(x) ? 'done' : ''} ${n === i ? 'active-q' : ''}" data-goto-q="${n}"><span class="material-icons">${isDone(x) ? 'check_circle' : 'radio_button_unchecked'}</span><span class="ccl-kind">${esc(label(x))}</span><div style="flex:1;">${esc(x.text)}${ans.answer ? `<small>${esc(ans.answer)}</small>` : ''}</div></div>`;
        }).join('')}</div>` : ''}
            </div>`;

        const ta = mount.querySelector('textarea');
        if (ta) { ta.value = step.text; ta.focus(); }
        const det = mount.querySelector('details');
        if (det) det.ontoggle = () => { objOpen = det.open; };
        mount.querySelectorAll('[data-goto-q]').forEach(el => { el.onclick = () => go(parseInt(el.dataset.gotoQ, 10) || 0); });
        mount.querySelectorAll('[data-tp]').forEach(el => {
            el.onclick = async () => {
                const act = el.dataset.tp;
                el.blur(); // Space must advance the script, not press this button again
                if (act === 'prev') return go(i - 1);
                if (act === 'skip') return go(i < steps.length - 1 ? i + 1 : 0);
                if (act === 'all') { showAllQuestions = !showAllQuestions; return renderTeleprompter(); }
                if (act === 'questions') return window.openQualificationManager();
                if (act === 'edit') { editing = true; return renderTeleprompter(); }
                if (act === 'cancel') { editing = false; return renderTeleprompter(); }
                if (act === 'done') {
                    const qid = step.kind === 'q' ? step.id : '';
                    if (!qid) saidSteps.add(step.id);
                    else {
                        state.qa[qid] = { ...(state.qa[qid] || {}), done: true, at: new Date().toISOString() };
                        const saved = state.qa[qid];
                        (async () => {
                            await updateDoc(doc(db, 'leads', lead.id), { [`qualification.${qid}`]: saved });
                            if (state.callId) await updateDoc(doc(db, 'cc_calls', state.callId), { [`qa.${qid}`]: { answer: saved.answer || '', done: true } });
                        })().catch(err => console.warn('teleprompter save', err));
                    }
                    return go(i + 1);
                }
                try {
                    if (act === 'save') { const v = mount.querySelector('textarea').value.trim(); el.disabled = true; if (v) await window.callScript.savePart(currentLang, step.id, v); editing = false; }
                    if (act === 'rewrite') await window.callScript.rewrite(currentLang);
                    if (act === 'ai') await window.callScript.back(currentLang);
                } catch (e) { el.disabled = false; erpAlert(e.message); }
                renderTeleprompter();
            };
        });
    };

    // Global keyboard listener for teleprompter (Space / ArrowRight to advance)
    const handleKeyNav = (e) => {
        if (!host.isConnected) {
            window.removeEventListener('keydown', handleKeyNav);
            return;
        }
        const tag = (e.target?.tagName || '').toLowerCase();
        if (['input', 'textarea', 'select'].includes(tag) || e.target?.isContentEditable) return;

        if (e.code === 'Space' || e.code === 'ArrowRight') {
            e.preventDefault();
            const doneBtn = $('[data-tp-done]');
            if (doneBtn) doneBtn.click();
        } else if (e.code === 'ArrowLeft') {
            e.preventDefault();
            const prevBtn = $('[data-tp-prev]');
            if (prevBtn && !prevBtn.disabled) prevBtn.click();
        }
    };
    window.addEventListener('keydown', handleKeyNav);

    // Audio Mode Switching (Casque WebRTC vs Cellulaire)
    host.querySelectorAll('[data-mode]').forEach(b => {
        b.addEventListener('click', () => {
            audioMode = b.dataset.mode;
            store.set('cc_audio_mode', audioMode);
            host.querySelectorAll('[data-mode]').forEach(btn => btn.classList.remove('ccl-btn-primary'));
            b.classList.add('ccl-btn-primary');
            $('[data-cell-box]').style.display = audioMode === 'phone' ? 'flex' : 'none';
            if (audioMode === 'webrtc') getWebRtcDevice().catch(() => { });
        });
    });

    // Drawer transcription toggle
    $('[data-tr-toggle]').addEventListener('click', () => {
        const tr = $('[data-tr]');
        const icon = $('[data-tr-icon]');
        const isHidden = tr.style.display === 'none';
        tr.style.display = isHidden ? 'flex' : 'none';
        icon.textContent = isHidden ? 'expand_less' : 'expand_more';
    });

    let timer = null;
    const setStatus = (call) => {
        const st = call?.status || '';
        const curT = t();
        $('[data-status]').textContent = curT.status[st] || (st ? st : curT.status.ready);
        $('[data-dot]').classList.toggle('on', st === 'connected');
        const btn = $('[data-call]');
        if (isLive(st)) {
            btn.classList.add('ccl-hang');
            btn.innerHTML = `<span class="material-icons" style="font-size:1.1rem">call_end</span> ${esc(curT.hangupBtn)}`;
        } else {
            btn.classList.remove('ccl-hang');
            const lbl = state.call ? curT.callBackBtn(phone) : curT.callBtn(phone);
            btn.innerHTML = `<span class="material-icons" style="font-size:1.1rem">call</span> ${esc(lbl)}`;
        }
        clearInterval(timer);
        if (st === 'connected' && call.connectedAt) {
            const t0 = Date.parse(call.connectedAt);
            const tick = () => { const s = Math.max(0, Math.round((Date.now() - t0) / 1000)); const el = $('[data-timer]'); if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; else clearInterval(timer); };
            tick(); timer = setInterval(tick, 1000);
        } else if (call?.duration) $('[data-timer]').textContent = `${Math.floor(call.duration / 60)}:${String(call.duration % 60).padStart(2, '0')}`;
        else $('[data-timer]').textContent = '';
    };

    const renderCoach = () => {
        const c = state.coach || {};
        const curT = t();
        const box = $('[data-coach]');
        if (!box) return;
        if (!c.objection && !c.tip && !c.reply) {
            box.innerHTML = '';
            return;
        }
        box.innerHTML = `
            <div class="ccl-coach-card">
                ${c.objection ? `<div class="ccl-coach-obj"><span class="material-icons" style="font-size:1.1rem">warning</span> <b>${esc(curT.objectionLabel)}</b> "${esc(c.objection)}"</div>` : ''}
                ${c.reply ? `<div class="ccl-coach-rep"><span class="material-icons" style="font-size:1.1rem;color:var(--gold)">chat</span> <span>${esc(c.reply)}</span></div>` : ''}
                ${c.tip ? `<div style="margin-top:4px;color:var(--text-muted);font-size:0.8rem;">${esc(curT.tipLabel)} ${esc(c.tip)}</div>` : ''}
            </div>
        `;
    };

    const renderTranscript = (segs, live) => {
        const tr = $('[data-tr]'); if (!tr) return;
        const curT = t();
        const atBottom = tr.scrollHeight - tr.scrollTop - tr.clientHeight < 40;
        const who = (w) => w === 'me' ? curT.you : curT.prospect;
        tr.innerHTML = segs.map(s => `<div class="ccl-l ${s.who}"><b>${esc(who(s.who))}</b>${esc(s.text)}</div>`).join('')
            + ['me', 'prospect'].filter(w => live?.[w]).map(w => `<div class="ccl-l ${w} partial"><b>${esc(who(w))}</b>${esc(live[w])}</div>`).join('')
            || `<div style="color:var(--text-muted);font-size:.82rem">${esc(curT.waitingSpeech)}</div>`;
        if (atBottom) tr.scrollTop = tr.scrollHeight;
    };

    const renderAfter = (call) => {
        const box = $('[data-after]'); if (!box) return;
        const curT = t();
        $('[data-rec]').innerHTML = call.recordingUrl ? `<span class="ccl-pill">${esc(curT.recordedPill)}</span>` : (call.status === 'connected' ? '<span class="ccl-pill" style="color:#f87171">● REC</span>' : '');
        if (isLive(call.status) || !call.status) { box.innerHTML = ''; return; }
        if (call.summaryStatus === 'running' || (!call.summaryStatus && call.prospectAnswered)) {
            box.innerHTML = `<div class="ccl-box" style="margin-top:12px;color:var(--text-muted);font-size:.85rem;padding:12px;border:1px solid var(--border);border-radius:8px;">${esc(curT.summaryRunning)}</div>`;
            return;
        }
        if (!call.summary && !call.recordingUrl) {
            box.innerHTML = call.summaryStatus === 'error' ? `<div class="ccl-box" style="margin-top:12px;color:var(--danger);font-size:.85rem;padding:12px;border:1px solid var(--border);border-radius:8px;">${esc(curT.summaryError)} ${esc(call.summaryError || '')}</div>` : '';
            return;
        }
        const f = call.followup || {}, na = call.nextAction || {};
        const outcomeLabel = curT.outcomes[call.outcome] || call.outcome;
        const loc = currentLang === 'en' ? 'en-US' : 'fr-CA';
        box.innerHTML = `<div class="ccl-box" style="margin-top:14px;padding:14px;border:1px solid var(--border);border-radius:8px;background:var(--bg-card);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <span class="text-gold font-bold">${esc(curT.postCallTitle)}</span>
                ${call.fit != null ? `<span>${esc(curT.fitScore)} <span class="ccl-pill">${call.fit}/100</span></span>` : ''}
            </div>
            ${call.recordingUrl ? `<audio controls preload="none" src="${esc(call.recordingUrl)}" style="width:100%;height:34px;margin-bottom:10px"></audio>` : ''}
            ${call.summary ? `<div class="ccl-sum">${esc(call.summary)}</div>` : ''}
            ${na.type && na.type !== 'none' ? `<div style="margin-top:10px;font-size:.85rem"><b>${esc(curT.nextStepLabel)}</b> ${esc(na.note)}${na.when ? ` — <span class="ccl-pill">${esc(new Date(na.when).toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short' }))}</span>` : ''}</div>` : ''}
            ${call.outcome ? `<div class="ccl-row" style="margin-top:12px"><span style="font-size:.82rem">${esc(curT.suggestedOutcome)} <span class="ccl-pill">${esc(outcomeLabel)}</span></span>
                ${['INTERESTED', 'CALLBACK', 'NOT_INTERESTED'].includes(call.outcome) ? `<button class="ccl-btn" data-apply="${call.outcome}">${esc(curT.saveOutcomeBtn)}</button>` : ''}</div>` : ''}
            ${f.email || f.sms ? `<div style="margin-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:10px">
                ${f.email ? `<div><div style="font-size:.75rem;color:var(--text-muted);display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span>${esc(curT.followupEmail)}</span><button class="ccl-btn" data-copy="email">${esc(curT.copyBtn)}</button></div><textarea rows="6" data-f="email">${esc((f.subject ? f.subject + '\n\n' : '') + f.email)}</textarea></div>` : ''}
                ${f.sms ? `<div><div style="font-size:.75rem;color:var(--text-muted);display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span>${esc(curT.followupSms)}</span><button class="ccl-btn" data-copy="sms">${esc(curT.copyBtn)}</button></div><textarea rows="6" data-f="sms">${esc(f.sms)}</textarea></div>` : ''}
            </div>` : ''}
        </div>`;
        box.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => { navigator.clipboard.writeText(box.querySelector(`[data-f="${b.dataset.copy}"]`).value); b.textContent = curT.copiedBtn; setTimeout(() => b.textContent = curT.copyBtn, 1500); }));
        const ap = box.querySelector('[data-apply]');
        if (ap) ap.addEventListener('click', () => { const notes = document.getElementById('cc-notes'); if (notes && call.summary && !notes.value.includes(call.summary.slice(0, 40))) { notes.value = (notes.value ? notes.value + '\n\n' : '') + call.summary; notes.dispatchEvent(new Event('input')); } window.logOutcome && window.logOutcome(ap.dataset.apply); });
    };

    const paintDemo = async () => {
        const box = $('[data-demo]'); if (!box) return;
        const curT = t();
        let d = null;
        if (lead.demo_id) { try { const s = await getDoc(doc(db, 'demos', lead.demo_id)); if (s.exists()) d = { id: s.id, ...s.data() }; } catch (_) { } }
        if (!d) {
            box.innerHTML = `<div class="ccl-row" style="font-size:.82rem;color:var(--text-muted)"><span class="material-icons" style="font-size:1.05rem">web</span> ${esc(curT.noDemoYet)}
                <button class="ccl-btn" data-mkdemo><span class="material-icons" style="font-size:.95rem;vertical-align:-3px">auto_awesome</span> ${esc(curT.createDemoBtn)}</button></div>`;
            const mk = box.querySelector('[data-mkdemo]');
            if (mk) mk.onclick = () => {
                try { sessionStorage.setItem('demoGenPrefill', JSON.stringify({ leadId: lead.id, url: lead.website || '', name: lead.business_name || '', city: lead.city || '' })); } catch (_) { }
                location.hash = '#demos';
            };
            return;
        }
        const tr = d.tracking || {};
        const url = `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || d.id)}`;
        const facts = [
            tr.siteVisits ? curT.siteVisited(tr.siteVisits) : curT.siteNotVisited,
            d.video?.status === 'done' ? curT.videoStats(tr.sends, tr.videoOpens, tr.bestPct) : '',
            tr.cta ? curT.bookingClicks(tr.cta) : ''
        ].filter(Boolean).join(' · ');
        box.innerHTML = `<div class="ccl-row" style="font-size:.82rem;background:rgba(255,255,255,.03);border:1px solid var(--border);border-radius:8px;padding:7px 10px">
            <span class="material-icons" style="font-size:1.05rem;color:var(--gold)">web</span>
            <span style="flex:1;min-width:0"><b>${esc(curT.webDemo)}</b> · ${esc(facts)}</span>
            <a class="ccl-btn" href="${esc(url)}" target="_blank" rel="noopener" style="text-decoration:none">${esc(curT.openDemo)}</a>
            <button class="ccl-btn" data-copydemo>${esc(curT.copyLink)}</button></div>`;
        box.querySelector('[data-copydemo]').onclick = async (e) => { await navigator.clipboard.writeText(url).catch(() => { }); e.target.textContent = curT.copiedBtn; setTimeout(() => e.target.textContent = curT.copyLink, 1500); };
    };

    const loadHistory = async () => {
        try {
            const curT = t();
            const s = await getDocs(query(collection(db, 'cc_calls'), where('leadId', '==', lead.id)));
            const rows = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 8);
            const h = $('[data-hist]'); if (!h) return;
            const loc = currentLang === 'en' ? 'en-US' : 'fr-CA';
            h.innerHTML = rows.length ? `<div style="font-size:.78rem;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:var(--text-muted);margin:12px 0 6px;">${esc(curT.previousCalls)}</div>` + rows.map(c => `<div data-c="${c.id}" style="font-size:.82rem;padding:4px 6px;cursor:pointer;border-radius:4px;">${esc(new Date(c.createdAt).toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short' }))} · ${c.duration ? `${Math.floor(c.duration / 60)} min ${c.duration % 60} s` : '—'} ${c.outcome ? `<span class="ccl-pill">${esc(curT.outcomes[c.outcome] || c.outcome)}</span>` : ''} ${c.recordingUrl ? '🎧' : ''}${c.id === state.callId ? ' ←' : ''}</div>`).join('') : '';
            h.querySelectorAll('[data-c]').forEach(el => el.addEventListener('click', () => watch(el.dataset.c)));
            if (!state.callId && rows[0] && isLive(rows[0].status) && Date.now() - Date.parse(rows[0].createdAt) < 2 * 3600e3) watch(rows[0].id);
        } catch (e) { console.warn('call history', e); }
    };

    const watch = (callId) => {
        stopListening();
        state.callId = callId;
        let segs = [], live = {};
        unsub.push(onSnapshot(doc(db, 'cc_calls', callId), (s) => {
            if (!host.isConnected) { stopListening(); return; }
            const call = s.data(); if (!call) return;
            state.call = call;
            if (Array.isArray(call.questions) && call.questions.length) state.questions = call.questions;
            state.qa = { ...state.qa, ...(call.qa || {}) };
            state.coach = isLive(call.status) ? (call.coach || {}) : {};
            live = call.live || {};
            setStatus(call);
            renderTeleprompter();
            renderCoach();
            renderTranscript(segs, live);
            renderAfter(call);
            if (call.error) { const e = $('[data-err]'); e.textContent = call.error; e.style.display = 'block'; }
        }));
        unsub.push(onSnapshot(query(collection(db, 'cc_calls', callId, 'segments'), orderBy('seq')), (s) => { segs = s.docs.map(d => d.data()); renderTranscript(segs, live); }));
    };

    $('[data-lang]').addEventListener('change', (e) => {
        currentLang = e.target.value;
        editing = false;
        store.set('ccLang:' + lead.id, currentLang);
        store.set('ccLangGlobal', currentLang);
        setStatus(state.call);
        renderTeleprompter();
        renderCoach();
        paintDemo();
        loadHistory();
        if (state.call) renderAfter(state.call);

        if (typeof window.onColdCallLangChange === 'function') {
            window.onColdCallLangChange(currentLang);
        }
    });

    // Main Call Button
    $('[data-call]').addEventListener('click', async () => {
        const err = $('[data-err]'); err.style.display = 'none';
        const btn = $('[data-call]');
        const curT = t();

        if (state.call && isLive(state.call.status)) {
            btn.disabled = true;
            if (activeWebRtcCall) {
                try { activeWebRtcCall.disconnect(); } catch (_) { }
                activeWebRtcCall = null;
            }
            try { await api(`/calls/${state.callId}/hangup`, { method: 'POST' }); } catch (e) { err.textContent = e.message; err.style.display = 'block'; }
            btn.disabled = false;
            return;
        }

        const isWebRtc = audioMode === 'webrtc';
        const me = isWebRtc ? '' : $('[data-me]').value.trim();
        if (!isWebRtc && !me) {
            err.textContent = curT.enterMyPhoneErr;
            err.style.display = 'block';
            $('[data-me]').focus();
            return;
        }
        if (!isWebRtc) store.set('ccMyPhone', me);

        if (state.call && !(await erpConfirm(curT.confirmCallback(lead.business_name || '')))) return;
        btn.disabled = true;

        try {
            if (isWebRtc) {
                await getWebRtcDevice();
            }
            const r = await api('/calls', {
                method: 'POST',
                body: JSON.stringify({
                    leadId: lead.id,
                    myPhone: me,
                    lang: currentLang,
                    mode: isWebRtc ? 'webrtc' : 'phone'
                })
            });
            const tr = $('[data-tr]');
            if (tr) tr.innerHTML = '';
            watch(r.callId);
            loadHistory();
        } catch (e) {
            err.textContent = e.message;
            err.style.display = 'block';
        }
        btn.disabled = false;
    });

    try { state.questions = await loadQuestions(lead); } catch (e) { console.error('loadQuestions', e); }
    renderTeleprompter();
    renderCoach();
    paintDemo();
    loadHistory();
}

export const stopCallPanel = stopListening;
