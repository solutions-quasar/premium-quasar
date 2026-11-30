import { db, auth } from '../firebase-config.js';
import { collection, query, where, getDocs, getDoc, updateDoc, doc, addDoc, orderBy, limit, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { triggerLeadSequenceFromUI, openSequencesConfigModal, openTriggerSequenceModal } from './sequences.js';
import { auditSingleLeadNow } from './audit.js';
import { mountLeadAudit } from './lead_audit_card.js?v=4';
import { mountLeadKeywords } from './lead_keywords.js?v=2';
import { mountLeadDemoChat, openProspectChat } from './prospect_chat.js?v=1';
import { mountLeadComms } from './lead_comms.js?v=1';
import { getTeamDropdownOptions } from './team.js';
import { LeadFilterService } from '../services/LeadFilterService.js';
import { industryOf, industriesIn } from '../services/industryService.js?v=2';
import { openLeadImport } from './demo_batch.js?v=6';
import { t } from '../services/translationService.js';
import { DEMO_STAGES, getDemoStageMeta, computeDemoStage, getDemoViewsTotal, loadDemosByLeadIndex, subscribeDemosByLeadIndex } from '../services/demoStageService.js?v=2';
import Fuse from 'https://cdn.jsdelivr.net/npm/fuse.js@7.0.0/dist/fuse.mjs';

const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1')
    ? 'http://localhost:5000'
    : '';

// --- CUSTOM SLEEK SVG ICONS (Ultra-Clean, Lightweight, 24x24) ---
export const SVG_ICONS = {
    sms: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
    gmail: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`,
    phone: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
    sparkles: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>`,
    search: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    mapPin: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
    globe: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`,
    user: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
    star: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    plus: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    grid: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>`,
    list: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
    settings: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`,
    target: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
    external: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
    close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
    copy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
    send: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
    check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
    bolt: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`
};

// --- LEAD DETAIL CARD ICONS (one per card of the left panel) ---
const svgCardIcon = (paths) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
export const LEAD_CARD_ICONS = {
    identity: svgCardIcon('<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-5h6v5"/><path d="M9 10h.01M15 10h.01"/>'),
    demo: svgCardIcon('<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M2 8h20"/><path d="M8 22h8M12 18v4"/><path d="M10 12l3 2-3 2z"/>'),
    keywords: svgCardIcon('<circle cx="11" cy="11" r="7"/><circle cx="11" cy="11" r="3"/><path d="m21 21-4.3-4.3"/>'),
    pain: svgCardIcon('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    contact: svgCardIcon('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2.2"/><path d="M5.5 16.5c.6-1.7 2-2.6 3.5-2.6s2.9.9 3.5 2.6"/><path d="M15 9h3M15 13h3"/>'),
    governance: svgCardIcon('<path d="M3 8l4 3 5-6 5 6 4-3-2 11H5z"/><path d="M5 19h14"/>'),
    notes: svgCardIcon('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>'),
    audit: svgCardIcon('<path d="M9 11l2 2 4-4"/><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/>'),
    triage: svgCardIcon('<path d="M3 5h18l-7 8v6l-4 2v-8z"/>'),
    sequence: svgCardIcon('<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>'),
    calendar: svgCardIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>'),
    followup: svgCardIcon('<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4"/><circle cx="12" cy="3" r="1"/><path d="M9 12h.01M15 12h.01"/><path d="M10 16h4"/><path d="M2 12v3M22 12v3"/>')
};
// Card header: icon + title, optional right-side content (badge, button).
function leadCardHead(icon, title, right = '') {
    return `<div class="lead-card-head"><span class="lead-card-icon">${LEAD_CARD_ICONS[icon] || ''}</span><span class="lead-card-title">${title}</span>${right ? `<div class="lead-card-actions">${right}</div>` : ''}</div>`;
}

// --- MODULE STATE & PERSISTENCE ---
let currentSubfilter = 'ALL';
// Industry filter (families of industries, see services/industryService.js): applies to every tab and count
let currentIndustry = localStorage.getItem('erp_leads_industry') || 'ALL';
const industryScoped = (list) => (currentIndustry === 'ALL' ? (list || []) : (list || []).filter(l => industryOf(l).key === currentIndustry));
// Sort order of the pipeline list ('recent' keeps the natural order: newest first, or relevance while searching)
const LEADS_SORTS = [
    ['recent', 'Plus récents'], ['oldest', 'Plus anciens'],
    ['name_az', 'Nom A → Z'], ['name_za', 'Nom Z → A'],
    ['city_az', 'Ville A → Z'],
    ['site_first', 'Avec site web d’abord'], ['nosite_first', 'Sans site web d’abord'],
    ['score_desc', 'Meilleur score IA'], ['reviews_desc', 'Plus d’avis Google']
];
let currentLeadsSort = LEADS_SORTS.some(o => o[0] === localStorage.getItem('erp_leads_sort')) ? localStorage.getItem('erp_leads_sort') : 'recent';
const leadHasSite = (l) => String(l.website || '').trim().length > 3;
const leadText = (v) => String(v || '').trim();
const byText = (get, dir = 1) => (x, y) => {
    const a = leadText(get(x)), b = leadText(get(y));
    if (!a !== !b) return a ? -1 : 1; // empty values always last
    return dir * a.localeCompare(b, 'fr', { sensitivity: 'base', numeric: true });
};
function sortLeadsForView(list) {
    if (!list || currentLeadsSort === 'recent') return list;
    const arr = [...list];
    const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : -1);
    const cmp = {
        oldest: (x, y) => (x._sortTs || 0) - (y._sortTs || 0),
        name_az: byText(l => l.business_name || l.name),
        name_za: byText(l => l.business_name || l.name, -1),
        city_az: byText(l => l.city),
        site_first: (x, y) => leadHasSite(y) - leadHasSite(x),
        nosite_first: (x, y) => leadHasSite(x) - leadHasSite(y),
        score_desc: (x, y) => num(y.confidence_score) - num(x.confidence_score),
        reviews_desc: (x, y) => num(y.google_reviews_count) - num(x.google_reviews_count) || num(y.google_rating) - num(x.google_rating)
    }[currentLeadsSort];
    return cmp ? arr.sort(cmp) : list; // stable sort: ties keep the newest-first order
}
window.setLeadsSort = (key) => {
    currentLeadsSort = LEADS_SORTS.some(o => o[0] === key) ? key : 'recent';
    localStorage.setItem('erp_leads_sort', currentLeadsSort);
    currentLeadsPage = 1;
    const sel = document.getElementById('leads-sort');
    if (sel) { sel.style.borderColor = currentLeadsSort === 'recent' ? 'rgba(255,255,255,0.08)' : 'rgba(223,165,58,0.6)'; sel.style.color = currentLeadsSort === 'recent' ? '' : 'var(--gold)'; }
    renderLeads(window.currentFilteredLeads || []);
};
let currentMainFilter = 'NEW';
let currentLeadsPage = 1;
let leadsPageSize = (() => {
    try {
        const stored = parseInt(localStorage.getItem('erp_leads_page_size'), 10);
        return [25, 50, 100, 250].includes(stored) ? stored : 25;
    } catch (_) {
        return 25;
    }
})();

export function getLeadsUrlParams() {
    const rawHash = window.location.hash || '';
    const qIndex = rawHash.indexOf('?');
    if (qIndex === -1) {
        return { filter: null, sub: null, id: null, page: 1 };
    }
    const queryString = rawHash.slice(qIndex + 1);
    const params = new URLSearchParams(queryString);
    const pageVal = parseInt(params.get('page'), 10);
    return {
        filter: params.get('filter') ? params.get('filter').toUpperCase() : null,
        sub: params.get('sub') ? params.get('sub').toUpperCase() : null,
        id: params.get('id') || null,
        page: !isNaN(pageVal) && pageVal > 0 ? pageVal : 1
    };
}
window.getLeadsUrlParams = getLeadsUrlParams;

export function updateLeadsUrlParams(newParams = {}, replace = false) {
    const rawHash = window.location.hash || '#leads';
    const base = rawHash.split('?')[0] || '#leads';
    if (base !== '#leads') return;

    const current = getLeadsUrlParams();

    let nextFilter = current.filter;
    if (newParams.filter !== undefined) {
        nextFilter = newParams.filter;
    }
    if (!nextFilter) {
        nextFilter = localStorage.getItem('erp_leads_active_tab') || currentMainFilter || 'NEW';
    }

    let nextSub = current.sub;
    if (newParams.sub !== undefined) {
        nextSub = newParams.sub;
    }
    if (!nextSub && (nextFilter === 'APPROVED' || nextFilter === 'AUDITED' || nextFilter === 'ALL')) {
        nextSub = localStorage.getItem('erp_leads_active_subfilter') || currentSubfilter || 'ALL';
    }

    let nextId = current.id;
    if (newParams.id !== undefined) {
        nextId = newParams.id;
    }

    let nextPage = current.page;
    if (newParams.page !== undefined) {
        nextPage = newParams.page;
    }

    const searchParams = new URLSearchParams();
    if (nextFilter) {
        searchParams.set('filter', nextFilter);
    }
    if (nextSub && nextSub !== 'ALL' && (nextFilter === 'APPROVED' || nextFilter === 'AUDITED' || nextFilter === 'ALL')) {
        searchParams.set('sub', nextSub);
    }
    if (nextId) {
        searchParams.set('id', nextId);
    }
    if (nextPage && nextPage > 1) {
        searchParams.set('page', nextPage);
    }

    const queryStr = searchParams.toString();
    const newHash = queryStr ? `${base}?${queryStr}` : base;

    if (window.location.hash !== newHash) {
        if (replace) {
            history.replaceState({ leadId: nextId || null }, '', newHash);
        } else {
            history.pushState({ leadId: nextId || null }, '', newHash);
        }
    }
}
window.updateLeadsUrlParams = updateLeadsUrlParams;

export function switchLeadsTab(filter, syncUrl = true) {
    const validFilters = ['ALL', 'NEW', 'AUDITED', 'APPROVED', 'CONTACTED', 'REPLIED', 'INTERESTED', 'COLD_NURTURE', 'MEETING_SCHEDULED', 'CLIENT', 'REJECTED'];
    const targetFilter = validFilters.includes(filter) ? filter : 'NEW';

    currentMainFilter = targetFilter;
    currentLeadsPage = 1;
    localStorage.setItem('erp_leads_active_tab', targetFilter);

    const buttons = document.querySelectorAll('button[data-filter]');
    buttons.forEach(b => {
        if (b.dataset.filter === targetFilter) {
            b.classList.add('btn-primary', 'active-filter');
            b.classList.remove('btn-secondary');
        } else {
            b.classList.remove('btn-primary', 'active-filter');
        }
    });

    if (syncUrl) {
        updateLeadsUrlParams({ filter: targetFilter, page: 1 });
    }

    loadLeads(targetFilter);
}
window.switchLeadsTab = switchLeadsTab;

window.closeLeadDetailOverlay = () => {
    const overlay = document.getElementById('lead-detail-overlay');
    if (overlay) overlay.innerHTML = '';
    syncLeadDetailBodyState();
    updateLeadsUrlParams({ id: null });
};

// Body state while the lead detail is open (mobile: hides bottom nav & locks page scroll)
function syncLeadDetailBodyState() {
    const overlay = document.getElementById('lead-detail-overlay');
    const isOpen = !!(overlay && overlay.innerHTML.trim() !== '');
    document.body.classList.toggle('lead-detail-open', isOpen);
}
window.syncLeadDetailBodyState = syncLeadDetailBodyState;

// Keep the body class in sync whoever opens/clears the overlay
(function watchLeadDetailOverlay() {
    const attach = () => {
        const overlay = document.getElementById('lead-detail-overlay');
        if (!overlay || overlay.dataset.watched) return;
        overlay.dataset.watched = '1';
        new MutationObserver(syncLeadDetailBodyState).observe(overlay, { childList: true });
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', attach);
    } else {
        attach();
    }
})();

// Monitor hash changes to handle browser "Back" and "Forward" buttons
window.addEventListener('hashchange', () => {
    const rawHash = window.location.hash || '';
    if (!rawHash.startsWith('#leads')) {
        // Leaving the pipeline: never leave the lead detail covering another module
        const overlay = document.getElementById('lead-detail-overlay');
        if (overlay && overlay.innerHTML.trim() !== '') {
            overlay.innerHTML = '';
            syncLeadDetailBodyState();
        }
        return;
    }

    const { filter, sub, id, page } = getLeadsUrlParams();
    const overlay = document.getElementById('lead-detail-overlay');

    // 1. Overlay state sync:
    if (!id) {
        if (overlay && overlay.innerHTML.trim() !== '') {
            overlay.innerHTML = '';
        }
    } else {
        const currentDetailEl = overlay ? overlay.querySelector(`[data-lead-detail-id="${id}"]`) : null;
        if (!currentDetailEl) {
            const lead = (window.allLeadsCache || []).find(l => l.id === id) || (window.masterLeadsCache || []).find(l => l.id === id);
            if (lead) {
                openLeadDetail(lead, false);
            }
        }
    }

    // 2. Tab filter state sync:
    if (filter && filter !== currentMainFilter) {
        currentLeadsPage = page || 1;
        switchLeadsTab(filter, false);
        return;
    }

    // 3. Subfilter state sync:
    if (sub && sub !== currentSubfilter && typeof window.setLeadsSubfilter === 'function') {
        currentLeadsPage = page || 1;
        window.setLeadsSubfilter(sub, false);
        return;
    }

    // 4. Page change sync:
    if (page && page !== currentLeadsPage) {
        currentLeadsPage = page;
        renderLeads(window.currentFilteredLeads || window.allLeadsCache);
    }
});

// Close lead detail overlay on Escape key
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const overlay = document.getElementById('lead-detail-overlay');
        if (overlay && overlay.innerHTML.trim() !== '') {
            window.closeLeadDetailOverlay();
        }
    }
});

const escapeHtml = (text) => {
    if (!text) return '';
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
};

// Helper: Check if status belongs to the Archived / Rejected / Excluded bucket
function isArchivedOrExcludedStatus(status) {
    const s = String(status || '').toUpperCase().trim();
    return s === 'REJECTED' || s === 'ARCHIVED' || s === 'EXCLUDED / FRANCHISE' || s === 'EXCLUDED_FRANCHISE';
}

// Helper: Resolve canonical lead pipeline status across legacy, mixed-case, and sequence states
export function getLeadCanonicalStatus(lead) {
    if (!lead) return 'NEW';
    if (typeof lead === 'string') {
        const s = lead.toUpperCase().trim();
        if (s === 'INTERESTED') return 'INTERESTED';
        if (s === 'REPLIED') return 'REPLIED';
        if (s === 'MEETING_SCHEDULED' || s === 'MEETING SCHEDULED') return 'MEETING_SCHEDULED';
        if (s === 'CONTACTED') return 'CONTACTED';
        if (s === 'APPROVED') return 'APPROVED';
        if (s === 'COLD_NURTURE') return 'COLD_NURTURE';
        if (s === 'CLIENT') return 'CLIENT';
        if (isArchivedOrExcludedStatus(s)) return 'REJECTED';
        if (s === 'AUDITED' || s === 'AMBIGUOUS MATCH / REVIEW') return 'AUDITED';
        return s || 'NEW';
    }

    const norm = String(lead.status || 'NEW').toUpperCase().trim();
    const seqStatus = String(lead.sequenceStatus || '').toUpperCase().trim();
    const smsStatus = String(lead.smsStatus || '').trim();

    // Respect explicit manual status overrides set by the user in Lead Details
    if (lead.statusManualOverride === true && lead.status) {
        if (norm === 'CLIENT') return 'CLIENT';
        if (norm === 'MEETING_SCHEDULED' || norm === 'MEETING SCHEDULED') return 'MEETING_SCHEDULED';
        if (isArchivedOrExcludedStatus(lead.status)) return 'REJECTED';
        if (norm === 'INTERESTED') return 'INTERESTED';
        if (norm === 'REPLIED') return 'REPLIED';
        if (norm === 'CONTACTED') return 'CONTACTED';
        if (norm === 'COLD_NURTURE') return 'COLD_NURTURE';
        if (norm === 'APPROVED') return 'APPROVED';
        if (norm === 'AUDITED' || norm === 'AMBIGUOUS MATCH / REVIEW') return 'AUDITED';
        if (norm === 'NEW') return 'NEW';
    }

    if (norm === 'CLIENT') return 'CLIENT';
    // An archived / rejected lead stays archived even if it once replied or had a meeting
    if (isArchivedOrExcludedStatus(lead.status)) return 'REJECTED';
    if (norm === 'MEETING_SCHEDULED' || norm === 'MEETING SCHEDULED' || seqStatus === 'STOPPED_MEETING' || smsStatus === 'Appointment Booked') return 'MEETING_SCHEDULED';
    if (norm === 'INTERESTED') return 'INTERESTED';
    // A reply alone is not interest: "Répondu · à qualifier" until the AI or Ben confirms it
    if (norm === 'REPLIED' || smsStatus === 'Replied') return 'REPLIED';

    // If an outbound SMS was sent, or step >= 1, or marked Contacted, this lead IS CONTACTED
    if (norm === 'CONTACTED' || lead.smsStatus === 'Sent' || Boolean(lead.lastSmsSent) || Number(lead.smsSequenceStep || 0) >= 1) {
        return 'CONTACTED';
    }

    if (norm === 'COLD_NURTURE') return 'COLD_NURTURE';
    if (norm === 'APPROVED') return 'APPROVED';
    if (norm === 'AUDITED' || norm === 'AMBIGUOUS MATCH / REVIEW') return 'AUDITED';
    return 'NEW';
}
window.getLeadCanonicalStatus = getLeadCanonicalStatus;

// Helper: Format status badge styling & label
function getStatusConfig(status) {
    const s = getLeadCanonicalStatus(status);
    switch (s) {
        case 'NEW':
            return { label: 'Nouveau', className: 'lead-status-new', color: 'var(--gold)' };
        case 'AUDITED':
            return { label: 'Audité IA', className: 'lead-status-audited', color: '#C084FC' };
        case 'AMBIGUOUS MATCH / REVIEW':
            return { label: 'À Vérifier IA', className: 'lead-status-audited', color: '#FBBF24' };
        case 'APPROVED':
            return { label: 'Approuvé', className: 'lead-status-approved', color: 'var(--success)' };
        case 'CONTACTED':
            return { label: 'Contacté', className: 'lead-status-contacted', color: '#60A5FA' };
        case 'REPLIED':
            return { label: 'Répondu · à qualifier', className: 'lead-status-replied', color: '#38BDF8' };
        case 'INTERESTED':
            return { label: 'Intéressé', className: 'lead-status-interested', color: '#FB923C' };
        case 'COLD_NURTURE':
            return { label: 'Nurturing', className: 'lead-status-nurture', color: '#10B981' };
        case 'MEETING_SCHEDULED':
        case 'MEETING SCHEDULED':
            return { label: 'RDV Fixé', className: 'lead-status-meeting', color: '#C084FC' };
        case 'CLIENT':
            return { label: 'Client', className: 'lead-status-client', color: '#22C55E' };
        case 'EXCLUDED / FRANCHISE':
        case 'EXCLUDED_FRANCHISE':
            return { label: 'Franchise Exclue', className: 'lead-status-rejected', color: '#F87171' };
        case 'ARCHIVED':
            return { label: 'Archivé (6 mois)', className: 'lead-status-rejected', color: '#94A3B8' };
        case 'REJECTED':
            return { label: 'Archivé', className: 'lead-status-rejected', color: '#F87171' };
        default:
            return { label: s, className: 'lead-status-new', color: 'var(--gold)' };
    }
}

// Helper: Format Region Flag & Label
function formatRegionBadge(data) {
    const state = (data.state || '').trim().toUpperCase();
    const city = (data.city || '').trim();

    const canadianProvs = ['QC', 'NB', 'ON', 'BC', 'AB', 'MB', 'SK', 'NS', 'PE', 'NL'];
    const usStates = ['FL', 'TX', 'CA', 'NY', 'NC', 'GA', 'PA', 'IL', 'OH', 'MI', 'AZ'];

    let flag = '📍';
    if (canadianProvs.includes(state)) flag = '🇨🇦';
    else if (usStates.includes(state)) flag = '🇺🇸';

    const locationText = [city, state].filter(Boolean).join(', ') || 'Localisation N/A';
    return `<span class="lead-pill-subtle" title="${escapeHtml(locationText)}">${flag} ${escapeHtml(state || city || 'Zone')}</span>`;
}

// Helper: Format Language Badge
function formatLanguageBadge(data) {
    const lang = data.preferredLanguage || (window.detectLeadLanguage ? window.detectLeadLanguage(data) : 'en');
    const isFr = String(lang).toLowerCase().startsWith('fr');
    return `<span class="lead-pill-subtle" title="Langue de contact : ${isFr ? 'Français' : 'English'}" style="background:rgba(255,255,255,0.05); border-color:rgba(255,255,255,0.12); font-size:0.71rem; padding:1px 6px;">${isFr ? '🇫🇷 FR' : '🇺🇸 EN'}</span>`;
}

// Helper: Format Category Badge
function formatCategoryBadge(data) {
    const cat = data.leadCategory || data.category;
    const hasWebsite = Boolean(data.website && data.website.trim().length > 3);

    if (cat === 'directory_only' || data.has_directory_only) {
        const platName = escapeHtml(data.directory_platform || 'Annuaire');
        return `<span class="lead-pill-subtle" style="background:rgba(239,68,68,0.12); border-color:rgba(239,68,68,0.3); color:#F87171;" title="Aucun site officiel dédié (hébergé sur la plateforme ${platName})">🚫 Pas de site dédié (${platName})</span>`;
    }
    if (cat === 'missing_gmb_website' || data.google_business_missing_website) {
        return `<span class="lead-pill-subtle" style="background:rgba(245,158,11,0.12); border-color:rgba(245,158,11,0.3); color:#FBBF24;" title="Site web existant mais absent de la fiche Google Business">📍 Site non relié à Google</span>`;
    }
    if (cat === 'no_website' || !hasWebsite) {
        return `<span class="lead-pill-subtle lead-pill-no-website" title="Aucun site officiel détecté sur Google">🚫 Sans site web</span>`;
    }
    if (cat === 'outdated_website') {
        return `<span class="lead-pill-subtle lead-pill-outdated" title="Site lent ou non optimisé pour mobile">⚡ Refonte requise</span>`;
    }
    if (data.google_rating >= 4.5 && (data.google_reviews_count || 0) >= 10) {
        return `<span class="lead-pill-subtle" style="background:rgba(223,165,58,0.1); border-color:rgba(223,165,58,0.25); color:var(--gold);" title="Forte réputation locale">⭐ Top réputation</span>`;
    }
    return `<span class="lead-pill-subtle">${escapeHtml(data.category || 'Commerce local')}</span>`;
}

// Helper: Format Category Human-Readable Label
function formatCategoryLabel(cat) {
    switch (cat) {
        case 'directory_only': return '🚫 Pas de site web dédié';
        case 'missing_gmb_website': return '📍 Site non relié à Google Maps';
        case 'no_website': return '🚫 Sans Site Web';
        case 'outdated_website': return '⏳ Site Obsolète / Refonte';
        case 'modern_no_ai': return '🤖 Moderne sans IA';
        case 'social_only': return '📱 Réseaux Sociaux Seuls';
        case 'franchise': return '🏢 Franchise / Chaîne Exclue';
        default: return cat || 'Non qualifié';
    }
}

// Helper: Format AI Score Badge
function formatScoreBadge(data) {
    const score = data.confidence_score;

    if (score !== undefined && score !== null) {
        return `<span class="lead-pill-subtle lead-pill-score" title="Score de qualification IA : ${score}%">${SVG_ICONS.sparkles} ${score}% IA</span>`;
    }
    return '';
}

// Helper: Format Sequence Badge
function formatSequenceBadge(data) {
    const seqId = data.activeSequenceId || data.sequence_id;
    const seqStatus = data.sequenceStatus || data.sms_sequence_status;
    const normStatus = String(data.status || '').toUpperCase().trim();

    const seqNames = {
        'seq_directory_only': 'Annuaire Tierce',
        'seq_missing_gmb_website': 'Maps sans Site',
        'seq_no_website': 'Sans Site',
        'seq_outdated_website': 'Refonte Web',
        'seq_modern_no_ai': 'Agent IA 24/7'
    };

    if (seqStatus === 'STOPPED_MEETING' || normStatus === 'MEETING_SCHEDULED') {
        return `<span class="lead-pill-subtle" style="background:rgba(192,132,252,0.15); border-color:rgba(192,132,252,0.3); color:#C084FC;" title="Rendez-vous fixé avec le prospect">${SVG_ICONS.calendar || '📅'} RDV Fixé</span>`;
    }
    if (data.stalledStatus || data.stalledState) {
        const ss = data.stalledStatus || data.stalledState;
        if (ss === 'WAITING_REPLY') {
            return `<span class="lead-pill-subtle" style="background:rgba(251,146,60,0.12); border-color:rgba(251,146,60,0.3); color:#FB923C;" title="Prospect ayant répondu puis silencieux. Relance douce J+2 prévue">${SVG_ICONS.bolt || '⚡'} Relance J+2</span>`;
        }
        if (ss === 'BUMP_SENT') {
            return `<span class="lead-pill-subtle" style="background:rgba(234,179,8,0.12); border-color:rgba(234,179,8,0.3); color:#FACC15;" title="Relance douce envoyée. Break-up SMS prévu à J+5 si sans réponse">${SVG_ICONS.sms} Relance J+2 envoyée</span>`;
        }
        if (ss === 'BREAKUP_SENT') {
            return `<span class="lead-pill-subtle" style="background:rgba(168,85,247,0.12); border-color:rgba(168,85,247,0.3); color:#C084FC;" title="Break-up SMS envoyé. Nurturing J+60 en attente">🚪 Break-up J+5</span>`;
        }
        if (ss === 'COLD_NURTURE_SCHEDULED') {
            return `<span class="lead-pill-subtle" style="background:rgba(16,185,129,0.12); border-color:rgba(16,185,129,0.3); color:#34D399;" title="Cold Nurturing long terme programmé (J+60)">🌱 Nurturing (J+60)</span>`;
        }
        if (ss === 'COLD_NURTURE_ROUND_1_SENT') {
            return `<span class="lead-pill-subtle" style="background:rgba(16,185,129,0.18); border-color:rgba(16,185,129,0.35); color:#10B981;" title="Nurture Round 1 envoyé. Round 2 prévu à 6 mois">🌱 Nurture R1 (J+60)</span>`;
        }
        if (ss === 'COLD_NURTURE_ROUND_2_SENT') {
            return `<span class="lead-pill-subtle" style="background:rgba(16,185,129,0.22); border-color:rgba(16,185,129,0.4); color:#059669;" title="Nurture Round 2 envoyé (Semestriel). Archivage automatique dans 14j sans réponse">🌱 Nurture R2 (6 mois)</span>`;
        }
        if (ss === 'ARCHIVED_INACTIVE') {
            return `<span class="lead-pill-subtle" style="background:rgba(100,116,139,0.15); border-color:rgba(100,116,139,0.3); color:#94A3B8;" title="Archivé automatiquement après 6 mois sans réponse (LCAP/CASL)">📁 Archivé (6 mois)</span>`;
        }
    }
    if (seqStatus === 'STOPPED_REPLIED' || data.smsStatus === 'Replied' || normStatus === 'INTERESTED') {
        const safePhone = (data.phone || '').replace(/'/g, "\\'");
        const safeName = (data.business_name || data.name || '').replace(/'/g, "\\'");
        return `<span class="lead-pill-subtle lead-pill-interactive" onclick="event.stopPropagation(); window.navigateToSmsConversation('${data.id}', '${safePhone}', '${safeName}')" style="background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.4); color:#38BDF8; cursor:pointer; display:inline-flex; align-items:center; gap:3px;" title="💬 Le prospect a répondu ! Cliquer pour ouvrir la conversation SMS en direct ↗">${SVG_ICONS.sms} ✋ Répondu <span class="material-icons" style="font-size:11px; vertical-align:middle; opacity:0.85;">open_in_new</span></span>`;
    }
    if (seqStatus === 'BLOCKED_LANDLINE') {
        return `<span class="lead-pill-subtle" style="background:rgba(148,163,184,0.1); border-color:rgba(148,163,184,0.25); color:#94A3B8;" title="Ligne fixe : SMS bloqué pour protéger votre réputation">${SVG_ICONS.phone} Fixe (Pas de SMS)</span>`;
    }
    if (seqStatus === 'STOPPED_COUNTRY') {
        return `<span class="lead-pill-subtle" style="background:rgba(148,163,184,0.1); border-color:rgba(148,163,184,0.25); color:#94A3B8;" title="Séquence réservée à un autre pays : arrêtée">Séquence arrêtée (pays)</span>`;
    }
    if (seqStatus === 'COMPLETED') {
        const shortName = seqNames[seqId] || 'Séquence';
        const total = data.totalSequenceSteps || 4;
        return `<span class="lead-pill-subtle" style="background:rgba(16,185,129,0.12); border-color:rgba(16,185,129,0.3); color:#34D399;" title="Séquence SMS complétée (${total}/${total} étapes envoyées)">${SVG_ICONS.sms} Seq: ${shortName} (${total}/${total} finie)</span>`;
    }
    if (seqStatus === 'ACTIVE') {
        const shortName = seqNames[seqId] || 'Séquence';
        const sentSteps = Number(data.smsSequenceStep || data.sms_sequence_step || 0);
        const nextStep = Number(data.nextStepNumber || 1);
        const totalSteps = Number(data.totalSequenceSteps || 4);
        const modeLabel = data.smsStatus ? ` (${data.smsStatus})` : '';
        const isAwaitingStep1 = sentSteps === 0 || (nextStep === 1 && normStatus === 'APPROVED');
        const stepProgressLabel = isAwaitingStep1
            ? `Étape 1/${totalSteps} prog.`
            : `Étape ${sentSteps}/${totalSteps} envoyé`;
        return `<span class="lead-pill-subtle" style="background:rgba(223,165,58,0.12); border-color:rgba(223,165,58,0.3); color:var(--gold);" title="Séquence SMS active : ${shortName} (${stepProgressLabel}${modeLabel})">${SVG_ICONS.sms} Seq: ${shortName} (${stepProgressLabel})</span>`;
    }
    if (normStatus === 'CONTACTED') {
        return `<span class="lead-pill-subtle" style="background:rgba(59,130,246,0.1); border-color:rgba(59,130,246,0.2); color:#60A5FA;">${SVG_ICONS.gmail} Contacté</span>`;
    }
    return '';
}

// Helper: Format friendly schedule timestamp (e.g. "Lun. 19 oct. à 09h36")
// "Heure de New York (HNE)": the zone the schedule is shown in, instead of a vague "heure locale"
function leadTimezoneLabel(date, timezone) {
    const tz = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const city = String(tz).split('/').pop().replace(/_/g, ' ');
    let abbr = '';
    try {
        abbr = new Intl.DateTimeFormat('fr-CA', { timeZone: tz, timeZoneName: 'short' })
            .formatToParts(new Date(date)).find(p => p.type === 'timeZoneName')?.value || '';
    } catch (_) { }
    return abbr ? `Heure de ${city} (${abbr})` : `Heure de ${city}`;
}

// Short zone name for a date: "HNE", "HAA"…
function leadTzAbbr(date, timezone) {
    try {
        return new Intl.DateTimeFormat('fr-CA', { timeZone: timezone || undefined, timeZoneName: 'short' })
            .formatToParts(new Date(date)).find(p => p.type === 'timeZoneName')?.value || '';
    } catch (_) { return ''; }
}

// Operator's own time for a send ("10 h 30 pour vous"), only when it differs from the prospect's clock
function leadOperatorTimeNote(date, prospectTz) {
    if (!date || !prospectTz) return '';
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';
    const fmt = (tz) => { try { return d.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }); } catch (_) { return ''; } };
    const mine = fmt(undefined);
    if (!mine || mine === fmt(prospectTz)) return '';
    return `${mine} pour vous`;
}

function formatLeadScheduleTime(date, timezone) {
    if (!date) return '';
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';

    // "Aujourd'hui" / "Demain" are judged in the zone the time is shown in, not the browser's zone
    const dayKey = (x) => { try { return x.toLocaleDateString('en-CA', timezone ? { timeZone: timezone } : {}); } catch (_) { return x.toDateString(); } };
    const now = new Date();
    const isToday = dayKey(d) === dayKey(now);
    const isTomorrow = dayKey(d) === dayKey(new Date(now.getTime() + 86400000));

    const timeOptions = { hour: '2-digit', minute: '2-digit', hour12: false };
    if (timezone) timeOptions.timeZone = timezone;
    const timeStr = d.toLocaleTimeString('fr-CA', timeOptions).replace(':', 'h');

    if (isToday) return `Aujourd'hui à ${timeStr}`;
    if (isTomorrow) return `Demain à ${timeStr}`;

    const dateOptions = { weekday: 'short', day: 'numeric', month: 'short' };
    if (timezone) dateOptions.timeZone = timezone;
    const dayStr = d.toLocaleDateString('fr-CA', dateOptions);

    return `${dayStr} à ${timeStr}`;
}

// Helper: Format Next Send Badge for Leads Table Row
function formatNextSendBadge(data) {
    const normStatus = String(data.status || '').toUpperCase().trim();
    const isMasterPaused = window.isMasterAutoSmsEnabled === false;

    // 0. Lead has an active Autonomous AI Follow-up scheduled (100% Autonome)
    if (data.hasScheduledFollowup && data.nextFollowupDue) {
        const fuDate = new Date(data.nextFollowupDue);
        if (!isNaN(fuDate.getTime())) {
            const timeStr = formatLeadScheduleTime(fuDate, data.timezone);
            return `
            <div class="lead-schedule-pill" style="display:inline-flex; align-items:center; gap:4px; font-size:0.71rem; font-weight:700; color:var(--gold); background:rgba(223,165,58,0.12); border:1px solid rgba(223,165,58,0.35); border-radius:5px; padding:2px 7px; margin-top:3px; white-space:nowrap;" title="Suivi IA 100% Autonome : ${escapeHtml(data.nextFollowupReason || 'Relance convenue')} (${timeStr})">
                <span class="material-icons" style="font-size:11px;">smart_toy</span>
                <span>Relance IA : <strong>${timeStr}</strong></span>
            </div>
            `;
        }
    }

    // 1. Lead has an active next send timestamp
    if (data.nextStepDue && data.sequenceStatus === 'ACTIVE' && normStatus !== 'MEETING_SCHEDULED' && normStatus !== 'INTERESTED' && !isArchivedOrExcludedStatus(normStatus)) {
        const d = new Date(data.nextStepDue);
        if (!isNaN(d.getTime())) {
            const abbr = data.timezone ? leadTzAbbr(d, data.timezone) : '';
            const mine = leadOperatorTimeNote(d, data.timezone);
            const timeStr = `${formatLeadScheduleTime(d, data.timezone)}${abbr ? ` ${abbr}` : ''}${mine ? ` (${mine})` : ''}`;
            const stepNum = data.nextStepNumber || data.smsSequenceStep || 1;
            const isSimulated = (window.isMasterDryRun === true) || (data.dryRun === true);
            const isPastOrDue = d.getTime() <= Date.now();

            if (isPastOrDue && isMasterPaused) {
                return `
                <div class="lead-schedule-pill" style="display:inline-flex; align-items:center; gap:4px; font-size:0.71rem; font-weight:600; color:#F59E0B; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); border-radius:5px; padding:2px 7px; margin-top:3px; white-space:nowrap;" title="Étape ${stepNum} arrivée à échéance (${timeStr}) mais SMS Auto est en pause">
                    <span style="font-size:10px;">⏸️</span>
                    <span>Étape ${stepNum} en pause (${timeStr})</span>
                </div>
                `;
            }

            if (isPastOrDue) {
                return `
                <div class="lead-schedule-pill" onclick="event.stopPropagation(); window.runSmsSequenceHeartbeat && window.runSmsSequenceHeartbeat(true)" style="display:inline-flex; align-items:center; gap:4px; font-size:0.71rem; font-weight:600; color:#4ADE80; background:rgba(34,197,94,0.1); border:1px solid rgba(34,197,94,0.3); border-radius:5px; padding:2px 7px; margin-top:3px; white-space:nowrap; cursor:pointer;" title="Échéance atteinte (${timeStr}) — Cliquer pour traiter immédiatement ou en attente du prochain créneau légal">
                    <span style="font-size:10px;">⚡</span>
                    <span>Étape ${stepNum} : <strong>En attente d'envoi</strong> (prévu ${timeStr})</span>
                    ${isSimulated ? `<span style="font-size:0.62rem; padding:0 3px; border-radius:3px; background:rgba(242,192,55,0.18); color:#F2C037; font-weight:700;">SIMU</span>` : ''}
                </div>
                `;
            }

            return `
            <div class="lead-schedule-pill" style="display:inline-flex; align-items:center; gap:4px; font-size:0.71rem; font-weight:600; color:#38BDF8; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.25); border-radius:5px; padding:2px 7px; margin-top:3px; white-space:nowrap;" title="Étape ${stepNum} pas encore envoyée. Prévue ${timeStr}, heure du prospect (${escapeHtml(data.timezone || 'fuseau inconnu')})">
                <span style="font-size:10px;">📅</span>
                <span>Étape ${stepNum} : <strong>${timeStr}</strong></span>
                ${isSimulated ? `<span style="font-size:0.62rem; padding:0 3px; border-radius:3px; background:rgba(242,192,55,0.18); color:#F2C037; font-weight:700;">SIMU</span>` : ''}
            </div>
            `;
        }
    }

    // 2. Lead is APPROVED with verified mobile phone, but no sequence is active yet
    if (normStatus === 'APPROVED' && data.phone_type === 'mobile' && !data.sequenceStatus) {
        if (isMasterPaused) {
            return `
            <div class="lead-schedule-pill" style="display:inline-flex; align-items:center; gap:4px; font-size:0.7rem; color:#F59E0B; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.22); border-radius:5px; padding:2px 7px; margin-top:3px; white-space:nowrap;" title="Envois automatiques suspendus (Switch SMS en pause)">
                <span>⏸️</span>
                <span>SMS Auto en pause</span>
            </div>
            `;
        }
        return `
        <div class="lead-schedule-pill" onclick="event.stopPropagation(); window.enrollLeadSequenceFromRow && window.enrollLeadSequenceFromRow('${data.id}')" style="display:inline-flex; align-items:center; gap:4px; font-size:0.7rem; color:#FBBF24; background:rgba(251,191,36,0.1); border:1px solid rgba(251,191,36,0.3); border-radius:5px; padding:2px 7px; margin-top:3px; white-space:nowrap; cursor:pointer;" title="Aucune séquence active sur ce mobile qualifié — Cliquer pour programmer la séquence maintenant">
            <span>⚡</span>
            <span>Programmer la séquence SMS</span>
        </div>
        `;
    }

    return '';
}

// Helper: Format Phone Line Type Badge (Mobile vs Fixe / Landline)
function formatPhoneBadge(data) {
    if (!data.phone && !data.phone_number) {
        return `<span class="lead-pill-subtle" style="opacity:0.4; font-size:0.73rem;" title="Aucun numéro de téléphone">🚫 Sans tél</span>`;
    }
    const type = data.phone_type;
    const carrier = escapeHtml(data.carrier_name || data.phone_carrier || '');
    if (type === 'mobile') {
        return `<span class="lead-pill-subtle" style="background:rgba(34,197,94,0.12); border-color:rgba(34,197,94,0.25); color:#4ADE80; font-size:0.75rem;" title="Numéro Cellulaire / Mobile certifié (${carrier || 'Opérateur Mobile'})">📱 Mobile</span>`;
    }
    if (type === 'landline') {
        return `<span class="lead-pill-subtle" style="background:rgba(148,163,184,0.12); border-color:rgba(148,163,184,0.25); color:#94A3B8; font-size:0.75rem;" title="Ligne Fixe / Filaire (${carrier || 'Ligne Fixe'}). Les SMS ne sont pas supportés.">☎️ Fixe</span>`;
    }
    if (type === 'voip') {
        return `<span class="lead-pill-subtle" style="background:rgba(59,130,246,0.12); border-color:rgba(59,130,246,0.25); color:#60A5FA; font-size:0.75rem;" title="Ligne VoIP / Virtuelle (${carrier || 'VoIP'})">🌐 VoIP</span>`;
    }
    return `<span class="lead-pill-subtle" style="background:rgba(245,158,11,0.1); border-color:rgba(245,158,11,0.25); color:#FBBF24; font-size:0.73rem;" title="Numéro non qualifié — Cliquez sur le lead pour vérifier">❓ Non vérifié</span>`;
}

// Init Leads Module
export async function initLeads() {
    console.log('Initializing Clean Leads Pipeline Module...');
    const container = document.getElementById('view-leads');

    container.innerHTML = `
        <!-- Top Actions Bar (Sleek & Airy) -->
        <div class="top-actions leads-topbar" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem; flex-wrap:wrap; gap:12px;">
            <div class="leads-topbar-left" style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
                <div class="leads-topbar-title" style="display:flex; align-items:center; gap:8px;">
                    <div class="text-h text-gold" style="font-size:1.3rem; margin:0; letter-spacing:-0.02em;">Pipeline Leads</div>
                    <span id="leads-total-counter" class="badge" style="background:rgba(223,165,58,0.12); color:var(--gold); border:1px solid rgba(223,165,58,0.25); font-size:0.75rem; padding:2px 8px; border-radius:12px;">...</span>
                </div>
                
                <!-- Modern Search Bar with SVG & Live Suggestions -->
                <div class="leads-search-wrap" style="position:relative; width:280px;">
                    <span style="position:absolute; left:10px; top:50%; transform:translateY(-50%); color:var(--text-muted); pointer-events:none; display:flex;">
                        ${SVG_ICONS.search}
                    </span>
                    <input type="text" id="lead-search-input" class="form-input" autocomplete="off" placeholder="Rechercher entreprise, ville, tél..." style="padding-left:34px; padding-right:28px; height:36px; font-size:0.85rem; border-radius:8px; border:1px solid rgba(255,255,255,0.08); background:#14171D;" oninput="window.handleLeadSearch(this.value)" onfocus="window.renderLeadSearchSuggestions()">
                    <button type="button" id="lead-search-clear" onclick="window.clearLeadSearch()" style="display:none; position:absolute; right:7px; top:50%; transform:translateY(-50%); background:none; border:none; color:#94A3B8; cursor:pointer; font-size:14px; line-height:1; padding:2px 4px;" title="Effacer la recherche">✕</button>
                    <div id="lead-search-suggestions" style="display:none; position:absolute; top:calc(100% + 6px); left:0; width:360px; max-width:90vw; max-height:360px; overflow-y:auto; background:#14171E; border:1px solid rgba(223,165,58,0.32); border-radius:10px; box-shadow:0 16px 40px rgba(0,0,0,0.65); z-index:1200; padding:6px;"></div>
                </div>
                <select id="leads-industry-filter" class="form-input" onchange="window.setLeadsIndustry(this.value)" title="Filtrer par industrie (toutes les variantes d'un même secteur sont regroupées)" style="height:36px; width:auto; max-width:240px; font-size:0.82rem; border-radius:8px; border:1px solid rgba(255,255,255,0.08); background:#14171D; padding:0 10px; margin:0;">
                    <option value="ALL">Toutes les industries</option>
                </select>
                <select id="leads-sort" class="form-input" onchange="window.setLeadsSort(this.value)" title="Trier la liste" style="height:36px; width:auto; max-width:220px; font-size:0.82rem; border-radius:8px; border:1px solid ${currentLeadsSort === 'recent' ? 'rgba(255,255,255,0.08)' : 'rgba(223,165,58,0.6)'}; ${currentLeadsSort === 'recent' ? '' : 'color:var(--gold);'} background:#14171D; padding:0 10px; margin:0;">
                    ${LEADS_SORTS.map(([k, label]) => `<option value="${k}" ${k === currentLeadsSort ? 'selected' : ''}>Trier : ${label}</option>`).join('')}
                </select>
            </div>

            <!-- Right Controls -->
            <div class="leads-topbar-actions" style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                <!-- View Toggles -->
                <div class="view-toggle" style="background:#14171D; border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:2px; display:flex;">
                    <div class="view-toggle-btn ${currentViewMode === 'grid' ? 'active' : ''}" id="btn-view-grid" onclick="setViewMode('grid')" title="Vue Grille" style="padding:4px 8px; border-radius:6px; cursor:pointer;">
                        ${SVG_ICONS.grid}
                    </div>
                    <div class="view-toggle-btn ${currentViewMode === 'list' ? 'active' : ''}" id="btn-view-list" onclick="setViewMode('list')" title="Vue Liste" style="padding:4px 8px; border-radius:6px; cursor:pointer;">
                        ${SVG_ICONS.list}
                    </div>
                </div>

                <!-- Master Toggle: Auto SMS Outreach -->
                <button id="btn-master-auto-sms" class="btn btn-sm auto-sms-toggle-btn leads-btn-autosms" onclick="window.toggleMasterAutoSms()" style="display:flex; align-items:center; gap:6px; height:36px; padding:0 12px; font-size:0.8rem; font-weight:600; border-radius:8px; transition:all 0.2s;" title="Activer ou suspendre les envois automatiques de séquences SMS">
                    <span class="status-dot" style="width:8px; height:8px; border-radius:50%; background:#22C55E; display:inline-block; box-shadow:0 0 8px #22C55E;"></span>
                    <span id="master-auto-sms-label">SMS Auto : ACTIF</span>
                </button>

                <!-- Master Toggle: real prospecting emails (email steps of the sequences) -->
                <button id="btn-master-email" class="btn btn-sm" onclick="window.toggleMasterEmail()" style="display:flex; align-items:center; gap:6px; height:36px; padding:0 12px; font-size:0.8rem; font-weight:600; border-radius:8px; transition:all 0.2s; border:1px solid rgba(148,163,184,0.3); background:rgba(148,163,184,0.08); color:#94A3B8;" title="Activer ou mettre en pause les étapes courriel des séquences">
                    <span class="status-dot" style="width:8px; height:8px; border-radius:50%; background:#94A3B8; display:inline-block;"></span>
                    <span id="master-email-label">Courriels : …</span>
                </button>

                <button class="btn btn-secondary leads-btn-import" onclick="window.openLeadsImport()" style="display:flex; align-items:center; gap:6px; height:36px; padding:0 12px; font-size:0.82rem;" title="Importer une liste de leads (Excel ou CSV) : les nouveaux sont ajoutés au statut NEW, sans séquence">
                    <span class="material-icons" style="font-size:18px; color:var(--gold);">upload_file</span> <span class="leads-btn-label">Importer</span>
                </button>
                <button class="btn btn-primary leads-btn-new" onclick="openNewLeadModal()" style="display:flex; align-items:center; gap:6px; height:36px; padding:0 14px; font-size:0.82rem; font-weight:600;">
                    ${SVG_ICONS.plus} <span>Nouveau Lead</span>
                </button>
                
                <button class="btn btn-secondary leads-btn-seq" onclick="window.openSequencesConfigModal('list')" style="display:flex; align-items:center; gap:6px; height:36px; padding:0 12px; font-size:0.82rem;" title="Configurer le prompt IA, les séquences SMS et les templates d'accroche">
                    <span style="color:var(--gold); display:flex;">${SVG_ICONS.settings}</span> <span class="leads-btn-label">Séquences & IA</span>
                </button>

                <button class="btn btn-outline-gold leads-btn-hunter" onclick="window.openSequencesConfigModal('hunter')" style="display:flex; align-items:center; gap:6px; height:36px; padding:0 14px; font-size:0.82rem; font-weight:600;">
                    ${SVG_ICONS.target} <span class="leads-btn-label">Lead Hunter</span>
                </button>
            </div>
        </div>

        <!-- Status Filter Pills (Clean, Horizontal Scroll, Highly Readable with Count Badges) -->
        <div class="leads-status-pills" style="display:flex; gap:8px; margin-bottom:1.25rem; overflow-x:auto; padding-bottom:6px; -webkit-overflow-scrolling:touch;">
            <button class="btn btn-sm active-filter" data-filter="ALL" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Tous</span>
                <span class="lead-filter-badge" id="count-filter-ALL">0</span>
            </button>
            <button class="btn btn-sm" data-filter="NEW" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Nouveaux</span>
                <span class="lead-filter-badge" id="count-filter-NEW">0</span>
            </button>
            <button class="btn btn-sm" data-filter="AUDITED" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Audit IA</span>
                <span class="lead-filter-badge" id="count-filter-AUDITED">0</span>
            </button>
            <button class="btn btn-sm" data-filter="APPROVED" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Approuvés</span>
                <span class="lead-filter-badge" id="count-filter-APPROVED">0</span>
            </button>
            <button class="btn btn-sm" data-filter="CONTACTED" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Contactés</span>
                <span class="lead-filter-badge" id="count-filter-CONTACTED">0</span>
            </button>
            <button class="btn btn-sm" data-filter="REPLIED" title="Le prospect a répondu, sans intérêt clair confirmé : à qualifier" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Répondus</span>
                <span class="lead-filter-badge" id="count-filter-REPLIED">0</span>
            </button>
            <button class="btn btn-sm" data-filter="INTERESTED" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Intéressés</span>
                <span class="lead-filter-badge" id="count-filter-INTERESTED">0</span>
            </button>
            <button class="btn btn-sm" data-filter="COLD_NURTURE" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>🌱 Nurturing</span>
                <span class="lead-filter-badge" id="count-filter-COLD_NURTURE">0</span>
            </button>
            <button class="btn btn-sm" data-filter="MEETING_SCHEDULED" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>RDV Fixé</span>
                <span class="lead-filter-badge" id="count-filter-MEETING_SCHEDULED">0</span>
            </button>
            <button class="btn btn-sm" data-filter="CLIENT" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Clients</span>
                <span class="lead-filter-badge" id="count-filter-CLIENT">0</span>
            </button>
            <button class="btn btn-sm" data-filter="REJECTED" style="border-radius:20px; padding:5px 12px; font-size:0.8rem; display:inline-flex; align-items:center;">
                <span>Archivés</span>
                <span class="lead-filter-badge" id="count-filter-REJECTED">0</span>
            </button>
        </div>

        <!-- Sub-filters Bar (Displayed to distinguish Mobiles vs Fixes) -->
        <div id="leads-subfilters-bar" class="leads-subfilters-bar" style="display:none; align-items:center; justify-content:space-between; margin-bottom:1.1rem; padding:8px 14px; background:rgba(20,23,29,0.7); border:1px solid rgba(255,255,255,0.06); border-radius:10px; flex-wrap:wrap; gap:8px;">
            <div class="leads-subfilters-pills" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span class="text-xs text-muted font-bold uppercase leads-subfilters-label" style="letter-spacing:0.5px; margin-right:2px;">Canal Télécom :</span>
                <button class="subfilter-pill active" data-subfilter="ALL" onclick="window.setLeadsSubfilter('ALL')">
                    <span>Tous</span> <span id="subfilter-count-all" class="subfilter-badge">0</span>
                </button>
                <button class="subfilter-pill" data-subfilter="MOBILE" onclick="window.setLeadsSubfilter('MOBILE')" title="Uniquement les leads avec cellulaire vérifié, prêts pour les séquences SMS">
                    <span>📱 Mobiles Prêts SMS</span> <span id="subfilter-count-mobile" class="subfilter-badge" style="background:rgba(34,197,94,0.2); color:#4ADE80;">0</span>
                </button>
                <button class="subfilter-pill" data-subfilter="LANDLINE" onclick="window.setLeadsSubfilter('LANDLINE')" title="Lignes fixes filaires (SMS non supporté - appel direct ou courriel requis)">
                    <span>☎️ Fixes / À Appeler</span> <span id="subfilter-count-landline" class="subfilter-badge" style="background:rgba(148,163,184,0.2); color:#CBD5E1;">0</span>
                </button>
                <button class="subfilter-pill" data-subfilter="UNKNOWN" onclick="window.setLeadsSubfilter('UNKNOWN')" title="Numéros à qualifier via Telnyx Lookup">
                    <span>❓ À Vérifier</span> <span id="subfilter-count-unknown" class="subfilter-badge">0</span>
                </button>
            </div>
            <div id="subfilter-batch-action" style="display:flex; align-items:center; gap:6px;">
                <button class="btn btn-xs btn-outline-gold" onclick="window.batchVerifyApprovedPhones()" style="display:inline-flex; align-items:center; gap:5px; font-weight:600; font-size:0.75rem; padding:3px 10px;" title="Vérifier automatiquement les numéros non vérifiés de cette vue via Telnyx">
                    <span class="material-icons" style="font-size:13px;">verified</span> Qualifier les numéros
                </button>
            </div>
        </div>

        <!-- Synchronized Demo Stage Sub-tabs Bar (Displayed inside Intéressés tab) -->
        <div id="leads-demo-subtabs-bar" class="leads-subfilters-bar" style="display:none; align-items:center; justify-content:space-between; margin-bottom:1.1rem; padding:8px 14px; background:rgba(20,23,29,0.7); border:1px solid rgba(223,165,58,0.18); border-radius:10px; flex-wrap:wrap; gap:8px;">
            <div class="leads-subfilters-pills" style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                <span class="text-xs text-muted font-bold uppercase leads-subfilters-label" style="letter-spacing:0.5px; margin-right:2px;">Démos :</span>
                <button class="subfilter-pill demo-subtab-pill active" data-demo-subtab="ALL" onclick="window.setInterestedDemoSubtab('ALL')">
                    <span>Tous</span> <span id="demo-subtab-count-ALL" class="subfilter-badge">0</span>
                </button>
                <button class="subfilter-pill demo-subtab-pill" data-demo-subtab="none" onclick="window.setInterestedDemoSubtab('none')">
                    <span>Sans démo</span> <span id="demo-subtab-count-none" class="subfilter-badge">0</span>
                </button>
                ${DEMO_STAGES.map(st => `
                <button class="subfilter-pill demo-subtab-pill" data-demo-subtab="${st.key}" onclick="window.setInterestedDemoSubtab('${st.key}')">
                    <span>${st.fr}</span> <span id="demo-subtab-count-${st.key}" class="subfilter-badge" style="background:${st.bg}; color:${st.color};">0</span>
                </button>
                `).join('')}
            </div>
            <a href="#demos" class="btn btn-xs btn-outline-gold" style="display:inline-flex; align-items:center; gap:5px; font-weight:600; font-size:0.75rem; padding:3px 10px; text-decoration:none;">
                <span class="material-icons" style="font-size:13px;">web</span> Ouvrir Web Demos →
            </a>
        </div>

        <!-- Leads List/Grid Host Container -->
        <div id="leads-list-container">
            <div class="text-center text-muted" style="padding: 3rem;">${t('leads_fetching')}</div>
        </div>
    `;

    // Add filter listeners
    const buttons = container.querySelectorAll('button[data-filter]');
    buttons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const targetBtn = e.target.closest('button[data-filter]');
            if (!targetBtn) return;
            switchLeadsTab(targetBtn.dataset.filter, true);
        });
    });

    // Resolve initial filter & subfilter: URL params > localStorage > defaults
    const urlParams = getLeadsUrlParams();
    const storedTab = localStorage.getItem('erp_leads_active_tab');
    const storedSub = localStorage.getItem('erp_leads_active_subfilter');

    const validFilters = ['ALL', 'NEW', 'AUDITED', 'APPROVED', 'CONTACTED', 'REPLIED', 'INTERESTED', 'COLD_NURTURE', 'MEETING_SCHEDULED', 'CLIENT', 'REJECTED'];
    let initialFilter = urlParams.filter || storedTab || 'NEW';
    if (urlParams.id && !urlParams.filter && !storedTab) {
        initialFilter = 'ALL';
    }
    if (!validFilters.includes(initialFilter)) initialFilter = 'NEW';

    let initialSub = urlParams.sub || storedSub || 'ALL';
    const validSubs = ['ALL', 'MOBILE', 'LANDLINE', 'UNKNOWN'];
    if (!validSubs.includes(initialSub)) initialSub = 'ALL';

    const initialPage = urlParams.page || 1;
    currentLeadsPage = initialPage;

    currentMainFilter = initialFilter;
    currentSubfilter = initialSub;
    localStorage.setItem('erp_leads_active_tab', initialFilter);
    localStorage.setItem('erp_leads_active_subfilter', initialSub);

    // Sync subfilter pills in DOM
    const pills = container.querySelectorAll('.subfilter-pill');
    pills.forEach(p => {
        if (p.dataset.subfilter === initialSub) {
            p.classList.add('active');
        } else {
            p.classList.remove('active');
        }
    });

    // Sync URL with current filters
    updateLeadsUrlParams({ filter: initialFilter, sub: initialSub, id: urlParams.id, page: initialPage }, true);

    const initialBtn = Array.from(buttons).find(b => b.dataset.filter === initialFilter) || buttons[0];

    // Clean up any previous listener and initiate real-time sync
    cleanupLeadsRealtime();
    await loadLeads(initialFilter, true);

    // Sync UI
    buttons.forEach(b => b.classList.remove('btn-primary', 'active-filter', 'active'));
    if (initialBtn) initialBtn.classList.add('btn-primary', 'active-filter');

    // Auto-open if ID in URL
    if (urlParams.id) {
        const lead = (window.allLeadsCache || []).find(l => l.id === urlParams.id) || (masterLeadsCache || []).find(l => l.id === urlParams.id);
        if (lead) openLeadDetail(lead, false);
    }

    // Load Master Auto-SMS Switch Status from backend
    if (window.loadMasterAutoSmsStatus) {
        window.loadMasterAutoSmsStatus();
    }
    if (window.loadMasterEmailStatus) {
        window.loadMasterEmailStatus();
    }
}

// Subfilter & Master Toggle State
window.setLeadsSubfilter = (subfilter, syncUrl = true) => {
    currentLeadsPage = 1;
    const validSubs = ['ALL', 'MOBILE', 'LANDLINE', 'UNKNOWN'];
    currentSubfilter = validSubs.includes(subfilter) ? subfilter : 'ALL';
    localStorage.setItem('erp_leads_active_subfilter', currentSubfilter);

    const pills = document.querySelectorAll('.subfilter-pill');
    pills.forEach(p => {
        if (p.dataset.subfilter === currentSubfilter) {
            p.classList.add('active');
        } else {
            p.classList.remove('active');
        }
    });

    if (syncUrl) {
        updateLeadsUrlParams({ sub: currentSubfilter, page: 1 });
    }

    applyCurrentSubfilter();
};

let currentInterestedDemoSubtab = 'ALL';
let demosByLeadMap = {};
let demosIndexLoading = false;

function getLeadDemoInfo(lead) {
    const demo = lead ? demosByLeadMap[lead.id] : null;
    if (!demo) return { demo: null, stage: 'none' };
    return { demo, stage: computeDemoStage(demo) };
}

function updateInterestedDemoSubtabCounts(interestedLeads) {
    const counts = { ALL: interestedLeads.length, none: 0, draft: 0, ready: 0, sent: 0, viewed: 0, followup: 0 };
    interestedLeads.forEach(l => {
        const { stage } = getLeadDemoInfo(l);
        if (counts[stage] !== undefined) counts[stage]++;
    });
    Object.entries(counts).forEach(([k, v]) => {
        const el = document.getElementById(`demo-subtab-count-${k}`);
        if (el) el.textContent = v;
    });
}

let demosRealtimeSubUnsub = null;

async function ensureInterestedDemosIndex(forceRefresh = false) {
    if (!demosRealtimeSubUnsub) {
        demosRealtimeSubUnsub = subscribeDemosByLeadIndex((idx) => {
            const next = idx.byLeadId || {};
            const sig = (m) => Object.keys(m).map(k => `${k}:${m[k].id}:${m[k].slug || ''}`).sort().join('|');
            const changed = sig(next) !== sig(demosByLeadMap || {});
            demosByLeadMap = next;
            if (currentMainFilter === 'INTERESTED' && window.allLeadsCache) {
                updateInterestedDemoSubtabCounts(window.allLeadsCache);
                applyCurrentSubfilter();
            } else if (changed && window.allLeadsCache) {
                renderLeads(window.currentFilteredLeads || window.allLeadsCache);
            }
        });
    }
    if (demosIndexLoading) return;
    demosIndexLoading = true;
    try {
        const idx = await loadDemosByLeadIndex(forceRefresh);
        const hadAny = Object.keys(demosByLeadMap || {}).length > 0;
        demosByLeadMap = idx.byLeadId || {};
        if (currentMainFilter === 'INTERESTED' && window.allLeadsCache) {
            updateInterestedDemoSubtabCounts(window.allLeadsCache);
            applyCurrentSubfilter();
        } else if (!hadAny && window.allLeadsCache) {
            renderLeads(window.currentFilteredLeads || window.allLeadsCache);
        }
    } catch (e) {
        console.warn('[Leads] Demos index load failed:', e.message);
    } finally {
        demosIndexLoading = false;
    }
}

window.setInterestedDemoSubtab = (subtab) => {
    currentLeadsPage = 1;
    const valid = ['ALL', 'none', 'draft', 'ready', 'sent', 'viewed', 'followup'];
    currentInterestedDemoSubtab = valid.includes(subtab) ? subtab : 'ALL';
    document.querySelectorAll('.demo-subtab-pill').forEach(p => {
        p.classList.toggle('active', p.dataset.demoSubtab === currentInterestedDemoSubtab);
    });
    applyCurrentSubfilter();
};

window.createDemoForLead = (leadId) => {
    const lead = (masterLeadsCache || []).find(l => l.id === leadId);
    if (!lead) return;
    try {
        sessionStorage.setItem('demoGenPrefill', JSON.stringify({
            leadId: lead.id,
            name: lead.business_name || lead.name || '',
            city: lead.city || '',
            email: lead.email || '',
            phone: lead.phone || lead.phone_number || '',
            website: lead.website || ''
        }));
    } catch (_) {}
    window.location.hash = '#demos';
};

function formatLeadDemoBadge(lead, opts = {}) {
    const { demo, stage } = getLeadDemoInfo(lead);
    const parts = [];
    if (opts.seller) {
        // the demo itself is shown in the "Démo web" column
    } else if (demo) {
        const meta = getDemoStageMeta(stage);
        const views = getDemoViewsTotal(demo);
        const extra = views > 0 ? ` · 👀 ${views}×` : '';
        parts.push(`<a href="#demos?id=${encodeURIComponent(demo.id)}" onclick="event.stopPropagation()" style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:0.7rem;font-weight:700;text-decoration:none;background:${meta.bg};color:${meta.color};border:1px solid ${meta.border};" title="Ouvrir la démo liée dans Web Demos"><span class="material-icons" style="font-size:12px;">${meta.icon}</span>Démo : ${meta.fr}${extra}</a>`);
    } else if (currentMainFilter === 'INTERESTED') {
        parts.push(`<button type="button" onclick="event.stopPropagation(); window.createDemoForLead('${lead.id}')" style="display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:999px;font-size:0.7rem;font-weight:600;background:rgba(223,165,58,0.1);color:var(--gold);border:1px dashed rgba(223,165,58,0.4);cursor:pointer;" title="Créer une démo IA pour ce prospect">+ Démo IA</button>`);
    }

    if (lead.assignedSellerId && lead.assignedSellerName) {
        const stLabels = { TO_CALL: 'À appeler', NO_ANSWER: 'Sans rép.', CALLBACK: 'À rappeler', BOOKED: 'RDV fixé', NOT_INTERESTED: 'Refus' };
        const stTxt = stLabels[lead.sellerCallStatus] || 'Attribué';
        parts.push(`<button type="button" onclick="event.stopPropagation(); window.openAssignSellerModal('${lead.id}')" style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:0.7rem;font-weight:700;background:rgba(167,139,250,0.14);color:#C4B5FD;border:1px solid rgba(167,139,250,0.38);cursor:pointer;" title="Réattribuer ou renvoyer le SMS au vendeur externe"><span class="material-icons" style="font-size:12px;">support_agent</span>${escapeHtml(lead.assignedSellerName)} · ${stTxt}</button>`);
    } else if (currentMainFilter === 'INTERESTED') {
        parts.push(`<button type="button" onclick="event.stopPropagation(); window.openAssignSellerModal('${lead.id}')" style="display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:999px;font-size:0.7rem;font-weight:600;background:rgba(167,139,250,0.08);color:#C4B5FD;border:1px dashed rgba(167,139,250,0.38);cursor:pointer;" title="Attribuer ce prospect à un vendeur externe et lui envoyer un SMS">+ Vendeur</button>`);
    }
    return parts.join(' ');
}

window.openAssignSellerModal = async (leadId) => {
    const lead = (masterLeadsCache || []).find(l => l.id === leadId);
    if (!lead) return;
    const { demo } = getLeadDemoInfo(lead);
    const demoUrl = demo ? (demo.slug ? `https://solutionsquasar.ca/d/${demo.slug}` : `https://solutionsquasar.ca/demo/index.html?id=${demo.id}`) : '';
    const erpLink = `https://solutionsquasar.ca/erp/#seller?lead=${encodeURIComponent(lead.id)}`;
    const defaultSms = [
        `Quasar - Nouveau prospect a appeler: ${lead.business_name || lead.name || 'Prospect'}${lead.city ? ` (${lead.city})` : ''}`,
        lead.phone ? `Tel: ${lead.phone}` : null,
        demoUrl ? `Demo: ${demoUrl}` : null,
        `Script: "Salut, je vous ai envoye une demo web, l'avez-vous recue ?"`,
        `Fiche ERP: ${erpLink}`
    ].filter(Boolean).join('\n');

    const bg = document.createElement('div');
    bg.className = 'modal-overlay';
    bg.style.cssText = 'position:fixed;inset:0;background:rgba(5,7,11,.8);backdrop-filter:blur(6px);z-index:2400;display:flex;align-items:center;justify-content:center;padding:14px;';
    bg.innerHTML = `<div class="card" style="width:520px;max-width:96vw;background:#13171F;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div>
                <h3 style="margin:0;font-size:1.05rem;color:var(--gold);">Attribuer à un vendeur externe</h3>
                <div class="text-xs text-muted">${escapeHtml(lead.business_name || '')} ${lead.city ? '· ' + escapeHtml(lead.city) : ''}</div>
            </div>
            <button type="button" class="icon-btn" data-close><span class="material-icons">close</span></button>
        </div>
        <div class="form-group">
            <label class="form-label">Vendeur externe</label>
            <select id="assign-seller-select" class="form-input" style="background:#0C0F15;color:#fff;"><option value="">Chargement des vendeurs…</option></select>
        </div>
        <div class="form-group" style="margin-top:10px;">
            <label style="display:flex;align-items:center;gap:8px;font-size:.82rem;color:#E2E8F0;cursor:pointer;">
                <input type="checkbox" id="assign-seller-sms" checked>
                <span>Envoyer le SMS récapitulatif sur son cellulaire</span>
            </label>
        </div>
        <div class="form-group" style="margin-top:8px;">
            <label class="form-label">Texte du SMS envoyé au vendeur</label>
            <textarea id="assign-seller-msg" class="form-input" rows="5" style="font-size:.8rem;background:#0C0F15;color:#E2E8F0;">${escapeHtml(defaultSms)}</textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
            <button type="button" class="btn btn-secondary" data-close>Annuler</button>
            <button type="button" class="btn btn-primary" id="assign-seller-submit">Attribuer &amp; Envoyer SMS</button>
        </div>
    </div>`;

    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    document.body.appendChild(bg);

    const sel = bg.querySelector('#assign-seller-select');
    const submitBtn = bg.querySelector('#assign-seller-submit');
    try {
        const token = await (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(localStorage.getItem('authToken')));
        const r = await fetch(`${API_BASE}/api/seller/admin/sellers`, { headers: { Authorization: `Bearer ${token}` } });
        const d = await r.json();
        const sellers = (d.sellers || []).filter(s => s.sellerActive !== false);
        if (!sellers.length) {
            sel.innerHTML = `<option value="">Aucun vendeur externe — créez-en un dans Équipe (#team)</option>`;
            submitBtn.disabled = true;
        } else {
            sel.innerHTML = sellers.map(s => `<option value="${s.id}" ${s.id === lead.assignedSellerId ? 'selected' : ''}>${escapeHtml(s.name)} · ${escapeHtml(s.role || 'Vendeur')} (${escapeHtml(s.phone || 'Sans cell')})</option>`).join('');
        }
    } catch (e) {
        sel.innerHTML = `<option value="">Erreur : ${escapeHtml(e.message)}</option>`;
        submitBtn.disabled = true;
    }

    submitBtn.onclick = async () => {
        const sellerId = sel.value;
        if (!sellerId) return;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Envoi en cours…';
        try {
            const token = await (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(localStorage.getItem('authToken')));
            const sendSms = bg.querySelector('#assign-seller-sms').checked;
            const customSmsText = bg.querySelector('#assign-seller-msg').value.trim();
            const r = await fetch(`${API_BASE}/api/seller/admin/assign`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ leadId, sellerId, sendSms, customSmsText })
            });
            const res = await r.json();
            if (!res.success) throw new Error(res.error || 'Échec attribution');
            lead.assignedSellerId = sellerId;
            lead.assignedSellerName = res.assignedSellerName;
            lead.sellerCallStatus = lead.sellerCallStatus || 'TO_CALL';
            const detailSellerBtn = document.querySelector('#lead-detail-seller-btn span:last-child');
            if (detailSellerBtn) detailSellerBtn.textContent = res.assignedSellerName;
            bg.remove();
            renderLeads(window.currentFilteredLeads || window.allLeadsCache);
            window.showToast?.(res.smsSent ? `✓ Attribué à ${res.assignedSellerName} + SMS envoyé !` : `✓ Attribué à ${res.assignedSellerName}${res.smsError ? ` (SMS non envoyé : ${res.smsError})` : ''}`, 'success');
        } catch (err) {
            window.showToast?.(`Erreur : ${err.message}`, 'error');
            submitBtn.disabled = false;
            submitBtn.textContent = 'Attribuer & Envoyer SMS';
        }
    };
};

function applyCurrentSubfilter() {
    if (!window.allLeadsCache) return;
    let list = [...window.allLeadsCache];

    const hasSubfilterSupport = (currentMainFilter === 'APPROVED' || currentMainFilter === 'AUDITED' || currentMainFilter === 'ALL');

    if (hasSubfilterSupport) {
        if (currentSubfilter === 'MOBILE') {
            list = list.filter(l => l.phone_type === 'mobile' && l.sms_eligible !== false);
        } else if (currentSubfilter === 'LANDLINE') {
            list = list.filter(l => l.phone_type === 'landline' || l.sms_eligible === false);
        } else if (currentSubfilter === 'UNKNOWN') {
            list = list.filter(l => (!l.phone_type || l.phone_type === 'unknown') && Boolean(l.phone || l.phone_number));
        }
    }

    if (currentMainFilter === 'INTERESTED' && currentInterestedDemoSubtab !== 'ALL') {
        list = list.filter(l => getLeadDemoInfo(l).stage === currentInterestedDemoSubtab);
    }

    // Keep the search typed in the box: real-time updates of the list come through here too
    list = searchLeads(list);

    window.currentFilteredLeads = list;
    renderLeads(list);
}

const LEAD_SEARCH_OPTIONS = {
    keys: [
        { name: 'business_name', weight: 3 },
        { name: 'name', weight: 2.5 },
        { name: 'dm_name', weight: 1.5 },
        { name: 'city', weight: 1.5 },
        { name: 'phone', weight: 1.5 },
        { name: 'phone_number', weight: 1.5 },
        { name: 'email', weight: 1.2 },
        { name: 'state', weight: 1 },
        { name: 'category', weight: 1 },
        { name: 'website', weight: 0.8 },
        { name: 'discovered_query', weight: 0.5 }
    ],
    threshold: 0.22,
    ignoreLocation: true,
    minMatchCharLength: 2
};

const normSearchText = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function indexLeadForSearch(l) {
    if (!l) return l;
    l._searchTitle = normSearchText(`${l.business_name || ''} ${l.name || ''}`);
    l._searchFull = normSearchText(`${l.business_name || ''} ${l.name || ''} ${l.dm_name || ''} ${l.city || ''} ${l.state || ''} ${l.category || ''} ${l.email || ''} ${l.website || ''} ${l.discovered_query || ''} ${l.phone || ''} ${l.phone_number || ''}`);
    l._searchDigits = String(l.phone || l.phone_number || '').replace(/\D/g, '');
    l._sortTs = l.created_at ? (Date.parse(l.created_at) || 0) : 0;
    return l;
}

function matchLeadsQuery(list, q) {
    const qNorm = normSearchText(q);
    const tokens = qNorm.split(/\s+/).filter(Boolean);
    const qDigits = q.replace(/\D/g, '');
    const exactPrimary = [];
    const exactSecondary = [];
    for (const l of list) {
        const titleHay = l._searchTitle !== undefined ? l._searchTitle : normSearchText(`${l.business_name || ''} ${l.name || ''}`);
        const fullHay = l._searchFull !== undefined ? l._searchFull : normSearchText(`${l.business_name || ''} ${l.name || ''} ${l.dm_name || ''} ${l.city || ''} ${l.state || ''} ${l.category || ''} ${l.email || ''} ${l.website || ''} ${l.discovered_query || ''} ${l.phone || ''} ${l.phone_number || ''}`);
        const phoneDigits = l._searchDigits !== undefined ? l._searchDigits : String(l.phone || l.phone_number || '').replace(/\D/g, '');
        const tokenMatch = tokens.every(t => fullHay.includes(t));
        const phoneMatch = qDigits.length >= 4 && phoneDigits.includes(qDigits);
        if (tokenMatch || phoneMatch) {
            if (tokens.every(t => titleHay.includes(t))) exactPrimary.push(l);
            else exactSecondary.push(l);
        }
    }
    if (exactPrimary.length || exactSecondary.length) {
        return [...exactPrimary, ...exactSecondary];
    }
    if (typeof Fuse === 'function') {
        return new Fuse(list, LEAD_SEARCH_OPTIONS).search(q).map(r => r.item);
    }
    return [];
}

/** Leads of `list` matching the text in the search box (all of them when the box is empty). */
function searchLeads(list) {
    const input = document.getElementById('lead-search-input');
    const clearBtn = document.getElementById('lead-search-clear');
    const q = (input?.value || '').trim();
    if (clearBtn) clearBtn.style.display = q ? 'block' : 'none';
    if (!q) return list;
    return matchLeadsQuery(list, q);
}

window.renderLeadSearchSuggestions = () => {
    const box = document.getElementById('lead-search-suggestions');
    const input = document.getElementById('lead-search-input');
    if (!box || !input) return;
    const q = input.value.trim();
    if (!q) { box.style.display = 'none'; box.innerHTML = ''; return; }

    const inTab = matchLeadsQuery(window.allLeadsCache || [], q);
    let matches = inTab;
    let fromAllTabs = false;
    if (!matches.length && currentMainFilter !== 'ALL' && Array.isArray(window.masterLeadsCache)) {
        matches = matchLeadsQuery(window.masterLeadsCache, q);
        fromAllTabs = matches.length > 0;
    }

    if (!matches.length) {
        box.innerHTML = `<div style="padding:10px 12px; font-size:0.8rem; color:#94A3B8;">Aucun prospect trouvé pour « <strong style="color:#F8FAFC;">${escapeHtml(q)}</strong> »</div>`;
        box.style.display = 'block';
        return;
    }

    const header = fromAllTabs
        ? `<div style="padding:5px 8px 6px; font-size:0.71rem; color:#F59E0B; border-bottom:1px solid rgba(255,255,255,0.07); margin-bottom:4px;">0 dans cet onglet · <strong>${matches.length}</strong> trouvé${matches.length > 1 ? 's' : ''} dans tous les leads :</div>`
        : `<div style="padding:4px 8px 6px; font-size:0.71rem; color:#94A3B8; border-bottom:1px solid rgba(255,255,255,0.07); margin-bottom:4px;"><strong>${matches.length}</strong> résultat${matches.length > 1 ? 's' : ''} · cliquer pour ouvrir</div>`;

    const escRe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hlRe = new RegExp(`(${escRe})`, 'ig');
    const hl = (s) => escapeHtml(s || '').replace(hlRe, '<mark style="background:rgba(223,165,58,0.28); color:#FDE68A; border-radius:3px; padding:0 2px;">$1</mark>');

    box.innerHTML = header + matches.slice(0, 8).map(l => {
        const cfg = getStatusConfig(l);
        const loc = [l.city, l.state].filter(Boolean).join(', ');
        const ph = l.phone || l.phone_number || '';
        return `<div onmousedown="event.preventDefault(); window.pickLeadSuggestion('${l.id}')" style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-radius:7px; cursor:pointer; transition:background .12s;" onmouseover="this.style.background='rgba(255,255,255,0.06)'" onmouseout="this.style.background='transparent'">
            <div style="min-width:0;">
                <div style="font-size:0.83rem; font-weight:600; color:#F8FAFC; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${hl(l.business_name || l.name || 'Sans nom')}</div>
                <div style="font-size:0.72rem; color:#94A3B8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${loc ? hl(loc) : ''}${loc && ph ? ' · ' : ''}${ph ? hl(ph) : ''}</div>
            </div>
            <span class="lead-status-pill ${cfg.className}" style="flex-shrink:0; font-size:0.68rem;">${cfg.label}</span>
        </div>`;
    }).join('');
    box.style.display = 'block';
};

window.pickLeadSuggestion = (leadId) => {
    const box = document.getElementById('lead-search-suggestions');
    if (box) box.style.display = 'none';
    if (typeof window.openLeadDetail === 'function') window.openLeadDetail(leadId);
};

if (!window._leadSearchOutsideBound) {
    window._leadSearchOutsideBound = true;
    document.addEventListener('click', (e) => {
        const wrap = document.querySelector('.leads-search-wrap');
        const box = document.getElementById('lead-search-suggestions');
        if (box && wrap && !wrap.contains(e.target)) box.style.display = 'none';
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            const box = document.getElementById('lead-search-suggestions');
            if (box) box.style.display = 'none';
        }
    });
}

window.clearLeadSearch = () => {
    const input = document.getElementById('lead-search-input');
    const box = document.getElementById('lead-search-suggestions');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (box) { box.style.display = 'none'; box.innerHTML = ''; }
    window.handleLeadSearch('');
};

function updateSubfilterCounts(leads) {
    const list = leads || [];
    const countAll = list.length;
    const countMobile = list.filter(l => l.phone_type === 'mobile' && l.sms_eligible !== false).length;
    const countLandline = list.filter(l => l.phone_type === 'landline' || l.sms_eligible === false).length;
    const countUnknown = list.filter(l => (!l.phone_type || l.phone_type === 'unknown') && Boolean(l.phone || l.phone_number)).length;

    const elAll = document.getElementById('subfilter-count-all');
    const elMobile = document.getElementById('subfilter-count-mobile');
    const elLandline = document.getElementById('subfilter-count-landline');
    const elUnknown = document.getElementById('subfilter-count-unknown');

    if (elAll) elAll.textContent = countAll;
    if (elMobile) elMobile.textContent = countMobile;
    if (elLandline) elLandline.textContent = countLandline;
    if (elUnknown) elUnknown.textContent = countUnknown;
}

// Master Switch: Load, Update UI, Toggle & Sequence Heartbeat
window.isMasterAutoSmsEnabled = true;
window.isMasterDryRun = false;
let smsHeartbeatInterval = null;
let isRunningSmsHeartbeat = false;

// Leads with no sequence open to their country: not retried automatically until the page is reloaded
const noSequenceLeads = new Set();

window.enrollLeadSequenceFromRow = async (leadId, silent = false) => {
    if (!leadId) return false;
    const lead = (masterLeadsCache || []).find(l => l.id === leadId) || (window.allLeadsCache || []).find(l => l.id === leadId);
    if (!lead) return false;

    try {
        // Heal legacy CASL REVIEW status on public GMB/directory leads without anti-solicitation restriction
        if (lead.casl && lead.casl.status === 'REVIEW' && lead.casl.no_solicitation_restriction_found !== true) {
            const updatedCasl = {
                ...lead.casl,
                status: 'ELIGIBLE',
                notes: 'Numéro d\'affaires publié publiquement sur sa fiche Google Business officielle sans restriction de sollicitation. Conforme LCAP art. 10(9)(b).'
            };
            await updateDoc(doc(db, "leads", leadId), { casl: updatedCasl });
            syncLeadInAllCaches(leadId, { casl: updatedCasl });
        }

        const validSeqCats = ['missing_gmb_website', 'directory_only', 'no_website', 'outdated_website', 'modern_no_ai', 'social_only'];
        const rawCat = String(lead.leadCategory || lead.auditProfile || lead.sequenceCategory || '').toLowerCase().trim();
        const hasWeb = Boolean(lead.website && String(lead.website).trim() !== '');
        let cat = validSeqCats.includes(rawCat)
            ? rawCat
            : (lead.has_directory_only ? 'directory_only' : (hasWeb ? 'modern_no_ai' : 'no_website'));
        if (!hasWeb && (cat === 'modern_no_ai' || cat === 'outdated_website')) cat = 'no_website';
        if (hasWeb && !lead.has_directory_only && cat === 'no_website') cat = 'modern_no_ai';
        const sequenceId = `seq_${cat}`;
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');

        const resp = await fetch(`${API_BASE}/api/sequences/trigger`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ leadId, sequenceId })
        });
        const resData = await resp.json();
        if (resData && resData.success) {
            syncLeadInAllCaches(leadId, {
                activeSequenceId: resData.sequenceId || sequenceId,
                sequenceName: resData.sequenceName || sequenceId,
                sequenceInstanceId: resData.instanceId,
                sequenceStatus: 'ACTIVE',
                smsSequenceStep: 0,
                nextStepDue: resData.firstStepDue,
                nextStepNumber: 1
            });
            if (!silent && window.showToast) {
                window.showToast(`Séquence SMS programmée pour ${lead.business_name || 'ce prospect'} !`, 'success');
            }
            renderLeads(window.currentFilteredLeads || window.allLeadsCache);
            return true;
        }
        if (resData?.blockedCountry) noSequenceLeads.add(leadId);
        if (!silent && window.showToast) {
            window.showToast(resData?.reason || resData?.error || "Impossible de programmer la séquence", "warning");
        }
    } catch (err) {
        console.warn("[Enroll Sequence Error]:", err.message);
        if (!silent && window.showToast) {
            window.showToast("Erreur lors de la programmation de la séquence", "error");
        }
    }
    return false;
};

window.runSmsSequenceHeartbeat = async (manualNotify = false) => {
    if (isRunningSmsHeartbeat) return;
    if (window.isMasterAutoSmsEnabled === false && !manualNotify) return;
    isRunningSmsHeartbeat = true;

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        if (!token) return;

        // 1. Trigger server-side due sequence processor & auto-enroller
        try {
            const resp = await fetch(`${API_BASE}/api/sequences/process-due`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });
            if (resp.ok) {
                const data = await resp.json();
                if (manualNotify && window.showToast) {
                    window.showToast(`Synchronisation SMS terminée (${data.processedCount || 0} envoyé(s), ${data.enrolledCount || 0} programmé(s))`, 'success');
                }
            }
        } catch (_) { }

        // 2. Client-side safety net: auto-enroll up to 4 APPROVED mobile leads missing a sequence
        if (window.isMasterAutoSmsEnabled !== false && Array.isArray(masterLeadsCache)) {
            const unsequenced = masterLeadsCache.filter(l => {
                const st = String(l.status || '').toUpperCase().trim();
                return st === 'APPROVED' &&
                    !noSequenceLeads.has(l.id) &&
                    l.phone_type === 'mobile' &&
                    l.sms_eligible !== false &&
                    !l.sequenceStatus &&
                    !l.sequenceInstanceId &&
                    !l.isFranchise &&
                    l.category !== 'franchise' &&
                    l.leadCategory !== 'franchise' &&
                    !l.smsOptOut &&
                    !l.doNotContact &&
                    l.casl?.status !== 'INELIGIBLE' &&
                    Boolean(l.phone || l.phone_number);
            }).slice(0, 4);

            for (const item of unsequenced) {
                await window.enrollLeadSequenceFromRow(item.id, true);
            }
        }
    } finally {
        isRunningSmsHeartbeat = false;
    }
};

// Forces one send cycle now (same work as the 2-minute cron: enrolls approved leads, sends due steps,
// follow-ups). Steps whose time has not come yet stay scheduled; legal hours and the global pause still apply.
let isForcingSmsCycle = false;
window.forceSmsSequenceCycle = async (leadId = null, btn = null) => {
    if (isForcingSmsCycle) return;
    isForcingSmsCycle = true;
    const label = btn?.querySelector('[data-label]');
    const prevText = label?.textContent;
    if (btn) btn.disabled = true;
    if (label) label.textContent = 'Cycle en cours…';
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences/process-due`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data.success === false) throw new Error(data.error || `HTTP ${resp.status}`);
        if (data.skipped) {
            window.showToast?.('Un cycle d\'envoi est déjà en cours. Réessayez dans une minute.', 'warning');
        } else {
            const parts = [`${data.processedCount || 0} étape(s) envoyée(s)`, `${data.enrolledCount || 0} séquence(s) programmée(s)`];
            if (data.rescheduledCount) parts.push(`${data.rescheduledCount} reportée(s) au prochain créneau légal`);
            const paused = data.paused ? ' · Envoi auto en pause : seules les séquences de test partent.' : '';
            window.showToast?.(`Cycle d'envoi terminé : ${parts.join(', ')}.${paused}`, data.paused ? 'warning' : 'success');
        }
        if (leadId && document.getElementById('lead-sequence-timeline-container')) {
            const lead = (Array.isArray(masterLeadsCache) && masterLeadsCache.find(l => l.id === leadId)) || null;
            window.loadLeadSequenceTimeline(leadId, lead);
        }
    } catch (err) {
        window.showToast?.(`Cycle d'envoi impossible : ${err.message}`, 'error');
    } finally {
        isForcingSmsCycle = false;
        if (btn && btn.isConnected) btn.disabled = false;
        if (label && label.isConnected) label.textContent = prevText;
    }
};

window.loadMasterAutoSmsStatus = async () => {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sms/auto-send-status`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        const isEnabled = data.success ? data.autoSendEnabled : true;
        window.isMasterAutoSmsEnabled = isEnabled;
        window.isMasterDryRun = data.success ? (data.dryRun === true) : false;
        window.updateMasterAutoSmsUI(isEnabled);

        if (isEnabled) {
            window.runSmsSequenceHeartbeat(false);
        }
        if (smsHeartbeatInterval) clearInterval(smsHeartbeatInterval);
        smsHeartbeatInterval = setInterval(() => {
            if (window.isMasterAutoSmsEnabled !== false) {
                window.runSmsSequenceHeartbeat(false);
            }
        }, 60000);
    } catch (_) {
        window.updateMasterAutoSmsUI(true);
    }
};

window.updateMasterAutoSmsUI = (isEnabled) => {
    const btn = document.getElementById('btn-master-auto-sms');
    const label = document.getElementById('master-auto-sms-label');
    const dot = btn?.querySelector('.status-dot');
    if (!btn) return;

    if (isEnabled) {
        btn.className = 'btn btn-sm auto-sms-toggle-btn active';
        btn.style.borderColor = 'rgba(34,197,94,0.4)';
        btn.style.background = 'rgba(34,197,94,0.12)';
        btn.style.color = '#4ADE80';
        if (label) label.textContent = 'SMS Auto : ACTIF';
        if (dot) {
            dot.style.background = '#22C55E';
            dot.style.boxShadow = '0 0 8px #22C55E';
        }
    } else {
        btn.className = 'btn btn-sm auto-sms-toggle-btn paused';
        btn.style.borderColor = 'rgba(239,68,68,0.4)';
        btn.style.background = 'rgba(239,68,68,0.12)';
        btn.style.color = '#FCA5A5';
        if (label) label.textContent = 'SMS Auto : EN PAUSE';
        if (dot) {
            dot.style.background = '#EF4444';
            dot.style.boxShadow = '0 0 8px #EF4444';
        }
    }
};

window.toggleMasterAutoSms = async () => {
    const nextState = !window.isMasterAutoSmsEnabled;
    window.isMasterAutoSmsEnabled = nextState;
    window.updateMasterAutoSmsUI(nextState);

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sms/toggle-auto-send`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ enabled: nextState })
        });
        const data = await resp.json();
        if (data.success) {
            showToast(data.message || (nextState ? "Envois automatiques de SMS activés." : "Envois automatiques de SMS suspendus."), nextState ? "success" : "warning");
        }
    } catch (e) {
        console.error("Toggle Auto SMS Error:", e);
        showToast("Erreur de synchronisation du Master Switch", "error");
    }
};

// --- Master switch for real prospecting emails (settings.emailLiveEnabled, same as Séquences & IA → Réglages & envois) ---
const emailAuthHeaders = async () => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${await auth.currentUser?.getIdToken() || localStorage.getItem('authToken')}`
});

window.updateMasterEmailUI = (isEnabled, gmailConnected) => {
    const btn = document.getElementById('btn-master-email');
    const label = document.getElementById('master-email-label');
    const dot = btn?.querySelector('.status-dot');
    if (!btn) return;
    const [color, bg, border, text, title] = isEnabled
        ? ['#22C55E', 'rgba(34,197,94,0.12)', 'rgba(34,197,94,0.4)', 'Courriels : ACTIFS', 'Les étapes courriel partent aux prospects. Cliquer pour mettre en pause.']
        : ['#EF4444', 'rgba(239,68,68,0.12)', 'rgba(239,68,68,0.4)', 'Courriels : EN PAUSE', 'Les étapes courriel attendent (rien n\'est envoyé ni perdu). Cliquer pour activer.'];
    btn.style.borderColor = border;
    btn.style.background = bg;
    btn.style.color = isEnabled ? '#4ADE80' : '#FCA5A5';
    btn.title = gmailConnected === false ? 'Gmail de Quasar non connecté : les courriels ne peuvent pas partir.' : title;
    if (label) label.textContent = gmailConnected === false && isEnabled ? 'Courriels : Gmail non connecté' : text;
    if (dot) { dot.style.background = color; dot.style.boxShadow = `0 0 8px ${color}`; }
};

window.loadMasterEmailStatus = async () => {
    try {
        const headers = await emailAuthHeaders();
        const [sResp, gResp] = await Promise.all([
            fetch(`${API_BASE}/api/sequences/settings`, { headers }),
            fetch(`${API_BASE}/api/integrations/gmail/status`, { headers }).catch(() => null)
        ]);
        const sData = await sResp.json();
        const gData = gResp ? await gResp.json().catch(() => ({})) : {};
        window.isMasterEmailEnabled = sData.success ? sData.settings?.emailLiveEnabled === true : false;
        window.isQuasarGmailConnected = gData.connected === true;
        window.updateMasterEmailUI(window.isMasterEmailEnabled, window.isQuasarGmailConnected);
    } catch (_) {
        window.updateMasterEmailUI(false);
    }
};

window.toggleMasterEmail = async () => {
    const nextState = !window.isMasterEmailEnabled;
    if (nextState) {
        if (window.isQuasarGmailConnected !== true) {
            showToast("Connectez d'abord le Gmail de Quasar (Séquences & IA → Réglages & envois → Connecter Gmail).", 'warning');
            return;
        }
        const ok = await window.erpConfirm('Les étapes courriel des séquences partiront aux prospects, dans leur plage légale (lun–ven 9 h 30–18 h) et sous la limite quotidienne. Activer ?', 'Activer les courriels réels');
        if (!ok) return;
    }
    try {
        const headers = await emailAuthHeaders();
        const current = await (await fetch(`${API_BASE}/api/sequences/settings`, { headers })).json();
        if (!current.success) throw new Error(current.error || 'Réglages introuvables');
        const resp = await fetch(`${API_BASE}/api/sequences/settings`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ ...current.settings, emailLiveEnabled: nextState })
        });
        const data = await resp.json();
        if (!data.success) throw new Error(data.error || 'Échec');
        window.isMasterEmailEnabled = data.settings?.emailLiveEnabled === true;
        window.updateMasterEmailUI(window.isMasterEmailEnabled, window.isQuasarGmailConnected);
        showToast(window.isMasterEmailEnabled ? 'Courriels de prospection activés.' : 'Courriels de prospection en pause.', window.isMasterEmailEnabled ? 'success' : 'warning');
    } catch (e) {
        console.error('Toggle email error:', e);
        showToast('Impossible de changer le réglage des courriels : ' + e.message, 'error');
    }
};

// Batch Verify Approved Phones
window.batchVerifyApprovedPhones = async () => {
    if (!window.allLeadsCache) return;
    const unverifiedLeads = window.allLeadsCache.filter(l => (!l.phone_type || l.phone_type === 'unknown') && Boolean(l.phone || l.phone_number));

    if (unverifiedLeads.length === 0) {
        showToast("Tous les leads de cette liste sont déjà qualifiés !", "info");
        return;
    }

    const leadIds = unverifiedLeads.map(l => l.id).slice(0, 15);
    showToast(`Qualification de ${leadIds.length} numéros via Telnyx en cours...`, "info");

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/leads/batch-validate-phones`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ leadIds })
        });
        const data = await resp.json();
        if (data.success && data.results) {
            let mobilesCount = 0;
            let landlinesCount = 0;
            data.results.forEach(res => {
                syncLeadInAllCaches(res.leadId, {
                    phone_type: res.phone_type,
                    carrier_name: res.carrier_name,
                    sms_eligible: res.sms_eligible,
                    recommended_channel: res.recommended_channel,
                    phone_validated_at: res.checked_at
                });
                if (res.phone_type === 'mobile') mobilesCount++;
                else if (res.phone_type === 'landline') landlinesCount++;
            });

            updateSubfilterCounts(window.allLeadsCache);
            applyCurrentSubfilter();
            showToast(`${data.results.length} numéro(s) qualifié(s) : ${mobilesCount} Mobile(s) 📱, ${landlinesCount} Ligne(s) Fixe(s) ☎️`, "success");
        }
    } catch (e) {
        console.error("Batch verify error:", e);
        showToast("Erreur lors de la qualification par lot : " + e.message, "error");
    }
};

// Global state for view mode
let currentViewMode = (() => {
    try {
        return localStorage.getItem('erp_leads_view_mode') || 'list';
    } catch (e) {
        return 'list';
    }
})();

window.setViewMode = (mode) => {
    currentViewMode = mode;
    try {
        localStorage.setItem('erp_leads_view_mode', mode);
    } catch (e) { }

    const btnGrid = document.getElementById('btn-view-grid');
    const btnList = document.getElementById('btn-view-list');
    if (btnGrid) btnGrid.className = `view-toggle-btn ${mode === 'grid' ? 'active' : ''}`;
    if (btnList) btnList.className = `view-toggle-btn ${mode === 'list' ? 'active' : ''}`;

    renderLeads(window.currentFilteredLeads || window.allLeadsCache);
};

window.allLeadsCache = [];
window.currentFilteredLeads = null;

window.handleLeadSearch = () => {
    currentLeadsPage = 1;
    // Same path as the real-time refresh: tab + sub-filter + search text, so an update never drops the search
    applyCurrentSubfilter();
    window.renderLeadSearchSuggestions();
};

window.setLeadsPage = (page) => {
    const list = window.currentFilteredLeads || window.allLeadsCache || [];
    const totalLeads = list.length;
    const totalPages = Math.max(1, Math.ceil(totalLeads / leadsPageSize));
    const targetPage = Math.max(1, Math.min(page, totalPages));

    currentLeadsPage = targetPage;
    updateLeadsUrlParams({ page: targetPage });
    renderLeads(list);

    const mainContent = document.getElementById('main-content');
    if (mainContent) {
        mainContent.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
};

window.setLeadsPageSize = (size) => {
    const parsed = parseInt(size, 10);
    if (![25, 50, 100, 250].includes(parsed)) return;

    leadsPageSize = parsed;
    try {
        localStorage.setItem('erp_leads_page_size', parsed);
    } catch (_) { }

    currentLeadsPage = 1;
    updateLeadsUrlParams({ page: 1 });
    renderLeads(window.currentFilteredLeads || window.allLeadsCache);

    const mainContent = document.getElementById('main-content');
    if (mainContent) {
        mainContent.scrollTo({ top: 0, behavior: 'smooth' });
    }
};

function renderLeadsPagination(totalLeads) {
    if (!totalLeads || totalLeads <= 0) return '';

    const totalPages = Math.max(1, Math.ceil(totalLeads / leadsPageSize));
    if (currentLeadsPage > totalPages) {
        currentLeadsPage = totalPages;
    }
    if (currentLeadsPage < 1) {
        currentLeadsPage = 1;
    }

    const startIndex = (currentLeadsPage - 1) * leadsPageSize;
    const endIndex = Math.min(startIndex + leadsPageSize, totalLeads);
    const displayStart = startIndex + 1;
    const displayEnd = endIndex;

    let pagesHtml = '';
    if (totalPages <= 7) {
        for (let i = 1; i <= totalPages; i++) {
            const isActive = i === currentLeadsPage;
            pagesHtml += `<button type="button" class="leads-pagination-btn ${isActive ? 'active' : ''}" onclick="window.setLeadsPage(${i})" ${isActive ? 'aria-current="page"' : ''}>${i}</button>`;
        }
    } else {
        let pageNums = [];
        if (currentLeadsPage <= 4) {
            pageNums = [1, 2, 3, 4, 5, '...', totalPages];
        } else if (currentLeadsPage >= totalPages - 3) {
            pageNums = [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
        } else {
            pageNums = [1, '...', currentLeadsPage - 1, currentLeadsPage, currentLeadsPage + 1, '...', totalPages];
        }

        pagesHtml = pageNums.map(p => {
            if (p === '...') {
                return `<span class="leads-pagination-ellipsis">…</span>`;
            }
            const isActive = p === currentLeadsPage;
            return `<button type="button" class="leads-pagination-btn ${isActive ? 'active' : ''}" onclick="window.setLeadsPage(${p})" ${isActive ? 'aria-current="page"' : ''}>${p}</button>`;
        }).join('');
    }

    return `
        <div class="leads-pagination-bar">
            <div class="leads-pagination-left">
                <div class="leads-pagination-info">
                    Affichage de <strong>${displayStart}</strong> à <strong>${displayEnd}</strong> sur <strong class="text-gold">${totalLeads}</strong> leads
                </div>
                <div class="leads-pagination-size">
                    <span class="leads-pagination-size-label">Afficher par :</span>
                    <select class="leads-pagination-select" onchange="window.setLeadsPageSize(this.value)" aria-label="Nombre de leads par page">
                        <option value="25" ${leadsPageSize === 25 ? 'selected' : ''}>25</option>
                        <option value="50" ${leadsPageSize === 50 ? 'selected' : ''}>50</option>
                        <option value="100" ${leadsPageSize === 100 ? 'selected' : ''}>100</option>
                        <option value="250" ${leadsPageSize === 250 ? 'selected' : ''}>250</option>
                    </select>
                </div>
            </div>
            <div class="leads-pagination-controls">
                <button type="button" class="leads-pagination-btn nav-btn" onclick="window.setLeadsPage(1)" ${currentLeadsPage === 1 ? 'disabled' : ''} title="Première page" aria-label="Première page">«</button>
                <button type="button" class="leads-pagination-btn nav-btn" onclick="window.setLeadsPage(${currentLeadsPage - 1})" ${currentLeadsPage === 1 ? 'disabled' : ''} title="Page précédente" aria-label="Page précédente">‹</button>
                <div class="leads-pagination-pages">
                    ${pagesHtml}
                </div>
                <button type="button" class="leads-pagination-btn nav-btn" onclick="window.setLeadsPage(${currentLeadsPage + 1})" ${currentLeadsPage === totalPages ? 'disabled' : ''} title="Page suivante" aria-label="Page suivante">›</button>
                <button type="button" class="leads-pagination-btn nav-btn" onclick="window.setLeadsPage(${totalPages})" ${currentLeadsPage === totalPages ? 'disabled' : ''} title="Dernière page" aria-label="Dernière page">»</button>
            </div>
        </div>
    `;
}

function renderLeads(leads) {
    const listContainer = document.getElementById('leads-list-container');
    if (!listContainer) return;

    window.currentFilteredLeads = leads;
    leads = sortLeadsForView(leads);

    if (!leads || leads.length === 0) {
        listContainer.innerHTML = `
            <div style="background:var(--bg-card); border: 1px solid rgba(255,255,255,0.06); border-radius:12px; padding:3.5rem 1.5rem; text-align:center;">
                <div style="color:var(--gold); margin-bottom:0.75rem; display:flex; justify-content:center;">
                    ${SVG_ICONS.target}
                </div>
                <div class="text-h" style="font-size:1.1rem; color:var(--text-main); margin-bottom:0.25rem;">Aucun prospect dans cette vue</div>
                <p class="text-xs text-muted" style="margin-bottom:1.25rem;">Ajustez vos filtres ci-dessus ou lancez le Lead Hunter pour sourcer de nouvelles entreprises.</p>
                <button class="btn btn-primary btn-sm" onclick="window.openSequencesConfigModal('hunter')" style="display:inline-flex; align-items:center; gap:6px;">
                    ${SVG_ICONS.sparkles} Ouvrir le Lead Hunter
                </button>
            </div>
        `;
        return;
    }

    const totalLeads = leads.length;
    const totalPages = Math.max(1, Math.ceil(totalLeads / leadsPageSize));
    if (currentLeadsPage > totalPages) {
        currentLeadsPage = totalPages;
    }
    if (currentLeadsPage < 1) {
        currentLeadsPage = 1;
    }

    const startIndex = (currentLeadsPage - 1) * leadsPageSize;
    const endIndex = Math.min(startIndex + leadsPageSize, totalLeads);
    const pagedLeads = leads.slice(startIndex, endIndex);

    const paginationHtml = renderLeadsPagination(totalLeads);

    // LIST VIEW MODE (Strict CSS Grid alignment across all rows)
    if (currentViewMode === 'list') {
        let rowsHtml = '';
        pagedLeads.forEach((data) => {
            const statusCfg = getStatusConfig(data);
            const regionBadge = formatRegionBadge(data);
            const catBadge = formatCategoryBadge(data);
            const scoreBadge = formatScoreBadge(data);
            const sequenceBadge = formatSequenceBadge(data);
            const phoneBadge = formatPhoneBadge(data);

            const ratingHtml = leadSiteLink(data);

            const safePhone = (data.phone || '').replace(/'/g, "\\'");
            const safeName = (data.business_name || '').replace(/'/g, "\\'");
            const isLandline = data.phone_type === 'landline' || data.sms_eligible === false;
            const hasPhone = Boolean(data.phone && String(data.phone).trim());
            const carrierLabel = (data.carrier_name || data.phone_carrier || 'Ligne Fixe').replace(/'/g, "\\'");
            const hasReplied = data.status === 'REPLIED' || data.status === 'INTERESTED' || data.last_event === 'lead_replied' || (data.sequence_history && Object.values(data.sequence_history).some(h => h.event === 'lead_replied'));

            rowsHtml += `
                <div class="lead-row-clean" data-lead-id="${data.id}" onclick="openLeadDetail('${data.id}')">
                    <!-- Col 1: Entreprise & Profil -->
                    <div class="lead-col-info">
                        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                            <span class="lead-title truncate" title="${escapeHtml(data.business_name)}" style="color:#FFFFFF; font-weight:600; font-size:0.9rem;">${escapeHtml(data.business_name)}</span>
                            <span class="lead-status-pill ${statusCfg.className}">${statusCfg.label}</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; margin-top:3px; flex-wrap:wrap;">
                            ${catBadge}
                            ${leadContactLine(data)}
                            ${formatLeadDemoBadge(data, { seller: true })}
                        </div>
                    </div>

                    <!-- Col 2: Site web du lead -->
                    <div class="lead-col-rating">
                        ${ratingHtml}
                    </div>

                    <!-- Col 3: Lien public de la démo web -->
                    <div class="lead-col-ai">
                        ${leadDemoLink(data)}
                    </div>

                    <!-- Col 4: Actions Rapides -->
                    <div class="lead-col-actions" onclick="event.stopPropagation()">
                        ${!hasPhone ? `
                            <button class="lead-action-btn sms-btn" style="opacity:0.35; cursor:not-allowed;" onclick="window.showToast('Aucun numéro de téléphone enregistré pour ce lead.', 'warning')" title="Aucun numéro disponible">
                                ${SVG_ICONS.sms} <span>SMS</span>
                            </button>
                        ` : hasReplied ? `
                            <button class="lead-action-btn sms-btn has-conversation" onclick="window.navigateToSmsConversation('${data.id}', '${safePhone}', '${safeName}')" title="💬 Conversation SMS en direct (Réponse reçue)" style="background:rgba(33, 186, 69, 0.16); border-color:rgba(33, 186, 69, 0.5); color:#21BA45; font-weight:600; box-shadow:0 0 10px rgba(33,186,69,0.2);">
                                <span class="material-icons" style="font-size:14px; color:#21BA45;">textsms</span> <span>Conversation</span>
                            </button>
                        ` : isLandline ? `
                            <button class="lead-action-btn sms-btn landline-blocked" style="opacity:0.45; cursor:not-allowed; border-color:rgba(239,68,68,0.25);" onclick="window.showToast('☎️ Ligne Fixe détectée (${carrierLabel}) : les SMS ne peuvent être reçus. Privilégiez un appel direct.', 'warning')" title="☎️ Ligne fixe (${carrierLabel}) : SMS indisponible">
                                ${SVG_ICONS.sms} <span style="text-decoration:line-through; opacity:0.75;">SMS</span>
                            </button>
                        ` : `
                            <button class="lead-action-btn sms-btn" onclick="window.openSmsOutreachModal('${data.id}', '${safePhone}', '${safeName}', '${data.preferredLanguage || (window.detectLeadLanguage ? window.detectLeadLanguage(data) : 'en')}')" title="Envoyer un SMS IA via Twilio (+18193002831)">
                                ${SVG_ICONS.sms} <span>SMS</span>
                            </button>
                        `}
                        <button class="lead-action-btn gmail-btn" onclick="window.openGmailPitchModal('${data.id}')" title="Ouvrir un pitch pré-rempli dans Gmail (ou envoi serveur)">
                            ${SVG_ICONS.gmail} <span>Gmail</span>
                        </button>
                        ${isLandline ? `
                            <button class="lead-action-btn phone-btn highlight-landline-call" style="border-color: rgba(223, 165, 58, 0.65); color: var(--gold); background: rgba(223, 165, 58, 0.1);" onclick="window.openLeadCallModal('${data.id}')" title="☎️ Ligne fixe détectée : Privilégier un appel direct">
                                ${SVG_ICONS.phone} <span style="font-weight:600;">Appeler</span>
                            </button>
                        ` : `
                            <button class="lead-action-btn phone-btn" onclick="window.openLeadCallModal('${data.id}')" title="Appeler directement ou transférer vers Cold Call">
                                ${SVG_ICONS.phone} <span>Appel</span>
                            </button>
                        `}
                    </div>
                </div>
            `;
        });

        listContainer.innerHTML = `
            <div class="leads-list-wrapper">
                <div id="leads-grid-wrapper" class="leads-list-clean">
                    <div class="leads-table-header">
                        <div class="lead-col-info">Entreprise & Catégorie</div>
                        <div class="lead-col-rating">Site</div>
                        <div class="lead-col-ai">Démo web</div>
                        <div class="lead-col-actions">Actions</div>
                    </div>
                    ${rowsHtml}
                </div>
            </div>
            ${paginationHtml}
        `;
        return;
    }

    // GRID VIEW MODE
    let html = '';
    pagedLeads.forEach((data) => {
        const statusCfg = getStatusConfig(data);
        const regionBadge = formatRegionBadge(data);
        const catBadge = formatCategoryBadge(data);
        const scoreBadge = formatScoreBadge(data);
        const sequenceBadge = formatSequenceBadge(data);
        const phoneBadge = formatPhoneBadge(data);

        // Rating
        const ratingHtml = leadSiteLink(data);

        // Safe strings for inline handlers
        const safePhone = (data.phone || '').replace(/'/g, "\\'");
        const safeName = (data.business_name || '').replace(/'/g, "\\'");
        const isLandline = data.phone_type === 'landline' || data.sms_eligible === false;
        const hasPhone = Boolean(data.phone && String(data.phone).trim());
        const carrierLabel = (data.carrier_name || data.phone_carrier || 'Ligne Fixe').replace(/'/g, "\\'");
        const hasReplied = data.status === 'REPLIED' || data.status === 'INTERESTED' || data.last_event === 'lead_replied' || (data.sequence_history && Object.values(data.sequence_history).some(h => h.event === 'lead_replied'));

        html += `
            <div class="lead-card-clean" data-lead-id="${data.id}" onclick="openLeadDetail('${data.id}')">
                <!-- Card Header -->
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:8px;">
                    <div style="min-width:0; flex:1;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span class="lead-title truncate" title="${escapeHtml(data.business_name)}">${escapeHtml(data.business_name)}</span>
                            <span class="lead-status-pill ${statusCfg.className}">${statusCfg.label}</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; margin-top:4px; flex-wrap:wrap;">
                            ${regionBadge}
                            ${formatLanguageBadge(data)}
                            ${catBadge}
                            ${phoneBadge}
                            ${formatLeadDemoBadge(data)}
                        </div>
                    </div>
                    <div style="text-align:right; flex-shrink:0;">
                        ${ratingHtml}
                    </div>
                </div>

                <!-- AI Insights & Contact Line -->
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin: 8px 0; padding: 6px 10px; background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.04); border-radius: 7px; font-size:0.75rem;">
                    <div style="display:flex; flex-direction:column; gap:3px;">
                        <div style="display:flex; align-items:center; gap:6px;">
                            ${scoreBadge}
                            ${sequenceBadge}
                        </div>
                        ${formatNextSendBadge(data)}
                    </div>
                    <div class="text-muted truncate" style="max-width:180px; display:flex; align-items:center; gap:4px;" title="${escapeHtml(data.dm_name || 'Dirigeant à qualifier')}">
                        ${data.dm_name ? `${SVG_ICONS.user} <strong style="color:var(--text-main);">${escapeHtml(data.dm_name)}</strong>` : '<span style="opacity:0.55;">Dirigeant à qualifier</span>'}
                    </div>
                </div>

                <!-- 3 Master Actions Footer -->
                <div style="margin-top:auto; padding-top:10px; border-top:1px solid rgba(255,255,255,0.05); display:grid; grid-template-columns: 1fr 1fr 1fr; gap:6px;" onclick="event.stopPropagation()">
                    ${!hasPhone ? `
                        <button class="lead-action-btn sms-btn" style="opacity:0.35; cursor:not-allowed;" onclick="window.showToast('Aucun numéro de téléphone enregistré pour ce lead.', 'warning')" title="Aucun numéro disponible">
                            ${SVG_ICONS.sms} <span>SMS</span>
                        </button>
                    ` : hasReplied ? `
                        <button class="lead-action-btn sms-btn has-conversation" onclick="window.navigateToSmsConversation('${data.id}', '${safePhone}', '${safeName}')" title="💬 Conversation SMS en direct (Réponse reçue)" style="background:rgba(33, 186, 69, 0.16); border-color:rgba(33, 186, 69, 0.5); color:#21BA45; font-weight:600; box-shadow:0 0 10px rgba(33,186,69,0.2);">
                            <span class="material-icons" style="font-size:14px; color:#21BA45;">textsms</span> <span>Conversation</span>
                        </button>
                    ` : isLandline ? `
                        <button class="lead-action-btn sms-btn landline-blocked" style="opacity:0.45; cursor:not-allowed; border-color:rgba(239,68,68,0.25);" onclick="window.showToast('☎️ Ligne Fixe détectée (${carrierLabel}) : les SMS ne peuvent être reçus. Privilégiez un appel direct.', 'warning')" title="☎️ Ligne fixe (${carrierLabel}) : SMS indisponible">
                            ${SVG_ICONS.sms} <span style="text-decoration:line-through; opacity:0.75;">SMS</span>
                        </button>
                    ` : `
                        <button class="lead-action-btn sms-btn" onclick="window.openSmsOutreachModal('${data.id}', '${safePhone}', '${safeName}', '${data.preferredLanguage || (window.detectLeadLanguage ? window.detectLeadLanguage(data) : 'en')}')" title="Envoyer un SMS IA via Twilio (+18193002831)">
                            ${SVG_ICONS.sms} <span>SMS</span>
                        </button>
                    `}
                    <button class="lead-action-btn gmail-btn" onclick="window.openGmailPitchModal('${data.id}')" title="Ouvrir un pitch pré-rempli dans Gmail (ou envoi serveur)">
                        ${SVG_ICONS.gmail} <span>Gmail</span>
                    </button>
                    ${isLandline ? `
                        <button class="lead-action-btn phone-btn highlight-landline-call" style="border-color: rgba(223, 165, 58, 0.65); color: var(--gold); background: rgba(223, 165, 58, 0.1);" onclick="window.openLeadCallModal('${data.id}')" title="☎️ Ligne fixe détectée : Privilégier un appel direct">
                            ${SVG_ICONS.phone} <span style="font-weight:600;">Appeler</span>
                        </button>
                    ` : `
                        <button class="lead-action-btn phone-btn" onclick="window.openLeadCallModal('${data.id}')" title="Appeler directement ou transférer vers Cold Call">
                            ${SVG_ICONS.phone} <span>Appel</span>
                        </button>
                    `}
                </div>
            </div>
        `;
    });

    listContainer.innerHTML = `
        <div id="leads-grid-wrapper" class="leads-grid-clean">
            ${html}
        </div>
        ${paginationHtml}
    `;
}

let masterLeadsCache = null;
window.masterLeadsCache = masterLeadsCache;

// Universal Lead Cache Synchronizer: guarantees data consistency across ALL memory caches & views
function syncLeadInAllCaches(leadId, patch) {
    if (!leadId || !patch) return;
    if (Array.isArray(masterLeadsCache)) {
        const leadM = masterLeadsCache.find(l => l.id === leadId);
        if (leadM) Object.assign(leadM, patch);
    }
    if (Array.isArray(window.masterLeadsCache)) {
        const leadWM = window.masterLeadsCache.find(l => l.id === leadId);
        if (leadWM) Object.assign(leadWM, patch);
    }
    if (Array.isArray(window.allLeadsCache)) {
        const leadA = window.allLeadsCache.find(l => l.id === leadId);
        if (leadA) Object.assign(leadA, patch);
    }
    if (Array.isArray(window.currentFilteredLeads)) {
        const leadF = window.currentFilteredLeads.find(l => l.id === leadId);
        if (leadF) Object.assign(leadF, patch);
    }
}
window.syncLeadInAllCaches = syncLeadInAllCaches;

function updateFilterCounts(leads) {
    const list = leads || masterLeadsCache || [];
    const counts = {
        ALL: list.length,
        NEW: 0,
        AUDITED: 0,
        APPROVED: 0,
        CONTACTED: 0,
        REPLIED: 0,
        INTERESTED: 0,
        COLD_NURTURE: 0,
        MEETING_SCHEDULED: 0,
        CLIENT: 0,
        REJECTED: 0
    };

    list.forEach(l => {
        const status = getLeadCanonicalStatus(l);
        if (status === 'NEW') counts.NEW++;
        else if (status === 'APPROVED') counts.APPROVED++;
        else if (status === 'CONTACTED') counts.CONTACTED++;
        else if (status === 'REPLIED') counts.REPLIED++;
        else if (status === 'INTERESTED') counts.INTERESTED++;
        else if (status === 'COLD_NURTURE') counts.COLD_NURTURE++;
        else if (status === 'MEETING_SCHEDULED') counts.MEETING_SCHEDULED++;
        else if (status === 'CLIENT') counts.CLIENT++;
        else if (isArchivedOrExcludedStatus(status)) counts.REJECTED++;

        if (l.full_audit?.doneId || l.audit_date || l.confidence_score !== undefined || l.leadCategory) {
            counts.AUDITED++;
        }
    });

    Object.entries(counts).forEach(([key, count]) => {
        const el = document.getElementById(`count-filter-${key}`);
        if (el) el.textContent = count;
    });

    const counterEl = document.getElementById('leads-total-counter');
    if (counterEl) {
        counterEl.innerText = `${list.length} ${list.length > 1 ? 'leads' : 'lead'}`;
    }
}

let leadsSnapshotUnsubscribe = null;

export function cleanupLeadsRealtime() {
    if (typeof leadsSnapshotUnsubscribe === 'function') {
        leadsSnapshotUnsubscribe();
        leadsSnapshotUnsubscribe = null;
        console.log("[Leads Module] Real-time Firestore listener successfully detached.");
    }
    if (smsHeartbeatInterval) {
        clearInterval(smsHeartbeatInterval);
        smsHeartbeatInterval = null;
    }
}
window.cleanupLeadsRealtime = cleanupLeadsRealtime;

/** Fills the industry menu from the leads (with counts); the chosen one stays selected. */
function renderIndustryFilter() {
    const sel = document.getElementById('leads-industry-filter');
    if (!sel || !masterLeadsCache) return;
    const list = industriesIn(masterLeadsCache);
    if (currentIndustry !== 'ALL' && !list.some(i => i.key === currentIndustry)) list.unshift({ key: currentIndustry, label: currentIndustry.replace(/^cat:/, ''), count: 0 });
    const html = `<option value="ALL">Toutes les industries (${masterLeadsCache.length})</option>` + list.map(i => `<option value="${escapeHtml(i.key)}">${escapeHtml(i.label)} (${i.count})</option>`).join('');
    if (sel.dataset.sig !== html) { sel.innerHTML = html; sel.dataset.sig = html; }
    sel.value = currentIndustry;
    sel.style.borderColor = currentIndustry === 'ALL' ? 'rgba(255,255,255,0.08)' : 'rgba(223,165,58,0.6)';
    sel.style.color = currentIndustry === 'ALL' ? '' : 'var(--gold)';
}
window.setLeadsIndustry = (key) => {
    currentIndustry = key || 'ALL';
    localStorage.setItem('erp_leads_industry', currentIndustry);
    filterAndRenderActiveLeads(currentMainFilter || 'ALL');
};
window.openLeadsImport = () => openLeadImport({
    L: (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr),
    token: () => auth.currentUser.getIdToken(),
    apiRoot: /(solutionsquasar\.ca|quasar-erp-b26d5\.web\.app)$/.test(location.hostname) ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : ''),
    onDone: (r) => { if (r?.industry) window.setLeadsIndustry(r.industry); }
});

function filterAndRenderActiveLeads(statusFilter) {
    if (!masterLeadsCache) return;
    renderIndustryFilter();
    // The chosen industry first; the tabs, counts and sub-filters below work on its leads
    const masterScoped = industryScoped(masterLeadsCache);
    updateFilterCounts(masterScoped);

    window.allLeadsCache = [];
    if (statusFilter === 'ALL') {
        window.allLeadsCache = [...masterScoped];
    } else if (statusFilter === 'AUDITED') {
        window.allLeadsCache = masterScoped.filter(l => Boolean(l.full_audit?.doneId || l.audit_date || l.confidence_score !== undefined || l.leadCategory));
    } else if (statusFilter === 'REJECTED') {
        window.allLeadsCache = masterScoped.filter(l => isArchivedOrExcludedStatus(l.status));
    } else if (statusFilter === 'INTERESTED') {
        window.allLeadsCache = masterScoped.filter(l => getLeadCanonicalStatus(l) === 'INTERESTED');
    } else if (statusFilter === 'MEETING_SCHEDULED') {
        window.allLeadsCache = masterScoped.filter(l => getLeadCanonicalStatus(l) === 'MEETING_SCHEDULED');
    } else if (statusFilter === 'CONTACTED') {
        window.allLeadsCache = masterScoped.filter(l => getLeadCanonicalStatus(l) === 'CONTACTED');
    } else {
        window.allLeadsCache = masterScoped.filter(l => getLeadCanonicalStatus(l) === statusFilter);
    }

    currentMainFilter = statusFilter;
    const subfiltersBar = document.getElementById('leads-subfilters-bar');
    ensureInterestedDemosIndex(); // the "Démo web" column needs it on every tab
    if (subfiltersBar) {
        if (statusFilter === 'APPROVED' || statusFilter === 'AUDITED' || statusFilter === 'ALL') {
            subfiltersBar.style.display = 'flex';
            updateSubfilterCounts(window.allLeadsCache);
        } else {
            subfiltersBar.style.display = 'none';
        }
    }

    const demoSubtabsBar = document.getElementById('leads-demo-subtabs-bar');
    if (demoSubtabsBar) {
        if (statusFilter === 'INTERESTED') {
            demoSubtabsBar.style.display = 'flex';
            updateInterestedDemoSubtabCounts(window.allLeadsCache);
            ensureInterestedDemosIndex();
        } else {
            demoSubtabsBar.style.display = 'none';
        }
    }

    applyCurrentSubfilter();
}

async function loadLeads(statusFilter = 'ALL', forceRefresh = false) {
    const listContainer = document.getElementById('leads-list-container');
    if (!listContainer) return;

    currentMainFilter = statusFilter;

    // If real-time listener is already running and cache exists, instant in-memory tab switch (keeps active search)
    if (masterLeadsCache && masterLeadsCache.length > 0 && !forceRefresh && leadsSnapshotUnsubscribe) {
        filterAndRenderActiveLeads(statusFilter);
        window.renderLeadSearchSuggestions();
        return;
    }

    cleanupLeadsRealtime();
    listContainer.innerHTML = `<div class="text-center text-muted mt-4">${t('leads_fetching')}</div>`;

    try {
        const q = query(collection(db, "leads"));
        leadsSnapshotUnsubscribe = onSnapshot(q, (querySnapshot) => {
            const modifiedLeadIds = [];
            const isInitial = !masterLeadsCache || masterLeadsCache.length === 0;

            if (isInitial) {
                masterLeadsCache = [];
                querySnapshot.forEach(docSnap => {
                    masterLeadsCache.push(indexLeadForSearch({ ...docSnap.data(), id: docSnap.id }));
                });
            } else {
                // Reactive incremental sync
                querySnapshot.docChanges().forEach(change => {
                    const leadData = indexLeadForSearch({ ...change.doc.data(), id: change.doc.id });
                    const idx = masterLeadsCache.findIndex(l => l.id === change.doc.id);

                    if (change.type === 'added') {
                        if (idx === -1) masterLeadsCache.push(leadData);
                        else masterLeadsCache[idx] = leadData;
                        modifiedLeadIds.push(change.doc.id);
                    } else if (change.type === 'modified') {
                        if (idx !== -1) masterLeadsCache[idx] = leadData;
                        else masterLeadsCache.push(leadData);
                        modifiedLeadIds.push(change.doc.id);
                    } else if (change.type === 'removed') {
                        if (idx !== -1) masterLeadsCache.splice(idx, 1);
                    }
                });
            }

            window.masterLeadsCache = masterLeadsCache;

            // Fast numeric Client-side Sort (Newest First, avoids ~50k Date allocations)
            masterLeadsCache.sort((a, b) => (b._sortTs || 0) - (a._sortTs || 0));

            // Update Counter Badges on every filter button in real-time
            updateFilterCounts(industryScoped(masterLeadsCache));

            // Filter & Render
            filterAndRenderActiveLeads(currentMainFilter);

            // Auto-open lead detail if ID was in URL on initial load
            if (isInitial) {
                const initialParams = getLeadsUrlParams();
                if (initialParams.id) {
                    const leadToOpen = masterLeadsCache.find(l => l.id === initialParams.id);
                    const overlay = document.getElementById('lead-detail-overlay');
                    const isAlreadyOpen = overlay && overlay.querySelector(`[data-lead-detail-id="${initialParams.id}"]`);
                    if (leadToOpen && !isAlreadyOpen) {
                        openLeadDetail(leadToOpen, false);
                    }
                }
            }

            // Visual feedback: glow effect on modified rows
            if (!isInitial && modifiedLeadIds.length > 0) {
                requestAnimationFrame(() => {
                    modifiedLeadIds.forEach(id => {
                        const row = document.querySelector(`[data-lead-id="${id}"]`);
                        if (row) {
                            row.classList.remove('lead-row-updated-glow');
                            void row.offsetWidth; // trigger reflow
                            row.classList.add('lead-row-updated-glow');
                        }
                    });
                });
            }
        }, (err) => {
            console.error('[Leads Module] Firestore real-time error:', err);
            listContainer.innerHTML = `<div class="text-danger" style="text-align:center; padding:2rem;">${t('leads_error_loading')}</div>`;
        });
    } catch (e) {
        console.error('Error attaching leads real-time listener:', e);
        listContainer.innerHTML = `<div class="text-danger" style="text-align:center; padding:2rem;">${t('leads_error_loading')}</div>`;
    }
}

// --- DETAIL VIEW LOGIC ---

window.openLeadDetail = async (data, updateUrl = true) => {
    let lead;
    if (typeof data === 'object' && data !== null) {
        lead = data;
    } else if (typeof data === 'string') {
        const leadId = data;
        if (window.allLeadsCache) {
            lead = window.allLeadsCache.find(l => l.id === leadId);
        }
        if (!lead && masterLeadsCache) {
            lead = masterLeadsCache.find(l => l.id === leadId);
        }
        if (!lead && window.masterLeadsCache) {
            lead = window.masterLeadsCache.find(l => l.id === leadId);
        }
        if (!lead) {
            try {
                lead = JSON.parse(decodeURIComponent(data));
            } catch (e) { }
        }
    }

    // Always merge latest fields from cache if lead is already in memory
    if (lead && lead.id) {
        const cachedLead = (window.allLeadsCache || []).find(l => l.id === lead.id) || (masterLeadsCache || []).find(l => l.id === lead.id);
        if (cachedLead) {
            lead = Object.assign({}, cachedLead, lead);
        }
    }

    if (!lead) return;
    const overlay = document.getElementById('lead-detail-overlay');

    // Website URL or Fallback for Iframe
    // Note: Many sites block iframe (X-Frame-Options). We handle this by showing a message if it fails, or just linking out.
    // For "Preview", we can try to show it.
    // Verify we intend to start the timer (in case user navigated away fast)
    startLoadTimer();

    // Sync URL with lead ID while preserving current filter & subfilter
    if (updateUrl) {
        updateLeadsUrlParams({ id: lead.id }, false);
    }

    const siteUrl = lead.website && lead.website.startsWith('http') ? lead.website : '';

    // Auto-detect Mixed Content (HTTPS dashboard trying to load HTTP site)
    const isMixedContent = window.location.protocol === 'https:' && siteUrl.startsWith('http:');
    let previewSrc = siteUrl;

    // Microlink Helper
    const getMicrolinkUrl = (targetUrl, width, isMobile) => {
        return `https://api.microlink.io/?url=${encodeURIComponent(targetUrl)}&screenshot=true&meta=false&embed=screenshot.url&viewport.width=${width}&viewport.height=800&viewport.isMobile=${isMobile}`;
    };

    if (isMixedContent) {
        // Fallback to screenshot immediately to prevent "white page" block
        // Default to mobile width (375px) AND mobile User Agent
        previewSrc = getMicrolinkUrl(siteUrl, 375, true);
    }
    const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(lead.business_name + ' ' + lead.city)}`;

    // ... (rest of function) ...

    // ...



    const teamOptions = await getTeamDropdownOptions(lead.assigned_agent_id);
    const enriched = lead.enriched_data || {};
    const hasEnrichment = Object.keys(enriched).length > 0;
    const savedSidebarWidth = localStorage.getItem('erp_lead_detail_sidebar_width') || '520px';
    const leadLang = lead.preferredLanguage || (window.detectLeadLanguage ? window.detectLeadLanguage(lead) : 'en');
    const normStatus = getLeadCanonicalStatus(lead);

    overlay.innerHTML = `
        <div class="detail-overlay lead-detail-root" data-lead-detail-id="${lead.id}" style="flex-direction: row; padding:0; height: 100%; max-height: 100vh; overflow: hidden;">
            
            <!-- 1. FULL HEIGHT SIDEBAR (Left) -->
            <div class="detail-sidebar lead-detail-sidebar" id="lead-sidebar" style="width: ${savedSidebarWidth}; min-width: 380px; max-width: 900px; background: var(--bg-card); border-right: 1px solid var(--border); position: relative; height: 100%; max-height: 100vh; overflow: hidden; display: flex; flex-direction: column; z-index: 20;">
                
                <!-- SCROLLABLE BODY (Padding-bottom ensures content is never covered by floating action bar) -->
                <div class="lead-detail-scroll">

                <!-- SECTION 1: IDENTITY -->
                <section class="lead-card">
                    ${leadCardHead('identity', 'Entreprise')}
                    <div class="form-group" style="margin-bottom: 10px;">
                        <label class="form-label">${t('leads_business_name')}</label>
                        <div style="display: flex; gap: 8px; align-items: center;">
                            <input type="text" id="edit-business-name" class="form-input" value="${escapeHtml(lead.business_name)}" style="font-weight: 600; border-color: rgba(223, 165, 58, 0.2); padding: 8px 12px; font-size: 1rem; flex: 1;">
                            <button id="lead-google-search" class="btn btn-sm" onclick="window.open('https://www.google.com/search?q=${encodeURIComponent(lead.business_name + ' ' + (lead.city || ''))}+contact+phone+email', '_blank')" 
                                    style="padding: 8px; min-width: 40px; display: flex; align-items: center; justify-content: center; background: rgba(223,165,58,0.1); border-color: rgba(223,165,58,0.2);" title="Search Google">
                                <span class="material-icons" style="font-size: 1.2rem; color: var(--gold);">search</span>
                            </button>
                        </div>
                    </div>
                    <div class="lead-card-pair">
                        <div style="flex: 1; min-width: 0;">
                            <div class="text-xs text-muted mb-0.5">${t('leads_source_query')}</div>
                            <div class="text-sm font-bold truncate" title="${escapeHtml(lead.discovered_query || 'N/A')}">
                                <span class="material-icons" style="font-size: 14px; color: var(--gold); margin-right: 4px;">search</span>
                                ${escapeHtml(lead.discovered_query || 'N/A')}
                            </div>
                        </div>
                        <div style="flex: 1;">
                            <div class="text-xs text-muted mb-0.5">${t('leads_result_type')}</div>
                            <div class="text-sm font-bold" style="color: var(--warning);">
                                <span class="material-icons" style="font-size: 14px; margin-right: 4px;">visibility_off</span>
                                ${t('leads_page_2')}
                            </div>
                        </div>
                    </div>
                </section>

                <!-- SECTION 1.1: LINKED DEMO (prospect_chat.js) -->
                <section class="lead-card">
                    ${leadCardHead('demo', 'Démo liée')}
                    <div id="lead-demo-chat"></div>
                </section>

                <!-- SECTION 1.2: HIGH-INTENT SEARCHES (lead_keywords.js renders the card head) -->
                <section class="lead-card" id="lead-keywords"></section>

                <!-- SECTION 1.5: PAIN POINTS (EDITABLE) -->
                <section class="lead-card">
                    ${leadCardHead('pain', t('leads_pain_points'))}
                    <div id="sidebar-pain-selector" style="display:flex; flex-wrap:wrap; gap:5px;">
                        ${['NO_WEBSITE', 'BAD_DESIGN', 'BAD_SEO', 'SLOW_SPEED', 'OTHER'].map(p => {
        const isDir = lead.leadCategory === 'directory_only' || lead.has_directory_only;
        const isSelected = lead.pain_signals && (lead.pain_signals.includes(p) || (p === 'NO_WEBSITE' && isDir)) ? 'selected' : '';
        const label = p.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, l => l.toUpperCase()).replace('Seo', 'SEO');
        return `<div class="pain-chip ${isSelected}" onclick="togglePain(this, '${p}')" data-value="${p}" style="font-size: 0.75rem; padding: 4px 10px;">${label}</div>`;
    }).join('')}
                    </div>
                </section>

                <!-- SECTION 2: CONTACT INTELLIGENCE -->
                <section class="lead-card">
                    ${leadCardHead('contact', 'Coordonnées')}
                    <div class="form-group" style="margin-bottom: 8px;">
                        <div style="display:flex; align-items:center; gap:8px; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border);">
                            <span class="material-icons text-muted" style="font-size:1rem;">location_on</span>
                            <input type="text" id="edit-address" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.9rem;" value="${escapeHtml(lead.address || '')}" placeholder="${t('leads_company_address')}">
                        </div>
                    </div>

                    <div class="form-group" style="margin-bottom: 8px;">
                        <div style="display:flex; align-items:center; gap:8px; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border);">
                            <span class="material-icons text-muted" style="font-size:1rem;">language</span>
                            <input type="text" id="edit-website" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.9rem;" value="${escapeHtml(lead.website || '')}" placeholder="${t('leads_official_website')}">
                        </div>
                    </div>

                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
                        <div style="display:flex; align-items:center; gap:8px; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border);">
                            <span class="material-icons text-muted" style="font-size:1rem;">location_city</span>
                            <input type="text" id="edit-city" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.85rem;" value="${escapeHtml(lead.city || '')}" placeholder="${t('leads_city')}">
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border);">
                            <span class="material-icons text-muted" style="font-size:1rem;">map</span>
                            <input type="text" id="edit-state" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.85rem;" value="${escapeHtml(lead.state || '')}" placeholder="${t('leads_state_prov')}">
                        </div>
                    </div>

                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                        <div style="display:flex; align-items:center; gap:6px; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border);">
                            <span class="material-icons text-muted" style="font-size:1rem;">phone</span>
                            <input type="text" id="edit-phone" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.85rem; flex:1; min-width:0;" value="${escapeHtml(lead.phone || '')}" placeholder="${t('leads_phone')}">
                            ${lead.phone ? `
                                <div id="lead-phone-badge-slot" style="flex-shrink:0;">
                                    ${lead.phone_type === 'mobile'
                ? `<span class="badge" style="background:rgba(34,197,94,0.15); color:#4ADE80; font-size:0.68rem; padding:2px 6px; border-radius:4px; font-weight:600;" title="${escapeHtml(lead.carrier_name || 'Opérateur Mobile')}">📱 Mobile</span>`
                : (lead.phone_type === 'landline'
                    ? `<span class="badge" style="background:rgba(148,163,184,0.15); color:#94A3B8; font-size:0.68rem; padding:2px 6px; border-radius:4px; font-weight:600;" title="${escapeHtml(lead.carrier_name || 'Ligne Fixe')}">☎️ Fixe</span>`
                    : `<button type="button" class="btn btn-xs" onclick="window.verifyLeadPhone('${lead.id}')" style="background:rgba(223,165,58,0.12); color:var(--gold); border:1px solid rgba(223,165,58,0.3); font-size:0.68rem; padding:2px 6px; border-radius:4px; font-weight:600;" title="Qualifier la ligne avec Telnyx Lookup (Mobile vs Fixe)">Vérifier</button>`
                )
            }
                                </div>
                            ` : ''}
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border);">
                            <span class="material-icons text-muted" style="font-size:1rem;">email</span>
                            <input type="text" id="edit-email" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.85rem;" value="${escapeHtml(lead.email || '')}" placeholder="${t('leads_public_email')}">
                        </div>
                    </div>

                    <!-- PREFERRED LANGUAGE SELECTOR & INDICATOR -->
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px;">
                        <div style="display:flex; align-items:center; gap:8px; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border);">
                            <span class="material-icons text-muted" style="font-size:1rem;">translate</span>
                            <select id="edit-preferred-language" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.85rem; color:var(--text-main); cursor:pointer; width:100%;" onchange="window.handleLeadLanguageChange(this.value, '${lead.id}')">
                                <option value="fr" ${leadLang === 'fr' ? 'selected' : ''}>🇫🇷 Français</option>
                                <option value="en" ${leadLang === 'en' ? 'selected' : ''}>🇺🇸 English</option>
                            </select>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; background: rgba(223,165,58,0.06); border: 1px solid rgba(223,165,58,0.2); padding: 4px 10px; border-radius: 6px; font-size:0.75rem; color:#E2E8F0;">
                            <span class="material-icons text-gold" style="font-size:14px;">sms</span>
                            <span id="lead-language-status-text" style="font-weight:600;">SMS : ${leadLang === 'fr' ? '🇫🇷 Français' : '🇺🇸 English'}</span>
                        </div>
                    </div>

                    <div class="lead-card-divider"></div>
                    ${lead.website ? `
                    <div>
                        <button type="button" class="btn btn-xs ${(!lead.phone || !lead.email) ? 'btn-outline-gold' : 'btn-secondary'}" onclick="window.enrichLeadContactsFromWebsite('${lead.id}')" style="display:flex; align-items:center; justify-content:center; gap:6px; width:100%; padding:5px 10px; font-weight:700; font-size:0.78rem;" title="Scrape le site web pour extraire automatiquement le téléphone et l'email">
                            <span class="material-icons" style="font-size:14px;">travel_explore</span> ${(!lead.phone || !lead.email) ? 'Scanner Contacts Web (Tél & Email)' : 'Re-scanner Coordonnées Web'}
                        </button>
                    </div>
                    ` : ''}
                    <div style="margin-top: 6px;">
                        <button type="button" id="btn-find-email-${lead.id}" class="btn btn-xs ${!lead.email ? 'btn-outline-gold' : 'btn-secondary'}" onclick="window.findLeadPublicEmail('${lead.id}')" style="display:flex; align-items:center; justify-content:center; gap:6px; width:100%; padding:5px 10px; font-weight:700; font-size:0.78rem;" title="Cherche dans Google le courriel publié par l'entreprise : page Facebook officielle, site, annuaires (avec la source)">
                            <span class="material-icons" style="font-size:14px;">alternate_email</span> Trouver le courriel public (Facebook, annuaires)
                        </button>
                        <div id="lead-email-source-${lead.id}" style="font-size:0.7rem; color:#94A3B8; margin-top:4px; line-height:1.35;">${renderEmailSourceLine(lead)}</div>
                    </div>
                </section>

                <!-- SECTION 3: DECISION MAKER -->
                <section class="lead-card">
                    <div class="lead-card-head">
                        <span class="lead-card-icon">${LEAD_CARD_ICONS.governance}</span>
                        <span class="lead-card-title">${t('leads_governance')}</span>
                        <div class="lead-card-actions"><button type="button" id="btn-enrich-dm-${lead.id}" class="btn btn-xs btn-outline-gold" style="font-size: 0.68rem; padding: 2px 8px; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px; font-weight: 600;" onclick="window.enrichLeadDecisionMakerWithPerplexity('${lead.id}')" title="Rechercher automatiquement le propriétaire/dirigeant via Perplexity Agent API (Recherche Web en direct)">
                            <span class="material-icons" style="font-size: 13px;">travel_explore</span> Décideur (Perplexity)
                        </button></div>
                    </div>

                    <div id="dm-source-badge-${lead.id}">
                        ${lead.dm_source_summary ? `
                            <div style="font-size:0.68rem; color:#94A3B8; margin-bottom:6px; font-style:italic; background:rgba(0,0,0,0.25); padding:3px 6px; border-radius:4px; border:1px solid rgba(223,165,58,0.2);">
                                🔍 Source Perplexity : ${escapeHtml(lead.dm_source_summary)}
                            </div>
                        ` : ''}
                    </div>
                    
                    <div class="form-group" style="margin-bottom: 6px;">
                        <div style="display:flex; align-items:center; gap:8px; border-bottom: 1px solid rgba(255,255,255,0.05);">
                            <span class="material-icons text-gold" style="font-size:0.9rem; opacity: 0.7;">person</span>
                            <input type="text" id="edit-dm-name" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.9rem;" value="${escapeHtml(lead.dm_name || '')}" placeholder="${t('leads_contact_name')}">
                        </div>
                    </div>

                    <div class="form-group" style="margin-bottom: 6px;">
                        <div style="display:flex; align-items:center; gap:8px; border-bottom: 1px solid rgba(255,255,255,0.05);">
                            <span class="material-icons text-gold" style="font-size:0.9rem; opacity: 0.7;">alternate_email</span>
                            <input type="text" id="edit-dm-email" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.9rem;" value="${escapeHtml(lead.dm_email || '')}" placeholder="${t('leads_direct_email')}">
                        </div>
                    </div>

                    <div class="form-group" style="margin-bottom: 0;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span class="material-icons text-gold" style="font-size:0.9rem; opacity: 0.7;">contact_phone</span>
                            <input type="text" id="edit-dm-phone" class="form-input" style="border:none; background:transparent; padding:4px; font-size: 0.9rem;" value="${escapeHtml(lead.dm_phone || '')}" placeholder="${t('leads_direct_phone')}">
                        </div>
                    </div>

                    <!-- ASSIGNED AGENT SELECTOR -->
                    <div class="lead-card-divider"></div>
                    <div>
                        <div class="lead-card-subtitle">${t('leads_assigned_agent')}</div>
                        <select id="edit-assigned-agent" class="form-input" style="background: rgba(0,0,0,0.2); border: 1px solid var(--border); font-size: 0.9rem;">
                            ${teamOptions}
                        </select>
                    </div>
                </section>

                <!-- SECTION 4: STRATEGIC NOTES -->
                <section class="lead-card">
                    ${leadCardHead('notes', t('leads_strategic_notes'))}
                    <textarea id="edit-notes" class="form-input" rows="3" style="font-size: 0.85rem; background: rgba(0,0,0,0.15); border-style: dashed; padding: 8px;" placeholder="${t('leads_notes_placeholder')}">${escapeHtml(lead.notes || '')}</textarea>
                </section>

                <!-- COMPLETE AUDIT (measured) -->
                <section class="lead-card">
                    ${leadCardHead('audit', 'Audit complet')}
                    <div id="lead-complete-audit"></div>
                    ${lead.isFranchise ? '<div style="background:rgba(237,76,103,0.15); border:1px solid #ED4C67; color:#ED4C67; border-radius:6px; padding:6px 10px; font-size:0.8rem; font-weight:bold; margin-top:10px;">🚫 FRANCHISE / CHAÎNE CORPORATIVE EXCLUE</div>' : ''}
                </section>

                <!-- SMS QUALIFICATION (quick AI sorting used by the SMS sequences; not measured) -->
                <details class="lead-card lead-card-collapsible">
                <summary class="lead-card-head">
                    <span class="lead-card-icon">${LEAD_CARD_ICONS.triage}</span>
                    <span class="lead-card-title">Tri automatique SMS <span class="lead-card-hint">estimation, ne pas citer</span></span>
                    <div class="lead-card-actions">
                            ${lead.confidence_score !== undefined
            ? `<span class="badge" style="border:1px solid ${lead.confidence_score >= 85 ? '#21BA45' : '#F2C037'}; color:${lead.confidence_score >= 85 ? '#21BA45' : '#F2C037'}; background:rgba(0,0,0,0.3); font-size:11px;">🎯 ${lead.confidence_score}% Confiance</span>`
            : '<span class="badge text-muted" style="font-size:11px;">Non audité</span>'}
                        <span class="lead-card-chevron" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
                    </div>
                </summary>
                <div>

                    ${lead.audit_date ? `
                    <div style="background:rgba(0,0,0,0.25); border:1px solid var(--border); border-radius:8px; padding:12px; margin-bottom:10px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                            <span class="text-xs text-muted">Profil qualifié :</span>
                            <span class="badge" style="background:${(lead.leadCategory === 'directory_only' || lead.has_directory_only) ? 'rgba(239,68,68,0.15)' : (lead.leadCategory === 'missing_gmb_website' || lead.google_business_missing_website) ? 'rgba(245,158,11,0.2)' : 'rgba(223,165,58,0.15)'}; color:${(lead.leadCategory === 'directory_only' || lead.has_directory_only) ? '#F87171' : (lead.leadCategory === 'missing_gmb_website' || lead.google_business_missing_website) ? '#FBBF24' : 'var(--gold)'}; border:1px solid ${(lead.leadCategory === 'directory_only' || lead.has_directory_only) ? '#F87171' : (lead.leadCategory === 'missing_gmb_website' || lead.google_business_missing_website) ? '#FBBF24' : 'var(--gold)'}; font-size:11px; font-weight:bold;">
                                ${escapeHtml(formatCategoryLabel(lead.leadCategory || lead.category))}
                            </span>
                        </div>
                        <div class="text-xs" style="color:var(--text-main); margin-bottom:6px; line-height:1.4;">
                            ${escapeHtml(lead.audit_summary || 'Aucune synthèse disponible.')}
                        </div>
                        <div class="text-xs text-muted" style="font-size:0.75rem;">
                            Vérification : ${escapeHtml(lead.anti_homonym_details || 'Vérification automatique')}
                        </div>
                    </div>
                    ` : ''}

                    <button class="btn btn-block btn-sm" id="btn-run-lead-audit" style="border-color: var(--gold); color: var(--gold); font-weight: bold; background: rgba(223, 165, 58, 0.1); font-size: 0.75rem; display:flex; align-items:center; justify-content:center; gap:6px;" onclick="window.auditSingleLeadNow('${lead.id}')">
                        ${SVG_ICONS.bolt}
                        ${lead.audit_date ? "Refaire le tri" : "Lancer le tri"}
                    </button>
                    <div class="text-xs text-muted" style="margin-top:6px;">Peut lancer une séquence SMS si l'envoi automatique est activé.</div>
                </div>
                </details>

                <!-- SECTION: SÉQUENCE SMS & PROSPECTION -->
                <section class="lead-card">
                    <div class="lead-card-head">
                        <span class="lead-card-icon">${LEAD_CARD_ICONS.sequence}</span>
                        <span class="lead-card-title">Séquence SMS & Prospection</span>
                        <div class="lead-card-actions">
                            ${(lead.sequenceStatus === 'ACTIVE' || lead.activeSequenceId)
            ? `<span class="badge" style="background:rgba(33,186,69,0.15); color:#21BA45; border:1px solid rgba(33,186,69,0.3); font-size:10px;">🟢 Active (${lead.smsStatus || 'Simulation'})</span>`
            : (lead.sequenceStatus === 'STOPPED_REPLIED'
                ? `<span class="badge" style="background:rgba(56,189,248,0.15); color:#38BDF8; border:1px solid rgba(56,189,248,0.3); font-size:10px;">✋ Répondu</span>`
                : (lead.phone_type === 'landline' || lead.sms_eligible === false
                    ? `<span class="badge" style="background:rgba(148,163,184,0.15); color:#94A3B8; border:1px solid rgba(148,163,184,0.3); font-size:10px;">☎️ Fixe (Non éligible SMS)</span>`
                    : `<span class="badge text-muted" style="font-size:10px; background:rgba(255,255,255,0.05);">⚪ Prête à déclencher</span>`
                )
            )
        }
                        </div>
                    </div>

                    <!-- CASL / LCAP COMPLIANCE DOSSIER (Canada Anti-Spam Legislation) -->
                    ${(() => {
            const casl = lead.casl;
            if (!casl) {
                return `
                            <div style="background:rgba(255,255,255,0.02); border:1px dashed rgba(255,255,255,0.1); border-radius:8px; padding:10px 12px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="material-icons" style="font-size:18px; color:var(--text-muted);">verified_user</span>
                                    <div>
                                        <div style="font-size:0.75rem; font-weight:600; color:var(--text-main);">Dossier LCAP / CASL (Canada)</div>
                                        <div style="font-size:0.68rem; color:var(--text-muted);">Conformité non encore attestée</div>
                                    </div>
                                </div>
                                <button type="button" class="btn btn-xs btn-outline-gold" onclick="window.verifyLeadCasl('${lead.id}')" style="font-size:0.7rem; padding:3px 10px; border-radius:6px; font-weight:600;">
                                    Vérifier LCAP
                                </button>
                            </div>
                            `;
            }
            if (casl.status === 'ELIGIBLE') {
                return `
                            <div style="background:rgba(34,197,94,0.08); border:1px solid rgba(34,197,94,0.25); border-radius:8px; padding:10px 12px; margin-bottom:10px;">
                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                    <div style="display:flex; align-items:center; gap:6px; font-weight:700; color:#4ADE80; font-size:0.78rem;">
                                        <span class="material-icons" style="font-size:16px;">verified</span> 🇨🇦 LCAP : ÉLIGIBLE (Publication officielle)
                                    </div>
                                    <button type="button" class="btn btn-xs" style="background:transparent; border:1px solid rgba(74,222,128,0.3); color:#86EFAC; font-size:0.68rem; padding:2px 8px; border-radius:4px; cursor:pointer;" onclick="window.verifyLeadCasl('${lead.id}')" title="Re-scanner la conformité CASL">
                                        Re-vérifier
                                    </button>
                                </div>
                                <div style="font-size:0.72rem; color:#A7F3D0; margin-top:4px; line-height:1.35;">
                                    Numéro publié bien en vue sur le site officiel sans restriction (art. 10(9)(b) LCAP).
                                    ${casl.publication_context ? `<div style="font-size:0.68rem; color:#6EE7B7; font-style:italic; margin-top:3px; background:rgba(0,0,0,0.2); padding:3px 6px; border-radius:4px; font-family:monospace;">« ${escapeHtml(casl.publication_context)} »</div>` : ''}
                                    <div style="font-size:0.65rem; color:#94A3B8; margin-top:4px; font-family:monospace;">Preuve : ${escapeHtml(casl.evidence_hash || '')} &bull; ${casl.source_url ? `<a href="${escapeHtml(casl.source_url)}" target="_blank" style="color:#60A5FA; text-decoration:underline;">Source</a>` : ''} &bull; ${new Date(casl.captured_at || Date.now()).toLocaleDateString('fr-CA')}</div>
                                </div>
                            </div>
                            `;
            }
            if (casl.status === 'REVIEW') {
                return `
                            <div style="background:rgba(234,179,8,0.08); border:1px solid rgba(234,179,8,0.25); border-radius:8px; padding:10px 12px; margin-bottom:10px;">
                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                    <div style="display:flex; align-items:center; gap:6px; font-weight:700; color:#FACC15; font-size:0.78rem;">
                                        <span class="material-icons" style="font-size:16px;">pending_actions</span> 🇨🇦 LCAP : À VÉRIFIER
                                    </div>
                                    <button type="button" class="btn btn-xs" style="background:rgba(234,179,8,0.15); border:1px solid rgba(234,179,8,0.4); color:#FDE047; font-size:0.68rem; padding:2px 8px; border-radius:4px; cursor:pointer;" onclick="window.verifyLeadCasl('${lead.id}')">
                                        Scanner Site
                                    </button>
                                </div>
                                <div style="font-size:0.72rem; color:#FEF08A; margin-top:4px; line-height:1.35;">
                                    ${escapeHtml(casl.notes || 'Publication non détectée avec certitude sur le site officiel. Envoi automatique suspendu.')}
                                </div>
                            </div>
                            `;
            }
            if (casl.status === 'INELIGIBLE') {
                return `
                            <div style="background:rgba(239,68,68,0.1); border:1px solid rgba(239,68,68,0.3); border-radius:8px; padding:10px 12px; margin-bottom:10px;">
                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                    <div style="display:flex; align-items:center; gap:6px; font-weight:700; color:#F87171; font-size:0.78rem;">
                                        <span class="material-icons" style="font-size:16px;">block</span> 🇨🇦 LCAP : REFUSÉ
                                    </div>
                                    <button type="button" class="btn btn-xs" style="background:transparent; border:1px solid rgba(239,68,68,0.4); color:#FCA5A5; font-size:0.68rem; padding:2px 8px; border-radius:4px; cursor:pointer;" onclick="window.verifyLeadCasl('${lead.id}')">
                                        Re-scanner
                                    </button>
                                </div>
                                <div style="font-size:0.72rem; color:#FCA5A5; margin-top:4px; line-height:1.35;">
                                    ${escapeHtml(casl.notes || 'Sollicitation commerciale interdite par l\'entreprise.')}
                                </div>
                            </div>
                            `;
            }
            if (casl.status === 'NOT_APPLICABLE') {
                return `
                            <div style="background:rgba(148,163,184,0.06); border:1px solid rgba(148,163,184,0.15); border-radius:8px; padding:8px 12px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
                                <span style="font-size:0.75rem; color:#CBD5E1;">🇺🇸 <strong>USA</strong> &bull; Régie par 10DLC Telnyx (LCAP non applicable)</span>
                            </div>
                            `;
            }
            return '';
        })()}

                    <div style="background:rgba(0,0,0,0.25); border:1px solid var(--border); border-radius:8px; padding:12px; margin-bottom:10px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                            <span class="text-xs text-muted">Séquence attribuée :</span>
                            <span id="lead-assigned-sequence" style="font-weight:700; color:var(--gold); font-size:0.8rem;">
                                ${escapeHtml(
            lead.activeSequenceId === 'seq_directory_only' || (!lead.activeSequenceId && (lead.leadCategory === 'directory_only' || lead.has_directory_only))
                ? 'Indépendance vs Annuaire & Plateforme'
                : (lead.activeSequenceId === 'seq_missing_gmb_website' || (!lead.activeSequenceId && (lead.leadCategory === 'missing_gmb_website' || lead.google_business_missing_website))
                    ? 'Site non relié à Google Maps'
                    : (lead.activeSequenceId === 'seq_no_website' || (!lead.activeSequenceId && lead.leadCategory === 'no_website')
                        ? 'Création de site web officiel'
                        : (lead.activeSequenceId === 'seq_outdated_website' || (!lead.activeSequenceId && lead.leadCategory === 'outdated_website')
                            ? 'Refonte moderne & Conversion'
                            : 'Agent Conversationnel IA 24/7'
                        )
                    )
                )
        )}
                            </span>
                        </div>
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; font-size:0.75rem; color:#94A3B8;">
                            <span>Progression :</span>
                            <span style="font-weight:600; color:#F8FAFC;">
                                ${lead.sequenceStatus === 'ACTIVE'
            ? `Étape ${lead.smsSequenceStep || 1} (${lead.smsStatus || 'Simulé'})`
            : (lead.phone_type === 'landline' ? 'Ligne fixe (SMS bloqué pour réputation)' : 'En attente de déclenchement')}
                            </span>
                        </div>
                        <div class="text-xs" style="color:#CBD5E1; line-height:1.4; background:rgba(255,255,255,0.03); padding:8px 10px; border-radius:6px; border:1px dashed rgba(255,255,255,0.08); font-style:italic;">
                            ${escapeHtml(
                lead.lastSimulatedSmsText
                || lead.recommended_angle
                || (lead.leadCategory === 'directory_only'
                    ? `Bonjour ${lead.business_name || 'cher dirigeant'}, Ben de Solutions Quasar. Avoir votre propre vitrine officielle évite que vos clients voient vos concurrents sur ${lead.directory_platform || 'les plateformes tierces'}.`
                    : `Bonjour ${lead.business_name || 'cher dirigeant'}, Ben de Solutions Quasar. Vos clients peuvent-ils réserver en direct 24/7 sans attendre ?`
                )
            )}
                        </div>
                    </div>

                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                        <button type="button" class="btn btn-sm btn-outline-gold" style="font-size:0.75rem; font-weight:700; display:flex; align-items:center; justify-content:center; gap:5px;" onclick="window.openTriggerSequenceModal('${lead.id}')">
                            <span class="material-icons" style="font-size:14px;">${lead.sequenceStatus === 'ACTIVE' ? 'tune' : 'rocket_launch'}</span> ${lead.sequenceStatus === 'ACTIVE' ? 'Gérer / Relancer Séquence' : 'Lancer Séquence (Réel / Test)'}
                        </button>
                        <button type="button" class="btn btn-sm btn-secondary" style="font-size:0.75rem; font-weight:600; display:flex; align-items:center; justify-content:center; gap:5px;" onclick="window.openSequencesConfigModal('instances')">
                            <span class="material-icons" style="font-size:14px;">view_list</span> Toutes les Séquences
                        </button>
                        <button type="button" class="btn btn-sm btn-secondary" style="grid-column: 1 / -1; font-size:0.75rem; font-weight:600; display:flex; align-items:center; justify-content:center; gap:6px;" onclick="window.forceSmsSequenceCycle('${lead.id}', this)" title="Lance tout de suite le cycle que le serveur fait toutes les 2 minutes : programme les leads approuvés et envoie les étapes arrivées à échéance (heures légales et pause globale respectées)">
                            ${SVG_ICONS.bolt} <span data-label>Forcer un cycle d'envoi maintenant</span>
                        </button>
                    </div>
                </section>

                <!-- SEND SCHEDULE (filled by loadLeadSequenceTimeline, card head included) -->
                <section class="lead-card" id="lead-sequence-timeline-container"></section>

                <!-- AUTONOMOUS LONG-TERM FOLLOW-UP (filled by loadLeadAutonomousFollowup, card head included) -->
                <section class="lead-card" id="lead-autonomous-followup-container"></section>

                <!-- END OF SCROLLABLE BODY -->
                </div>

                <!-- FLOATING ACTION BAR (ALIGNED WITH SIDEBAR) -->
                <div id="lead-floating-bar-container" class="lead-detail-actionbar" style="position: absolute; bottom: 14px; left: 14px; right: 14px; background: rgba(18, 21, 28, 0.94); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border: 1px solid rgba(223, 165, 58, 0.3); border-radius: 12px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.05); padding: 7px 9px; z-index: 40; box-sizing: border-box; pointer-events: auto;">
                    <div id="lead-actions-row" style="display: grid; grid-template-columns: repeat(3, 1fr) 1.25fr; gap: 6px; align-items: center;">
                        ${(lead && (lead.phone_type === 'landline' || lead.sms_eligible === false)) ? `
                            <button class="btn btn-sm" onclick="window.showToast('☎️ Ligne fixe détectée (${escapeHtml(lead.carrier_name || 'Fixe')}) : SMS non supporté. Privilégiez un appel direct.', 'warning')" style="display: inline-flex; align-items: center; justify-content: center; gap: 5px; font-size: 0.75rem; font-weight: 600; opacity: 0.55; border: 1px solid rgba(239,68,68,0.3); color: #FCA5A5; background: rgba(239,68,68,0.06); white-space: nowrap; height: 34px; padding: 0 6px; border-radius: 8px; cursor: not-allowed;" title="Ligne fixe : SMS non supporté">
                                ${SVG_ICONS.sms} <span style="text-decoration:line-through;">SMS IA</span>
                            </button>
                        ` : (lead && (lead.status === 'REPLIED' || lead.status === 'INTERESTED' || lead.last_event === 'lead_replied')) ? `
                            <button class="btn btn-sm" onclick="window.navigateToSmsConversation('${lead.id}', document.getElementById('edit-phone')?.value || '${(lead.phone || '').replace(/'/g, "\\'")}', document.getElementById('edit-business-name')?.value || '${(lead.business_name || lead.name || '').replace(/'/g, "\\'")}')" style="display: inline-flex; align-items: center; justify-content: center; gap: 5px; font-size: 0.75rem; font-weight: 700; white-space: nowrap; height: 34px; padding: 0 6px; border-radius: 8px; border: 1px solid rgba(33,186,69,0.5); color: #21BA45; background: rgba(33,186,69,0.14); box-shadow: 0 0 10px rgba(33,186,69,0.25); transition: all 0.2s;" title="💬 Accéder directement à la conversation SMS (Réponse reçue)">
                                <span class="material-icons" style="font-size: 15px; color: #21BA45;">textsms</span> <span>Conversation</span>
                            </button>
                        ` : `
                            <button class="btn btn-sm btn-outline-gold" onclick="window.openSmsOutreachModal('${lead.id}', document.getElementById('edit-phone')?.value || '${(lead.phone || '').replace(/'/g, "\\'")}', document.getElementById('edit-business-name')?.value || '${(lead.business_name || lead.name || '').replace(/'/g, "\\'")}', '${lead.preferredLanguage || (window.detectLeadLanguage ? window.detectLeadLanguage(lead) : 'en')}')" style="display: inline-flex; align-items: center; justify-content: center; gap: 5px; font-size: 0.75rem; font-weight: 600; white-space: nowrap; height: 34px; padding: 0 6px; border-radius: 8px; transition: all 0.2s;" title="Envoyer un SMS IA via Twilio/Telnyx">
                                ${SVG_ICONS.sms} <span>SMS IA</span>
                            </button>
                        `}
                        
                        <button class="btn btn-sm" onclick="window.openGmailPitchModal('${lead.id}')" style="display: inline-flex; align-items: center; justify-content: center; gap: 5px; font-size: 0.75rem; font-weight: 600; border: 1px solid rgba(96,165,250,0.3); color: #60A5FA; background: rgba(96,165,250,0.08); white-space: nowrap; height: 34px; padding: 0 6px; border-radius: 8px; transition: all 0.2s;" title="Ouvrir un pitch pré-rempli dans Gmail">
                            ${SVG_ICONS.gmail} <span>Gmail Pitch</span>
                        </button>

                        <button class="btn btn-sm" onclick="window.openLeadCallModal('${lead.id}')" style="display: inline-flex; align-items: center; justify-content: center; gap: 5px; font-size: 0.75rem; font-weight: 600; ${(lead && (lead.phone_type === 'landline' || lead.sms_eligible === false)) ? 'border: 1px solid rgba(223, 165, 58, 0.7); color: var(--gold); background: rgba(223, 165, 58, 0.12);' : 'border: 1px solid rgba(255,255,255,0.15); color: #CBD5E1; background: rgba(255,255,255,0.04);'} white-space: nowrap; height: 34px; padding: 0 6px; border-radius: 8px; transition: all 0.2s;" title="Appel direct ou transférer vers Cold Call">
                            ${SVG_ICONS.phone} <span>Appeler</span>
                        </button>
                        <button class="btn btn-sm" onclick='window.bookCallFor(${JSON.stringify(JSON.stringify({ leadId: lead.id, lang: /^en/i.test(lead.language || lead.lang || "") ? "en" : "fr", prefill: { name: lead.contactName || lead.owner_name || lead.ownerName || "", company: lead.name || lead.company || "", email: lead.email || "", phone: lead.phone || "" } })).replace(/'/g, "&#39;")})' style="display: inline-flex; align-items: center; justify-content: center; gap: 5px; font-size: 0.75rem; font-weight: 600; border: 1px solid rgba(223, 165, 58, 0.7); color: var(--gold); background: rgba(223, 165, 58, 0.12); white-space: nowrap; height: 34px; padding: 0 8px; border-radius: 8px;" title="Lien de réservation personnel (page /rdv préremplie)">
                            <span class="material-icons" style="font-size:16px;">event_available</span> <span>Lien RDV</span>
                        </button>

                        <button class="btn btn-sm btn-primary" style="height: 34px; font-size: 0.76rem; font-weight: 700; padding: 0 10px; box-shadow: 0 4px 15px rgba(223, 165, 58, 0.25); white-space: nowrap; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; transition: all 0.2s;" onclick="saveLeadDetails('${lead.id}')" title="Enregistrer les modifications">
                            ${SVG_ICONS.check} <span>Sauvegarder</span>
                        </button>
                    </div>
                </div>

            </div>

            <!-- 2. RESIZER -->
            <div class="detail-resizer" id="sidebar-resizer" style="height: 100%;"></div>

            <!-- 3. RIGHT PANE (Header + Preview) -->
            <div class="lead-detail-right" style="flex: 1; display: flex; flex-direction: column; overflow: hidden; height: 100%; position: relative;">
                
                <!-- HEADER (Now specific to right pane) -->
                <div class="detail-header lead-detail-header" style="width: 100%; box-sizing: border-box; height: auto; min-height: 52px; flex-shrink: 0; display: flex; flex-direction: column; justify-content: center; align-items: stretch; gap: 8px; padding: 12px 24px;">
                    <!-- ROW 1: Identity & Close -->
                    <div class="lead-detail-header-row" style="display: flex; justify-content: space-between; align-items: center; width: 100%; box-sizing: border-box; gap: 16px;">
                        <div class="lead-detail-identity" style="display: flex; align-items: center; gap: 14px; overflow: hidden; min-width: 0; flex: 1;">
                                <div class="text-h truncate" style="font-size: 1.18rem; font-weight: 700; margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--text-main);" title="${escapeHtml(lead.business_name)}">${escapeHtml(lead.business_name)}</div>
                                
                                <div class="lead-detail-badges" style="display: flex; gap: 8px; align-items: center; flex-shrink: 0;">
                                ${siteUrl ? `<a href="${siteUrl}" target="_blank" rel="noopener" class="btn btn-xs lead-detail-site-btn" title="Ouvrir le site web" style="display:none; align-items:center; gap:4px; font-size:0.75rem; font-weight:600; border-radius:8px; padding:4px 9px; border:1px solid rgba(223,165,58,0.35); color:var(--gold); background:rgba(223,165,58,0.08); text-decoration:none;"><span class="material-icons" style="font-size:14px;">language</span> <span>Site</span></a>` : ''}
                                ${lead.phone ? `
                                    <button class="btn btn-xs" onclick="window.navigateToSmsConversation('${lead.id}', document.getElementById('edit-phone')?.value || '${(lead.phone || '').replace(/'/g, "\\'")}', document.getElementById('edit-business-name')?.value || '${(lead.business_name || lead.name || '').replace(/'/g, "\\'")}')" title="💬 Ouvrir la conversation SMS" style="background: rgba(33,186,69,0.12); border: 1px solid rgba(33,186,69,0.35); color: #21BA45; border-radius: 8px; padding: 4px 9px; display: inline-flex; align-items: center; gap: 4px; font-size: 0.75rem; font-weight: 600; cursor: pointer; transition: all 0.2s;">
                                        <span class="material-icons" style="font-size: 14px;">textsms</span> <span>SMS</span>
                                    </button>
                                ` : ''}
                                <button id="lead-detail-seller-btn" type="button" class="btn btn-xs" onclick="window.openAssignSellerModal('${lead.id}')" title="Attribuer ce prospect à un vendeur externe et lui envoyer un SMS" style="background: rgba(167,139,250,0.12); border: 1px solid rgba(167,139,250,0.38); color: #C4B5FD; border-radius: 8px; padding: 4px 9px; display: inline-flex; align-items: center; gap: 4px; font-size: 0.75rem; font-weight: 600; cursor: pointer; transition: all 0.2s;">
                                    <span class="material-icons" style="font-size: 14px;">support_agent</span> <span>${lead.assignedSellerName ? escapeHtml(lead.assignedSellerName) : '+ Vendeur'}</span>
                                </button>
                                <select id="edit-lead-status" class="badge status-${normStatus ? normStatus.toLowerCase() : 'new'}" style="font-size: 0.75rem; padding: 4px 22px 4px 10px; font-weight: 600; border: 1px solid rgba(255,255,255,0.15); border-radius: 12px; background: #14171D; color: var(--text-main); cursor: pointer;" onchange="this.className='badge status-'+this.value.toLowerCase();">
                                    <option value="NEW" ${normStatus === 'NEW' ? 'selected' : ''}>NOUVEAU</option>
                                    <option value="AUDITED" ${normStatus === 'AUDITED' ? 'selected' : ''}>AUDITÉ IA</option>
                                    <option value="APPROVED" ${normStatus === 'APPROVED' ? 'selected' : ''}>APPROUVÉ</option>
                                    <option value="CONTACTED" ${normStatus === 'CONTACTED' ? 'selected' : ''}>CONTACTÉ</option>
                                    <option value="REPLIED" ${normStatus === 'REPLIED' ? 'selected' : ''}>RÉPONDU · À QUALIFIER</option>
                                    <option value="INTERESTED" ${normStatus === 'INTERESTED' ? 'selected' : ''}>INTÉRESSÉ</option>
                                    <option value="MEETING_SCHEDULED" ${normStatus === 'MEETING_SCHEDULED' ? 'selected' : ''}>RDV FIXÉ</option>
                                    <option value="CLIENT" ${normStatus === 'CLIENT' ? 'selected' : ''}>CLIENT</option>
                                    <option value="REJECTED" ${normStatus === 'REJECTED' ? 'selected' : ''}>ARCHIVÉ</option>
                                </select>
                                
                                <div style="display:flex; align-items:center; gap:5px; background:#14171D; border:1px solid rgba(255,255,255,0.15); border-radius:12px; padding:2px 8px;" title="Langue de contact & des SMS du lead">
                                    <span class="material-icons text-muted" style="font-size:13px;">translate</span>
                                    <select id="header-preferred-language" style="border:none; background:transparent; color:var(--text-main); font-size:0.75rem; font-weight:600; cursor:pointer; outline:none; padding:2px 0;" onchange="window.handleLeadLanguageChange(this.value, '${lead.id}')">
                                        <option value="fr" ${leadLang === 'fr' ? 'selected' : ''}>🇫🇷 FR</option>
                                        <option value="en" ${leadLang === 'en' ? 'selected' : ''}>🇺🇸 EN</option>
                                    </select>
                                </div>
                                ${lead.google_page_rank ? `<span class="badge" style="background: rgba(255,255,255,0.05); color: var(--text-muted); border: 1px solid var(--border); font-size: 0.72rem; padding: 3px 8px; border-radius: 6px;">Page ${lead.google_page_rank}</span>` : ''}
                                <a href="${googleSearchUrl}" target="_blank" class="text-xs text-gold hover-underline" style="display: flex; align-items: center; gap: 5px; font-weight: 500;">
                                    ${SVG_ICONS.external} ${t('leads_verify_rank')}
                                </a>
                                </div>
                        </div>
                        
                        <button class="btn icon-btn lead-detail-close" style="background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 8px; color: var(--text-muted); width: 36px; height: 36px; min-width: 36px; min-height: 36px; padding: 0; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; margin-left: auto; transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);" onmouseenter="this.style.background='rgba(239, 68, 68, 0.15)'; this.style.borderColor='rgba(239, 68, 68, 0.35)'; this.style.color='#f87171';" onmouseleave="this.style.background='rgba(255, 255, 255, 0.05)'; this.style.borderColor='rgba(255, 255, 255, 0.1)'; this.style.color='var(--text-muted)';" onclick="window.closeLeadDetailOverlay()" title="Fermer le volet">
                            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                        </button>
                    </div>

                    ${normStatus === 'REPLIED' ? `
                    <div id="lead-reply-qualify" style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin:0 0 10px; padding:8px 12px; border-radius:10px; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.3);">
                        <span style="font-size:0.78rem; color:#38BDF8; font-weight:700;">✋ Répondu · à qualifier</span>
                        <span style="flex:1; min-width:180px; font-size:0.76rem; color:var(--text-muted);">${escapeHtml(lead.replyIntentReason || 'Le prospect a répondu, sans intérêt clair pour l’instant.')}</span>
                        <button class="btn btn-sm" onclick="window.updateLeadStatus('${lead.id}', 'INTERESTED')" style="font-size:0.74rem; border:1px solid rgba(249,115,22,0.35); color:#FB923C; background:rgba(249,115,22,0.08);">Confirmer l'intérêt</button>
                        <button class="btn btn-sm" onclick="window.updateLeadStatus('${lead.id}', 'REJECTED')" style="font-size:0.74rem; border:1px solid rgba(248,113,113,0.35); color:#F87171; background:rgba(248,113,113,0.08);">Pas intéressé</button>
                    </div>` : ''}
                    <!-- ROW 2: Actions (Compact) -->
                    ${normStatus === 'NEW' ? `
                    <div class="lead-detail-workflow" style="display: flex; justify-content: space-between; align-items: center; border-top: 1px dashed rgba(255,255,255,0.08); padding-top: 8px; width: 100%; box-sizing: border-box;">
                            <!-- Left: Audit Action -->
                            <div>
                            </div>

                            <!-- Right: Workflow Actions -->
                        ${normStatus === 'NEW' ? `
                            <div style="display:flex; align-items:center; gap:10px;">
                                    <div style="display:flex; gap:6px;">
                                    <button class="btn btn-sm btn-success" onclick="approveWithSelectedPain('${lead.id}')" style="padding: 2px 12px; font-size: 0.75rem; display:flex; align-items:center;">
                                        <span class="material-icons" style="font-size:14px; margin-right:3px;">check</span> APPROVE
                                    </button>
                                    <button class="btn btn-sm" style="border-color:var(--danger); color:var(--danger); padding: 2px 10px; font-size: 0.75rem;" onclick="updateLeadStatus('${lead.id}', 'REJECTED')">Reject</button>
                                </div>
                            </div>
                        ` : ''}
                    </div>
                    ` : ''}
                </div>

                <div class="detail-main" style="flex: 1; display: flex; flex-direction: column; overflow: hidden;">
                    
                    <!-- RIGHT PANE TABS: Communications | Live Website Insight -->
                    <div class="lead-right-tabs" style="padding: 0 20px; border-bottom: 1px solid var(--border); background: var(--bg-dark); display: flex; align-items: stretch; justify-content: space-between; gap: 10px;">
                        <div style="display: flex; align-items: stretch; gap: 4px;" role="tablist">
                            <button type="button" role="tab" class="lead-right-tab" data-pane="comms" onclick="window.switchLeadRightPane('comms')" style="display:flex; align-items:center; gap:8px; padding:12px 10px; background:none; border:0; border-bottom:2px solid transparent; cursor:pointer; font-family:inherit;">
                                <span class="material-icons" style="font-size: 1.15rem;">forum</span>
                                <span class="text-sm font-bold uppercase tracking-widest">Communications</span>
                                <span id="lead-comms-count" class="badge" style="display:none; background: rgba(223,165,58,0.15); color: var(--gold); border: 1px solid rgba(223,165,58,0.35); font-size: 0.68rem; padding: 1px 7px; border-radius: 99px;"></span>
                            </button>
                            <button type="button" role="tab" class="lead-right-tab" data-pane="site" onclick="window.switchLeadRightPane('site')" style="display:flex; align-items:center; gap:8px; padding:12px 10px; background:none; border:0; border-bottom:2px solid transparent; cursor:pointer; font-family:inherit;">
                                <span class="material-icons" style="font-size: 1.15rem;">language</span>
                                <span class="text-sm font-bold uppercase tracking-widest">Live Website Insight</span>
                            </button>
                        </div>
                        ${siteUrl ? `<div class="text-xs text-muted truncate lead-site-url" style="max-width: 300px; font-family: monospace; opacity: 0.6; align-self: center;">${siteUrl}</div>` : ''}
                    </div>
                    <div id="lead-pane-comms" style="flex: 1; min-height: 0; display: none; flex-direction: column; overflow: hidden;"></div>
                    <div id="lead-pane-site" style="flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden;">
                    <!-- DEVICE TOOLBAR -->
                    <div id="device-toolbar" class="preview-toolbar" style="display: ${siteUrl ? 'flex' : 'none'};">
                        <div class="device-btn active" onclick="setPreviewMode('mobile', this)"><span class="material-icons">smartphone</span> ${t('leads_mobile')}</div>
                        <div class="device-btn" onclick="setPreviewMode('tablet', this)"><span class="material-icons">tablet</span> ${t('leads_tablet')}</div>
                        <div class="device-btn" onclick="setPreviewMode('desktop', this)"><span class="material-icons">laptop</span> ${t('leads_desktop')}</div>
                        
                        <div class="dev-slider-group">
                                <span class="text-xs text-muted">${t('leads_width')}:</span>
                                <input type="range" class="dev-slider" min="320" max="1600" value="375" oninput="setCustomWidth(this.value)">
                                <span class="text-xs text-gold" id="width-display">375px</span>
                        </div>
                        
                        <div style="flex:1;"></div>

                        <!-- Explicit Blocked Help Button -->
                        <div class="device-btn" style="border-color:var(--danger); color:var(--danger);" onclick="toggleScreenshotMode('${siteUrl}')" title="${t('leads_site_blocked')}">
                            <span class="material-icons">broken_image</span> <span class="desktop-only text-xs ml-1">${t('leads_site_blocked')}</span>
                        </div>

                        <div class="device-btn" onclick="toggleScreenshotMode('${siteUrl}')" title="${t('leads_screenshot')}">
                            <span class="material-icons">image</span> <span class="desktop-only text-xs ml-1">${t('leads_screenshot')}</span>
                        </div>

                        <div class="device-btn" onclick="window.open('${siteUrl}', '_blank')" title="Open External">
                            <span class="material-icons">open_in_new</span>
                        </div>

                        <div class="device-btn" style="margin-left:5px;" onclick="reloadPreview()" title="Force Reload">
                            <span class="material-icons">refresh</span>
                        </div>
                    </div>

                    ${siteUrl ?
            `<div class="preview-container">
                            <div class="preview-frame-wrapper preview-mode-mobile" id="iframe-wrapper" style="width: 375px;">
                                <iframe src="${previewSrc}" class="preview-frame" sandbox="allow-same-origin allow-scripts allow-popups allow-forms" onload="finishLoadTimer()" onerror="this.src='about:blank'; this.nextElementSibling.style.display='flex'"></iframe>
                                <div style="display:none; position:absolute; top:0; left:0; right:0; bottom:0; background:var(--bg-dark); align-items:center; justify-content:center; flex-direction:column; color:white;">
                                    <p>This website prevents embedding.</p>
                                    <a href="${siteUrl}" target="_blank" class="btn btn-primary">Open in New Tab</a>
                                </div>
                            </div>
                            </div>`
            :
            `<div style="display:flex; align-items:center; justify-content:center; height:100%; color: var(--text-muted);">
                            ${t('leads_no_preview')}
                        </div>`
        }
                    </div>
                </div>
            </div>
            <!-- Modal host -->
            <div id="audit-modal-host"></div>
        </div>
    `;
    mountLeadAudit(document.getElementById('lead-complete-audit'), lead);
    mountLeadDemoChat(document.getElementById('lead-demo-chat'), lead);
    mountLeadKeywords(document.getElementById('lead-keywords'), lead);
    mountLeadComms(document.getElementById('lead-pane-comms'), lead, {
        onCount: (n) => {
            const b = document.getElementById('lead-comms-count');
            if (b) { b.textContent = n; b.style.display = n ? '' : 'none'; }
        }
    });
    // Communications first when there is no site to preview (or when it was the last tab used)
    window.switchLeadRightPane(!siteUrl || localStorage.getItem('erp_lead_right_pane') === 'comms' ? 'comms' : 'site', false);

    syncLeadDetailBodyState();

    // Initialize Resizer Logic (desktop only: the resizer is hidden on mobile)
    if (!window.matchMedia || window.matchMedia('(min-width: 1024px)').matches) {
        initSidebarResizer();
    }

    // Load Proactive SMS Sequence Timeline (Section 4)
    if (window.loadLeadSequenceTimeline) {
        window.loadLeadSequenceTimeline(lead.id, lead);
    }

    // Load Autonomous Long-Term Follow-up (100% Autonome)
    if (window.loadLeadAutonomousFollowup) {
        window.loadLeadAutonomousFollowup(lead.id, lead);
    }
};

// Right pane of the lead card: Communications timeline or the website preview
window.switchLeadRightPane = (pane, remember = true) => {
    const comms = document.getElementById('lead-pane-comms');
    const site = document.getElementById('lead-pane-site');
    if (!comms || !site) return;
    comms.style.display = pane === 'comms' ? 'flex' : 'none';
    site.style.display = pane === 'comms' ? 'none' : 'flex';
    document.querySelectorAll('.lead-right-tab').forEach(b => {
        const on = b.dataset.pane === pane;
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.style.borderBottomColor = on ? 'var(--gold)' : 'transparent';
        b.style.color = on ? 'var(--text-main)' : 'var(--text-muted)';
        const icon = b.querySelector('.material-icons');
        if (icon) icon.style.color = on ? 'var(--gold)' : 'inherit';
    });
    const url = document.querySelector('.lead-site-url');
    if (url) url.style.display = pane === 'comms' ? 'none' : '';
    if (remember) localStorage.setItem('erp_lead_right_pane', pane);
};

// Global to store listeners for cleanup (kept for safety)
window.activeLeadLogListeners = [];
window.startLeadNeuralLogsListener = (leadId) => {
    // Retired for streamlined simplicity & zero listener overhead
};

function initSidebarResizer() {
    const resizer = document.getElementById("sidebar-resizer");
    const sidebar = document.getElementById("lead-sidebar");

    if (!resizer || !sidebar) return;

    let isResizing = false;

    resizer.addEventListener("mousedown", (e) => {
        isResizing = true;
        document.body.style.cursor = "col-resize";
        resizer.classList.add("resizing");
        e.preventDefault();
    });

    document.addEventListener("mousemove", (e) => {
        if (!isResizing) return;

        // Calculate new width: mouse position minus sidebar offset left
        let newWidth = e.clientX - sidebar.getBoundingClientRect().left;

        // Constraints
        if (newWidth < 380) newWidth = 380;
        if (newWidth > 950) newWidth = 950;

        sidebar.style.width = `${newWidth}px`;
    });

    document.addEventListener("mouseup", () => {
        if (isResizing) {
            isResizing = false;
            document.body.style.cursor = "default";
            resizer.classList.remove("resizing");
            try {
                localStorage.setItem('erp_lead_detail_sidebar_width', sidebar.style.width);
            } catch (_) { }
        }
    });
}

// --- VISUAL SMS SEQUENCE TIMELINE (SIDEBAR SECTION 4) ---

window.toggleTimelineMessagePreview = function (stepNum) {
    const box = document.getElementById(`seq-step-preview-${stepNum}`);
    const arrow = document.getElementById(`seq-step-arrow-${stepNum}`);
    if (!box) return;
    const isHidden = box.style.display === 'none';
    box.style.display = isHidden ? 'block' : 'none';
    if (arrow) {
        arrow.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
    }
};

window.loadLeadSequenceTimeline = async function (leadId, leadData) {
    const container = document.getElementById('lead-sequence-timeline-container');
    if (!container) return;

    // Loading State
    container.innerHTML = `
        ${leadCardHead('calendar', "Calendrier d'envoi", '<span class="text-xs text-muted" style="font-size:0.68rem;">Calcul en cours...</span>')}
        <div class="lead-timeline-container">
            <div style="padding:14px; text-align:center; color:#94A3B8; font-size:0.75rem;">
                <span class="material-icons" style="font-size:16px; vertical-align:middle; margin-right:4px; animation: spin 1s linear infinite;">sync</span>
                Calcul des créneaux dans le fuseau du prospect...
            </div>
        </div>
    `;

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sequences/leads/${leadId}/timeline`, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });
        const data = await resp.json();

        const assigned = document.getElementById('lead-assigned-sequence');
        if (assigned && data.blockedCountry) assigned.textContent = 'Aucune';
        else if (assigned && data.status === 'STOPPED_COUNTRY') assigned.textContent = 'Aucune (arrêtée : autre pays)';
        if (data.blockedCountry) {
            container.innerHTML = `${leadCardHead('calendar', "Calendrier d'envoi")}<div class="lead-timeline-container" style="font-size:0.74rem; color:#94A3B8;">${escapeHtml(data.reason || '')}</div>`;
            return;
        }
        if (!data.success || !Array.isArray(data.steps) || data.steps.length === 0) {
            container.innerHTML = `
                ${leadCardHead('calendar', "Calendrier d'envoi")}
                <div class="lead-timeline-container" style="font-size:0.74rem; color:#94A3B8;">
                    <span class="material-icons" style="font-size:14px; vertical-align:middle; color:var(--gold); margin-right:4px;">info</span>
                    Calendrier indisponible : numéro de téléphone à qualifier ou séquence en attente.
                </div>
            `;
            return;
        }

        const isLandline = (leadData && leadData.phone_type === 'landline');
        const tz = data.timezone || 'America/Montreal';
        const hasActive = data.hasActiveInstance;
        const dryRun = data.dryRun;

        let badgeClass = 'preview';
        let badgeText = 'Prévisionnel';
        if (data.status === 'STOPPED_REPLIED') {
            badgeClass = 'simulated';
            badgeText = '✋ Suspendu (Répondu)';
        } else if (data.status === 'STOPPED_MEETING') {
            badgeClass = 'done';
            badgeText = '📅 RDV Fixé';
        } else if (data.status === 'STOPPED_MANUAL') {
            badgeClass = 'preview';
            badgeText = '⏹️ Arrêté';
        } else if (data.status === 'STOPPED_COUNTRY') {
            badgeText = 'Arrêtée (pays)';
        } else if (hasActive) {
            badgeClass = dryRun ? 'simulated' : 'active';
            badgeText = dryRun ? 'Simulation' : 'Actif';
        }

        const isMasterPaused = window.isMasterAutoSmsEnabled === false;
        const isHaltedSeq = ['STOPPED_REPLIED', 'STOPPED_MEETING', 'STOPPED_MANUAL', 'STOPPED_COUNTRY', 'STOPPED_LANDLINE'].includes(data.status);
        const fmtWhen = (date) => {
            if (!date) return 'date non définie';
            const abbr = leadTzAbbr(date, tz);
            const mine = leadOperatorTimeNote(date, tz);
            return `${formatLeadScheduleTime(date, tz)}${abbr ? ` ${abbr}` : ''}${mine ? ` · ${mine}` : ''}`;
        };
        const STATUS_STYLE = {
            sent: { color: '#4ADE80', dot: 'done', mark: '✓' },
            simulated: { color: '#38BDF8', dot: 'simulated', mark: '✓' },
            sending: { color: '#FBBF24', dot: 'scheduled', mark: '…' },
            due: { color: '#FBBF24', dot: 'scheduled', mark: '!' },
            failed: { color: '#F87171', dot: 'preview', mark: '✕' },
            scheduled: { color: 'var(--gold)', dot: 'scheduled', mark: '⏳' },
            halted: { color: '#94A3B8', dot: 'preview', mark: '⏸' },
            skipped: { color: '#64748B', dot: 'preview', mark: '–' },
            preview: { color: '#CBD5E1', dot: 'preview', mark: null }
        };

        // Each step gets one status word and one plain sentence saying whether it went out
        const stepState = (step, stepNum) => {
            const st = String(step.status || '').toUpperCase();
            const due = step.scheduledFor ? new Date(step.scheduledFor) : null;
            const isCurrent = hasActive && Number(data.currentStep || 1) === stepNum;
            if (st === 'SENT' || st === 'COMPLETED') return { kind: 'sent', label: 'ENVOYÉ', text: `Envoyé ${fmtWhen(step.sentAt || step.scheduledFor)}` };
            if (st === 'SIMULATED') return { kind: 'simulated', label: 'SIMULÉ', text: 'Simulation : rien n\'a été envoyé au prospect' };
            if (st === 'SKIPPED') return { kind: 'skipped', label: 'SAUTÉ', text: `Non envoyé : ${step.skipLabel || 'étape sautée'}` };
            if (st === 'FAILED' || st === 'REJECTED') return { kind: 'failed', label: 'ÉCHEC', text: `Non envoyé${step.error ? ` : ${step.error}` : ' : erreur d\'envoi'}` };
            if (st === 'SENDING') return { kind: 'sending', label: 'ENVOI EN COURS', text: 'Envoi en cours, pas encore confirmé' };
            if (st === 'PREVIEW') return { kind: 'preview', label: 'PRÉVISION', text: `Séquence pas lancée : rien n'est programmé (serait ${fmtWhen(due)})` };
            if (st === 'CANCELLED' || isHaltedSeq || !hasActive) {
                const why = data.status === 'STOPPED_MEETING' ? 'RDV fixé' : (data.status === 'STOPPED_REPLIED' ? 'le prospect a répondu' : 'séquence arrêtée');
                return { kind: 'halted', label: data.status === 'STOPPED_MEETING' ? 'RDV FIXÉ' : 'ANNULÉ', text: `Non envoyé : ${why}` };
            }
            // SCHEDULED / PENDING
            if (due && due.getTime() <= Date.now() && isCurrent) {
                if (isMasterPaused && !dryRun) return { kind: 'due', label: 'EN PAUSE', text: `Pas encore envoyé : heure passée (${fmtWhen(due)}) mais SMS Auto est en pause` };
                return { kind: 'due', label: 'EN ATTENTE', text: `Pas encore envoyé : prévu ${fmtWhen(due)}, part au prochain cycle d'envoi (toutes les 2 min, entre 9 h et 18 h chez le prospect)` };
            }
            return { kind: 'scheduled', label: 'PROGRAMMÉ', text: `Pas encore envoyé : prévu ${fmtWhen(due)}` };
        };

        const states = data.steps.map((step, idx) => stepState(step, step.stepNumber || (idx + 1)));
        const sentCount = states.filter(x => x.kind === 'sent').length;
        const lastSentIdx = states.map(x => x.kind).lastIndexOf('sent');
        const nextIdx = states.findIndex(x => x.kind === 'scheduled' || x.kind === 'due' || x.kind === 'sending');
        const channelName = (step) => step.channel === 'email' ? 'courriel' : 'SMS';
        const summaryParts = [`<strong style="color:${sentCount ? '#4ADE80' : '#F8FAFC'};">${sentCount} sur ${data.steps.length} envoyé${sentCount > 1 ? 's' : ''}</strong>`];
        if (lastSentIdx >= 0) {
            const ls = data.steps[lastSentIdx];
            summaryParts.push(`dernier : Étape ${ls.stepNumber || lastSentIdx + 1} (${channelName(ls)}) ${fmtWhen(ls.sentAt || ls.scheduledFor)}`);
        }
        if (nextIdx >= 0) {
            const ns = data.steps[nextIdx];
            summaryParts.push(`prochain : Étape ${ns.stepNumber || nextIdx + 1} (${channelName(ns)}) ${fmtWhen(ns.scheduledFor)}`);
        }

        let stepsHtml = '';
        data.steps.forEach((step, idx) => {
            const stepNum = step.stepNumber || (idx + 1);
            const isSkipped = step.status === 'SKIPPED';
            const isEmailStep = step.channel === 'email';
            const isCurrent = (hasActive && data.currentStep === stepNum);
            const state = states[idx];
            const look = STATUS_STYLE[state.kind] || STATUS_STYLE.preview;
            const dotClass = look.dot;
            const dotContent = look.mark || stepNum;
            const timeColor = look.color;
            const statusBadge = `<span style="font-size:0.65rem; color:${look.color}; font-weight:700; white-space:nowrap;">${state.label}</span>`;

            const sendDate = step.sentAt ? new Date(step.sentAt) : (step.scheduledFor ? new Date(step.scheduledFor) : null);
            const formattedTime = sendDate ? formatLeadScheduleTime(sendDate, tz) : 'Non défini';
            const abbr = sendDate ? leadTzAbbr(sendDate, tz) : '';
            const mine = sendDate ? leadOperatorTimeNote(sendDate, tz) : '';
            const messageBody = step.executedBody || step.template || step.templateText || '';

            stepsHtml += `
                <div class="seq-step-item ${isCurrent ? 'is-current' : ''}">
                    <div class="seq-step-dot ${dotClass}">
                        ${dotContent}
                    </div>
                    <div class="seq-step-topline">
                        <span class="seq-step-title">${isEmailStep ? '✉️' : '💬'} Étape ${stepNum} · ${isEmailStep ? 'Courriel' : 'SMS'}</span>
                        ${statusBadge}
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; flex-wrap:wrap; gap:4px;">
                        <span class="seq-step-time" style="color:${timeColor};">
                            <span class="material-icons" style="font-size:12px;">event</span>
                            <span>${formattedTime}${abbr ? ` ${escapeHtml(abbr)}` : ''}</span>
                        </span>
                        ${mine ? `<span class="text-xs text-muted" style="font-size:0.66rem; opacity:0.85;" title="Votre heure (${escapeHtml(Intl.DateTimeFormat().resolvedOptions().timeZone || '')})">${escapeHtml(mine)}</span>` : ''}
                    </div>
                    <div style="font-size:0.7rem; color:${look.color}; margin-bottom:4px; line-height:1.35;">${escapeHtml(state.text)}</div>
                    <div class="seq-step-purpose" style="color:${step.purposeColor || '#94A3B8'};">
                        🎯 ${escapeHtml(step.purpose || 'Relance stratégique')}
                    </div>
                    ${messageBody ? `
                        <div class="seq-step-accordion">
                            <button type="button" class="seq-step-accordion-toggle" onclick="window.toggleTimelineMessagePreview(${stepNum})">
                                <span class="material-icons" id="seq-step-arrow-${stepNum}" style="font-size:13px; transition:transform 0.2s;">expand_more</span>
                                <span>${isSkipped ? `Étape sautée : ${escapeHtml(step.skipLabel || '')}` : (state.kind === 'sent' ? (isEmailStep ? 'Courriel envoyé' : 'SMS envoyé') : (isEmailStep ? 'Aperçu du courriel prévu' : 'Aperçu du SMS prévu'))}</span>
                            </button>
                            <div id="seq-step-preview-${stepNum}" class="seq-step-preview-box" style="display:none;">
                                <div class="seq-preview-bubble">${escapeHtml(String(messageBody).trim())}</div>
                            </div>
                        </div>
                    ` : ''}
                </div>
            `;
        });

        const emailSteps = data.steps.filter(st => st.channel === 'email').length;
        const smsSteps = data.steps.length - emailSteps;
        const stepsSummary = `${data.steps.length} étape${data.steps.length > 1 ? 's' : ''} · ${smsSteps} SMS${emailSteps ? `, ${emailSteps} courriel${emailSteps > 1 ? 's' : ''}` : ''}`;
        container.innerHTML = `
            ${leadCardHead('calendar', `Calendrier d'envoi <span class="lead-card-hint">${stepsSummary}</span>`, `
                <span class="badge" style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.12); font-size:0.65rem; padding:1px 6px; border-radius:4px; font-weight:700; color:${data.isFrancophone ? '#60A5FA' : '#FBBF24'};">${data.isFrancophone ? '🇫🇷 FR' : '🇺🇸 EN'}</span>
                <span class="seq-timeline-badge ${badgeClass}">${badgeText}</span>`)}
            <div class="lead-timeline-container">

                <div style="padding:7px 9px; margin-bottom:8px; background:rgba(255,255,255,0.03); border-radius:6px; font-size:0.72rem; color:#CBD5E1; border:1px solid rgba(255,255,255,0.06); line-height:1.45;">
                    ${summaryParts.join(' · ')}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; padding:5px 8px; margin-bottom:10px; background:rgba(255,255,255,0.02); border-radius:6px; font-size:0.7rem; color:#94A3B8; border:1px solid rgba(255,255,255,0.04);">
                    <div style="display:flex; align-items:center; gap:4px;" title="${escapeHtml(tz)}">
                        <span class="material-icons" style="font-size:13px; color:var(--info);">public</span>
                        <span>Heures affichées : <strong style="color:#F8FAFC;">${escapeHtml(leadTimezoneLabel(new Date(), tz))}</strong></span>
                    </div>
                    <span style="display:inline-flex; align-items:center; gap:4px;">
                        ${isLandline ? '<span style="color:#FCA5A5;">☎️ Ligne Fixe (SMS Bloqué)</span>' : '<span style="color:#4ADE80;">● Envois entre 9 h et 18 h chez le prospect</span>'}
                    </span>
                </div>

                <div class="seq-timeline-track">
                    ${stepsHtml}
                </div>
            </div>
        `;
    } catch (err) {
        console.error('Error loading sequence timeline:', err);
        container.innerHTML = `
            ${leadCardHead('calendar', "Calendrier d'envoi")}
            <div class="lead-timeline-container" style="font-size:0.72rem; color:#FCA5A5;">
                <span class="material-icons" style="font-size:14px; vertical-align:middle; margin-right:4px;">error_outline</span>
                Impossible de charger le calendrier de séquence.
            </div>
        `;
    }
};

// --- AUTONOMOUS LONG-TERM FOLLOW-UP (100% AUTONOME) ---

window.loadLeadAutonomousFollowup = async function (leadId, leadData) {
    const container = document.getElementById('lead-autonomous-followup-container');
    if (!container) return;

    container.innerHTML = leadCardHead('followup', 'Suivi Long Terme IA', '<span class="text-xs text-muted" style="font-size:0.68rem;">Chargement...</span>');

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/followups/lead/${leadId}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        const followups = (data && data.success && Array.isArray(data.followups)) ? data.followups : [];

        const activeFollowup = followups.find(f => f.status === 'SCHEDULED');
        const executedFollowups = followups.filter(f => f.status === 'EXECUTED');

        const phone = leadData?.phone || leadData?.phone_number || '';
        const name = leadData?.name || leadData?.business_name || '';

        if (activeFollowup) {
            const dueDate = new Date(activeFollowup.dueDate);
            const dateStr = dueDate.toLocaleString('fr-CA', {
                timeZone: activeFollowup.timezone || 'America/Moncton',
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit'
            });

            container.innerHTML = `
                ${leadCardHead('followup', 'Suivi Long Terme IA', `<span style="background: rgba(16, 185, 129, 0.15); color: #34D399; border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 12px; font-size: 0.65rem; font-weight: 700; padding: 2px 8px; text-transform: uppercase;">100% Autonome</span>`)}
                <div>

                    <div style="background: rgba(0,0,0,0.25); border-radius: 8px; padding: 10px; border: 1px solid rgba(255,255,255,0.06); margin-bottom: 10px;">
                        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom: 5px;">
                            <span style="font-size: 0.72rem; color: #94A3B8;">Échéance prévue :</span>
                            <span style="font-size: 0.74rem; font-weight: 700; color: var(--gold); display:flex; align-items:center; gap:4px;">
                                <span class="material-icons" style="font-size:13px;">event</span> ${dateStr}
                            </span>
                        </div>
                        <div style="font-size: 0.7rem; color: #CBD5E1; margin-bottom: 4px;">
                            <strong style="color:#94A3B8;">Motif :</strong> ${escapeHtml(activeFollowup.reason || 'Report demandé par le prospect')}
                        </div>
                        ${activeFollowup.contextNote ? `
                            <div style="font-size: 0.68rem; color: #94A3B8; font-style: italic; background: rgba(255,255,255,0.02); padding: 5px 8px; border-radius: 5px; border-left: 2px solid var(--gold);">
                                💡 Notes : ${escapeHtml(activeFollowup.contextNote)}
                            </div>
                        ` : ''}
                    </div>

                    <div style="display:flex; gap:6px;">
                        <button type="button" class="btn btn-sm btn-outline-gold" style="flex:1; font-size:0.72rem; height:30px; display:flex; align-items:center; justify-content:center; gap:4px;" onclick="window.executeAutonomousFollowupNow('${activeFollowup.id}', '${leadId}')">
                            <span class="material-icons" style="font-size:13px;">bolt</span> Tester l'envoi direct
                        </button>
                        <button type="button" class="btn btn-sm" style="font-size:0.72rem; height:30px; border-color:rgba(239,68,68,0.4); color:#FCA5A5; background:rgba(239,68,68,0.06); padding:0 10px; display:flex; align-items:center; justify-content:center; gap:4px;" onclick="window.cancelAutonomousFollowup('${activeFollowup.id}', '${leadId}')" title="Annuler ce suivi">
                            <span class="material-icons" style="font-size:13px;">close</span> Annuler
                        </button>
                    </div>
                </div>
            `;
        } else {
            // No active follow-up
            container.innerHTML = `
                ${leadCardHead('followup', 'Suivi Long Terme IA', '<span style="font-size:0.7rem; color:#94A3B8;">Aucun suivi planifié</span>')}
                <div>
                    ${executedFollowups.length > 0 ? `
                        <div style="margin-top:6px; font-size:0.68rem; color:#34D399; display:flex; align-items:center; gap:4px;">
                            <span class="material-icons" style="font-size:12px;">check_circle</span> Dernier suivi exécuté avec succès (${executedFollowups.length} envoyé${executedFollowups.length > 1 ? 's' : ''})
                        </div>
                    ` : ''}
                    <div style="margin-top:8px;">
                        <button type="button" class="btn btn-sm btn-outline-gold btn-block" style="font-size:0.72rem; height:28px; width:100%; display:flex; align-items:center; justify-content:center; gap:4px;" onclick="window.openScheduleFollowupModal('${leadId}', '${escapeHtml(phone)}', '${escapeHtml(name)}')">
                            <span class="material-icons" style="font-size:13px;">add_alarm</span> + Programmer un suivi IA autonome
                        </button>
                    </div>
                </div>
            `;
        }
    } catch (err) {
        console.error("Error loading autonomous followup:", err);
        container.innerHTML = '';
    }
};

window.openScheduleFollowupModal = function (leadId, phone, name) {
    const existing = document.getElementById('modal-schedule-followup');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'modal-schedule-followup';
    modal.style.cssText = `
        position: fixed; top: 0; left: 0; right: 0; bottom: 0;
        background: rgba(0, 0, 0, 0.85); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
        display: flex; align-items: center; justify-content: center; z-index: 99999; padding: 20px;
    `;

    modal.innerHTML = `
        <div style="background: #14171F; border: 1px solid rgba(223, 165, 58, 0.35); border-radius: 14px; width: 100%; max-width: 480px; box-shadow: 0 20px 50px rgba(0,0,0,0.8); overflow: hidden; animation: fadeInScale 0.2s ease-out;">
            <div style="padding: 16px 20px; border-bottom: 1px solid rgba(255,255,255,0.08); display: flex; justify-content: space-between; align-items: center; background: rgba(223, 165, 58, 0.05);">
                <div style="display:flex; align-items:center; gap:8px;">
                    <span class="material-icons text-gold" style="font-size:20px;">smart_toy</span>
                    <span style="font-weight:700; color:#F8FAFC; font-size:0.95rem;">Programmer un Suivi IA 100% Autonome</span>
                </div>
                <button type="button" class="btn icon-btn" style="color:#94A3B8; background:none; border:none; cursor:pointer;" onclick="document.getElementById('modal-schedule-followup').remove()">
                    <span class="material-icons">close</span>
                </button>
            </div>

            <div style="padding: 20px; display:flex; flex-direction:column; gap:14px;">
                <div>
                    <label style="display:block; font-size:0.75rem; color:#94A3B8; margin-bottom:6px; font-weight:600;">Destinataire :</label>
                    <div style="background:rgba(255,255,255,0.04); padding:8px 12px; border-radius:8px; font-size:0.8rem; color:#F8FAFC; border:1px solid rgba(255,255,255,0.06);">
                        ${escapeHtml(name || 'Prospect')} (${escapeHtml(phone || 'Numéro non défini')})
                    </div>
                </div>

                <div>
                    <label style="display:block; font-size:0.75rem; color:#94A3B8; margin-bottom:6px; font-weight:600;">Délai rapide ou Date précise :</label>
                    <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:6px; margin-bottom:8px;">
                        <button type="button" class="btn btn-sm btn-secondary fu-preset-btn" onclick="selectFollowupPreset(7, this)" style="font-size:0.72rem; padding:6px 4px;">7 jours</button>
                        <button type="button" class="btn btn-sm btn-secondary fu-preset-btn active" onclick="selectFollowupPreset(14, this)" style="font-size:0.72rem; padding:6px 4px; border-color:var(--gold); color:var(--gold);">14 jours (2 sem.)</button>
                        <button type="button" class="btn btn-sm btn-secondary fu-preset-btn" onclick="selectFollowupPreset(30, this)" style="font-size:0.72rem; padding:6px 4px;">1 mois</button>
                        <button type="button" class="btn btn-sm btn-secondary fu-preset-btn" onclick="selectFollowupPreset(60, this)" style="font-size:0.72rem; padding:6px 4px;">2 mois</button>
                        <button type="button" class="btn btn-sm btn-secondary fu-preset-btn" onclick="selectFollowupPreset(90, this)" style="font-size:0.72rem; padding:6px 4px;">3 mois</button>
                        <button type="button" class="btn btn-sm btn-secondary fu-preset-btn" onclick="selectFollowupPreset('custom', this)" style="font-size:0.72rem; padding:6px 4px;">Date libre</button>
                    </div>
                    <input type="date" id="fu-custom-date" class="form-input" style="display:none; width:100%; box-sizing:border-box; background:rgba(0,0,0,0.3); border:1px solid rgba(255,255,255,0.15); color:#F8FAFC; border-radius:8px; padding:8px; font-size:0.8rem;">
                    <input type="hidden" id="fu-selected-delay" value="14">
                </div>

                <div>
                    <label style="display:block; font-size:0.75rem; color:#94A3B8; margin-bottom:6px; font-weight:600;">Motif du suivi :</label>
                    <input type="text" id="fu-reason-input" class="form-input" placeholder="ex: Prospect en vacances jusqu'à mi-novembre" value="Relance convenue avec le prospect" style="width:100%; box-sizing:border-box; background:rgba(0,0,0,0.3); border:1px solid rgba(255,255,255,0.15); color:#F8FAFC; border-radius:8px; padding:8px 10px; font-size:0.8rem;">
                </div>

                <div>
                    <label style="display:block; font-size:0.75rem; color:#94A3B8; margin-bottom:6px; font-weight:600;">Notes contextuelles pour l'IA (optionnel) :</label>
                    <textarea id="fu-context-input" class="form-input" rows="2" placeholder="ex: Était intéressé par l'agent IA, comparer avec son prestataire actuel." style="width:100%; box-sizing:border-box; background:rgba(0,0,0,0.3); border:1px solid rgba(255,255,255,0.15); color:#F8FAFC; border-radius:8px; padding:8px 10px; font-size:0.8rem; resize:none;"></textarea>
                </div>

                <div style="background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.25); border-radius: 8px; padding: 10px; font-size: 0.72rem; color: #6EE7B7; display:flex; gap:6px;">
                    <span class="material-icons" style="font-size:16px; flex-shrink:0;">info</span>
                    <span><strong>Exécution 100% Autonome :</strong> Le jour de l'échéance, l'IA composera un SMS ultra-personnalisé en tenant compte de l'historique et l'enverra directement au prospect dans son fuseau horaire légal.</span>
                </div>
            </div>

            <div style="padding: 14px 20px; background: rgba(0,0,0,0.25); border-top: 1px solid rgba(255,255,255,0.06); display: flex; justify-content: flex-end; gap: 8px;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('modal-schedule-followup').remove()">Annuler</button>
                <button type="button" class="btn btn-primary btn-sm" onclick="window.submitScheduleFollowup('${leadId}', '${escapeHtml(phone)}')">
                    <span class="material-icons" style="font-size:14px; margin-right:4px;">check</span> Confirmer le suivi autonome
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);

    window.selectFollowupPreset = function (days, btn) {
        document.querySelectorAll('.fu-preset-btn').forEach(b => {
            b.style.borderColor = '';
            b.style.color = '';
        });
        btn.style.borderColor = 'var(--gold)';
        btn.style.color = 'var(--gold)';

        const customInput = document.getElementById('fu-custom-date');
        const delayHidden = document.getElementById('fu-selected-delay');

        if (days === 'custom') {
            customInput.style.display = 'block';
            delayHidden.value = 'custom';
            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);
            customInput.min = tomorrow.toISOString().split('T')[0];
        } else {
            customInput.style.display = 'none';
            delayHidden.value = days;
        }
    };
};

window.submitScheduleFollowup = async function (leadId, phone) {
    const delayVal = document.getElementById('fu-selected-delay')?.value || '14';
    const customDate = document.getElementById('fu-custom-date')?.value || '';
    const reason = document.getElementById('fu-reason-input')?.value?.trim() || 'Suivi convenu';
    const contextNote = document.getElementById('fu-context-input')?.value?.trim() || '';

    let payload = {
        leadId,
        phoneNumber: phone,
        reason,
        contextNote,
        createdBy: 'crm_manual'
    };

    if (delayVal === 'custom') {
        if (!customDate) {
            if (window.showToast) window.showToast('Veuillez sélectionner une date.', 'warning');
            return;
        }
        payload.targetDate = customDate;
    } else {
        payload.delayDays = parseInt(delayVal, 10);
    }

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const res = await fetch(`${API_BASE}/api/followups/schedule`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (data.success) {
            document.getElementById('modal-schedule-followup')?.remove();
            if (window.showToast) window.showToast(`✦ Suivi IA programmé pour le ${data.scheduledForDisplay} !`, 'success');
            if (window.loadLeadAutonomousFollowup) {
                window.loadLeadAutonomousFollowup(leadId);
            }
        } else {
            if (window.showToast) window.showToast(`Erreur : ${data.error || 'Échec de planification'}`, 'danger');
        }
    } catch (e) {
        console.error('Error submitting followup:', e);
        if (window.showToast) window.showToast(`Erreur réseau : ${e.message}`, 'danger');
    }
};

window.cancelAutonomousFollowup = async function (followupId, leadId) {
    if (!window.showConfirmModal) {
        return;
    }

    window.showConfirmModal({
        title: 'Annuler le suivi IA',
        message: 'Êtes-vous certain de vouloir annuler ce suivi automatique ? L\'IA n\'enverra aucun message au prospect.',
        confirmText: 'Oui, annuler',
        cancelText: 'Retour',
        onConfirm: async () => {
            try {
                const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
                const res = await fetch(`${API_BASE}/api/followups/${followupId}/cancel`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({ reason: 'Annulé depuis le CRM' })
                });
                const data = await res.json();
                if (data.success) {
                    if (window.showToast) window.showToast('Suivi IA annulé avec succès.', 'info');
                    if (window.loadLeadAutonomousFollowup) {
                        window.loadLeadAutonomousFollowup(leadId);
                    }
                }
            } catch (e) {
                if (window.showToast) window.showToast(`Erreur: ${e.message}`, 'danger');
            }
        }
    });
};

window.executeAutonomousFollowupNow = async function (followupId, leadId) {
    if (!window.showConfirmModal) {
        return;
    }

    window.showConfirmModal({
        title: '⚡ Exécuter le suivi IA maintenant (Mode Réel)',
        message: 'L\'IA va immédiatement générer un SMS contextuel et l\'envoyer en direct sur le mobile du prospect via Twilio/Telnyx. Confirmer l\'envoi ?',
        confirmText: 'Oui, envoyer maintenant',
        cancelText: 'Annuler',
        onConfirm: async () => {
            if (window.showToast) window.showToast('Génération et envoi du SMS par l\'IA...', 'info');
            try {
                const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
                const res = await fetch(`${API_BASE}/api/followups/${followupId}/execute-now`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${token}`
                    }
                });
                const data = await res.json();
                if (data.success) {
                    if (window.showToast) window.showToast(`✓ SMS IA envoyé : "${data.sentMessage}"`, 'success');
                    if (window.loadLeadAutonomousFollowup) {
                        window.loadLeadAutonomousFollowup(leadId);
                    }
                } else {
                    if (window.showToast) window.showToast(`Échec: ${data.error || 'Erreur d\'envoi'}`, 'danger');
                }
            } catch (e) {
                if (window.showToast) window.showToast(`Erreur: ${e.message}`, 'danger');
            }
        }
    });
};

// --- TIMER LOGIC ---

window.startLoadTimer = () => {
    window.previewLoadStart = Date.now();
    const display = document.getElementById('load-time-display');
    if (display) {
        display.innerText = 'Loading...';
        display.style.color = 'var(--text-muted)';
    }
};

window.finishLoadTimer = () => {
    if (!window.previewLoadStart) return;
    const duration = Date.now() - window.previewLoadStart;
    const display = document.getElementById('load-time-display');
    if (display) {
        display.innerText = (duration / 1000).toFixed(2) + 's';
        display.style.fontWeight = 'bold';
        if (duration < 1000) display.style.color = 'var(--success)';
        else if (duration < 3000) display.style.color = 'var(--gold)';
        else display.style.color = 'var(--danger)';
    }
};

window.setPreviewSrc = (url, tabEl, type) => {
    // Update active tab
    document.querySelectorAll('.preview-tab').forEach(t => t.classList.remove('active'));
    tabEl.classList.add('active');

    // Toggle toolbar visibility (only show for website)
    const toolbar = document.getElementById('device-toolbar');
    if (toolbar) toolbar.style.display = type === 'website' ? 'flex' : 'none';

    // Reset to Desktop mode when switching tabs? Optional, but safer.
    if (type !== 'website') {
        setPreviewMode('desktop', null);
    }

    // Update iframe
    const frame = document.querySelector('.preview-frame');
    if (frame) {
        if (type === 'website') startLoadTimer();
        frame.src = url;
    }
};

window.reloadPreview = () => {
    const frame = document.querySelector('.preview-frame');
    if (frame && frame.src) {
        startLoadTimer();
        try {
            const url = new URL(frame.src);
            url.searchParams.set('erp_reload', Date.now()); // Cache buster
            frame.src = url.toString();
        } catch (e) {
            frame.src = frame.src; // Fallback simple reload
        }
    }
};

window.setCustomWidth = (val) => {
    const wrapper = document.getElementById('iframe-wrapper');
    const display = document.getElementById('width-display');

    // Deselect buttons
    document.querySelectorAll('.device-btn').forEach(b => b.classList.remove('active'));

    if (wrapper) {
        wrapper.className = 'preview-frame-wrapper preview-mode-custom';
        wrapper.style.width = val + 'px';
        if (display) display.innerText = val + 'px';
    }
};

window.setPreviewMode = (mode, btnEl) => {
    // Update Active Buttons
    if (btnEl) {
        document.querySelectorAll('.device-btn').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
    } else {
        // Find desktop button and activate it if btnEl is null (reset)
        const desktopBtn = document.querySelectorAll('.device-btn')[2];
        if (desktopBtn) {
            document.querySelectorAll('.device-btn').forEach(b => b.classList.remove('active'));
            desktopBtn.classList.add('active');
        }
    }

    // Update Wrapper Class & Reset Inline Width
    const wrapper = document.getElementById('iframe-wrapper');
    const display = document.getElementById('width-display');
    const slider = document.querySelector('.dev-slider');

    if (wrapper) {
        wrapper.style.width = ''; // Clear custom inline width
        wrapper.className = `preview-frame-wrapper preview-mode-${mode}`;

        let widthVal = '100%';
        let pixelWidth = 1200; // default for slider

        if (mode === 'mobile') { widthVal = '375px'; pixelWidth = 375; }
        if (mode === 'tablet') { widthVal = '768px'; pixelWidth = 768; }

        if (display) display.innerText = widthVal;

        // Sync slider
        if (slider) {
            slider.value = pixelWidth;
        }

        // --- RELOAD SCREENSHOT IF ACTIVE ---
        // If we are viewing a screenshot (mShots), we must reload it with the new width 
        // so the server renders the correct responsiveness.
        const frame = document.querySelector('.preview-frame');
        if (frame && frame.src.includes('mshots')) {
            // Parse the original site URL from the mshots URL
            // Format: .../v1/ENCODED_URL?w=...
            try {
                const parts = frame.src.split('/v1/');
                if (parts.length > 1) {
                    const baseUrlAndQuery = parts[1];
                    const encodedTarget = baseUrlAndQuery.split('?')[0]; // Just the url part

                    // Construct new mShots URL with new width
                    const newScreenshotUrl = `https://s0.wordpress.com/mshots/v1/${encodedTarget}?w=${pixelWidth}&h=900`;

                    console.log('Reloading Screenshot for Device Width:', pixelWidth);
                    frame.src = newScreenshotUrl;

                    if (window.startLoadTimer) window.startLoadTimer();
                }
            } catch (e) {
                console.warn("Failed to update screenshot width", e);
            }
        }
    }
};

window.toggleScreenshotMode = (url) => {
    const wrapper = document.getElementById('iframe-wrapper');
    const frame = document.querySelector('.preview-frame');

    if (frame && wrapper && url) {
        startLoadTimer();
        // WordPress mShots API
        let screenshotUrl = `https://s0.wordpress.com/mshots/v1/${encodeURIComponent(url)}?w=1280&h=960`;

        if (frame.src.includes('mshots')) {
            // Revert to Live
            console.log('Reverting to Live Iframe');
            frame.src = url;
        } else {
            // Switch to Screenshot
            console.log('Switching to Screenshot Mode');
            frame.src = screenshotUrl;
        }

        // Brief timeout to "finish" loading since mshots is fast or returns immediately
        setTimeout(finishLoadTimer, 1500);
    }
};


// --- ACTION LOGIC ---

// ... Rest of status update logic (same as before) ...

function getStatusColor(status) {
    switch (status) {
        case 'NEW': return 'var(--gold)';
        case 'APPROVED': return 'var(--success)';
        case 'REJECTED': return 'var(--danger)';
        default: return 'var(--border)';
    }
}

function renderActionButtons(id, status) {
    if (status === 'NEW') {
        return ''; // Buttons removed from list view as requested
    }
    if (status === 'APPROVED') {
        return ''; // Queue removed
    }
    return '';
}

window.updateLeadStatus = async (id, newStatus, category = null) => {
    try {
        const normStatus = String(newStatus || '').toUpperCase().trim();
        const shouldStopSequence = [
            'REJECTED',
            'ARCHIVED',
            'CLIENT',
            'MEETING_SCHEDULED',
            'MEETING SCHEDULED',
            'INTERESTED',
            'REPLIED',
            'EXCLUDED / FRANCHISE',
            'EXCLUDED_FRANCHISE'
        ].includes(normStatus);

        const nowIso = new Date().toISOString();
        let updateData = {
            status: normStatus === 'EXCLUDED / FRANCHISE' ? 'Excluded / Franchise' : normStatus,
            updated_at: nowIso,
            updatedAt: nowIso
        };

        if (category) {
            updateData.lead_quality_category = category;
        }

        if (shouldStopSequence) {
            updateData.nextStepDue = null;
            updateData.nextStepNumber = null;
            updateData.sequenceStatus = (normStatus === 'MEETING_SCHEDULED' || normStatus === 'MEETING SCHEDULED')
                ? 'STOPPED_MEETING'
                : ((normStatus === 'INTERESTED' || normStatus === 'REPLIED') ? 'STOPPED_REPLIED' : 'STOPPED_MANUAL');

            // Also stop active sequence instance on backend (non-blocking)
            (async () => {
                try {
                    const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
                    await fetch(`${API_BASE}/api/sequences/stop`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({ leadId: id })
                    });
                } catch (_) { }
            })();
        }

        const ref = doc(db, "leads", id);
        await updateDoc(ref, updateData);

        // Update local cache across all memory layers
        syncLeadInAllCaches(id, updateData);
        updateFilterCounts(industryScoped(masterLeadsCache));

        // Trigger sequence enrollment if manually approved on a mobile number
        if (normStatus === 'APPROVED' && window.isMasterAutoSmsEnabled !== false) {
            const targetLead = (masterLeadsCache || []).find(l => l.id === id);
            if (targetLead && targetLead.phone_type === 'mobile' && !targetLead.sequenceStatus) {
                window.enrollLeadSequenceFromRow(id, true);
            }
        }

        window.showToast ? window.showToast(`Statut mis à jour : ${getStatusConfig(updateData.status).label}`, "success") : null;

        // Close overlay if open
        window.closeLeadDetailOverlay();

        // Refresh list
        const activeBtn = document.querySelector('button[data-filter].btn-primary');
        if (activeBtn) activeBtn.click();

    } catch (e) {
        console.error('Error updating status:', e);
        window.showToast ? window.showToast("Erreur lors de la mise à jour du statut", "error") : null;
    }
};

// --- LEAD ASSIGNMENT ---
window.openAssignModal = async (leadId) => {
    // We reuse the audit-modal-host for convenience or create a new one
    let host = document.getElementById('audit-modal-host');

    const options = await getTeamDropdownOptions();

    host.innerHTML = `
        <div class="crm-modal-overlay" onclick="document.getElementById('audit-modal-host').innerHTML=''">
            <div class="crm-modal-content" style="max-width:400px;" onclick="event.stopPropagation()">
                <div class="crm-modal-header">
                    <div class="text-h">Assign Lead</div>
                    <button class="icon-btn" onclick="document.getElementById('audit-modal-host').innerHTML=''"><span class="material-icons">close</span></button>
                </div>
                <div class="crm-modal-body">
                    <input type="hidden" id="assign-lead-id" value="${leadId}">
                    <div class="form-group">
                        <label class="form-label">Select Sales Agent</label>
                        <select id="assign-agent-select" class="form-input" style="background:var(--bg-dark); color:white;">
                            ${options}
                        </select>
                    </div>
                    <button class="btn btn-primary btn-block mt-3" onclick="assignLead()">Confirm Assignment</button>
                </div>
            </div>
        </div>
    `;
};

window.assignLead = async () => {
    const leadId = document.getElementById('assign-lead-id').value;
    const select = document.getElementById('assign-agent-select');
    const agentId = select.value;
    const agentName = select.options[select.selectedIndex].text;

    if (!agentId) return;

    try {
        await updateDoc(doc(db, "leads", leadId), {
            assigned_to: agentId,
            assigned_to_name: agentName, // Storing name for easier display
            updated_at: new Date().toISOString()
        });

        document.getElementById('audit-modal-host').innerHTML = ''; // Close modal
        window.closeLeadDetailOverlay();

        // Refresh list
        const activeBtn = document.querySelector('button[data-filter].btn-primary');
        if (activeBtn) activeBtn.click();

    } catch (e) {
        console.error(e);
        window.showToast('Erreur lors de la mise à jour du statut', 'error');
    }
};

window.handleCSVImport = async (input) => {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    const reader = new FileReader();

    reader.onload = async (e) => {
        const text = e.target.result;
        const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        if (lines.length < 2) {
            window.showToast("Le fichier CSV semble vide.", "warn");
            return;
        }

        const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/"/g, ''));

        // Simple mapping helper
        const findIdx = (keywords) => headers.findIndex(h => keywords.some(k => h.includes(k)));

        const idxName = findIdx(['name', 'business', 'company', 'lead']);
        const idxEmail = findIdx(['email', 'mail']);
        const idxPhone = findIdx(['phone', 'tel', 'mobile', 'cell']);
        const idxWeb = findIdx(['web', 'url', 'site']);
        const idxAddr = findIdx(['address', 'location', 'city']);
        const idxCat = findIdx(['category', 'industry', 'type']);

        if (idxName === -1) {
            window.showToast("Colonne 'Name' ou 'Business Name' introuvable dans le CSV.", "error");
            return;
        }

        let addedCount = 0;
        const confirmMsg = `Found ${lines.length - 1} rows. Importing...`;
        console.log(confirmMsg);

        // Inform user it started
        const btn = document.querySelector('.btn-secondary');
        if (btn && btn.innerText.includes('Import')) btn.innerText = 'Importing...';

        for (let i = 1; i < lines.length; i++) {
            // Split by comma ignoring quoted commas
            const cols = lines[i].split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(c => c.trim().replace(/^"|"$/g, ''));

            const leadData = {
                business_name: cols[idxName] || 'Unknown',
                email: idxEmail > -1 ? (cols[idxEmail] || '') : '',
                phone: idxPhone > -1 ? (cols[idxPhone] || '') : '',
                website: idxWeb > -1 ? (cols[idxWeb] || '') : '',
                address: idxAddr > -1 ? (cols[idxAddr] || '') : '',
                category: idxCat > -1 ? (cols[idxCat] || 'Imported') : 'Imported',
                status: 'NEW', // Default status
                rating: 0,
                reviews: 0,
                source: 'CSV Import',
                created_at: new Date().toISOString()
            };

            try {
                await addDoc(collection(db, "leads"), leadData);
                addedCount++;
            } catch (err) {
                console.error("Error adding row " + i, err);
            }
        }

        window.showToast(`${addedCount} leads importés avec succès !`, "success");
        input.value = ''; // Reset
        if (btn && btn.innerText === 'Importing...') btn.innerHTML = '<span class="material-icons" style="font-size:1.1rem;">upload_file</span> Import CSV';

        // Reload leads (New status)
        const newFilterBtn = document.querySelector('button[data-filter="NEW"]');
        if (newFilterBtn) newFilterBtn.click();
    };

    reader.readAsText(file);
};


window.openImportModal = () => {
    let host = document.getElementById('import-modal-host');
    if (!host) {
        host = document.createElement('div');
        host.id = 'import-modal-host';
        document.body.appendChild(host);
    }

    host.innerHTML = `
        <div class="crm-modal-overlay" onclick="this.parentElement.remove()">
            <div class="crm-modal-content" style="max-width:500px;" onclick="event.stopPropagation()">
                <div class="crm-modal-header">
                    <div class="text-h">Import Leads CSV</div>
                    <button class="icon-btn" onclick="document.getElementById('import-modal-host').remove()"><span class="material-icons">close</span></button>
                </div>
                <div class="crm-modal-body">
                    <p class="text-muted mb-2">Import leads in bulk by uploading a CSV file.</p>
                    <p class="text-muted text-sm mb-4">Your CSV <b>must</b> contain a header row with the following columns (flexible naming):</p>
                    
                    <ul class="text-sm text-muted" style="margin-bottom:1.5rem; line-height:1.6;">
                        <li><b class="text-gold">Business Name</b> (Required)</li>
                        <li>Email</li>
                        <li>Phone / Tel</li>
                        <li>Website</li>
                        <li>Address</li>
                        <li>Category / Industry</li>
                    </ul>
                    
                    <div style="background:var(--bg-dark); padding:1rem; border-radius:6px; border:1px solid var(--border); font-family:monospace; font-size:0.8rem; color:var(--text-muted); margin-bottom:1.5rem;">
                        Business Name, Email, Phone, Website, Category<br>
                        <span style="color:var(--gold);">Acme Inc</span>, contact@acme.com, 555-0123, acme.com, Tech<br>
                        <span style="color:var(--gold);">Dental Care</span>, info@dental.com, 555-0987, dental.com, Health
                    </div>
                </div>
                <div style="display:flex !important; justify-content:center !important; align-items:center !important; gap:15px; margin-top:2rem; width:100%; border-top:1px solid rgba(255,255,255,0.1); padding-top:1rem;">
                    <button class="btn btn-secondary" onclick="document.getElementById('import-modal-host').remove()">Cancel</button>
                    <button class="btn btn-primary" onclick="document.getElementById('csv-file-input').click(); document.getElementById('import-modal-host').remove()">Select CSV File</button>
                </div>
            </div>
        </div>
    `;
};

// --- EMAIL COMPOSER ---
window.emailTemplates = {
    general: {
        subject: "Regarding {name} - Opportunity",
        body: "Hi there,\n\nI came across {name} and was impressed by what I saw. I'd love to connect and discuss how we can help you grow.\n\nBest,\nThe Team"
    },
    audit: {
        subject: "Free Website Audit for {name}",
        body: "Hi there,\n\nI was looking at the {name} website and noticed a few areas that could be improved for better conversions. Would you be open to receiving a free audit report?\n\nCheers,\nThe Team"
    },
    seo: {
        subject: "SEO Proposal for {name}",
        body: "Hello,\n\nWe specialize in helping businesses like {name} rank higher on Google. Are you currently taking on new clients? Let me know if you are interested in a quick chat.\n\nBest,\nThe Team"
    },
    followup: {
        subject: "Following up: {name}",
        body: "Hi there,\n\nI'm just following up on my previous email. I'd love to hear your thoughts when you have a moment.\n\nThanks,\nThe Team"
    }
};

window.applyEmailTemplate = (templateKey, companyName) => {
    if (!templateKey) return;
    const template = window.emailTemplates[templateKey];
    if (template) {
        document.getElementById('email-subject').value = template.subject.replace(/{name}/g, companyName);
        document.getElementById('email-body').value = template.body.replace(/{name}/g, companyName);
    }
};

window.openEmailComposer = (email, name) => {
    // Only open if email exists
    if (!email || email === 'undefined') {
        window.showToast("Aucune adresse courriel valide pour ce prospect.", "warn");
        return;
    }

    const modalId = 'email-composer-modal';
    let modal = document.getElementById(modalId);

    if (modal) modal.remove();

    // Default template
    const defaultSubject = window.emailTemplates.general.subject.replace(/{name}/g, name);
    const defaultBody = window.emailTemplates.general.body.replace(/{name}/g, name);

    const html = `
    <div id="${modalId}" class="modal-overlay" style="display:flex; align-items:center; justify-content:center; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); z-index:2000;">
        <div class="card" style="width:600px; max-width:95vw; background:#15171C; border:1px solid #333;">
             <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; border-bottom:1px solid #333; padding-bottom:1rem;">
                <div class="text-h">New Message to <span class="text-gold">${escapeHtml(name)}</span></div>
                <button class="btn btn-sm" onclick="document.getElementById('${modalId}').remove()">✕</button>
            </div>
            
            <div class="form-group" style="display:flex; gap: 10px; align-items: flex-end;">
                <div style="flex:1;">
                    <label class="form-label" for="email-template-select">Template:</label>
                    <select id="email-template-select" class="form-input" onchange="applyEmailTemplate(this.value, '${escapeHtml(name)}')">
                        <option value="general">General Interest</option>
                        <option value="audit">Free Audit Offer</option>
                        <option value="seo">SEO Proposal</option>
                        <option value="followup">Follow Up</option>
                    </select>
                </div>
                <div style="flex:1;">
                    <label class="form-label" for="email-to">To:</label>
                    <input type="text" id="email-to" class="form-input" value="${email}" disabled style="opacity:0.7;">
                </div>
            </div>

            <div class="form-group">
                <label class="form-label" for="email-subject">Subject:</label>
                <input type="text" id="email-subject" class="form-input" value="${escapeHtml(defaultSubject)}">
            </div>

            <div class="form-group">
                <label class="form-label" for="email-body">Message:</label>
                <textarea id="email-body" class="form-input" rows="8" style="resize:vertical;">${escapeHtml(defaultBody)}</textarea>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:1rem;">
                <button class="btn" onclick="document.getElementById('${modalId}').remove()">Discard</button>
                <button class="btn btn-primary" onclick="sendLeadEmail('${email}')">Send Message</button>
            </div>
        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', html);
};

window.sendLeadEmail = async (toEmail) => {
    const subject = document.getElementById('email-subject').value;
    const body = document.getElementById('email-body').value;
    const btn = document.querySelector('#email-composer-modal .btn-primary');

    if (!subject || !body) {
        showToast("Please fill in subject and message.", "error");
        return;
    }

    btn.innerText = "Sending...";
    btn.disabled = true;

    try {
        const user = auth.currentUser;
        if (!user) throw new Error("You must be logged in.");

        const token = await user.getIdToken();

        const response = await fetch(`${API_BASE}/api/send-email`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ to: toEmail, subject, body })
        });

        const data = await response.json();

        if (!data.success) throw new Error(data.message || data.error || 'Failed to send.');

        showToast("Email sent successfully!", "success");
        document.getElementById('email-composer-modal').remove();

    } catch (error) {
        console.error(error);
        showToast("Error sending email: " + error.message, "error");
        btn.innerText = "Send Message";
        btn.disabled = false;
    }
};

// --- LEAD LANGUAGE DETECTION (DEFAULT ENGLISH, FRENCH FOR QUEBEC / FRANCOPHONE) ---
export function detectLeadLanguage(lead = {}) {
    const explicitLang = lead.preferredLanguage || lead.language || lead.lang;
    if (explicitLang) {
        return String(explicitLang).toLowerCase().startsWith('fr') ? 'fr' : 'en';
    }

    const bizName = String(lead.business_name || lead.company || lead.name || '').trim();
    const cleanBiz = bizName.toLowerCase();

    // 1. Explicit French business naming patterns
    const frPatterns = /\b(clinique|rénovation|renovation|plomberie|toiture|menuiserie|électricien|electricite|avocat|notaire|comptable|esthétique|esthetique|coiffure|boutique|chiropratique|santé|sante|dentaire|ébénisterie|paysagiste)\b/i;
    if (frPatterns.test(cleanBiz)) {
        return 'fr';
    }

    // 2. Clear English naming patterns or English possessive (e.g. Sasha's colors, Bob's Barbershop)
    const enPatterns = /\b(colors|colour|barbershop|bakery|cleaning|landscaping|roofing|plumbing|auto repair|beauty|lounge|studio|tattoo|fitness|wellness|spa|designs|consulting|nails|lashes|hair|barber)\b/i;
    const hasEnglishPossessive = /^[a-zA-Z0-9]+'s\s+[a-zA-Z]/i.test(bizName);
    if ((hasEnglishPossessive || enPatterns.test(cleanBiz)) && !frPatterns.test(cleanBiz)) {
        return 'en';
    }

    const prov = String(lead.province || lead.state || '').trim().toUpperCase();
    const city = String(lead.city || '').trim().toLowerCase();
    const address = String(lead.address || lead.formattedAddress || '').toUpperCase();
    const postal = String(lead.postal_code || lead.postalCode || '').trim().toUpperCase();
    const cleanPhone = String(lead.phone || '').replace(/[^\d]/g, '');

    // 3. Quebec Province
    if (prov === 'QC' || prov === 'QUEBEC' || prov === 'QUÉBEC' ||
        address.includes(' QC ') || address.includes(', QC') || address.includes('QUEBEC') || address.includes('QUÉBEC')) {
        return 'fr';
    }
    // 4. Quebec FSA Postal Code (G, H, J)
    if (/^[GHJ]\d[A-Z]/.test(postal)) {
        return 'fr';
    }
    // 5. Quebec NPAs Area Codes
    if (cleanPhone.length >= 10) {
        const areaCode = cleanPhone.length === 11 && cleanPhone.startsWith('1')
            ? cleanPhone.slice(1, 4)
            : cleanPhone.slice(0, 3);
        const qcAreaCodes = ['418', '581', '367', '514', '438', '450', '579', '819', '873'];
        if (qcAreaCodes.includes(areaCode)) {
            return 'fr';
        }
    }
    // 6. Quebec Municipalities
    const qcCities = [
        'montréal', 'montreal', 'québec', 'quebec', 'laval', 'gatineau', 'longueuil', 'sherbrooke',
        'lévis', 'levis', 'saguenay', 'trois-rivières', 'trois-rivieres', 'terrebonne', 'saint-jean-sur-richelieu',
        'brossard', 'repentigny', 'drummondville', 'saint-jérôme', 'saint-jerome', 'granby', 'blainville',
        'mirabel', 'shawinigan', 'rimouski', 'victoriaville', 'rouyn-noranda', 'châteauguay', 'saint-hyacinthe',
        'magog', 'val-d-or', 'alma', 'baie-comeau', 'sept-îles', 'deschambault'
    ];
    if (qcCities.some(c => city.includes(c))) {
        return 'fr';
    }
    // 7. DEFAULT: English for all other Canada provinces and all US states!
    return 'en';
}
window.detectLeadLanguage = detectLeadLanguage;

// --- TWILIO AI SMS OUTREACH MODAL & ACTIONS ---
window.openSmsOutreachModal = (leadId, phone, name, preferredLang = null) => {
    const modalId = 'sms-outreach-modal';
    let modal = document.getElementById(modalId);
    if (modal) modal.remove();

    const lead = leadId && window.allLeadsCache ? window.allLeadsCache.find(l => l.id === leadId) : null;
    const isLandline = lead && (lead.phone_type === 'landline' || lead.sms_eligible === false);
    const carrierName = lead ? (lead.carrier_name || lead.phone_carrier || 'Ligne Fixe') : '';
    const pClean = (phone || (lead && lead.phone) || '').replace(/\D/g, '');
    const isCanadian = !lead ? true : (lead.country === 'Canada' || lead.country === 'CA' || /^(?:204|226|236|249|250|289|306|343|365|367|368|403|416|418|428|431|437|438|450|506|514|519|548|579|581|584|587|604|613|639|647|672|683|705|709|742|753|778|780|782|807|819|825|867|873|879|902|905)/.test(pClean.startsWith('1') ? pClean.slice(1) : pClean));

    let isFr = false;
    if (preferredLang) {
        isFr = String(preferredLang).toLowerCase().startsWith('fr');
    } else {
        isFr = detectLeadLanguage({ phone, name }) === 'fr';
    }
    const defaultPhone = phone || '';
    const rawName = (name || (lead && (lead.business_name || lead.company || lead.name)) || '').trim();
    const cleanName = rawName.split('|')[0].split(' - ')[0].trim();
    const safeName = cleanName.replace(/"/g, '&quot;');

    const caBadge = `Solutions Quasar Inc. &bull; <strong style="color:#60A5FA; display:inline-flex; align-items:center; gap:4px;"><span style="background:rgba(96,165,250,0.18); border:1px solid rgba(96,165,250,0.4); border-radius:4px; padding:1px 6px; font-size:10px; font-weight:700;">🇨🇦 CA</span> Twilio : +1 (819) 300-2831</strong>`;
    const usBadge = `Solutions Quasar Inc. &bull; <strong style="color:var(--gold); display:inline-flex; align-items:center; gap:4px;"><span style="background:rgba(223,165,58,0.18); border:1px solid rgba(223,165,58,0.4); border-radius:4px; padding:1px 6px; font-size:10px; font-weight:700;">🇺🇸 USA</span> Telnyx : +1 (832) 743-6292</strong>`;

    const html = `
    <div id="${modalId}" class="modal-overlay" style="display:flex; align-items:center; justify-content:center; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(11, 13, 16, 0.85); z-index:2200; backdrop-filter: blur(6px); padding:1rem;">
        <div class="card" style="width:580px; max-width:95vw; background:#14171D; border:1px solid rgba(223,165,58,0.3); box-shadow: 0 25px 60px rgba(0,0,0,0.8); border-radius:14px; overflow:hidden;">
            <div style="background:#181C24; padding: 1.2rem 1.5rem; border-bottom: 1px solid rgba(255,255,255,0.08); display:flex; justify-content:space-between; align-items:center;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:34px; height:34px; border-radius:8px; background:rgba(223,165,58,0.12); color:var(--gold); display:flex; align-items:center; justify-content:center;">
                        ${SVG_ICONS.sms}
                    </div>
                    <div>
                        <div class="text-h" style="font-size:1.05rem; margin:0; color:#FFFFFF;">Outreach SMS IA</div>
                        <div id="sms-modal-sender-badge" class="text-xs text-muted">${isCanadian ? caBadge : usBadge}</div>
                    </div>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                    <button class="btn btn-xs btn-outline-gold" onclick="window.openSmsConfigModal()" style="display:flex; align-items:center; gap:5px; font-weight:600; padding:3px 10px; font-size:0.75rem;" title="Modifier le prompt système et la documentation d'entreprise">
                        ${SVG_ICONS.settings} Prompt & Docs
                    </button>
                    <button class="btn icon-btn" onclick="document.getElementById('${modalId}').remove()" style="background:transparent; border:none; color:var(--text-muted); cursor:pointer;">
                        ${SVG_ICONS.close}
                    </button>
                </div>
            </div>

            <div style="padding: 1.5rem; display:flex; flex-direction:column; gap:14px;">
                ${isLandline ? `
                <div style="background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.35); border-radius:8px; padding:10px 14px; display:flex; align-items:flex-start; gap:10px; color:#FCA5A5; font-size:0.8rem;">
                    <span style="font-size:1.3rem; line-height:1;">☎️</span>
                    <div>
                        <strong style="color:#F87171;">Ligne Fixe Détectée (${escapeHtml(carrierName)})</strong><br>
                        <span style="opacity:0.9;">Ce numéro est un téléphone fixe d'entreprise. Les SMS ne peuvent pas être délivrés aux téléphones fixes et seront rejetés par l'opérateur telecom. Privilégiez un appel direct ou Gmail.</span>
                    </div>
                </div>
                ` : ''}

                ${isCanadian && lead?.casl?.status === 'ELIGIBLE' ? `
                <div style="background:rgba(34,197,94,0.08); border:1px solid rgba(34,197,94,0.25); border-radius:8px; padding:8px 12px; display:flex; align-items:center; gap:8px; color:#4ADE80; font-size:0.75rem;">
                    <span class="material-icons" style="font-size:16px;">verified</span>
                    <span><strong>Conforme LCAP / CASL :</strong> Numéro publié bien en vue sur le site officiel sans restriction. Preuve archivée.</span>
                </div>
                ` : (isCanadian && lead?.casl?.status === 'INELIGIBLE' ? `
                <div style="background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.35); border-radius:8px; padding:8px 12px; display:flex; align-items:center; gap:8px; color:#F87171; font-size:0.75rem;">
                    <span class="material-icons" style="font-size:16px;">block</span>
                    <span><strong>Attention LCAP / CASL :</strong> Mention de refus de sollicitation détectée sur le site de l'entreprise. Envoi risqué.</span>
                </div>
                ` : (isCanadian && lead?.casl?.status === 'REVIEW' ? `
                <div style="background:rgba(234,179,8,0.08); border:1px solid rgba(234,179,8,0.25); border-radius:8px; padding:8px 12px; display:flex; align-items:center; gap:8px; color:#FACC15; font-size:0.75rem;">
                    <span class="material-icons" style="font-size:16px;">warning</span>
                    <span><strong>LCAP / CASL en attente :</strong> Numéro non repéré dans le texte officiel. Vérification recommandée avant l'envoi.</span>
                </div>
                ` : ''))}
                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px;">
                    <div class="form-group" style="margin:0;">
                        <label class="form-label text-xs uppercase text-muted font-bold" style="margin-bottom:4px;">Destinataire (Téléphone) *</label>
                        <input type="text" id="sms-to" class="form-input" value="${defaultPhone}" placeholder="+1 819 123 4567" style="background:#0F1217; border-color:rgba(255,255,255,0.1); height:36px; font-size:0.85rem;">
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label class="form-label text-xs uppercase text-muted font-bold" style="margin-bottom:4px;">Contact / Entreprise</label>
                        <input type="text" id="sms-name" class="form-input" value="${safeName}" placeholder="Nom du contact ou commerce" style="background:#0F1217; border-color:rgba(255,255,255,0.1); height:36px; font-size:0.85rem;">
                    </div>
                </div>

                <div style="display:grid; grid-template-columns: 1fr 1.5fr; gap:12px;">
                    <div class="form-group" style="margin:0;">
                        <label class="form-label text-xs uppercase text-muted font-bold" style="margin-bottom:4px;">Langue du SMS</label>
                        <select id="sms-language" class="form-input" style="background:#0F1217; border-color:rgba(255,255,255,0.1); height:38px; font-size:0.85rem; line-height:1.2;">
                            <option value="fr" ${isFr ? 'selected' : ''}>Français (French)</option>
                            <option value="en" ${!isFr ? 'selected' : ''}>English (Anglais)</option>
                        </select>
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label class="form-label text-xs uppercase text-muted font-bold" style="margin-bottom:4px;">Angle d'Accroche IA</label>
                        <select id="sms-angle" class="form-input" style="background:#0F1217; border-color:rgba(255,255,255,0.1); height:38px; font-size:0.85rem; line-height:1.2;">
                            <option value="client_inquiry" selected>🤝 Découverte : Activité & Nouveaux clients (Sans vente)</option>
                            <option value="audit">Offre d'Audit IA Gratuit</option>
                            <option value="general">Prise de contact & Partenariat</option>
                            <option value="website_upgrade">Modernisation Site & Automatisations</option>
                            <option value="follow_up">Relance / Suivi rapide</option>
                        </select>
                    </div>
                </div>

                <div class="form-group" style="margin:0;">
                    <label class="form-label text-xs uppercase text-muted font-bold" style="margin-bottom:4px;">Consignes Personnalisées pour l'IA (Optionnel)</label>
                    <input type="text" id="sms-custom-prompt" class="form-input" placeholder="ex: Mentionner leur quartier, demander si le gérant est dispo pour un bref appel" style="background:#0F1217; border-color:rgba(255,255,255,0.1); height:36px; font-size:0.85rem;">
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:2px;">
                    <label class="form-label text-xs uppercase text-gold font-bold" style="margin:0;">Message SMS (Prêt à l'envoi)</label>
                    <button class="btn btn-xs btn-outline-gold" id="btn-generate-ai-sms" onclick="window.generateAiSmsMessage()" style="display:flex; align-items:center; gap:4px; padding:3px 10px; font-size:0.75rem;">
                        ${SVG_ICONS.sparkles} Générer avec l'IA
                    </button>
                </div>

                <div class="form-group" style="position:relative; margin:0;">
                    <textarea id="sms-body" class="form-input" rows="4" style="resize:vertical; font-family:inherit; font-size:0.85rem; background:#0F1217; border-color:rgba(255,255,255,0.1);" placeholder="Cliquez sur 'Générer avec l'IA' ou écrivez votre message directement..." oninput="window.updateSmsCharCount()"></textarea>
                    <div id="sms-char-counter" class="text-xs text-muted" style="text-align:right; margin-top:4px;">0 / 160 caractères (1 SMS)</div>
                </div>

                <div class="text-xs text-muted" style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.06); border-radius:8px; padding:10px; font-size:0.73rem;">
                    <span class="text-gold font-bold">Approche 100% Humaine & Conversationnelle :</span> Ce SMS ne vend rien. Il demande si l'entreprise est active, si elle prend de nouveaux clients et propose un bref appel pour en savoir plus. <em>(Mention STOP retirée pour un ton direct d'humain à humain).</em>
                </div>
            </div>

            <div style="background:#181C24; padding: 1rem 1.5rem; border-top:1px solid rgba(255,255,255,0.08); display:flex; justify-content:flex-end; gap:10px; align-items:center;">
                <button class="btn btn-secondary btn-sm" onclick="document.getElementById('${modalId}').remove()" style="font-size:0.8rem;">Annuler</button>
                <button class="btn btn-primary btn-sm" id="btn-send-sms" onclick="window.sendSmsOutreach('${leadId || ''}')" style="display:flex; align-items:center; gap:6px; font-weight:600; padding:0 16px; font-size:0.82rem; box-shadow: 0 4px 15px rgba(223, 165, 58, 0.25);">
                    ${SVG_ICONS.send} <span>Envoyer le SMS</span>
                </button>
            </div>
        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', html);

    const phoneInput = document.getElementById('sms-to');
    const senderBadge = document.getElementById('sms-modal-sender-badge');
    if (phoneInput && senderBadge) {
        phoneInput.addEventListener('input', () => {
            const raw = phoneInput.value.replace(/\D/g, '');
            const digits = raw.startsWith('1') ? raw.slice(1) : raw;
            const isCa = /^(?:204|226|236|249|250|289|306|343|365|367|368|403|416|418|428|431|437|438|450|506|514|519|548|579|581|584|587|604|613|639|647|672|683|705|709|742|753|778|780|782|807|819|825|867|873|879|902|905)/.test(digits);
            senderBadge.innerHTML = isCa ? caBadge : usBadge;
        });
    }

    if (defaultPhone) {
        window.generateAiSmsMessage();
    }
};

window.updateSmsCharCount = () => {
    const textarea = document.getElementById('sms-body');
    const counter = document.getElementById('sms-char-counter');
    if (!textarea || !counter) return;
    const len = textarea.value.length;
    const segments = Math.ceil(len / 160) || 1;
    counter.innerHTML = `${len} / 160 caractères (${segments} SMS)`;
    if (len > 160) {
        counter.style.color = 'var(--warning)';
    } else {
        counter.style.color = 'var(--text-muted)';
    }
};

window.generateAiSmsMessage = async () => {
    const to = document.getElementById('sms-to')?.value.trim();
    const name = document.getElementById('sms-name')?.value.trim();
    const language = document.getElementById('sms-language')?.value || 'fr';
    const angle = document.getElementById('sms-angle')?.value || 'client_inquiry';
    const customPrompt = document.getElementById('sms-custom-prompt')?.value.trim();

    const genBtn = document.getElementById('btn-generate-ai-sms');
    const textarea = document.getElementById('sms-body');
    const originalText = genBtn ? genBtn.innerHTML : '';

    if (genBtn) {
        genBtn.innerHTML = '<span class="material-icons rotating" style="font-size:13px;">refresh</span> Génération...';
        genBtn.disabled = true;
    }

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sms/generate-outreach`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                name,
                company: name,
                language,
                angle,
                customPrompt
            })
        });

        const data = await resp.json();
        if (data.success && data.text) {
            textarea.value = data.text;
            window.updateSmsCharCount();
        } else {
            throw new Error(data.error || "Impossible de générer le SMS");
        }
    } catch (e) {
        console.error("SMS Generation Error:", e);
        if (textarea && !textarea.value) {
            if (language === 'en') {
                textarea.value = `Hi! Are you guys currently active and taking on new clients? Would love to learn more about your business—when's the best time for a quick call? Thanks, Ben`;
            } else {
                textarea.value = `Bonjour ! Êtes-vous toujours en activité et prenez-vous de nouveaux clients ? J'aimerais en savoir plus sur votre entreprise—quel serait le meilleur moment pour s'appeler ? Merci, Ben`;
            }
            window.updateSmsCharCount();
        } else {
            showToast(e.message, "error");
        }
    } finally {
        if (genBtn) {
            genBtn.innerHTML = originalText;
            genBtn.disabled = false;
        }
    }
};

window.sendSmsOutreach = async (leadId) => {
    const to = document.getElementById('sms-to')?.value.trim();
    const name = document.getElementById('sms-name')?.value.trim();
    const message = document.getElementById('sms-body')?.value.trim();
    const sendBtn = document.getElementById('btn-send-sms');

    if (!to) {
        return showToast("Veuillez saisir un numéro de téléphone valide.", "warning");
    }
    if (!message) {
        return showToast("Le message SMS ne peut pas être vide.", "warning");
    }

    const lead = leadId && window.allLeadsCache ? window.allLeadsCache.find(l => l.id === leadId) : null;
    if (lead && (lead.phone_type === 'landline' || lead.sms_eligible === false)) {
        return showToast(`Envoi impossible : Ce numéro est une ligne fixe (${lead.carrier_name || 'Filaire'}). Privilégiez un appel direct.`, "warning");
    }

    const originalBtnHtml = sendBtn ? sendBtn.innerHTML : '';
    if (sendBtn) {
        sendBtn.innerHTML = '<span class="material-icons rotating" style="font-size:16px;">refresh</span> Envoi en cours...';
        sendBtn.disabled = true;
    }

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sms/send-outreach`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                to,
                message,
                leadId,
                name,
                company: name
            })
        });

        const data = await resp.json();
        if (!data.success) {
            throw new Error(data.error || "Échec de l'envoi du SMS via Twilio.");
        }

        showToast(`SMS envoyé avec succès à ${to} !`, "success");
        const modal = document.getElementById('sms-outreach-modal');
        if (modal) modal.remove();

    } catch (e) {
        console.error("SMS Send Error:", e);
        showToast(`Erreur Twilio: ${e.message}`, "error");
    } finally {
        if (sendBtn) {
            sendBtn.innerHTML = originalBtnHtml;
            sendBtn.disabled = false;
        }
    }
};

// Verification de numéro de téléphone en direct via Telnyx Lookup v2
window.verifyLeadPhone = async (leadId) => {
    const badgeSlot = document.getElementById('lead-phone-badge-slot');
    const phoneInput = document.getElementById('edit-phone');
    const phone = phoneInput ? phoneInput.value.trim() : null;

    if (!phone) {
        showToast("Aucun numéro de téléphone à vérifier.", "warning");
        return;
    }

    if (badgeSlot) {
        badgeSlot.innerHTML = `<span class="badge" style="background:rgba(223,165,58,0.15); color:var(--gold); font-size:0.68rem; padding:2px 6px; border-radius:4px;"><span class="material-icons rotating" style="font-size:10px;">refresh</span> Vérification...</span>`;
    }

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/phone/validate`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ phone, leadId })
        });
        const data = await resp.json();
        if (!data.success) {
            throw new Error(data.error || "Échec de validation Telnyx");
        }

        const res = data.result;
        // Update local caches across all collections & views
        syncLeadInAllCaches(leadId, {
            phone_type: res.phone_type,
            carrier_name: res.carrier_name,
            sms_eligible: res.sms_eligible,
            recommended_channel: res.recommended_channel,
            phone_validated_at: res.checked_at
        });

        if (badgeSlot) {
            if (res.phone_type === 'mobile') {
                badgeSlot.innerHTML = `<span class="badge" style="background:rgba(34,197,94,0.15); color:#4ADE80; font-size:0.68rem; padding:2px 6px; border-radius:4px; font-weight:600;" title="${escapeHtml(res.carrier_name || 'Mobile')}">📱 Mobile</span>`;
                showToast(`Ligne certifiée Mobile (${res.carrier_name || 'Cellulaire'}). Éligible SMS !`, "success");
            } else if (res.phone_type === 'landline') {
                badgeSlot.innerHTML = `<span class="badge" style="background:rgba(148,163,184,0.15); color:#94A3B8; font-size:0.68rem; padding:2px 6px; border-radius:4px; font-weight:600;" title="${escapeHtml(res.carrier_name || 'Fixe')}">☎️ Fixe</span>`;
                showToast(`Ligne Fixe détectée (${res.carrier_name || 'Filaire'}). SMS non supporté.`, "warning");
            } else {
                badgeSlot.innerHTML = `<span class="badge" style="background:rgba(59,130,246,0.15); color:#60A5FA; font-size:0.68rem; padding:2px 6px; border-radius:4px; font-weight:600;" title="${escapeHtml(res.carrier_name || 'Ligne')}">${escapeHtml(res.phone_type)}</span>`;
                showToast(`Type de ligne : ${res.phone_type} (${res.carrier_name || ''})`, "info");
            }
        }

        // Dynamically update the actions row in open sidebar
        const actionRow = document.getElementById('lead-actions-row');
        if (actionRow) {
            const isLandline = res.phone_type === 'landline' || res.sms_eligible === false;
            const carrierLabel = escapeHtml(res.carrier_name || 'Fixe');
            const buttons = actionRow.querySelectorAll('button');
            const smsBtn = buttons[0];
            const callBtn = buttons[2];
            if (isLandline) {
                if (smsBtn) {
                    smsBtn.style.opacity = '0.5';
                    smsBtn.style.cursor = 'not-allowed';
                    smsBtn.style.borderColor = 'rgba(239,68,68,0.3)';
                    smsBtn.style.color = '#FCA5A5';
                    smsBtn.onclick = () => window.showToast(`☎️ Ligne fixe détectée (${carrierLabel}) : SMS non supporté. Privilégiez un appel direct.`, 'warning');
                    const textSpan = smsBtn.querySelector('span');
                    if (textSpan) textSpan.style.textDecoration = 'line-through';
                }
                if (callBtn) {
                    callBtn.style.borderColor = 'rgba(223, 165, 58, 0.7)';
                    callBtn.style.color = 'var(--gold)';
                    callBtn.style.background = 'rgba(223, 165, 58, 0.12)';
                    callBtn.style.fontWeight = '600';
                }
            }
        }

        // Re-render leads list & subfilters
        updateSubfilterCounts(window.allLeadsCache);
        applyCurrentSubfilter();
    } catch (err) {
        console.error("Phone verification error:", err);
        showToast(err.message, "error");
        if (badgeSlot) {
            badgeSlot.innerHTML = `<button type="button" class="btn btn-xs" onclick="window.verifyLeadPhone('${leadId}')" style="background:rgba(223,165,58,0.12); color:var(--gold); border:1px solid rgba(223,165,58,0.3); font-size:0.68rem; padding:2px 6px; border-radius:4px; font-weight:600;">Réessayer</button>`;
        }
    }
};

// --- SMS AI SYSTEM PROMPT & DOCUMENTATION MODAL ---
window.openSmsConfigModal = async () => {
    const modalId = 'sms-config-modal';
    let modal = document.getElementById(modalId);
    if (modal) modal.remove();

    const modalHtml = `
    <div id="${modalId}" class="modal-overlay" style="display:flex; align-items:center; justify-content:center; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:2200; backdrop-filter: blur(4px);">
        <div class="card" style="width:740px; max-width:95vw; background:#15171C; border:1px solid rgba(223,165,58,0.4); box-shadow: 0 25px 60px rgba(0,0,0,0.8); border-radius:12px; overflow:hidden; display:flex; flex-direction:column; max-height:90vh;">
            
            <!-- Header -->
            <div style="background: linear-gradient(135deg, #15171C 0%, #0B0D10 100%); padding: 1.25rem 1.5rem; border-bottom: 1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:36px; height:36px; border-radius:8px; background:rgba(223,165,58,0.15); color:var(--gold); display:flex; align-items:center; justify-content:center;">
                        <span class="material-icons" style="font-size:20px;">psychology</span>
                    </div>
                    <div>
                        <div class="text-h" style="font-size:1.1rem; margin:0;">Configuration de l'IA SMS (Prompt & Documentation)</div>
                        <div class="text-xs text-muted">Personnalisez à volonté le comportement et les connaissances de l'IA</div>
                    </div>
                </div>
                <button class="btn btn-sm btn-icon" onclick="document.getElementById('${modalId}').remove()" style="background:transparent; border:none; color:var(--text-muted); cursor:pointer;">
                    <span class="material-icons">close</span>
                </button>
            </div>

            <!-- Tabs Nav -->
            <div style="display:flex; background:rgba(0,0,0,0.25); border-bottom:1px solid var(--border); padding:0 1.5rem; gap:10px;">
                <button class="tab-btn active" id="tab-btn-prompt" onclick="window.switchSmsConfigTab('prompt')" style="padding:10px 14px; background:transparent; border:none; border-bottom:2px solid var(--gold); color:var(--gold); font-weight:bold; font-size:0.85rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                    <span class="material-icons" style="font-size:16px;">chat</span> System Prompt
                </button>
                <button class="tab-btn" id="tab-btn-docs" onclick="window.switchSmsConfigTab('docs')" style="padding:10px 14px; background:transparent; border:none; border-bottom:2px solid transparent; color:var(--text-muted); font-size:0.85rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                    <span class="material-icons" style="font-size:16px;">library_books</span> Documentation & FAQ
                </button>
                <button class="tab-btn" id="tab-btn-model" onclick="window.switchSmsConfigTab('model')" style="padding:10px 14px; background:transparent; border:none; border-bottom:2px solid transparent; color:var(--text-muted); font-size:0.85rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                    <span class="material-icons" style="font-size:16px;">tune</span> Modèle & Paramètres
                </button>
            </div>

            <!-- Body -->
            <div id="sms-config-body" style="padding: 1.5rem; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:16px;">
                <div style="text-align:center; padding:2rem; color:var(--text-muted);">
                    <span class="material-icons rotating" style="font-size:2rem; color:var(--gold);">refresh</span>
                    <div style="margin-top:8px;">Chargement de la configuration...</div>
                </div>
            </div>

            <!-- Footer -->
            <div style="background:var(--bg-dark); padding: 1rem 1.5rem; border-top:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                <button class="btn btn-xs btn-secondary" onclick="window.resetSmsConfigToDefaults()">
                    <span class="material-icons" style="font-size:14px;">restart_alt</span> Restaurer par défaut
                </button>
                <div style="display:flex; gap:10px;">
                    <button class="btn btn-secondary" onclick="document.getElementById('${modalId}').remove()">Fermer</button>
                    <button class="btn btn-primary" id="btn-save-sms-cfg" onclick="window.saveSmsAiConfig()" style="display:flex; align-items:center; gap:6px;">
                        <span class="material-icons" style="font-size:16px;">save</span> Enregistrer la configuration
                    </button>
                </div>
            </div>
        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sms/config`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (data.success && data.config) {
            window.currentSmsConfig = data.config;
            window.renderSmsConfigFields(data.config);
        } else {
            throw new Error(data.error || "Impossible de charger la configuration");
        }
    } catch (e) {
        console.error("SMS Config Fetch Error:", e);
        const body = document.getElementById('sms-config-body');
        if (body) {
            body.innerHTML = `<div class="text-danger" style="text-align:center; padding:2rem;">Erreur de chargement: ${e.message}</div>`;
        }
    }
};

window.switchSmsConfigTab = (tabName) => {
    ['prompt', 'docs', 'model'].forEach(t => {
        const btn = document.getElementById(`tab-btn-${t}`);
        const panel = document.getElementById(`panel-cfg-${t}`);
        if (btn) {
            if (t === tabName) {
                btn.style.color = 'var(--gold)';
                btn.style.borderBottom = '2px solid var(--gold)';
                btn.style.fontWeight = 'bold';
            } else {
                btn.style.color = 'var(--text-muted)';
                btn.style.borderBottom = '2px solid transparent';
                btn.style.fontWeight = 'normal';
            }
        }
        if (panel) {
            panel.style.display = (t === tabName) ? 'flex' : 'none';
        }
    });
};

window.renderSmsConfigFields = (cfg) => {
    const body = document.getElementById('sms-config-body');
    if (!body) return;

    body.innerHTML = `
        <!-- Panel 1: System Prompt -->
        <div id="panel-cfg-prompt" style="display:flex; flex-direction:column; gap:12px;">
            <div class="text-xs text-muted" style="line-height:1.5;">
                Le <strong>System Prompt</strong> dicte le comportement, la personnalité et les contraintes strictes de l'IA lorsqu'elle répond par SMS ou génère un premier message d'accroche.
            </div>
            <div class="form-group">
                <label class="form-label text-xs uppercase text-gold font-bold">System Prompt (Instructions de l'Agent SMS) :</label>
                <textarea id="cfg-system-prompt" class="form-input" rows="12" style="font-family:monospace; font-size:0.85rem; line-height:1.5; resize:vertical;">${cfg.systemPrompt || ''}</textarea>
            </div>
            <div class="text-xs text-muted" style="background:rgba(255,255,255,0.02); padding:8px 12px; border-radius:6px; border:1px solid var(--border);">
                💡 <em>Règle clé :</em> Conservez toujours l'instruction d'une réponse de moins de 160 caractères pour le format SMS.
            </div>
        </div>

        <!-- Panel 2: Documentation & FAQ -->
        <div id="panel-cfg-docs" style="display:none; flex-direction:column; gap:12px;">
            <div class="text-xs text-muted" style="line-height:1.5;">
                Collez ici toute la <strong>documentation de Solutions Quasar</strong> (liste détaillée de vos services, forfaits d'entretien, tarifs indicatifs, lien de prise de rendez-vous Calendly/Cal.com, heures d'ouverture). L'IA s'appuie directement dessus pour répondre avec exactitude aux questions posées par SMS.
            </div>
            <div class="form-group">
                <label class="form-label text-xs uppercase text-gold font-bold">Base de connaissances & Documentation d'entreprise :</label>
                <textarea id="cfg-knowledge-docs" class="form-input" rows="14" style="font-family:monospace; font-size:0.85rem; line-height:1.5; resize:vertical;" placeholder="# SOLUTIONS QUASAR INC.&#10;Services : Création de sites web...&#10;Tarifs : À partir de 350 $/mois...&#10;Lien de rendez-vous : https://cal.com/...">${cfg.knowledgeDocumentation || ''}</textarea>
            </div>
        </div>

        <!-- Panel 3: Modèle & Paramètres -->
        <div id="panel-cfg-model" style="display:none; flex-direction:column; gap:16px;">
            <div class="form-group">
                <label class="form-label text-xs uppercase text-muted font-bold">Modèle d'Intelligence Artificielle</label>
                <select id="cfg-model" class="form-input">
                    <option value="gpt-4o-mini" ${cfg.model === 'gpt-4o-mini' || !cfg.model ? 'selected' : ''}>gpt-4o-mini (Recommandé : ultra-rapide < 1s, économique et idéal pour SMS)</option>
                    <option value="gpt-4o" ${cfg.model === 'gpt-4o' ? 'selected' : ''}>gpt-4o (Raisonnement avancé et écriture sophistiquée)</option>
                </select>
            </div>

            <div class="form-group">
                <label class="form-label text-xs uppercase text-muted font-bold">Température (Créativité)</label>
                <select id="cfg-temperature" class="form-input">
                    <option value="0.3" ${cfg.temperature == 0.3 ? 'selected' : ''}>0.3 - Précis et factuel</option>
                    <option value="0.7" ${cfg.temperature == 0.7 || !cfg.temperature ? 'selected' : ''}>0.7 - Équilibré et naturel (Recommandé)</option>
                    <option value="0.9" ${cfg.temperature == 0.9 ? 'selected' : ''}>0.9 - Plus créatif</option>
                </select>
            </div>

            <div class="text-xs text-muted" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:6px; padding:12px;">
                <span class="text-gold font-bold">Application instantanée :</span> Toute modification enregistrée ici est immédiatement active sur le serveur et injectée dans chaque nouveau SMS sortant et chaque réponse entrante.
            </div>
        </div>
    `;
};

window.saveSmsAiConfig = async () => {
    const systemPrompt = document.getElementById('cfg-system-prompt')?.value;
    const knowledgeDocumentation = document.getElementById('cfg-knowledge-docs')?.value;
    const model = document.getElementById('cfg-model')?.value || 'gpt-4o-mini';
    const temperature = parseFloat(document.getElementById('cfg-temperature')?.value || '0.7');

    const saveBtn = document.getElementById('btn-save-sms-cfg');
    const originalText = saveBtn ? saveBtn.innerHTML : '';
    if (saveBtn) {
        saveBtn.innerHTML = '<span class="material-icons rotating" style="font-size:16px;">refresh</span> Sauvegarde...';
        saveBtn.disabled = true;
    }

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sms/config`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                systemPrompt,
                knowledgeDocumentation,
                model,
                temperature
            })
        });

        const data = await resp.json();
        if (data.success) {
            window.currentSmsConfig = data.config;
            showToast("Configuration du System Prompt et de la Documentation enregistrée !", "success");
            const modal = document.getElementById('sms-config-modal');
            if (modal) modal.remove();
        } else {
            throw new Error(data.error || "Échec de l'enregistrement");
        }
    } catch (e) {
        console.error("Save SMS Config Error:", e);
        showToast(`Erreur: ${e.message}`, "error");
    } finally {
        if (saveBtn) {
            saveBtn.innerHTML = originalText;
            saveBtn.disabled = false;
        }
    }
};

window.resetSmsConfigToDefaults = async () => {
    const confirmed = await erpConfirm("Voulez-vous réinitialiser le prompt et la documentation avec les valeurs par défaut de Solutions Quasar ?", "Réinitialiser la configuration");
    if (!confirmed) return;

    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/sms/config`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                systemPrompt: null,
                knowledgeDocumentation: null,
                model: 'gpt-4o-mini',
                temperature: 0.7
            })
        });
        const data = await resp.json();
        if (data.success) {
            window.currentSmsConfig = data.config;
            window.renderSmsConfigFields(data.config);
            showToast("Valeurs par défaut restaurées avec succès !", "info");
        }
    } catch (e) {
        showToast(e.message, "error");
    }
};

window.saveLeadDetails = async (leadId) => {
    try {
        const getVal = (id) => (document.getElementById(id) ? document.getElementById(id).value.trim() : '');

        const business_name = getVal('edit-business-name');
        const notes = getVal('edit-notes');
        const address = getVal('edit-address');
        const city = getVal('edit-city');
        const state = getVal('edit-state');
        const website = getVal('edit-website');
        const phone = getVal('edit-phone');
        const email = getVal('edit-email');

        const dm_name = getVal('edit-dm-name');
        const dm_email = getVal('edit-dm-email');
        const dm_phone = getVal('edit-dm-phone');

        // NEW: Capture Assigned Agent, Status and Preferred Language
        const assigned_agent_id = getVal('edit-assigned-agent');
        const statusEl = document.querySelector('#lead-detail-overlay #edit-lead-status') || document.getElementById('edit-lead-status');
        const status = statusEl ? statusEl.value.trim() : '';
        const preferredLanguage = getVal('edit-preferred-language') || getVal('header-preferred-language') || 'fr';

        if (!business_name) {
            showToast("Business Name is required.", "error");
            return;
        }

        const existingLead = (masterLeadsCache || []).find(l => l.id === leadId) || null;
        const resolvedStatus = status || existingLead?.status || 'NEW';

        const updateData = {
            business_name,
            notes,
            address,
            city,
            state,
            website,
            phone,
            email,
            dm_name,
            dm_email,
            dm_phone,
            preferredLanguage,
            assigned_agent_id, // Add to payload
            status: resolvedStatus, // Add status to payload
            statusManualOverride: true,
            ...(resolvedStatus !== 'MEETING_SCHEDULED' && existingLead?.smsStatus === 'Appointment Booked' ? { smsStatus: '' } : {}),
            ...(resolvedStatus !== 'MEETING_SCHEDULED' && existingLead?.sequenceStatus === 'STOPPED_MEETING' ? { sequenceStatus: 'STOPPED_MANUAL' } : {}),
            pain_signals: Array.from(document.querySelectorAll('#sidebar-pain-selector .pain-chip.selected')).map(el => el.dataset.value),
            updated_at: new Date().toISOString()
        };

        await updateDoc(doc(db, "leads", leadId), updateData);

        // Sync language with backend sequence instance if active
        try {
            const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
            await fetch(`${API_BASE}/api/leads/${leadId}/language`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ language: preferredLanguage })
            });
        } catch (_) { }

        // Update the header title immediately for UX
        const headerTitle = document.querySelector('.detail-header .text-h');
        if (headerTitle) headerTitle.innerText = business_name;

        // Update Local Cache ID Match across all caches and refresh counts/views immediately
        syncLeadInAllCaches(leadId, updateData);
        updateFilterCounts(industryScoped(masterLeadsCache));
        filterAndRenderActiveLeads(currentMainFilter || 'ALL');

        showToast("Lead details updated successfully!", "success");

    } catch (error) {
        console.error("Error saving lead:", error);
        showToast("Error updating lead: " + error.message, "error");
    }
};

window.handleLeadLanguageChange = async (newLang, leadId) => {
    try {
        const sel1 = document.getElementById('header-preferred-language');
        const sel2 = document.getElementById('edit-preferred-language');
        const statusText = document.getElementById('lead-language-status-text');
        if (sel1) sel1.value = newLang;
        if (sel2) sel2.value = newLang;
        if (statusText) statusText.innerHTML = `SMS : ${newLang === 'fr' ? '🇫🇷 Français' : '🇺🇸 English'}`;

        // 1. Update Firestore lead doc
        await updateDoc(doc(db, "leads", leadId), {
            preferredLanguage: newLang,
            updated_at: new Date().toISOString()
        });

        // 2. Sync universal cache
        syncLeadInAllCaches(leadId, { preferredLanguage: newLang });

        // 3. Notify backend to update sequence_instance language if active
        try {
            const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
            await fetch(`${API_BASE}/api/leads/${leadId}/language`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ language: newLang })
            });
        } catch (e) {
            console.warn("Backend language sync notification skipped:", e);
        }

        // 4. Reload SMS Timeline preview in real time!
        const leadObj = (window.allLeadsCache || []).find(l => l.id === leadId) || { id: leadId, preferredLanguage: newLang };
        leadObj.preferredLanguage = newLang;
        if (window.loadLeadSequenceTimeline) {
            await window.loadLeadSequenceTimeline(leadId, leadObj);
        }

        // 5. Refresh Pipeline view in background to update language badge
        if (window.currentFilteredLeads) {
            renderLeads(window.currentFilteredLeads);
        }

        showToast(newLang === 'fr' ? "Langue définie : 🇫🇷 Français (SMS recalculés)" : "Langue définie : 🇺🇸 English (SMS recalculés)", "success");
    } catch (err) {
        console.error("Error changing lead language:", err);
        showToast("Erreur lors de la mise à jour de la langue : " + err.message, "error");
    }
};

window.verifyLeadCasl = async (leadId) => {
    if (!leadId) return;
    try {
        showToast("🔍 Vérification conformité LCAP / CASL en cours...", "info");
        const user = auth.currentUser;
        const token = user ? await user.getIdToken() : '';
        const resp = await fetch(`${API_BASE}/api/leads/${leadId}/casl-verify`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            }
        });
        const res = await resp.json();
        if (res.success && res.casl) {
            const statusLabel = res.casl.status === 'ELIGIBLE' ? '🟢 ÉLIGIBLE' : (res.casl.status === 'INELIGIBLE' ? '🔴 REFUSÉ' : '🟠 À VÉRIFIER');
            showToast(`LCAP / CASL : ${statusLabel}. ${res.casl.notes}`, res.casl.status === 'ELIGIBLE' ? 'success' : 'warning');

            // Sync in local caches
            syncLeadInAllCaches(leadId, { casl: res.casl });

            // Re-open lead details to refresh UI seamlessly
            window.openLeadDetail(leadId);
        } else {
            showToast(res.error || "Erreur lors de la vérification LCAP", "error");
        }
    } catch (e) {
        showToast("Erreur réseau vérification LCAP: " + e.message, "error");
    }
};

// --- NEW LEAD LOGIC ---

window.closeNewLeadModal = () => {
    const host = document.getElementById('modal-container');
    if (host) host.innerHTML = '';
};

window.openNewLeadModal = () => {
    const host = document.getElementById('modal-container') || document.body.appendChild(document.createElement('div'));
    host.id = 'modal-container'; // Ensure ID if created

    host.innerHTML = `
        <div class="crm-modal-overlay" onclick="window.closeNewLeadModal()">
            <div class="crm-modal-content" style="max-width:500px;" onclick="event.stopPropagation()">
                <div class="crm-modal-header">
                    <div class="text-h">Create New Lead</div>
                    <button class="icon-btn" onclick="window.closeNewLeadModal()"><span class="material-icons">close</span></button>
                </div>
                <div class="crm-modal-body">
                    <div class="form-group">
                        <label class="form-label" for="new-lead-name">Business Name *</label>
                        <input type="text" id="new-lead-name" class="form-input" placeholder="e.g. Acme Corp">
                    </div>
                    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:15px;">
                        <div class="form-group">
                            <label class="form-label" for="new-lead-category">Category</label>
                            <input type="text" id="new-lead-category" class="form-input" placeholder="e.g. Plumber">
                        </div>
                        <div class="form-group">
                            <label class="form-label" for="new-lead-city">City</label>
                            <input type="text" id="new-lead-city" class="form-input" placeholder="e.g. Toronto">
                        </div>
                        <div class="form-group">
                            <label class="form-label" for="new-lead-state">State/Prov</label>
                            <input type="text" id="new-lead-state" class="form-input" placeholder="e.g. ON or AZ">
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="new-lead-website">Website</label>
                        <input type="text" id="new-lead-website" class="form-input" placeholder="https://...">
                    </div>
                     <div class="form-group">
                        <label class="form-label" for="new-lead-notes">Notes</label>
                        <textarea id="new-lead-notes" class="form-input" rows="2" placeholder="Optional notes..."></textarea>
                    </div>

                    <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:1rem;">
                        <button class="btn btn-secondary" onclick="window.closeNewLeadModal()">Cancel</button>
                        <button class="btn btn-primary" onclick="saveNewLead()">Create Lead</button>
                    </div>
                </div>
            </div>
        </div>
    `;
};

window.sendLeadToSelf = async (leadId) => {
    // Gather current data from UI to ensure latest edits are sent
    const name = document.getElementById('edit-business-name').value;
    const phone = document.getElementById('edit-phone').value;
    const email = document.getElementById('edit-email').value;
    const address = document.getElementById('edit-address').value;
    const notes = document.getElementById('edit-notes').value;

    if (!phone && !email) {
        window.showToast("Ce prospect n'a ni téléphone ni courriel.", "warn");
        return;
    }

    const user = auth.currentUser;
    if (!user) {
        window.showToast("Vous devez être connecté.", "error");
        return;
    }

    const targetEmail = user.email; // Send to self
    const subject = `📱 Lead: ${name}`;

    // Gather DM Data
    const dm_name = document.getElementById('edit-dm-name').value;
    const dm_phone = document.getElementById('edit-dm-phone').value;
    const dm_email = document.getElementById('edit-dm-email').value;

    // Create a mobile-optimized simple body
    let body = `
    <h3>${name}</h3>
    <p><strong>Phone:</strong> <a href="tel:${phone}">${phone}</a></p>
    <p><strong>Email:</strong> <a href="mailto:${email}">${email}</a></p>
    <p><strong>Address:</strong> ${address}</p>
    <p><strong>Notes:</strong> ${notes}</p>
    `;

    if (dm_name || dm_phone || dm_email) {
        body += `
        <hr>
        <h4 style="color:#DFA53A;">Decision Maker</h4>
        <p><strong>Name:</strong> ${dm_name}</p>
        <p><strong>Phone:</strong> <a href="tel:${dm_phone}">${dm_phone}</a></p>
        <p><strong>Email:</strong> <a href="mailto:${dm_email}">${dm_email}</a></p>
        `;
    }

    body += `
    <hr>
    <small>Sent from Premium Quasar ERP</small>
    `;

    showToast("Sending info to your phone (email)...");

    try {
        const token = await user.getIdToken();
        const response = await fetch(`${API_BASE}/api/send-email`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ to: targetEmail, subject, body })
        });

        const data = await response.json();
        if (!data.success) throw new Error(data.message || data.error);

        showToast("Sent to " + targetEmail, "success");

    } catch (e) {
        console.error(e);
        showToast("Failed to send: " + e.message, "error");
    }
};

window.saveNewLead = async () => {
    const name = document.getElementById('new-lead-name').value.trim();
    const category = document.getElementById('new-lead-category').value.trim();
    const city = document.getElementById('new-lead-city').value.trim();
    const state = document.getElementById('new-lead-state').value.trim();
    const website = document.getElementById('new-lead-website').value.trim();
    const notes = document.getElementById('new-lead-notes').value.trim();

    if (!name) {
        window.showToast('Le nom de l\'entreprise est requis.', 'warn');
        return;
    }

    try {
        const leadData = {
            business_name: name,
            category: category || 'Business',
            city: city,
            state: state,
            website: website,
            notes: notes,
            status: 'NEW',
            created_at: new Date().toISOString(),
            source: 'MANUAL',
            pain_signals: !website ? ['NO_WEBSITE'] : []
        };

        const docRef = await addDoc(collection(db, "leads"), leadData);

        // Add to cache & update UI if in view
        // Ideally we reload, but for speed:
        closeNewLeadModal();
        loadLeads('NEW', true);

        // Show success
        // alert('Lead created!'); 

    } catch (e) {
        console.error("Error adding lead: ", e);
        window.showToast("Erreur lors de la sauvegarde : " + e.message, "error");
    }
}

// --- SMART FILTER LOGIC ---

window.populateSmartFilters = () => {
    if (!window.allLeadsCache || window.allLeadsCache.length === 0) return;

    const options = LeadFilterService.getFilterOptions(window.allLeadsCache);

    // 1. Fill Industries & Pain Points (Standard)
    const fillStandard = (id, items) => {
        const select = document.getElementById(id);
        if (!select) return;
        const currentVal = select.value;
        select.innerHTML = `<option value="ALL">${select.options[0].text}</option>`;
        items.forEach(item => {
            const opt = document.createElement('option');
            opt.value = typeof item === 'object' ? item.key : item;
            opt.innerText = typeof item === 'object' ? item.label : item;
            select.appendChild(opt);
        });
        select.value = items.some(i => (typeof i === 'object' ? i.key : i) === currentVal) ? currentVal : 'ALL';
    };

    fillStandard('smart-filter-industry', options.industries);
    fillStandard('smart-filter-pain', options.painPoints);

    // 2. Fill Regions (Categorized with Optgroups)
    const regionSelect = document.getElementById('smart-filter-region');
    if (regionSelect) {
        const currentRegion = regionSelect.value;
        regionSelect.innerHTML = '<option value="ALL">All Regions</option>';

        const addGroup = (label, items) => {
            if (items.length === 0) return;
            const group = document.createElement('optgroup');
            group.label = label;
            items.forEach(item => {
                const opt = document.createElement('option');
                opt.value = item.key;
                opt.innerText = item.label + (item.hasLeads ? ' •' : '');
                if (!item.hasLeads) opt.style.opacity = '0.6'; // Dim if no leads found, but keep selectable
                group.appendChild(opt);
            });
            regionSelect.appendChild(group);
        };

        addGroup('Canada', options.regions.canada);
        addGroup('USA', options.regions.usa);

        // Restore selection
        regionSelect.value = currentRegion;
        if (regionSelect.selectedIndex === -1) regionSelect.value = 'ALL';
    }

    updateFilterStats(window.allLeadsCache.length);
};

window.applySmartFilters = () => {
    const industry = document.getElementById('smart-filter-industry').value;
    const region = document.getElementById('smart-filter-region').value;
    const painPoint = document.getElementById('smart-filter-pain').value;

    const filtered = LeadFilterService.filterLeads(window.allLeadsCache, {
        industry,
        region,
        painPoint
    });

    renderLeads(filtered);
    updateFilterStats(filtered.length);
};

function updateFilterStats(count) {
    const statEl = document.getElementById('smart-filter-count');
    if (statEl) statEl.innerText = `${count} leads match`;
}

window.togglePain = (el, value) => {
    el.classList.toggle('selected');
};

window.approveWithSelectedPain = async (id) => {
    const selector = document.getElementById('sidebar-pain-selector') || document.getElementById(`pain-selector-${id}`);
    if (!selector) return;

    const selected = Array.from(selector.querySelectorAll('.pain-chip.selected')).map(el => el.dataset.value);

    // Default to OTHER if nothing selected, or prompt? Let's allow empty effectively means "General"
    let primaryCategory = 'MANUAL_REVIEW';
    if (selected.length > 0) primaryCategory = selected[0];
    if (selected.includes('NO_WEBSITE')) primaryCategory = 'NO_WEBSITE'; // Priority

    try {
        const getVal = (id) => (document.getElementById(id) ? document.getElementById(id).value.trim() : null);

        const business_name = getVal('edit-business-name');
        const notes = getVal('edit-notes');
        const address = getVal('edit-address');
        const city = getVal('edit-city');
        const state = getVal('edit-state');
        const website = getVal('edit-website');
        const phone = getVal('edit-phone');
        const email = getVal('edit-email');
        const dm_name = getVal('edit-dm-name');
        const dm_email = getVal('edit-dm-email');
        const dm_phone = getVal('edit-dm-phone');
        const assigned_agent_id = getVal('edit-assigned-agent');

        const updateData = {
            status: 'APPROVED',
            lead_quality_category: primaryCategory,
            pain_signals: selected,
            updated_at: new Date().toISOString()
        };

        // Only include fields if they are present in the UI (to avoid overwriting if element doesn't exist)
        if (business_name !== null) updateData.business_name = business_name;
        if (notes !== null) updateData.notes = notes;
        if (address !== null) updateData.address = address;
        if (city !== null) updateData.city = city;
        if (state !== null) updateData.state = state;
        if (website !== null) updateData.website = website;
        if (phone !== null) updateData.phone = phone;
        if (email !== null) updateData.email = email;
        if (dm_name !== null) updateData.dm_name = dm_name;
        if (dm_email !== null) updateData.dm_email = dm_email;
        if (dm_phone !== null) updateData.dm_phone = dm_phone;
        if (assigned_agent_id !== null) updateData.assigned_agent_id = assigned_agent_id;

        const ref = doc(db, "leads", id);
        await updateDoc(ref, updateData);

        // Update local cache if exists
        if (window.allLeadsCache) {
            const cached = window.allLeadsCache.find(l => l.id === id);
            if (cached) Object.assign(cached, updateData);
        }

        if (window.showToast) {
            window.showToast("Lead Approved & Saved!", "success");
        }

        // Update local status badge in current detail view
        const statusBadge = document.getElementById('edit-lead-status');
        if (statusBadge) {
            statusBadge.value = 'INTERESTED';
            statusBadge.className = 'badge status-interested';
        }

        // --- NEW: Trigger Automation ---
        if (typeof triggerWorkflowForLead === 'function') {
            await triggerWorkflowForLead(id);
        }

        // Don't close overlay anymore, let them see the activity stream
        // window.location.hash = '#leads'; 

        // Refresh main list in background
        const activeBtn = document.querySelector('button[data-filter].active-filter');
        if (activeBtn) loadLeads(activeBtn.dataset.filter, true);

    } catch (e) {
        console.error(e);
        window.showToast('Erreur lors de l\'approbation : ' + e.message, 'error');
    }
};

// --- GMAIL & PHONE REACHOUT MODULES (ULTRA-CLEAN & 1-CLICK) ---

window.getGmailTemplates = (lead) => {
    const biz = lead.business_name || 'votre entreprise';
    const dm = lead.dm_name || '';
    const city = lead.city || 'votre région';
    const rating = lead.google_rating ? `${lead.google_rating}★ (${lead.google_reviews_count || 0} avis)` : 'd\'excellents avis';
    const site = lead.website || '';

    return {
        directory_only: {
            title: "Indépendance vs Annuaire Tiers",
            subject: `Votre fiche ${lead.directory_platform || 'Dash Booking'} vs Votre propre vitrine web • ${biz}`,
            body: `Bonjour ${dm || "l'équipe de " + biz},

J'ai remarqué votre fiche Google avec ${rating} à ${city}. Félicitations pour la solide réputation locale que vous avez bâtie !

J'ai constaté que le bouton 'Site Web' de votre fiche redirige actuellement vers ${lead.directory_platform || 'une plateforme tierce'} (${site || 'annuaire en ligne'}). Bien que cela permette de réserver, cette configuration expose directement vos clients aux tarifs et profils de salons ou commerces concurrents situés juste à côté de vous, tout en prélevant des commissions ou frais récurrents.

Chez Solutions Quasar, nous concevons des portails web indépendants à votre marque avec système de réservation direct et agent IA autonome, sans commission d'intermédiaire, pour fidéliser 100% de votre clientèle.

Seriez-vous ouvert à un court appel découverte de 5 minutes cette semaine pour voir une démo concrète ?

Bien cordialement,

Benjamin S.
Fondateur — Solutions Quasar Inc.
+1 (819) 300-2831
info@solutionsquasar.ca | https://solutionsquasar.ca`
        },
        missing_gmb_website: {
            title: "Site non relié à Google Maps",
            subject: `Anomalie technique sur votre fiche Google Maps • ${biz}`,
            body: `Bonjour ${dm || "l'équipe de " + biz},

J'ai remarqué votre fiche d'entreprise Google avec ${rating} à ${city}. Félicitations pour votre solide réputation locale !

En faisant une recherche plus poussée, j'ai trouvé votre site internet officiel (${site || 'en ligne'}), qui est très professionnel. Cependant, j'ai constaté une anomalie technique majeure : votre site n'est absolument pas relié à votre fiche Google Business / Google Maps (votre fiche affiche le bouton 'Ajouter un site web').

Conséquence directe : les personnes qui vous cherchent sur Google ou Maps ne peuvent pas cliquer vers votre site, voir vos tarifs ou réserver en ligne. Vous perdez chaque semaine des dizaines de clients potentiels au profit de cliniques ou concurrents voisins.

Chez Solutions Quasar, nous pouvons rapidement corriger et synchroniser votre fiche Google, et y connecter un tunnel de réservation automatique pour capturer ces clients perdus.

Seriez-vous ouvert à un court appel de 5 minutes cette semaine pour régler ce point ?

Bien cordialement,

Benjamin S.
Fondateur — Solutions Quasar Inc.
+1 (819) 300-2831
info@solutionsquasar.ca | https://solutionsquasar.ca`
        },
        no_website: {
            title: "Pack Présence Web (Sans site)",
            subject: `Question rapide pour ${dm || biz} (Visibilité Google à ${city})`,
            body: `Bonjour ${dm || "l'équipe de " + biz},

J'ai remarqué votre fiche d'entreprise Google avec ${rating} à ${city}. Félicitations pour la solide réputation que vous avez bâtie !

Par contre, j'ai constaté que vous n'aviez pas encore de site web officiel rattaché directement à votre fiche. Aujourd'hui, de nombreux clients potentiels cherchent vos services sur mobile et finissent par réserver chez un concurrent simplement parce qu'ils ne trouvent pas vos tarifs ou vos coordonnées en 1 clic.

Chez Solutions Quasar, nous concevons des sites vitrines modernes, ultra-rapides et optimisés pour Google avec prise de rendez-vous automatique, livrés clé en main en 48 heures.

Seriez-vous ouvert à ce que je vous montre un exemple concret adapté à votre secteur lors d'un bref échange de 5 minutes cette semaine ?

Bien cordialement,

Benjamin S.
Fondateur — Solutions Quasar Inc.
+1 (819) 300-2831
info@solutionsquasar.ca | https://solutionsquasar.ca`
        },
        audit_overhaul: {
            title: "Refonte & Conversion Mobile",
            subject: `Recommandations visuelles & mobile pour ${biz} (${city})`,
            body: `Bonjour ${dm || "l'équipe de " + biz},

Je vous contacte car je suis tombé sur votre site web (${site || 'actuel'}) en effectuant une recherche d'entreprises locales à ${city}.

En analysant la version mobile, j'ai relevé 2 ou 3 points techniques (vitesse de chargement et clarté des appels à l'action sur téléphone) qui réduisent probablement votre taux de conversion actuel face à la concurrence.

Nous avons préparé un audit rapide sans aucun engagement pour vous montrer comment doubler les demandes de devis/rendez-vous entrants avec une interface moderne et fluide.

Auriez-vous 5 minutes ce jeudi ou vendredi pour que je vous partage ces recommandations ?

Excellente journée,

Benjamin S.
Fondateur — Solutions Quasar Inc.
+1 (819) 300-2831
info@solutionsquasar.ca | https://solutionsquasar.ca`
        },
        direct: {
            title: "Court & Percutant",
            subject: `Partenariat digital local • ${biz}`,
            body: `Bonjour ${dm || "Bonjour"},

Je fais court : je dirige l'agence Solutions Quasar et nous accompagnons les entreprises de ${city} dans l'acquisition de nouveaux clients et la mise en place d'outils automatisés (SMS, réservation en ligne, présence Google).

Avez-vous 5 minutes dans les prochains jours pour un café virtuel rapide afin de voir si nous pouvons vous apporter de la valeur ?

Cordialement,

Benjamin S.
Solutions Quasar Inc.
+1 (819) 300-2831
info@solutionsquasar.ca`
        }
    };
};

window.openGmailPitchModal = async (leadId) => {
    let lead = window.allLeadsCache?.find(l => l.id === leadId);
    if (!lead) {
        try {
            const snap = await getDoc(doc(db, "leads", leadId));
            if (snap.exists()) lead = { id: snap.id, ...snap.data() };
        } catch (e) {
            console.error(e);
        }
    }

    if (!lead) {
        window.showToast ? window.showToast("Lead introuvable", "error") : null;
        return;
    }

    const modalId = 'gmail-pitch-modal';
    const oldModal = document.getElementById(modalId);
    if (oldModal) oldModal.remove();

    const templates = window.getGmailTemplates(lead);
    const initialAngle = (lead.leadCategory === 'directory_only' || lead.has_directory_only)
        ? 'directory_only'
        : ((lead.leadCategory === 'missing_gmb_website' || lead.google_business_missing_website)
            ? 'missing_gmb_website'
            : ((!lead.website || lead.leadCategory === 'no_website') ? 'no_website' : 'audit_overhaul'));
    const defaultTpl = templates[initialAngle] || templates.no_website;
    const initialEmail = lead.dm_email || lead.email || '';

    const html = `
    <div id="${modalId}" class="modal-overlay" style="display:flex; align-items:center; justify-content:center; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(11, 13, 16, 0.85); z-index:2200; backdrop-filter: blur(6px); padding: 1rem;">
        <div class="card" style="width:620px; max-width:96vw; background:#14171D; border:1px solid rgba(223,165,58,0.3); border-radius:14px; box-shadow: 0 25px 60px rgba(0,0,0,0.8); overflow:hidden; display:flex; flex-direction:column; max-height:92vh;">
            
            <!-- Modal Header -->
            <div style="background: #181C24; padding: 1.2rem 1.5rem; border-bottom: 1px solid rgba(255,255,255,0.08); display:flex; justify-content:space-between; align-items:center;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:34px; height:34px; border-radius:8px; background:rgba(96,165,250,0.12); color:#60A5FA; display:flex; align-items:center; justify-content:center;">
                        ${SVG_ICONS.gmail}
                    </div>
                    <div>
                        <div class="text-h" style="font-size:1.05rem; margin:0; color:#FFFFFF;">Reachout Gmail IA &bull; <span class="text-gold">${escapeHtml(lead.business_name)}</span></div>
                        <div class="text-xs text-muted">1-Clic vers Gmail authentifié &bull; 100% Délivrabilité</div>
                    </div>
                </div>
                <button class="btn icon-btn" onclick="document.getElementById('${modalId}').remove()" style="background:transparent; border:none; color:var(--text-muted); cursor:pointer;">
                    ${SVG_ICONS.close}
                </button>
            </div>

            <!-- Pitch Angle Pills -->
            <div style="padding: 0.9rem 1.5rem 0.4rem; background:rgba(255,255,255,0.015); border-bottom:1px solid rgba(255,255,255,0.05); display:flex; gap:8px; align-items:center; overflow-x:auto;">
                <span class="text-xs text-muted font-bold" style="text-transform:uppercase; font-size:0.68rem; letter-spacing:0.5px; flex-shrink:0;">Angle :</span>
                ${(lead.leadCategory === 'directory_only' || lead.has_directory_only) ? `
                <button type="button" class="btn btn-xs ${initialAngle === 'directory_only' ? 'btn-primary' : 'btn-secondary'}" onclick="window.switchGmailPitchAngle('${leadId}', 'directory_only')" id="btn-angle-directory_only" style="border-radius:16px; padding:3px 12px; font-size:0.75rem;">
                    📋 Annuaire Tiers (${escapeHtml(lead.directory_platform || 'Plateforme')})
                </button>` : ''}
                ${(lead.leadCategory === 'missing_gmb_website' || lead.google_business_missing_website) ? `
                <button type="button" class="btn btn-xs ${initialAngle === 'missing_gmb_website' ? 'btn-primary' : 'btn-secondary'}" onclick="window.switchGmailPitchAngle('${leadId}', 'missing_gmb_website')" id="btn-angle-missing_gmb_website" style="border-radius:16px; padding:3px 12px; font-size:0.75rem;">
                    📍 Site non relié Google
                </button>` : ''}
                <button type="button" class="btn btn-xs ${initialAngle === 'no_website' ? 'btn-primary' : 'btn-secondary'}" onclick="window.switchGmailPitchAngle('${leadId}', 'no_website')" id="btn-angle-no_website" style="border-radius:16px; padding:3px 12px; font-size:0.75rem;">
                    🚫 Sans Site Web
                </button>
                <button type="button" class="btn btn-xs ${initialAngle === 'audit_overhaul' ? 'btn-primary' : 'btn-secondary'}" onclick="window.switchGmailPitchAngle('${leadId}', 'audit_overhaul')" id="btn-angle-audit_overhaul" style="border-radius:16px; padding:3px 12px; font-size:0.75rem;">
                    ⚡ Refonte & Audit
                </button>
                <button type="button" class="btn btn-xs ${initialAngle === 'direct' ? 'btn-primary' : 'btn-secondary'}" onclick="window.switchGmailPitchAngle('${leadId}', 'direct')" id="btn-angle-direct" style="border-radius:16px; padding:3px 12px; font-size:0.75rem;">
                    🎯 Court & Direct
                </button>
            </div>

            <!-- Modal Body -->
            <div style="padding: 1.25rem 1.5rem; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
                <div class="form-group" style="margin:0;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <label class="form-label text-xs uppercase text-muted font-bold" style="margin:0;">Destinataire (Email de contact ou dirigeant)</label>
                        ${!initialEmail ? `<span class="badge" style="background:rgba(239,68,68,0.12); color:#F87171; font-size:0.68rem;">Email non détecté sur Google</span>` : ''}
                    </div>
                    <input type="email" id="gmail-to-input" class="form-input" value="${escapeHtml(initialEmail)}" placeholder="ex: contact@${(lead.business_name || 'entreprise').toLowerCase().replace(/[^a-z0-9]/g, '')}.com" style="background:#0F1217; border-color:rgba(255,255,255,0.1); font-size:0.85rem; height:36px;">
                </div>

                <div class="form-group" style="margin:0;">
                    <label class="form-label text-xs uppercase text-muted font-bold" style="margin-bottom:4px;">Objet du courriel</label>
                    <input type="text" id="gmail-subject-input" class="form-input" value="${escapeHtml(defaultTpl.subject)}" style="background:#0F1217; border-color:rgba(255,255,255,0.1); font-size:0.85rem; height:36px; font-weight:600;">
                </div>

                <div class="form-group" style="margin:0;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <label class="form-label text-xs uppercase text-gold font-bold" style="margin:0;">Pitch IA Pré-rempli</label>
                        <button type="button" class="btn btn-xs" onclick="window.copyGmailPitchText()" style="background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); font-size:0.72rem; display:flex; align-items:center; gap:4px; padding:2px 8px;">
                            ${SVG_ICONS.copy} <span>Copier texte</span>
                        </button>
                    </div>
                    <textarea id="gmail-body-input" class="form-input" rows="8" style="background:#0F1217; border-color:rgba(255,255,255,0.1); font-size:0.82rem; line-height:1.45; resize:vertical; font-family:inherit;">${escapeHtml(defaultTpl.body)}</textarea>
                </div>
            </div>

            <!-- Modal Footer -->
            <div style="padding: 1rem 1.5rem; background:#181C24; border-top:1px solid rgba(255,255,255,0.08); display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('${modalId}').remove()" style="font-size:0.8rem;">
                    Fermer
                </button>

                <div style="display:flex; gap:8px;">
                    <button type="button" class="btn btn-sm" onclick="window.sendEmailViaServer('${lead.id}')" style="background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.15); font-size:0.8rem; display:flex; align-items:center; gap:5px;" title="Envoyer directement en arrière-plan via le serveur Resend">
                        ${SVG_ICONS.send} <span>Envoi Serveur</span>
                    </button>
                    
                    <button type="button" class="btn btn-primary btn-sm" onclick="window.launchGmailReachout('${lead.id}')" style="display:flex; align-items:center; gap:6px; font-weight:600; padding:0 16px; font-size:0.82rem; box-shadow: 0 4px 15px rgba(223, 165, 58, 0.25);">
                        ${SVG_ICONS.gmail} <span>Ouvrir et Envoyer avec Gmail</span>
                    </button>
                </div>
            </div>

        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', html);
};

window.switchGmailPitchAngle = (leadId, angleKey) => {
    const lead = window.allLeadsCache?.find(l => l.id === leadId);
    if (!lead) return;

    const templates = window.getGmailTemplates(lead);
    const tpl = templates[angleKey];
    if (!tpl) return;

    // Toggle button active classes
    ['directory_only', 'missing_gmb_website', 'no_website', 'audit_overhaul', 'direct'].forEach(key => {
        const btn = document.getElementById(`btn-angle-${key}`);
        if (btn) {
            btn.className = `btn btn-xs ${key === angleKey ? 'btn-primary' : 'btn-secondary'}`;
        }
    });

    const subjectInput = document.getElementById('gmail-subject-input');
    const bodyInput = document.getElementById('gmail-body-input');
    if (subjectInput) subjectInput.value = tpl.subject;
    if (bodyInput) bodyInput.value = tpl.body;
};

window.copyGmailPitchText = () => {
    const bodyInput = document.getElementById('gmail-body-input');
    if (bodyInput) {
        navigator.clipboard.writeText(bodyInput.value);
        window.showToast ? window.showToast("Texte du pitch copié !", "success") : null;
    }
};

window.launchGmailReachout = async (leadId) => {
    const to = (document.getElementById('gmail-to-input')?.value || '').trim();
    const subject = (document.getElementById('gmail-subject-input')?.value || '').trim();
    const body = (document.getElementById('gmail-body-input')?.value || '').trim();

    if (!to) {
        window.showToast ? window.showToast("Veuillez saisir une adresse courriel destinataire.", "warning") : null;
        const toInput = document.getElementById('gmail-to-input');
        if (toInput) toInput.focus();
        return;
    }

    // Build standard Gmail Web Compose URL
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.open(gmailUrl, '_blank');

    // Update Firestore status to CONTACTED immediately
    try {
        const updateData = {
            status: 'CONTACTED',
            email: to,
            last_contact_channel: 'gmail',
            last_contact_date: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        const ref = doc(db, "leads", leadId);
        await updateDoc(ref, updateData);

        // Update local cache
        if (window.allLeadsCache) {
            const cached = window.allLeadsCache.find(l => l.id === leadId);
            if (cached) {
                cached.status = 'CONTACTED';
                cached.email = to;
            }
        }

        // Close modal & notify
        const modal = document.getElementById('gmail-pitch-modal');
        if (modal) modal.remove();

        window.showToast ? window.showToast("✓ Prêt dans Gmail ! Le lead a été marqué CONTACTÉ.", "success") : null;

        // Re-render leads list to reflect updated badge
        if (window.allLeadsCache) renderLeads(window.allLeadsCache);

    } catch (e) {
        console.error('Error recording contact state:', e);
    }
};

window.sendEmailViaServer = async (leadId) => {
    const to = (document.getElementById('gmail-to-input')?.value || '').trim();
    const subject = (document.getElementById('gmail-subject-input')?.value || '').trim();
    const body = (document.getElementById('gmail-body-input')?.value || '').trim();

    if (!to || !subject || !body) {
        window.showToast ? window.showToast("Veuillez renseigner le destinataire, l'objet et le message.", "warning") : null;
        return;
    }

    try {
        window.showToast ? window.showToast("Envoi en cours via le serveur...", "info") : null;
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');

        const response = await fetch(`${API_BASE}/api/send-email`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ to, subject, body })
        });

        const data = await response.json();
        if (!data.success) throw new Error(data.message || data.error || 'Erreur serveur');

        // Mark lead as contacted
        await updateDoc(doc(db, "leads", leadId), {
            status: 'CONTACTED',
            email: to,
            last_contact_channel: 'server_email',
            last_contact_date: new Date().toISOString(),
            updated_at: new Date().toISOString()
        });

        if (window.allLeadsCache) {
            const cached = window.allLeadsCache.find(l => l.id === leadId);
            if (cached) cached.status = 'CONTACTED';
            renderLeads(window.allLeadsCache);
        }

        const modal = document.getElementById('gmail-pitch-modal');
        if (modal) modal.remove();

        window.showToast ? window.showToast("Courriel envoyé avec succès !", "success") : null;

    } catch (e) {
        console.error(e);
        window.showToast ? window.showToast(`Échec de l'envoi serveur : ${e.message}`, "error") : null;
    }
};

// --- CALL & PHONE OUTREACH MODAL ---
window.openLeadCallModal = async (leadId) => {
    let lead = window.allLeadsCache?.find(l => l.id === leadId);
    if (!lead) {
        try {
            const snap = await getDoc(doc(db, "leads", leadId));
            if (snap.exists()) lead = { id: snap.id, ...snap.data() };
        } catch (e) { }
    }

    if (!lead) return;

    const modalId = 'lead-call-modal';
    const old = document.getElementById(modalId);
    if (old) old.remove();

    const phone = (lead.phone || '').trim();

    const html = `
    <div id="${modalId}" class="modal-overlay" style="display:flex; align-items:center; justify-content:center; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(11, 13, 16, 0.85); z-index:2200; backdrop-filter: blur(6px); padding:1rem;">
        <div class="card" style="width:480px; max-width:95vw; background:#14171D; border:1px solid rgba(255,255,255,0.1); border-radius:14px; box-shadow:0 25px 50px rgba(0,0,0,0.8); overflow:hidden;">
            
            <div style="background:#181C24; padding:1.2rem 1.5rem; border-bottom:1px solid rgba(255,255,255,0.08); display:flex; justify-content:space-between; align-items:center;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:34px; height:34px; border-radius:8px; background:rgba(255,255,255,0.06); color:#CBD5E1; display:flex; align-items:center; justify-content:center;">
                        ${SVG_ICONS.phone}
                    </div>
                    <div>
                        <div class="text-h" style="font-size:1.05rem; margin:0; color:#FFFFFF;">Appel Téléphonique</div>
                        <div class="text-xs text-muted">${escapeHtml(lead.business_name)} &bull; ${escapeHtml(lead.city || '')}</div>
                    </div>
                </div>
                <button class="btn icon-btn" onclick="document.getElementById('${modalId}').remove()" style="background:transparent; border:none; color:var(--text-muted); cursor:pointer;">
                    ${SVG_ICONS.close}
                </button>
            </div>

            <div style="padding:1.5rem; display:flex; flex-direction:column; gap:14px;">
                <div style="text-align:center; padding:1rem; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.06); border-radius:10px;">
                    <div class="text-xs text-muted mb-1" style="text-transform:uppercase; font-size:0.7rem; letter-spacing:1px;">Numéro de Téléphone</div>
                    <div style="font-size:1.35rem; font-weight:700; color:var(--gold); font-family:monospace; margin-bottom:8px;">
                        ${phone || '<span style="color:var(--text-muted); font-size:1rem;">Non renseigné</span>'}
                    </div>
                    ${phone ? `
                        <a href="tel:${phone}" class="btn btn-primary btn-sm" style="display:inline-flex; align-items:center; gap:6px; font-weight:600; padding:6px 18px;" onclick="window.markCallAttempt('${lead.id}')">
                            ${SVG_ICONS.phone} <span>Composer ${phone}</span>
                        </a>
                    ` : `
                        <div class="text-xs text-danger">Aucun numéro enregistré pour cette entreprise.</div>
                    `}
                </div>

                <!-- Talking Points -->
                <div style="background:rgba(223,165,58,0.04); border:1px solid rgba(223,165,58,0.15); border-radius:8px; padding:10px 14px; font-size:0.78rem; line-height:1.45;">
                    <div class="text-gold font-bold mb-1" style="display:flex; align-items:center; gap:4px;">
                        ${SVG_ICONS.sparkles} Points clés du pitch :
                    </div>
                    <ul style="margin:0; padding-left:16px; color:var(--text-main);">
                        <li><strong>Accroche :</strong> "J'ai vu votre fiche Google avec ${lead.google_rating ? lead.google_rating + '★' : 'de super avis'} à ${lead.city || 'votre ville'}..."</li>
                        <li><strong>Constat :</strong> ${(!lead.website || lead.leadCategory === 'no_website') ? '"Vous n\'avez pas encore de site web rattaché à votre fiche..."' : '"Votre site web met du temps à charger sur mobile..."'}</li>
                        <li><strong>Offre :</strong> "On conçoit des sites vitrines modernes avec prise de RDV automatique livrés en 48h."</li>
                        <li><strong>Clôture :</strong> "Auriez-vous 5 minutes pour un bref café virtuel cette semaine ?"</li>
                    </ul>
                </div>

                <!-- Quick Status Update -->
                <div style="display:flex; gap:8px;">
                    <button class="btn btn-sm btn-block" onclick="window.updateLeadStatus('${lead.id}', 'CONTACTED')" style="flex:1; border:1px solid rgba(59,130,246,0.3); color:#60A5FA; background:rgba(59,130,246,0.08); font-size:0.75rem;">
                        Marquer Contacté
                    </button>
                    <button class="btn btn-sm btn-block" onclick="window.updateLeadStatus('${lead.id}', 'INTERESTED')" style="flex:1; border:1px solid rgba(249,115,22,0.3); color:#FB923C; background:rgba(249,115,22,0.08); font-size:0.75rem;">
                        Intéressé / Rappel
                    </button>
                </div>
            </div>

            <div style="padding:1rem 1.5rem; background:#181C24; border-top:1px solid rgba(255,255,255,0.08); display:flex; justify-content:space-between; align-items:center;">
                <button class="btn btn-secondary btn-sm" onclick="document.getElementById('${modalId}').remove()">Fermer</button>
                <button class="btn btn-outline-gold btn-sm" onclick="document.getElementById('${modalId}').remove(); window.location.hash='#coldcall';" style="font-size:0.78rem;">
                    Ouvrir Cold Call Dialer &rarr;
                </button>
            </div>

        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', html);
};

window.markCallAttempt = async (leadId) => {
    try {
        await updateDoc(doc(db, "leads", leadId), {
            last_call_date: new Date().toISOString(),
            last_contact_channel: 'phone',
            updated_at: new Date().toISOString()
        });
    } catch (e) {
        console.error(e);
    }
};

window.enrichLeadContactsFromWebsite = async (leadId) => {
    try {
        window.showToast("Scan du site web en cours (extraction téléphone & email)...", "info");
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/leads/${leadId}/enrich-contacts`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (data.success) {
            const ext = data.extracted;
            let foundDetails = [];

            if (ext.primaryPhone) {
                const phoneInput = document.getElementById('edit-phone');
                if (phoneInput) phoneInput.value = ext.primaryPhone;
                foundDetails.push(`Tél: ${ext.primaryPhoneFormatted || ext.primaryPhone}`);
            }
            if (ext.primaryEmail) {
                const emailInput = document.getElementById('edit-email');
                if (emailInput) emailInput.value = ext.primaryEmail;
                foundDetails.push(`Email: ${ext.primaryEmail}`);
            }
            if (ext.instagram) {
                foundDetails.push(`Insta: ${ext.instagram}`);
            }

            if (foundDetails.length > 0) {
                window.showToast(`✅ Trouvé sur le site : ${foundDetails.join(' | ')}`, "success");
            } else {
                window.showToast("Aucun téléphone ou email public n'a été détecté dans le code du site.", "warning");
            }
        } else {
            throw new Error(data.error || data.reason || 'Erreur lors du scan');
        }
    } catch (e) {
        window.showToast(`Erreur extraction : ${e.message}`, "error");
    }
};

// Where the lead's email came from, and whether it can be prospected in Canada (CASL)
function renderEmailSourceLine(lead = {}) {
    const src = lead.email_source;
    const email = String(lead.email || '').toLowerCase();
    const published = email && String(lead.public_email || '').toLowerCase() === email;
    const fb = lead.social_links?.facebook || lead.facebook || '';
    const a = (url, text) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="color:#60A5FA;">${text}</a>`;
    let line = '';
    if (src && src.email) {
        const label = { facebook: 'page Facebook', website: 'site web', directory: 'annuaire', other: 'autre source' }[src.type] || 'autre source';
        const who = src.by === 'manual' ? 'confirmé sur' : 'trouvé sur';
        const link = src.url && /^https?:\/\//.test(src.url) ? ` · ${a(src.url, 'voir la source')}` : '';
        const casl = published && String(src.email).toLowerCase() === email
            ? '<span style="color:#4ADE80;">publié par l\'entreprise (LCAP ok)</span>'
            : src.noSolicitationNotice ? '<span style="color:#FCA5A5;">la page interdit la sollicitation</span>'
                : '<span style="color:#FBBF24;">pas prouvé publié par l\'entreprise : bloqué au Canada (LCAP), permis aux États-Unis</span>';
        line = `${escapeHtml(src.email)} · ${who} ${label}${link} · ${casl}`;
    } else if (fb) {
        line = `Page Facebook : ${a(fb, 'ouvrir')}`;
    }
    // Proof by hand: the user saw the address on the business's own page (Google does not index Facebook contact info)
    const canConfirm = !(published && src && String(src.email || '').toLowerCase() === email && !src.noSolicitationNotice);
    const confirm = canConfirm && lead.id ? `
        <div style="display:flex; gap:4px; margin-top:4px; align-items:center; flex-wrap:wrap;">
            <input type="url" id="email-proof-url-${lead.id}" class="form-input" value="${escapeHtml(fb || lead.website || '')}" placeholder="URL de la page où le courriel est publié" style="flex:1; min-width:140px; padding:3px 6px; font-size:0.7rem; height:24px;">
            <button type="button" class="btn btn-xs btn-secondary" style="font-size:0.68rem; padding:3px 7px;" onclick="window.confirmLeadEmailSource('${lead.id}', 'facebook')" title="J'ai vu ce courriel sur la page Facebook officielle de l'entreprise">Vu sur leur Facebook</button>
            <button type="button" class="btn btn-xs btn-secondary" style="font-size:0.68rem; padding:3px 7px;" onclick="window.confirmLeadEmailSource('${lead.id}', 'website')" title="J'ai vu ce courriel sur le site de l'entreprise">Vu sur leur site</button>
        </div>` : '';
    return line + confirm;
}

window.confirmLeadEmailSource = async (leadId, type) => {
    const url = document.getElementById(`email-proof-url-${leadId}`)?.value?.trim() || '';
    const email = document.getElementById('edit-email')?.value?.trim() || '';
    if (!email) { window.showToast('Entrez d\'abord le courriel du prospect.', 'warning'); return; }
    if (!/^https?:\/\//i.test(url)) { window.showToast('Indiquez l\'URL de la page où le courriel est publié.', 'warning'); return; }
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/leads/${leadId}/confirm-email-source`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ type, url, email })
        });
        const data = await resp.json();
        if (!data.success) throw new Error(data.error || 'Échec');
        const lead = (window.allLeadsCache || []).find(l => l.id === leadId) || { id: leadId };
        Object.assign(lead, { email: data.public_email, public_email: data.public_email, email_source: data.email_source });
        const line = document.getElementById(`lead-email-source-${leadId}`);
        if (line) line.innerHTML = renderEmailSourceLine(lead);
        window.showToast(`✅ ${data.public_email} enregistré comme publié par l'entreprise (${type === 'facebook' ? 'Facebook' : 'site'}).`, 'success');
    } catch (e) {
        window.showToast(`Erreur : ${e.message}`, 'error');
    }
};

window.findLeadPublicEmail = async (leadId) => {
    const btn = document.getElementById(`btn-find-email-${leadId}`);
    const original = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="material-icons" style="font-size:14px; animation:spin 1s linear infinite;">sync</span> Recherche du courriel...'; }
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/leads/${leadId}/find-public-email`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}` } });
        const data = await resp.json();
        if (!data.success) throw new Error(data.error || 'Recherche impossible');
        const lead = (window.allLeadsCache || []).find(l => l.id === leadId) || { id: leadId };
        if (data.facebookUrl && !lead.social_links?.facebook) lead.social_links = { ...(lead.social_links || {}), facebook: data.facebookUrl };
        const line = document.getElementById(`lead-email-source-${leadId}`);
        if (!data.found) {
            if (line) line.innerHTML = renderEmailSourceLine(lead);
            window.showToast(data.facebookUrl
                ? 'Aucun courriel visible dans Google. Leur page Facebook est liée sous le bouton : vérifiez-la, puis « Vu sur leur Facebook ».'
                : 'Aucun courriel public trouvé (Facebook, site, annuaires).', 'warning');
            return;
        }

        const emailSource = { email: data.email, type: data.source_type, url: data.source_url, verified: data.verified, noSolicitationNotice: data.no_solicitation_notice, by: 'google' };
        lead.email_source = emailSource;
        if (data.applied) lead.email = data.email;
        if (data.caslOk) lead.public_email = data.email;
        const input = document.getElementById('edit-email');
        if (input && data.applied) input.value = data.email;
        if (line) line.innerHTML = renderEmailSourceLine(lead);

        if (data.differsFromCurrent) {
            window.showToast(`Trouvé ${data.email}, différent du courriel actuel (${data.currentEmail}) : rien n'a été remplacé.`, 'warning');
        } else {
            window.showToast(`✅ Courriel trouvé : ${data.email}${data.caslOk ? ' (publié par l\'entreprise)' : ''}`, 'success');
        }
    } catch (e) {
        window.showToast(`Erreur recherche courriel : ${e.message}`, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = original; }
    }
};

window.enrichLeadDecisionMakerWithPerplexity = async (leadId) => {
    const btn = document.getElementById(`btn-enrich-dm-${leadId}`);
    const originalText = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span class="material-icons" style="font-size:12px; display:inline-block; animation:spin 1s linear infinite;">sync</span> Recherche...`;
    }

    try {
        window.showToast("🔎 Perplexity Agent API recherche le dirigeant sur le web en direct...", "info");
        const token = await (window.auth?.currentUser?.getIdToken() || Promise.resolve(localStorage.getItem('authToken') || ''));
        const resp = await fetch(`${API_BASE}/api/leads/${leadId}/enrich-decision-maker`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });
        const data = await resp.json();
        if (data.success && data.found) {
            const dm = data.result;
            window.showToast(`🎯 Décideur identifié : ${dm.dm_name} (${dm.dm_title || 'Dirigeant'})`, "success");

            const nameInput = document.getElementById('edit-dm-name');
            if (nameInput) nameInput.value = dm.dm_name;
            const emailInput = document.getElementById('edit-dm-email');
            if (emailInput && dm.dm_email) emailInput.value = dm.dm_email;
            const phoneInput = document.getElementById('edit-dm-phone');
            if (phoneInput && dm.dm_phone) phoneInput.value = dm.dm_phone;

            const badgeSlot = document.getElementById(`dm-source-badge-${leadId}`);
            if (badgeSlot && dm.source_summary) {
                badgeSlot.innerHTML = `<div style="font-size:0.68rem; color:#94A3B8; margin-bottom:6px; font-style:italic; background:rgba(0,0,0,0.25); padding:3px 6px; border-radius:4px; border:1px solid rgba(223,165,58,0.2);">🔍 Source Perplexity : ${escapeHtml(dm.source_summary)}</div>`;
            }
        } else {
            window.showToast("Perplexity n'a pas pu identifier formellement le dirigeant dans les registres publics.", "warning");
        }
    } catch (e) {
        window.showToast(`Erreur Perplexity : ${e.message}`, "error");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    }
};

window.navigateToSmsConversation = function (leadId, phone, name) {
    const cleanPhone = (phone || '').replace(/[^\d+]/g, '');
    const lead = (masterLeadsCache || []).find(l => l.id === leadId) || null;
    const demo = leadId ? demosByLeadMap[leadId] : null;
    const links = demo?.slug
        ? [{ label: 'Lien de la démo', url: `https://solutionsquasar.ca/d/${demo.slug}` }]
        : [];
    openProspectChat({
        leadId: leadId || null,
        phone: cleanPhone || lead?.phone || lead?.phone_number || '',
        name: lead?.dm_name || '',
        company: lead?.business_name || name || '',
        links
    });
};

// Small round button that opens the lead's own website in a new tab ("—" when the lead has none)
function leadSiteLink(data) {
    const none = '<span class="text-muted text-xs" style="opacity:0.45; padding-left:2px;">—</span>';
    const raw = String(data.website || '').trim();
    if (raw.length < 4) return none;
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
    let host;
    try { host = new URL(href).hostname.replace(/^www\./, ''); } catch (_) { return none; }
    if (!host.includes('.')) return none;
    return `<a class="lead-site-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" title="${escapeHtml(host)}"><span class="material-icons">language</span></a>`;
}

// Public link of the lead's web demo: opens it in a new tab, plus a button that copies the link ("—" without a demo)
function leadDemoLink(data) {
    const { demo } = getLeadDemoInfo(data);
    if (!demo) return '<span class="text-muted text-xs" style="opacity:0.45; padding-left:2px;">—</span>';
    const url = demo.slug ? `https://solutionsquasar.ca/d/${encodeURIComponent(demo.slug)}` : `https://solutionsquasar.ca/demo/index.html?id=${encodeURIComponent(demo.id)}`;
    const label = demo.slug ? `/d/${demo.slug}` : 'Ouvrir la démo';
    return `<div class="lead-demo-link" onclick="event.stopPropagation()">
        <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(url)}"><span class="material-icons">open_in_new</span><span class="truncate">${escapeHtml(label)}</span></a>
        <button type="button" onclick="window.copyLeadDemoLink(this)" data-url="${escapeHtml(url)}" title="Copier le lien de la démo"><span class="material-icons">content_copy</span></button>
    </div>`;
}
window.copyLeadDemoLink = async (btn) => {
    const url = btn?.dataset?.url || '';
    try { await navigator.clipboard.writeText(url); window.showToast?.('Lien de la démo copié', 'success'); }
    catch (_) { window.showToast?.(url, 'info'); }
};

// Phone + email of the lead, as plain selectable text (clicking them does not open the lead)
function leadContactLine(data) {
    const raw = String(data.phone || data.phone_number || '').trim();
    const d = raw.replace(/\D/g, '');
    const nanp = d.length === 11 && d[0] === '1' ? d.slice(1) : d;
    const phone = nanp.length === 10 ? `(${nanp.slice(0, 3)}) ${nanp.slice(3, 6)}-${nanp.slice(6)}` : raw;
    const email = String(data.email || '').trim();
    const item = (icon, text) => `<span class="lead-contact-item" onclick="event.stopPropagation()" title="${escapeHtml(text)}"><span class="material-icons">${icon}</span>${escapeHtml(text)}</span>`;
    return [phone ? item('call', phone) : '', email ? item('mail', email) : ''].join('');
}
