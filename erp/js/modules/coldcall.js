import { db, auth } from '../firebase-config.js';
import { collection, query, where, getDocs, doc, getDoc, updateDoc, addDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { t } from '../services/translationService.js';
import { erpConfirm, erpAlert } from '../services/uiService.js';
import { mountCallPanel } from './coldcall_live.js?v=2';

// --- STATE ---
let currentScriptId = null;
let currentLeadId = null;
let currentCategory = 'ALL';
let currentSettings = {
    targetCalls: 20,
    targetMeetings: 2,
    targetSales: 1,
    targetRevenue: 1000
};

const categoryLabels = {
    'GENERAL': 'General Pitch',
    'NO_WEBSITE': 'No Website Fix',
    'DATED_DESIGN': 'Modernization',
    'BAD_RANKING': 'SEO / Visibility',
    'OTHER': 'Custom'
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
export async function initColdCall() {
    console.log('Initializing Cold Call Module...');

    // Load Settings
    await loadSettings();

    const container = document.getElementById('view-coldcall');
    container.innerHTML = `
        <!-- Top Stats Bar -->
        <div id="cc-stats-bar" class="card" style="display:flex; justify-content:space-between; align-items:center; padding:1rem; margin-bottom:1rem; flex-wrap:wrap; gap:10px;">
             <!-- Injected via renderStats() -->
        </div>

        <div style="display:grid; grid-template-columns: 350px 1fr; gap:1rem; height: calc(100vh - 140px);">
            
            <!-- LEFT: Lead List -->
            <div class="card" style="display:flex; flex-direction:column; padding:0; overflow:hidden;">
                <div style="padding:1rem; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                    <div class="text-h text-gold" style="margin:0;">Call List</div>
                    <button class="btn btn-sm" onclick="openScriptsManager()">Scripts</button>
                </div>
                
                <!-- Filters and Sort -->
                <div style="padding:0.5rem; display:flex; flex-direction:column; gap:10px; border-bottom:1px solid var(--border);">
                    <div style="display:flex; gap:5px; overflow-x:auto;">
                         <button class="btn btn-sm btn-primary cc-filter" data-cat="ALL">All</button>
                         <button class="btn btn-sm cc-filter" data-cat="NO_WEBSITE">No Web</button>
                         <button class="btn btn-sm cc-filter" data-cat="DATED_DESIGN">Dated</button>
                         <button class="btn btn-sm cc-filter" data-cat="BAD_RANKING">SEO</button>
                    </div>
                    <select id="cc-sort-select" onchange="handleSortChange()" style="background:var(--bg-dark); color:var(--text-main); border:1px solid var(--border); padding:6px 10px; border-radius:4px; font-size:0.8rem; cursor:pointer; width:100%; outline:none;">
                        <option value="date_desc">Date Added (Newest First)</option>
                        <option value="date_asc">Date Added (Oldest First)</option>
                        <option value="name_asc">Business Name (A-Z)</option>
                        <option value="name_desc">Business Name (Z-A)</option>
                    </select>
                </div>

                <div id="cc-lead-list" style="flex:1; overflow-y:auto;">
                    <div class="text-center text-muted mt-3">Loading leads...</div>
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

    renderStats();
    loadApprovedLeads('ALL');
    setupFilterListeners();
}

// --- LOADERS ---
async function loadSettings() {
    const saved = localStorage.getItem('cc_settings');
    if (saved) currentSettings = JSON.parse(saved);
}

async function renderStats() {
    const bar = document.getElementById('cc-stats-bar');
    if (!bar) return;

    // TODO: Connect 'Actual' to real logs later. For now, 0 or mock.
    // TODO: Connect 'Actual' to real logs later. For now, 0 or mock.
    bar.innerHTML = `
        <div style="display:flex; align-items:center; margin-right:15px; border-right:1px solid var(--border); padding-right:15px; cursor:pointer;" onclick="editTargets()" title="Edit Targets">
            <span class="material-icons text-gold" style="font-size:1.5rem; margin-right:8px;">track_changes</span>
            <div class="text-h" style="font-size:1rem;">Targets</div>
        </div>
        <div class="stat-item" style="padding: 0 10px;">
            <div class="text-xs text-muted">Calls</div>
            <div class="text-h" style="font-size:1rem;"><span id="cc-stat-calls">0</span> / <span class="text-gold edit-target" onclick="editTargets()">${currentSettings.targetCalls}</span></div>
        </div>
        <div class="stat-item" style="padding: 0 10px;">
            <div class="text-xs text-muted">Meetings</div>
            <div class="text-h" style="font-size:1rem;"><span id="cc-stat-meetings">0</span> / <span class="text-gold edit-target" onclick="editTargets()">${currentSettings.targetMeetings}</span></div>
        </div>
        <div class="stat-item" style="padding: 0 10px;">
            <div class="text-xs text-muted">Sales</div>
            <div class="text-h" style="font-size:1rem;"><span id="cc-stat-sales">0</span> / <span class="text-gold edit-target" onclick="editTargets()">${currentSettings.targetSales}</span></div>
        </div>
        <div class="stat-item" style="padding: 0 10px;">
            <div class="text-xs text-muted">Revenue</div>
            <div class="text-h" style="font-size:1rem;">$<span id="cc-stat-revenue">0</span> / <span class="text-gold edit-target" onclick="editTargets()">${currentSettings.targetRevenue}</span></div>
        </div>
    `;

    try {
        const leadsSnap = await getDocs(collection(db, "leads"));
        let callsCount = 0;
        let meetingsCount = 0;
        let salesCount = 0;
        let revenueTotal = 0;

        leadsSnap.forEach(docSnap => {
            const d = docSnap.data();
            const status = (d.status || '').toUpperCase();
            if (d.lastCallDate || d.last_contacted || ['CONTACTED', 'INTERESTED', 'CALLBACK', 'NOT_INTERESTED', 'MEETING_BOOKED', 'MEETING_SCHEDULED', 'CLIENT'].includes(status)) {
                callsCount++;
            }
            if (['MEETING_BOOKED', 'MEETING_SCHEDULED'].includes(status)) {
                meetingsCount++;
            }
            if (['CLIENT', 'CONVERTED', 'CLOSED_WON'].includes(status)) {
                salesCount++;
                revenueTotal += parseFloat(d.revenue || d.deal_value || d.value || 0) || 0;
            }
        });

        const callsEl = document.getElementById('cc-stat-calls');
        const meetingsEl = document.getElementById('cc-stat-meetings');
        const salesEl = document.getElementById('cc-stat-sales');
        const revenueEl = document.getElementById('cc-stat-revenue');

        if (callsEl) callsEl.innerText = callsCount;
        if (meetingsEl) meetingsEl.innerText = meetingsCount;
        if (salesEl) salesEl.innerText = salesCount;
        if (revenueEl) revenueEl.innerText = revenueTotal.toLocaleString('en-CA', { maximumFractionDigits: 0 });
    } catch (err) {
        console.warn("Error computing coldcall performance stats:", err);
    }
}
const renderPerformanceHeader = renderStats;
/*
        </div>
    `;
}

*/
async function loadApprovedLeads(categoryFilter) {
    const list = document.getElementById('cc-lead-list');
    list.innerHTML = '<div class="text-center text-muted mt-3"><div class="spinner-border"></div></div>';

    const user = auth.currentUser;
    if (!user) {
        list.innerHTML = `<div class="text-center text-danger p-3">Please sign in to view calls.</div>`;
        return;
    }

    // 1. Find the current user's "Team Member ID" by email
    // This assumes the 'team' collection has documents with an 'email' field matching auth.currentUser.email
    let currentAgentId = null;
    try {
        const teamQuery = query(collection(db, "team"), where("email", "==", user.email));
        const teamSnap = await getDocs(teamQuery);
        if (!teamSnap.empty) {
            currentAgentId = teamSnap.docs[0].id;
        } else {
            console.warn("Current user not found in 'team' collection. Showing NO leads.");
        }
    } catch (e) {
        console.error("Error fetching team profile:", e);
    }

    let q = query(
        collection(db, "leads"),
        where("status", "in", ["APPROVED", "CONTACT_QUEUED", "CONTACTED"])
    );

    const snapshot = await getDocs(q);
    let leads = [];
    snapshot.forEach(doc => {
        const d = doc.data();
        d.id = doc.id;
        leads.push(d);
    });

    // 2. Filter by Assigned Agent
    // Leads assigned to this salesperson + leads not assigned to anyone (leads assigned to someone else stay hidden)
    leads = leads.filter(l => !l.assigned_agent_id || (currentAgentId && l.assigned_agent_id === currentAgentId));

    if (categoryFilter !== 'ALL') {
        leads = leads.filter(l => l.lead_quality_category === categoryFilter);
    }

    const sortVal = document.getElementById('cc-sort-select') ? document.getElementById('cc-sort-select').value : 'date_desc';
    leads.sort((a, b) => {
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

    if (leads.length === 0) {
        list.innerHTML = `<div class="text-center text-muted p-3">Aucun lead à appeler.</div>`;
        return;
    }

    list.innerHTML = leads.map(l => {
        const tz = getLeadTimezone(l);
        const localTime = formatLeadTime(tz);
        return `
            <div class="cc-list-item" onclick="selectColdCallLead('${l.id}')">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div style="font-weight:bold;">${l.business_name}</div>
                    <div class="text-muted" style="font-size: 0.7rem; font-weight: normal;">
                        ${localTime.split(' ').slice(0, 2).join(' ')}
                    </div>
                </div>
                <div class="text-xs text-muted">${l.city} • ${l.lead_quality_category || 'Other'}</div>
            </div>
        `;
    }).join('');

    // A lead opened from its demo (Démos web → "Open in Cold calling"), else the first one
    let wanted = null;
    try { wanted = sessionStorage.getItem('ccOpenLead'); sessionStorage.removeItem('ccOpenLead'); } catch (_) { }
    if (wanted) selectColdCallLead(wanted);
    else if (leads.length > 0) selectColdCallLead(leads[0].id);
}

function setupFilterListeners() {
    document.querySelectorAll('.cc-filter').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.cc-filter').forEach(b => b.classList.remove('btn-primary'));
            e.target.classList.add('btn-primary');
            currentCategory = e.target.dataset.cat;
            loadApprovedLeads(currentCategory);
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

        // Fetch All Scripts for Dropdown
        let allScripts = [];
        try {
            const scriptsSnap = await getDocs(collection(db, "scripts"));
            scriptsSnap.forEach(doc => {
                allScripts.push({ id: doc.id, ...doc.data() });
            });
        } catch (e) { console.error("Error loading scripts", e); }

        // Find Best Script Match (Default)
        const category = data.lead_quality_category || 'OTHER';
        let activeScript = null;

        if (data.selected_script_id) {
            activeScript = allScripts.find(s => s.id === data.selected_script_id);
        }

        if (!activeScript) {
            activeScript = allScripts.find(s => s.category === category) || allScripts[0] || null;
        }

        // Store scripts globally for local switching
        window.availableScripts = allScripts;

        // Organize and Sort Scripts
        allScripts.sort((a, b) => {
            const catA = categoryLabels[a.category] || a.category;
            const catB = categoryLabels[b.category] || b.category;
            if (catA !== catB) return catA.localeCompare(catB);
            return a.title.localeCompare(b.title);
        });

        // Generate Script Options with Grouping
        let scriptOptions = '<option value="">-- Choose a Script --</option>';
        let lastCategory = null;
        allScripts.forEach(s => {
            const catLabel = categoryLabels[s.category] || s.category;
            if (catLabel !== lastCategory) {
                if (lastCategory !== null) scriptOptions += '</optgroup>';
                scriptOptions += `<optgroup label="${catLabel}">`;
                lastCategory = catLabel;
            }
            const isSelected = activeScript && s.id === activeScript.id ? 'selected' : '';
            scriptOptions += `<option value="${s.id}" ${isSelected}>${s.title}</option>`;
        });
        if (lastCategory !== null) scriptOptions += '</optgroup>';

        // Generate Sidebar Script List
        let sidebarScriptsHtml = '';
        allScripts.forEach(s => {
            const isActive = activeScript && s.id === activeScript.id;
            sidebarScriptsHtml += `
                <div class="sidebar-script-item ${isActive ? 'active' : ''}" 
                     data-script-id="${s.id}"
                     onclick="updateScriptView('${s.id}')"
                     style="padding: 8px 10px; border-radius: 6px; cursor: pointer; font-size: 0.8rem; margin-bottom: 4px; border: 1px solid ${isActive ? 'var(--gold)' : 'transparent'}; background: ${isActive ? 'rgba(223, 165, 58, 0.1)' : 'rgba(255,255,255,0.03)'}; transition: all 0.2s;">
                    <div style="font-weight: ${isActive ? 'bold' : 'normal'}; color: ${isActive ? 'var(--gold)' : 'var(--text-main)'};">${s.title}</div>
                    <div style="font-size: 0.65rem; color: var(--text-muted);">${categoryLabels[s.category] || s.category}</div>
                </div>
            `;
        });


        workspace.innerHTML = `
            <div style="display:flex; flex:1; overflow:hidden;">
                <!-- Main Content: Script & Data -->
                <div style="flex:1; padding:1.5rem; overflow-y:auto; border-right:1px solid var(--border);">
                    
                    <!-- Lead Header -->
                    <div style="display:flex; justify-content:space-between; margin-bottom:1.5rem; align-items: flex-start; gap: 20px;">
                        
                        <!-- LEFT: Lead Info (Fixed Width) -->
                        <div style="width:300px;">
                            
                            <!-- Business Name -->
                            <div class="field-container" id="field-container-business_name">
                                <div style="display:flex; align-items:center; gap:10px; margin-bottom:5px;">
                                    <div class="text-h" style="font-size:1.8rem; line-height:1.2;">${data.business_name}</div>
                                    <span class="material-icons text-muted hover-icon" style="font-size:1.1rem; cursor:pointer;" 
                                          onclick="enableInlineEdit('${id}', 'business_name', '${data.business_name.replace(/'/g, "\\'")}')" 
                                          title="Edit Name">edit</span>
                                </div>
                                <div style="display:flex; align-items:center; gap:6px; margin-bottom:10px;">
                                    <span class="material-icons text-muted" style="font-size:0.9rem;">schedule</span>
                                    <span style="font-size:0.75rem; color:var(--text-muted);">Local Time: ${localTime}</span>
                                </div>
                                <!-- Pain Points -->
                                <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:10px;">
                                    ${data.pain_signals && data.pain_signals.length > 0 ?
                data.pain_signals.map(s =>
                    `<span style="background:rgba(244, 67, 54, 0.15); color:var(--danger); border:1px solid var(--danger); padding:3px 8px; border-radius:4px; font-size:0.7rem; font-weight:bold; letter-spacing:0.5px;">${s.replace(/_/g, ' ')}</span>`
                ).join('')
                : ''}
                                </div>
                            </div>

                            <!-- Phone -->
                            <div class="field-container" id="field-container-phone" style="margin-bottom:5px;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="material-icons text-gold" style="font-size:1rem;">phone</span>
                                    <span style="font-size:1rem; font-weight:500;">${data.phone || 'No Phone'}</span>
                                    <span class="material-icons text-muted hover-icon" style="font-size:0.9rem; cursor:pointer;" 
                                          onclick="enableInlineEdit('${id}', 'phone', '${data.phone ? data.phone.replace(/'/g, "\\'") : ''}')" 
                                          title="Edit Phone">edit</span>
                                </div>
                            </div>

                            <!-- Email -->
                            <div class="field-container" id="field-container-email" style="margin-bottom:5px;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="material-icons text-gold" style="font-size:1rem;">email</span>
                                    <span style="font-size:1rem; font-weight:500;">${data.email || 'No Email'}</span>
                                    <span class="material-icons text-muted hover-icon" style="font-size:0.9rem; cursor:pointer;" 
                                          onclick="enableInlineEdit('${id}', 'email', '${data.email ? data.email.replace(/'/g, "\\'") : ''}')" 
                                          title="Edit Email">edit</span>
                                </div>
                            </div>

                            <!-- Website -->
                            <div class="field-container" id="field-container-website">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="material-icons text-gold" style="font-size:1rem;">language</span>
                                    <a href="${data.website}" target="_blank" class="hover-underline" style="font-size:0.9rem; text-decoration:none; color: #60a5fa;">
                                        ${data.website ? (data.website.startsWith('http') ? new URL(data.website).hostname : data.website) : 'No Website'}
                                    </a>
                                    <span class="material-icons text-muted hover-icon" style="font-size:0.9rem; cursor:pointer;" 
                                          onclick="enableInlineEdit('${id}', 'website', '${data.website ? data.website.replace(/'/g, "\\'") : ''}')" 
                                          title="Edit URL">edit</span>
                                </div>
                            </div>
                        </div>
                        
                        <!-- MIDDLE: Decision Maker Info (Centered) -->
                        <div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                        ${(data.dm_name || data.dm_email || data.dm_phone) ? `
                             <div class="text-xs text-muted uppercase mb-2" style="letter-spacing:1px; color:#DFA53A; font-weight:bold;">Decision Maker</div>
                             
                             ${data.dm_name ? `
                             <div class="field-container" style="margin-bottom:2px;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="material-icons" style="font-size:1rem; color:#DFA53A;">person</span>
                                    <span style="font-size:1.1rem; font-weight:600;">${data.dm_name}</span>
                                </div>
                             </div>` : ''}

                             ${data.dm_phone ? `
                             <div class="field-container" style="margin-bottom:2px;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="material-icons" style="font-size:1rem; color:#DFA53A;">contact_phone</span>
                                    <span style="font-size:1rem; font-weight:500;">${data.dm_phone}</span>
                                </div>
                             </div>` : ''}

                             ${data.dm_email ? `
                             <div class="field-container" style="margin-bottom:2px;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="material-icons" style="font-size:1rem; color:#DFA53A;">alternate_email</span>
                                    <span style="font-size:1rem; font-weight:500;">${data.dm_email}</span>
                                </div>
                             </div>` : ''}
                        ` : ''}
                        </div>

                        <!-- RIGHT: Script Selector -->
                        <div style="width:250px; text-align:right;">
                             <label class="text-xs text-muted uppercase mb-1" style="display:block;">Call Script</label>
                             <select onchange="updateScriptView(this.value)" 
                                     style="width:100%; background:var(--bg-card); color:var(--text-main); border:1px solid var(--border); padding:8px; border-radius:6px; font-size:0.9rem; cursor:pointer; outline:none;">
                                ${scriptOptions || '<option value="">No Scripts Available</option>'}
                            </select>
                            <div class="text-xs text-muted mt-1" style="cursor:pointer; text-decoration:underline;" onclick="openScriptsManager()">Manage Scripts</div>
                        </div>

                    </div>

                    <!-- Call through the ERP: live transcript, qualification, summary -->
                    <div id="cc-live-call"></div>

                    <!-- Script Section -->
                    <div class="card" style="background:#000; border:1px solid var(--gold-dim);">
                        <div style="display:flex; justify-content:space-between; border-bottom:1px solid var(--border); padding:10px;">
                            <span class="text-gold font-bold" id="script-display-title">SCRIPT: ${activeScript ? activeScript.title : 'None Selected'}</span>
                        </div>
                        <div id="script-display-content" style="padding:1.5rem; line-height:1.6; font-size:1rem; white-space:pre-wrap;">${activeScript ? activeScript.content : 'No script found. Please add one in the Scripts Manager.'}</div>
                    </div>

                    <!-- Notes -->
                    <div class="form-group mt-3">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <label class="form-label">Call Notes</label>
                            <span id="save-status" class="text-xs text-muted" style="font-style:italic; opacity:0;">Saved</span>
                        </div>
                        <textarea id="cc-notes" class="form-input" rows="5" placeholder="Jotted down notes..." 
                                  oninput="autoSaveNotes('${id}', this.value)">${data.notes || ''}</textarea>
                    </div>

                </div>

                <!-- Right Actions Sidebar -->
                <div style="width:250px; padding:1.5rem; background:var(--bg-card);">
                    <div class="text-h text-sm uppercase text-muted mb-2">Actions</div>

                    <button class="btn btn-block mb-2" onclick="openMeetingModal()">
                        <span class="material-icons text-sm">videocam</span> Book Meeting
                    </button>

                    <div class="divider" style="margin:1rem 0; border-top:1px solid var(--border);"></div>

                    <div class="text-h text-sm uppercase text-muted mb-2">Log Outcome</div>
                    <button class="btn btn-block mb-2" style="border-color:var(--success); color:var(--success);" onclick="logOutcome('INTERESTED')">Interested</button>
                    <button class="btn btn-block mb-2" style="border-color:var(--warning); color:var(--warning);" onclick="logOutcome('CALLBACK')">Call Back Later</button>
                    <button class="btn btn-block mb-4" style="border-color:var(--danger); color:var(--danger);" onclick="logOutcome('NOT_INTERESTED')">Not Interested</button>

                    <!-- NEW: SCRIPT LIBRARY -->
                    <div class="divider" style="margin:1rem 0; border-top:1px solid var(--border);"></div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                        <div class="text-h text-sm uppercase text-muted" style="margin:0;">Script Library</div>
                        <span class="material-icons text-muted" style="font-size:1.1rem; cursor:pointer;" onclick="openScriptsManager()" title="Manage Scripts">settings</span>
                    </div>
                    <div id="quick-script-library" style="max-height: 250px; overflow-y: auto; padding-right: 5px;">
                        ${sidebarScriptsHtml}
                    </div>

                </div>
            </div>
        `;
        const liveHost = document.getElementById('cc-live-call');
        if (liveHost) mountCallPanel(liveHost, data).catch(e => console.error('Call panel', e));
    } catch (e) {
        console.error("Error loading cold call lead:", e);
        document.getElementById('cc-workspace').innerHTML = `<div class="text-center p-4 text-danger">Error loading data: ${e.message}</div>`;
    }
};

async function getBestScript(category) {
    if (!category) category = 'GENERAL';

    try {
        // Try exact category match
        let q = query(collection(db, "scripts"), where("category", "==", category));
        let snap = await getDocs(q);

        if (!snap.empty) return snap.docs[0].data();

        // Fallback to GENERAL
        if (category !== 'GENERAL') {
            q = query(collection(db, "scripts"), where("category", "==", "GENERAL"));
            snap = await getDocs(q);
            if (!snap.empty) return snap.docs[0].data();
        }

        return null;
    } catch (e) {
        console.warn("Script fetch error (likely index or network):", e);
        return null;
    }
}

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

// --- SCRIPTS MANAGER ---
window.openScriptsManager = async () => {
    const modalHost = document.getElementById('cc-modal-container');

    // Fetch all scripts
    const snap = await getDocs(collection(db, "scripts"));
    let scriptsHtml = '';
    snap.forEach(doc => {
        const d = doc.data();
        scriptsHtml += `
    <div class="list-item" onclick="editScript('${doc.id}')">
        <div>
            <div style="font-weight:bold;">${d.title}</div>
            <div class="text-xs text-muted">Category: ${d.category}</div>
        </div>
    </div>
    `;
    });

    modalHost.innerHTML = `
    <div class="crm-modal-overlay" onclick="document.getElementById('cc-modal-container').innerHTML=''">
        <div class="crm-modal-content" onclick="event.stopPropagation()">
            <div class="crm-modal-header">
                <div class="text-h">Scripts Manager</div>
                <button class="icon-btn" onclick="createNewScript()"><span class="material-icons">add</span></button>
            </div>
            <div class="crm-modal-body">
                <div id="script-list">
                    ${scriptsHtml || '<p class="text-muted text-center">No scripts yet.</p>'}
                </div>
                <hr class="my-3" style="border:0; border-top:1px solid var(--border);">
                    <div id="script-editor" style="display:none;">
                        <input type="hidden" id="edit-script-id">
                            <div class="form-group">
                                <label class="form-label" for="edit-script-title">Title</label>
                                <input type="text" id="edit-script-title" class="form-input">
                            </div>
                            <div class="form-group">
                                <label class="form-label" for="edit-script-cat">Category</label>
                                <select id="edit-script-cat" class="form-input" style="color:white; background:var(--bg-dark);">
                                    <option value="GENERAL">General</option>
                                    <option value="NO_WEBSITE">No Website</option>
                                    <option value="DATED_DESIGN">Dated Design</option>
                                    <option value="BAD_RANKING">Bad Ranking (SEO)</option>
                                    <option value="OTHER">Other</option>
                                </select>
                            </div>
                            <div class="form-group">
                                <label class="form-label" for="edit-script-body">Script Body</label>
                                <textarea id="edit-script-body" class="form-input" rows="10"></textarea>
                            </div>
                            <button class="btn btn-primary btn-block" onclick="saveScript()">Save Script</button>
                            <button class="btn btn-block btn-text text-danger mt-2" onclick="deleteScript()">Delete</button>
                    </div>
            </div>
        </div>
    </div>
    `;
};

window.createNewScript = () => {
    document.getElementById('script-editor').style.display = 'block';
    document.getElementById('edit-script-id').value = '';
    document.getElementById('edit-script-title').value = '';
    document.getElementById('edit-script-body').value = '';
};

window.editScript = async (id) => {
    const snap = await getDoc(doc(db, "scripts", id));
    if (!snap.exists()) return;
    const d = snap.data();

    document.getElementById('script-editor').style.display = 'block';
    document.getElementById('edit-script-id').value = id;
    document.getElementById('edit-script-title').value = d.title;
    document.getElementById('edit-script-cat').value = d.category;
    document.getElementById('edit-script-body').value = d.content;
};

window.saveScript = async () => {
    const id = document.getElementById('edit-script-id').value;
    const data = {
        title: document.getElementById('edit-script-title').value,
        category: document.getElementById('edit-script-cat').value,
        content: document.getElementById('edit-script-body').value,
        updated_at: new Date().toISOString()
    };

    if (id) {
        await updateDoc(doc(db, "scripts", id), data);
    } else {
        await addDoc(collection(db, "scripts"), data);
    }

    // Refresh
    openScriptsManager();
};

window.deleteScript = async () => {
    const id = document.getElementById('edit-script-id').value;
    if (id && window.showConfirmModal) {
        return window.showConfirmModal({
            title: 'Supprimer le script',
            message: 'Êtes-vous sûr de vouloir supprimer ce script ?',
            confirmText: 'Supprimer',
            cancelText: 'Annuler',
            onConfirm: async () => {
                try {
                    await deleteDoc(doc(db, "scripts", id));
                    if (window.showToast) window.showToast('Script supprimé', 'success');
                    openScriptsManager();
                } catch (e) {
                    console.error("Error deleting script:", e);
                    if (window.showToast) window.showToast("Erreur lors de la suppression", "error");
                }
            }
        });
    }
    if (id && await erpConfirm("Delete script?")) {
        // Deletion logic omitted for brevity (Firebase deleteDoc needed in import)
        // Ideally: await deleteDoc(doc(db, "scripts", id));
        await deleteDoc(doc(db, "scripts", id));
        if (window.showToast) window.showToast('Script supprimé', 'success');
        openScriptsManager();
    }
};

// --- MEETING LOGIC ---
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
        </div>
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
            title: `Meeting: ${businessName}`,
            start: startTime.toISOString(),
            end: endTime.toISOString(),
            description: `Phone: ${phone}\nEmail: ${email}\nNotes: ${notes}`,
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
    gCalUrl.searchParams.append("text", `Meeting with ${businessName}`);
    gCalUrl.searchParams.append("dates", `${formatGCal(startTime)}/${formatGCal(endTime)}`);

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

// --- CHANGE CATEGORY LOGIC ---
window.changeLeadCategory = async (id, newCategory) => {
    if (!newCategory) return;
    try {
        await updateDoc(doc(db, "leads", id), {
            lead_quality_category: newCategory,
            updated_at: new Date().toISOString()
        });
        // Reload the workspace (updates script)
        selectColdCallLead(id);

        // Optional: Reload list if we want to reflect change in list immediately, 
        // but that might reset scroll position. For now, workspace update is key.

    } catch (e) {
        console.error(e);
        if (window.showToast) window.showToast('Error updating category.', 'error');
    }
};

// --- INLINE EDIT LOGIC ---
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
window.updateScriptView = async (scriptId) => {
    if (!window.availableScripts) return;
    const script = window.availableScripts.find(s => s.id === scriptId);

    // Update UI immediately
    if (script) {
        document.getElementById('script-display-title').innerText = `SCRIPT: ${script.title}`;
        document.getElementById('script-display-content').innerText = script.content;

        // Update Dropdown value if called from sidebar
        const select = document.querySelector('#cc-workspace select');
        if (select) select.value = scriptId;

        // Update Sidebar highlights
        document.querySelectorAll('.sidebar-script-item').forEach(el => {
            el.classList.remove('active');
            el.style.border = '1px solid transparent';
            el.style.background = 'rgba(255,255,255,0.03)';
            el.style.fontWeight = 'normal';
        });
        // Find and highlight using data attribute
        const activeItem = document.querySelector(`.sidebar-script-item[data-script-id="${scriptId}"]`);
        if (activeItem) {
            activeItem.classList.add('active');
            activeItem.style.border = '1px solid var(--gold)';
            activeItem.style.background = 'rgba(223, 165, 58, 0.1)';
            activeItem.style.fontWeight = 'bold';
            activeItem.querySelector('div').style.color = 'var(--gold)';
        }
    }

    // Save to Firestore
    if (currentLeadId && script) {
        try {
            await updateDoc(doc(db, "leads", currentLeadId), {
                selected_script_id: scriptId,
                lead_quality_category: script.category // Keep category in sync with script
            });
            console.log("Script preference saved.");
        } catch (e) {
            console.error("Error saving script preference:", e);
        }
    }
};

window.initColdCall = initColdCall;
console.log('hacker_voice_im_in: Cold Call Module Loaded');
