/**
 * Solutions Quasar ERP — Demo Lifecycle Stage Service (Single Source of Truth)
 * Shared between Web Demos (#demos) and Pipeline → Intéressés (#leads).
 */
import { db } from '../firebase-config.js';
import { collection, doc, getDocs, onSnapshot, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

export const DEMO_STAGES = [
    { key: 'draft',    fr: 'Brouillons',             en: 'Drafts',             icon: 'edit_note',       color: '#94A3B8', bg: 'rgba(148,163,184,0.12)', border: 'rgba(148,163,184,0.32)', priority: 5 },
    { key: 'ready',    fr: "Prête à l'envoi",        en: 'Ready to send',      icon: 'mark_email_read', color: '#38BDF8', bg: 'rgba(56,189,248,0.12)',  border: 'rgba(56,189,248,0.35)',  priority: 4 },
    { key: 'sent',     fr: 'Envoyées',               en: 'Sent',               icon: 'send',            color: '#A78BFA', bg: 'rgba(167,139,250,0.12)', border: 'rgba(167,139,250,0.35)', priority: 3 },
    { key: 'viewed',   fr: 'Visionnée par prospect', en: 'Viewed by prospect', icon: 'visibility',      color: '#4ADE80', bg: 'rgba(74,222,128,0.12)',  border: 'rgba(74,222,128,0.35)',  priority: 2 },
    { key: 'followup', fr: 'À relancer',             en: 'Follow-up needed',   icon: 'notifications_active', color: '#FB923C', bg: 'rgba(251,146,60,0.14)', border: 'rgba(251,146,60,0.42)', priority: 1 }
];

const STAGE_MAP = Object.fromEntries(DEMO_STAGES.map(s => [s.key, s]));
const VALID_STAGE_KEYS = new Set(DEMO_STAGES.map(s => s.key));

export function getDemoStageMeta(key) {
    return STAGE_MAP[key] || STAGE_MAP.draft;
}

export function toMs(val) {
    if (!val) return 0;
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (typeof val?.toMillis === 'function') return val.toMillis();
    if (typeof val?.seconds === 'number') return val.seconds * 1000;
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
}

export function getDemoViewsTotal(demo) {
    if (!demo) return 0;
    const tr = demo.tracking || {};
    const v = demo.video || {};
    return Math.max(Number(tr.videoOpens || 0), Number(v.views || 0)) + Number(tr.siteVisits || 0);
}

export function getDemoLastActivityMs(demo) {
    if (!demo) return 0;
    const tr = demo.tracking || {};
    const v = demo.video || {};
    return Math.max(
        toMs(tr.lastViewAt),
        toMs(tr.lastVisitAt),
        toMs(v.lastViewAt),
        toMs(tr.lastSendAt),
        toMs(demo.sentAt),
        toMs(demo.updatedAt),
        toMs(demo.createdAt)
    );
}

/**
 * Computes the canonical lifecycle stage for a demo.
 * Respects manual `demo.stageOverride` when set; otherwise derives from existing Firestore tracking fields.
 */
export function computeDemoStage(demo, quote = null) {
    if (!demo) return 'none';
    if (demo.stageOverride && VALID_STAGE_KEYS.has(demo.stageOverride)) {
        return demo.stageOverride;
    }

    const now = Date.now();
    const v = demo.video || {};
    const tr = demo.tracking || {};
    const vDone = v.status === 'done' && Boolean(v.url);

    const sentCount = Number(tr.sends || 0);
    const sentAtMs = toMs(tr.lastSendAt || demo.sentAt || v.sentAt);
    const hasSent = sentCount > 0 || sentAtMs > 0;

    const viewsTotal = getDemoViewsTotal(demo);
    const lastViewMs = Math.max(toMs(tr.lastViewAt), toMs(tr.lastVisitAt), toMs(v.lastViewAt));

    const hasMeetingOrWon = Boolean(
        demo.booking?.appointmentTime ||
        demo.discovery?.count ||
        quote?.acceptance ||
        quote?.depositPaidAt
    );

    if (viewsTotal > 0) {
        if (!hasMeetingOrWon && lastViewMs > 0 && (now - lastViewMs) >= 24 * 3600e3) {
            return 'followup';
        }
        return 'viewed';
    }

    if (hasSent) {
        if (!hasMeetingOrWon && sentAtMs > 0 && (now - sentAtMs) >= 48 * 3600e3) {
            return 'followup';
        }
        return 'sent';
    }

    if (vDone) return 'ready';
    return 'draft';
}

export async function saveDemoStageOverride(demoId, stageKeyOrNull) {
    const val = stageKeyOrNull && VALID_STAGE_KEYS.has(stageKeyOrNull) ? stageKeyOrNull : null;
    await updateDoc(doc(db, 'demos', demoId), {
        stageOverride: val,
        updatedAt: serverTimestamp()
    });
    invalidateDemosIndexCache();
    return val;
}

let cachedIndex = null;
let cachedAt = 0;

export function invalidateDemosIndexCache() {
    cachedIndex = null;
    cachedAt = 0;
}

/**
 * Lightweight index `{ byLeadId, demos }` used by Pipeline → Intéressés.
 */
export async function loadDemosByLeadIndex(forceRefresh = false) {
    if (!forceRefresh && cachedIndex && (Date.now() - cachedAt) < 45000) {
        return cachedIndex;
    }
    const snap = await getDocs(collection(db, 'demos'));
    const byLeadId = {};
    const demos = [];
    snap.forEach(d => {
        const item = { id: d.id, ...d.data() };
        demos.push(item);
        if (item.leadId) {
            const prev = byLeadId[item.leadId];
            if (!prev || getDemoLastActivityMs(item) >= getDemoLastActivityMs(prev)) {
                byLeadId[item.leadId] = item;
            }
        }
    });
    cachedIndex = { byLeadId, demos };
    cachedAt = Date.now();
    return cachedIndex;
}

let activeDemosUnsub = null;
const demosIndexListeners = new Set();

/**
 * Real-time Firestore listener for demos indexed by leadId.
 * Keeps Pipeline → Intéressés sub-tabs and badges synced live without refresh.
 */
export function subscribeDemosByLeadIndex(callback) {
    if (typeof callback === 'function') demosIndexListeners.add(callback);
    if (cachedIndex && typeof callback === 'function') {
        try { callback(cachedIndex); } catch (_) {}
    }
    if (!activeDemosUnsub) {
        activeDemosUnsub = onSnapshot(collection(db, 'demos'), (snap) => {
            const byLeadId = {};
            const demos = [];
            snap.forEach(d => {
                const item = { id: d.id, ...d.data() };
                demos.push(item);
                if (item.leadId) {
                    const prev = byLeadId[item.leadId];
                    if (!prev || getDemoLastActivityMs(item) >= getDemoLastActivityMs(prev)) {
                        byLeadId[item.leadId] = item;
                    }
                }
            });
            cachedIndex = { byLeadId, demos };
            cachedAt = Date.now();
            demosIndexListeners.forEach(fn => { try { fn(cachedIndex); } catch (_) {} });
        }, (err) => console.warn('[demoStageService] Realtime demos listener error:', err.message));
    }
    return () => {
        demosIndexListeners.delete(callback);
        if (demosIndexListeners.size === 0 && activeDemosUnsub) {
            activeDemosUnsub();
            activeDemosUnsub = null;
        }
    };
}
