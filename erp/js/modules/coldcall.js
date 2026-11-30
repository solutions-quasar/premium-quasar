import { db, auth } from '../firebase-config.js';
import { collection, query, where, getDocs, doc, getDoc, updateDoc, addDoc, deleteDoc, onSnapshot, limit } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { t } from '../services/translationService.js';
import { erpConfirm, erpAlert } from '../services/uiService.js';
import { mountCallPanel, api, getWebRtcDevice } from './coldcall_live.js?v=8';
import { openColdCallSimulator } from './coldcall_simulator.js?v=7';
import { mountAuditSheet } from './coldcall_audit.js?v=10';
window.openColdCallSimulator = openColdCallSimulator;

// --- STATE ---
let currentLeadId = null;
let currentLeadData = null;
let currentCategory = 'ALL';
let currentSettings = {
    targetCalls: 20,
    targetMeetings: 2,
    targetSales: 1,
    targetRevenue: 1000
};

/** Category of a lead: what its complete audit measured. Before that, only "no website" can be known; the rest is "to audit". */
export function resolveLeadAuditCategory(data) {
    const c = data?.full_audit?.category;
    if (categoryLabels[c]) return c;
    return data && !data.website && !data.website_url ? 'NO_WEBSITE' : 'TO_AUDIT';
}

const categoryLabels = {
    'NO_WEBSITE': 'Sans site',
    'DATED_DESIGN': 'Site à améliorer',
    'BAD_RANKING': 'Peu visible sur Google',
    'GOOD_SITE': 'Site solide (assistant IA)',
    'TO_AUDIT': 'À auditer'
};

const timezoneMap = {
    // US States
    'AL': 'America/Chicago', 'AK': 'America/Anchorage', 'AZ': 'America/Phoenix', 'AR': 'America/Chicago',
    'CA': 'America/Los_Angeles', 'CO': 'America/Denver', 'CT': 'America/New_York', 'DE': 'America/New_York',
    'FL': 'America/New_York', 'GA': 'America/New_York', 'HI': 'Pacific/Honolulu', 'ID': 'America/Boise',
    'IL': 'America/Chicago', 'IN': 'America/Indiana/Indianapolis', 'IA': 'America/Chicago', 'KS': 'America/Chicago',
    'KY': 'America/New_York', 'LA': 'America/Chicago', 'ME': 'America/New_York', 'MD': 'America/New_York',
    'MA': 'America/New_York', 'MI': 'America/New_York', 'MN': 'America/Chicago', 'MS': 'America/Chicago',
    'MO': 'America/Chicago', 'MT': 'America/Denver', 'NE': 'America/Chicago', 'NV': 'America/Los_Angeles',
    'NH': 'America/New_York', 'NJ': 'America/New_York', 'NM': 'America/Denver', 'NY': 'America/New_York',
    'NC': 'America/New_York', 'ND': 'America/Chicago', 'OH': 'America/New_York', 'OK': 'America/Chicago',
    'OR': 'America/Los_Angeles', 'PA': 'America/New_York', 'RI': 'America/New_York', 'SC': 'America/New_York',
    'SD': 'America/Chicago', 'TN': 'America/Chicago', 'TX': 'America/Chicago', 'UT': 'America/Denver',
    'VT': 'America/New_York', 'VA': 'America/New_York', 'WA': 'America/Los_Angeles', 'WV': 'America/New_York',
    'WI': 'America/Chicago', 'WY': 'America/Denver',
    // Canadian Provinces
    'AB': 'America/Edmonton', 'BC': 'America/Vancouver', 'MB': 'America/Winnipeg', 'NB': 'America/Halifax',
    'NL': 'America/St_Johns', 'NS': 'America/Halifax', 'ON': 'America/Toronto', 'PE': 'America/Halifax',
    'QC': 'America/Toronto', 'SK': 'America/Regina', 'YT': 'America/Whitehorse', 'NT': 'America/Yellowknife',
    'NU': 'America/Iqaluit'
};

const fullStateNames = {
    'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR', 'california': 'CA', 'colorado': 'CO',
    'connecticut': 'CT', 'delaware': 'DE', 'florida': 'FL', 'georgia': 'GA', 'hawaii': 'HI', 'idaho': 'ID',
    'illinois': 'IL', 'indiana': 'IN', 'iowa': 'IA', 'kansas': 'KS', 'kentucky': 'KY', 'louisiana': 'LA',
    'maine': 'ME', 'maryland': 'MD', 'massachusetts': 'MA', 'michigan': 'MI', 'minnesota': 'MN', 'mississippi': 'MS',
    'missouri': 'MO', 'montana': 'MT', 'nebraska': 'NE', 'nevada': 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
    'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', 'ohio': 'OH', 'oklahoma': 'OK',
    'oregon': 'OR', 'pennsylvania': 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD',
    'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT', 'vermont': 'VT', 'virginia': 'VA', 'washington': 'WA',
    'west virginia': 'WV', 'wisconsin': 'WI', 'wyoming': 'WY'
};

function getLeadTimezone(lead) {
    if (lead.timezone) return lead.timezone;

    // Try state field first
    if (lead.state) {
        const state = lead.state.trim().toUpperCase();
        if (timezoneMap[state]) return timezoneMap[state];
        const fullStateMatch = fullStateNames[lead.state.trim().toLowerCase()];
        if (fullStateMatch) return timezoneMap[fullStateMatch];
    }

    // Try city field (often contains state or is a well-known city)
    if (lead.city) {
        const parts = lead.city.split(',').map(p => p.trim().toUpperCase());
        for (const p of parts) {
            if (timezoneMap[p]) return timezoneMap[p];
        }

        const cityLower = lead.city.toLowerCase();
        for (const [fullName, code] of Object.entries(fullStateNames)) {
            if (cityLower.includes(fullName)) return timezoneMap[code];
        }

        // Hardcoded common cities fallback
        if (cityLower.includes('salt lake city')) return 'America/Denver';
        if (cityLower.includes('calgary')) return 'America/Edmonton';
        if (cityLower.includes('phoenix')) return 'America/Phoenix';
        if (cityLower.includes('toronto')) return 'America/Toronto';
        if (cityLower.includes('vancouver')) return 'America/Vancouver';
        if (cityLower.includes('los angeles')) return 'America/Los_Angeles';
        if (cityLower.includes('new york')) return 'America/New_York';
    }

    return null;
}

function formatLeadTime(timezone) {
    if (!timezone) return '--:--';
    try {
        return new Intl.DateTimeFormat('en-US', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
            timeZone: timezone,
            timeZoneName: 'short'
        }).format(new Date());
    } catch (e) {
        return '--:--';
    }
}

// --- INITIALIZATION ---
// --- STATE FOR LEADS & PAGINATION ---
let allApprovedLeads = [];
let leadCurrentPage = 1;
const LEAD_PAGE_SIZE = 25;
let leadSearchQuery = '';

export async function initColdCall() {
    console.log('Initializing Cold Call Module...');

    // Load Settings
    await loadSettings();

    const parallelLinesStored = parseInt(localStorage.getItem('cc_parallel_lines') || '3', 10);

    const container = document.getElementById('view-coldcall');
    container.innerHTML = `
        <!-- Power Dialer Session Bar -->
        <div id="cc-session-bar" class="card" style="display:flex; justify-content:space-between; align-items:center; padding:0.75rem 1.25rem; margin-bottom:1rem; flex-wrap:wrap; gap:12px; background:linear-gradient(135deg, rgba(223, 165, 58, 0.08) 0%, rgba(20, 20, 25, 0.95) 100%); border:1px solid var(--gold-dim); border-radius:10px;">
            <!-- Audio mode indicator -->
            <div style="display:flex; align-items:center; gap:10px;">
                <div id="cc-audio-status-pill" style="display:flex; align-items:center; gap:6px; background:rgba(22,163,74,0.15); border:1px solid #16a34a; padding:5px 12px; border-radius:20px; font-size:0.82rem; color:#4ade80; font-weight:600;">
                    <span class="material-icons" style="font-size:1.1rem;">headset_mic</span>
                    <span id="cc-audio-status-text">Casque & Micro (WebRTC)</span>
                </div>
            </div>

            <!-- Parallel lines selector (1 à 10) -->
            <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-size:0.82rem; color:var(--text-muted); font-weight:600;">Lignes en simultané :</span>
                <div id="cc-lines-selector" style="display:flex; gap:4px;">
                    <button class="btn btn-xs cc-line-pill ${parallelLinesStored === 1 ? 'btn-primary active' : ''}" onclick="setParallelLines(1)">1</button>
                    <button class="btn btn-xs cc-line-pill ${parallelLinesStored === 2 ? 'btn-primary active' : ''}" onclick="setParallelLines(2)">2</button>
                    <button class="btn btn-xs cc-line-pill ${parallelLinesStored === 3 ? 'btn-primary active' : ''}" onclick="setParallelLines(3)" title="Recommandé : Moins de 1% d'abandon, cadence optimale">3 ⭐</button>
                    <button class="btn btn-xs cc-line-pill ${parallelLinesStored === 5 ? 'btn-primary active' : ''}" onclick="setParallelLines(5)">5</button>
                    <button class="btn btn-xs cc-line-pill ${parallelLinesStored === 10 ? 'btn-primary active' : ''}" onclick="setParallelLines(10)" title="10 lignes en parallèle">10</button>
                </div>
            </div>

            <!-- Session Controls & AI Simulator -->
            <div style="display:flex; align-items:center; gap:10px;">
                <button id="cc-simulator-btn" class="btn btn-secondary btn-sm" style="font-weight:700; display:flex; align-items:center; gap:6px; padding:7px 14px; border:1px solid #38bdf8; color:#38bdf8; background:rgba(56,189,248,0.1);" onclick="window.openColdCallSimulator()" title="S'entraîner avec des entreprises fictives et une IA vocale">
                    <span class="material-icons" style="font-size:1.15rem; color:#38bdf8;">psychology</span>
                    <span>Simulateur Vocal IA</span>
                </button>
                <span id="cc-session-status" style="font-size:0.82rem; color:var(--text-muted); margin-left:6px;">Prêt</span>
                <button id="cc-session-btn" class="btn btn-primary btn-sm" style="font-weight:700; display:flex; align-items:center; gap:6px; padding:7px 16px;" onclick="toggleColdCallSession()">
                    <span class="material-icons" id="cc-session-icon" style="font-size:1.15rem;">play_arrow</span>
                    <span id="cc-session-btn-text">Démarrer Session Multi-Lignes</span>
                </button>
            </div>
        </div>

        <div id="cc-layout-container" style="display:grid; grid-template-columns: 320px 1fr; gap:1rem; height: calc(100vh - 150px); transition: all 0.3s ease;">
            
            <!-- LEFT: Lead List with Search & Pagination -->
            <div id="cc-left-col" class="card" style="display:flex; flex-direction:column; padding:0; overflow:hidden;">
                <div style="padding:0.75rem 1rem; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="text-h text-gold" style="margin:0; font-size:1.05rem;">Call List</span>
                        <span class="material-icons text-muted hover-icon" style="font-size:1rem; cursor:pointer;" onclick="loadApprovedLeads(currentCategory, true)" title="Recharger les leads">refresh</span>
                    </div>
                </div>
                
                <!-- Filters and Quick Search -->
                <div style="padding:0.5rem; display:flex; flex-direction:column; gap:6px; border-bottom:1px solid var(--border);">
                    <div style="display:flex; gap:4px; overflow-x:auto;">
                         <button class="btn btn-xs btn-primary cc-filter" data-cat="ALL">All</button>
                         <button class="btn btn-xs cc-filter" data-cat="NO_WEBSITE">Sans site</button>
                         <button class="btn btn-xs cc-filter" data-cat="DATED_DESIGN">À améliorer</button>
                         <button class="btn btn-xs cc-filter" data-cat="BAD_RANKING">Google</button>
                         <button class="btn btn-xs cc-filter" data-cat="GOOD_SITE">Solides</button>
                         <button class="btn btn-xs cc-filter" data-cat="TO_AUDIT">À auditer</button>
                    </div>
                    <input type="text" id="cc-lead-search" placeholder="🔍 Filtrer prospect, ville, tél..." class="form-input" style="font-size:0.76rem; padding:4px 8px; width:100%; border-radius:4px; outline:none;" oninput="handleLeadSearch(this.value)">
                    <select id="cc-sort-select" onchange="handleSortChange()" style="background:var(--bg-dark); color:var(--text-main); border:1px solid var(--border); padding:4px 8px; border-radius:4px; font-size:0.75rem; cursor:pointer; width:100%; outline:none;">
                        <option value="date_desc">Date Added (Newest First)</option>
                        <option value="date_asc">Date Added (Oldest First)</option>
                        <option value="name_asc">Business Name (A-Z)</option>
                        <option value="name_desc">Business Name (Z-A)</option>
                    </select>
                </div>

                <div id="cc-lead-list" style="flex:1; overflow-y:auto;">
                    <div class="text-center text-muted mt-3">Chargement des leads...</div>
                </div>

                <!-- Fast Pagination Controls -->
                <div id="cc-pagination-bar" style="padding:6px 12px; border-top:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; font-size:0.75rem; background:var(--bg-dark);">
                    <span id="cc-page-info" style="color:var(--text-muted); font-weight:600;">1 - 25</span>
                    <div style="display:flex; gap:4px;">
                        <button class="btn btn-xs" id="cc-prev-page-btn" onclick="changeLeadPage(-1)" style="padding:2px 8px;" title="Page précédente">◀</button>
                        <button class="btn btn-xs" id="cc-next-page-btn" onclick="changeLeadPage(1)" style="padding:2px 8px;" title="Page suivante">▶</button>
                    </div>
                </div>
            </div>

            <!-- RIGHT: Workspace -->
            <div id="cc-workspace" class="card" style="display:flex; flex-direction:column; padding:0; overflow:hidden; position:relative;">
                <div style="padding:2rem; text-align:center; color:var(--text-muted); margin-top:10%;">
                    <span class="material-icons" style="font-size:3rem; opacity:0.5;">phone_in_talk</span>
                    <p>Select a lead to start calling</p>
                </div>
            </div>

        </div>

        <!-- Hidden Modal Container -->
        <div id="cc-modal-container"></div>
    `;

    loadApprovedLeads('ALL');
    setupFilterListeners();
}

// --- LOADERS & PAGINATION ---
async function loadSettings() {
    const saved = localStorage.getItem('cc_settings');
    if (saved) currentSettings = JSON.parse(saved);
}

function sortApprovedLeads() {
    const sortVal = document.getElementById('cc-sort-select') ? document.getElementById('cc-sort-select').value : 'date_desc';
    allApprovedLeads.sort((a, b) => {
        if (sortVal === 'name_asc') {
            return (a.business_name || '').localeCompare(b.business_name || '');
        } else if (sortVal === 'name_desc') {
            return (b.business_name || '').localeCompare(a.business_name || '');
        } else if (sortVal === 'date_asc') {
            const dateA = a.created_at ? new Date(a.created_at) : new Date(0);
            const dateB = b.created_at ? new Date(b.created_at) : new Date(0);
            return dateA - dateB;
        } else {
            const dateA = a.created_at ? new Date(a.created_at) : new Date(0);
            const dateB = b.created_at ? new Date(b.created_at) : new Date(0);
            return dateB - dateA;
        }
    });
}

function renderLeadPage() {
    const list = document.getElementById('cc-lead-list');
    const pageInfo = document.getElementById('cc-page-info');
    const prevBtn = document.getElementById('cc-prev-page-btn');
    const nextBtn = document.getElementById('cc-next-page-btn');
    if (!list) return;

    let filtered = allApprovedLeads;

    // Filter by Category
    if (currentCategory !== 'ALL') {
        filtered = filtered.filter(l => resolveLeadAuditCategory(l) === currentCategory);
    }

    // Filter by Search Query
    if (leadSearchQuery) {
        const q = leadSearchQuery.toLowerCase().trim();
        filtered = filtered.filter(l =>
            (l.business_name || '').toLowerCase().includes(q) ||
            (l.city || '').toLowerCase().includes(q) ||
            (l.phone || '').includes(q) ||
            (l.dm_name || '').toLowerCase().includes(q)
        );
    }

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / LEAD_PAGE_SIZE));
    if (leadCurrentPage > totalPages) leadCurrentPage = totalPages;
    if (leadCurrentPage < 1) leadCurrentPage = 1;

    const startIdx = (leadCurrentPage - 1) * LEAD_PAGE_SIZE;
    const endIdx = Math.min(startIdx + LEAD_PAGE_SIZE, totalCount);
    const pagedLeads = filtered.slice(startIdx, endIdx);

    if (pageInfo) {
        pageInfo.innerText = totalCount > 0 ? `${startIdx + 1} - ${endIdx} / ${totalCount}` : '0 / 0';
    }
    if (prevBtn) prevBtn.disabled = leadCurrentPage <= 1;
    if (nextBtn) nextBtn.disabled = leadCurrentPage >= totalPages;

    if (pagedLeads.length === 0) {
        list.innerHTML = `<div class="text-center text-muted p-3">Aucun lead trouvé.</div>`;
        return;
    }

    list.innerHTML = pagedLeads.map(l => {
        const tz = getLeadTimezone(l);
        const localTime = formatLeadTime(tz);
        const isActive = currentLeadId && l.id === currentLeadId;
        return `
            <div class="cc-list-item ${isActive ? 'active-lead' : ''}" onclick="selectColdCallLead('${l.id}')">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div style="font-weight:bold; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:180px;">${l.business_name}</div>
                    <div class="text-muted" style="font-size: 0.7rem; font-weight: normal; flex-shrink:0;">
                        ${localTime.split(' ').slice(0, 2).join(' ')}
                    </div>
                </div>
                <div class="text-xs text-muted" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${l.city || 'Ville non spécifiée'} • ${categoryLabels[resolveLeadAuditCategory(l)]}</div>
            </div>
        `;
    }).join('');
}

window.changeLeadPage = (delta) => {
    leadCurrentPage += delta;
    renderLeadPage();
    const list = document.getElementById('cc-lead-list');
    if (list) list.scrollTop = 0;
};

window.handleLeadSearch = (val) => {
    leadSearchQuery = val;
    leadCurrentPage = 1;
    renderLeadPage();
};

window.loadApprovedLeads = async function(categoryFilter, forceReload = false) {
    if (categoryFilter) currentCategory = categoryFilter;

    if (allApprovedLeads.length > 0 && !forceReload) {
        sortApprovedLeads();
        leadCurrentPage = 1;
        renderLeadPage();
        return;
    }

    const list = document.getElementById('cc-lead-list');
    if (list) list.innerHTML = '<div class="text-center text-muted mt-3"><div class="spinner-border"></div></div>';

    const user = auth.currentUser;
    if (!user) {
        if (list) list.innerHTML = `<div class="text-center text-danger p-3">Please sign in to view calls.</div>`;
        return;
    }

    let currentAgentId = null;
    try {
        const teamQuery = query(collection(db, "team"), where("email", "==", user.email));
        const teamSnap = await getDocs(teamQuery);
        if (!teamSnap.empty) currentAgentId = teamSnap.docs[0].id;
    } catch (e) {
        console.warn("Team lookup:", e);
    }

    try {
        // High performance query with limit to prevent Firestore connection timeouts
        const q = query(
            collection(db, "leads"),
            where("status", "in", ["APPROVED", "CONTACT_QUEUED", "CONTACTED"]),
            limit(300)
        );

        const snapshot = await getDocs(q);
        let leads = [];
        snapshot.forEach(doc => {
            const d = doc.data();
            d.id = doc.id;
            leads.push(d);
        });

        allApprovedLeads = leads.filter(l => !l.assigned_agent_id || (currentAgentId && l.assigned_agent_id === currentAgentId));
        window.currentLoadedLeads = allApprovedLeads;

        sortApprovedLeads();
        leadCurrentPage = 1;
        renderLeadPage();

        let wanted = null;
        try { wanted = sessionStorage.getItem('ccOpenLead'); sessionStorage.removeItem('ccOpenLead'); } catch (_) { }
        if (wanted) selectColdCallLead(wanted);
        else if (allApprovedLeads.length > 0 && !currentLeadId) selectColdCallLead(allApprovedLeads[0].id);

    } catch (err) {
        console.error("Error loading approved leads:", err);
        if (list) list.innerHTML = `<div class="text-center text-danger p-3">Erreur de chargement: ${err.message}</div>`;
    }
};
const loadApprovedLeads = window.loadApprovedLeads;

function setupFilterListeners() {
    document.querySelectorAll('.cc-filter').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.cc-filter').forEach(b => b.classList.remove('btn-primary'));
            e.target.classList.add('btn-primary');
            currentCategory = e.target.dataset.cat;
            leadCurrentPage = 1;
            renderLeadPage();
        });
    });
}

window.handleSortChange = () => {
    loadApprovedLeads(currentCategory);
};

// --- WORKSPACE LOGIC ---
window.selectColdCallLead = async (id) => {
    try {
        currentLeadId = id;

        // Highlight active item
        document.querySelectorAll('.cc-list-item').forEach(el => el.classList.remove('active-lead'));
        const activeItem = document.querySelector(`.cc-list-item[onclick*="${id}"]`);
        if (activeItem) activeItem.classList.add('active-lead');

        const workspace = document.getElementById('cc-workspace');
        workspace.innerHTML = '<div class="text-center p-4"><div class="spinner-border text-gold"></div><div class="mt-2 text-muted">Loading lead data...</div></div>';

        const docRef = doc(db, "leads", id);
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
            workspace.innerHTML = '<div class="text-center p-4 text-danger">Lead not found.</div>';
            return;
        }
        const data = snap.data();
        data.id = id;

        const tz = getLeadTimezone(data);
        const localTime = formatLeadTime(tz);

        // Determine prospect language (English default for US & Canada ROC, French for QC)
        const isQcLead = /\b(QC|Qu[ée]bec)\b/i.test(`${data.address || ''} ${data.province || ''} ${data.state || ''}`) || data.language === 'fr';
        const leadLang = localStorage.getItem('ccLang:' + id) || (isQcLead ? 'fr' : 'en');

        currentLeadData = data;
        const activeCategory = resolveLeadAuditCategory(data);

        const safeBusinessName = (data.business_name || '').replace(/'/g, "\\'");
        const cleanWebsite = data.website ? data.website.replace(/^https?:\/\//i, '').split('/')[0] : '';
        const websiteLinkHtml = cleanWebsite ? `<a href="${data.website}" target="_blank" style="color:#60a5fa; text-decoration:none;">🌐 ${cleanWebsite}</a>` : '';

        workspace.innerHTML = `
            <div style="flex:1; padding:1.25rem 1.5rem; overflow-y:auto; display:flex; flex-direction:column; gap:14px;">
                
                <!-- Lead Header & Key Context -->
                <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:10px; padding:0.9rem 1.25rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
                    <div>
                        <div style="display:flex; align-items:center; gap:10px;">
                            <div class="text-h" style="font-size:1.6rem; margin:0; line-height:1.2;">${data.business_name}</div>
                            <span class="material-icons text-muted hover-icon" style="font-size:1.05rem; cursor:pointer;" 
                                  onclick="enableInlineEdit('${id}', 'business_name', '${safeBusinessName}')" 
                                  title="Edit Name">edit</span>
                            <span style="font-size:0.75rem; background:rgba(223,165,58,0.15); color:var(--gold); border:1px solid rgba(223,165,58,0.3); padding:2px 8px; border-radius:12px;">🕒 ${localTime}</span>
                            <span style="font-size:0.75rem; background:rgba(59,130,246,0.15); color:#60a5fa; border:1px solid rgba(59,130,246,0.3); padding:2px 8px; border-radius:12px; display:inline-flex; align-items:center; gap:4px;" title="Catégorie issue de l'audit IA">
                                <span class="material-icons" style="font-size:0.9rem;">psychology</span>
                                Audit : <b>${categoryLabels[activeCategory] || activeCategory}</b>
                            </span>
                        </div>
                        <div style="display:flex; align-items:center; gap:14px; margin-top:6px; font-size:0.86rem; color:var(--text-muted); flex-wrap:wrap;">
                            <span>📍 ${data.city || 'Ville non spécifiée'}</span>
                            ${data.dm_name ? `<span style="color:#DFA53A;">👤 Décideur : <b>${data.dm_name}</b></span>` : ''}
                            <span style="color:var(--text-main);">📞 ${data.dm_phone || data.phone || 'Pas de numéro'}</span>
                            ${websiteLinkHtml}
                        </div>
                    </div>

                    <div style="display:flex; align-items:center; gap:8px;">
                        <button class="btn btn-sm" onclick="toggleLeadList()" style="display:flex; align-items:center; gap:5px; font-size:0.8rem; border:1px solid var(--border);">
                            <span class="material-icons" id="cc-toggle-list-icon" style="font-size:1rem;">fullscreen</span>
                            <span id="cc-toggle-list-text">Mode Focus</span>
                        </button>
                    </div>
                </div>

                <!-- FICHE D'APPEL : audit complet du lead -->
                <div id="cc-audit-sheet"></div>

                <!-- APPEL EN DIRECT & TÉLÉRUPTEUR DE QUALIFICATION -->
                <div id="cc-live-call"></div>

                <!-- BARRE D'ACTIONS RAPIDES & RÉSULTAT DE L'APPEL -->
                <div class="card" style="padding:0.9rem 1.25rem; border:1px solid var(--border); border-radius:10px; background:var(--bg-card); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <button class="btn btn-primary btn-sm" onclick="openMeetingModal()" style="font-weight:700; display:flex; align-items:center; gap:5px;">
                            <span class="material-icons" style="font-size:1.1rem;">event</span> Réserver Démo
                        </button>
                        <div style="height:22px; width:1px; background:var(--border); margin:0 4px;"></div>
                        <button class="btn btn-sm" style="border-color:var(--success); color:var(--success); font-weight:600;" onclick="logOutcome('INTERESTED')">
                            ⭐ Intéressé
                        </button>
                        <button class="btn btn-sm" style="border-color:var(--warning); color:var(--warning); font-weight:600;" onclick="logOutcome('CALLBACK')">
                            ⏰ Rappeler plus tard
                        </button>
                        <button class="btn btn-sm" style="border-color:var(--danger); color:var(--danger); font-weight:600;" onclick="logOutcome('NOT_INTERESTED')">
                            ❌ Pas intéressé
                        </button>
                    </div>

                    <div style="display:flex; align-items:center; gap:8px;">
                        <button class="btn btn-sm" style="border:1px solid var(--border); display:flex; align-items:center; gap:4px;" onclick="const el = document.getElementById('cc-notes-box'); el.style.display = el.style.display === 'none' ? 'block' : 'none';">
                            <span class="material-icons" style="font-size:0.95rem;">edit_note</span> Notes
                        </button>
                    </div>
                </div>

                <!--Notes pliables-- >
        <div id="cc-notes-box" style="display:none; background:var(--bg-card); border:1px solid var(--border); border-radius:8px; padding:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <span style="font-size:0.8rem; font-weight:600; color:var(--text-muted);">Notes d'appel</span>
                <span id="save-status" class="text-xs text-muted" style="font-style:italic; opacity:0;">Enregistré</span>
            </div>
            <textarea id="cc-notes" class="form-input" rows="3" placeholder="Notes prises pendant l'appel..." oninput="autoSaveNotes('${id}', this.value)">${data.notes || ''}</textarea>
        </div>
            </div >
            `;
        const auditHost = document.getElementById('cc-audit-sheet');
        if (auditHost) mountAuditSheet(auditHost, data, { lang: leadLang });
        const liveHost = document.getElementById('cc-live-call');
        if (liveHost) mountCallPanel(liveHost, data).catch(e => console.error('Call panel', e));
    } catch (e) {
        console.error("Error loading cold call lead:", e);
        document.getElementById('cc-workspace').innerHTML = `<div class="text-center p-4 text-danger">Error loading data: ${e.message}</div>`;
    }
};

// --- TARGETS ---
window.editTargets = () => {
    const modalHost = document.getElementById('cc-modal-container');

    modalHost.innerHTML = `
        <div class="crm-modal-overlay" onclick="document.getElementById('cc-modal-container').innerHTML=''">
        <div class="crm-modal-content" style="max-width:400px;" onclick="event.stopPropagation()">
            <div class="crm-modal-header">
                <div class="text-h">Set Targets</div>
                <button class="icon-btn" onclick="document.getElementById('cc-modal-container').innerHTML=''"><span class="material-icons">close</span></button>
            </div>
            <div class="crm-modal-body">
                <div class="form-group">
                    <label class="form-label">Daily Calls Target</label>
                    <input type="number" id="target-calls" class="form-input" value="${currentSettings.targetCalls}">
                </div>
                <div class="form-group">
                    <label class="form-label">Weekly Meetings Target</label>
                    <input type="number" id="target-meetings" class="form-input" value="${currentSettings.targetMeetings}">
                </div>
                <div class="form-group">
                    <label class="form-label">Weekly Sales Target</label>
                    <input type="number" id="target-sales" class="form-input" value="${currentSettings.targetSales}">
                </div>
                <div class="form-group">
                    <label class="form-label">Weekly Revenue Target ($)</label>
                    <input type="number" id="target-revenue" class="form-input" value="${currentSettings.targetRevenue}">
                </div>
                <button class="btn btn-primary btn-block mt-3" onclick="saveTargets()">Save Targets</button>
            </div>
        </div>
        </div >
            `;
};

window.saveTargets = () => {
    currentSettings.targetCalls = document.getElementById('target-calls').value;
    currentSettings.targetMeetings = document.getElementById('target-meetings').value;
    currentSettings.targetSales = document.getElementById('target-sales').value;
    currentSettings.targetRevenue = document.getElementById('target-revenue').value;

    localStorage.setItem('cc_settings', JSON.stringify(currentSettings));
    document.getElementById('cc-modal-container').innerHTML = ''; // Close modal
    renderStats(); // Refresh UI
};

window.openMeetingModal = () => {
    console.log('openMeetingModal called. LeadId:', currentLeadId);

    // Current Lead Data
    if (!currentLeadId) {
        if (window.showToast) window.showToast("No lead selected. Please select a lead first.", "warning");
        return;
    }

    const modalHost = document.getElementById('cc-modal-container');
    modalHost.innerHTML = `
        <div class="crm-modal-overlay" onclick="document.getElementById('cc-modal-container').innerHTML=''">
            <div class="crm-modal-content" style="max-width:400px;" onclick="event.stopPropagation()">
                <div class="crm-modal-header">
                    <div class="text-h">Book Video Meeting</div>
                    <button class="icon-btn" onclick="document.getElementById('cc-modal-container').innerHTML=''"><span class="material-icons">close</span></button>
                </div>
                <div class="crm-modal-body">
                    <div class="form-group">
                        <label class="form-label" for="meeting-date">Meeting Date & Time</label>
                        <input type="datetime-local" id="meeting-date" class="form-input">
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="meeting-duration">Duration</label>
                        <select id="meeting-duration" class="form-input" style="background:var(--bg-dark); color:white;">
                            <option value="15">15 Minutes</option>
                            <option value="30" selected>30 Minutes</option>
                            <option value="45">45 Minutes</option>
                            <option value="60">1 Hour</option>
                        </select>
                    </div>
                    <div class="text-xs text-muted mb-3">
                        This will save to your ERP Calendar and open Google Calendar for you to confirm the invite.
                    </div>
                    <button class="btn btn-primary btn-block" onclick="confirmMeetingBooking()">
                        <span class="material-icons text-sm">videocam</span> Book & Open Google Cal
                    </button>
                </div>
            </div>
        </div >
            `;

    // Set default value to tomorrow 10am
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    // Format for datetime-local: YYYY-MM-DDTHH:MM
    const isoString = tomorrow.toLocaleString('sv').replace(' ', 'T').slice(0, 16);
    document.getElementById('meeting-date').value = isoString;
};

window.confirmMeetingBooking = async () => {
    console.log('confirmMeetingBooking called');
    const dateInput = document.getElementById('meeting-date').value;
    const duration = parseInt(document.getElementById('meeting-duration').value);

    if (!dateInput) {
        if (window.showToast) window.showToast("Please select a date and time.", "warning");
        return;
    }

    const startTime = new Date(dateInput);
    const endTime = new Date(startTime.getTime() + duration * 60000);

    // Get Lead Info handling two sources (current loaded lead in UI)
    // Using specific ID selectors to ensure we get the right data
    const businessName = document.querySelector('#field-container-business_name .text-h')?.innerText || 'Unknown Lead';

    // Safety check for Phone/Email selectors
    const phoneEl = document.querySelector('#field-container-phone span:nth-of-type(2)');
    const phone = phoneEl ? phoneEl.innerText.trim() : '';

    const emailEl = document.querySelector('#field-container-email span:nth-of-type(2)');
    const email = emailEl ? emailEl.innerText.trim() : '';

    const notes = document.getElementById('cc-notes')?.value || '';

    // 1. Save to Internal ERP Calendar (Firestore)
    try {
        await addDoc(collection(db, "events"), {
            title: `Meeting: ${ businessName }`,
            start: startTime.toISOString(),
            end: endTime.toISOString(),
            description: `Phone: ${ phone }\nEmail: ${ email }\nNotes: ${ notes }`,
            leadId: currentLeadId,
            type: 'meeting',
            leadName: businessName,
            created_at: new Date().toISOString()
        });

        // Update Stats (Meetings Count)
        document.getElementById('cc-modal-container').innerHTML = '';

    } catch (e) {
        console.error("Error saving internal meeting:", e);
        if (window.showToast) window.showToast("Saved to Google Calendar, but failed to save to ERP: " + e.message, "error");
    }

    // 2. Open Google Calendar Link
    // Format: YYYYMMDDTHHmmSSZ
    const formatGCal = (date) => date.toISOString().replace(/-|:|\.\d\d\d/g, "");

    const gCalUrl = new URL("https://calendar.google.com/calendar/render");
    gCalUrl.searchParams.append("action", "TEMPLATE");
    gCalUrl.searchParams.append("text", `Meeting with ${ businessName } `);
    gCalUrl.searchParams.append("dates", `${ formatGCal(startTime) }/${formatGCal(endTime)}`);

        const details = "Meeting Solutions Quasar Inc.";

        gCalUrl.searchParams.append("details", details);
        gCalUrl.searchParams.append("location", "Google Meet");

        // Only add guest if it looks like an email
        if (email && email.includes('@')) {
            gCalUrl.searchParams.append("add", email);
        }

        window.open(gCalUrl.toString(), '_blank');

        // Log Outcome Automatically
        logOutcome('MEETING_BOOKED');
    };

    window.logOutcome = async (outcome) => {
        if (!currentLeadId) return;

        const notes = document.getElementById('cc-notes').value;

        // Optimistic UI update: Remove from list immediately
        const listItem = document.querySelector(`.cc-list-item[onclick*="${currentLeadId}"]`);
        if (listItem) {
            listItem.style.display = 'none'; // Animate out?
            listItem.remove();
        }
        document.getElementById('cc-workspace').innerHTML = `
        <div style="padding:2rem; text-align:center; color:var(--text-muted); margin-top:10%;">
            <span class="material-icons text-success" style="font-size:3rem;">check_circle</span>
            <p>Outcome Logged: ${outcome.replace('_', ' ')}</p>
            <p class="text-xs">Select another lead to continue.</p>
        </div>
    `;

        try {
            await updateDoc(doc(db, "leads", currentLeadId), {
                status: outcome,
                notes: notes, // Ensure latest notes are saved
                last_contacted: new Date().toISOString(),
                updated_at: new Date().toISOString()
            });

            // Refresh Lists if needed, or just rely on removal
            renderStats(); // Update stats counters

        } catch (e) {
            console.error("Error logging outcome:", e);
            if (window.showToast) window.showToast("Error saving outcome: " + e.message, "error");
            // Revert UI changes if needed, but for now simple error is enough
        }
    };

    window.enableInlineEdit = (id, field, currentValue) => {
        const container = document.getElementById(`field-container-${field}`);
        if (!container) return;

        // Save style for restoration if needed
        // const originalHTML = container.innerHTML; 

        // Create Input
        const input = document.createElement('input');
        input.type = 'text';
        input.value = currentValue;
        input.className = 'form-input';
        input.style.width = '100%';
        input.style.padding = '8px';
        input.style.fontSize = field === 'business_name' ? '1.5rem' : '1rem';

        // Save on Blur or Enter
        const save = () => {
            if (input.dataset.saving === 'true') return; // Prevent double firing
            input.dataset.saving = 'true';
            confirmInlineEdit(id, field, input.value, container);
        };

        input.onblur = save;
        input.onkeydown = (e) => {
            if (e.key === 'Enter') {
                input.blur(); // Triggers save
            }
        };

        container.innerHTML = '';
        container.appendChild(input);
        input.focus();
    };

    window.confirmInlineEdit = async (id, field, newValue, container) => {
        // Optimistic UI update or wait? Let's wait for firestore to be safe, or just render "read" state.
        // If we want to be instant, we render read state immediately.

        // 1. Update DB
        if (newValue) {
            updateLeadField(id, field, newValue);
        }

        // 2. Render Read State back
        // We need to reconstruct the HTML based on field type. 
        // This is a bit duplicative of the main render function but ensures smooth UX without full reload.

        let html = '';
        const safeValue = newValue.replace(/'/g, "\\'"); // escape for onclick

        if (field === 'business_name') {
            html = `
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                <div class="text-h" style="font-size:1.8rem; line-height:1.2;">${newValue}</div>
                <span class="material-icons text-muted hover-icon" style="font-size:1.1rem; cursor:pointer;" 
                      onclick="enableInlineEdit('${id}', 'business_name', '${safeValue}')" 
                      title="Edit Name">edit</span>
            </div>
        `;
        } else if (field === 'phone') {
            html = `
            <div style="display:flex; align-items:center; gap:8px;">
                <span class="material-icons text-gold" style="font-size:1rem;">phone</span>
                <span style="font-size:1rem; font-weight:500;">${newValue || 'No Phone'}</span>
                <span class="material-icons text-muted hover-icon" style="font-size:0.9rem; cursor:pointer;" 
                      onclick="enableInlineEdit('${id}', 'phone', '${safeValue}')" 
                      title="Edit Phone">edit</span>
            </div>
        `;
        } else if (field === 'email') {
            html = `
            <div style="display:flex; align-items:center; gap:8px;">
                <span class="material-icons text-gold" style="font-size:1rem;">email</span>
                <span style="font-size:1rem; font-weight:500;">${newValue || 'No Email'}</span>
                <span class="material-icons text-muted hover-icon" style="font-size:0.9rem; cursor:pointer;" 
                      onclick="enableInlineEdit('${id}', 'email', '${safeValue}')" 
                      title="Edit Email">edit</span>
            </div>
        `;
        } else if (field === 'website') {
            let displayUrl = 'No Website';
            try { displayUrl = new URL(newValue).hostname; } catch (e) { displayUrl = newValue || 'No Website'; }
            html = `
            <div style="display:flex; align-items:center; gap:8px;">
                <span class="material-icons text-gold" style="font-size:1rem;">language</span>
                <a href="${newValue}" target="_blank" class="hover-underline" style="font-size:0.9rem; text-decoration:none; color: #60a5fa;">
                    ${displayUrl}
                </a>
                <span class="material-icons text-muted hover-icon" style="font-size:0.9rem; cursor:pointer;" 
                      onclick="enableInlineEdit('${id}', 'website', '${safeValue}')" 
                      title="Edit URL">edit</span>
            </div>
        `;
        }

        container.innerHTML = html;
    };

    // --- UPDATE FIELD LOGIC ---
    // (Kept as is, but remove promptUpdateLeadField if it exists above this block in previous version)
    window.updateLeadField = async (id, field, value) => {
        try {
            await updateDoc(doc(db, "leads", id), {
                [field]: value,
                updated_at: new Date().toISOString()
            });

            // Update list item text immediately if name changed
            if (field === 'business_name') {
                loadApprovedLeads(document.querySelector('.cc-filter.btn-primary').dataset.cat);
            }

        } catch (e) {
            console.error(e);
            if (window.showToast) window.showToast('Error saving change.', 'error');
        }
    };

    // --- NOTES AUTO-SAVE LOGIC ---
    let saveTimer = null;
    window.autoSaveNotes = (id, text) => {
        // Show "Saving..." immediately
        const status = document.getElementById('save-status');
        if (status) {
            status.innerText = 'Saving...';
            status.style.opacity = '1';
            status.className = 'text-xs text-warning';
        }

        // Clear previous timer
        if (saveTimer) clearTimeout(saveTimer);

        // Set new timer (Debounce 1s)
        saveTimer = setTimeout(async () => {
            try {
                await updateDoc(doc(db, "leads", id), {
                    notes: text
                });
                if (status) {
                    status.innerText = 'Saved';
                    status.className = 'text-xs text-success';
                    setTimeout(() => { if (status) status.style.opacity = '0'; }, 2000);
                }
            } catch (e) {
                console.error("Auto-save failed", e);
                if (status) {
                    status.innerText = 'Error Saving';
                    status.className = 'text-xs text-danger';
                }
            }
        }, 1000);
    };

    // Explicitly expose functions to global scope for HTML onclick handlers
    // The call script and the sheet follow the language of the call panel
    window.onColdCallLangChange = (newLang) => window.auditSheetLang?.(newLang);

    // --- POWER DIALER MULTI-LINE SESSIONS & ERGONOMICS ---
    let activeSessionId = null;
    let sessionUnsub = null;

    window.setParallelLines = (count) => {
        localStorage.setItem('cc_parallel_lines', count);
        document.querySelectorAll('.cc-line-pill').forEach(btn => {
            const val = parseInt(btn.innerText, 10);
            btn.classList.toggle('btn-primary', val === count);
            btn.classList.toggle('active', val === count);
        });
    };

    window.toggleLeadList = () => {
        const leftCol = document.getElementById('cc-left-col');
        const layout = document.getElementById('cc-layout-container');
        const btnText = document.getElementById('cc-toggle-list-text');
        const btnIcon = document.getElementById('cc-toggle-list-icon');
        if (!leftCol || !layout) return;

        const isHidden = leftCol.style.display === 'none';
        if (isHidden) {
            leftCol.style.display = 'flex';
            layout.style.gridTemplateColumns = '320px 1fr';
            if (btnText) btnText.textContent = 'Mode Focus';
            if (btnIcon) btnIcon.textContent = 'fullscreen';
        } else {
            leftCol.style.display = 'none';
            layout.style.gridTemplateColumns = '1fr';
            if (btnText) btnText.textContent = 'Afficher Liste';
            if (btnIcon) btnIcon.textContent = 'fullscreen_exit';
        }
    };

    window.toggleColdCallSession = async () => {
        const btn = document.getElementById('cc-session-btn');
        const btnText = document.getElementById('cc-session-btn-text');
        const btnIcon = document.getElementById('cc-session-icon');
        const statusText = document.getElementById('cc-session-status');

        if (activeSessionId) {
            try {
                if (btn) btn.disabled = true;
                if (statusText) statusText.textContent = 'Arrêt de la session...';
                await api(`/sessions/${activeSessionId}/stop`, { method: 'POST' });
                if (sessionUnsub) { sessionUnsub(); sessionUnsub = null; }
                activeSessionId = null;
                if (btn) {
                    btn.disabled = false;
                    btn.className = 'btn btn-primary btn-sm';
                }
                if (btnText) btnText.textContent = 'Démarrer Session Multi-Lignes';
                if (btnIcon) btnIcon.textContent = 'play_arrow';
                if (statusText) statusText.textContent = 'Prêt';
            } catch (e) {
                erpAlert('Erreur arrêt de session: ' + e.message);
                if (btn) btn.disabled = false;
            }
            return;
        }

        const lines = parseInt(localStorage.getItem('cc_parallel_lines') || '3', 10);
        const leads = window.currentLoadedLeads || [];
        const eligibleLeadIds = leads
            .filter(l => !['CLIENT', 'CONVERTED', 'NOT_INTERESTED'].includes((l.status || '').toUpperCase()))
            .map(l => l.id);

        if (!eligibleLeadIds.length) {
            erpAlert('Aucun lead disponible pour lancer la session.');
            return;
        }

        try {
            if (btn) btn.disabled = true;
            if (statusText) statusText.textContent = 'Connexion casque (WebRTC)...';

            await getWebRtcDevice();

            const res = await api('/sessions', {
                method: 'POST',
                body: JSON.stringify({
                    mode: 'webrtc',
                    parallelLines: lines,
                    leadIds: eligibleLeadIds
                })
            });

            activeSessionId = res.sessionId;
            if (btn) {
                btn.disabled = false;
                btn.className = 'btn btn-danger btn-sm';
            }
            if (btnText) btnText.textContent = 'Arrêter la Session';
            if (btnIcon) btnIcon.textContent = 'stop';
            if (statusText) statusText.textContent = `En cours (${lines} lignes simultanées)`;

            sessionUnsub = onSnapshot(doc(db, 'cc_sessions', activeSessionId), (snap) => {
                if (!snap.exists()) return;
                const data = snap.data();
                if (data.status === 'ended') {
                    activeSessionId = null;
                    if (btn) btn.className = 'btn btn-primary btn-sm';
                    if (btnText) btnText.textContent = 'Démarrer Session Multi-Lignes';
                    if (btnIcon) btnIcon.textContent = 'play_arrow';
                    if (statusText) statusText.textContent = 'Session terminée';
                    if (sessionUnsub) { sessionUnsub(); sessionUnsub = null; }
                    return;
                }

                if (data.activeLeadId && data.activeLeadId !== currentLeadId) {
                    window.selectColdCallLead(data.activeLeadId);
                    if (statusText) statusText.textContent = `En ligne avec : ${data.activeBusiness || 'Prospect'}`;
                } else if (data.status === 'dialing-batch') {
                    if (statusText) statusText.textContent = `Appel de ${data.currentBatch?.length || lines} lignes en simultané...`;
                }
            });
        } catch (e) {
            console.error('Erreur démarrage session:', e);
            erpAlert('Impossible de démarrer la session: ' + e.message);
            if (btn) btn.disabled = false;
            if (statusText) statusText.textContent = 'Erreur';
        }
    };

    window.initColdCall = initColdCall;
    console.log('hacker_voice_im_in: Cold Call Module Loaded');
