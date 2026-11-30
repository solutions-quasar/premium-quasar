import { db, auth } from '../firebase-config.js';
import { collection, query, where, getDocs, orderBy, onSnapshot, doc, getDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { t } from '../services/translationService.js';
import { getAuditConfig, getAuditStats, renderAuditConfigTab } from './audit.js?v=49';
import { REGIONS_LIST, INDUSTRIES_LIST, buildRegionOptionsHtml, buildIndustryOptionsHtml, runAgentJob, buildRegionChecklistField, buildRegionChecklistHtml, readTickedRegions, configRegions } from './leadhunter.js?v=46';
import { mountHunterCyclesView } from './hunter-cycles-view.js?v=1';

const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1')
    ? 'http://localhost:5000'
    : '';

let cachedSequences = [];
let sequenceSettings = {
    dryRun: true,
    adminAlertPhone: '+15062337006',
    adminAlertsEnabled: true
};
let selectedSequenceId = null;
let sequenceEditorLang = 'fr'; // 'fr' (QC / Francophone) or 'en' (Default: Rest of Canada & US)

export const DEFAULT_SEQUENCE_IDS = [
    'seq_missing_gmb_website',
    'seq_directory_only',
    'seq_no_website',
    'seq_outdated_website',
    'seq_modern_no_ai',
    'seq_social_only'
];

// -- CUSTOM SLEEK SVG ICONS (Ultra-Clean, High-Readability) --
export const SEQ_SVGS = {
    infinity: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/></svg>`,
    flask: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v7.31L4.25 19.94A2 2 0 0 0 6 23h12a2 2 0 0 0 1.75-3.06L14 9.31V2z"/><line x1="8.5" y1="2" x2="15.5" y2="2"/><line x1="10" y1="9" x2="14" y2="9"/></svg>`,
    close: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    list: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
    brain: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/></svg>`,
    radar: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 0 0 21.42 14"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.24"/><path d="M12 12h.01"/><path d="m14.5 9.5-2.5 2.5"/></svg>`,
    history: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 14 14"/></svg>`,
    bell: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
    activity: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
    send: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
    save: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`,
    restore: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>`,
    shield: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    clock: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
    check: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
    message: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
    globe: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`,
    bot: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="12" x="3" y="6" rx="2"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="8" y1="12" x2="8.01" y2="12"/><line x1="16" y1="12" x2="16.01" y2="12"/></svg>`,
    web: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
    gauge: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>`,
    share: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`,
    alertCircle: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
    stopCircle: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><rect width="6" height="6" x="9" y="9"/></svg>`,
    sparkles: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>`
};

// GSM-7 SMS segment & encoding analyzer (keeps US/CA SMS at 1 segment / lowest cost)
const SMS_GSM7_RE = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
const SMS_GSM7_EXT_RE = /[\^{}\\[~\]|€]/g;
function analyzeSmsGsm7(text) {
    const s = String(text || '');
    if (!s) return { chars: 0, segments: 1, encoding: 'GSM-7', max: 160, badChars: [] };
    if (SMS_GSM7_RE.test(s)) {
        const len = s.length + (s.match(SMS_GSM7_EXT_RE) || []).length;
        const segments = len <= 160 ? 1 : Math.ceil(len / 153);
        return { chars: len, segments, encoding: 'GSM-7', max: segments === 1 ? 160 : segments * 153, badChars: [] };
    }
    const badChars = Array.from(new Set([...s].filter(ch => !SMS_GSM7_RE.test(ch)))).slice(0, 8);
    const segments = s.length <= 70 ? 1 : Math.ceil(s.length / 67);
    return { chars: s.length, segments, encoding: 'Unicode', max: segments === 1 ? 70 : segments * 67, badChars };
}
function cleanTextForGsm7(text) {
    return String(text || '')
        .replace(/[’‘`´]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...')
        .replace(/[êë]/g, 'e').replace(/[ÊË]/g, 'E').replace(/[îï]/g, 'i').replace(/[ÎÏ]/g, 'I')
        .replace(/[ôö]/g, 'o').replace(/[Ô]/g, 'O').replace(/[ûü]/g, 'u').replace(/[Û]/g, 'U')
        .replace(/[âá]/g, 'a').replace(/[ÂÁ]/g, 'A').replace(/ç/g, 'c').replace(/œ/g, 'oe').replace(/Œ/g, 'OE')
        .replace(/\u00A0/g, ' ');
}

// Regions & Industries imported from ./leadhunter.js (single source of truth)

/**
 * Main Prospection IA Page Module (Full View)
 */
export async function initProspectionView(initialTab = 'hunter') {
    const container = document.getElementById('view-prospection');
    if (!container) return;

    container.innerHTML = `
        <div class="prospection-page-container">
            
            <!-- Unified Top Panel (Header + Integrated Tabs) -->
            <div class="prospection-top-panel">
                <div class="prospection-header-row">
                    <div style="display:flex; align-items:center; gap:14px;">
                        <div style="width:40px; height:40px; border-radius:10px; background:rgba(223,165,58,0.12); border:1px solid rgba(223,165,58,0.3); display:flex; align-items:center; justify-content:center; color:var(--gold); flex-shrink:0;">
                            ${SEQ_SVGS.infinity}
                        </div>
                        <div>
                            <div style="display:flex; align-items:center; gap:10px;">
                                <h2 style="margin:0; font-size:1.35rem; font-weight:700; color:#F8FAFC; letter-spacing:-0.3px;">Réglages IA</h2>
                            </div>
                        </div>
                    </div>

                    <!-- Right controls: Dry-Run Switch -->
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div style="display:flex; align-items:center; gap:10px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); padding:6px 14px; border-radius:20px;">
                            <span id="dry-run-status-label" style="font-size:0.82rem; font-weight:600; color:#F2C037; display:flex; align-items:center; gap:6px;">
                                ${SEQ_SVGS.flask} Mode Simulation
                            </span>
                            <label class="ai-toggle-switch sim-mode" style="position:relative; display:inline-block; width:42px; height:22px; margin:0;" title="Basculer entre Mode Simulation et Mode Réel">
                                <input type="checkbox" id="sequence-dryrun-toggle" checked>
                                <span class="ai-slider"></span>
                            </label>
                        </div>
                    </div>
                </div>

                <!-- Integrated Chronological Tabs Strip -->
                <div class="seq-tab-bar" style="background:#090B0F; padding:0 16px; overflow-x:auto;">
                    <button class="seq-tab-btn active" id="tab-btn-seq-hunter" onclick="window.switchSequenceTab('hunter')">
                        ${SEQ_SVGS.radar} Lead Hunter
                    </button>
                    <button class="seq-tab-btn" id="tab-btn-seq-audit" onclick="window.switchSequenceTab('audit')">
                        ${SEQ_SVGS.brain} Audit et SMS
                    </button>
                    <button class="seq-tab-btn" id="tab-btn-seq-list" onclick="window.switchSequenceTab('list')">
                        ${SEQ_SVGS.list} Séquences (${cachedSequences.length || 5})
                    </button>
                    <button class="seq-tab-btn" id="tab-btn-seq-instances" onclick="window.switchSequenceTab('instances')">
                        ${SEQ_SVGS.history} Monitoring & Leads
                    </button>
                    <button class="seq-tab-btn" id="tab-btn-seq-settings" onclick="window.switchSequenceTab('settings')">
                        ${SEQ_SVGS.bell} Réglages & envois
                    </button>
                    <button class="seq-tab-btn" id="tab-btn-seq-live" onclick="window.switchSequenceTab('live')">
                        ${SEQ_SVGS.activity} Flux Live
                    </button>
                </div>
            </div>

            <!-- Tab Panels Body (Full Width, Transparent Canvas) -->
            <div id="sequence-modal-body" class="prospection-body-container">
                <div style="text-align:center; padding:3rem; color:var(--text-muted);">
                    <div style="font-size:0.85rem; color:#64748B;">Chargement du module Réglages IA...</div>
                </div>
            </div>

            <!-- Page Footer Strip -->
            <div style="background:#0E1015; padding:12px 20px; border:1px solid rgba(255,255,255,0.06); border-radius:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div class="text-xs text-muted" id="sequence-footer-note" style="display:flex; align-items:center; gap:6px; font-size:0.78rem; color:#64748B;">
                    ${SEQ_SVGS.shield}
                    <span>Exclusion des franchises • Arrêt automatique dès qu'un prospect répond.</span>
                </div>
                <div style="font-size:0.75rem; color:#64748B;">
                    Solutions Quasar Inc. • Prospection B2B
                </div>
            </div>
        </div>
    `;

    // Load data
    await loadSequencesAndSettings();
    await window.switchSequenceTab(initialTab);

    // Hook DryRun toggle with native ERP confirmation modal
    const dryRunToggle = document.getElementById('sequence-dryrun-toggle');
    const dryRunLabel = document.getElementById('dry-run-status-label');
    if (dryRunToggle && dryRunLabel) {
        const updateDryRunUI = (isSim) => {
            dryRunToggle.checked = isSim;
            dryRunLabel.innerHTML = isSim
                ? `${SEQ_SVGS.flask} Mode Simulation`
                : `${SEQ_SVGS.send} Mode Réel`;
            dryRunLabel.style.color = isSim ? '#F2C037' : '#10B981';
        };

        const initialSimulation = sequenceSettings.dryRun !== false;
        updateDryRunUI(initialSimulation);

        dryRunToggle.addEventListener('click', (e) => {
            e.preventDefault();
            // Read the CURRENT truth directly from sequenceSettings
            const isCurrentlySimulation = sequenceSettings.dryRun !== false;

            if (isCurrentlySimulation) {
                // Currently in Simulation -> User wants to switch to Production Réelle (dryRun: false)
                window.showConfirmModal({
                    title: "Activer la Production Réelle ?",
                    message: "⚠️ <strong>Attention : Conséquences importantes</strong><br><br>Vous quittez le mode simulation. Tous les SMS générés par l'IA seront désormais <strong>réellement envoyés</strong> aux prospects ciblés et <strong>facturés</strong> sur vos comptes opérateurs (Twilio / Telnyx).<br><br>Souhaitez-vous confirmer le passage en mode réel ?",
                    confirmText: "Oui, passer en Réel",
                    cancelText: "Garder la Simulation",
                    onConfirm: async () => {
                        sequenceSettings.dryRun = false;
                        updateDryRunUI(false);
                        await handleSaveSettings({ dryRun: false });
                        window.showToast("🟢 Mode Réel activé : les SMS programmés seront réellement envoyés.", "success");
                    },
                    onCancel: () => {
                        updateDryRunUI(true);
                    }
                });
            } else {
                // Currently in Production Réelle -> User wants to switch to Simulation (dryRun: true)
                window.showConfirmModal({
                    title: "Activer le Mode Simulation ?",
                    message: "ℹ️ <strong>Conséquences :</strong><br><br>Aucun SMS réel ne sera transmis. Les déclenchements de séquences seront enregistrés uniquement dans les <strong>logs de simulation</strong> sans frais d'opérateur ni impact pour les clients.",
                    confirmText: "Activer la Simulation",
                    cancelText: "Annuler",
                    onConfirm: async () => {
                        sequenceSettings.dryRun = true;
                        updateDryRunUI(true);
                        await handleSaveSettings({ dryRun: true });
                        window.showToast("🟡 Mode Simulation activé : aucun SMS réel ne sera transmis.", "info");
                    },
                    onCancel: () => {
                        updateDryRunUI(false);
                    }
                });
            }
        });
    }
}

window.initProspectionView = initProspectionView;

/**
 * Legacy modal launcher: Redirects directly to the new full-page Prospection IA view
 */
export async function openSequencesConfigModal(initialTab = 'hunter') {
    window.location.hash = '#prospection';
    setTimeout(() => {
        if (window.switchSequenceTab) {
            window.switchSequenceTab(initialTab);
        }
    }, 100);
}

window.openSequencesConfigModal = openSequencesConfigModal;

/**
 * Switch tabs in the Sequences Modal
 */
window.switchSequenceTab = async (tabName) => {
    ['hunter', 'audit', 'list', 'instances', 'settings', 'live'].forEach(t => {
        const btn = document.getElementById(`tab-btn-seq-${t}`);
        if (btn) {
            btn.classList.toggle('active', t === tabName);
        }
    });

    if (tabName === 'hunter') renderHunterAutoPilotModalTab();
    if (tabName === 'audit') {
        const body = document.getElementById('sequence-modal-body');
        if (body) {
            body.innerHTML = `
                <div style="text-align:center; padding:3rem; color:var(--text-muted);">
                    <div style="font-size:0.85rem; color:#64748B;">Chargement du moteur d'audit et du System Prompt...</div>
                </div>
            `;
            await getAuditConfig();
            await renderAuditConfigTab(body);
        }
    }
    if (tabName === 'list') renderSequencesListTab();
    if (tabName === 'instances') renderSequencesInstancesTab();
    if (tabName === 'settings') renderSequencesSettingsTab();
    if (tabName === 'live') renderSequencesLiveFeedTab();
};

function formatSmsPreview(text) {
    if (!text) return '';
    return escapeHtml(text).replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, '<span style="color:#F2C037; background:rgba(223,165,58,0.18); padding:1px 6px; border-radius:4px; font-weight:700; font-family:monospace; font-size:0.82rem; border:1px solid rgba(223,165,58,0.3);">{{$1}}</span>');
}

/**
 * Load Sequences and Settings from Backend
 */
async function loadSequencesAndSettings() {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        
        // 1. Settings
        const sResp = await fetch(`${API_BASE}/api/sequences/settings`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const sData = await sResp.json();
        if (sData.success && sData.settings) {
            sequenceSettings = sData.settings;
        }

        // 2. Sequences
        const qResp = await fetch(`${API_BASE}/api/sequences`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const qData = await qResp.json();
        if (qData.success && qData.sequences) {
            cachedSequences = qData.sequences;
        }
    } catch (e) {
        console.error("Load Sequences Error:", e);
    }
}

/**
 * Tab 1: Render Sequences List in Spacious Visual Cards Studio
 */
export const CATEGORY_META = {
    'directory_only': {
        label: 'Annuaire seul',
        svg: SEQ_SVGS.list,
        color: '#60A5FA',
        badgeBg: 'rgba(96, 165, 250, 0.12)',
        badgeBorder: 'rgba(96, 165, 250, 0.28)',
        desc: 'Commerces présents uniquement sur des annuaires (Pages Jaunes, Yelp, 411).'
    },
    'missing_gmb_website': {
        label: 'Google Maps manquant',
        svg: SEQ_SVGS.globe,
        color: '#F2C037',
        badgeBg: 'rgba(242, 192, 55, 0.12)',
        badgeBorder: 'rgba(242, 192, 55, 0.3)',
        desc: 'Fiches Google Business Maps actives mais sans aucun site internet lié.'
    },
    'no_website': {
        label: 'Pas de site web',
        svg: SEQ_SVGS.web,
        color: '#EF4444',
        badgeBg: 'rgba(239, 68, 68, 0.12)',
        badgeBorder: 'rgba(239, 68, 68, 0.3)',
        desc: 'Prospects sans site web détecté sur Google Places ni réseaux sociaux.'
    },
    'outdated_website': {
        label: 'Site obsolète / lent',
        svg: SEQ_SVGS.gauge,
        color: '#F59E0B',
        badgeBg: 'rgba(245, 158, 11, 0.12)',
        badgeBorder: 'rgba(245, 158, 11, 0.3)',
        desc: 'Prospects avec un site obsolète, lent (>4s sur mobile) ou non optimisé.'
    },
    'modern_no_ai': {
        label: 'Site sans agent IA',
        svg: SEQ_SVGS.bot,
        color: '#38BDF8',
        badgeBg: 'rgba(56, 189, 248, 0.12)',
        badgeBorder: 'rgba(56, 189, 248, 0.3)',
        desc: 'Sites contemporains sans répondeur automatique IA ni qualification 24/7.'
    },
    'social_only': {
        label: 'Réseaux sociaux seuls',
        svg: SEQ_SVGS.share,
        color: '#C084FC',
        badgeBg: 'rgba(192, 132, 252, 0.12)',
        badgeBorder: 'rgba(192, 132, 252, 0.3)',
        desc: 'Commerces actifs sur Instagram ou Facebook sans vitrine web officielle pour convertir.'
    },
    'custom': {
        label: 'Sur-mesure / Autre',
        svg: SEQ_SVGS.sparkles,
        color: '#34D399',
        badgeBg: 'rgba(52, 211, 153, 0.12)',
        badgeBorder: 'rgba(52, 211, 153, 0.3)',
        desc: 'Séquence personnalisée pour un secteur ou une campagne sur-mesure.'
    }
};

export const STANDARD_DELAYS = [
    { value: 0.033, label: '2 minutes (Double SMS)' },
    { value: 0.05, label: '3 minutes' },
    { value: 0.25, label: '15-20 minutes' },
    { value: 0.5, label: '30 minutes' },
    { value: 1, label: '1 heure' },
    { value: 2, label: '2 heures' },
    { value: 24, label: 'J+1 (24 heures)' },
    { value: 48, label: 'J+2 (48 heures)' },
    { value: 72, label: 'J+3 (72 heures)' },
    { value: 168, label: 'J+7 (1 semaine)' },
    { value: 192, label: 'J+8 (8 jours)' },
    { value: 336, label: 'J+14 (2 semaines)' },
    { value: 480, label: 'J+20 (20 jours)' },
    { value: 600, label: 'J+25 (25 jours)' },
    { value: 720, label: 'J+30 (1 mois)' },
    { value: 1440, label: 'J+60 (2 mois)' },
    { value: 2160, label: 'J+90 (3 mois)' },
    { value: 2880, label: 'J+120 (4 mois)' },
    { value: 4320, label: 'J+180 (6 mois)' }
];

export const STEP_PURPOSES = [
    { label: 'Prise de contact & Salutation', color: '#60A5FA' },
    { label: 'Question directe (Double SMS)', color: 'var(--gold)' },
    { label: 'Relance Valeur & Solution', color: '#38BDF8' },
    { label: 'Démo & Preuve Récente', color: '#C084FC' },
    { label: 'Clôture Courtoisie', color: '#94A3B8' },
    { label: 'Suivi Trimestriel (Mois +2)', color: '#34D399' },
    { label: 'Prise de Nouvelles (Mois +3)', color: '#F472B6' },
    { label: 'Relance Long Terme (Mois +4)', color: '#FB923C' },
    { label: 'Check-in Semestriel (Mois +6)', color: '#818CF8' }
];

export const COUNTRY_MAP = {
    'ALL': { label: 'Canada & USA (Tous)', flag: '🇨🇦🇺🇸', short: 'CA / US' },
    'CA': { label: 'Canada (QC & autres)', flag: '🇨🇦', short: 'Canada' },
    'US': { label: 'États-Unis (USA)', flag: '🇺🇸', short: 'USA' }
};

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Render an individual sequence card in the catalog
 */
let activeCountrySectionFilter = 'ALL_SECTIONS';

/**
 * Filter sequence catalog by country pill
 */
window.filterSequenceCountrySection = (filterKey) => {
    activeCountrySectionFilter = filterKey;
    renderSequencesListTab();
};

/**
 * Quick change sequence country directly from catalog card
 */
window.changeCardCountry = async (seqId, newCountry, event) => {
    if (event) event.stopPropagation();
    const seq = cachedSequences.find(s => s.id === seqId);
    if (!seq) return;

    const oldCountry = seq.targetCountry || 'ALL';
    if (oldCountry === newCountry) return;

    seq.targetCountry = newCountry;
    const countryInfo = COUNTRY_MAP[newCountry] || COUNTRY_MAP['ALL'];

    try {
        window.showToast(`Attribution au pays : ${countryInfo.label}...`, "info");
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(seq)
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast(`✓ Séquence "${seq.name}" déplacée vers ${countryInfo.flag} ${countryInfo.short} !`, "success");
            renderSequencesListTab();
        } else {
            throw new Error(data.error || "Erreur de mise à jour");
        }
    } catch (e) {
        seq.targetCountry = oldCountry;
        window.showToast(`Erreur : ${e.message}`, "error");
        renderSequencesListTab();
    }
};

/**
 * 1-Click Clone Universal Sequence into a specific Country (Canada or USA)
 */
window.cloneUniversalForCountry = async (targetCountry) => {
    const universalSeqs = cachedSequences.filter(s => !s.targetCountry || s.targetCountry === 'ALL');
    if (universalSeqs.length === 0) {
        return window.openCreateSequenceModal(targetCountry);
    }

    const countryInfo = COUNTRY_MAP[targetCountry] || { label: targetCountry, flag: '' };
    
    // Choose first universal sequence to clone
    const sourceSeq = universalSeqs[0];
    const newId = `seq_${sourceSeq.targetCategory || 'custom'}_${Date.now()}`;
    const newName = `${sourceSeq.name} (${targetCountry === 'CA' ? 'Canada / QC' : 'USA'})`;

    const clonedSteps = (sourceSeq.steps || []).map((st, i) => ({
        stepNumber: i + 1,
        delayHours: st.delayHours,
        template: st.template || '',
        template_en: st.template_en || '',
        ...(st.channel === 'email' ? { channel: 'email', subject: st.subject || '', subject_en: st.subject_en || '' } : {})
    }));

    const newSeq = {
        id: newId,
        name: newName,
        targetCategory: sourceSeq.targetCategory || 'custom',
        targetCountry: targetCountry,
        description: `Variante dédiée pour ${countryInfo.label}.`,
        active: true,
        isCustom: true,
        steps: clonedSteps
    };

    try {
        window.showToast(`Création de la variante dédiée pour ${countryInfo.flag} ${countryInfo.label}...`, "info");
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(newSeq)
        });
        const data = await resp.json();
        if (data.success) {
            cachedSequences.push(newSeq);
            renderSequencesListTab();
            window.showToast(`✓ Séquence "${newName}" créée avec succès !`, "success");
            window.openSequenceEditorModal(newSeq.id);
        } else {
            throw new Error(data.error || "Erreur lors du clonage");
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
    }
};

/**
 * Render an individual sequence card in the catalog
 */
function renderSequenceCard(seq) {
    const isDefault = DEFAULT_SEQUENCE_IDS.includes(seq.id);
    const meta = CATEGORY_META[seq.targetCategory] || CATEGORY_META['custom'] || { label: 'Sur-mesure', color: '#38BDF8', badgeBg: 'rgba(56,189,248,0.12)', badgeBorder: 'rgba(56,189,248,0.3)', desc: '' };
    const country = COUNTRY_MAP[seq.targetCountry || 'ALL'] || COUNTRY_MAP['ALL'];
    const stepCount = seq.steps?.length || 0;
    const firstStepText = seq.steps?.[0]?.template || seq.steps?.[0]?.template_en || '';
    const firstStepSnippet = firstStepText ? (firstStepText.slice(0, 95) + (firstStepText.length > 95 ? '...' : '')) : '(Message vide)';

    return `
    <div class="seq-catalog-card" onclick="window.openSequenceEditorModal('${seq.id}')" title="Cliquer pour éditer cette séquence">
        <!-- Card Top Bar: Badges & Inline Country Selector -->
        <div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <!-- Category Pill -->
                    <span style="font-size:0.72rem; font-weight:700; color:${meta.color}; background:${meta.badgeBg}; border:1px solid ${meta.badgeBorder}; padding:2px 8px; border-radius:6px; display:inline-flex; align-items:center; gap:5px;">
                        ${meta.svg || ''}
                        <span>${escapeHtml(meta.label)}</span>
                    </span>

                    <!-- Inline Country Selector Dropdown -->
                    <div onclick="event.stopPropagation()" style="display:inline-flex; align-items:center;">
                        <select class="seq-card-country-select" onchange="window.changeCardCountry('${seq.id}', this.value, event)" title="Changer le pays d'attribution">
                            <option value="ALL" ${(!seq.targetCountry || seq.targetCountry === 'ALL') ? 'selected' : ''}>🇨🇦🇺🇸 CA & US</option>
                            <option value="CA" ${seq.targetCountry === 'CA' ? 'selected' : ''}>🇨🇦 Canada</option>
                            <option value="US" ${seq.targetCountry === 'US' ? 'selected' : ''}>🇺🇸 USA</option>
                        </select>
                    </div>
                </div>

                <!-- Native vs Custom Tag -->
                ${isDefault ? `
                    <span style="font-size:0.65rem; font-weight:700; color:#94A3B8; background:rgba(255,255,255,0.06); padding:2px 6px; border-radius:4px;">NATIF</span>
                ` : `
                    <span style="font-size:0.65rem; font-weight:700; color:#38BDF8; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.3); padding:2px 6px; border-radius:4px;">SUR-MESURE</span>
                `}
            </div>

            <!-- Card Title -->
            <div style="font-size:1.05rem; font-weight:700; color:#F8FAFC; margin-bottom:6px; line-height:1.3;">
                ${escapeHtml(seq.name)}
            </div>

            <!-- Card Description -->
            <div style="font-size:0.8rem; color:#94A3B8; line-height:1.45; min-height:36px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">
                ${escapeHtml(seq.description || meta.desc || '')}
            </div>
        </div>

        <!-- Card Middle: Steps Snippet Box -->
        <div style="background:#090B0F; border:1px solid rgba(255,255,255,0.05); border-radius:8px; padding:10px 12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.72rem; margin-bottom:5px;">
                <span style="font-weight:700; color:var(--gold); display:flex; align-items:center; gap:4px;">
                    ${SEQ_SVGS.clock} ${stepCount} étapes programmées
                </span>
                <span style="color:#64748B;">Étape 1 :</span>
            </div>
            <div style="font-size:0.78rem; color:#94A3B8; font-style:italic; line-height:1.4; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">
                "${escapeHtml(firstStepSnippet)}"
            </div>
        </div>

        <!-- Card Bottom: Actions Bar -->
        <div style="display:flex; justify-content:space-between; align-items:center; padding-top:10px; border-top:1px solid rgba(255,255,255,0.06);" onclick="event.stopPropagation()">
            <div style="display:flex; align-items:center; gap:8px;">
                <button type="button" class="lead-action-btn primary" onclick="window.openSequenceEditorModal('${seq.id}')" style="font-size:0.78rem; padding:4px 12px; background:rgba(223,165,58,0.15); border-color:var(--gold); color:var(--gold); font-weight:600; display:inline-flex; align-items:center; gap:5px;">
                    <span class="material-icons" style="font-size:15px;">edit</span> Éditer
                </button>
                <button type="button" class="lead-action-btn" onclick="window.duplicateSequenceFromList('${seq.id}', event)" title="Dupliquer (clone 1-clic)" style="font-size:0.78rem; padding:4px 10px; display:inline-flex; align-items:center; gap:5px;">
                    <span class="material-icons" style="font-size:14px;">content_copy</span> Dupliquer
                </button>
            </div>

            <div>
                ${!isDefault ? `
                    <button type="button" class="lead-action-btn danger" onclick="window.deleteSequenceFromList('${seq.id}', event)" title="Supprimer la séquence" style="font-size:0.75rem; padding:4px 8px; color:#EF4444; border-color:rgba(239,68,68,0.3); background:rgba(239,68,68,0.06);">
                        <span class="material-icons" style="font-size:15px;">delete</span>
                    </button>
                ` : `
                    <span style="font-size:0.7rem; color:#64748B; font-weight:500;">Natif ERP</span>
                `}
            </div>
        </div>
    </div>
    `;
}

/**
 * Tab 1: Render Sequences Catalog (Organized by Distinct, High-Visibility Country Sections)
 */
function renderSequencesListTab() {
    const body = document.getElementById('sequence-modal-body');
    if (!body) return;

    if (!cachedSequences || cachedSequences.length === 0) {
        body.innerHTML = `
            <div style="text-align:center; padding:3rem; color:var(--text-muted);">
                <div style="font-size:1rem; font-weight:600; color:#CBD5E1;">Aucune séquence chargée</div>
                <div class="text-xs text-muted" style="margin-top:4px;">Impossible de récupérer les séquences depuis le serveur.</div>
                <button class="lead-action-btn" onclick="loadSequencesAndSettings().then(() => renderSequencesListTab())" style="margin-top:14px;">
                    ${SEQ_SVGS.restore} Réessayer
                </button>
            </div>
        `;
        return;
    }

    const tabBtn = document.getElementById('tab-btn-seq-list');
    if (tabBtn) {
        tabBtn.innerHTML = `${SEQ_SVGS.list} Séquences (${cachedSequences.length})`;
    }

    const caCount = cachedSequences.filter(s => s.targetCountry === 'CA').length;
    const usCount = cachedSequences.filter(s => s.targetCountry === 'US').length;
    const allCount = cachedSequences.filter(s => !s.targetCountry || s.targetCountry === 'ALL').length;

    const usNum = sequenceSettings.usTelnyxPhone || '+18327436292';
    const caNum = sequenceSettings.caTwilioPhone || '+18193002831';
    const fmtNum = (p) => {
        const d = String(p || '').replace(/\D/g, '').replace(/^1/, '');
        return d.length === 10 ? `+1 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p;
    };

    // Structured Country Sections: Canada, USA, and North America (Universal)
    const COUNTRY_SECTIONS = [
        {
            key: 'CA',
            title: 'Canada (Québec & Provinces Canadiennes)',
            subtitle: 'Séquences ciblées en français québécois & stricte conformité Loi 25 / CRTC',
            flag: '🇨🇦',
            accentColor: '#EF4444',
            bgGradient: 'linear-gradient(90deg, rgba(239,68,68,0.08) 0%, rgba(13,17,23,0) 100%)',
            badgeColor: '#EF4444',
            badgeBg: 'rgba(239,68,68,0.12)',
            badgeBorder: 'rgba(239,68,68,0.35)',
            complianceBadge: '🍁 Loi 25 & CRTC • Bilingue QC/CAN',
            carrierBadge: `📡 Twilio Canada · ${fmtNum(caNum)}`,
            filterMatch: (s) => s.targetCountry === 'CA'
        },
        {
            key: 'US',
            title: 'États-Unis (Marché Américain - USA)',
            subtitle: 'Séquences dédiées en anglais américain avec clauses de conformité TCPA & 10DLC',
            flag: '🇺🇸',
            accentColor: '#38BDF8',
            bgGradient: 'linear-gradient(90deg, rgba(56,189,248,0.08) 0%, rgba(13,17,23,0) 100%)',
            badgeColor: '#38BDF8',
            badgeBg: 'rgba(56,189,248,0.12)',
            badgeBorder: 'rgba(56,189,248,0.35)',
            complianceBadge: '🦅 TCPA & 10DLC • US English',
            carrierBadge: `📡 Telnyx USA · ${fmtNum(usNum)}`,
            filterMatch: (s) => s.targetCountry === 'US'
        },
        {
            key: 'ALL',
            title: 'Amérique du Nord (Canada & USA - Séquences Universelles)',
            subtitle: 'Séquences multi-marchés bilingues déployées selon le fuseau horaire du prospect',
            flag: '🇨🇦 🇺🇸',
            accentColor: 'var(--gold)',
            bgGradient: 'linear-gradient(90deg, rgba(223,165,58,0.08) 0%, rgba(13,17,23,0) 100%)',
            badgeColor: 'var(--gold)',
            badgeBg: 'rgba(223,165,58,0.12)',
            badgeBorder: 'rgba(223,165,58,0.35)',
            complianceBadge: '🌐 Multi-Fuseaux • Bilingue FR / EN',
            carrierBadge: `📡 Auto-Routing : 🇺🇸 Telnyx (${usNum}) / 🇨🇦 Twilio (${caNum})`,
            filterMatch: (s) => !s.targetCountry || s.targetCountry === 'ALL'
        }
    ];

    // Filter displayed sections if user clicked a country pill
    const displayedSections = activeCountrySectionFilter === 'ALL_SECTIONS'
        ? COUNTRY_SECTIONS
        : COUNTRY_SECTIONS.filter(sec => sec.key === activeCountrySectionFilter);

    body.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:24px;">
            <!-- Top Catalog Header Bar -->
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:14px; background:#12151B; border:1px solid rgba(255,255,255,0.08); border-radius:14px; padding:16px 22px; box-shadow:0 4px 18px rgba(0,0,0,0.35);">
                <div>
                    <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
                        <h3 style="margin:0; font-size:1.15rem; font-weight:700; color:#F8FAFC;">Catalogue des Séquences SMS</h3>
                        <span style="font-size:0.75rem; font-weight:700; color:var(--gold); background:rgba(223,165,58,0.12); border:1px solid rgba(223,165,58,0.3); padding:2px 10px; border-radius:12px;">
                            ${cachedSequences.length} actives au total
                        </span>
                    </div>
                    <div style="font-size:0.8rem; color:#94A3B8; margin-top:4px;">
                        Les séquences sont réparties ci-dessous par pays avec sections dédiées. Cliquez sur une carte pour ouvrir le Grand Studio d'édition.
                    </div>
                </div>

                <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
                    <div style="font-size:0.75rem; color:#64748B; display:flex; align-items:center; gap:5px;">
                        ${SEQ_SVGS.shield}
                        <span>Arrêt sur réponse • Franchises exclues • Respect TCPA</span>
                    </div>
                    <button type="button" class="lead-action-btn primary" onclick="window.openCreateSequenceModal('ALL')" style="padding:7px 18px; font-size:0.82rem; border-color:var(--gold); color:var(--gold); background:rgba(223,165,58,0.15); display:inline-flex; align-items:center; gap:6px; font-weight:700;">
                        <span style="font-size:16px; font-weight:900;">+</span> Nouvelle séquence
                    </button>
                </div>
            </div>

            <!-- Country Switcher Navigation Pills -->
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:4px 0;">
                <span style="font-size:0.75rem; font-weight:700; color:#64748B; text-transform:uppercase; letter-spacing:0.4px; margin-right:4px;">Afficher :</span>
                <button type="button" class="seq-country-filter-pill ${activeCountrySectionFilter === 'ALL_SECTIONS' ? 'active' : ''}" onclick="window.filterSequenceCountrySection('ALL_SECTIONS')">
                    <span>🌐 Toutes les sections</span>
                    <span style="font-size:0.7rem; opacity:0.85; padding:1px 6px; border-radius:10px; background:rgba(255,255,255,0.08);">${cachedSequences.length}</span>
                </button>
                <button type="button" class="seq-country-filter-pill ${activeCountrySectionFilter === 'CA' ? 'active' : ''}" onclick="window.filterSequenceCountrySection('CA')">
                    <span>🇨🇦 Canada</span>
                    <span style="font-size:0.7rem; opacity:0.85; padding:1px 6px; border-radius:10px; background:${caCount > 0 ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.08)'}; color:${caCount > 0 ? '#EF4444' : 'inherit'}; font-weight:700;">${caCount}</span>
                </button>
                <button type="button" class="seq-country-filter-pill ${activeCountrySectionFilter === 'US' ? 'active' : ''}" onclick="window.filterSequenceCountrySection('US')">
                    <span>🇺🇸 États-Unis</span>
                    <span style="font-size:0.7rem; opacity:0.85; padding:1px 6px; border-radius:10px; background:${usCount > 0 ? 'rgba(56,189,248,0.2)' : 'rgba(255,255,255,0.08)'}; color:${usCount > 0 ? '#38BDF8' : 'inherit'}; font-weight:700;">${usCount}</span>
                </button>
                <button type="button" class="seq-country-filter-pill ${activeCountrySectionFilter === 'ALL' ? 'active' : ''}" onclick="window.filterSequenceCountrySection('ALL')">
                    <span>🇨🇦🇺🇸 Amérique du Nord</span>
                    <span style="font-size:0.7rem; opacity:0.85; padding:1px 6px; border-radius:10px; background:${allCount > 0 ? 'rgba(223,165,58,0.2)' : 'rgba(255,255,255,0.08)'}; color:${allCount > 0 ? 'var(--gold)' : 'inherit'}; font-weight:700;">${allCount}</span>
                </button>
            </div>

            <!-- Distinct, High-Visibility Country Sections Stack -->
            ${displayedSections.map(section => {
                const groupSeqs = cachedSequences.filter(section.filterMatch);
                return `
                <div class="seq-country-section" style="border-left:5px solid ${section.accentColor}; background:${section.bgGradient};">
                    
                    <!-- Section Banner -->
                    <div class="seq-country-banner">
                        <div style="display:flex; align-items:center; gap:16px;">
                            <div class="seq-country-flag-tile">
                                ${section.flag}
                            </div>
                            <div>
                                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                                    <h4 style="margin:0; font-size:1.2rem; font-weight:800; color:#F8FAFC; letter-spacing:-0.2px;">${section.title}</h4>
                                    <span style="font-size:0.72rem; font-weight:700; color:${section.badgeColor}; background:${section.badgeBg}; border:1px solid ${section.badgeBorder}; padding:2px 10px; border-radius:12px;">
                                        ${groupSeqs.length} séquence${groupSeqs.length > 1 ? 's' : ''} active${groupSeqs.length > 1 ? 's' : ''}
                                    </span>
                                    <span style="font-size:0.72rem; font-weight:600; color:#94A3B8; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); padding:2px 8px; border-radius:12px;">
                                        ${section.complianceBadge}
                                    </span>
                                    <span style="font-size:0.72rem; font-weight:700; color:${section.badgeColor}; background:rgba(255,255,255,0.03); border:1px solid ${section.badgeBorder}; padding:2px 8px; border-radius:12px;">
                                        ${section.carrierBadge}
                                    </span>
                                </div>
                                <div style="font-size:0.8rem; color:#94A3B8; margin-top:4px;">
                                    ${section.subtitle}
                                </div>
                            </div>
                        </div>

                        <!-- Section Quick Action -->
                        <div style="display:flex; align-items:center; gap:8px;">
                            <button type="button" class="lead-action-btn" onclick="window.openCreateSequenceModal('${section.key}')" style="font-size:0.78rem; padding:6px 14px; display:inline-flex; align-items:center; gap:6px; border-color:${section.badgeBorder}; background:${section.badgeBg}; color:#F8FAFC; font-weight:600;">
                                <span class="material-icons" style="font-size:16px; color:${section.badgeColor};">add_circle_outline</span>
                                <span>Ajouter pour ${section.key === 'ALL' ? 'CA & US' : (section.key === 'CA' ? 'le Canada' : 'les USA')}</span>
                            </button>
                        </div>
                    </div>

                    <!-- Cards Grid or Proactive Helper Box -->
                    ${groupSeqs.length > 0 ? `
                        <div class="seq-catalog-grid" style="margin-top:4px;">
                            ${groupSeqs.map(renderSequenceCard).join('')}
                        </div>
                    ` : `
                        <div style="background:rgba(0,0,0,0.35); border:1px dashed rgba(255,255,255,0.12); border-radius:12px; padding:28px 24px; text-align:center; display:flex; flex-direction:column; align-items:center; gap:12px; margin-top:4px;">
                            <div style="width:44px; height:44px; border-radius:50%; background:${section.badgeBg}; border:1px solid ${section.badgeBorder}; display:flex; align-items:center; justify-content:center; color:${section.badgeColor}; font-size:1.4rem;">
                                ${section.flag}
                            </div>
                            <div>
                                <div style="font-size:0.95rem; font-weight:700; color:#F8FAFC;">
                                    ${section.key === 'CA' ? 'Couverture automatique active pour le Canada' : (section.key === 'US' ? 'Couverture automatique active pour les USA' : 'Aucune séquence dans cette section')}
                                </div>
                                <div style="font-size:0.78rem; color:#94A3B8; max-width:620px; margin:6px auto 0; line-height:1.5;">
                                    ${section.key === 'CA'
                                        ? "Vos prospects canadiens sont actuellement pris en charge par les <strong>séquences universelles Amérique du Nord</strong> ci-dessous (détection du français québécois & conformité Loi 25). Vous pouvez créer ou cloner une séquence 100% exclusive au Canada pour cibler des particularités locales."
                                        : "Vos prospects américains sont actuellement pris en charge par les <strong>séquences universelles Amérique du Nord</strong> ci-dessous (déploiement en anglais américain & clauses TCPA). Vous pouvez créer ou cloner une séquence 100% exclusive aux USA."}
                                </div>
                            </div>
                            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-top:6px;">
                                <button type="button" class="lead-action-btn primary" onclick="window.cloneUniversalForCountry('${section.key}')" style="font-size:0.8rem; padding:7px 18px; background:rgba(223,165,58,0.15); border-color:var(--gold); color:var(--gold); font-weight:700; display:inline-flex; align-items:center; gap:6px;">
                                    <span class="material-icons" style="font-size:16px;">content_copy</span>
                                    <span>Cloner une séquence pour ${section.key === 'CA' ? 'le Canada' : 'les USA'}</span>
                                </button>
                                <button type="button" class="lead-action-btn" onclick="window.openCreateSequenceModal('${section.key}')" style="font-size:0.8rem; padding:7px 16px; display:inline-flex; align-items:center; gap:6px;">
                                    <span class="material-icons" style="font-size:16px;">add</span>
                                    <span>Créer une nouvelle séquence vierge</span>
                                </button>
                            </div>
                        </div>
                    `}
                </div>
                `;
            }).join('')}

            <!-- Bottom Footnote Bar -->
            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); border-radius:10px; padding:12px 18px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div style="display:flex; align-items:center; gap:8px; font-size:0.78rem; color:#94A3B8;">
                    ${SEQ_SVGS.check}
                    <span>L'IA route automatiquement chaque prospect vers la séquence adéquate selon le pays de sa fiche Google Maps et l'audit technique.</span>
                </div>
                <div style="font-size:0.75rem; color:#64748B;">
                    Variables dynamiques disponibles : {{name}}, {{company}}, {{city}}, {{industry}}
                </div>
            </div>
        </div>
    `;
}

/**
 * Open Grand Studio Modal for Sequence Editing
 */
window.openSequenceEditorModal = (sequenceId) => {
    selectedSequenceId = sequenceId;
    const seq = cachedSequences.find(s => s.id === sequenceId) || cachedSequences[0];
    if (!seq) return;

    // Remove any previously open editor modal
    const existing = document.getElementById('sequence-editor-modal');
    if (existing) existing.remove();

    const isDefaultSequence = DEFAULT_SEQUENCE_IDS.includes(seq.id);

    const modalHtml = `
    <div id="sequence-editor-modal" class="seq-modal-overlay">
        <div class="seq-modal-window">
            
            <!-- Modal Header (Pinned) -->
            <div class="seq-modal-header">
                <div style="display:flex; align-items:center; gap:10px; flex:1; min-width:320px; flex-wrap:wrap;">
                    <!-- Editable Name Input -->
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="material-icons" style="font-size:22px; color:var(--gold);">auto_fix_high</span>
                        <input type="text" id="seq-modal-edit-name" value="${escapeHtml(seq.name)}" placeholder="Nom de la séquence" style="background:#090B0F; border:1px solid rgba(255,255,255,0.12); color:#F8FAFC; font-size:1.05rem; font-weight:700; padding:6px 12px; border-radius:8px; min-width:280px; outline:none; transition:border-color 0.2s;" onfocus="this.style.borderColor='var(--gold)';" onblur="this.style.borderColor='rgba(255,255,255,0.12)';" onchange="window.updateSequenceName(this.value)">
                    </div>

                    <!-- Target Category Dropdown -->
                    <div style="display:inline-flex; align-items:center; gap:5px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); padding:4px 10px; border-radius:8px;">
                        <span style="font-size:0.75rem; color:#94A3B8; font-weight:600;">Type :</span>
                        <select id="seq-modal-target-category" class="seq-country-select" onchange="window.updateSequenceCategory(this.value)" style="background:transparent; border:none; color:#F8FAFC; font-size:0.8rem; font-weight:600; outline:none; cursor:pointer;">
                            <option value="directory_only" ${seq.targetCategory === 'directory_only' ? 'selected' : ''}>Annuaire seul</option>
                            <option value="missing_gmb_website" ${seq.targetCategory === 'missing_gmb_website' ? 'selected' : ''}>Google Maps manquant</option>
                            <option value="no_website" ${seq.targetCategory === 'no_website' ? 'selected' : ''}>Pas de site web</option>
                            <option value="outdated_website" ${seq.targetCategory === 'outdated_website' ? 'selected' : ''}>Site obsolète</option>
                            <option value="modern_no_ai" ${seq.targetCategory === 'modern_no_ai' ? 'selected' : ''}>Sans agent IA</option>
                            <option value="social_only" ${seq.targetCategory === 'social_only' ? 'selected' : ''}>Réseaux seuls</option>
                            <option value="custom" ${seq.targetCategory === 'custom' ? 'selected' : ''}>Sur-mesure / Autre</option>
                        </select>
                    </div>

                    <!-- Target Country Dropdown -->
                    <div style="display:inline-flex; align-items:center; gap:5px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); padding:4px 10px; border-radius:8px;">
                        <span style="font-size:0.75rem; color:#94A3B8; font-weight:600;">Pays :</span>
                        <select id="seq-modal-target-country" class="seq-country-select" onchange="window.updateSequenceCountry(this.value)" style="background:transparent; border:none; color:#F8FAFC; font-size:0.8rem; font-weight:600; outline:none; cursor:pointer;">
                            <option value="ALL" ${(!seq.targetCountry || seq.targetCountry === 'ALL') ? 'selected' : ''}>🇨🇦🇺🇸 CA & US (Tous)</option>
                            <option value="CA" ${seq.targetCountry === 'CA' ? 'selected' : ''}>🇨🇦 Canada (QC & autres)</option>
                            <option value="US" ${seq.targetCountry === 'US' ? 'selected' : ''}>🇺🇸 USA</option>
                        </select>
                    </div>
                </div>

                <!-- Center: Language Switcher -->
                <div style="display:flex; align-items:center; gap:6px; background:#0B0E14; border:1px solid rgba(255,255,255,0.08); padding:3px; border-radius:8px;">
                    <button type="button" id="btn-lang-fr" onclick="window.switchSequenceEditorLang('fr')" style="border:none; border-radius:6px; padding:5px 12px; font-size:0.75rem; font-weight:600; cursor:pointer; background:${sequenceEditorLang === 'fr' ? 'rgba(223,165,58,0.2)' : 'transparent'}; color:${sequenceEditorLang === 'fr' ? 'var(--gold)' : '#94A3B8'}; border:1px solid ${sequenceEditorLang === 'fr' ? 'rgba(223,165,58,0.35)' : 'transparent'}; display:flex; align-items:center; gap:6px; transition:all 0.2s ease;">
                        <span>🇨🇦</span>
                        <span>Français (Québec)</span>
                    </button>
                    <button type="button" id="btn-lang-en" onclick="window.switchSequenceEditorLang('en')" style="border:none; border-radius:6px; padding:5px 12px; font-size:0.75rem; font-weight:600; cursor:pointer; background:${sequenceEditorLang === 'en' ? 'rgba(56,189,248,0.2)' : 'transparent'}; color:${sequenceEditorLang === 'en' ? '#38BDF8' : '#94A3B8'}; border:1px solid ${sequenceEditorLang === 'en' ? 'rgba(56,189,248,0.35)' : 'transparent'}; display:flex; align-items:center; gap:6px; transition:all 0.2s ease;">
                        <span>🇺🇸🇨🇦</span>
                        <span>English (Canada & USA)</span>
                    </button>
                </div>

                <!-- Right Header Actions -->
                <div style="display:flex; align-items:center; gap:8px;">
                    <button type="button" class="lead-action-btn" onclick="window.duplicateCurrentSequence()" title="Dupliquer cette séquence" style="font-size:0.78rem; display:inline-flex; align-items:center; gap:5px; padding:6px 12px;">
                        <span class="material-icons" style="font-size:15px;">content_copy</span> Dupliquer
                    </button>
                    <button type="button" id="btn-resync-current-seq" class="lead-action-btn" onclick="window.resyncCurrentSequenceLeads()" title="Enregistre puis applique ce contenu aux leads déjà dans cette séquence (étapes non envoyées seulement)" style="font-size:0.78rem; display:inline-flex; align-items:center; gap:5px; padding:6px 12px;">
                        <span class="material-icons" style="font-size:15px;">sync</span> Appliquer aux leads
                    </button>
                    ${isDefaultSequence ? `
                        <button type="button" class="lead-action-btn" onclick="window.resetCurrentSequence()" title="Rétablir le modèle initial" style="font-size:0.78rem; display:inline-flex; align-items:center; gap:5px; padding:6px 12px;">
                            ${SEQ_SVGS.restore} Rétablir
                        </button>
                    ` : `
                        <button type="button" class="lead-action-btn" onclick="window.deleteCurrentSequence()" title="Supprimer cette séquence" style="font-size:0.78rem; color:#EF4444; border-color:rgba(239,68,68,0.3); background:rgba(239,68,68,0.06); display:inline-flex; align-items:center; gap:5px; padding:6px 12px;">
                            ${SEQ_SVGS.close} Supprimer
                        </button>
                    `}
                    <button type="button" id="btn-save-current-seq" class="lead-action-btn primary" onclick="window.saveCurrentSequence()" style="background:rgba(223,165,58,0.18); border-color:var(--gold); color:var(--gold); font-weight:700; font-size:0.8rem; display:inline-flex; align-items:center; gap:6px; padding:6px 16px;">
                        ${SEQ_SVGS.save} Enregistrer
                    </button>
                    <button type="button" onclick="window.closeSequenceEditorModal()" style="background:transparent; border:none; color:#94A3B8; cursor:pointer; padding:6px; display:inline-flex; align-items:center; justify-content:center; border-radius:6px; margin-left:4px;" title="Fermer le studio (Échap)">
                        <span class="material-icons" style="font-size:20px;">close</span>
                    </button>
                </div>
            </div>

            <!-- Modal Toolbar (Pinned) -->
            <div class="seq-modal-toolbar">
                <!-- Editable Description -->
                <div style="flex:1; min-width:280px; max-width:650px;">
                    <input type="text" id="seq-modal-edit-desc" value="${escapeHtml(seq.description || '')}" placeholder="Description / rôle de la séquence..." style="background:transparent; border:none; border-bottom:1px dashed rgba(255,255,255,0.15); color:#94A3B8; font-size:0.82rem; padding:4px 6px; width:100%; outline:none;" onchange="window.updateSequenceDescription(this.value)">
                </div>

                <!-- Info Badges & Accordion Controls -->
                <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:12px; font-size:0.75rem; color:#64748B;">
                        <span style="display:flex; align-items:center; gap:4px;">
                            ${SEQ_SVGS.clock} Auto post-audit
                        </span>
                        <span style="display:flex; align-items:center; gap:4px;">
                            ${SEQ_SVGS.stopCircle} Stop immédiat si réponse
                        </span>
                        <span style="display:flex; align-items:center; gap:4px;">
                            ${SEQ_SVGS.globe} 09h-18h local
                        </span>
                    </div>

                    <div style="display:flex; align-items:center; gap:5px; border-left:1px solid rgba(255,255,255,0.08); padding-left:12px;">
                        <button type="button" class="lead-action-btn" onclick="window.collapseAllSteps(true)" style="padding:4px 9px; font-size:0.72rem; display:flex; align-items:center; gap:4px;" title="Replier toutes les cartes">
                            <span class="material-icons" style="font-size:14px;">unfold_less</span> Replier tout
                        </button>
                        <button type="button" class="lead-action-btn" onclick="window.collapseAllSteps(false)" style="padding:4px 9px; font-size:0.72rem; display:flex; align-items:center; gap:4px;" title="Déplier toutes les cartes">
                            <span class="material-icons" style="font-size:14px;">unfold_more</span> Déplier tout
                        </button>
                        <button type="button" class="lead-action-btn" onclick="window.addNewSequenceStep()" style="background:rgba(223,165,58,0.12); border-color:rgba(223,165,58,0.35); color:var(--gold); font-weight:600; font-size:0.75rem; padding:4px 12px; display:flex; align-items:center; gap:5px;">
                            <span class="material-icons" style="font-size:15px;">add_circle</span> Ajouter une étape
                        </button>
                    </div>
                </div>
            </div>

            <!-- Per-sequence AI agent script: used when a prospect replies to this sequence -->
            <details class="seq-ai-script-panel" ${seq.aiScript ? 'open' : ''} style="margin:0 22px; padding:10px 14px; border:1px solid rgba(139,92,246,0.3); border-radius:10px; background:rgba(139,92,246,0.06);">
                <summary style="cursor:pointer; font-size:0.8rem; font-weight:700; color:#C4B5FD; display:flex; align-items:center; gap:6px;">
                    <span class="material-icons" style="font-size:16px;">smart_toy</span>
                    Script de l'agent IA pour cette séquence
                    <span id="seq-ai-script-badge" style="font-weight:500; color:${seq.aiScript ? '#34D399' : '#64748B'}; font-size:0.72rem;">${seq.aiScript ? '· actif' : '· vide (prompt global utilisé)'}</span>
                </summary>
                <p style="font-size:0.72rem; color:#94A3B8; margin:8px 0 6px;">Quand un prospect répond à cette séquence, ces consignes passent avant l'objectif par défaut du prompt global (langue, fuseau, outils et base de connaissances restent actifs).</p>
                <textarea id="seq-modal-ai-script" rows="9" placeholder="Ex : Objectif : qualifier tranquillement avant de proposer un appel..." oninput="window.updateSequenceAiScript(this.value)" style="width:100%; box-sizing:border-box; background:#090B0F; border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:10px; color:#E2E8F0; font-size:0.8rem; font-family:inherit; line-height:1.45; resize:vertical;">${escapeHtml(seq.aiScript || '')}</textarea>
            </details>

            <!-- Modal Body: Scrollable Steps List -->
            <div id="seq-modal-steps-container" class="seq-modal-body">
                <!-- Dynamically rendered by renderModalSteps(seq) -->
            </div>

            <!-- Modal Footer (Pinned) -->
            <div class="seq-modal-footer">
                <div style="display:flex; align-items:center; gap:8px; font-size:0.78rem; color:#94A3B8;">
                    ${SEQ_SVGS.shield}
                    <span>Arrêt automatique dès qu'un prospect répond par SMS. Respect strict des règles anti-spam et TCPA.</span>
                </div>
                <div style="display:flex; align-items:center; gap:10px;">
                    <button type="button" class="lead-action-btn" onclick="window.closeSequenceEditorModal()" style="padding:6px 16px; font-size:0.82rem;">
                        Fermer
                    </button>
                    <button type="button" class="lead-action-btn primary" onclick="window.saveCurrentSequence()" style="padding:6px 20px; font-size:0.82rem; font-weight:700; background:rgba(223,165,58,0.18); border-color:var(--gold); color:var(--gold);">
                        ${SEQ_SVGS.save} Enregistrer la Séquence
                    </button>
                </div>
            </div>

        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);
    renderModalSteps(seq);

    // Escape key listener to close modal
    const escListener = (e) => {
        if (e.key === 'Escape') {
            window.closeSequenceEditorModal();
            window.removeEventListener('keydown', escListener);
        }
    };
    window.addEventListener('keydown', escListener);
};

/**
 * Render Steps inside the Grand Studio Modal
 */
function renderModalSteps(seq) {
    const container = document.getElementById('seq-modal-steps-container');
    if (!container || !seq) return;

    const steps = Array.isArray(seq.steps) ? seq.steps : [];
    const isEn = sequenceEditorLang === 'en';

    container.innerHTML = `
        <div class="seq-steps-column" id="seq-steps-column">
            ${steps.map((st, i) => {
                const stepPurpose = STEP_PURPOSES[i] || { label: (i === steps.length - 1 ? 'Clôture Courtoisie' : `Étape ${st.stepNumber}`), color: 'var(--gold)' };
                const templateText = isEn ? (st.template_en || '') : (st.template || '');
                const smsInfo = analyzeSmsGsm7(templateText);
                const charCount = smsInfo.chars;
                const segments = smsInfo.segments;
                const isUnicode = smsInfo.encoding === 'Unicode';
                const variantsArr = isEn ? (Array.isArray(st.variants_en) ? st.variants_en : []) : (Array.isArray(st.variants_fr) ? st.variants_fr : []);
                const hasStop = /stop/i.test(templateText);
                const hasCustomDelay = !STANDARD_DELAYS.some(d => Math.abs(d.value - st.delayHours) < 0.01);
                const isCollapsed = window.collapsedSteps?.[i] === true;
                const snippet = templateText ? templateText.slice(0, 85) + (templateText.length > 85 ? '...' : '') : '(Message vide)';
                const delayObj = STANDARD_DELAYS.find(d => Math.abs(d.value - st.delayHours) < 0.01);
                const delayLabel = delayObj ? delayObj.label : `${st.delayHours}h`;
                const isEmail = st.channel === 'email';
                const subjectText = isEn ? (st.subject_en || '') : (st.subject || '');
                const wordCount = templateText.trim() ? templateText.trim().split(/\s+/).length : 0;

                return `
                <div class="seq-step-card ${isCollapsed ? 'is-collapsed' : ''}" id="seq-step-card-${i}">
                    <!-- Step Header -->
                    <div class="seq-step-header" onclick="window.toggleStepCollapse(${i})">
                        <!-- Col 1: Step Number -->
                        <div style="width:72px; flex-shrink:0;">
                            <span style="display:inline-block; font-size:0.76rem; font-weight:700; color:${isEmail ? '#60A5FA' : '#F8FAFC'}; padding:3px 8px; border-radius:5px; background:${isEmail ? 'rgba(96,165,250,0.1)' : 'rgba(255,255,255,0.06)'}; border:1px solid ${isEmail ? 'rgba(96,165,250,0.3)' : 'rgba(255,255,255,0.08)'}; text-align:center; width:100%;" title="${isEmail ? 'Courriel (Gmail Quasar)' : 'SMS'}">
                                ${isEmail ? '✉️' : '💬'} ${st.stepNumber}
                            </span>
                        </div>

                        <!-- Col 2: Step Purpose & Language -->
                        <div style="width:235px; flex-shrink:0; display:flex; align-items:center; gap:6px;">
                            <span style="font-size:0.8rem; font-weight:600; color:${stepPurpose.color}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${stepPurpose.label}">
                                ${stepPurpose.label}
                            </span>
                            <span style="font-size:0.66rem; font-weight:700; color:${isEn ? '#38BDF8' : 'var(--gold)'}; background:${isEn ? 'rgba(56,189,248,0.1)' : 'rgba(223,165,58,0.1)'}; border:1px solid ${isEn ? 'rgba(56,189,248,0.25)' : 'rgba(223,165,58,0.25)'}; padding:1px 5px; border-radius:4px; flex-shrink:0;">
                                ${isEn ? '🇺🇸 EN' : '🇨🇦 FR'}
                            </span>
                        </div>

                        <!-- Col 3: Delay Badge -->
                        <div style="width:145px; flex-shrink:0;">
                            <span style="display:inline-flex; align-items:center; gap:4px; font-size:0.75rem; color:#CBD5E1; background:rgba(255,255,255,0.03); padding:2px 8px; border-radius:4px; border:1px solid rgba(255,255,255,0.06); white-space:nowrap;">
                                ⏱️ ${delayLabel}
                            </span>
                        </div>

                        <!-- Col 4: Collapsed Snippet -->
                        <div class="seq-collapsed-summary" style="flex:1; min-width:0; overflow:hidden; display:flex; align-items:center;">
                            <span class="seq-collapsed-text" style="font-size:0.8rem; color:#94A3B8; font-style:italic; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%;" title="${escapeHtml(templateText)}">
                                "${escapeHtml(snippet)}"
                            </span>
                        </div>

                        <!-- Col 5: Header Actions -->
                        <div class="seq-step-header-actions" onclick="event.stopPropagation()" style="width:130px; flex-shrink:0; display:flex; justify-content:flex-end; gap:5px;">
                            <button type="button" class="seq-step-icon-btn" onclick="window.moveSequenceStep(${i}, -1)" ${i === 0 ? 'disabled' : ''} title="Monter cette étape">
                                <span class="material-icons" style="font-size:15px;">arrow_upward</span>
                            </button>
                            <button type="button" class="seq-step-icon-btn" onclick="window.moveSequenceStep(${i}, 1)" ${i === steps.length - 1 ? 'disabled' : ''} title="Descendre cette étape">
                                <span class="material-icons" style="font-size:15px;">arrow_downward</span>
                            </button>
                            <button type="button" class="seq-step-icon-btn danger" onclick="window.deleteSequenceStep(${i})" title="Supprimer cette étape">
                                <span class="material-icons" style="font-size:15px;">delete</span>
                            </button>
                            <button type="button" class="seq-step-icon-btn" onclick="window.toggleStepCollapse(${i})" title="${isCollapsed ? 'Déplier' : 'Replier'}">
                                <span class="material-icons seq-collapse-chevron" style="font-size:16px;">expand_more</span>
                            </button>
                        </div>
                    </div>

                    <!-- Step Body (Full Editor) -->
                    <div class="seq-step-body" style="margin-top:14px;">
                        <!-- Delay Selector & Test Bar -->
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
                            <div style="display:flex; align-items:center; gap:8px;">
                                <span style="font-size:0.75rem; color:#94A3B8; font-weight:600;">Délai d'envoi :</span>
                                <select id="seq-step-delay-${i}" style="background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:4px 10px; font-size:0.78rem; color:#CBD5E1; outline:none; cursor:pointer;" title="Délai avant cette étape">
                                    ${STANDARD_DELAYS.map(d => {
                                        const isSelected = Math.abs(d.value - st.delayHours) < 0.01;
                                        return `<option value="${d.value}" ${isSelected ? 'selected' : ''}>${d.label}</option>`;
                                    }).join('')}
                                    ${hasCustomDelay ? `<option value="${st.delayHours}" selected>${st.delayHours}h (Personnalisé)</option>` : ''}
                                </select>
                                <span style="font-size:0.75rem; color:#94A3B8; font-weight:600; margin-left:6px;">Canal :</span>
                                <select id="seq-step-channel-${i}" onchange="window.changeSequenceStepChannel(${i}, this.value)" style="background:#090B0F; border:1px solid ${isEmail ? 'rgba(96,165,250,0.35)' : 'rgba(255,255,255,0.08)'}; border-radius:6px; padding:4px 10px; font-size:0.78rem; color:${isEmail ? '#60A5FA' : '#CBD5E1'}; outline:none; cursor:pointer;" title="SMS ou courriel">
                                    <option value="sms" ${isEmail ? '' : 'selected'}>💬 SMS</option>
                                    <option value="email" ${isEmail ? 'selected' : ''}>✉️ Courriel</option>
                                </select>
                            </div>

                            <div style="display:flex; align-items:center; gap:6px;">
                                ${isEmail ? '' : `<span style="font-size:0.72rem; color:#64748B;">Admin : +1 506 233-7006</span>`}
                                <button type="button" id="btn-test-step-${i}" class="lead-action-btn" onclick="${isEmail ? `window.openEmailStepTester(${i})` : `window.testSingleStepSMS(${i})`}" style="font-size:0.74rem; padding:4px 10px;" title="${isEmail ? 'Voir l\'aperçu et vous envoyer ce courriel' : 'Tester ce SMS sur votre mobile'}">
                                    ${SEQ_SVGS.send} ${isEmail ? 'Aperçu / Tester' : 'Tester'} (${isEn ? 'EN' : 'FR'})
                                </button>
                            </div>
                        </div>

                        ${isEmail ? `
                        <input type="text" id="seq-step-subject-${i}" value="${escapeHtml(subjectText)}" maxlength="140" placeholder="${isEn ? 'Subject (empty = reply in the same thread: “Re: …”)' : 'Objet (vide = réponse dans le même fil : « Re: … »)'}" style="width:100%; margin-bottom:8px; background:#090B0F; border:1px solid rgba(96,165,250,0.25); border-radius:6px; padding:7px 11px; font-size:0.84rem; color:#E2E8F0; outline:none;">` : ''}

                        <!-- Variables Quick Insert Bar -->
                        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
                            <span style="font-size:0.72rem; color:#94A3B8; font-weight:600;">Variables & Démos :</span>
                            <div style="display:flex; gap:5px; flex-wrap:wrap;">
                                <button type="button" class="seq-var-btn" onclick="window.insertVarIntoStep(${i}, '{{name}}')">+ {{name}}</button>
                                <button type="button" class="seq-var-btn" onclick="window.insertVarIntoStep(${i}, '{{company}}')">+ {{company}}</button>
                                <button type="button" class="seq-var-btn" onclick="window.insertVarIntoStep(${i}, '{{city}}')">+ {{city}}</button>
                                <button type="button" class="seq-var-btn" onclick="window.insertVarIntoStep(${i}, '{{industry}}')">+ {{industry}}</button>
                                <button type="button" class="seq-var-btn" onclick="window.insertVarIntoStep(${i}, 'https://cliniquetn.ca')" style="color:#60A5FA; border-color:rgba(96,165,250,0.25);" title="Insérer le lien démo Clinique TN">+ cliniquetn.ca</button>
                                <button type="button" class="seq-var-btn" onclick="window.insertVarIntoStep(${i}, 'https://caissiecapeoasis.com')" style="color:var(--gold); border-color:rgba(223,165,58,0.25);" title="Insérer le lien démo Caissie Cape Oasis">+ caissiecapeoasis.com</button>
                            </div>
                        </div>

                        <!-- Editable Textarea -->
                        <textarea id="seq-step-template-${i}" rows="${isEmail ? 7 : 4}" class="seq-textarea" oninput="window.updateStepLiveStats(${i})" placeholder="${isEmail ? (isEn ? 'Write your English email (signature, address and unsubscribe link are added automatically)...' : 'Rédigez votre courriel en français (signature, adresse et désabonnement ajoutés automatiquement)...') : (isEn ? 'Enter your English SMS copy...' : 'Tapez votre SMS en français...')}">${escapeHtml(templateText)}</textarea>

                        <!-- Live Counter & Compliance -->
                        ${isEmail ? `
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:0.74rem; color:#64748B; flex-wrap:wrap; gap:6px;">
                            <span id="seq-step-chars-${i}" style="color:#CBD5E1;">${wordCount} mots</span>
                            <span style="color:#10B981; display:flex; align-items:center; gap:4px; font-weight:500;">${SEQ_SVGS.check} Signature, adresse postale et désabonnement ajoutés à l'envoi</span>
                        </div>` : `
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:0.74rem; color:#64748B; flex-wrap:wrap; gap:6px;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <span id="seq-step-chars-${i}" style="color:#CBD5E1;">${charCount} car.</span>
                                <span id="seq-step-segments-${i}" style="color:${segments > 1 ? '#F59E0B' : '#10B981'}; font-weight:600; padding:1px 6px; border-radius:4px; background:${segments > 1 ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.12)'}; border:1px solid ${segments > 1 ? 'rgba(245,158,11,0.28)' : 'rgba(16,185,129,0.28)'};">
                                    ${segments} seg. (${smsInfo.max} max) · ${smsInfo.encoding}
                                </span>
                                <span id="seq-step-unicode-wrap-${i}" style="display:${isUnicode ? 'inline-flex' : 'none'}; align-items:center; gap:5px; color:#F87171;">
                                    <span>⚠️ Unicode (${escapeHtml(smsInfo.badChars.join(' '))})</span>
                                    <button type="button" onclick="window.cleanStepGsm7(${i})" style="background:rgba(248,113,113,0.12); border:1px solid rgba(248,113,113,0.35); color:#FCA5A5; border-radius:4px; padding:1px 6px; font-size:0.7rem; cursor:pointer; font-weight:600;">Nettoyer GSM-7</button>
                                </span>
                            </div>

                            <div id="seq-step-compliance-${i}" style="color:${hasStop ? '#10B981' : '#F59E0B'}; display:flex; align-items:center; gap:4px; font-weight:500;">
                                ${hasStop ? `${SEQ_SVGS.check} Mention STOP conforme` : `${SEQ_SVGS.alertCircle} Mention STOP conseillée`}
                            </div>
                        </div>

                        <!-- Anti-spam Variants Box (SMS only) -->
                        <div style="margin-top:10px; padding-top:10px; border-top:1px dashed rgba(255,255,255,0.08);">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                                <span style="font-size:0.72rem; font-weight:700; color:#94A3B8; text-transform:uppercase; letter-spacing:0.04em;">
                                    Variantes anti-filtrage (${variantsArr.length + 1} actives · spintax <code>{Hey|Hi}</code> supporté)
                                </span>
                                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                    <button type="button" class="seq-var-btn" onclick="window.addStepVariant(${i})" style="color:#CBD5E1;">+ Ajouter une variante</button>
                                    <button type="button" id="btn-gen-var-${i}" class="seq-var-btn" onclick="window.generateAiStepVariants(${i})" style="color:var(--gold); border-color:rgba(223,165,58,0.35); display:inline-flex; align-items:center; gap:4px;">${SEQ_SVGS.sparkles} Générer 3 variantes IA</button>
                                </div>
                            </div>
                            <div id="seq-step-variants-${i}" style="display:flex; flex-direction:column; gap:6px;">
                                ${variantsArr.map((vTxt, vi) => {
                                    const viInfo = analyzeSmsGsm7(vTxt);
                                    return `<div style="display:flex; flex-direction:column; gap:4px; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.07); border-radius:8px; padding:7px 9px;">
                                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                                            <span style="font-size:0.7rem; font-weight:700; color:#64748B;">Variante #${vi + 2} · <span style="color:${viInfo.segments > 1 || viInfo.encoding === 'Unicode' ? '#F59E0B' : '#10B981'};">${viInfo.chars} car. (${viInfo.segments} seg. ${viInfo.encoding})</span></span>
                                            <button type="button" onclick="window.removeStepVariant(${i}, ${vi})" style="background:none; border:none; color:#F87171; cursor:pointer; font-size:0.72rem; padding:0 4px;" title="Supprimer cette variante">✕</button>
                                        </div>
                                        <textarea rows="2" class="seq-textarea seq-variant-input-${i}" data-vidx="${vi}" style="font-size:0.82rem; padding:6px 8px;" placeholder="Variante alternative (<= 155 car. GSM-7)...">${escapeHtml(vTxt)}</textarea>
                                    </div>`;
                                }).join('')}
                            </div>
                        </div>`}
                    </div>
                </div>
                `;
            }).join('')}

            <!-- Bottom Add Step Button -->
            <button type="button" class="seq-add-step-btn" onclick="window.addNewSequenceStep()">
                <span class="material-icons" style="font-size:18px;">add_circle_outline</span>
                <span>Ajouter une étape supplémentaire à cette séquence</span>
            </button>
        </div>
    `;
}

/**
 * Close Grand Studio Modal
 */
window.closeSequenceEditorModal = () => {
    const modal = document.getElementById('sequence-editor-modal');
    if (modal) modal.remove();
    renderSequencesListTab();
};

/**
 * Tab: Render Autonomous Lead Hunter Auto-Pilot Dashboard in Modal
 */
async function renderHunterAutoPilotModalTab() {
    const body = document.getElementById('sequence-modal-body');
    if (!body) return;

    body.innerHTML = `
        <div style="text-align:center; padding:3rem; color:var(--text-muted);">
            <span class="material-icons rotating" style="font-size:28px; color:var(--gold);">refresh</span>
            <div style="margin-top:10px;">Chargement du Chasseur Auto-Pilot...</div>
        </div>
    `;

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/hunter/config`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        const cfg = data.config || {};

        const isAct = cfg.isActive === true;
        const freq = cfg.frequencyHours || 6;
        const batch = cfg.leadsPerBatch || 10;
        const dailyTarget = cfg.dailyLeadTarget ?? 300;
        const filter = cfg.websiteFilter || 'NO_WEBSITE';
        const apiKey = cfg.apiKey || localStorage.getItem('erp_google_places_key') || '';
        const total = cfg.totalLeadsHunted || 0;
        const lastRun = cfg.lastRunAt ? new Date(cfg.lastRunAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Aucun cycle exécuté';
        const lastSummary = cfg.lastRunSummary;

        const targetCountry = cfg.targetCountry || 'CA';
        const targetRegions = configRegions(cfg);
        const targetIndustry = cfg.targetIndustry || 'ALL';
        const customIndustry = cfg.customIndustry || '';

        body.innerHTML = `
            <div class="prospection-grid-layout" style="grid-template-columns:minmax(0, 1fr);">

                <!-- LEFT COLUMN: Engine Settings & Cockpit Below -->
                <div style="display:flex; flex-direction:column; gap:16px;">
                    
                    <!-- Parameters Card -->
                    <div style="background:#12151B; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:20px 22px; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                        
                        <!-- Parameters Grid (4 cols on wide screen) -->
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
                            <div class="form-group" style="margin:0;">
                                <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Fréquence des cycles :</label>
                                <select id="modal-autopilot-freq" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1; outline:none;">
                                    <option value="0.25" ${freq === 0.25 ? 'selected' : ''}>En continu (toutes les 15 min)</option>
                                    <option value="1" ${freq === 1 ? 'selected' : ''}>Toutes les heures</option>
                                    <option value="2" ${freq === 2 ? 'selected' : ''}>Toutes les 2 heures</option>
                                    <option value="4" ${freq === 4 ? 'selected' : ''}>Toutes les 4 heures</option>
                                    <option value="6" ${freq === 6 ? 'selected' : ''}>Toutes les 6 heures (Recommandé)</option>
                                    <option value="12" ${freq === 12 ? 'selected' : ''}>Toutes les 12 heures</option>
                                    <option value="24" ${freq === 24 ? 'selected' : ''}>Quotidien (Toutes les 24h)</option>
                                </select>
                            </div>

                            <div class="form-group" style="margin:0;">
                                <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Quota par cycle :</label>
                                <select id="modal-autopilot-batch" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1; outline:none;">
                                    <option value="5" ${batch === 5 ? 'selected' : ''}>5 leads qualifiés</option>
                                    <option value="10" ${batch === 10 ? 'selected' : ''}>10 leads qualifiés (Recommandé)</option>
                                    <option value="15" ${batch === 15 ? 'selected' : ''}>15 leads qualifiés</option>
                                    <option value="25" ${batch === 25 ? 'selected' : ''}>25 leads qualifiés</option>
                                    <option value="50" ${batch === 50 ? 'selected' : ''}>50 leads qualifiés</option>
                                </select>
                            </div>

                            <div class="form-group" style="margin:0;">
                                <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Plafond par jour :</label>
                                <select id="modal-autopilot-daily" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1; outline:none;">
                                    ${[100, 150, 200, 300, 400, 600, 0].map(v => `<option value="${v}" ${dailyTarget === v ? 'selected' : ''}>${v ? `${v} leads / jour` : 'Aucun plafond'}</option>`).join('')}
                                </select>
                            </div>

                            <div class="form-group" style="margin:0;">
                                <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Ciblage Site Web :</label>
                                <select id="modal-autopilot-filter" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1; outline:none;">
                                    <option value="NO_WEBSITE" ${filter === 'NO_WEBSITE' ? 'selected' : ''}>Sans site web uniquement</option>
                                    <option value="ALL" ${filter === 'ALL' ? 'selected' : ''}>Tous les prospects (Tous profils)</option>
                                    <option value="HAS_WEBSITE" ${filter === 'HAS_WEBSITE' ? 'selected' : ''}>Avec site web (Refonte & IA)</option>
                                </select>
                            </div>

                            <div class="form-group" style="margin:0;">
                                <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Clé Google Places API :</label>
                                <input type="password" id="modal-autopilot-api-key" value="${escapeHtml(apiKey)}" placeholder="AIzaSy..." style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1; font-family:monospace; outline:none;">
                            </div>
                        </div>

                        <!-- CIBLAGE GÉOGRAPHIQUE & MÉTIERS -->
                        <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); border-radius:10px; padding:16px; margin-top:16px;">
                            <div style="display:flex; align-items:center; gap:6px; margin-bottom:12px;">
                                ${SEQ_SVGS.globe}
                                <span style="font-size:0.8rem; font-weight:600; color:#F8FAFC; text-transform:uppercase; letter-spacing:0.5px;">Ciblage Géographique (Canada / USA) & Profession</span>
                            </div>

                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
                                <div class="form-group" style="margin:0;">
                                    <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Pays cible :</label>
                                    <select id="modal-autopilot-country" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1; outline:none;" onchange="window.handleModalAutopilotCountryChange(this.value)">
                                        <option value="CA" ${targetCountry === 'CA' ? 'selected' : ''}>Canada</option>
                                        <option value="US" ${targetCountry === 'US' ? 'selected' : ''}>USA (États-Unis)</option>
                                        <option value="ALL" ${targetCountry === 'ALL' ? 'selected' : ''}>Canada & USA (Alternance)</option>
                                    </select>
                                </div>

                                <div class="form-group" style="margin:0; grid-column:1 / -1; order:5;">
                                    ${buildRegionChecklistField('modal-autopilot-regions', targetCountry, targetRegions, 'font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8;')}
                                </div>

                                <div class="form-group" style="margin:0;">
                                    <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Profession ciblée :</label>
                                    <select id="modal-autopilot-industry" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1; outline:none;" onchange="window.handleModalAutopilotIndustryChange(this.value)">
                                        ${buildIndustryOptionsHtml(targetIndustry)}
                                    </select>
                                </div>

                                <div class="form-group" id="modal-autopilot-custom-industry-group" style="margin:0; display:${targetIndustry === 'CUSTOM' ? 'block' : 'none'};">
                                    <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Métier personnalisé :</label>
                                    <input type="text" id="modal-autopilot-custom-industry" value="${escapeHtml(customIndustry)}" placeholder="Ex: Serrurier, Peintre, Traiteur..." style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1; outline:none;">
                                </div>
                            </div>
                        </div>

                        <!-- Pipeline & Alert Strip -->
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:12px 16px; border-radius:8px; margin-top:16px;">
                            <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
                                <input type="checkbox" id="modal-autopilot-pipeline" ${cfg.autoAuditAndSequence !== false ? 'checked' : ''} style="accent-color:var(--gold); width:16px; height:16px;">
                                <span style="font-size:0.82rem; font-weight:600; color:#F8FAFC;">
                                    Audit IA + Attribution automatique de séquence
                                </span>
                            </label>

                            <div style="display:flex; align-items:center; gap:8px;">
                                <input type="checkbox" id="modal-autopilot-alerts" ${cfg.adminAlertsEnabled !== false ? 'checked' : ''} style="display:none;">
                                <span style="font-size:0.8rem; color:#94A3B8; display:flex; align-items:center; gap:6px;">
                                    ${SEQ_SVGS.bell} Alertes SMS :
                                    <a href="javascript:void(0)" onclick="window.switchSequenceTab('settings')" style="color:var(--gold); text-decoration:none; font-weight:600;">
                                        Gérer dans l'onglet Notifications ↗
                                    </a>
                                </span>
                            </div>
                        </div>
                    </div>

                    <!-- Cockpit Controls (Directly below Configuration, No Title, No Total leads) -->
                    <div style="background:#12151B; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:16px 20px; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
                            <!-- Toggle Switch Box -->
                            <div style="display:flex; align-items:center; gap:14px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.06); padding:8px 16px; border-radius:10px; flex:1; min-width:240px;">
                                <label class="ai-toggle-switch" style="position:relative; display:inline-block; width:44px; height:22px; margin:0; flex-shrink:0;">
                                    <input type="checkbox" id="modal-autopilot-toggle" ${isAct ? 'checked' : ''} onchange="window.handleModalAutopilotToggle(this)">
                                    <span class="ai-slider" style="border-radius:22px;"></span>
                                </label>
                                <div>
                                    <div id="modal-autopilot-toggle-label" style="font-size:0.86rem; font-weight:600; color:${isAct ? '#10B981' : '#F59E0B'};">
                                        ${isAct ? 'Recherche Activée' : 'Recherche en Pause'}
                                    </div>
                                    <div style="font-size:0.72rem; color:#64748B;">Exécution automatique selon cycle</div>
                                </div>
                                <span id="modal-autopilot-badge" style="display:none;"></span>
                            </div>

                            <!-- Action Buttons -->
                            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                                <button type="button" id="btn-modal-run-autopilot-now" class="lead-action-btn primary" onclick="window.runModalHunterAutopilotNow()" style="padding:10px 18px; font-size:0.86rem; font-weight:700; background:linear-gradient(135deg, rgba(223,165,58,0.25), rgba(223,165,58,0.1)); border-color:var(--gold); color:var(--gold); display:inline-flex; align-items:center; gap:8px;">
                                    ${SEQ_SVGS.send} Lancer un cycle immédiat
                                </button>
                                <button type="button" class="lead-action-btn" onclick="window.saveModalHunterAutopilotConfig()" style="padding:10px 18px; font-size:0.84rem; font-weight:600; display:inline-flex; align-items:center; gap:8px;">
                                    ${SEQ_SVGS.save} Enregistrer les paramètres
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- Cycle tracking: past, running and upcoming cycles (read only, hunter-cycles-view.js) -->
                    <div id="hunter-cycles-card" style="background:#12151B; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:16px 20px; box-shadow:0 4px 20px rgba(0,0,0,0.2);"></div>

                    <!-- Collapsible Manual Deep Search (Pages 2-5) -->
                    <div style="background:#12151B; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:16px 20px; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                        <div style="display:flex; justify-content:space-between; align-items:center; cursor:pointer;" onclick="window.toggleHunterManualAccordion()">
                            <div style="display:flex; align-items:center; gap:10px;">
                                <span style="color:var(--gold); display:inline-flex;">${SEQ_SVGS.radar}</span>
                                <div>
                                    <div style="font-size:0.88rem; font-weight:700; color:#F8FAFC;">Recherche Manuelle Ponctuelle & Deep Search (Pages 2 à 5)</div>
                                    <div style="font-size:0.75rem; color:#64748B;">Cibler immédiatement une ville précise et un métier spécifique sur Google Places</div>
                                </div>
                            </div>
                            <div style="display:flex; align-items:center; gap:10px;">
                                <span class="lead-pill-subtle" id="stat-run-status" style="font-size:0.74rem;">Prêt</span>
                                <span id="hunter-manual-chevron" class="material-icons" style="color:#64748B; font-size:18px; transition:transform 0.2s;">expand_more</span>
                            </div>
                        </div>

                        <div id="hunter-manual-content" style="display:none; margin-top:16px; padding-top:16px; border-top:1px solid rgba(255,255,255,0.06);">
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:16px;">
                                <div style="background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:12px; min-height:220px; max-height:320px; overflow-y:auto; font-family:monospace; font-size:0.76rem; color:#38BDF8; line-height:1.5;" id="hunter-logs">
                                    > Système de prospection manuelle prêt...<br>
                                    > Choisissez vos paramètres et cliquez sur Lancer.<br>
                                </div>
                                <div style="display:flex; flex-direction:column; gap:10px;">
                                    <div>
                                        <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Secteur / Métier cible</label>
                                        <select id="input-industry" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1;" onchange="window.toggleCustomIndustry(this)">
                                            ${INDUSTRIES_LIST.filter(i => i.id !== 'ALL').map(i => `<option value="${i.id}">${i.label}</option>`).join('')}
                                        </select>
                                        <input type="text" id="input-industry-custom" style="display:none; margin-top:6px; width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1;" placeholder="Entrez un métier personnalisé...">
                                    </div>
                                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                        <div>
                                            <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Filtre Site Web</label>
                                            <select id="input-website-filter" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1;">
                                                <option value="NO_WEBSITE" selected>Sans site web uniquement</option>
                                                <option value="ALL">Tous les prospects</option>
                                                <option value="HAS_WEBSITE">Avec site web</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Leads max</label>
                                            <input type="number" id="input-max-leads" value="10" min="1" max="50" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1;">
                                        </div>
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:0.72rem; text-transform:uppercase; font-weight:600; color:#94A3B8; margin-bottom:4px;">Ville ciblée (ex: Montreal, QC ou Tampa, FL)</label>
                                        <input type="text" id="input-city" style="width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 10px; font-size:0.82rem; color:#CBD5E1;" placeholder="Ex: Montreal, QC (laisser vide = rotation aléatoire)">
                                        <input type="hidden" id="input-city-custom" value="">
                                    </div>
                                    <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:0.8rem; color:#CBD5E1; margin-top:2px;">
                                        <input type="checkbox" id="input-auto-reachout" checked style="accent-color:var(--gold);">
                                        <span>Audit IA & Séquence automatique dès découverte</span>
                                    </label>
                                    <button type="button" class="lead-action-btn primary" id="btn-run-agent" onclick="window.runManualHunterJobFromProspection()" style="width:100%; justify-content:center; padding:9px; font-weight:700; margin-top:4px; border-color:var(--gold); color:var(--gold);">
                                        ${SEQ_SVGS.send} Lancer la recherche manuelle
                                    </button>
                                </div>
                            </div>
                            <div id="hunter-preview-container" class="leads-grid" style="margin-top:14px; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:10px;"></div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        mountHunterCyclesView('hunter-cycles-card');
    } catch (e) {
        body.innerHTML = `<div class="text-danger" style="text-align:center; padding:2rem;">Erreur : ${e.message}</div>`;
    }
}

window.runManualHunterJobFromProspection = runAgentJob;

window.handleModalAutopilotToggle = (input) => {
    const isChecked = input.checked;
    const label = document.getElementById('modal-autopilot-toggle-label');
    const badge = document.getElementById('modal-autopilot-badge');

    if (label) {
        label.textContent = isChecked ? 'Recherche Activée' : 'Recherche en Pause';
        label.style.color = isChecked ? '#21BA45' : '#F2C037';
    }

    if (badge) {
        badge.innerHTML = isChecked ? '🟢 ACTIF' : '🟡 EN PAUSE';
        badge.style.background = isChecked ? 'rgba(33,186,69,0.18)' : 'rgba(242,192,55,0.18)';
        badge.style.color = isChecked ? '#21BA45' : '#F2C037';
        badge.style.borderColor = isChecked ? 'rgba(33,186,69,0.4)' : 'rgba(242,192,55,0.4)';
    }
};

window.handleModalAutopilotCountryChange = (country) => {
    const box = document.getElementById('modal-autopilot-regions');
    if (box) {
        // Keep the ticks that still belong to the new country
        box.innerHTML = buildRegionChecklistHtml('modal-autopilot-regions', country, readTickedRegions('modal-autopilot-regions'));
        window.updateRegionChecklistCount('modal-autopilot-regions');
    }
};

window.handleModalAutopilotIndustryChange = (val) => {
    const customGroup = document.getElementById('modal-autopilot-custom-industry-group');
    if (customGroup) {
        customGroup.style.display = val === 'CUSTOM' ? 'block' : 'none';
        if (val === 'CUSTOM') {
            document.getElementById('modal-autopilot-custom-industry')?.focus();
        }
    }
};

window.saveModalHunterAutopilotConfig = async () => {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const isActive = document.getElementById('modal-autopilot-toggle')?.checked;
        const frequencyHours = parseFloat(document.getElementById('modal-autopilot-freq')?.value) || 6;
        const leadsPerBatch = parseInt(document.getElementById('modal-autopilot-batch')?.value, 10) || 10;
        const dailyLeadTarget = parseInt(document.getElementById('modal-autopilot-daily')?.value, 10) || 0;
        const websiteFilter = document.getElementById('modal-autopilot-filter')?.value || 'NO_WEBSITE';
        const autoAuditAndSequence = document.getElementById('modal-autopilot-pipeline')?.checked;
        const adminAlertsEnabled = document.getElementById('modal-autopilot-alerts')?.checked;
        const apiKey = document.getElementById('modal-autopilot-api-key')?.value.trim() || localStorage.getItem('erp_google_places_key') || '';

        const targetCountry = document.getElementById('modal-autopilot-country')?.value || 'CA';
        const targetRegions = readTickedRegions('modal-autopilot-regions');
        const targetRegion = targetRegions.length === 1 ? targetRegions[0] : 'ALL';
        const targetIndustry = document.getElementById('modal-autopilot-industry')?.value || 'ALL';
        const customIndustry = document.getElementById('modal-autopilot-custom-industry')?.value.trim() || '';

        if (apiKey) {
            localStorage.setItem('erp_google_places_key', apiKey);
        }

        const resp = await fetch(`${API_BASE}/api/hunter/config`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                isActive: Boolean(isActive),
                frequencyHours,
                leadsPerBatch,
                dailyLeadTarget,
                websiteFilter,
                autoAuditAndSequence: Boolean(autoAuditAndSequence),
                adminAlertsEnabled: Boolean(adminAlertsEnabled),
                apiKey,
                targetCountry,
                targetRegion,
                targetRegions,
                targetIndustry,
                customIndustry
            })
        });

        const data = await resp.json();
        if (data.success) {
            window.showToast(
                isActive
                    ? "🟢 Recherche ACTIVÉE : Le Lead Hunter tourne automatiquement en arrière-plan."
                    : "🟡 Recherche EN PAUSE : Les recherches automatiques sont suspendues.",
                isActive ? "success" : "info"
            );
            window.refreshHunterCycles?.(); // upcoming cycles follow the new settings
        } else {
            throw new Error(data.error || "Erreur de sauvegarde");
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
    }
};

window.runModalHunterAutopilotNow = async () => {
    const runBtn = document.getElementById('btn-modal-run-autopilot-now');
    if (runBtn) {
        runBtn.disabled = true;
        runBtn.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">refresh</span> Chasse en cours...`;
    }

    try {
        window.showToast("⚡ Lancement du cycle Auto-Pilot en arrière-plan...", "info");
        setTimeout(() => window.refreshHunterCycles?.(), 2000); // shows the cycle as running
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');

        const targetCountry = document.getElementById('modal-autopilot-country')?.value || 'CA';
        const ticked = readTickedRegions('modal-autopilot-regions');
        // One manual search: one of the ticked regions (picked at random), or the whole country
        const targetRegion = ticked.length ? ticked[Math.floor(Math.random() * ticked.length)] : 'ALL';
        const targetIndustry = document.getElementById('modal-autopilot-industry')?.value || 'ALL';
        const customIndustry = document.getElementById('modal-autopilot-custom-industry')?.value.trim() || '';

        const resp = await fetch(`${API_BASE}/api/hunter/run-now`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                country: targetCountry,
                region: targetRegion,
                industry: targetIndustry === 'CUSTOM' ? customIndustry : (targetIndustry !== 'ALL' ? targetIndustry : undefined)
            })
        });

        if (!resp.ok) {
            if (resp.status === 502 || resp.status === 504) {
                window.showToast("⚡ Le cycle a été lancé et s'exécute en arrière-plan. Suivez l'avancement dans le Flux Live.", "info");
                return;
            }
            let errText = `Erreur (${resp.status})`;
            try {
                const errData = await resp.json();
                errText = errData.message || errData.error || errText;
            } catch (_) {}
            throw new Error(errText);
        }

        const data = await resp.json();
        if (data.success) {
            window.showToast(`🎯 Cycle Auto-Pilot terminé ! ${data.leadsAdded} leads qualifiés chassés à ${data.city} (${data.industry}) et insérés dans le pipeline.`, "success");
            const infoEl = document.getElementById('modal-autopilot-last-run-info');
            if (infoEl) {
                infoEl.textContent = `Dernier cycle : À l'instant • ${data.leadsAdded} leads pour "${data.query || ''}"`;
            }
        } else {
            throw new Error(data.message || data.error || "Erreur pendant le cycle");
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
    } finally {
        if (runBtn) {
            runBtn.disabled = false;
            runBtn.innerHTML = `<span class="material-icons" style="font-size:16px;">bolt</span> Lancer un cycle immédiat`;
        }
        window.refreshHunterCycles?.();
    }
};

/**
 * Tab 2: Render Live Sequence Instances Monitoring & Simulation Logs
 */
async function renderSequencesInstancesTab() {
    const body = document.getElementById('sequence-modal-body');
    if (!body) return;

    body.innerHTML = `
        <div style="text-align:center; padding:2rem; color:var(--text-muted);">
            <span class="material-icons rotating" style="font-size:24px; color:var(--gold);">refresh</span>
            <div style="margin-top:8px;">Chargement des instances de séquences...</div>
        </div>
    `;

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences/instances`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        const instances = data.instances || [];

        if (instances.length === 0) {
            body.innerHTML = `
                <div style="text-align:center; padding:3rem; color:var(--text-muted);">
                    <span class="material-icons" style="font-size:36px; opacity:0.3;">checklist</span>
                    <div style="font-size:1rem; font-weight:700; margin-top:8px;">Aucune séquence en cours d'exécution</div>
                    <div class="text-xs text-muted" style="margin-top:4px;">
                        Lancez le Lead Hunter ou déclenchez manuellement une séquence depuis une fiche lead pour observer les étapes ici.
                    </div>
                </div>
            `;
            return;
        }

        body.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                <div class="text-xs text-muted">
                    Surveillance en direct des étapes programmées, du calcul des fuseaux horaires locaux et des envois simulés.
                </div>
                <button class="btn btn-xs btn-secondary" onclick="window.switchSequenceTab('instances')" style="display:flex; align-items:center; gap:4px;">
                    <span class="material-icons" style="font-size:14px;">refresh</span> Actualiser
                </button>
            </div>

            <div style="overflow-x:auto;">
                <table style="width:100%; border-collapse:collapse; font-size:0.85rem; text-align:left;">
                    <thead>
                        <tr style="border-bottom:1px solid var(--border); color:var(--text-muted); font-size:0.75rem; text-transform:uppercase;">
                            <th style="padding:10px 12px;">Lead / Contact</th>
                            <th style="padding:10px 12px;">Séquence & Étape</th>
                            <th style="padding:10px 12px;">Fuseau Horaire</th>
                            <th style="padding:10px 12px;">Mode</th>
                            <th style="padding:10px 12px;">Prochaine Échéance</th>
                            <th style="padding:10px 12px;">Statut</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${instances.map(inst => {
                            const isDry = inst.dryRun;
                            const isStopped = inst.status === 'STOPPED_REPLIED';
                            const isCompleted = inst.status === 'COMPLETED';

                            let statusBadge = `<span class="badge" style="background:rgba(33,186,69,0.15); color:#21BA45; border:1px solid rgba(33,186,69,0.3); padding:2px 8px; border-radius:10px; font-size:11px;">🟢 Active</span>`;
                            if (isStopped) {
                                statusBadge = `<span class="badge" style="background:rgba(49,204,236,0.15); color:#31CCEC; border:1px solid rgba(49,204,236,0.3); padding:2px 8px; border-radius:10px; font-size:11px;">✋ Répondu (Stoppé)</span>`;
                            } else if (isCompleted) {
                                statusBadge = `<span class="badge" style="background:rgba(255,255,255,0.08); color:var(--text-muted); border:1px solid var(--border); padding:2px 8px; border-radius:10px; font-size:11px;">✓ Terminée</span>`;
                            }

                            const nextStep = inst.steps ? inst.steps[inst.currentStep - 1] : null;
                            const nextDueStr = nextStep ? new Date(nextStep.scheduledFor).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
                            const CA_NPAS = new Set(['204','226','236','249','250','289','306','343','365','367','368','403','416','418','428','431','437','438','450','506','514','519','548','579','581','584','587','604','613','639','647','672','683','705','709','742','753','778','780','782','807','819','825','867','873','879','902','905']);
                            const pDigits = String(inst.phone || '').replace(/\D/g, '');
                            const pNpa = pDigits.length === 11 && pDigits.startsWith('1') ? pDigits.slice(1, 4) : pDigits.slice(0, 3);
                            const isTelnyx = inst.smsProvider === 'telnyx' || inst.targetCountry === 'US' || (inst.smsProvider !== 'twilio' && pNpa.length === 3 && !CA_NPAS.has(pNpa));

                            return `
                            <tr style="border-bottom:1px solid rgba(255,255,255,0.04);">
                                <td style="padding:10px 12px;">
                                    <div style="font-weight:700; color:var(--text-main);">${escapeHtml(inst.leadName || inst.companyName || 'Lead')}</div>
                                    <div class="text-xs text-muted" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span>${escapeHtml(inst.phone)}</span><span style="font-size:10px;font-weight:700;padding:1px 6px;border-radius:4px;${isTelnyx ? 'background:rgba(56,189,248,0.12);color:#38BDF8;border:1px solid rgba(56,189,248,0.3);' : 'background:rgba(239,68,68,0.12);color:#F87171;border:1px solid rgba(239,68,68,0.3);'}">${isTelnyx ? '🇺🇸 Telnyx' : '🇨🇦 Twilio'}</span></div>
                                </td>
                                <td style="padding:10px 12px;">
                                    <div style="color:var(--gold); font-weight:600;">${escapeHtml(inst.sequenceName)}</div>
                                    <div class="text-xs text-muted">Étape ${inst.currentStep} sur ${inst.totalSteps}</div>
                                </td>
                                <td style="padding:10px 12px;">
                                    <span style="background:rgba(255,255,255,0.05); padding:2px 6px; border-radius:4px; font-size:11px; font-family:monospace;">
                                        ${escapeHtml(inst.timezone || 'America/Toronto')}
                                    </span>
                                </td>
                                <td style="padding:10px 12px;">
                                    ${isDry 
                                        ? `<span class="badge" style="background:rgba(242,192,55,0.15); color:#F2C037; border:1px solid rgba(242,192,55,0.3); padding:2px 6px; border-radius:8px; font-size:10px;">🟡 SIMULÉ</span>`
                                        : `<span class="badge" style="background:rgba(33,186,69,0.15); color:#21BA45; border:1px solid rgba(33,186,69,0.3); padding:2px 6px; border-radius:8px; font-size:10px;">🟢 RÉEL</span>`
                                    }
                                </td>
                                <td style="padding:10px 12px; font-size:0.8rem; color:var(--text-main);">
                                    ${nextDueStr}
                                </td>
                                <td style="padding:10px 12px;">
                                    ${statusBadge}
                                </td>
                            </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    } catch (e) {
        body.innerHTML = `<div class="text-danger" style="text-align:center; padding:2rem;">Erreur : ${e.message}</div>`;
    }
}

/**
 * Tab 3: Render Admin Alert & Timezone Settings
 */
async function renderSequencesSettingsTab() {
    const body = document.getElementById('sequence-modal-body');
    if (!body) return;

    let googleStatus = { connected: false, email: null };
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/integrations/google/status`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const gData = await resp.json();
        if (gData.success) {
            googleStatus = gData;
        }
    } catch (_) {}

    const isGoogleConnected = googleStatus.connected === true;
    const googleEmail = googleStatus.email || '';

    body.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:16px; width:100%;">
            
            <!-- Top Row: Admin SMS Channel + Event Triggers Matrix -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(380px, 1fr)); gap:16px;">
                
                <!-- Card 1: Coordonnées & Canaux de Réception des Alertes (SMS & Courriel) -->
                <div style="background:#12151B; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:20px; display:flex; flex-direction:column; justify-content:space-between; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                    <div>
                        <div style="display:flex; align-items:center; gap:12px; margin-bottom:16px;">
                            <div style="width:38px; height:38px; border-radius:10px; background:rgba(223,165,58,0.12); border:1px solid rgba(223,165,58,0.3); display:flex; align-items:center; justify-content:center; color:var(--gold); flex-shrink:0;">
                                ${SEQ_SVGS.bell}
                            </div>
                            <div>
                                <h4 style="margin:0; font-size:1.05rem; font-weight:700; color:#F8FAFC;">Canaux de Réception des Alertes</h4>
                                <div class="text-xs text-muted" style="margin-top:2px; font-size:0.78rem; color:#64748B;">
                                    Réception immédiate des alertes critiques en temps réel par SMS et/ou Courriel.
                                </div>
                            </div>
                        </div>

                        <!-- Section A: Canal SMS Direct -->
                        <div style="background:rgba(255,255,255,0.015); border:1px solid rgba(255,255,255,0.05); padding:12px 14px; border-radius:10px; margin-bottom:12px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                <label style="font-size:0.74rem; text-transform:uppercase; font-weight:700; color:#94A3B8; display:flex; align-items:center; gap:6px;">
                                    📱 Canal SMS Direct (Cellulaire Admin) :
                                </label>
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span id="badge-master-alerts" style="font-size:0.68rem; font-weight:700; color:${sequenceSettings.adminAlertsEnabled !== false ? '#10B981' : '#64748B'}; background:${sequenceSettings.adminAlertsEnabled !== false ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)'}; border:1px solid ${sequenceSettings.adminAlertsEnabled !== false ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)'}; padding:2px 6px; border-radius:4px; text-transform:uppercase;">
                                        ${sequenceSettings.adminAlertsEnabled !== false ? 'Actif' : 'Désactivé'}
                                    </span>
                                    <label class="ai-toggle-switch" style="position:relative; display:inline-block; width:44px; height:22px; margin:0;" title="Activer / Désactiver le canal SMS">
                                        <input type="checkbox" id="cfg-admin-enabled" ${sequenceSettings.adminAlertsEnabled !== false ? 'checked' : ''} onchange="window.handleMasterAlertsToggle(this.checked)">
                                        <span class="ai-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div style="display:flex; gap:8px;">
                                <input type="tel" id="cfg-admin-phone" value="${escapeHtml(sequenceSettings.adminAlertPhone || '+15062337006')}" placeholder="+15062337006" style="flex:1; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.88rem; color:#CBD5E1; outline:none; font-family:monospace;">
                                <button class="lead-action-btn" onclick="window.testAdminAlertSms()" style="font-size:0.78rem; padding:7px 12px; white-space:nowrap; display:inline-flex; align-items:center; gap:5px;">
                                    ${SEQ_SVGS.send} Tester SMS
                                </button>
                            </div>
                        </div>

                        <!-- Section B: Canal Courriel Direct -->
                        <div style="background:rgba(255,255,255,0.015); border:1px solid rgba(255,255,255,0.05); padding:12px 14px; border-radius:10px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                <label style="font-size:0.74rem; text-transform:uppercase; font-weight:700; color:#94A3B8; display:flex; align-items:center; gap:6px;">
                                    ✉️ Canal Courriel Direct (Email Admin) :
                                </label>
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span id="badge-master-email-alerts" style="font-size:0.68rem; font-weight:700; color:${sequenceSettings.adminEmailAlertsEnabled !== false ? '#10B981' : '#64748B'}; background:${sequenceSettings.adminEmailAlertsEnabled !== false ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)'}; border:1px solid ${sequenceSettings.adminEmailAlertsEnabled !== false ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)'}; padding:2px 6px; border-radius:4px; text-transform:uppercase;">
                                        ${sequenceSettings.adminEmailAlertsEnabled !== false ? 'Actif' : 'Désactivé'}
                                    </span>
                                    <label class="ai-toggle-switch" style="position:relative; display:inline-block; width:44px; height:22px; margin:0;" title="Activer / Désactiver le canal Courriel">
                                        <input type="checkbox" id="cfg-admin-email-enabled" ${sequenceSettings.adminEmailAlertsEnabled !== false ? 'checked' : ''} onchange="window.handleMasterEmailAlertsToggle(this.checked)">
                                        <span class="ai-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div style="display:flex; gap:8px;">
                                <input type="email" id="cfg-admin-email" value="${escapeHtml(sequenceSettings.adminAlertEmail || 'benjamin@solutionsquasar.ca')}" placeholder="benjamin@solutionsquasar.ca" style="flex:1; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.88rem; color:#CBD5E1; outline:none;">
                                <button class="lead-action-btn" onclick="window.testAdminAlertEmail()" style="font-size:0.78rem; padding:7px 12px; white-space:nowrap; display:inline-flex; align-items:center; gap:5px;">
                                    ${SEQ_SVGS.send} Tester Courriel
                                </button>
                            </div>
                        </div>

                        <!-- Section C: Pool Multi-Numéros 10DLC (Telnyx USA & Twilio CA) + Quotas Opérateurs -->
                        <div style="background:rgba(56,189,248,0.04); border:1px solid rgba(56,189,248,0.18); padding:14px 16px; border-radius:12px; margin-top:12px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:8px; flex-wrap:wrap;">
                                <label style="font-size:0.76rem; text-transform:uppercase; font-weight:700; color:#38BDF8; display:flex; align-items:center; gap:6px;">
                                    🇺🇸 Pool de Numéros 10DLC &amp; Quotas Journaliers (Auto-Ramp + Sticky Sender)
                                </label>
                                <div style="display:flex; gap:6px; align-items:center;">
                                    <button type="button" class="lead-action-btn" onclick="window.loadSmsPoolStats()" style="font-size:0.72rem; padding:4px 9px; border-color:rgba(255,255,255,0.15); color:#CBD5E1;">↻ Actualiser quotas</button>
                                    <button type="button" class="lead-action-btn" onclick="window.testTelnyxUsSms()" style="font-size:0.72rem; padding:4px 9px; border-color:rgba(56,189,248,0.35); color:#38BDF8; display:inline-flex; align-items:center; gap:4px;">
                                        ${SEQ_SVGS.send} Tester Telnyx USA
                                    </button>
                                </div>
                            </div>

                            <!-- Live Carrier & Global Gauges -->
                            <div id="sms-pool-gauges" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:8px; margin-bottom:12px;">
                                <div style="background:#090B0F; border:1px solid rgba(255,255,255,0.07); border-radius:8px; padding:8px 10px; font-size:0.74rem; color:#94A3B8;">Chargement des quotas…</div>
                            </div>

                            <!-- Global Daily Caps -->
                            <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; margin-bottom:12px;">
                                <label style="font-size:0.72rem; color:#94A3B8;">Plafond global USA / jour
                                    <input type="number" min="50" max="10000" id="cfg-us-global-cap" value="${Number(sequenceSettings.usGlobalDailyCap || 1000)}" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.1); border-radius:6px; padding:6px 9px; font-size:0.84rem; color:#F8FAFC;">
                                </label>
                                <label style="font-size:0.72rem; color:#94A3B8;">Garde-fou T-Mobile / jour (max 2000)
                                    <input type="number" min="50" max="5000" id="cfg-tmobile-cap" value="${Number(sequenceSettings.tmobileDailyCap || 1500)}" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.1); border-radius:6px; padding:6px 9px; font-size:0.84rem; color:#F8FAFC;">
                                </label>
                                <label style="font-size:0.72rem; color:#94A3B8;">Plafond global Canada / jour
                                    <input type="number" min="50" max="5000" id="cfg-ca-global-cap" value="${Number(sequenceSettings.caGlobalDailyCap || 500)}" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.1); border-radius:6px; padding:6px 9px; font-size:0.84rem; color:#F8FAFC;">
                                </label>
                            </div>

                            <!-- Hidden legacy fallback input for test button compatibility -->
                            <input type="hidden" id="cfg-us-telnyx-phone" value="${escapeHtml(sequenceSettings.usTelnyxPhone || '+18327436292')}">

                            <!-- US Telnyx Pool List -->
                            <div style="display:flex; justify-content:space-between; align-items:center; margin:6px 0;">
                                <span style="font-size:0.72rem; font-weight:700; color:#38BDF8; text-transform:uppercase;">Numéros Telnyx USA (campagne 10DLC)</span>
                                <button type="button" class="seq-var-btn" onclick="window.addPoolPhoneRow('us')" style="color:#38BDF8; border-color:rgba(56,189,248,0.35);">+ Ajouter un numéro USA</button>
                            </div>
                            <div id="sms-pool-us-list" style="display:flex; flex-direction:column; gap:6px; margin-bottom:10px;"></div>

                            <!-- CA Twilio Pool List -->
                            <div style="display:flex; justify-content:space-between; align-items:center; margin:8px 0 6px;">
                                <span style="font-size:0.72rem; font-weight:700; color:var(--gold); text-transform:uppercase;">🇨🇦 Numéros Twilio Canada</span>
                                <button type="button" class="seq-var-btn" onclick="window.addPoolPhoneRow('ca')" style="color:var(--gold); border-color:rgba(223,165,58,0.35);">+ Ajouter un numéro Canada</button>
                            </div>
                            <div id="sms-pool-ca-list" style="display:flex; flex-direction:column; gap:6px;"></div>

                            <div style="font-size:0.71rem; color:#64748B; margin-top:8px; line-height:1.45;">
                                <strong>Auto-Ramp :</strong> tout nouveau numéro démarre à 40/j (S1) → 100/j (S2) → 175/j (S3) → plafond cible (S4+). <strong>Sticky Sender :</strong> chaque prospect reçoit toujours ses relances et réponses IA depuis le même numéro local (priorité à l'État du prospect).
                            </div>
                        </div>

                        <!-- Section D: Courriels de prospection (étapes « Courriel » des séquences) -->
                        <div style="background:rgba(96,165,250,0.04); border:1px solid rgba(96,165,250,0.18); padding:12px 14px; border-radius:10px; margin-top:12px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:8px; flex-wrap:wrap;">
                                <label style="font-size:0.74rem; text-transform:uppercase; font-weight:700; color:#60A5FA;">✉️ Courriels de prospection (étapes Courriel) :</label>
                                <span id="cfg-email-gmail-status" style="font-size:0.7rem; color:#94A3B8;">Envoyés depuis le Gmail de la boîte omnicanale</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:9px 11px; margin-bottom:10px; border-radius:8px; background:${sequenceSettings.emailLiveEnabled === true ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)'}; border:1px solid ${sequenceSettings.emailLiveEnabled === true ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)'};">
                                <div style="font-size:0.78rem; color:#E2E8F0; line-height:1.4;">
                                    <strong>Courriels réels</strong> · <span id="cfg-email-live-label">${sequenceSettings.emailLiveEnabled === true ? 'ACTIVÉS : les étapes courriel partent aux prospects.' : 'EN PAUSE : les étapes courriel attendent (rien n\'est envoyé ni perdu). Les SMS ne changent pas.'}</span>
                                </div>
                                <label class="ai-toggle-switch" style="position:relative; display:inline-block; width:44px; height:22px; margin:0; flex-shrink:0;" title="Activer / mettre en pause les courriels de prospection">
                                    <input type="checkbox" id="cfg-email-live" ${sequenceSettings.emailLiveEnabled === true ? 'checked' : ''} onchange="document.getElementById('cfg-email-live-label').textContent = this.checked ? 'ACTIVÉS après enregistrement : les étapes courriel partiront aux prospects.' : 'EN PAUSE après enregistrement : les étapes courriel attendront.'">
                                    <span class="ai-slider"></span>
                                </label>
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                                <label style="font-size:0.72rem; color:#94A3B8;">Nom de l'expéditeur
                                    <input type="text" id="cfg-email-from-name" value="${escapeHtml(sequenceSettings.emailFromName || '')}" placeholder="Benjamin · Solutions Quasar" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                </label>
                                <label style="font-size:0.72rem; color:#94A3B8;">Entreprise
                                    <input type="text" id="cfg-email-company" value="${escapeHtml(sequenceSettings.emailCompany || '')}" placeholder="Solutions Quasar Inc." style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                </label>
                                <label style="font-size:0.72rem; color:${sequenceSettings.emailPostalAddress ? '#94A3B8' : '#F59E0B'}; grid-column:1 / -1;">Adresse postale (obligatoire LCAP / CAN-SPAM : aucun vrai courriel ne part sans elle)
                                    <input type="text" id="cfg-email-postal" value="${escapeHtml(sequenceSettings.emailPostalAddress || '')}" placeholder="123 rue Exemple, Moncton (N.-B.) E1C 0A0" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid ${sequenceSettings.emailPostalAddress ? 'rgba(255,255,255,0.08)' : 'rgba(245,158,11,0.5)'}; border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                </label>
                                <div style="grid-column:1 / -1; display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px;">
                                    <label style="font-size:0.72rem; color:#94A3B8;">Téléphone
                                        <input type="tel" id="cfg-email-phone" value="${escapeHtml(sequenceSettings.emailPhone ?? '')}" placeholder="+1 (506) 233-7006" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                    </label>
                                    <label style="font-size:0.72rem; color:#94A3B8;">Courriel de contact
                                        <input type="email" id="cfg-email-contact" value="${escapeHtml(sequenceSettings.emailContactEmail ?? '')}" placeholder="vous@solutionsquasar.ca" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                    </label>
                                    <label style="font-size:0.72rem; color:#94A3B8;">Site web
                                        <input type="text" id="cfg-email-website" value="${escapeHtml(sequenceSettings.emailWebsite ?? '')}" placeholder="solutionsquasar.ca" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                    </label>
                                </div>
                                <label style="font-size:0.72rem; color:#94A3B8; grid-column:1 / -1;">Signature (lien https de l'image, vide = courriels en texte seulement)
                                    <input type="url" id="cfg-email-signature" value="${escapeHtml(sequenceSettings.emailSignatureImageUrl ?? '')}" placeholder="https://solutionsquasar.ca/email-assets/signature-benjamin.jpg" oninput="const p=document.getElementById('cfg-email-signature-preview'); if(p){ p.src=this.value.trim(); p.style.display=this.value.trim()?'block':'none'; }" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                    <img id="cfg-email-signature-preview" src="${escapeHtml(sequenceSettings.emailSignatureImageUrl || '')}" alt="Aperçu de la signature" style="display:${sequenceSettings.emailSignatureImageUrl ? 'block' : 'none'}; width:350px; max-width:100%; height:auto; margin-top:6px; border-radius:6px;">
                                </label>
                                <label style="font-size:0.72rem; color:#94A3B8;">Maximum de courriels réels par jour
                                    <input type="number" min="1" max="200" id="cfg-email-daily-cap" value="${Number(sequenceSettings.emailDailyCap || 40)}" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                </label>
                                <label style="font-size:0.72rem; color:#94A3B8;">Adresse qui reçoit les tests
                                    <input type="email" id="cfg-email-test-to" value="${escapeHtml(sequenceSettings.emailTestRecipient || '')}" placeholder="(vide = courriel admin ci-dessus)" style="width:100%; margin-top:3px; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:7px 11px; font-size:0.86rem; color:#CBD5E1; outline:none;">
                                </label>
                            </div>
                            <div style="font-size:0.72rem; color:#64748B; margin-top:6px; line-height:1.45;">
                                Chaque courriel finit par votre nom, l'entreprise, l'adresse postale et un lien de désabonnement. Au Canada, seuls les prospects dont l'adresse est publiée sur leur propre site reçoivent un courriel. Une réponse arrête la séquence.
                            </div>
                        </div>
                    </div>

                    <div style="margin-top:16px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.05); display:flex; justify-content:flex-end;">
                        <button class="lead-action-btn primary" onclick="window.saveAdminSettings()" style="background:rgba(223,165,58,0.15); border-color:var(--gold); color:var(--gold); font-weight:700; padding:9px 18px; font-size:0.85rem; display:inline-flex; align-items:center; gap:6px;">
                            ${SEQ_SVGS.save} Enregistrer les canaux
                        </button>
                    </div>
                </div>

                <!-- Card 2: Matrice des Événements Déclencheurs -->
                <div style="background:#12151B; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:20px; display:flex; flex-direction:column; justify-content:space-between; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                    <div>
                        <div style="display:flex; align-items:center; gap:10px; margin-bottom:14px;">
                            <div style="width:38px; height:38px; border-radius:10px; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.3); display:flex; align-items:center; justify-content:center; color:#38BDF8; flex-shrink:0;">
                                ${SEQ_SVGS.sparkles}
                            </div>
                            <div>
                                <h4 style="margin:0; font-size:1.05rem; font-weight:700; color:#F8FAFC;">Événements Déclencheurs d'Alertes</h4>
                                <div class="text-xs text-muted" style="margin-top:2px; font-size:0.78rem; color:#64748B;">
                                    Chaque événement envoie un SMS formaté avec lien direct vers l'ERP.
                                </div>
                            </div>
                        </div>

                        <!-- Triggers List with Individual Toggles -->
                        <div style="display:flex; flex-direction:column; gap:10px;">
                            <!-- Trigger 1: Réponse d'un Prospect -->
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:10px 14px; border-radius:10px; display:flex; align-items:center; justify-content:space-between; gap:12px;">
                                <div style="display:flex; align-items:center; gap:12px;">
                                    <span style="font-size:1.25rem;">🚨</span>
                                    <div>
                                        <div style="font-size:0.86rem; font-weight:600; color:#F8FAFC;">Réponse d'un Prospect (Priorité Haute)</div>
                                        <div style="font-size:0.73rem; color:#64748B;">Extrait du SMS et lien direct pour reprise humaine</div>
                                    </div>
                                </div>
                                <div style="display:flex; align-items:center; gap:10px;">
                                    <span id="badge-notify-reply" style="font-size:0.72rem; font-weight:700; color:${sequenceSettings.notifyOnReply !== false ? '#10B981' : '#64748B'}; background:${sequenceSettings.notifyOnReply !== false ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)'}; border:1px solid ${sequenceSettings.notifyOnReply !== false ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)'}; padding:2px 8px; border-radius:4px; text-transform:uppercase;">
                                        ${sequenceSettings.notifyOnReply !== false ? 'Actif' : 'Désactivé'}
                                    </span>
                                    <label class="ai-toggle-switch" style="position:relative; display:inline-block; width:44px; height:22px; margin:0; flex-shrink:0;" title="Activer / Désactiver cette alerte">
                                        <input type="checkbox" id="cfg-notify-reply" ${sequenceSettings.notifyOnReply !== false ? 'checked' : ''} onchange="window.handleNotificationTriggerToggle('notifyOnReply', this.checked)">
                                        <span class="ai-slider"></span>
                                    </label>
                                </div>
                            </div>

                            <!-- Trigger 2: Rendez-vous Réservé -->
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:10px 14px; border-radius:10px; display:flex; align-items:center; justify-content:space-between; gap:12px;">
                                <div style="display:flex; align-items:center; gap:12px;">
                                    <span style="font-size:1.25rem;">📅</span>
                                    <div>
                                        <div style="font-size:0.86rem; font-weight:600; color:#F8FAFC;">Rendez-vous Réservé (Google Calendar)</div>
                                        <div style="font-size:0.73rem; color:#64748B;">Appel découverte booké par le bot SMS ou l'agent Vapi</div>
                                    </div>
                                </div>
                                <div style="display:flex; align-items:center; gap:10px;">
                                    <span id="badge-notify-booking" style="font-size:0.72rem; font-weight:700; color:${sequenceSettings.notifyOnBooking !== false ? '#10B981' : '#64748B'}; background:${sequenceSettings.notifyOnBooking !== false ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)'}; border:1px solid ${sequenceSettings.notifyOnBooking !== false ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)'}; padding:2px 8px; border-radius:4px; text-transform:uppercase;">
                                        ${sequenceSettings.notifyOnBooking !== false ? 'Actif' : 'Désactivé'}
                                    </span>
                                    <label class="ai-toggle-switch" style="position:relative; display:inline-block; width:44px; height:22px; margin:0; flex-shrink:0;" title="Activer / Désactiver cette alerte">
                                        <input type="checkbox" id="cfg-notify-booking" ${sequenceSettings.notifyOnBooking !== false ? 'checked' : ''} onchange="window.handleNotificationTriggerToggle('notifyOnBooking', this.checked)">
                                        <span class="ai-slider"></span>
                                    </label>
                                </div>
                            </div>

                            <!-- Trigger 3: Rapport Lead Hunter -->
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:10px 14px; border-radius:10px; display:flex; align-items:center; justify-content:space-between; gap:12px;">
                                <div style="display:flex; align-items:center; gap:12px;">
                                    <span style="font-size:1.25rem;">🎯</span>
                                    <div>
                                        <div style="font-size:0.86rem; font-weight:600; color:#F8FAFC;">Rapport de Cycle Lead Hunter</div>
                                        <div style="font-size:0.73rem; color:#64748B;">Nouveaux commerces chassés sur Google Maps</div>
                                    </div>
                                </div>
                                <div style="display:flex; align-items:center; gap:10px;">
                                    <span id="badge-notify-hunter" style="font-size:0.72rem; font-weight:700; color:${sequenceSettings.notifyOnHunterBatch !== false ? '#10B981' : '#64748B'}; background:${sequenceSettings.notifyOnHunterBatch !== false ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)'}; border:1px solid ${sequenceSettings.notifyOnHunterBatch !== false ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)'}; padding:2px 8px; border-radius:4px; text-transform:uppercase;">
                                        ${sequenceSettings.notifyOnHunterBatch !== false ? 'Actif' : 'Désactivé'}
                                    </span>
                                    <label class="ai-toggle-switch" style="position:relative; display:inline-block; width:44px; height:22px; margin:0; flex-shrink:0;" title="Activer / Désactiver cette alerte">
                                        <input type="checkbox" id="cfg-notify-hunter" ${sequenceSettings.notifyOnHunterBatch !== false ? 'checked' : ''} onchange="window.handleNotificationTriggerToggle('notifyOnHunterBatch', this.checked)">
                                        <span class="ai-slider"></span>
                                    </label>
                                </div>
                            </div>

                            <!-- Trigger 4: Note d'Appel Vocal Vapi -->
                            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); padding:10px 14px; border-radius:10px; display:flex; align-items:center; justify-content:space-between; gap:12px;">
                                <div style="display:flex; align-items:center; gap:12px;">
                                    <span style="font-size:1.25rem;">📞</span>
                                    <div>
                                        <div style="font-size:0.86rem; font-weight:600; color:#F8FAFC;">Note d'Appel Vocal (Assistant Vapi)</div>
                                        <div style="font-size:0.73rem; color:#64748B;">Rapport de fin d'appel avec coordonnées et besoins du lead</div>
                                    </div>
                                </div>
                                <div style="display:flex; align-items:center; gap:10px;">
                                    <span id="badge-notify-vapi" style="font-size:0.72rem; font-weight:700; color:${sequenceSettings.notifyOnVapiCall !== false ? '#10B981' : '#64748B'}; background:${sequenceSettings.notifyOnVapiCall !== false ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)'}; border:1px solid ${sequenceSettings.notifyOnVapiCall !== false ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)'}; padding:2px 8px; border-radius:4px; text-transform:uppercase;">
                                        ${sequenceSettings.notifyOnVapiCall !== false ? 'Actif' : 'Désactivé'}
                                    </span>
                                    <label class="ai-toggle-switch" style="position:relative; display:inline-block; width:44px; height:22px; margin:0; flex-shrink:0;" title="Activer / Désactiver cette alerte">
                                        <input type="checkbox" id="cfg-notify-vapi" ${sequenceSettings.notifyOnVapiCall !== false ? 'checked' : ''} onchange="window.handleNotificationTriggerToggle('notifyOnVapiCall', this.checked)">
                                        <span class="ai-slider"></span>
                                    </label>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Card 3: Google Calendar Sync & Triple Rappel RDV (Full Width) -->
            <div style="background:#12151B; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:20px; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div style="width:38px; height:38px; border-radius:10px; background:${isGoogleConnected ? 'rgba(16,185,129,0.12)' : 'rgba(223,165,58,0.12)'}; border:1px solid ${isGoogleConnected ? 'rgba(16,185,129,0.3)' : 'rgba(223,165,58,0.3)'}; display:flex; align-items:center; justify-content:center; color:${isGoogleConnected ? '#10B981' : 'var(--gold)'}; flex-shrink:0;">
                            ${isGoogleConnected ? SEQ_SVGS.check : SEQ_SVGS.clock}
                        </div>
                        <div>
                            <div style="display:flex; align-items:center; gap:8px;">
                                <h4 style="margin:0; font-size:1.05rem; font-weight:700; color:#F8FAFC;">Google Calendar Sync & Triple Rappel RDV</h4>
                                <span style="font-size:0.72rem; font-weight:700; padding:2px 8px; border-radius:4px; background:${isGoogleConnected ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)'}; color:${isGoogleConnected ? '#10B981' : '#F59E0B'}; border:1px solid ${isGoogleConnected ? 'rgba(16,185,129,0.25)' : 'rgba(245,158,11,0.25)'};">
                                    ${isGoogleConnected ? `✓ Connecté (${googleEmail || 'Google Agenda'})` : 'En attente de connexion'}
                                </span>
                            </div>
                            <div class="text-xs text-muted" style="margin-top:2px; font-size:0.78rem; color:#64748B;">
                                Synchronisation automatique de vos rendez-vous avec Google Agenda sur votre smartphone + rappels SMS.
                            </div>
                        </div>
                    </div>

                    <div>
                        ${isGoogleConnected ? `
                            <button type="button" class="lead-action-btn" onclick="window.disconnectGoogleCalendar()" style="color:#EF4444; border-color:rgba(239,68,68,0.3); font-size:0.8rem; padding:8px 14px;">
                                Déconnecter
                            </button>
                        ` : `
                            <button type="button" class="lead-action-btn primary" onclick="window.connectGoogleCalendar()" style="background:rgba(223,165,58,0.15); border-color:var(--gold); color:var(--gold); font-weight:700; font-size:0.84rem; display:flex; align-items:center; gap:6px; padding:8px 16px;">
                                <span>📅</span> Connecter mon Google Agenda
                            </button>
                        `}
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px; margin-bottom:12px;">
                    <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); border-radius:8px; padding:12px 14px;">
                        <div style="font-size:0.82rem; font-weight:600; color:var(--gold);">1. Rappel J-24h</div>
                        <div style="font-size:0.74rem; color:#64748B; margin-top:3px;">Confirmation d'horaire et préparation de la session découverte.</div>
                    </div>
                    <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); border-radius:8px; padding:12px 14px;">
                        <div style="font-size:0.82rem; font-weight:600; color:var(--gold);">2. Rappel H-1h</div>
                        <div style="font-size:0.74rem; color:#64748B; margin-top:3px;">Rappel de courtoisie 60 minutes avant l'appel.</div>
                    </div>
                    <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); border-radius:8px; padding:12px 14px;">
                        <div style="font-size:0.82rem; font-weight:600; color:var(--gold);">3. Rappel H-0 (Meet)</div>
                        <div style="font-size:0.74rem; color:#64748B; margin-top:3px;">Envoi automatique du lien direct Google Meet à l'heure du RDV.</div>
                    </div>
                </div>

                <div style="font-size:0.78rem; color:#94A3B8; background:rgba(223,165,58,0.06); padding:10px 14px; border-radius:8px; border:1px solid rgba(223,165,58,0.15); display:flex; align-items:center; gap:8px;">
                    ${SEQ_SVGS.shield}
                    <span>Dès qu'un prospect prend rendez-vous, l'événement est synchronisé avec Google Calendar et une alerte instantanée est envoyée à l'administrateur (+1 506 233-7006).</span>
                </div>
            </div>

            <!-- Card 4: Règles de Fuseaux Horaires (Canada & USA) -->
            <div style="background:#12151B; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:20px; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                <div style="display:flex; align-items:center; gap:12px; margin-bottom:12px;">
                    <div style="width:38px; height:38px; border-radius:10px; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.3); display:flex; align-items:center; justify-content:center; color:#38BDF8; flex-shrink:0;">
                        ${SEQ_SVGS.clock}
                    </div>
                    <div>
                        <h4 style="margin:0; font-size:1.05rem; font-weight:700; color:#F8FAFC;">Règles de Fuseaux Horaires (Canada & USA)</h4>
                        <div class="text-xs text-muted" style="margin-top:2px; font-size:0.78rem; color:#64748B;">
                            Résolution multi-signaux : Code Postal Canadien (FSA), ZIP Code US et indicatif régional.
                        </div>
                    </div>
                </div>

                <div style="line-height:1.6; background:rgba(255,255,255,0.02); padding:14px; border-radius:8px; border:1px solid rgba(255,255,255,0.04); font-size:0.82rem; color:#94A3B8;">
                    <div style="margin-bottom:6px;"><strong style="color:#CBD5E1;">Plage autorisée :</strong> Envois exclusivement entre <strong style="color:#CBD5E1;">09h00 et 18h00</strong> dans le fuseau local du prospect (du lundi au vendredi).</div>
                    <div style="margin-bottom:6px;"><strong style="color:#CBD5E1;">Protection Nuit & Week-end :</strong> Décalage automatique au prochain jour ouvrable à <strong style="color:#CBD5E1;">10h15 locale</strong>.</div>
                    <div><strong style="color:#CBD5E1;">Couverture complète :</strong> Eastern, Central, Mountain, Pacific, Alaska et Hawaï supportés avec respect strict des normes antipollution / TCPA.</div>
                </div>
            </div>
        </div>
    `;
    window.loadSmsPoolStats();
}

/**
 * Action: Save Sequence Settings
 */
async function handleSaveSettings(newSettings) {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences/settings`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(newSettings)
        });
        const data = await resp.json();
        if (data.success) {
            sequenceSettings = { ...sequenceSettings, ...newSettings };
            if (newSettings.dryRun !== undefined) {
                window.isMasterDryRun = Boolean(newSettings.dryRun);
                if (typeof window.setLeadsSubfilter === 'function') {
                    window.setLeadsSubfilter(window.currentSubfilter || 'ALL', false);
                }
            }
        }
    } catch (e) {
        console.error("Save settings error:", e);
    }
}

window.handleMasterAlertsToggle = async (isChecked) => {
    sequenceSettings.adminAlertsEnabled = isChecked;

    const badgeEl = document.getElementById('badge-master-alerts');
    if (badgeEl) {
        badgeEl.textContent = isChecked ? 'Actif' : 'Désactivé';
        badgeEl.style.color = isChecked ? '#10B981' : '#64748B';
        badgeEl.style.background = isChecked ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)';
        badgeEl.style.borderColor = isChecked ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)';
    }

    try {
        await handleSaveSettings({
            adminAlertsEnabled: isChecked
        });

        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        await fetch(`${API_BASE}/api/hunter/config`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                adminAlertsEnabled: isChecked
            })
        }).catch(() => {});

        window.showToast?.(
            isChecked ? "Canal SMS Direct activé !" : "Canal SMS Direct désactivé (alertes en pause)",
            isChecked ? "success" : "info"
        );
    } catch (err) {
        console.error("[Notifications] Master alert toggle error:", err);
        window.showToast?.("Erreur lors de la mise à jour du canal SMS", "error");
    }
};

window.handleMasterEmailAlertsToggle = async (isChecked) => {
    sequenceSettings.adminEmailAlertsEnabled = isChecked;

    const badgeEl = document.getElementById('badge-master-email-alerts');
    if (badgeEl) {
        badgeEl.textContent = isChecked ? 'Actif' : 'Désactivé';
        badgeEl.style.color = isChecked ? '#10B981' : '#64748B';
        badgeEl.style.background = isChecked ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)';
        badgeEl.style.borderColor = isChecked ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)';
    }

    try {
        await handleSaveSettings({
            adminEmailAlertsEnabled: isChecked
        });

        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        await fetch(`${API_BASE}/api/hunter/config`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                adminEmailAlertsEnabled: isChecked
            })
        }).catch(() => {});

        window.showToast?.(
            isChecked ? "Canal Courriel Direct activé !" : "Canal Courriel Direct désactivé (alertes courriel en pause)",
            isChecked ? "success" : "info"
        );
    } catch (err) {
        console.error("[Notifications] Master email alert toggle error:", err);
        window.showToast?.("Erreur lors de la mise à jour du canal Courriel", "error");
    }
};

window.handleNotificationTriggerToggle = async (triggerKey, isChecked) => {
    sequenceSettings[triggerKey] = isChecked;

    const badgeMap = {
        notifyOnReply: 'badge-notify-reply',
        notifyOnBooking: 'badge-notify-booking',
        notifyOnHunterBatch: 'badge-notify-hunter',
        notifyOnVapiCall: 'badge-notify-vapi'
    };
    const badgeId = badgeMap[triggerKey];
    if (badgeId) {
        const badgeEl = document.getElementById(badgeId);
        if (badgeEl) {
            badgeEl.textContent = isChecked ? 'Actif' : 'Désactivé';
            badgeEl.style.color = isChecked ? '#10B981' : '#64748B';
            badgeEl.style.background = isChecked ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.05)';
            badgeEl.style.borderColor = isChecked ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)';
        }
    }

    try {
        await handleSaveSettings({
            [triggerKey]: isChecked
        });

        if (triggerKey === 'notifyOnHunterBatch') {
            const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
            await fetch(`${API_BASE}/api/hunter/config`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    notifyOnHunterBatch: isChecked
                })
            }).catch(() => {});
        }

        const labels = {
            notifyOnReply: "Alerte Réponse Prospect",
            notifyOnBooking: "Alerte Rendez-vous Réservé",
            notifyOnHunterBatch: "Rapport Cycle Lead Hunter",
            notifyOnVapiCall: "Note d'Appel Vocal Vapi"
        };
        const title = labels[triggerKey] || "Notification";
        const stateStr = isChecked ? "activée" : "désactivée";
        window.showToast?.(`${title} ${stateStr} avec succès`, isChecked ? "success" : "info");
    } catch (err) {
        console.error("[Notifications] Erreur de bascule du déclencheur:", err);
        window.showToast?.("Erreur lors de l'enregistrement de l'alerte", "error");
    }
};

window.saveAdminSettings = async () => {
    const phone = document.getElementById('cfg-admin-phone')?.value.trim();
    const enabled = document.getElementById('cfg-admin-enabled')?.checked;
    const email = document.getElementById('cfg-admin-email')?.value.trim();
    const emailEnabled = document.getElementById('cfg-admin-email-enabled')?.checked;
    const notifyOnReply = document.getElementById('cfg-notify-reply')?.checked;
    const notifyOnBooking = document.getElementById('cfg-notify-booking')?.checked;
    const notifyOnHunterBatch = document.getElementById('cfg-notify-hunter')?.checked;
    const notifyOnVapiCall = document.getElementById('cfg-notify-vapi')?.checked;
    const usTelnyxPhone = document.getElementById('cfg-us-telnyx-phone')?.value.trim();

    const usGlobalCap = document.getElementById('cfg-us-global-cap')?.value;
    const tmobileCap = document.getElementById('cfg-tmobile-cap')?.value;
    const caGlobalCap = document.getElementById('cfg-ca-global-cap')?.value;
    const collectPool = (listId) => {
        const rows = document.querySelectorAll(`#${listId} [data-pool-row]`);
        if (!rows.length) return null;
        return Array.from(rows).map(r => ({
            number: r.querySelector('[data-f="number"]')?.value.trim() || '',
            label: r.querySelector('[data-f="label"]')?.value.trim() || '',
            state: r.querySelector('[data-f="state"]')?.value.trim().toUpperCase() || '',
            dailyCap: parseInt(r.querySelector('[data-f="dailyCap"]')?.value, 10) || 200,
            warmedUp: Boolean(r.querySelector('[data-f="warmedUp"]')?.checked),
            active: Boolean(r.querySelector('[data-f="active"]')?.checked),
            warmupStartDate: r.dataset.warmupStart || new Date().toISOString().slice(0, 10)
        })).filter(p => p.number);
    };
    const usTelnyxPhones = collectPool('sms-pool-us-list');
    const caTwilioPhones = collectPool('sms-pool-ca-list');

    const payload = {
        adminAlertPhone: phone || '+15062337006',
        adminAlertsEnabled: Boolean(enabled),
        adminAlertEmail: email || 'benjamin@solutionsquasar.ca',
        adminEmailAlertsEnabled: Boolean(emailEnabled),
        usSmsProvider: 'telnyx',
        ...(usTelnyxPhone ? { usTelnyxPhone } : {}),
        ...(usTelnyxPhones ? { usTelnyxPhones } : {}),
        ...(caTwilioPhones ? { caTwilioPhones } : {}),
        ...(usGlobalCap ? { usGlobalDailyCap: parseInt(usGlobalCap, 10) } : {}),
        ...(tmobileCap ? { tmobileDailyCap: parseInt(tmobileCap, 10) } : {}),
        ...(caGlobalCap ? { caGlobalDailyCap: parseInt(caGlobalCap, 10) } : {})
    };
    // Prospecting email settings (only when that section is on screen)
    const emailFields = { emailFromName: 'cfg-email-from-name', emailCompany: 'cfg-email-company', emailPostalAddress: 'cfg-email-postal', emailDailyCap: 'cfg-email-daily-cap', emailTestRecipient: 'cfg-email-test-to', emailSignatureImageUrl: 'cfg-email-signature', emailPhone: 'cfg-email-phone', emailContactEmail: 'cfg-email-contact', emailWebsite: 'cfg-email-website' };
    Object.entries(emailFields).forEach(([key, id]) => {
        const el = document.getElementById(id);
        if (el) payload[key] = el.value.trim();
    });
    const emailLiveEl = document.getElementById('cfg-email-live');
    if (emailLiveEl) payload.emailLiveEnabled = Boolean(emailLiveEl.checked);
    if (notifyOnReply !== undefined) payload.notifyOnReply = Boolean(notifyOnReply);
    if (notifyOnBooking !== undefined) payload.notifyOnBooking = Boolean(notifyOnBooking);
    if (notifyOnHunterBatch !== undefined) payload.notifyOnHunterBatch = Boolean(notifyOnHunterBatch);
    if (notifyOnVapiCall !== undefined) payload.notifyOnVapiCall = Boolean(notifyOnVapiCall);

    await handleSaveSettings(payload);

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        await fetch(`${API_BASE}/api/hunter/config`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                adminAlertPhone: phone || '+15062337006',
                adminAlertsEnabled: Boolean(enabled),
                adminAlertEmail: email || 'benjamin@solutionsquasar.ca',
                adminEmailAlertsEnabled: Boolean(emailEnabled),
                ...(notifyOnHunterBatch !== undefined ? { notifyOnHunterBatch: Boolean(notifyOnHunterBatch) } : {})
            })
        });
    } catch (_) {}

    window.showToast("Paramètres des canaux d'alertes enregistrés avec succès !", "success");
};

window.connectGoogleCalendar = async () => {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/integrations/google/auth-url?projectId=master_admin`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (data.url) {
            window.location.href = data.url;
        } else {
            throw new Error(data.error || "Impossible de générer le lien de connexion Google.");
        }
    } catch (e) {
        window.showToast?.(`Erreur Google Auth : ${e.message}`, "error");
    }
};

window.disconnectGoogleCalendar = async () => {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/integrations/google/disconnect`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast?.("Google Calendar déconnecté avec succès.", "info");
            renderSequencesSettingsTab();
        }
    } catch (e) {
        window.showToast?.(`Erreur : ${e.message}`, "error");
    }
};

window.testTelnyxUsSms = () => {
    const defaultTarget = document.getElementById('cfg-admin-phone')?.value.trim() || sequenceSettings.adminAlertPhone || '+15062337006';
    const senderNum = document.getElementById('cfg-us-telnyx-phone')?.value.trim() || sequenceSettings.usTelnyxPhone || '+18327436292';
    document.getElementById('telnyx-test-modal')?.remove();
    const ov = document.createElement('div');
    ov.id = 'telnyx-test-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.75);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';
    ov.innerHTML = `<div style="width:min(440px,100%);background:#12151B;border:1px solid rgba(56,189,248,.3);border-radius:14px;padding:20px;color:#F8FAFC;box-shadow:0 20px 60px rgba(0,0,0,.6);">
        <h4 style="margin:0 0 6px;display:flex;align-items:center;gap:8px;color:#38BDF8;">🇺🇸 Tester l'envoi Telnyx USA</h4>
        <div style="font-size:.8rem;color:#94A3B8;margin-bottom:14px;">Expéditeur : <strong style="color:#F8FAFC;font-family:monospace;">${escapeHtml(senderNum)}</strong></div>
        <label style="display:block;font-size:.74rem;text-transform:uppercase;color:#94A3B8;font-weight:700;margin-bottom:6px;">Numéro destinataire (USA ou mobile de test)</label>
        <input id="tt-target" type="tel" value="${escapeHtml(defaultTarget)}" placeholder="+1..." style="width:100%;box-sizing:border-box;background:#090B0F;border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:9px 12px;color:#F8FAFC;font-family:monospace;font-size:.92rem;margin-bottom:14px;">
        <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="lead-action-btn" data-x>Annuler</button>
            <button type="button" class="lead-action-btn primary" data-go style="background:rgba(56,189,248,.16);border-color:#38BDF8;color:#38BDF8;font-weight:700;">Envoyer via Telnyx</button>
        </div>
    </div>`;
    document.body.appendChild(ov);
    ov.querySelector('[data-x]').onclick = () => ov.remove();
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) ov.remove(); });
    ov.querySelector('[data-go]').onclick = async (e) => {
        const targetPhone = ov.querySelector('#tt-target').value.trim();
        if (!targetPhone) return window.showToast?.('Entrez un numéro de téléphone.', 'error');
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Envoi…';
        try {
            const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
            if (senderNum) await handleSaveSettings({ usTelnyxPhone: senderNum, usSmsProvider: 'telnyx' });
            const resp = await fetch(`${API_BASE}/api/sequences/test-step`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    targetPhone,
                    forceProvider: 'telnyx',
                    text: 'Hey {{name}}, Ben from Solutions Quasar testing Telnyx US SMS routing for {{company}}!'
                })
            });
            const data = await resp.json();
            if (!resp.ok || !data.success) throw new Error(data.error || `HTTP ${resp.status}`);
            window.showToast?.(data.message, 'success');
            ov.remove();
        } catch (err) {
            window.showToast?.(`Erreur Telnyx : ${err.message}`, 'error');
            b.disabled = false; b.textContent = 'Envoyer via Telnyx';
        }
    };
};

/**
 * Action: Test Admin Alert SMS
 */
window.testAdminAlertSms = async () => {
    try {
        window.showToast("Envoi de l'alerte SMS test...", "info");
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences/test-admin-alert`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast(data.message, "success");
        } else {
            throw new Error(data.error);
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
    }
};

/**
 * Action: Test Admin Alert Email
 */
window.testAdminAlertEmail = async () => {
    try {
        const emailInput = document.getElementById('cfg-admin-email')?.value.trim();
        const targetEmail = emailInput || sequenceSettings.adminAlertEmail || 'benjamin@solutionsquasar.ca';
        window.showToast(`Envoi du courriel test à ${targetEmail}...`, "info");

        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences/test-admin-email`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ targetEmail })
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast(data.message, "success");
        } else {
            throw new Error(data.error);
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
    }
};

/**
 * Sequences Studio Action Handlers
 */
window.selectSequenceProfile = (sequenceId) => {
    selectedSequenceId = sequenceId;
    renderSequencesListTab();
};

window.insertVarIntoStep = (idx, varText) => {
    const el = document.getElementById(`seq-step-template-${idx}`);
    if (!el) return;
    const start = el.selectionStart !== undefined ? el.selectionStart : el.value.length;
    const end = el.selectionEnd !== undefined ? el.selectionEnd : el.value.length;
    el.value = el.value.substring(0, start) + varText + el.value.substring(end);
    el.focus();
    el.setSelectionRange(start + varText.length, start + varText.length);
    window.updateStepLiveStats(idx);
};

window.updateStepLiveStats = (idx) => {
    const el = document.getElementById(`seq-step-template-${idx}`);
    if (!el) return;
    const text = el.value;
    const charsEl = document.getElementById(`seq-step-chars-${idx}`);
    const segsEl = document.getElementById(`seq-step-segments-${idx}`);
    const uniEl = document.getElementById(`seq-step-unicode-wrap-${idx}`);
    const compEl = document.getElementById(`seq-step-compliance-${idx}`);
    const snippetEl = document.querySelector(`#seq-step-card-${idx} .seq-collapsed-text`);

    const isEmailStep = Boolean(document.getElementById(`seq-step-subject-${idx}`));
    const info = analyzeSmsGsm7(text);

    if (charsEl) {
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        charsEl.textContent = isEmailStep ? `${words} mots` : `${info.chars} car.`;
    }

    if (segsEl) {
        segsEl.textContent = `${info.segments} seg. (${info.max} max) · ${info.encoding}`;
        const warn = info.segments > 1 || info.encoding === 'Unicode';
        segsEl.style.color = warn ? '#F59E0B' : '#10B981';
        segsEl.style.background = warn ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.12)';
        segsEl.style.borderColor = warn ? 'rgba(245,158,11,0.28)' : 'rgba(16,185,129,0.28)';
    }

    if (uniEl) {
        if (info.encoding === 'Unicode') {
            uniEl.style.display = 'inline-flex';
            const sp = uniEl.querySelector('span');
            if (sp) sp.textContent = `⚠️ Unicode (${info.badChars.join(' ')})`;
        } else {
            uniEl.style.display = 'none';
        }
    }

    if (compEl) {
        const hasStop = /stop/i.test(text);
        compEl.innerHTML = hasStop
            ? `${SEQ_SVGS.check} Mention STOP conforme`
            : `${SEQ_SVGS.alertCircle} Mention STOP conseillée`;
        compEl.style.color = hasStop ? '#10B981' : '#F59E0B';
    }

    if (snippetEl) {
        snippetEl.textContent = text ? `"${text.slice(0, 85)}${text.length > 85 ? '...' : ''}"` : '""';
        snippetEl.title = text;
    }
};

window.cleanStepGsm7 = (idx) => {
    const el = document.getElementById(`seq-step-template-${idx}`);
    if (!el) return;
    el.value = cleanTextForGsm7(el.value);
    window.updateStepLiveStats(idx);
    window.showToast?.('Texte nettoyé en GSM-7 (160 car./segment)', 'success');
};

window.addStepVariant = (idx, initialText = '') => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq || !seq.steps?.[idx]) return;
    window.syncCurrentStepInputsToMemory(seq);
    const key = sequenceEditorLang === 'en' ? 'variants_en' : 'variants_fr';
    if (!Array.isArray(seq.steps[idx][key])) seq.steps[idx][key] = [];
    seq.steps[idx][key].push(initialText);
    renderSequenceStepsEditor(seq);
};

window.removeStepVariant = (idx, vIdx) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq || !seq.steps?.[idx]) return;
    window.syncCurrentStepInputsToMemory(seq);
    const key = sequenceEditorLang === 'en' ? 'variants_en' : 'variants_fr';
    if (Array.isArray(seq.steps[idx][key])) {
        seq.steps[idx][key].splice(vIdx, 1);
        renderSequenceStepsEditor(seq);
    }
};

window.generateAiStepVariants = async (idx) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    const baseEl = document.getElementById(`seq-step-template-${idx}`);
    const btn = document.getElementById(`btn-gen-var-${idx}`);
    if (!seq || !baseEl || !baseEl.value.trim()) {
        window.showToast?.('Écrivez d\'abord le message principal de cette étape.', 'warning');
        return;
    }
    window.syncCurrentStepInputsToMemory(seq);
    if (btn) { btn.disabled = true; btn.textContent = 'Génération…'; }
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const r = await fetch(`${API_BASE}/api/sequences/generate-variants`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ baseTemplate: baseEl.value.trim(), lang: sequenceEditorLang, count: 3 })
        });
        const d = await r.json();
        if (!d.success) throw new Error(d.error || 'Erreur génération');
        const key = sequenceEditorLang === 'en' ? 'variants_en' : 'variants_fr';
        const cur = Array.isArray(seq.steps[idx][key]) ? seq.steps[idx][key] : [];
        seq.steps[idx][key] = [...cur, ...(d.variants || [])];
        renderSequenceStepsEditor(seq);
        window.showToast?.(`${(d.variants || []).length} variantes GSM-7 ajoutées ! Pensez à enregistrer.`, 'success');
    } catch (e) {
        window.showToast?.(e.message, 'error');
        if (btn) { btn.disabled = false; btn.innerHTML = `${SEQ_SVGS.sparkles} Générer 3 variantes IA`; }
    }
};

function renderPoolRowHtml(p, kind) {
    const stageLbl = p.warmedUp || p.stage === 'warmed'
        ? '<span style="color:#10B981;">Chauffé</span>'
        : `<span style="color:#F59E0B;">Auto-Ramp J${p.dayNumber || 1} · max ${p.effectiveCap || 40}/j</span>`;
    const used = Number(p.usedToday || 0);
    const effCap = Number(p.effectiveCap || p.dailyCap || 200);
    const pct = Math.min(100, Math.round((used / Math.max(1, effCap)) * 100));
    return `<div data-pool-row data-warmup-start="${escapeHtml(p.warmupStartDate || new Date().toISOString().slice(0, 10))}" style="display:grid; grid-template-columns:22px 135px 1fr 56px 72px auto auto 24px; gap:6px; align-items:center; background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:6px 8px;">
        <input type="checkbox" data-f="active" ${p.active !== false ? 'checked' : ''} title="Actif">
        <input type="tel" data-f="number" value="${escapeHtml(p.number || '')}" placeholder="+1..." style="background:#11151E; border:1px solid rgba(255,255,255,0.08); border-radius:5px; padding:4px 7px; font-size:0.78rem; color:#F8FAFC; font-family:monospace;">
        <input type="text" data-f="label" value="${escapeHtml(p.label || '')}" placeholder="Ville / Libellé" style="background:#11151E; border:1px solid rgba(255,255,255,0.08); border-radius:5px; padding:4px 7px; font-size:0.76rem; color:#CBD5E1;">
        <input type="text" data-f="state" value="${escapeHtml(p.state || '')}" placeholder="${kind === 'us' ? 'FL' : 'QC'}" maxlength="4" style="background:#11151E; border:1px solid rgba(255,255,255,0.08); border-radius:5px; padding:4px 6px; font-size:0.74rem; color:#38BDF8; text-align:center; text-transform:uppercase;">
        <input type="number" data-f="dailyCap" value="${Number(p.dailyCap || 200)}" min="10" max="500" title="Plafond cible / jour" style="background:#11151E; border:1px solid rgba(255,255,255,0.08); border-radius:5px; padding:4px 6px; font-size:0.75rem; color:#F8FAFC; text-align:center;">
        <label style="display:inline-flex; align-items:center; gap:4px; font-size:0.7rem; color:#94A3B8; white-space:nowrap; cursor:pointer;" title="Cocher si ce numéro est déjà chauffé"><input type="checkbox" data-f="warmedUp" ${p.warmedUp ? 'checked' : ''}> ${stageLbl}</label>
        <span style="font-size:0.71rem; color:${pct >= 90 ? '#F87171' : '#94A3B8'}; white-space:nowrap; font-family:monospace;">${used}/${effCap}</span>
        <button type="button" onclick="this.closest('[data-pool-row]').remove()" style="background:none; border:none; color:#F87171; cursor:pointer; font-size:0.85rem; padding:0;" title="Retirer">✕</button>
    </div>`;
}

window.addPoolPhoneRow = (kind) => {
    const list = document.getElementById(kind === 'us' ? 'sms-pool-us-list' : 'sms-pool-ca-list');
    if (!list) return;
    const today = new Date().toISOString().slice(0, 10);
    list.insertAdjacentHTML('beforeend', renderPoolRowHtml({ number: '+1', label: '', state: '', dailyCap: kind === 'us' ? 200 : 250, warmedUp: false, active: true, warmupStartDate: today, usedToday: 0, effectiveCap: 40, stage: 'week1', dayNumber: 1 }, kind));
};

window.loadSmsPoolStats = async () => {
    const gBox = document.getElementById('sms-pool-gauges');
    const usBox = document.getElementById('sms-pool-us-list');
    const caBox = document.getElementById('sms-pool-ca-list');
    if (!gBox || !usBox || !caBox) return;
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const r = await fetch(`${API_BASE}/api/sequences/pool-stats`, { headers: { Authorization: `Bearer ${token}` } });
        const d = await r.json();
        if (!d.success || !d.stats) throw new Error(d.error || 'Erreur quotas');
        const s = d.stats;
        const tmUsed = Number(s.byCarrier?.tmobile || 0);
        const attUsed = Number(s.byCarrier?.att || 0);
        const vzUsed = Number(s.byCarrier?.verizon || 0);
        const gauge = (lbl, val, sub, col = '#38BDF8') => `<div style="background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:8px 10px;"><div style="font-size:0.68rem; text-transform:uppercase; color:#64748B; font-weight:700;">${lbl}</div><div style="font-size:1rem; font-weight:800; color:${col}; margin-top:2px;">${val}</div><div style="font-size:0.68rem; color:#94A3B8;">${sub}</div></div>`;
        gBox.innerHTML = [
            gauge('USA Aujourd\'hui', `${s.usTotalToday} / ${s.usGlobalDailyCap}`, `Capacité Auto-Ramp : ${s.usCapacityToday}/j`, s.usTotalToday >= s.usGlobalDailyCap ? '#F87171' : '#38BDF8'),
            gauge('T-Mobile (PT)', `${tmUsed} / ${s.tmobileDailyCap}`, s.tmobileBlocked ? '⚠️ Bloqué (40016)' : 'Reset minuit PT · max 2000', s.tmobileBlocked || tmUsed >= s.tmobileDailyCap ? '#F87171' : '#10B981'),
            gauge('AT&T / Verizon', `${attUsed} · ${vzUsed}`, `Autres : ${Number(s.byCarrier?.other || 0)} seg.`, '#CBD5E1'),
            gauge('Canada (Twilio)', `${s.caTotalToday} / ${s.caGlobalDailyCap}`, `Capacité pool : ${s.caCapacityToday}/j`, 'var(--gold)')
        ].join('');
        usBox.innerHTML = (s.usPhones || []).map(p => renderPoolRowHtml(p, 'us')).join('');
        caBox.innerHTML = (s.caPhones || []).map(p => renderPoolRowHtml(p, 'ca')).join('');
    } catch (e) {
        gBox.innerHTML = `<div style="color:#F87171; font-size:0.76rem;">Impossible de charger les quotas : ${escapeHtml(e.message)}</div>`;
    }
};

window.switchSequenceEditorLang = (lang) => {
    // 1. Sync currently visible step text back to model in memory so user edits aren't lost
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (seq) {
        window.syncCurrentStepInputsToMemory(seq);
    }

    // 2. Switch language
    sequenceEditorLang = lang;

    // 3. Update modal header buttons styling if open
    const btnFr = document.getElementById('btn-lang-fr');
    const btnEn = document.getElementById('btn-lang-en');
    if (btnFr) {
        btnFr.style.background = lang === 'fr' ? 'rgba(223,165,58,0.2)' : 'transparent';
        btnFr.style.color = lang === 'fr' ? 'var(--gold)' : '#94A3B8';
        btnFr.style.borderColor = lang === 'fr' ? 'rgba(223,165,58,0.35)' : 'transparent';
    }
    if (btnEn) {
        btnEn.style.background = lang === 'en' ? 'rgba(56,189,248,0.2)' : 'transparent';
        btnEn.style.color = lang === 'en' ? '#38BDF8' : '#94A3B8';
        btnEn.style.borderColor = lang === 'en' ? 'rgba(56,189,248,0.35)' : 'transparent';
    }

    // 4. Re-render modal steps if modal is open, preserving scroll position
    const modalStepsContainer = document.getElementById('seq-modal-steps-container');
    if (modalStepsContainer && seq) {
        const prevScroll = modalStepsContainer.scrollTop;
        renderModalSteps(seq);
        modalStepsContainer.scrollTop = prevScroll;
    } else {
        renderSequencesListTab();
    }
};

// --- COLLAPSIBLE ACCORDION STATE & ACTIONS ---
window.collapsedSteps = window.collapsedSteps || {};

window.toggleStepCollapse = (idx) => {
    window.collapsedSteps[idx] = !window.collapsedSteps[idx];
    const card = document.getElementById(`seq-step-card-${idx}`);
    if (card) {
        if (window.collapsedSteps[idx]) {
            card.classList.add('is-collapsed');
        } else {
            card.classList.remove('is-collapsed');
        }
    }
};

window.collapseAllSteps = (collapse) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq || !Array.isArray(seq.steps)) return;
    seq.steps.forEach((_, i) => {
        window.collapsedSteps[i] = collapse;
        const card = document.getElementById(`seq-step-card-${i}`);
        if (card) {
            if (collapse) card.classList.add('is-collapsed');
            else card.classList.remove('is-collapsed');
        }
    });
};

// --- DYNAMIC STEPS MANAGEMENT (ADD, DELETE, REORDER) ---

window.syncCurrentStepInputsToMemory = (seq) => {
    if (!seq || !Array.isArray(seq.steps)) return;
    const isEn = sequenceEditorLang === 'en';

    // Synchronize header inputs (from modal or inline)
    const nameEl = document.getElementById('seq-modal-edit-name') || document.getElementById('seq-edit-name');
    if (nameEl && nameEl.value.trim()) seq.name = nameEl.value.trim();

    const descEl = document.getElementById('seq-modal-edit-desc') || document.getElementById('seq-edit-desc');
    if (descEl) seq.description = descEl.value.trim();

    const catEl = document.getElementById('seq-modal-target-category') || document.getElementById('seq-target-category');
    if (catEl && catEl.value) seq.targetCategory = catEl.value;

    const countryEl = document.getElementById('seq-modal-target-country') || document.getElementById('seq-target-country');
    if (countryEl && countryEl.value) seq.targetCountry = countryEl.value;

    seq.steps.forEach((st, i) => {
        const templateEl = document.getElementById(`seq-step-template-${i}`);
        const delayEl = document.getElementById(`seq-step-delay-${i}`);
        if (templateEl) {
            if (isEn) st.template_en = templateEl.value.trim();
            else st.template = templateEl.value.trim();
        }
        const varEls = document.querySelectorAll(`.seq-variant-input-${i}`);
        if (varEls.length || document.getElementById(`seq-step-variants-${i}`)) {
            const vals = Array.from(varEls).map(v => v.value.trim()).filter(Boolean);
            if (isEn) st.variants_en = vals;
            else st.variants_fr = vals;
        }
        const subjectEl = document.getElementById(`seq-step-subject-${i}`);
        if (subjectEl) {
            if (isEn) st.subject_en = subjectEl.value.trim();
            else st.subject = subjectEl.value.trim();
        }
        if (delayEl) {
            const val = parseFloat(delayEl.value);
            if (!isNaN(val)) st.delayHours = val;
        }
    });
};

window.addNewSequenceStep = () => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;
    if (!Array.isArray(seq.steps)) seq.steps = [];

    window.syncCurrentStepInputsToMemory(seq);

    const stepNum = seq.steps.length + 1;
    let defaultDelay = 72; // J+3
    if (seq.steps.length > 0) {
        const lastStep = seq.steps[seq.steps.length - 1];
        if (lastStep.delayHours < 24) defaultDelay = 24;
        else if (lastStep.delayHours < 72) defaultDelay = 72;
        else if (lastStep.delayHours < 168) defaultDelay = 168;
        else if (lastStep.delayHours < 336) defaultDelay = 336;
        else defaultDelay = lastStep.delayHours + 168;
    }

    const newStep = {
        stepNumber: stepNum,
        delayHours: defaultDelay,
        template: `Allo {{name}}, je fais un petit suivi pour {{company}}. Avez-vous eu l'occasion d'évaluer notre proposition ? [Rép. STOP pour cesser]`,
        template_en: `Hey {{name}}, just following up regarding {{company}}. Have you had a moment to review our proposal? [Reply STOP to opt out]`
    };

    seq.steps.push(newStep);
    window.collapsedSteps[seq.steps.length - 1] = false; // Auto-expand newly created step

    if (document.getElementById('seq-modal-steps-container')) {
        renderModalSteps(seq);
    } else {
        renderSequencesListTab();
    }
    window.showToast(`✓ Étape ${stepNum} ajoutée à la séquence. Pensez à enregistrer !`, "success");

    setTimeout(() => {
        const el = document.getElementById(`seq-step-card-${seq.steps.length - 1}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
};

window.deleteSequenceStep = (idx) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq || !Array.isArray(seq.steps)) return;

    if (seq.steps.length <= 1) {
        return window.showToast("Une séquence doit comporter au moins une étape.", "warning");
    }

    window.syncCurrentStepInputsToMemory(seq);

    const stepNum = seq.steps[idx].stepNumber || (idx + 1);
    seq.steps.splice(idx, 1);

    // Re-index steps
    seq.steps.forEach((st, i) => {
        st.stepNumber = i + 1;
    });

    window.collapsedSteps = {};
    if (document.getElementById('seq-modal-steps-container')) {
        renderModalSteps(seq);
    } else {
        renderSequencesListTab();
    }
    window.showToast(`Étape ${stepNum} supprimée. Cliquez sur "Enregistrer" pour valider.`, "info");
};

window.moveSequenceStep = (idx, direction) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq || !Array.isArray(seq.steps)) return;

    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= seq.steps.length) return;

    window.syncCurrentStepInputsToMemory(seq);

    const temp = seq.steps[idx];
    seq.steps[idx] = seq.steps[targetIdx];
    seq.steps[targetIdx] = temp;

    // Re-index step numbers
    seq.steps.forEach((st, i) => {
        st.stepNumber = i + 1;
    });

    window.collapsedSteps = {};
    if (document.getElementById('seq-modal-steps-container')) {
        renderModalSteps(seq);
    } else {
        renderSequencesListTab();
    }
    window.showToast(`Étape déplacée en position ${targetIdx + 1}.`, "info");
};

window.updateSequenceName = (name) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;
    seq.name = (name || '').trim() || seq.name;
};

window.updateSequenceDescription = (desc) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;
    seq.description = (desc || '').trim();
};

window.updateSequenceCategory = (category) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;
    seq.targetCategory = category;
};

window.updateSequenceCountry = (country) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;
    seq.targetCountry = country;
    const countryNames = {
        'ALL': 'Canada & USA (Amérique du Nord)',
        'CA': 'Canada (Québec & autres provinces)',
        'US': 'États-Unis (USA)'
    };
    window.showToast(`Pays cible défini sur "${countryNames[country] || country}". Enregistrez pour sauvegarder.`, "info");
};

window.updateSequenceAiScript = (value) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;
    seq.aiScript = String(value || '');
    const badge = document.getElementById('seq-ai-script-badge');
    if (badge) {
        const on = seq.aiScript.trim().length > 0;
        badge.textContent = on ? '· actif' : '· vide (prompt global utilisé)';
        badge.style.color = on ? '#34D399' : '#64748B';
    }
};

window.duplicateCurrentSequence = async () => {
    const currentSeq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!currentSeq) return;

    window.syncCurrentStepInputsToMemory(currentSeq);
    const nameVal = document.getElementById('seq-modal-edit-name')?.value.trim() || document.getElementById('seq-edit-name')?.value.trim() || currentSeq.name;
    const descVal = document.getElementById('seq-modal-edit-desc')?.value.trim() ?? document.getElementById('seq-edit-desc')?.value.trim() ?? (currentSeq.description || '');
    const categoryVal = document.getElementById('seq-modal-target-category')?.value || document.getElementById('seq-target-category')?.value || currentSeq.targetCategory || 'custom';
    const countryVal = document.getElementById('seq-modal-target-country')?.value || document.getElementById('seq-target-country')?.value || currentSeq.targetCountry || 'ALL';

    const newId = `seq_${categoryVal}_${Date.now()}`;
    const newName = `${nameVal} (Copie)`;

    const clonedSteps = (currentSeq.steps || []).map((st, i) => ({
        stepNumber: i + 1,
        delayHours: st.delayHours,
        template: st.template || '',
        template_en: st.template_en || '',
        ...(st.channel === 'email' ? { channel: 'email', subject: st.subject || '', subject_en: st.subject_en || '' } : {})
    }));

    const newSeq = {
        id: newId,
        name: newName,
        targetCategory: categoryVal,
        targetCountry: countryVal,
        description: descVal ? `${descVal} (Copie)` : 'Séquence dupliquée',
        active: true,
        isCustom: true,
        aiScript: currentSeq.aiScript || '',
        steps: clonedSteps
    };

    try {
        window.showToast("Duplication de la séquence en cours...", "info");
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(newSeq)
        });
        const data = await resp.json();
        if (data.success) {
            cachedSequences.push(newSeq);
            selectedSequenceId = newSeq.id;
            window.showToast(`✓ Séquence dupliquée : "${newSeq.name}"`, "success");
            renderSequencesListTab();
            window.openSequenceEditorModal(newSeq.id);
        } else {
            throw new Error(data.error || "Erreur lors de la duplication");
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
    }
};

window.duplicateSequenceFromList = async (seqId, event) => {
    if (event) event.stopPropagation();
    const sourceSeq = cachedSequences.find(s => s.id === seqId);
    if (!sourceSeq) return;

    const newId = `seq_${sourceSeq.targetCategory || 'custom'}_${Date.now()}`;
    const newName = `${sourceSeq.name} (Copie)`;

    const clonedSteps = (sourceSeq.steps || []).map((st, i) => ({
        stepNumber: i + 1,
        delayHours: st.delayHours,
        template: st.template || '',
        template_en: st.template_en || '',
        ...(st.channel === 'email' ? { channel: 'email', subject: st.subject || '', subject_en: st.subject_en || '' } : {})
    }));

    const newSeq = {
        id: newId,
        name: newName,
        targetCategory: sourceSeq.targetCategory || 'custom',
        targetCountry: sourceSeq.targetCountry || 'ALL',
        description: sourceSeq.description ? `${sourceSeq.description} (Copie)` : 'Séquence dupliquée',
        active: true,
        isCustom: true,
        aiScript: sourceSeq.aiScript || '',
        steps: clonedSteps
    };

    try {
        window.showToast("Duplication de la séquence en cours...", "info");
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(newSeq)
        });
        const data = await resp.json();
        if (data.success) {
            cachedSequences.push(newSeq);
            renderSequencesListTab();
            window.showToast(`✓ Séquence "${newSeq.name}" créée !`, "success");
            window.openSequenceEditorModal(newSeq.id);
        } else {
            throw new Error(data.error || "Erreur lors de la duplication");
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
    }
};

// Applies the saved sequence to the leads already running it: only steps not sent yet change, nothing is sent
async function resyncSequenceApi(seqId, apply) {
    const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
    const resp = await fetch(`${API_BASE}/api/sequences/${encodeURIComponent(seqId)}/resync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ apply })
    });
    const data = await resp.json();
    if (!data.success) throw new Error(data.error || 'Erreur de synchronisation');
    return data;
}

window.resyncCurrentSequenceLeads = async () => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;
    const btn = document.getElementById('btn-resync-current-seq');
    const setBusy = (busy, label) => {
        if (!btn) return;
        btn.disabled = busy;
        btn.innerHTML = busy
            ? `<span class="material-icons rotating" style="font-size:15px;">refresh</span> ${label}`
            : `<span class="material-icons" style="font-size:15px;">sync</span> Appliquer aux leads`;
    };
    try {
        // The resync reads the saved sequence: save what is on screen first
        setBusy(true, 'Enregistrement...');
        await window.saveCurrentSequence();
        setBusy(true, 'Analyse...');
        const preview = await resyncSequenceApi(seq.id, false);
        setBusy(false);

        const country = { US: '🇺🇸 USA', CA: '🇨🇦 Canada', ALL: 'CA & US' }[preview.targetCountry] || preview.targetCountry;
        if (!preview.toUpdate) {
            return window.erpAlert(`Les <strong>${preview.active}</strong> lead(s) actifs de « ${escapeHtml(preview.sequenceName)} » ont déjà ce contenu. Rien à mettre à jour.`, 'Séquence déjà à jour');
        }
        const steps = Object.entries(preview.byCurrentStep || {}).sort((a, b) => a[0] - b[0]).map(([k, v]) => `étape ${k} : ${v}`).join(' · ');
        const ok = await window.erpConfirm(`
            <p>Appliquer le contenu enregistré de <strong>« ${escapeHtml(preview.sequenceName)} »</strong> (${country}) à <strong>${preview.toUpdate}</strong> lead(s) sur ${preview.active} actifs.</p>
            <p style="font-size:0.85rem; color:#94A3B8;">Où en sont-ils : ${steps}</p>
            <ul style="font-size:0.85rem; margin:8px 0 0 18px;">
                <li>Seules les étapes pas encore envoyées changent (textes FR et EN, sujets, canal, délai, variantes).</li>
                <li>Conservé : ${preview.executedStepsKept} étape(s) déjà envoyées ou sautées, l'étape en cours de chaque lead.</li>
                <li>Échéances déplacées : ${preview.dueMoved}${preview.dueMoved ? ' (délai modifié, jamais avant maintenant)' : ' (délais inchangés)'}.</li>
                ${preview.completed ? `<li>${preview.completed} lead(s) n'ont plus d'étape à venir : séquence terminée.</li>` : ''}
                ${preview.skipped ? `<li>${preview.skipped} lead(s) ignoré(s) : un envoi est en cours.</li>` : ''}
                <li>Aucun SMS ni courriel n'est envoyé par cette action. Le script de l'agent IA s'applique déjà à tous.</li>
            </ul>`, 'Appliquer aux leads de la séquence');
        if (!ok) return;

        setBusy(true, 'Mise à jour...');
        const res = await resyncSequenceApi(seq.id, true);
        const errs = res.errors?.length ? ` · ${res.errors.length} erreur(s)` : '';
        window.showToast(`✓ ${res.updated} lead(s) mis à jour avec « ${res.sequenceName} »${errs}.`, res.errors?.length ? 'warning' : 'success');
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, 'error');
    } finally {
        setBusy(false);
    }
};

window.deleteCurrentSequence = () => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;

    if (DEFAULT_SEQUENCE_IDS.includes(seq.id)) {
        return window.showToast("Les séquences natives du système ne peuvent pas être supprimées.", "warning");
    }

    const doDelete = async () => {
        try {
            window.showToast("Suppression de la séquence...", "info");
            const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
            const resp = await fetch(`${API_BASE}/api/sequences/${seq.id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await resp.json();
            if (data.success) {
                cachedSequences = cachedSequences.filter(s => s.id !== seq.id);
                selectedSequenceId = cachedSequences[0]?.id || DEFAULT_SEQUENCE_IDS[0];
                document.getElementById('sequence-editor-modal')?.remove();
                window.showToast(`✓ Séquence "${seq.name}" supprimée avec succès.`, "success");
                renderSequencesListTab();
            } else {
                throw new Error(data.error || "Erreur de suppression");
            }
        } catch (e) {
            window.showToast(`Erreur : ${e.message}`, "error");
        }
    };

    if (window.showConfirmModal) {
        window.showConfirmModal({
            title: 'Supprimer la séquence',
            message: `Êtes-vous certain de vouloir supprimer la séquence <strong>"${escapeHtml(seq.name)}"</strong> ? Cette action est irréversible.`,
            confirmText: 'Supprimer définitivement',
            cancelText: 'Annuler',
            onConfirm: doDelete
        });
    } else {
        doDelete();
    }
};

window.deleteSequenceFromList = (seqId, event) => {
    if (event) event.stopPropagation();
    const seq = cachedSequences.find(s => s.id === seqId);
    if (!seq) return;

    if (DEFAULT_SEQUENCE_IDS.includes(seq.id)) {
        return window.showToast("Les séquences natives du système ne peuvent pas être supprimées.", "warning");
    }

    const doDelete = async () => {
        try {
            window.showToast("Suppression de la séquence...", "info");
            const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
            const resp = await fetch(`${API_BASE}/api/sequences/${seq.id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await resp.json();
            if (data.success) {
                cachedSequences = cachedSequences.filter(s => s.id !== seq.id);
                renderSequencesListTab();
                window.showToast(`✓ Séquence "${seq.name}" supprimée.`, "success");
            } else {
                throw new Error(data.error || "Erreur de suppression");
            }
        } catch (e) {
            window.showToast(`Erreur : ${e.message}`, "error");
        }
    };

    if (window.showConfirmModal) {
        window.showConfirmModal({
            title: 'Supprimer la séquence',
            message: `Êtes-vous certain de vouloir supprimer définitivement la séquence <strong>"${escapeHtml(seq.name)}"</strong> ?`,
            confirmText: 'Supprimer définitivement',
            cancelText: 'Annuler',
            onConfirm: doDelete
        });
    } else {
        doDelete();
    }
};

window.openCreateSequenceModal = (defaultCountry = 'ALL') => {
    const existing = document.getElementById('seq-create-modal');
    if (existing) existing.remove();

    const templateOptions = cachedSequences.map(s => {
        return `<option value="${s.id}">Copier le modèle : ${escapeHtml(s.name)} (${s.steps?.length || 4} étapes)</option>`;
    }).join('');

    const modalHtml = `
    <div id="seq-create-modal" class="crm-modal-overlay" style="z-index:9999; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,0.85); position:fixed; top:0; left:0; width:100vw; height:100vh; backdrop-filter:blur(8px);">
        <div class="crm-modal-content" style="width:92%; max-width:500px; background:#12151B; border:1px solid rgba(223,165,58,0.4); border-radius:14px; padding:24px 26px; box-shadow:0 25px 70px rgba(0,0,0,0.9); color:#F8FAFC;">
            
            <!-- Header -->
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px; border-bottom:1px solid rgba(255,255,255,0.08); padding-bottom:12px;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:34px; height:34px; border-radius:8px; background:rgba(223,165,58,0.12); border:1px solid rgba(223,165,58,0.3); display:flex; align-items:center; justify-content:center; color:var(--gold);">
                        <span class="material-icons" style="font-size:18px;">add_circle_outline</span>
                    </div>
                    <h3 style="margin:0; font-size:1.1rem; font-weight:700; color:#F8FAFC;">Nouvelle séquence SMS</h3>
                </div>
                <button type="button" onclick="document.getElementById('seq-create-modal')?.remove()" style="background:transparent; border:none; color:#94A3B8; cursor:pointer; padding:4px;" title="Fermer">
                    <span class="material-icons" style="font-size:20px;">close</span>
                </button>
            </div>

            <!-- Form -->
            <form id="form-create-sequence" onsubmit="window.handleCreateSequenceSubmit(event)" style="display:flex; flex-direction:column; gap:14px;">
                
                <div>
                    <label style="display:block; font-size:0.78rem; font-weight:600; color:#CBD5E1; margin-bottom:6px;">Nom de la séquence <span style="color:var(--gold);">*</span></label>
                    <input type="text" id="new-seq-name" required placeholder="Ex: Climatisation & Chauffage Québec" style="width:100%; box-sizing:border-box; background:#090B0F; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:9px 12px; font-size:0.86rem; color:#F8FAFC; outline:none;" onfocus="this.style.borderColor='var(--gold)';" onblur="this.style.borderColor='rgba(255,255,255,0.12)';">
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                    <div>
                        <label style="display:block; font-size:0.78rem; font-weight:600; color:#CBD5E1; margin-bottom:6px;">Type de lead cible</label>
                        <select id="new-seq-category" style="width:100%; box-sizing:border-box; background:#090B0F; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:9px 10px; font-size:0.82rem; color:#F8FAFC; outline:none; cursor:pointer;">
                            <option value="directory_only">Annuaire seul</option>
                            <option value="missing_gmb_website">Google Maps manquant</option>
                            <option value="no_website">Pas de site web</option>
                            <option value="outdated_website" selected>Site obsolète</option>
                            <option value="modern_no_ai">Sans agent IA</option>
                            <option value="social_only">Réseaux seuls</option>
                            <option value="custom">Sur-mesure / Autre</option>
                        </select>
                    </div>

                    <div>
                        <label style="display:block; font-size:0.78rem; font-weight:600; color:#CBD5E1; margin-bottom:6px;">Pays cible</label>
                        <select id="new-seq-country" style="width:100%; box-sizing:border-box; background:#090B0F; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:9px 10px; font-size:0.82rem; color:#F8FAFC; outline:none; cursor:pointer;">
                            <option value="ALL" ${defaultCountry === 'ALL' ? 'selected' : ''}>🇨🇦🇺🇸 Canada & USA (Tous)</option>
                            <option value="CA" ${defaultCountry === 'CA' ? 'selected' : ''}>🇨🇦 Canada (QC & autres)</option>
                            <option value="US" ${defaultCountry === 'US' ? 'selected' : ''}>🇺🇸 USA</option>
                        </select>
                    </div>
                </div>

                <div>
                    <label style="display:block; font-size:0.78rem; font-weight:600; color:#CBD5E1; margin-bottom:6px;">Modèle de départ</label>
                    <select id="new-seq-template-source" style="width:100%; box-sizing:border-box; background:#090B0F; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:9px 10px; font-size:0.82rem; color:#F8FAFC; outline:none; cursor:pointer;">
                        <option value="blank">Modèle vierge (1 étape prête à rédiger)</option>
                        ${templateOptions}
                    </select>
                </div>

                <div>
                    <label style="display:block; font-size:0.78rem; font-weight:600; color:#CBD5E1; margin-bottom:6px;">Description (optionnel)</label>
                    <input type="text" id="new-seq-desc" placeholder="Ex: Séquence ciblée pour commerces du Grand Montréal" style="width:100%; box-sizing:border-box; background:#090B0F; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:9px 12px; font-size:0.82rem; color:#94A3B8; outline:none;" onfocus="this.style.borderColor='var(--gold)';" onblur="this.style.borderColor='rgba(255,255,255,0.12)';">
                </div>

                <!-- Action Buttons -->
                <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:8px; border-top:1px solid rgba(255,255,255,0.08); padding-top:14px;">
                    <button type="button" class="btn btn-secondary" onclick="document.getElementById('seq-create-modal')?.remove()" style="padding:8px 18px; font-size:0.84rem;">Annuler</button>
                    <button type="submit" id="btn-submit-create-seq" class="btn btn-primary" style="padding:8px 22px; font-size:0.84rem; font-weight:700; background:rgba(223,165,58,0.2); border-color:var(--gold); color:var(--gold);">
                        Créer la séquence
                    </button>
                </div>
            </form>
        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);
    setTimeout(() => {
        document.getElementById('new-seq-name')?.focus();
    }, 100);
};

window.handleCreateSequenceSubmit = async (event) => {
    event.preventDefault();
    const name = document.getElementById('new-seq-name')?.value.trim();
    if (!name) return;

    const category = document.getElementById('new-seq-category')?.value || 'custom';
    const country = document.getElementById('new-seq-country')?.value || 'ALL';
    const sourceTemplate = document.getElementById('new-seq-template-source')?.value || 'blank';
    const desc = document.getElementById('new-seq-desc')?.value.trim() || '';

    const newId = `seq_${category}_${Date.now()}`;
    let steps = [];

    if (sourceTemplate === 'blank') {
        steps = [{
            stepNumber: 1,
            delayHours: 0.05,
            template: `Bonjour {{name}}, je vous contacte concernant {{company}} à {{city}}. Proposez-vous des devis en ligne ? [STOP pour désabonner]`,
            template_en: `Hello {{name}}, reaching out regarding {{company}} in {{city}}. Do you offer instant online quotes? [Reply STOP to opt out]`
        }];
    } else {
        const sourceSeq = cachedSequences.find(s => s.id === sourceTemplate);
        if (sourceSeq && Array.isArray(sourceSeq.steps)) {
            steps = sourceSeq.steps.map((st, i) => ({
                stepNumber: i + 1,
                delayHours: st.delayHours,
                template: st.template || '',
                template_en: st.template_en || '',
                ...(st.channel === 'email' ? { channel: 'email', subject: st.subject || '', subject_en: st.subject_en || '' } : {})
            }));
        } else {
            steps = [{
                stepNumber: 1,
                delayHours: 0.05,
                template: `Bonjour {{name}}, petit suivi pour {{company}}. [STOP pour cesser]`,
                template_en: `Hello {{name}}, quick follow-up for {{company}}. [STOP to opt out]`
            }];
        }
    }

    const newSeq = {
        id: newId,
        name,
        targetCategory: category,
        targetCountry: country,
        description: desc,
        active: true,
        isCustom: true,
        steps
    };

    const submitBtn = document.getElementById('btn-submit-create-seq');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">refresh</span> Création...`;
    }

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(newSeq)
        });
        const data = await resp.json();
        if (data.success) {
            document.getElementById('seq-create-modal')?.remove();
            cachedSequences.push(newSeq);
            selectedSequenceId = newSeq.id;
            window.showToast(`✓ Séquence "${newSeq.name}" créée avec succès !`, "success");
            renderSequencesListTab();
            window.openSequenceEditorModal(newSeq.id);
        } else {
            throw new Error(data.error || "Erreur de création");
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Créer la séquence';
        }
    }
};

window.saveCurrentSequence = async () => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;

    const isEn = sequenceEditorLang === 'en';
    const nameVal = document.getElementById('seq-modal-edit-name')?.value.trim() || document.getElementById('seq-edit-name')?.value.trim() || seq.name;
    const descVal = document.getElementById('seq-modal-edit-desc')?.value.trim() ?? document.getElementById('seq-edit-desc')?.value.trim() ?? (seq.description || '');
    const categoryVal = document.getElementById('seq-modal-target-category')?.value || document.getElementById('seq-target-category')?.value || seq.targetCategory || 'custom';
    const targetCountryVal = document.getElementById('seq-modal-target-country')?.value || document.getElementById('seq-target-country')?.value || seq.targetCountry || 'ALL';

    const newSteps = (seq.steps || []).map((st, i) => {
        const templateEl = document.getElementById(`seq-step-template-${i}`);
        const delayEl = document.getElementById(`seq-step-delay-${i}`);
        const templateVal = templateEl ? templateEl.value : undefined;
        const delayVal = delayEl ? parseFloat(delayEl.value) : undefined;
        const subjectEl = document.getElementById(`seq-step-subject-${i}`);
        const subjectPatch = st.channel === 'email' && subjectEl
            ? (isEn ? { subject_en: subjectEl.value.trim() } : { subject: subjectEl.value.trim() })
            : {};
        return {
            ...st,
            ...subjectPatch,
            channel: st.channel === 'email' ? 'email' : 'sms',
            stepNumber: i + 1,
            template: !isEn && templateVal !== undefined ? templateVal.trim() : (st.template || ''),
            template_en: isEn && templateVal !== undefined ? templateVal.trim() : (st.template_en || ''),
            delayHours: !isNaN(delayVal) ? delayVal : st.delayHours
        };
    });

    const saveBtns = [
        document.getElementById('btn-save-current-seq'),
        ...document.querySelectorAll('button[onclick*="saveCurrentSequence"]')
    ].filter(Boolean);

    saveBtns.forEach(b => {
        b.disabled = true;
        b.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">refresh</span> Enregistrement...`;
    });

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                ...seq,
                name: nameVal,
                description: descVal,
                targetCategory: categoryVal,
                targetCountry: targetCountryVal,
                aiScript: (document.getElementById('seq-modal-ai-script')?.value ?? seq.aiScript ?? '').trim(),
                steps: newSteps
            })
        });
        const data = await resp.json();
        if (data.success) {
            seq.name = nameVal;
            seq.description = descVal;
            seq.targetCategory = categoryVal;
            seq.targetCountry = targetCountryVal;
            seq.steps = newSteps;
            const idx = cachedSequences.findIndex(s => s.id === seq.id);
            if (idx !== -1) cachedSequences[idx] = seq;
            window.showToast(`✓ Séquence "${seq.name}" enregistrée avec succès !`, "success");
            renderSequencesListTab();
        } else {
            throw new Error(data.error || "Erreur de sauvegarde");
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
    } finally {
        saveBtns.forEach(b => {
            b.disabled = false;
            b.innerHTML = `${SEQ_SVGS.save} Enregistrer`;
        });
    }
};

window.testSingleStepSMS = async (idx) => {
    const text = document.getElementById(`seq-step-template-${idx}`)?.value.trim();
    if (!text) {
        return window.showToast("Le message SMS de cette étape est vide.", "warning");
    }

    const testBtn = document.getElementById(`btn-test-step-${idx}`);
    if (testBtn) {
        testBtn.disabled = true;
        testBtn.innerHTML = `<span class="material-icons rotating" style="font-size:14px;">refresh</span> Envoi...`;
    }

    try {
        window.showToast("Envoi du SMS test sur votre mobile...", "info");
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences/test-step`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                text,
                targetPhone: sequenceSettings.adminAlertPhone || '+15062337006'
            })
        });
        const data = await resp.json();
        if (data.success) {
            window.showToast(data.message, "success");
        } else {
            throw new Error(data.error || "Erreur lors de l'envoi");
        }
    } catch (e) {
        window.showToast(`Erreur Twilio : ${e.message}`, "error");
    } finally {
        if (testBtn) {
            testBtn.disabled = false;
            testBtn.innerHTML = `${SEQ_SVGS.send} Tester (${sequenceEditorLang === 'en' ? 'EN' : 'FR'})`;
        }
    }
};

// --- EMAIL STEPS: channel switch, preview and test send ---

const DEFAULT_EMAIL_STEP = {
    subject: '{{company}} · une question',
    subject_en: 'Quick question for {{company}}',
    template: "Bonjour {{name}},\n\nJe suis Benjamin, de Solutions Quasar. J'ai regardé la présence en ligne de {{company}} à {{city}}.\n\nJ'ai préparé une idée simple pour que plus de visiteurs vous appellent ou vous demandent une soumission.\n\nVoulez-vous que je vous l'envoie ? Un simple « oui » suffit.",
    template_en: "Hi {{name}},\n\nI'm Benjamin from Solutions Quasar. I took a look at how {{company}} shows up online in {{city}}.\n\nI put together a simple idea to get more visitors to call you or ask for a quote.\n\nWant me to send it over? A quick \"yes\" is all I need."
};

window.changeSequenceStepChannel = (idx, channel) => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq || !seq.steps?.[idx]) return;
    window.syncCurrentStepInputsToMemory(seq);
    const st = seq.steps[idx];
    st.channel = channel === 'email' ? 'email' : 'sms';
    if (st.channel === 'email') {
        const stripStop = (t) => String(t || '').replace(/\s*\[(Rép\.|Reply)?\s*STOP[^\]]*\]\s*/gi, ' ').trim();
        st.template = stripStop(st.template) || DEFAULT_EMAIL_STEP.template;
        st.template_en = stripStop(st.template_en) || DEFAULT_EMAIL_STEP.template_en;
        // first email of the sequence gets a subject; later ones answer in the same thread
        const isFirstEmail = !seq.steps.slice(0, idx).some(s => s.channel === 'email');
        if (st.subject === undefined) st.subject = isFirstEmail ? DEFAULT_EMAIL_STEP.subject : '';
        if (st.subject_en === undefined) st.subject_en = isFirstEmail ? DEFAULT_EMAIL_STEP.subject_en : '';
    }
    window.collapsedSteps[idx] = false;
    const container = document.getElementById('seq-modal-steps-container');
    if (container) {
        const prevScroll = container.scrollTop;
        renderModalSteps(seq);
        container.scrollTop = prevScroll;
    }
    window.showToast(st.channel === 'email' ? "Étape changée en courriel. N'oubliez pas d'enregistrer." : "Étape changée en SMS. N'oubliez pas d'enregistrer.", 'info');
};

async function emailStepApi(path, payload) {
    const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
    const resp = await fetch(`${API_BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.success) throw new Error(data.error || `Erreur ${resp.status}`);
    return data;
}

function emailTesterPayload(idx) {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    const lang = document.getElementById('email-tester-lang')?.value || sequenceEditorLang;
    if (seq) window.syncCurrentStepInputsToMemory(seq);
    const st = seq?.steps?.[idx] || {};
    const firstEmail = (seq?.steps || []).find(s => s.channel === 'email');
    const firstSubject = firstEmail && firstEmail !== st ? (lang === 'en' ? (firstEmail.subject_en || firstEmail.subject) : firstEmail.subject) : null;
    return {
        lang,
        subject: lang === 'en' ? (st.subject_en || '') : (st.subject || ''),
        body: lang === 'en' ? (st.template_en || '') : (st.template || ''),
        firstSubject: firstSubject || null,
        leadId: document.getElementById('email-tester-lead')?.value.trim() || null,
        to: document.getElementById('email-tester-to')?.value.trim() || null
    };
}

window.openEmailStepTester = (idx) => {
    document.getElementById('email-step-tester')?.remove();
    const defaultTo = sequenceSettings.emailTestRecipient || sequenceSettings.adminAlertEmail || '';
    const field = 'width:100%; background:#090B0F; border:1px solid rgba(255,255,255,0.1); border-radius:6px; padding:7px 10px; font-size:0.84rem; color:#E2E8F0; outline:none;';
    const wrap = document.createElement('div');
    wrap.id = 'email-step-tester';
    wrap.style.cssText = 'position:fixed; inset:0; z-index:10050; background:rgba(0,0,0,0.65); display:flex; align-items:center; justify-content:center; padding:20px;';
    wrap.innerHTML = `
        <div style="width:min(720px,100%); max-height:92vh; overflow:auto; background:#0F1218; border:1px solid rgba(96,165,250,0.3); border-radius:14px; padding:18px 20px; color:#E2E8F0;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                <div style="font-weight:700; font-size:1rem;">✉️ Tester le courriel de l'étape ${idx + 1}</div>
                <button type="button" class="seq-step-icon-btn" onclick="document.getElementById('email-step-tester').remove()" title="Fermer"><span class="material-icons" style="font-size:18px;">close</span></button>
            </div>
            <div style="display:grid; grid-template-columns:120px 1fr; gap:8px 10px; align-items:center; font-size:0.78rem; color:#94A3B8;">
                <label for="email-tester-lang">Langue</label>
                <select id="email-tester-lang" onchange="window.refreshEmailStepPreview(${idx})" style="${field}">
                    <option value="fr" ${sequenceEditorLang !== 'en' ? 'selected' : ''}>Français</option>
                    <option value="en" ${sequenceEditorLang === 'en' ? 'selected' : ''}>English</option>
                </select>
                <label for="email-tester-lead">Prospect</label>
                <input id="email-tester-lead" type="text" placeholder="Vide = prospect fictif · ou collez l'ID d'un vrai prospect" onchange="window.refreshEmailStepPreview(${idx})" style="${field}">
                <label for="email-tester-to">Envoyer à</label>
                <input id="email-tester-to" type="email" value="${escapeHtml(defaultTo)}" placeholder="votre adresse" style="${field}">
            </div>
            <div style="font-size:0.72rem; color:#64748B; margin:6px 0 12px 130px;">Le test part toujours à cette adresse, jamais au prospect. Il ne compte pas dans le maximum par jour.</div>
            <div id="email-tester-preview" style="background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:12px 14px; font-size:0.84rem; min-height:120px;">Chargement de l'aperçu...</div>
            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
                <button type="button" class="lead-action-btn" onclick="window.refreshEmailStepPreview(${idx})" style="font-size:0.8rem; padding:7px 12px;">Actualiser l'aperçu</button>
                <button type="button" id="email-tester-send" class="lead-action-btn primary" onclick="window.sendEmailStepTest(${idx})" style="font-size:0.8rem; padding:7px 14px; background:rgba(96,165,250,0.15); border-color:#60A5FA; color:#93C5FD; font-weight:700;">${SEQ_SVGS.send} M'envoyer ce test</button>
            </div>
        </div>`;
    wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    window.refreshEmailStepPreview(idx);
};

window.refreshEmailStepPreview = async (idx) => {
    const box = document.getElementById('email-tester-preview');
    if (!box) return;
    box.textContent = "Chargement de l'aperçu...";
    try {
        const d = await emailStepApi('/api/sequences/preview-email-step', emailTesterPayload(idx));
        const warn = (t) => `<div style="color:#F59E0B; font-size:0.76rem; margin-bottom:6px;">⚠️ ${escapeHtml(t)}</div>`;
        const ok = (t) => `<div style="color:#10B981; font-size:0.76rem; margin-bottom:6px;">✓ ${escapeHtml(t)}</div>`;
        box.innerHTML = `
            ${d.gmail.connected ? ok(`Envoi depuis ${d.gmail.email}`) : `<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; color:#F59E0B; font-size:0.78rem; margin-bottom:8px; padding:8px 10px; border:1px solid rgba(245,158,11,0.35); border-radius:8px; background:rgba(245,158,11,0.08);">
                <span>⚠️ Le Gmail de Quasar n'est pas connecté : aucun courriel ne peut partir (ni test, ni séquence).</span>
                <button type="button" class="lead-action-btn" onclick="window.connectQuasarGmail()" style="font-size:0.78rem; padding:6px 12px; border-color:#F59E0B; color:#FBBF24; font-weight:700; white-space:nowrap;">Connecter Gmail</button>
            </div>`}
            ${d.missingPostalAddress ? warn("Adresse postale manquante (Réglages → Courriels) : les vrais envois sont bloqués tant qu'elle est vide.") : ''}
            ${d.lead.sample ? `<div style="color:#94A3B8; font-size:0.76rem; margin-bottom:6px;">Prospect fictif : ${escapeHtml(d.lead.name)}</div>`
                : (d.eligibility.ok ? ok(`${d.lead.name} (${d.lead.country}) peut recevoir ce courriel à ${d.to}`) : warn(`${d.lead.name} ne recevrait PAS ce courriel : ${d.eligibility.label}. L'étape serait sautée.`))}
            <div style="border-top:1px solid rgba(255,255,255,0.06); margin:8px 0; padding-top:8px;"><span style="color:#94A3B8;">Objet :</span> <strong>${escapeHtml(d.subject)}</strong></div>
            ${d.html
                ? `<iframe id="email-tester-frame" sandbox="" title="Aperçu du courriel" style="width:100%; height:440px; border:0; border-radius:8px; background:#fff;"></iframe>
                   <details style="margin-top:8px;"><summary style="cursor:pointer; color:#94A3B8; font-size:0.76rem;">Version texte (logiciels sans HTML)</summary><pre style="white-space:pre-wrap; word-break:break-word; font-family:inherit; margin:6px 0 0; color:#CBD5E1; line-height:1.5;">${escapeHtml(d.body)}</pre></details>`
                : `<pre style="white-space:pre-wrap; word-break:break-word; font-family:inherit; margin:0; color:#CBD5E1; line-height:1.5;">${escapeHtml(d.body)}</pre>`}`;
        const frame = document.getElementById('email-tester-frame');
        if (frame && d.html) frame.srcdoc = d.html;
        const sendBtn = document.getElementById('email-tester-send');
        if (sendBtn) {
            sendBtn.disabled = !d.gmail.connected;
            sendBtn.title = d.gmail.connected ? '' : "Connectez d'abord le Gmail de Quasar";
            sendBtn.style.opacity = d.gmail.connected ? '1' : '0.5';
        }
    } catch (e) {
        box.innerHTML = `<div style="color:#F87171;">Aperçu impossible : ${escapeHtml(e.message)}</div>`;
    }
};

// Connects Quasar's own Gmail (the omnichannel inbox mailbox, not a client project's) and comes back here
window.connectQuasarGmail = async () => {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const returnTo = `${window.location.origin}${window.location.pathname}${window.location.hash || '#prospection'}`;
        const resp = await fetch(`${API_BASE}/api/integrations/gmail/auth-url?returnTo=${encodeURIComponent(returnTo)}`, { headers: { 'Authorization': `Bearer ${token}` } });
        const data = await resp.json();
        if (!data.url) throw new Error(data.error || 'Lien de connexion Google introuvable.');
        window.location.href = data.url;
    } catch (e) {
        window.showToast(`Connexion Gmail impossible : ${e.message}`, 'error');
    }
};

window.sendEmailStepTest = async (idx) => {
    const btn = document.getElementById('email-tester-send');
    const payload = emailTesterPayload(idx);
    if (!payload.body.trim()) return window.showToast("Le texte de ce courriel est vide.", 'warning');
    if (btn) { btn.disabled = true; btn.textContent = 'Envoi...'; }
    try {
        const d = await emailStepApi('/api/sequences/test-email-step', payload);
        window.showToast(d.message, 'success');
    } catch (e) {
        window.showToast(`Test non envoyé : ${e.message}`, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = `${SEQ_SVGS.send} M'envoyer ce test`; }
    }
};

window.resetCurrentSequence = () => {
    const seq = cachedSequences.find(s => s.id === selectedSequenceId);
    if (!seq) return;

    const doReset = async () => {
        try {
            window.showToast("Rétablissement du modèle par défaut...", "info");
            const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
            const resp = await fetch(`${API_BASE}/api/sequences/reset`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ sequenceId: seq.id })
            });
            const data = await resp.json();
            if (data.success && data.sequence) {
                const idx = cachedSequences.findIndex(s => s.id === seq.id);
                if (idx !== -1) cachedSequences[idx] = data.sequence;
                window.showToast(`✓ Modèle "${seq.name}" rétabli à l'état d'origine !`, "success");
                if (document.getElementById('seq-modal-steps-container')) {
                    renderModalSteps(data.sequence);
                }
                renderSequencesListTab();
            } else {
                throw new Error(data.error || "Erreur lors de la réinitialisation");
            }
        } catch (e) {
            window.showToast(`Erreur : ${e.message}`, "error");
        }
    };

    if (window.showConfirmModal) {
        window.showConfirmModal({
            title: 'Rétablir le modèle par défaut',
            message: `Voulez-vous rétablir les textes et délais d'origine pour la séquence "${seq.name}" ? Vos modifications actuelles seront écrasées.`,
            confirmText: 'Rétablir',
            cancelText: 'Annuler',
            onConfirm: doReset
        });
    } else {
        doReset();
    }
};

// Aliases for studio modal & backward compatibility
window.saveModalSequence = window.saveCurrentSequence;
window.duplicateModalSequence = window.duplicateCurrentSequence;
window.deleteModalSequence = window.deleteCurrentSequence;
window.resetModalSequence = window.resetCurrentSequence;
window.editSequence = (sequenceId) => {
    window.openSequenceEditorModal(sequenceId);
};
window.saveEditedSequence = window.saveCurrentSequence;

/**
 * Helper to build grouped sequence options
 */
const CA_NPA = /^(?:204|226|236|249|250|289|306|343|365|367|368|403|416|418|428|431|437|438|450|506|514|519|548|579|581|584|587|604|613|639|647|672|683|705|709|742|753|778|780|782|807|819|825|867|873|879|902|905)/;

// Same order as resolveLeadCountry on the server: country, postal code, province, then phone
function leadCountryCode(lead) {
    const c = String(lead.country || '').toUpperCase().trim();
    if (c === 'CA' || c === 'CAN' || c.includes('CANADA')) return 'CA';
    if (c === 'US' || c === 'USA' || c.includes('UNITED STATES') || c.includes('ÉTATS-UNIS')) return 'US';
    if (c === 'FR' || c === 'FRA' || c.includes('FRANCE')) return 'FR';
    if (c === 'GB' || c === 'UK' || c.includes('UNITED KINGDOM') || c.includes('ROYAUME-UNI')) return 'GB';
    if (/^[A-Z]\d[A-Z]/i.test(String(lead.postal_code || lead.postalCode || '').trim())) return 'CA';
    if (/^(QC|QUEBEC|QUÉBEC|ON|ONTARIO|BC|BRITISH COLUMBIA|AB|ALBERTA|MB|MANITOBA|SK|SASKATCHEWAN|NB|NEW BRUNSWICK|NS|NOVA SCOTIA|PEI?|PRINCE EDWARD ISLAND|NL|NEWFOUNDLAND|YT|YUKON|NT|NORTHWEST TERRITORIES|NU|NUNAVUT)$/i.test(String(lead.province || lead.state || '').trim())) return 'CA';
    const raw = String(lead.phone || lead.phoneNumber || lead.telephone || '').replace(/[^\d+]/g, '');
    if (/^(\+|00)33/.test(raw)) return 'FR';
    if (/^(\+|00)44/.test(raw)) return 'GB';
    const d = raw.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    return d.length === 10 ? (CA_NPA.test(d) ? 'CA' : 'US') : 'ALL';
}

// A sequence reserved to a country is only offered to the leads of that country
const sequencesFor = (country) => cachedSequences.filter(s => !s.targetCountry || s.targetCountry === 'ALL' || s.targetCountry === country);

function buildSequenceSelectOptions(selectedId, isUS, country) {
    if (!cachedSequences || cachedSequences.length === 0) {
        return `<option value="">Chargement des séquences...</option>`;
    }
    const offered = sequencesFor(country);
    if (!offered.length) return `<option value="">Aucune séquence ouverte pour ce pays</option>`;

    const caSeqs = offered.filter(s => s.targetCountry === 'CA');
    const usSeqs = offered.filter(s => s.targetCountry === 'US');
    const allSeqs = offered.filter(s => !s.targetCountry || s.targetCountry === 'ALL');
    const otherSeqs = offered.filter(s => s.targetCountry && !['CA', 'US', 'ALL'].includes(s.targetCountry));

    let html = '';
    const renderGroup = (label, list) => {
        if (!list || list.length === 0) return '';
        let groupHtml = `<optgroup label="${escapeHtml(label)}">`;
        list.forEach(s => {
            const isSel = s.id === selectedId ? 'selected' : '';
            const stepsCount = Array.isArray(s.steps) ? s.steps.length : 4;
            groupHtml += `<option value="${escapeHtml(s.id)}" ${isSel}>${escapeHtml(s.name)} (${stepsCount} étapes)</option>`;
        });
        groupHtml += `</optgroup>`;
        return groupHtml;
    };

    if (isUS) {
        html += renderGroup('🇺🇸 Séquences USA (Telnyx / 10DLC)', usSeqs);
        html += renderGroup('🇨🇦🇺🇸 Séquences Universelles (Amérique du Nord)', allSeqs);
        html += renderGroup('🇨🇦 Séquences Canada (Loi 25 / CRTC)', caSeqs);
    } else {
        html += renderGroup('🇨🇦 Séquences Canada (Québec / Loi 25)', caSeqs);
        html += renderGroup('🇨🇦🇺🇸 Séquences Universelles (Amérique du Nord)', allSeqs);
        html += renderGroup('🇺🇸 Séquences USA (Telnyx / TCPA)', usSeqs);
    }

    if (otherSeqs.length > 0) {
        html += renderGroup('✨ Autres Séquences', otherSeqs);
    }

    return html;
}

window.handleTriggerModalSeqChange = (seqId) => {
    if (window._triggerModalState) {
        window._triggerModalState.selectedSeqId = seqId;
        window.updateTriggerModalPreview();
    }
};

window.switchTriggerPreviewLang = (lang) => {
    if (window._triggerModalState) {
        window._triggerModalState.leadLang = lang;
        const btnFr = document.getElementById('trigger-preview-lang-fr');
        const btnEn = document.getElementById('trigger-preview-lang-en');
        if (btnFr && btnEn) {
            btnFr.className = `btn btn-xs ${lang === 'fr' ? 'btn-primary' : 'btn-secondary'}`;
            btnEn.className = `btn btn-xs ${lang === 'en' ? 'btn-primary' : 'btn-secondary'}`;
        }
        window.updateTriggerModalPreview();
    }
};

function extractHumanFirstName(lead = {}) {
    if (!lead || typeof lead !== 'object') return null;

    const biz = String(lead.company || lead.business_name || '').trim().toLowerCase();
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
        lead.ownerName
    ];

    const bizKeywords = /\b(inc|ltd|llc|corp|co|clinique|clinic|centre|center|spa|salon|garage|plomberie|toiture|rénovation|renovation|services|service|boutique|groupe|group|auto|esthetique|esthétique|chiro|dentaire|dentist|restaurant|bar|cafe|café|hôtel|hotel|motel|lavage|gym|studio|avocat|notaire|entrepôt|entrepot|tutorat|tutoring|school|academy|learning|wellness|nails|laser|solutions|consulting|marketing|agency|agence|management|transport|logistics|plumbing|roofing|construction|realty|realtor|electric|painting|landscaping|cleaning|security|physio|therapy|medical|dental|optical|florist|bakery|catering)\b/i;
    const stopWords = /^(the|le|la|les|l'|un|une|des|a|an|du|de|d'|and|et|at|in|on|of|for|pour|par)$/i;

    for (const cand of candidates) {
        if (!cand || typeof cand !== 'string') continue;
        const trimmed = cand.trim();
        if (!trimmed) continue;
        const lower = trimmed.toLowerCase();

        if (biz && (lower === biz || biz.startsWith(lower) || biz.endsWith(lower) || biz.includes(lower))) continue;
        if (bizKeywords.test(lower)) continue;

        const firstWord = trimmed.split(/\s+/)[0].replace(/[^a-zA-ZÀ-ÿ-]/g, '');
        if (!firstWord || firstWord.length < 2) continue;
        if (stopWords.test(firstWord.toLowerCase())) continue;
        if (bizKeywords.test(firstWord.toLowerCase())) continue;
        if (biz && biz.includes(firstWord.toLowerCase())) continue;

        return firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
    }
    return null;
}

window.updateTriggerModalPreview = () => {
    const state = window._triggerModalState;
    if (!state || !state.lead) return;

    const lead = state.lead;
    const selectedSeq = cachedSequences.find(s => s.id === state.selectedSeqId) || cachedSequences[0];
    if (!selectedSeq) return;

    const step1 = (selectedSeq.steps && selectedSeq.steps[0]) || {
        delayHours: 0.05,
        template: "Bonjour {{name}}, je vous contacte concernant {{company}} à {{city}}. Proposez-vous des devis en ligne ? [STOP pour désabonner]",
        template_en: "Hello {{name}}, reaching out regarding {{company}} in {{city}}. Do you offer instant online quotes? [Reply STOP to opt out]"
    };

    const isEn = state.leadLang === 'en';
    const rawTemplate = isEn ? (step1.template_en || step1.template || '') : (step1.template || step1.template_en || '');

    // Variable substitutions - NEVER use company name as person's name!
    const humanName = extractHumanFirstName(lead);
    const company = lead.business_name || lead.company || lead.name || (isEn ? 'your company' : 'votre entreprise');
    const city = lead.city || (isEn ? 'your area' : 'votre région');
    const industry = lead.industry || lead.category || lead.leadCategory || (isEn ? 'your industry' : 'votre activité');
    const website = lead.website || '';

    let rendered = rawTemplate;
    if (humanName) {
        rendered = rendered
            .replace(/\{\{\s*name\s*\}\}/gi, humanName)
            .replace(/\{\{\s*first_name\s*\}\}/gi, humanName);
    } else {
        if (isEn) {
            rendered = rendered
                .replace(/^(Hey|Hi|Hello)\s+\{\{\s*(name|first_name)\s*\}\},?\s*/i, '$1, ')
                .replace(/,\s*\{\{\s*(name|first_name)\s*\}\}/gi, '')
                .replace(/\{\{\s*(name|first_name)\s*\}\},?\s*/gi, '');
        } else {
            rendered = rendered
                .replace(/^(Bonjour|Allo|Salut|Rebonjour)\s+\{\{\s*(name|first_name)\s*\}\},?\s*/i, '$1, ')
                .replace(/,\s*\{\{\s*(name|first_name)\s*\}\}/gi, '')
                .replace(/\{\{\s*(name|first_name)\s*\}\},?\s*/gi, '');
        }
    }

    rendered = rendered
        .replace(/\{\{\s*company\s*\}\}/gi, company)
        .replace(/\{\{\s*city\s*\}\}/gi, city)
        .replace(/\{\{\s*industry\s*\}\}/gi, industry)
        .replace(/\{\{\s*website\s*\}\}/gi, website)
        .replace(/\s{2,}/g, ' ')
        .trim();

    const previewEl = document.getElementById('trigger-modal-preview-text');
    if (previewEl) {
        previewEl.textContent = rendered;
    }

    // Stats
    const charLen = rendered.length;
    const segments = charLen <= 160 ? 1 : Math.ceil(charLen / 153);
    const charsEl = document.getElementById('trigger-modal-chars');
    const segsEl = document.getElementById('trigger-modal-segments');
    const compEl = document.getElementById('trigger-modal-compliance');
    const badgeEl = document.getElementById('trigger-modal-step-badge');

    if (charsEl) charsEl.textContent = `${charLen} caractère${charLen > 1 ? 's' : ''}`;
    if (segsEl) {
        segsEl.textContent = `${segments} SMS (${segments * 160} max)`;
        segsEl.style.color = segments > 1 ? '#F59E0B' : '#10B981';
    }

    if (compEl) {
        const hasStop = /stop/i.test(rendered);
        compEl.innerHTML = hasStop
            ? `<span class="material-icons" style="font-size:14px; color:#10B981;">check_circle</span> Mention STOP conforme`
            : `<span class="material-icons" style="font-size:14px; color:#F59E0B;">info</span> Clause STOP conseillée`;
        compEl.style.color = hasStop ? '#10B981' : '#F59E0B';
    }

    if (badgeEl) {
        const totalSteps = selectedSeq.steps ? selectedSeq.steps.length : 1;
        badgeEl.textContent = `Étape 1 sur ${totalSteps} • Envoi Immédiat (Test Direct)`;
    }
};

window.confirmExecuteRealSms = (leadId) => {
    const state = window._triggerModalState;
    if (!state || !state.lead) return;

    const lead = state.lead;
    const selectedSeq = cachedSequences.find(s => s.id === state.selectedSeqId) || cachedSequences[0];
    const seqName = selectedSeq ? selectedSeq.name : 'Séquence SMS';
    const leadPhone = lead.phone || lead.telephone || '';
    const leadName = lead.business_name || lead.name || 'Prospect';
    const isUS = state.isUS;

    window.showConfirmModal({
        title: "🚀 Confirmer l'envoi RÉEL du SMS",
        message: `
            Vous êtes sur le point de déclencher un <strong>VRAI SMS</strong> en situation réelle :<br><br>
            <div style="background:#090B0F; padding:10px 14px; border-radius:8px; border:1px solid rgba(223,165,58,0.3); text-align:center; margin-bottom:12px;">
                <div style="font-size:1.15rem; font-weight:800; font-family:monospace; color:var(--gold);">${escapeHtml(leadPhone)}</div>
                <div style="font-size:0.8rem; color:#94A3B8; margin-top:2px;">${escapeHtml(leadName)} &bull; ${isUS ? '🇺🇸 USA' : '🇨🇦 Canada'}</div>
            </div>
            <strong>Séquence :</strong> ${escapeHtml(seqName)}<br>
            <strong>Mode d'envoi :</strong> <span style="color:#10B981; font-weight:700;">RÉEL avec Bypass Pause (Dérogation de test)</span><br><br>
            <div style="font-size:0.82rem; color:#CBD5E1; line-height:1.45; text-align:left; background:rgba(255,255,255,0.03); padding:8px 12px; border-radius:6px; border-left:3px solid #10B981;">
                • Le SMS sera réellement expédié sur le réseau par <strong>${isUS ? 'Telnyx' : 'Twilio'}</strong>.<br>
                • Le pilote automatique reste <strong>en pause</strong> pour tous les autres leads.<br>
                • Les étapes suivantes respecteront les délais programmés.
            </div>
            <br>
            Confirmez-vous l'envoi immédiat du SMS ?
        `,
        confirmText: "Oui, Envoyer le SMS Réel",
        cancelText: "Annuler",
        onConfirm: () => window.executeSequenceTrigger(leadId, false)
    });
};

window.executeSequenceTrigger = async (leadId, isDryRun) => {
    const state = window._triggerModalState;
    const selectedSeqId = state ? state.selectedSeqId : null;
    const btnLive = document.getElementById('btn-trigger-live');
    const btnSim = document.getElementById('btn-trigger-simulation');

    if (btnLive) btnLive.disabled = true;
    if (btnSim) btnSim.disabled = true;

    if (!isDryRun && btnLive) {
        btnLive.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">refresh</span> Envoi du SMS réel...`;
    } else if (isDryRun && btnSim) {
        btnSim.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">refresh</span> Démarrage...`;
    }

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences/trigger`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                leadId,
                sequenceId: selectedSeqId,
                dryRun: isDryRun,
                forceLive: !isDryRun,
                bypassPause: true
            })
        });

        const data = await resp.json();

        if (data.success) {
            document.getElementById('trigger-sequence-lead-modal')?.remove();

            if (!isDryRun) {
                const prov = data.firstStepResult?.provider ? ` (via ${data.firstStepResult.provider.toUpperCase()})` : '';
                window.showToast(`🚀 SMS RÉEL expédié avec succès${prov} !`, "success");
            } else {
                window.showToast(`🧪 Séquence démarrée en mode Simulation (Bypass Pause) !`, "info");
            }

            // Sync local cache
            if (state && state.lead) {
                state.lead.sequenceStatus = 'ACTIVE';
                state.lead.activeSequenceId = selectedSeqId || data.sequenceId;
                state.lead.smsSequenceStep = 1;
                state.lead.smsStatus = isDryRun ? 'Simulé' : 'Réel';
            }

            // Refresh lead detail modal timeline if open
            if (typeof window.refreshLeadSequenceTimeline === 'function') {
                window.refreshLeadSequenceTimeline(leadId);
            }
        } else if (data.skipped) {
            window.showToast(`Déclenchement ignoré : ${data.reason}`, "warning");
            if (btnLive) {
                btnLive.disabled = false;
                btnLive.innerHTML = `<span class="material-icons" style="font-size:16px;">bolt</span> <span>Lancer en RÉEL (Bypass Pause)</span>`;
            }
            if (btnSim) {
                btnSim.disabled = false;
                btnSim.innerHTML = `${SEQ_SVGS.flask} <span>Tester en Simulation</span>`;
            }
        } else {
            throw new Error(data.error || "Erreur de déclenchement");
        }
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, "error");
        if (btnLive) {
            btnLive.disabled = false;
            btnLive.innerHTML = `<span class="material-icons" style="font-size:16px;">bolt</span> <span>Lancer en RÉEL (Bypass Pause)</span>`;
        }
        if (btnSim) {
            btnSim.disabled = false;
            btnSim.innerHTML = `${SEQ_SVGS.flask} <span>Tester en Simulation</span>`;
        }
    }
};

window.stopLeadSequenceAction = (leadId) => {
    const state = window._triggerModalState;
    const leadName = (state && state.lead) ? (state.lead.business_name || state.lead.name || 'ce lead') : 'ce lead';

    window.showConfirmModal({
        title: "Arrêter la séquence en cours ?",
        message: `Voulez-vous stopper définitivement la séquence active pour <strong>${escapeHtml(leadName)}</strong> ?<br><br>Plus aucun SMS planifié ne sera envoyé à ce numéro.`,
        confirmText: "Oui, Arrêter la Séquence",
        cancelText: "Annuler",
        onConfirm: async () => {
            try {
                window.showToast("Arrêt de la séquence...", "info");
                const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
                const resp = await fetch(`${API_BASE}/api/sequences/stop`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({ leadId })
                });
                const data = await resp.json();
                if (data.success) {
                    window.showToast("✓ Séquence arrêtée pour ce lead.", "info");
                    if (state && state.lead) {
                        state.lead.sequenceStatus = 'STOPPED_MANUAL';
                    }
                    document.getElementById('trigger-sequence-lead-modal')?.remove();
                } else {
                    throw new Error(data.error || "Impossible d'arrêter la séquence");
                }
            } catch (err) {
                window.showToast(`Erreur : ${err.message}`, "error");
            }
        }
    });
};

/**
 * Dedicated In-App Modal: Trigger an automated sequence on a specific lead
 * Supports:
 * - Real live SMS dispatch with Pause Bypass (Dérogation exclusive)
 * - Dry-run simulation testing
 * - Step 1 dynamic variable interpolation
 * - Country & language matching (QC/Canada vs USA Telnyx)
 * - Halting active instances
 */
export async function openTriggerSequenceModal(leadId, preselectedSeqId = null) {
    if (!leadId) {
        return window.showToast?.("Identifiant de lead manquant.", "error");
    }

    const modalId = 'trigger-sequence-lead-modal';
    document.getElementById(modalId)?.remove();

    // 1. Resolve lead data
    let lead = (window.allLeadsCache || []).find(l => l.id === leadId)
        || (window.masterLeadsCache || []).find(l => l.id === leadId)
        || (window.leadsCache || []).find(l => l.id === leadId);

    if (!lead || !lead.phone) {
        try {
            const snap = await getDoc(doc(db, "leads", leadId));
            if (snap.exists()) {
                lead = { id: snap.id, ...snap.data() };
            } else {
                const snapCrm = await getDoc(doc(db, "crm_leads", leadId));
                if (snapCrm.exists()) lead = { id: snapCrm.id, ...snapCrm.data() };
            }
        } catch (e) {
            console.warn("[TriggerModal] Fetch lead error:", e);
        }
    }

    if (!lead) {
        return window.showToast?.("Impossible de charger les données de ce lead.", "error");
    }

    const leadPhone = lead.phone || lead.telephone || '';
    if (!leadPhone) {
        return window.showToast?.("Ce lead n'a aucun numéro de téléphone renseigné.", "warning");
    }

    // 2. Fetch global status & ensure cachedSequences are loaded
    let isGlobalAutoPaused = true;
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const [statusRes, seqsRes] = await Promise.all([
            fetch(`${API_BASE}/api/sms/auto-send-status`, { headers: { 'Authorization': `Bearer ${token}` } }).catch(() => null),
            cachedSequences.length === 0 
                ? fetch(`${API_BASE}/api/sequences`, { headers: { 'Authorization': `Bearer ${token}` } }).catch(() => null)
                : Promise.resolve(null)
        ]);

        if (statusRes && statusRes.ok) {
            const sData = await statusRes.json();
            isGlobalAutoPaused = sData.autoSendEnabled === false;
        }

        if (seqsRes && seqsRes.ok) {
            const qData = await seqsRes.json();
            if (qData.success && Array.isArray(qData.sequences)) {
                cachedSequences = qData.sequences;
            }
        }
    } catch (e) {
        console.warn("[TriggerModal] Status fetch error:", e);
    }

    // 3. Lead geography & language detection
    const country = leadCountryCode(lead);
    const isUS = country === 'US';

    let leadLang = 'fr';
    if (lead.preferredLanguage) {
        leadLang = lead.preferredLanguage.toLowerCase().startsWith('en') ? 'en' : 'fr';
    } else if (isUS) {
        leadLang = 'en';
    } else if (window.detectLeadLanguage) {
        leadLang = window.detectLeadLanguage(lead) || 'fr';
    }

    // 4. Determine default sequence
    const offered = sequencesFor(country);
    let initialSeqId = preselectedSeqId || lead.activeSequenceId;
    if (!offered.some(s => s.id === initialSeqId)) {
        const leadCat = lead.leadCategory || lead.category || '';
        initialSeqId = (offered.find(s => s.targetCategory === leadCat && s.targetCountry === country)
            || offered.find(s => s.targetCategory === leadCat)
            || offered.find(s => s.targetCountry === country)
            || offered[0])?.id || '';
    }

    // 5. Build Modal DOM
    const leadName = lead.business_name || lead.company || lead.name || 'Prospect';
    const contactPerson = lead.dm_name || lead.contact_name || '';
    const city = lead.city || '';
    const state = lead.state || lead.region || '';
    const locationStr = [city, state, { US: 'USA', CA: 'Canada', FR: 'France', GB: 'Royaume-Uni' }[country]].filter(Boolean).join(', ');
    const isLandline = lead.phone_type === 'landline' || lead.sms_eligible === false;
    const carrierName = lead.carrier_name || lead.phone_carrier || lead.carrier || '';
    const isSequenceActive = lead.sequenceStatus === 'ACTIVE';

    const modalHtml = `
    <div id="${modalId}" class="crm-modal-overlay" style="z-index:9990; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,0.85); position:fixed; top:0; left:0; width:100vw; height:100vh; backdrop-filter:blur(8px); padding:16px; box-sizing:border-box;">
        <div class="crm-modal-content" style="width:100%; max-width:680px; max-height:92vh; background:#12151B; border:1px solid rgba(223,165,58,0.4); border-radius:16px; box-shadow:0 25px 70px rgba(0,0,0,0.9); display:flex; flex-direction:column; overflow:hidden;">
            
            <!-- Modal Header -->
            <div style="background:#171B24; padding:16px 22px; border-bottom:1px solid rgba(255,255,255,0.08); display:flex; justify-content:space-between; align-items:center; flex-shrink:0;">
                <div style="display:flex; align-items:center; gap:12px;">
                    <div style="width:38px; height:38px; border-radius:10px; background:rgba(223,165,58,0.15); border:1px solid var(--gold); display:flex; align-items:center; justify-content:center; color:var(--gold); flex-shrink:0;">
                        <span class="material-icons" style="font-size:20px;">rocket_launch</span>
                    </div>
                    <div>
                        <h3 style="margin:0; font-size:1.1rem; font-weight:800; color:#F8FAFC; letter-spacing:-0.2px;">Lancer une Séquence SMS</h3>
                        <div class="text-xs text-muted" style="margin-top:2px;">
                            Test en situation réelle ciblé &bull; <span style="color:#A7F3D0; font-weight:600;">Dérogation Bypass Pause disponible</span>
                        </div>
                    </div>
                </div>
                <button type="button" class="btn icon-btn" onclick="document.getElementById('${modalId}')?.remove()" style="background:transparent; border:none; color:#94A3B8; font-size:1.2rem; cursor:pointer; padding:6px; border-radius:8px;">
                    ✕
                </button>
            </div>

            <!-- Scrollable Modal Body -->
            <div style="padding:20px 22px; overflow-y:auto; display:flex; flex-direction:column; gap:16px; flex:1;">
                
                <!-- 1. Pause Status Notice Banner -->
                ${isGlobalAutoPaused ? `
                <div style="background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.3); border-radius:12px; padding:12px 16px; display:flex; align-items:flex-start; gap:12px;">
                    <span style="font-size:1.4rem; line-height:1.2;">🟡</span>
                    <div>
                        <div style="font-size:0.86rem; font-weight:700; color:#F59E0B;">SMS Auto Global : ACTUELLEMENT EN PAUSE</div>
                        <div style="font-size:0.77rem; color:#CBD5E1; margin-top:3px; line-height:1.45;">
                            Le pilote automatique est actuellement en pause générale pour protéger votre liste. En déclenchant ci-dessous, le système appliquera automatiquement le <strong>Bypass Pause (Dérogation exclusive)</strong> : ce prospect recevra le SMS en direct, <strong>sans réactiver les envois pour les autres leads</strong>.
                        </div>
                    </div>
                </div>
                ` : `
                <div style="background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.25); border-radius:12px; padding:10px 16px; display:flex; align-items:center; gap:10px;">
                    <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#10B981; box-shadow:0 0 8px #10B981;"></span>
                    <span style="font-size:0.82rem; color:#A7F3D0; font-weight:600;">SMS Auto Global : ACTIF (Pilote automatique en marche)</span>
                </div>
                `}

                <!-- 2. Target Lead Info Card -->
                <div style="background:#090B0F; border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:14px 16px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
                        <div>
                            <div style="font-size:1rem; font-weight:700; color:#F8FAFC;">
                                ${escapeHtml(leadName)}
                                ${contactPerson ? `<span style="font-weight:400; color:#94A3B8; font-size:0.85rem;"> &bull; ${escapeHtml(contactPerson)}</span>` : ''}
                            </div>
                            <div style="display:flex; align-items:center; gap:8px; margin-top:4px; flex-wrap:wrap;">
                                <span style="font-family:monospace; font-weight:700; font-size:0.95rem; color:var(--gold);">${escapeHtml(leadPhone)}</span>
                                <span style="font-size:0.75rem; color:#64748B;">&bull;</span>
                                <span style="font-size:0.78rem; color:#CBD5E1;">${isUS ? '🇺🇸' : '🇨🇦'} ${escapeHtml(locationStr)}</span>
                            </div>
                        </div>

                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            ${isLandline ? `
                                <span style="background:rgba(239,68,68,0.15); color:#F87171; border:1px solid rgba(239,68,68,0.3); font-size:0.72rem; font-weight:600; padding:2px 8px; border-radius:6px;">
                                    ☎️ Ligne Fixe
                                </span>
                            ` : `
                                <span style="background:rgba(16,185,129,0.12); color:#10B981; border:1px solid rgba(16,185,129,0.3); font-size:0.72rem; font-weight:600; padding:2px 8px; border-radius:6px;">
                                    📱 Mobile Valide
                                </span>
                            `}
                            ${carrierName ? `
                                <span style="background:rgba(255,255,255,0.05); color:#94A3B8; border:1px solid rgba(255,255,255,0.1); font-size:0.72rem; padding:2px 8px; border-radius:6px;">
                                    ${escapeHtml(carrierName)}
                                </span>
                            ` : ''}
                        </div>
                    </div>

                    ${isSequenceActive ? `
                    <div style="margin-top:12px; padding-top:10px; border-top:1px dashed rgba(255,255,255,0.08); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#21BA45;"></span>
                            <span style="font-size:0.8rem; color:#21BA45; font-weight:600;">
                                Séquence active en cours (Étape ${lead.smsSequenceStep || 1})
                            </span>
                        </div>
                        <button type="button" class="btn btn-xs" onclick="window.stopLeadSequenceAction('${lead.id}')" style="background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.35); color:#F87171; font-size:0.72rem; padding:3px 10px; border-radius:6px; cursor:pointer; font-weight:600;">
                            ⏹️ Arrêter la Séquence en cours
                        </button>
                    </div>
                    ` : ''}
                </div>

                <!-- 3. Sequence Selector Dropdown -->
                <div>
                    <label style="display:block; font-size:0.76rem; text-transform:uppercase; font-weight:700; color:#94A3B8; margin-bottom:6px; letter-spacing:0.3px;">
                        Sélectionner la Séquence SMS :
                    </label>
                    <select id="trigger-modal-sequence-select" style="width:100%; background:#090B0F; border:1px solid rgba(223,165,58,0.3); border-radius:8px; padding:10px 12px; font-size:0.88rem; color:#F8FAFC; outline:none;" onchange="window.handleTriggerModalSeqChange(this.value)">
                        ${buildSequenceSelectOptions(initialSeqId, isUS, country)}
                    </select>
                </div>

                <!-- 4. Step 1 Live Preview Box -->
                <div style="background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:14px 16px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span style="font-size:0.75rem; font-weight:700; color:var(--gold); text-transform:uppercase; letter-spacing:0.4px;">
                                Aperçu en Direct — Étape 1
                            </span>
                            <span id="trigger-modal-step-badge" style="background:rgba(255,255,255,0.06); font-size:0.7rem; color:#94A3B8; padding:2px 8px; border-radius:6px;">
                                Envoi Immédiat
                            </span>
                        </div>

                        <!-- Language Switch Pill -->
                        <div style="display:flex; align-items:center; gap:4px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:2px;">
                            <button type="button" id="trigger-preview-lang-fr" class="btn btn-xs ${leadLang === 'fr' ? 'btn-primary' : 'btn-secondary'}" style="font-size:0.7rem; padding:2px 8px; height:22px;" onclick="window.switchTriggerPreviewLang('fr')">
                                FR 🇨🇦
                            </button>
                            <button type="button" id="trigger-preview-lang-en" class="btn btn-xs ${leadLang === 'en' ? 'btn-primary' : 'btn-secondary'}" style="font-size:0.7rem; padding:2px 8px; height:22px;" onclick="window.switchTriggerPreviewLang('en')">
                                EN 🇺🇸
                            </button>
                        </div>
                    </div>

                    <!-- Rendered Message Box -->
                    <div id="trigger-modal-preview-text" style="background:#12151B; border:1px solid rgba(255,255,255,0.06); border-radius:8px; padding:12px 14px; font-size:0.86rem; color:#E2E8F0; line-height:1.5; white-space:pre-wrap; word-break:break-word; min-height:60px;">
                        <!-- Dynamically filled -->
                    </div>

                    <!-- Character & Compliance Stats -->
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px; font-size:0.73rem; color:#64748B; flex-wrap:wrap; gap:8px;">
                        <div id="trigger-modal-stats" style="display:flex; align-items:center; gap:10px;">
                            <span id="trigger-modal-chars">-- car.</span>
                            <span id="trigger-modal-segments">1 segment SMS</span>
                        </div>
                        <div id="trigger-modal-compliance" style="display:flex; align-items:center; gap:4px; color:#10B981;">
                            <span class="material-icons" style="font-size:14px;">check_circle</span> Mention STOP conforme
                        </div>
                    </div>
                </div>

                <!-- 5. Carrier Route Notice -->
                <div style="font-size:0.75rem; color:#64748B; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                    <span>Route Opérateur : <strong style="color:#CBD5E1;">${isUS ? '🇺🇸 Telnyx 10DLC (+1 832 743-6292)' : '🇨🇦 Twilio Local (+1 819 300-2831)'}</strong></span>
                    <span>Arrêt auto sur réponse : <strong style="color:#10B981;">Actif</strong></span>
                </div>

            </div>

            <!-- Modal Action Footer -->
            <div style="background:#171B24; padding:14px 22px; border-top:1px solid rgba(255,255,255,0.08); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; flex-shrink:0;">
                <button type="button" class="btn btn-secondary" onclick="document.getElementById('${modalId}')?.remove()" style="font-size:0.82rem; padding:8px 16px;">
                    Annuler
                </button>

                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                    <!-- Simulation Button -->
                    <button type="button" class="btn btn-outline-gold" id="btn-trigger-simulation" onclick="window.executeSequenceTrigger('${lead.id}', true)" style="font-size:0.82rem; font-weight:700; padding:8px 16px; display:inline-flex; align-items:center; gap:6px;" title="Tester la séquence sans envoi de SMS réel sur le réseau">
                        ${SEQ_SVGS.flask} <span>Tester en Simulation</span>
                    </button>

                    <!-- Real SMS Button -->
                    <button type="button" class="btn btn-primary" id="btn-trigger-live" onclick="window.confirmExecuteRealSms('${lead.id}')" style="background:linear-gradient(135deg, #10B981 0%, #059669 100%); border-color:#10B981; color:#FFFFFF; font-size:0.84rem; font-weight:800; padding:8px 20px; box-shadow:0 4px 18px rgba(16,185,129,0.35); display:inline-flex; align-items:center; gap:8px;" title="Envoyer le premier SMS immédiatement en situation réelle avec dérogation Bypass Pause">
                        <span class="material-icons" style="font-size:16px;">bolt</span>
                        <span>Lancer en RÉEL (Bypass Pause)</span>
                    </button>
                </div>
            </div>

        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);

    // Store state on window for dynamic updates
    window._triggerModalState = {
        lead,
        leadLang,
        isUS,
        selectedSeqId: initialSeqId
    };

    if (!offered.length) {
        ['btn-trigger-live', 'btn-trigger-simulation', 'trigger-modal-sequence-select'].forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.disabled = true; el.style.opacity = '.45'; }
        });
        document.querySelectorAll('#trigger-preview-lang-fr, #trigger-preview-lang-en').forEach(el => { el.disabled = true; });
        document.getElementById('trigger-modal-preview-text').textContent = 'Toutes les séquences sont réservées à un autre pays. Créez une séquence pour ce pays ou ouvrez-en une à « CA & US ».';
        return;
    }
    window.updateTriggerModalPreview();
}

export function triggerLeadSequenceFromUI(leadId, leadName, leadCompany, leadPhone, leadCategory) {
    return openTriggerSequenceModal(leadId);
}

window.triggerLeadSequenceFromUI = triggerLeadSequenceFromUI;
window.openTriggerSequenceModal = openTriggerSequenceModal;


// =========================================================================
// SEQUENCES MODAL: REAL-TIME AI ACTIVITY & SMS MONITOR TAB
// =========================================================================

let seqModalFeedEvents = [];
let seqModalFilter = 'all';
let seqModalPaused = false;
let seqModalEventSource = null;

function renderSequencesLiveFeedTab() {
    const body = document.getElementById('sequence-modal-body');
    if (!body) return;

    // Close any prior stream in this modal
    if (seqModalEventSource) {
        try { seqModalEventSource.close(); } catch (e) {}
        seqModalEventSource = null;
    }

    body.innerHTML = `
        <div style="background:#12151B; border:1px solid rgba(255,255,255,0.06); border-radius:12px; padding:18px 20px; display:flex; flex-direction:column; gap:14px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:34px; height:34px; border-radius:8px; background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.25); display:flex; align-items:center; justify-content:center; color:#38BDF8; flex-shrink:0;">
                        ${SEQ_SVGS.activity}
                    </div>
                    <div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <h4 style="margin:0; font-size:1rem; font-weight:700; color:#F8FAFC;">Flux d'Activité IA & Séquences SMS en Direct</h4>
                            <span id="seq-modal-sse-badge" style="background:rgba(16,185,129,0.1); color:#10B981; border:1px solid rgba(16,185,129,0.25); font-size:0.7rem; font-weight:600; padding:2px 8px; border-radius:6px; display:inline-flex; align-items:center; gap:5px;">
                                <span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:#10B981;"></span>
                                <span>EN DIRECT (SSE)</span>
                            </span>
                        </div>
                        <div class="text-xs text-muted" style="margin-top:2px; font-size:0.76rem; color:#64748B;">
                            Visualisez chaque action de prospection, d'audit IA et chaque SMS généré ou expédié en temps réel.
                        </div>
                    </div>
                </div>

                <!-- Live Stream Controls -->
                <div style="display:flex; align-items:center; gap:6px;">
                    <button type="button" id="btn-seq-feed-pause" class="lead-action-btn" onclick="window.toggleSeqFeedPause()" style="font-size:0.78rem; padding:5px 12px;">
                        <span id="label-seq-feed-pause">Pause</span>
                    </button>
                    <button type="button" class="lead-action-btn" onclick="window.clearSeqFeedDisplay()" style="font-size:0.78rem; padding:5px 12px;" title="Effacer l'affichage">
                        Vider l'écran
                    </button>
                </div>
            </div>

            <!-- Filter Pills -->
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; padding-bottom:10px; border-bottom:1px solid rgba(255,255,255,0.05);">
                <span style="font-size:0.72rem; font-weight:600; color:#64748B; text-transform:uppercase; margin-right:4px;">Filtrer :</span>
                <button type="button" class="seq-modal-filter-pill active" id="btn-seq-filter-all" onclick="window.filterSeqModalFeed('all', this)" style="background:rgba(223,165,58,0.12); border:1px solid var(--gold); color:var(--gold); font-size:0.74rem; font-weight:600; padding:3px 10px; border-radius:12px; cursor:pointer;">
                    Tous (<span id="seq-count-all">0</span>)
                </button>
                <button type="button" class="seq-modal-filter-pill" id="btn-seq-filter-sms" onclick="window.filterSeqModalFeed('sms', this)" style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); color:#94A3B8; font-size:0.74rem; font-weight:500; padding:3px 10px; border-radius:12px; cursor:pointer;">
                    SMS Séquences (<span id="seq-count-sms">0</span>)
                </button>
                <button type="button" class="seq-modal-filter-pill" id="btn-seq-filter-audit" onclick="window.filterSeqModalFeed('audit', this)" style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); color:#94A3B8; font-size:0.74rem; font-weight:500; padding:3px 10px; border-radius:12px; cursor:pointer;">
                    Audit IA (<span id="seq-count-audit">0</span>)
                </button>
                <button type="button" class="seq-modal-filter-pill" id="btn-seq-filter-sourcing" onclick="window.filterSeqModalFeed('sourcing', this)" style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); color:#94A3B8; font-size:0.74rem; font-weight:500; padding:3px 10px; border-radius:12px; cursor:pointer;">
                    Sourcing (<span id="seq-count-sourcing">0</span>)
                </button>
                <button type="button" class="seq-modal-filter-pill" id="btn-seq-filter-admin" onclick="window.filterSeqModalFeed('admin_alert', this)" style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); color:#94A3B8; font-size:0.74rem; font-weight:500; padding:3px 10px; border-radius:12px; cursor:pointer;">
                    Alertes Admin (<span id="seq-count-admin">0</span>)
                </button>
            </div>

            <!-- Feed Container -->
            <div id="seq-modal-feed-list" style="max-height:550px; min-height:240px; overflow-y:auto; background:#090B0F; border:1px solid rgba(255,255,255,0.06); border-radius:8px; padding:12px; display:flex; flex-direction:column; gap:8px;">
                <div id="seq-modal-feed-empty" style="text-align:center; padding:32px 16px; color:#64748B;">
                    <div style="font-size:0.85rem; font-weight:500;">En attente d'événements du flux IA...</div>
                    <div style="font-size:0.75rem; margin-top:4px;">Chaque SMS calculé ou transmis apparaîtra ici avec son texte complet.</div>
                </div>
            </div>
        </div>
    `;

    initSeqModalLiveStream();
}

async function initSeqModalLiveStream() {
    // 1. Fetch recent events
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/ai/activity/recent?limit=100`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (data.success && Array.isArray(data.events)) {
            seqModalFeedEvents = data.events;
            updateSeqModalFeedCounts();
            renderSeqModalFeedItems();
        }
    } catch (e) {
        console.warn("[Sequences] Error fetching recent activity:", e.message);
    }

    // 2. Open SSE
    try {
        const sseToken = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken') || '';
        seqModalEventSource = new EventSource(`${API_BASE}/api/ai/activity/stream?token=${encodeURIComponent(sseToken)}`);
        const badge = document.getElementById('seq-modal-sse-badge');

        seqModalEventSource.onopen = () => {
            if (badge) {
                badge.style.background = 'rgba(33,186,69,0.15)';
                badge.style.color = '#21BA45';
                badge.style.borderColor = 'rgba(33,186,69,0.4)';
                badge.innerHTML = `<span style="display:inline-block; width:7px; height:7px; border-radius:50%; background:#21BA45; box-shadow:0 0 8px #21BA45;"></span> <span>FLUX EN DIRECT (SSE)</span>`;
            }
        };

        seqModalEventSource.onmessage = (event) => {
            try {
                const parsed = JSON.parse(event.data);
                if (parsed.type === 'connected' || parsed.type === 'keepalive') return;

                seqModalFeedEvents.unshift(parsed);
                if (seqModalFeedEvents.length > 250) seqModalFeedEvents.pop();

                updateSeqModalFeedCounts();
                if (!seqModalPaused) renderSeqModalFeedItems();
            } catch (err) {
                console.error("[Sequences] SSE parse error:", err);
            }
        };

        seqModalEventSource.onerror = () => {
            if (badge) {
                badge.style.background = 'rgba(242,192,55,0.15)';
                badge.style.color = '#F2C037';
                badge.style.borderColor = 'rgba(242,192,55,0.4)';
                badge.innerHTML = `<span style="display:inline-block; width:7px; height:7px; border-radius:50%; background:#F2C037;"></span> <span>RECONNEXION...</span>`;
            }
        };
    } catch (e) {
        console.error("[Sequences] Error opening SSE:", e);
    }
}

function updateSeqModalFeedCounts() {
    const total = seqModalFeedEvents.length;
    const sms = seqModalFeedEvents.filter(e => e.category === 'sms').length;
    const audit = seqModalFeedEvents.filter(e => e.category === 'audit').length;
    const sourcing = seqModalFeedEvents.filter(e => e.category === 'sourcing').length;
    const admin = seqModalFeedEvents.filter(e => e.category === 'admin_alert').length;

    const elAll = document.getElementById('seq-count-all');
    const elSms = document.getElementById('seq-count-sms');
    const elAudit = document.getElementById('seq-count-audit');
    const elSourcing = document.getElementById('seq-count-sourcing');
    const elAdmin = document.getElementById('seq-count-admin');

    if (elAll) elAll.textContent = total;
    if (elSms) elSms.textContent = sms;
    if (elAudit) elAudit.textContent = audit;
    if (elSourcing) elSourcing.textContent = sourcing;
    if (elAdmin) elAdmin.textContent = admin;
}

function renderSeqModalFeedItems() {
    const container = document.getElementById('seq-modal-feed-list');
    if (!container) return;

    const filtered = seqModalFilter === 'all'
        ? seqModalFeedEvents
        : seqModalFeedEvents.filter(e => e.category === seqModalFilter);

    if (filtered.length === 0) {
        container.innerHTML = `
            <div id="seq-modal-feed-empty" style="text-align:center; padding:36px 16px; color:rgba(255,255,255,0.4);">
                <span class="material-icons" style="font-size:36px; opacity:0.35; margin-bottom:8px;">stream</span>
                <div style="font-size:0.9rem; font-weight:600;">Aucun événement dans cette catégorie pour le moment.</div>
            </div>
        `;
        return;
    }

    container.innerHTML = filtered.map(ev => {
        const dateObj = new Date(ev.timestamp || Date.now());
        const timeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const meta = ev.metadata || {};

        let catBadge = '';
        let borderAccent = 'rgba(255,255,255,0.08)';

        if (ev.category === 'sms') {
            const isSimulated = meta.isDryRun !== false;
            catBadge = `<span class="badge" style="background:${isSimulated ? 'rgba(242,192,55,0.14)' : 'rgba(33,186,69,0.14)'}; border:1px solid ${isSimulated ? 'rgba(242,192,55,0.4)' : 'rgba(33,186,69,0.4)'}; color:${isSimulated ? '#F2C037' : '#21BA45'}; font-size:10px; font-weight:800; padding:2px 7px;">💬 ${isSimulated ? 'SMS SIMULÉ' : 'SMS TWILIO ENVOYÉ'}</span>`;
            borderAccent = isSimulated ? 'rgba(242,192,55,0.4)' : 'rgba(33,186,69,0.4)';
        } else if (ev.category === 'audit') {
            catBadge = `<span class="badge" style="background:rgba(179,136,255,0.14); border:1px solid rgba(179,136,255,0.35); color:#b388ff; font-size:10px; font-weight:800; padding:2px 7px;">🧠 AUDIT IA</span>`;
            borderAccent = 'rgba(179,136,255,0.35)';
        } else if (ev.category === 'sourcing') {
            catBadge = `<span class="badge" style="background:rgba(0,212,255,0.14); border:1px solid rgba(0,212,255,0.35); color:#00d4ff; font-size:10px; font-weight:800; padding:2px 7px;">🔍 SOURCING</span>`;
            borderAccent = 'rgba(0,212,255,0.35)';
        } else if (ev.category === 'admin_alert') {
            catBadge = `<span class="badge" style="background:rgba(33,186,69,0.14); border:1px solid rgba(33,186,69,0.4); color:#21BA45; font-size:10px; font-weight:800; padding:2px 7px;">📱 ALERTE ADMIN</span>`;
            borderAccent = 'rgba(33,186,69,0.35)';
        } else {
            catBadge = `<span class="badge" style="background:rgba(255,255,255,0.06); color:var(--text-muted); font-size:10px; font-weight:800; padding:2px 7px;">⚙️ SYSTÈME</span>`;
        }

        let smsBoxHtml = '';
        if (meta.smsBody || meta.previewText) {
            const smsContent = meta.smsBody || meta.previewText;
            const recipient = meta.phone || meta.recipientPhone || '';
            const isSimulated = meta.isDryRun !== false;

            smsBoxHtml = `
                <div style="margin-top:8px; background:rgba(0,0,0,0.55); border:1px solid ${isSimulated ? 'rgba(242,192,55,0.35)' : 'rgba(33,186,69,0.4)'}; border-left:3px solid ${isSimulated ? '#F2C037' : '#21BA45'}; border-radius:8px; padding:10px 14px; font-family:monospace; font-size:0.83rem;">
                    <div style="font-size:0.75rem; color:${isSimulated ? '#F2C037' : '#21BA45'}; font-weight:700; margin-bottom:5px; display:flex; align-items:center; gap:6px;">
                        <span class="material-icons" style="font-size:14px;">textsms</span>
                        <span>${isSimulated ? '📝 TEXTE DU SMS PRÉPARÉ (SIMULATION DRY-RUN)' : '🚀 SMS EXPÉDIÉ EN PRODUCTION (TWILIO)'}</span>
                        ${recipient ? `<span style="margin-left:auto; color:rgba(255,255,255,0.6); font-family:var(--font-family, sans-serif); font-size:0.75rem;">Destinataire : <strong style="color:var(--text-main);">${escapeHtml(recipient)}</strong></span>` : ''}
                    </div>
                    <div style="color:#f5f5f5; line-height:1.45; white-space:pre-wrap;">"${escapeHtml(smsContent)}"</div>
                </div>
            `;
        }

        return `
            <div class="ai-feed-item" style="background:rgba(255,255,255,0.02); border:1px solid ${borderAccent}; border-radius:8px; padding:10px 14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        ${catBadge}
                        <span style="font-size:0.88rem; font-weight:700; color:var(--text-main);">${escapeHtml(ev.title || 'Activité')}</span>
                    </div>
                    <span style="font-size:0.75rem; color:var(--text-muted); font-family:monospace;">${timeStr}</span>
                </div>
                ${ev.message ? `<div style="font-size:0.82rem; color:var(--text-muted); margin-top:4px; line-height:1.4;">${escapeHtml(ev.message)}</div>` : ''}
                ${smsBoxHtml}
            </div>
        `;
    }).join('');
}

window.toggleSeqFeedPause = () => {
    seqModalPaused = !seqModalPaused;
    const btn = document.getElementById('btn-seq-feed-pause');
    const icon = document.getElementById('icon-seq-feed-pause');
    const label = document.getElementById('label-seq-feed-pause');
    if (seqModalPaused) {
        if (btn) {
            btn.style.background = 'rgba(242,192,55,0.2)';
            btn.style.color = '#F2C037';
            btn.style.borderColor = '#F2C037';
        }
        if (icon) icon.textContent = 'play_arrow';
        if (label) label.textContent = 'Reprendre';
        window.showToast("Flux d'activité mis en pause", "info");
    } else {
        if (btn) {
            btn.style.background = '';
            btn.style.color = '';
            btn.style.borderColor = '';
        }
        if (icon) icon.textContent = 'pause';
        if (label) label.textContent = 'Pause';
        renderSeqModalFeedItems();
        window.showToast("Flux d'activité repris", "info");
    }
};

window.clearSeqFeedDisplay = async () => {
    seqModalFeedEvents = [];
    renderSeqModalFeedItems();
    updateSeqModalFeedCounts();
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        await fetch(`${API_BASE}/api/ai/activity/clear`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
    } catch (e) {}
    window.showToast("Affichage du moniteur effacé", "info");
};

window.filterSeqModalFeed = (category, btnElement) => {
    seqModalFilter = category;
    document.querySelectorAll('.seq-modal-filter-pill').forEach(btn => {
        btn.style.background = 'rgba(255,255,255,0.05)';
        btn.style.borderColor = 'rgba(255,255,255,0.12)';
        btn.style.color = 'var(--text-muted)';
    });
    if (btnElement) {
        btnElement.style.background = 'rgba(223,165,58,0.2)';
        btnElement.style.borderColor = 'var(--gold)';
        btnElement.style.color = 'var(--gold)';
    }
    renderSeqModalFeedItems();
};

