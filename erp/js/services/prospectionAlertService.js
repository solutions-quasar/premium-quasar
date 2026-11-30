// Premium Quasar ERP - Real-Time Prospection Alert Service
// 100% Visual Real-Time Alerts for Key Prospection Milestones
import { onSnapshot, collection, query, doc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let isServiceInitialized = false;
let sessionStartTime = Date.now() - 5000; // 5-second buffer for clock skew

// Hub element
function getOrCreateAlertHub() {
    let hub = document.getElementById('prospection-notifications-hub');
    if (!hub) {
        hub = document.createElement('div');
        hub.id = 'prospection-notifications-hub';
        document.body.appendChild(hub);
    }
    return hub;
}

const GROUP_INTERVAL_MS = 5 * 60 * 1000;
const MAX_ROWS_PER_TYPE = 5;
const TYPE_META = {
    meeting: { icon: 'event_available', color: '#C084FC', label: n => n > 1 ? `${n} rendez-vous fixés` : 'Rendez-vous fixé', more: '#calendar' },
    reply: { icon: 'sms', color: '#4ADE80', label: n => n > 1 ? `${n} prospects ont répondu` : '1 prospect a répondu', more: '#sms' },
    sequence: { icon: 'send', color: '#38BDF8', label: n => n > 1 ? `${n} séquences SMS démarrées` : '1 séquence SMS démarrée', more: '#leads' },
    approval: { icon: 'verified', color: 'var(--gold)', label: n => n > 1 ? `${n} annonces d'approbation` : 'Prospects approuvés', more: '#leads' }
};

let queuedAlerts = [];
let shownAlerts = []; // content of the card on screen, merged into the next one
let groupTimer = null;
let alertSeq = 0;

/**
 * Queue an alert. Everything received within 5 minutes is shown as a single grouped card.
 * An alert with a known alertId replaces its previous version instead of adding a row.
 */
export function displayProspectionAlert({
    alertId = null,
    type = 'meeting',
    leadName = '',
    details = '',
    onAction = null,
    pinned = false
}) {
    const item = { key: alertId || `auto_${++alertSeq}`, type, leadName, details, onAction, pinned, at: new Date() };
    queuedAlerts = queuedAlerts.filter(a => a.key !== item.key);
    queuedAlerts.push(item);
    if (!groupTimer) groupTimer = setTimeout(flushAlerts, GROUP_INTERVAL_MS);
}

/** Updates an alert still waiting or on screen (e.g. Meet link added), without a new one. */
function updateAlertDetails(alertId, details) {
    let onScreen = false;
    queuedAlerts.forEach(a => { if (a.key === alertId) a.details = details; });
    shownAlerts.forEach(a => { if (a.key === alertId) { a.details = details; onScreen = true; } });
    if (onScreen) renderGroupCard();
}

function flushAlerts() {
    groupTimer = null;
    if (!queuedAlerts.length) return;
    const fresh = new Set(queuedAlerts.map(a => a.key));
    const stillOpen = document.querySelector('#prospection-notifications-hub .prospection-alert-card:not(.closing)');
    shownAlerts = [...queuedAlerts.reverse(), ...(stillOpen ? shownAlerts.filter(a => !fresh.has(a.key)) : [])];
    queuedAlerts = [];
    renderGroupCard();
}

function renderGroupCard() {
    const hub = getOrCreateAlertHub();
    hub.innerHTML = '';
    if (!shownAlerts.length) return;

    const types = Object.keys(TYPE_META).filter(t => shownAlerts.some(a => a.type === t));
    const pinned = shownAlerts.some(a => a.pinned);
    const timeStr = new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
    const total = shownAlerts.length;

    const card = document.createElement('div');
    card.className = `prospection-alert-card alert-type-${types[0]} ${pinned ? 'pinned' : ''}`;
    card.style.maxHeight = 'calc(100vh - 48px)';
    card.style.overflowY = 'auto';
    card.innerHTML = `
        <div class="prospection-alert-header">
            <div class="prospection-alert-title-wrap">
                <span class="prospection-alert-badge">${total} notification${total > 1 ? 's' : ''}</span>
                <span class="prospection-alert-time">${timeStr}</span>
            </div>
            <button class="prospection-alert-close-btn" title="Fermer">✕</button>
        </div>
        ${types.map(t => {
            const meta = TYPE_META[t];
            const items = shownAlerts.filter(a => a.type === t);
            const rows = items.slice(0, MAX_ROWS_PER_TYPE);
            return `
            <div class="prospection-alert-lead-name" style="color:${meta.color};">
                <span class="material-icons" style="font-size:16px;">${meta.icon}</span><span>${meta.label(items.length)}</span>
            </div>
            ${t === 'sequence' ? '' : rows.map(a => `
            <div class="prospection-alert-details" data-alert-id="${escapeAlertHtml(a.key)}" style="white-space:pre-line; ${a.onAction ? 'cursor:pointer;' : ''}"><strong style="color:#fff;">${escapeAlertHtml(a.leadName)}</strong>\n${escapeAlertHtml(a.details)}</div>`).join('')}
            ${t === 'sequence' || items.length > rows.length ? `
            <div class="prospection-alert-actions"><button class="prospection-alert-action-btn" data-more="${meta.more}"><span>${t === 'sequence' ? 'Voir les leads' : `Voir les ${items.length - rows.length} autres`}</span><span class="material-icons" style="font-size:13px;">arrow_forward</span></button></div>` : ''}`;
        }).join('')}
        ${!pinned ? '<div class="prospection-alert-progress"></div>' : ''}
    `;

    const closeCard = () => {
        if (card.classList.contains('closing')) return;
        card.classList.add('closing');
        shownAlerts = [];
        setTimeout(() => card.remove(), 260);
    };
    card.querySelector('.prospection-alert-close-btn').onclick = closeCard;
    card.querySelectorAll('[data-alert-id]').forEach(el => {
        const a = shownAlerts.find(x => x.key === el.dataset.alertId);
        if (!a || !a.onAction) return;
        el.onclick = () => {
            a.onAction();
            shownAlerts = shownAlerts.filter(x => x !== a);
            renderGroupCard();
        };
    });
    card.querySelectorAll('[data-more]').forEach(el => {
        el.onclick = () => { window.location.hash = el.dataset.more; closeCard(); };
    });
    hub.appendChild(card);

    // Replies and meetings stay until closed; informational groups fade out
    if (!pinned) setTimeout(() => { if (card.isConnected) closeCard(); }, 6000);
}

function escapeAlertHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Initializes real-time listeners across Firestore collections for prospection events
 */
export function initProspectionAlertService(db) {
    if (isServiceInitialized) return;
    isServiceInitialized = true;
    sessionStartTime = Date.now();

    console.log("[ProspectionAlertService] 100% Visual Real-Time Engine starting at", new Date(sessionStartTime).toISOString());

    // 1. Listen for Confirmed Appointments (CRITICAL: PINNED)
    initAppointmentsListener(db);

    // 2. Listen for Inbound Prospect SMS Replies (CRITICAL: PINNED)
    initConversationsListener(db);

    // 3. Listen for Started Sequences (INFORMATIONAL: AUTO-DISMISS)
    initSequenceInstancesListener(db);

    // 4. Listen for Approved Leads (INFORMATIONAL: BATCHED & AUTO-DISMISS)
    initLeadApprovalsListener(db);
}

// --- 1. APPOINTMENTS (RDV FIXÉ) ---
function initAppointmentsListener(db) {
    const knownApptIds = new Set();
    const alertedApptIds = new Set();
    let isInitialSnapshot = true;

    try {
        const q = query(collection(db, "appointments"));
        onSnapshot(q, (snapshot) => {
            if (isInitialSnapshot) {
                snapshot.forEach(docSnap => {
                    knownApptIds.add(docSnap.id);
                    alertedApptIds.add(docSnap.id);
                });
                isInitialSnapshot = false;
                return;
            }

            snapshot.docChanges().forEach((change) => {
                const data = change.doc.data() || {};
                const id = change.doc.id;

                if (data.status !== 'confirmed') return;

                // Verify timestamp is reasonably recent (within current session)
                const apptCreated = data.created_at ? new Date(data.created_at).getTime() : Date.now();
                if (apptCreated < sessionStartTime - 30000) return;

                const alertId = `appt_${id}`;
                const apptTime = data.appointmentTime ? new Date(data.appointmentTime) : null;
                const formattedTime = apptTime ? apptTime.toLocaleString('fr-CA', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit'
                }) : 'Date à confirmer';

                const detailsText = `📅 Créneau fixé le ${formattedTime} ${data.businessLocation ? `(${data.businessLocation})` : ''}\nMeet : ${data.meetLink || 'Lien généré'}`;

                // Already alerted in this session: refresh its text only (e.g. meet link upgraded)
                if (alertedApptIds.has(id)) {
                    updateAlertDetails(alertId, detailsText);
                    return;
                }

                alertedApptIds.add(id);
                knownApptIds.add(id);

                displayProspectionAlert({
                    alertId,
                    type: 'meeting',
                    pinned: true, // IMPORTANT: Stays displayed until clicked/dismissed
                    title: 'Rendez-vous Confirmé',
                    leadName: data.prospectName || 'Nouveau Prospect',
                    details: detailsText,
                    actionText: 'Voir Calendrier',
                    onAction: () => {
                        window.location.hash = '#calendar';
                    }
                });
            });
        }, (err) => {
            console.warn("[ProspectionAlertService] Appointments listener notice:", err.message);
        });
    } catch (e) {
        console.warn("[ProspectionAlertService] Setup appointments listener error:", e);
    }
}

// --- 2. CONVERSATIONS (RÉPONSES PROSPECT SMS) ---
function initConversationsListener(db) {
    const lastSeenMessageTimestamps = new Map();
    let isInitialSnapshot = true;

    try {
        const q = query(collection(db, "conversations"));
        onSnapshot(q, (snapshot) => {
            if (isInitialSnapshot) {
                snapshot.forEach(docSnap => {
                    const data = docSnap.data() || {};
                    const messages = data.messages || [];
                    if (messages.length > 0) {
                        const lastMsg = messages[messages.length - 1];
                        lastSeenMessageTimestamps.set(docSnap.id, lastMsg.timestamp || lastMsg.created_at || '0');
                    }
                });
                isInitialSnapshot = false;
                return;
            }

            snapshot.docChanges().forEach((change) => {
                if (change.type === 'added' || change.type === 'modified') {
                    const data = change.doc.data() || {};
                    const convId = change.doc.id;
                    const messages = data.messages || [];
                    if (messages.length === 0) return;

                    const lastMsg = messages[messages.length - 1];
                    const msgTime = lastMsg.timestamp || lastMsg.created_at;
                    const msgTimestampMs = msgTime ? new Date(msgTime).getTime() : Date.now();
                    const previousTimestamp = lastSeenMessageTimestamps.get(convId);

                    // Check if this is a newly arrived user/prospect message
                    if (lastMsg.role === 'user' && msgTimestampMs > sessionStartTime && msgTime !== previousTimestamp) {
                        lastSeenMessageTimestamps.set(convId, msgTime);

                        const senderName = data.clientName || data.companyName || (data.phone || convId.replace('sms_', '+'));
                        const snippet = lastMsg.content && lastMsg.content.length > 120
                            ? lastMsg.content.substring(0, 120) + '...'
                            : (lastMsg.content || 'Nouveau message reçu');

                        displayProspectionAlert({
                            alertId: `reply_${convId}`, // one row per prospect, latest message
                            type: 'reply',
                            pinned: true, // IMPORTANT: Stays displayed until clicked/dismissed
                            title: data.isTest ? 'TEST : message simulé' : 'Réponse SMS Reçue',
                            leadName: senderName,
                            details: `« ${snippet} »`,
                            actionText: 'Répondre',
                            onAction: () => {
                                window.location.hash = `#sms?id=${encodeURIComponent(convId)}`;
                            }
                        });
                    }
                }
            });
        }, (err) => {
            console.warn("[ProspectionAlertService] Conversations listener notice:", err.message);
        });
    } catch (e) {
        console.warn("[ProspectionAlertService] Setup conversations listener error:", e);
    }
}

// --- 3. SEQUENCE INSTANCES (SÉQUENCES SMS DÉBUTÉES) ---
function initSequenceInstancesListener(db) {
    const knownInstanceIds = new Set();
    let isInitialSnapshot = true;

    try {
        const q = query(collection(db, "sequence_instances"));
        onSnapshot(q, (snapshot) => {
            if (isInitialSnapshot) {
                snapshot.forEach(docSnap => knownInstanceIds.add(docSnap.id));
                isInitialSnapshot = false;
                return;
            }

            snapshot.docChanges().forEach((change) => {
                const data = change.doc.data() || {};
                const id = change.doc.id;

                if (change.type === 'added' && !knownInstanceIds.has(id)) {
                    knownInstanceIds.add(id);
                    const createdAt = data.createdAt ? new Date(data.createdAt).getTime() : Date.now();

                    if (createdAt >= sessionStartTime - 10000 && data.status === 'ACTIVE') {
                        const targetName = data.leadName || data.companyName || 'Prospect';
                        const seqName = data.sequenceName || 'Séquence IA';

                        displayProspectionAlert({
                            type: 'sequence',
                            pinned: false, // Auto-dismiss after 6s
                            title: 'Séquence SMS Démarrée',
                            leadName: targetName,
                            details: `Étape 1 envoyée via Twilio • Séquence « ${seqName} »`,
                            actionText: 'Voir Lead',
                            onAction: () => {
                                if (data.leadId) {
                                    window.location.hash = `#leads?id=${data.leadId}`;
                                } else {
                                    window.location.hash = '#leads';
                                }
                            }
                        });
                    }
                }
            });
        }, (err) => {
            console.warn("[ProspectionAlertService] Sequence instances listener notice:", err.message);
        });
    } catch (e) {
        console.warn("[ProspectionAlertService] Setup sequences listener error:", e);
    }
}

// --- 4. LEADS APPROVALS (BATCHED NOTIFICATION) ---
let pendingApprovedLeads = [];
let approvalDebounceTimer = null;

function initLeadApprovalsListener(db) {
    const knownApprovedLeadIds = new Set();
    let isInitialSnapshot = true;

    try {
        const q = query(collection(db, "leads"));
        onSnapshot(q, (snapshot) => {
            if (isInitialSnapshot) {
                snapshot.forEach(docSnap => {
                    const data = docSnap.data() || {};
                    if ((data.status || '').toUpperCase() === 'APPROVED') {
                        knownApprovedLeadIds.add(docSnap.id);
                    }
                });
                isInitialSnapshot = false;
                return;
            }

            snapshot.docChanges().forEach((change) => {
                if (change.type === 'added' || change.type === 'modified') {
                    const data = change.doc.data() || {};
                    const id = change.doc.id;
                    const status = (data.status || '').toUpperCase();

                    if (status === 'APPROVED' && !knownApprovedLeadIds.has(id)) {
                        knownApprovedLeadIds.add(id);
                        pendingApprovedLeads.push({
                            id,
                            name: data.business_name || data.name || 'Prospect'
                        });

                        // Debounce batch notifications
                        if (approvalDebounceTimer) clearTimeout(approvalDebounceTimer);
                        approvalDebounceTimer = setTimeout(() => {
                            if (pendingApprovedLeads.length === 0) return;

                            if (pendingApprovedLeads.length === 1) {
                                const lead = pendingApprovedLeads[0];
                                displayProspectionAlert({
                                    type: 'approval',
                                    pinned: false, // Auto-dismiss after 6s
                                    title: 'Prospect Approuvé',
                                    leadName: lead.name,
                                    details: `Audit IA validé. Prêt pour l'engagement par SMS/Courriel.`,
                                    actionText: 'Ouvrir Pipeline',
                                    onAction: () => {
                                        window.location.hash = '#leads';
                                    }
                                });
                            } else {
                                const count = pendingApprovedLeads.length;
                                displayProspectionAlert({
                                    type: 'approval',
                                    pinned: false, // Auto-dismiss after 6s
                                    title: `${count} Prospects Approuvés`,
                                    leadName: `Campagne de prospection`,
                                    details: `${count} entreprises qualifiées et ajoutées dans la file d'attente d'envoi.`,
                                    actionText: 'Voir les Approuvés',
                                    onAction: () => {
                                        window.location.hash = '#leads';
                                    }
                                });
                            }
                            pendingApprovedLeads = [];
                        }, 1200);
                    }
                }
            });
        }, (err) => {
            console.warn("[ProspectionAlertService] Leads approvals listener notice:", err.message);
        });
    } catch (e) {
        console.warn("[ProspectionAlertService] Setup approvals listener error:", e);
    }
}
