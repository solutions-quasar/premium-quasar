const { db, admin } = require('./firebase-admin');
const leadAuditService = require('./lead-audit-service');
const smsSequenceService = require('./sms-sequence-service');
const twilioService = require('./twilio-service');
const aiActivityService = require('./ai-activity-service');
const { detectDirectoryPlatform } = require('./directory-detector');
const emailAlertService = require('./email-alert-service');
const hunterCycles = require('./hunter-cycles');

// Memory of the rotation's searches (hunter_queries). Google bills every page, also when all its results are
// already leads: the rotation looped on the same city × industry and paid ~13 requests per new lead.
// A search done less than QUERY_COOLDOWN_DAYS ago is skipped, unless it stopped at the quota (results left).
const QUERY_COOLDOWN_DAYS = 30;
const queryDocId = (q) => String(q || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 300) || '_';
const queriesCol = () => db.collection('hunter_queries');
async function recentlySearched(query, now = Date.now()) {
    const d = (await queriesCol().doc(queryDocId(query)).get()).data();
    if (!d || d.resumable) return false;
    return now - Date.parse(d.lastSearchedAt || 0) < QUERY_COOLDOWN_DAYS * 24 * 3600 * 1000;
}

const REGIONS_DATA = {
    // === CANADA (Provinces) ===
    'QC': {
        name: 'Québec (QC)',
        country: 'CA',
        cities: [
            'Montreal, QC', 'Quebec City, QC', 'Laval, QC', 'Gatineau, QC', 'Longueuil, QC',
            'Sherbrooke, QC', 'Levis, QC', 'Trois-Rivieres, QC', 'Saint-Jean-sur-Richelieu, QC',
            'Brossard, QC', 'Drummondville, QC', 'Granby, QC', 'Saint-Jerome, QC', 'Terrebonne, QC'
        ]
    },
    'ON': {
        name: 'Ontario (ON)',
        country: 'CA',
        cities: [
            'Toronto, ON', 'Ottawa, ON', 'Mississauga, ON', 'Brampton, ON', 'Hamilton, ON',
            'London, ON', 'Markham, ON', 'Vaughan, ON', 'Kitchener, ON', 'Windsor, ON',
            'Burlington, ON', 'Oshawa, ON', 'Barrie, ON', 'Oakville, ON', 'Guelph, ON'
        ]
    },
    'NB': {
        name: 'Nouveau-Brunswick (NB)',
        country: 'CA',
        cities: [
            'Moncton, NB', 'Dieppe, NB', 'Fredericton, NB', 'Saint John, NB',
            'Riverview, NB', 'Bathurst, NB', 'Miramichi, NB', 'Edmundston, NB'
        ]
    },
    'NS': {
        name: 'Nouvelle-Écosse (NS)',
        country: 'CA',
        cities: [
            'Halifax, NS', 'Dartmouth, NS', 'Sydney, NS', 'Truro, NS', 'New Glasgow, NS', 'Glace Bay, NS'
        ]
    },
    'BC': {
        name: 'Colombie-Britannique (BC)',
        country: 'CA',
        cities: [
            'Vancouver, BC', 'Surrey, BC', 'Burnaby, BC', 'Richmond, BC', 'Victoria, BC',
            'Kelowna, BC', 'Abbotsford, BC', 'Coquitlam, BC', 'Nanaimo, BC', 'Kamloops, BC'
        ]
    },
    'AB': {
        name: 'Alberta (AB)',
        country: 'CA',
        cities: [
            'Calgary, AB', 'Edmonton, AB', 'Red Deer, AB', 'Lethbridge, AB', 'St. Albert, AB', 'Medicine Hat, AB', 'Airdrie, AB'
        ]
    },
    'MB': {
        name: 'Manitoba (MB)',
        country: 'CA',
        cities: [
            'Winnipeg, MB', 'Brandon, MB', 'Steinbach, MB', 'Portage la Prairie, MB', 'Thompson, MB'
        ]
    },
    'SK': {
        name: 'Saskatchewan (SK)',
        country: 'CA',
        cities: [
            'Saskatoon, SK', 'Regina, SK', 'Prince Albert, SK', 'Moose Jaw, SK', 'Swift Current, SK'
        ]
    },
    'NL': {
        name: 'Terre-Neuve-et-Labrador (NL)',
        country: 'CA',
        cities: [
            "St. John's, NL", 'Mount Pearl, NL', 'Corner Brook, NL', 'Conception Bay South, NL'
        ]
    },
    'PE': {
        name: 'Île-du-Prince-Édouard (PE)',
        country: 'CA',
        cities: [
            'Charlottetown, PE', 'Summerside, PE', 'Stratford, PE'
        ]
    },

    // === USA (States) ===
    'FL': {
        name: 'Florida (FL)',
        country: 'US',
        cities: [
            'Tampa, FL', 'Miami, FL', 'Orlando, FL', 'Jacksonville, FL', 'St. Petersburg, FL',
            'Fort Lauderdale, FL', 'Cape Coral, FL', 'Tallahassee, FL', 'Pembroke Pines, FL', 'Sarasota, FL'
        ]
    },
    'GA': {
        name: 'Georgia (GA)',
        country: 'US',
        cities: [
            'Atlanta, GA', 'Augusta, GA', 'Columbus, GA', 'Macon, GA', 'Savannah, GA', 'Athens, GA', 'Sandy Springs, GA', 'Roswell, GA'
        ]
    },
    'NC': {
        name: 'North Carolina (NC)',
        country: 'US',
        cities: [
            'Charlotte, NC', 'Raleigh, NC', 'Greensboro, NC', 'Durham, NC', 'Winston-Salem, NC', 'Fayetteville, NC', 'Cary, NC', 'Wilmington, NC'
        ]
    },
    'TX': {
        name: 'Texas (TX)',
        country: 'US',
        cities: [
            'Houston, TX', 'Dallas, TX', 'Austin, TX', 'San Antonio, TX', 'Fort Worth, TX', 'El Paso, TX', 'Arlington, TX', 'Plano, TX'
        ]
    },
    'CA_US': {
        name: 'California (CA)',
        country: 'US',
        cities: [
            'Los Angeles, CA', 'San Diego, CA', 'San Jose, CA', 'San Francisco, CA', 'Fresno, CA', 'Sacramento, CA', 'Long Beach, CA', 'Oakland, CA'
        ]
    },
    'NY': {
        name: 'New York (NY)',
        country: 'US',
        cities: [
            'New York, NY', 'Buffalo, NY', 'Rochester, NY', 'Yonkers, NY', 'Syracuse, NY', 'Albany, NY', 'White Plains, NY'
        ]
    },
    'IL': {
        name: 'Illinois (IL)',
        country: 'US',
        cities: [
            'Chicago, IL', 'Aurora, IL', 'Naperville, IL', 'Joliet, IL', 'Rockford, IL', 'Springfield, IL', 'Peoria, IL'
        ]
    },
    'MA': {
        name: 'Massachusetts (MA)',
        country: 'US',
        cities: [
            'Boston, MA', 'Worcester, MA', 'Springfield, MA', 'Cambridge, MA', 'Lowell, MA', 'Brockton, MA', 'Quincy, MA'
        ]
    },
    'WA': {
        name: 'Washington (WA)',
        country: 'US',
        cities: [
            'Seattle, WA', 'Spokane, WA', 'Tacoma, WA', 'Vancouver, WA', 'Bellevue, WA', 'Kent, WA', 'Everett, WA'
        ]
    },
    'CO': {
        name: 'Colorado (CO)',
        country: 'US',
        cities: [
            'Denver, CO', 'Colorado Springs, CO', 'Aurora, CO', 'Fort Collins, CO', 'Lakewood, CO', 'Boulder, CO'
        ]
    },
    'AZ': {
        name: 'Arizona (AZ)',
        country: 'US',
        cities: [
            'Phoenix, AZ', 'Tucson, AZ', 'Mesa, AZ', 'Chandler, AZ', 'Scottsdale, AZ', 'Glendale, AZ', 'Gilbert, AZ'
        ]
    },
    // States of the Telnyx pool numbers (Nashville, Pittsburgh): local sender for their leads
    'TN': {
        name: 'Tennessee (TN)',
        country: 'US',
        cities: [
            'Nashville, TN', 'Memphis, TN', 'Knoxville, TN', 'Chattanooga, TN', 'Clarksville, TN', 'Murfreesboro, TN', 'Franklin, TN'
        ]
    },
    'PA': {
        name: 'Pennsylvania (PA)',
        country: 'US',
        cities: [
            'Philadelphia, PA', 'Pittsburgh, PA', 'Allentown, PA', 'Erie, PA', 'Reading, PA', 'Lancaster, PA', 'Harrisburg, PA'
        ]
    }
};

const DEFAULT_HUNTER_CONFIG = {
    isActive: false, // Inactive by default until user enables it
    apiKey: '', // Google Places API Key
    frequencyHours: 6, // Runs every 6 hours by default (0.25 = continuous, every 15 min)
    leadsPerBatch: 10, // Target number of valid leads per cycle (several Google searches if one is not enough)
    dailyLeadTarget: 300, // Max new leads a day (New York day), 0 = no limit: keeps the hunt in line with the SMS caps
    minReviews: 3,
    websiteFilter: 'NO_WEBSITE', // 'ALL' | 'NO_WEBSITE' | 'HAS_WEBSITE'
    autoAuditAndSequence: true, // Seamlessly triggers cognitive audit and SMS sequence
    adminAlertPhone: '+15062337006',
    adminAlertsEnabled: true,
    adminAlertEmail: 'benjamin@solutionsquasar.ca',
    adminEmailAlertsEnabled: true,
    notifyOnHunterBatch: true,
    lastRunAt: null,
    lastRunSummary: null,
    totalLeadsHunted: 0,
    rotationIndex: 0,
    status: 'idle',

    // --- CIBLAGE GÉOGRAPHIQUE & PROFESSIONNEL ---
    targetCountry: 'CA', // 'CA' | 'US' | 'ALL'
    targetRegion: 'ALL', // 'ALL' | 'QC' | 'ON' | 'NB' | 'NS' | 'FL' | 'TX' etc.
    targetIndustry: 'ALL', // 'ALL' | 'Plumber' | 'Electrician' | 'CUSTOM' etc.
    customIndustry: '',

    targetIndustries: [
        'Plumber',
        'Electrician',
        'Dentist',
        'HVAC Contractor',
        'Roofer',
        'Auto Repair Shop',
        'Lawyer',
        'Med Spa',
        'Real Estate Agent',
        'Accountant',
        'Cleaning Service',
        'General Contractor',
        'Veterinarian',
        'Optometrist',
        'Landscaper',
        'Flooring Specialist',
        'Pest Control',
        'Window & Door Installer'
    ]
};

class LeadHunterService {
    constructor() {
        this.config = { ...DEFAULT_HUNTER_CONFIG };
        this.isHunting = false;
        this.schedulerInterval = null;
        this.init();
    }

    async init() {
        await this.loadConfig();
        this.startScheduler();
    }

    async loadConfig() {
        try {
            const docSnap = await db.collection('settings').doc('hunter_autopilot_config').get();
            if (docSnap.exists) {
                const data = docSnap.data();
                this.config = { ...DEFAULT_HUNTER_CONFIG, ...data };
            } else {
                await this.saveConfig(this.config);
            }
        } catch (e) {
            console.error('[LeadHunterService] Error loading config:', e.message);
        }
        return this.config;
    }

    // The api function runs on several instances, each with its own copy of the config in memory.
    // Firestore is the truth: write only the fields that changed (never this instance's whole copy,
    // which may still say isActive:true after a pause made on another instance), and re-read before acting.
    async saveConfig(newConfig) {
        try {
            const patch = { ...newConfig, updatedAt: new Date().toISOString() };
            await db.collection('settings').doc('hunter_autopilot_config').set(patch, { merge: true });
            this.config = { ...this.config, ...patch };
            this.startScheduler();
            return { success: true, config: this.config };
        } catch (e) {
            console.error('[LeadHunterService] Error saving config:', e.message);
            throw e;
        }
    }

    startScheduler() {
        if (this.schedulerInterval) {
            clearInterval(this.schedulerInterval);
            this.schedulerInterval = null;
        }

        if (!this.config.isActive) {
            console.log('[LeadHunterService] Auto-Pilot is currently PAUSED.');
            return;
        }

        // On Firebase, the leadHunterWorker scheduled function runs the cycles: a timer inside the api
        // function only ticks while someone uses the ERP (instances sleep), so cycles were skipped.
        if (process.env.K_SERVICE) return;

        console.log(`[LeadHunterService] Auto-Pilot active (Frequency: every ${this.config.frequencyHours}h). Checking ticker started...`);

        // Local server: check every 2 minutes if a cycle is due (same lease as the scheduled function)
        this.schedulerInterval = setInterval(async () => {
            if (this.isHunting) return;
            try {
                const r = await this.runScheduledTick();
                if (r?.skipped === 'paused') {
                    clearInterval(this.schedulerInterval);
                    this.schedulerInterval = null;
                    console.log('[LeadHunterService] Auto-Pilot paused (Firestore): ticker stopped.');
                }
            } catch (e) {
                console.error('[LeadHunterService] Scheduled hunt cycle error:', e.message);
            }
        }, 2 * 60 * 1000);
    }

    /**
     * One scheduled cycle: when due, runs Google searches (rotating city × industry) until the cycle quota
     * (leadsPerBatch), the daily target or the time budget is reached. One process at a time (Firestore lease).
     */
    async runScheduledTick({ budgetMs = 3 * 60 * 1000, totalMs = 7 * 60 * 1000 } = {}) {
        const started = Date.now();
        await this.loadConfig();
        if (!this.config.isActive) {
            // Hunting paused, but leads already found still get their audit (else they never reach a sequence)
            if (!process.env.K_SERVICE) return { skipped: 'paused' }; // local timer: stops (see startScheduler)
            const owner = `${process.env.K_SERVICE}_${require('crypto').randomUUID()}`;
            if (!await smsSequenceService.acquireLease('lead_hunter_run', owner, totalMs + 2 * 60 * 1000)) return { skipped: 'paused' };
            try {
                const audited = await this.auditPending(started + totalMs);
                if (audited) console.log(`[LeadHunterService] Hunting paused; ${audited} waiting lead(s) audited.`);
                return { skipped: 'paused', audited };
            } finally {
                await smsSequenceService.releaseLease('lead_hunter_run', owner);
            }
        }

        const freqMs = Math.max(0.25, Number(this.config.frequencyHours) || 6) * 3600 * 1000;
        const lastRun = this.config.lastRunAt ? Date.parse(this.config.lastRunAt) : 0;
        const due = Date.now() - lastRun >= freqMs - 60 * 1000;

        const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
        const huntedToday = this.config.huntDayKey === dayKey ? Number(this.config.huntDayCount) || 0 : 0;
        const dailyTarget = Math.max(0, parseInt(this.config.dailyLeadTarget, 10) || 0);
        const targetReached = Boolean(dailyTarget && huntedToday >= dailyTarget);

        const owner = `${process.env.K_SERVICE || 'local'}_${require('crypto').randomUUID()}`;
        if (!await smsSequenceService.acquireLease('lead_hunter_run', owner, totalMs + 2 * 60 * 1000)) {
            return { skipped: 'running_elsewhere' };
        }

        const perCycle = Math.max(1, parseInt(this.config.leadsPerBatch, 10) || 10);
        const runs = [];
        let added = 0;
        let audited = 0;
        // One document per hunt cycle (hunter_cycles), shown in Réglages IA → Lead Hunter
        const searches = [];
        let cycleError = null;
        let stopReason = null;
        const cycleId = due && !targetReached ? await hunterCycles.startCycle({
            trigger: 'scheduled',
            quota: perCycle,
            dailyTarget,
            huntedTodayBefore: huntedToday,
            frequencyHours: Number(this.config.frequencyHours) || 6,
            websiteFilter: this.config.websiteFilter || 'NO_WEBSITE',
            phase: 'search'
        }) : null;
        try {
            // 1. Searches (no audit here), at most 8 a cycle: a search that finds nothing new still costs Google requests
            while (due && !targetReached && added < perCycle && runs.length < 8 && Date.now() - started < budgetMs) {
                const room = Math.min(perCycle - added, dailyTarget ? dailyTarget - (huntedToday + added) : Infinity);
                if (room <= 0) break;
                let r;
                const stats = {};
                try {
                    r = await this.runAutonomousHunt({ manual: false, maxLeads: room, silent: true, skipAudit: true, stats });
                } catch (e) {
                    console.error('[LeadHunterService] Hunt search error:', e.message);
                    if (stats.query) searches.push({ ...stats, error: e.message });
                    cycleError = e.message;
                    break; // Google key / quota problem: no point trying the next search now
                }
                if (!r || r.success === false) { stopReason = r?.message || null; break; }
                runs.push(r);
                searches.push({ ...stats });
                added += r.leadsAdded || 0;
                await db.collection('settings').doc('hunter_autopilot_config')
                    .set({ huntDayKey: dayKey, huntDayCount: huntedToday + added }, { merge: true });
                await hunterCycles.updateCycle(cycleId, { searches });
            }
            if (cycleId) await hunterCycles.updateCycle(cycleId, { searches, phase: 'audit', searchEndedAt: new Date().toISOString() });
            // 2. Audits of the hunted leads still waiting (this cycle's and earlier ones), until the time budget
            audited = await this.auditPending(started + totalMs);
        } catch (e) {
            cycleError = cycleError || e.message;
            throw e;
        } finally {
            await smsSequenceService.releaseLease('lead_hunter_run', owner);
            if (cycleId) {
                await hunterCycles.finishCycle(cycleId, {
                    startedMs: started, searches, audited, stopReason,
                    huntedTodayAfter: huntedToday + added, phase: 'done', error: cycleError
                });
            }
        }

        if (added > 0) {
            await this.notifyAdmins({
                leadsAdded: added,
                city: [...new Set(runs.filter(r => r.leadsAdded).map(r => r.city))].join(', '),
                industry: [...new Set(runs.filter(r => r.leadsAdded).map(r => r.industry))].join(', '),
                queryTerm: runs.map(r => r.query).join(' | '),
                addedLeadsList: runs.flatMap(r => r.addedLeads || [])
            });
        }
        if (runs.length || audited) {
            console.log(`[LeadHunterService] Scheduled cycle: ${added} leads in ${runs.length} search(es) (${huntedToday + added}${dailyTarget ? `/${dailyTarget}` : ''} today), ${audited} audited.`);
        }
        if (!runs.length && !audited) return { skipped: !due ? 'not_due' : (targetReached ? 'daily_target' : 'nothing'), huntedToday };
        return { added, searches: runs.length, audited, huntedToday: huntedToday + added };
    }

    /**
     * Details of one place not yet in the leads (Place Details, Enterprise fields: website, phone, reviews).
     * null when Google no longer knows the id.
     */
    async fetchPlaceDetails(placeId, apiKey, referer) {
        const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
            headers: {
                'X-Goog-Api-Key': apiKey,
                'X-Goog-FieldMask': 'id,displayName,formattedAddress,rating,userRatingCount,websiteUri,internationalPhoneNumber,nationalPhoneNumber,addressComponents,types',
                Referer: referer
            }
        });
        if (r.status === 404) return null;
        if (!r.ok) {
            const body = await r.json().catch(() => ({}));
            throw new Error(`Erreur Google Places API (${r.status}) : ${body.error?.message || r.statusText}`);
        }
        return r.json();
    }

    /**
     * Audits hunted leads waiting for it (audit_pending), 3 at a time, without PageSpeed, until `deadline`.
     * A lead is enrolled in a sequence only after this (phone type, franchise).
     */
    async auditPending(deadline) {
        let done = 0;
        while (Date.now() < deadline - 45 * 1000) {
            const snap = await db.collection('leads').where('audit_pending', '==', true).limit(3).get();
            if (snap.empty) break;
            await Promise.all(snap.docs.map(async (d) => {
                try {
                    await leadAuditService.auditLead(d.id, { pageSpeed: false });
                } catch (e) {
                    console.warn(`[LeadHunterService] Lead audit error for ${d.id}:`, e.message);
                }
                // Cleared even after an error, so a broken lead is not retried forever
                await d.ref.update({ audit_pending: false }).catch(() => {});
            }));
            done += snap.size;
        }
        return done;
    }

    /**
     * Executes an autonomous hunt cycle across Google Places (Canada & USA)
     */
    async runAutonomousHunt(options = {}) {
        if (this.isHunting) {
            return { success: false, message: "Un cycle de prospection est déjà en cours d'exécution.", status: 'in_progress' };
        }
        // Fresh config from Firestore; an automatic cycle never runs while paused
        await this.loadConfig();
        if (!options.manual && !this.config.isActive) {
            return { success: false, message: 'Auto-Pilot en pause.', status: 'paused' };
        }

        const apiKey = this.config.apiKey || process.env.GOOGLE_PLACES_API_KEY;
        if (!apiKey || apiKey.trim().length < 10) {
            throw new Error("Clé Google Places API requise. Veuillez renseigner votre clé API dans les paramètres Auto-Pilot.");
        }

        this.isHunting = true;
        this.config.status = 'running';

        const maxLeads = parseInt(options.maxLeads, 10) || parseInt(this.config.leadsPerBatch, 10) || 10;
        const websiteFilter = this.config.websiteFilter || 'NO_WEBSITE';
        const minReviews = parseInt(this.config.minReviews, 10) || 3;

        // 1-3. City and profession of this search: rotation through the ticked regions' cities × professions
        // (hunter-cycles.js, shared with the forecast of the next cycles shown in the ERP)
        const pick = (rot) => hunterCycles.rotationTarget(this.config, rot, REGIONS_DATA, DEFAULT_HUNTER_CONFIG.targetIndustries, {
            customCountry: options.customCountry,
            customRegion: options.customRegion,
            customCity: options.customCity,
            customIndustry: options.customIndustry
        });
        let target = pick(this.config.rotationIndex || 0);
        // Rotation: skip the city × industry already searched recently (a typed city or industry is always searched)
        if (!options.customCity && !options.customIndustry) {
            const industries = target.rotatingIndustry
                ? ((Array.isArray(this.config.targetIndustries) && this.config.targetIndustries.length) || DEFAULT_HUNTER_CONFIG.targetIndustries.length || 1)
                : 1;
            const combos = Math.min(1000, Math.max(1, target.rotationSize * industries));
            let tries = 0;
            try {
                while (await recentlySearched(`${target.industry} in ${target.city}`)) {
                    if (++tries >= combos) {
                        await db.collection('settings').doc('hunter_autopilot_config').set({ rotationIndex: target.nextRotationIndex }, { merge: true });
                        this.isHunting = false;
                        this.config.status = 'idle';
                        return {
                            success: false, status: 'exhausted',
                            message: `Rotation épuisée : les ${combos} recherches (villes × métiers) ont toutes été faites il y a moins de ${QUERY_COOLDOWN_DAYS} jours. Ajoutez des villes ou des métiers ; sinon Google facture des pages de doublons.`
                        };
                    }
                    target = pick(target.nextRotationIndex);
                }
            } catch (e) {
                this.isHunting = false;
                this.config.status = 'idle';
                throw e;
            }
        }
        const { city, industry } = target;
        this.config.rotationIndex = target.nextRotationIndex;

        // Counters of this search, read by the caller even when it throws (cycle history)
        const stats = options.stats || {};
        Object.assign(stats, {
            query: `${industry} in ${city}`, city, industry,
            region: target.region, country: target.country,
            found: 0, qualified: 0, duplicates: 0, added: 0, requests: 0
        });

        const queryTerm = `${industry} in ${city}`;
        console.log(`[LeadHunterService] Starting Auto-Pilot cycle for "${queryTerm}" (Target: ${maxLeads} leads, Filter: ${websiteFilter})...`);

        aiActivityService.log({
            category: 'search',
            type: 'cycle_start',
            level: 'info',
            title: `Cycle Auto-Pilot lancé : "${queryTerm}"`,
            detail: `Cible : ${maxLeads} leads • Filtre : ${websiteFilter === 'NO_WEBSITE' ? 'Sans site web' : websiteFilter} • Ville : ${city} • Métier : ${industry}`
        });

        const endpoint = `https://places.googleapis.com/v1/places:searchText`;
        let currentPageToken = null;
        let leadsAdded = 0;
        const addedLeadsList = [];

        try {
            // Loop through pages 1 to 5 (Deep Search Page 2-5 preferred)
            for (let pageNum = 1; pageNum <= 5; pageNum++) {
                if (leadsAdded >= maxLeads) break;

                aiActivityService.log({
                    category: 'search',
                    type: 'page_search',
                    level: 'info',
                    title: `Google Places Exploration (Page ${pageNum})`,
                    detail: `Recherche en profondeur sur "${queryTerm}" (Page ${pageNum}/5)...`
                });

                const requestConfig = {
                    textQuery: queryTerm,
                    maxResultCount: 20
                };
                if (currentPageToken) requestConfig.pageToken = currentPageToken;

                const headers = {
                    'Content-Type': 'application/json',
                    'X-Goog-Api-Key': apiKey,
                    // IDs only: free and unlimited at Google (SKU "Text Search Essentials (IDs Only)"); the details
                    // are then fetched only for the places that are not leads yet (see fetchPlaceDetails)
                    'X-Goog-FieldMask': 'places.id,nextPageToken',
                    'Referer': options.referer || process.env.ERP_PUBLIC_URL || 'https://solutionsquasar.ca/'
                };

                stats.requests++; // each page is a billed request
                const response = await fetch(endpoint, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify(requestConfig)
                });

                if (!response.ok) {
                    const errorBody = await response.json();
                    let errMsg = errorBody.error?.message || response.statusText;
                    if (errMsg.includes('places.googleapis.com method google.maps.places.v1.Places.SearchText are blocked') || errorBody.error?.status === 'PERMISSION_DENIED') {
                        errMsg = "Accès bloqué par Google : l'API 'Places API (New)' n'est pas activée ou est restreinte sur cette clé dans Google Cloud Console (Projet 317018641428).";
                    } else if (errMsg.includes('Requests from referer') || errMsg.includes('blocked')) {
                        errMsg = `Accès bloqué par Google (Restriction d'URL) : ${errMsg}`;
                    }
                    const fullErr = `Erreur Google Places API (${response.status}) : ${errMsg}`;

                    aiActivityService.log({
                        category: 'sourcing',
                        type: 'api_error',
                        level: 'error',
                        title: `Erreur API Google Places (403/500)`,
                        message: fullErr,
                        metadata: {
                            status: response.status,
                            googleError: errorBody.error
                        }
                    });
                    throw new Error(fullErr);
                }

                const data = await response.json();
                currentPageToken = data.nextPageToken;

                // STRATEGY: Skip page 1 if more pages exist (Page 1 = top ranked who often have big agencies),
                // but if only page 1 exists, process it!
                if (pageNum === 1 && currentPageToken) {
                    console.log("[LeadHunterService] Skipping Page 1 top results to focus on Page 2-5 local opportunities...");
                    aiActivityService.log({
                        category: 'search',
                        type: 'deep_search',
                        level: 'info',
                        title: `Deep Search : Passage direct à la Page 2`,
                        detail: `Les résultats de page 1 sont souvent de grosses chaînes/franchises. L'IA plonge en page 2-5 pour trouver les vrais artisans locaux.`
                    });
                    await new Promise(r => setTimeout(r, 2000));
                    continue;
                }

                if (!data.places || data.places.length === 0) {
                    aiActivityService.log({
                        category: 'search',
                        type: 'page_empty',
                        level: 'warning',
                        title: `Fin des résultats Google Places`,
                        detail: `Aucun établissement supplémentaire trouvé pour "${queryTerm}".`
                    });
                    break;
                }

                aiActivityService.log({
                    category: 'search',
                    type: 'page_results',
                    level: 'info',
                    title: `${data.places.length} établissements trouvés en Page ${pageNum}`,
                    detail: `Filtrage en cours selon critères (Sans site web, note, avis et téléphone)...`
                });

                // Places already in the leads, compared by place_id in Firestore before paying for any detail
                const ids = data.places.map(p => p.id).filter(Boolean);
                const known = new Set();
                for (let i = 0; i < ids.length; i += 30) {
                    const s = await db.collection('leads').where('place_id', 'in', ids.slice(i, i + 30)).select('place_id').get();
                    s.docs.forEach(d => known.add(d.get('place_id')));
                }
                stats.found += ids.length;
                stats.duplicates += known.size;
                const freshIds = ids.filter(id => !known.has(id));

                for (const placeId of freshIds) {
                    if (leadsAdded >= maxLeads) break;
                    stats.requests++; // Place Details: the only billed request now, one per new place
                    const place = await this.fetchPlaceDetails(placeId, apiKey, headers.Referer);
                    if (!place) continue;

                    const name = place.displayName?.text || "Unknown";
                    const reviews = place.userRatingCount || 0;
                    const website = place.websiteUri || null;
                    const phone = place.internationalPhoneNumber || place.nationalPhoneNumber || '';

                    // Review filter
                    if (reviews < minReviews) continue;

                    // Directory & Website filter
                    const dirInfo = detectDirectoryPlatform(website);
                    const hasProprietaryWebsite = Boolean(website && !dirInfo.isDirectory);

                    // If filter is NO_WEBSITE: accept businesses with NO website OR with directory/platform only (e.g. Dash Booking, Fresha, etc.)
                    if (websiteFilter === 'NO_WEBSITE' && hasProprietaryWebsite) continue;
                    if (websiteFilter === 'HAS_WEBSITE' && !hasProprietaryWebsite) continue;
                    stats.qualified++;

                    // Deduplication check
                    const existingSnap = await db.collection('leads')
                        .where('place_id', '==', place.id)
                        .limit(1)
                        .get();
                    if (!existingSnap.empty) { stats.duplicates++; continue; }

                    // Parse address components
                    let postalCode = '';
                    let cityComp = '';
                    let stateComp = '';
                    let countryComp = '';
                    let streetNum = '';
                    let routeName = '';

                    if (Array.isArray(place.addressComponents)) {
                        for (const comp of place.addressComponents) {
                            const compTypes = comp.types || [];
                            if (compTypes.includes('postal_code')) postalCode = comp.shortText || comp.longText || '';
                            if (compTypes.includes('locality') || compTypes.includes('postal_town')) cityComp = comp.longText || comp.shortText || '';
                            if (compTypes.includes('administrative_area_level_1')) stateComp = comp.shortText || comp.longText || '';
                            if (compTypes.includes('country')) countryComp = comp.shortText || comp.longText || '';
                            if (compTypes.includes('street_number')) streetNum = comp.longText || comp.shortText || '';
                            if (compTypes.includes('route')) routeName = comp.longText || comp.shortText || '';
                        }
                    }

                    const streetAddress = [streetNum, routeName].filter(Boolean).join(' ') || place.formattedAddress || '';
                    const resolvedCountry = countryComp || (postalCode && /^[A-Z]\d[A-Z]/i.test(postalCode) ? 'CA' : 'US');

                    // Contact enrichment (Scrape website for email / phone / instagram)
                    let finalPhone = phone;
                    let finalEmail = '';
                    let finalInstagram = '';
                    let finalLinkedin = '';
                    let apolloProfile = null;

                    if (website) {
                        try {
                            const enrichedContacts = await leadAuditService.extractContactsFromWebsite(website, {
                                businessName: name,
                                address: place.formattedAddress
                            });
                            if (enrichedContacts.success) {
                                if (!finalPhone && enrichedContacts.phones?.length > 0) {
                                    finalPhone = enrichedContacts.phones[0].e164 || enrichedContacts.phones[0].national;
                                }
                                if (enrichedContacts.emails?.length > 0) {
                                    finalEmail = enrichedContacts.emails[0];
                                }
                                if (enrichedContacts.socials?.instagram) {
                                    finalInstagram = enrichedContacts.socials.instagram;
                                }
                                if (enrichedContacts.linkedin) {
                                    finalLinkedin = enrichedContacts.linkedin;
                                }
                                if (enrichedContacts.apollo) {
                                    apolloProfile = enrichedContacts.apollo;
                                }
                            }
                        } catch (_) {}
                    }

                    const painSignals = [];
                    if (!website) {
                        painSignals.push('NO_WEBSITE');
                    } else if (dirInfo.isDirectory) {
                        painSignals.push('DIRECTORY_ONLY');
                        painSignals.push(`DIRECTORY_${(dirInfo.platformName || 'PLATFORM').toUpperCase().replace(/[^A-Z0-9]/g, '_')}`);
                    }
                    if (reviews < 10) painSignals.push('WEAK_VISIBILITY');

                    const isFr = smsSequenceService.isLeadFrancophone({
                        business_name: name,
                        city: cityComp || city,
                        state: stateComp,
                        province: stateComp,
                        postal_code: postalCode,
                        address: place.formattedAddress,
                        phone: finalPhone
                    });

                    const leadTimezone = smsSequenceService.resolveTimezone({
                        phone: finalPhone,
                        city: cityComp || city,
                        state: stateComp,
                        postal_code: postalCode,
                        address: place.formattedAddress,
                        country: resolvedCountry
                    });

                    const leadData = {
                        business_name: name,
                        category: industry,
                        city: cityComp || city,
                        address: place.formattedAddress || city,
                        street_address: streetAddress,
                        state: stateComp,
                        postal_code: postalCode,
                        zip_code: postalCode,
                        country: resolvedCountry,
                        timezone: leadTimezone,
                        businessTimezone: leadTimezone,
                        phone: finalPhone,
                        phone_number: finalPhone,
                        email: finalEmail,
                        public_email: finalEmail,
                        instagram: finalInstagram,
                        linkedin: finalLinkedin,
                        apollo: apolloProfile,
                        preferredLanguage: isFr ? 'fr' : 'en',
                        types: place.types || [],
                        leadCategory: !website ? 'no_website' : (dirInfo.isDirectory ? 'directory_only' : 'unclassified'),
                        has_directory_only: dirInfo.isDirectory,
                        directory_platform: dirInfo.platformName || null,
                        directory_category: dirInfo.category || null,
                        directory_url: dirInfo.isDirectory ? website : null,
                        is_directory_website: dirInfo.isDirectory,
                        google_rating: place.rating || 0,
                        google_reviews_count: reviews,
                        website: website || '',
                        pain_signals: painSignals,
                        status: this.config.autoAuditAndSequence ? 'APPROVED' : 'NEW',
                        // Not enrolled in a sequence before its audit (phone type, franchise) is done
                        ...(this.config.autoAuditAndSequence ? { audit_pending: true } : {}),
                        source: 'GOOGLE_PLACES_AUTOPILOT',
                        discovered_query: queryTerm,
                        google_page_rank: pageNum,
                        place_id: place.id,
                        created_at: new Date().toISOString()
                    };

                    const docRef = await db.collection('leads').add(leadData);
                    leadsAdded++;
                    stats.added = leadsAdded;
                    addedLeadsList.push({ id: docRef.id, name, phone: finalPhone, website });

                    console.log(`[LeadHunterService] + AUTOPILOT SAVED: ${name} (${finalPhone}) [${!website ? 'No Web' : (dirInfo.isDirectory ? `Directory: ${dirInfo.platformName}` : 'Has Web')}]`);

                    aiActivityService.log({
                        category: 'search',
                        type: 'lead_saved',
                        level: 'success',
                        title: `Lead qualifié enregistré : ${name}`,
                        detail: `Statut : ${!website ? '🚫 Sans site web' : '💻 Avec site web'} • Tél : ${finalPhone || 'N/A'} • Ville : ${cityComp || city}`,
                        leadName: name,
                        phone: finalPhone,
                        leadId: docRef.id
                    });
                }

                if (pageNum < 5 && currentPageToken) {
                    await new Promise(r => setTimeout(r, 1200));
                } else {
                    break;
                }
            }

            // Remembered so the rotation does not pay this search again (resumable: stopped at the quota, results left)
            await queriesCol().doc(queryDocId(queryTerm)).set({
                query: queryTerm,
                lastSearchedAt: new Date().toISOString(),
                lastAdded: leadsAdded,
                lastRequests: stats.requests,
                resumable: leadsAdded >= maxLeads,
                searchCount: admin.firestore.FieldValue.increment(1)
            }, { merge: true }).catch(e => console.warn('[LeadHunterService] Query memory not saved:', e.message));

            // Trigger Autonomous Cognitive Audit & Matching Sequence in parallel batches to stay well under 60s
            // A scheduled cycle audits afterwards (auditPending), within its own time budget
            if (this.config.autoAuditAndSequence && addedLeadsList.length > 0 && !options.skipAudit) {
                console.log(`[LeadHunterService] Launching AI Audit & Sequences for ${addedLeadsList.length} leads in parallel batches...`);
                const batchSize = 3;
                for (let i = 0; i < addedLeadsList.length; i += batchSize) {
                    const batch = addedLeadsList.slice(i, i + batchSize);
                    await Promise.all(batch.map(async (leadItem) => {
                        try {
                            aiActivityService.log({
                                category: 'audit',
                                type: 'audit_start',
                                level: 'info',
                                title: `Audit IA démarré : ${leadItem.name}`,
                                detail: `Analyse du site web et préparation du pitch...`,
                                leadName: leadItem.name
                            });
                            await leadAuditService.auditLead(leadItem.id, { pageSpeed: false });
                        } catch (auditErr) {
                            console.warn(`[LeadHunterService] Lead audit error for ${leadItem.id}:`, auditErr.message);
                            aiActivityService.log({
                                category: 'audit',
                                type: 'audit_error',
                                level: 'warning',
                                title: `Avertissement Audit IA pour ${leadItem.name}`,
                                detail: auditErr.message,
                                leadName: leadItem.name
                            });
                        }
                        await db.collection('leads').doc(leadItem.id).update({ audit_pending: false }).catch(() => {});
                    }));
                }
            }

            // Summary & Notifications
            const nowIso = new Date().toISOString();
            const summary = {
                leadsAdded,
                query: queryTerm,
                city,
                industry,
                at: nowIso,
                leads: addedLeadsList.map(l => ({ name: l.name, phone: l.phone }))
            };

            this.config.lastRunAt = nowIso;
            this.config.lastRunSummary = summary;
            this.config.totalLeadsHunted = (this.config.totalLeadsHunted || 0) + leadsAdded;
            this.config.status = 'idle';

            // Only the run results: never isActive or other settings (they may have changed during the cycle)
            await db.collection('settings').doc('hunter_autopilot_config').set({
                lastRunAt: nowIso,
                lastRunSummary: summary,
                totalLeadsHunted: admin.firestore.FieldValue.increment(leadsAdded),
                rotationIndex: this.config.rotationIndex ?? 0,
                status: 'idle'
            }, { merge: true });

            // A scheduled cycle (several searches) sends one alert at its end instead
            if (!options.silent) await this.notifyAdmins({ leadsAdded, city, industry, queryTerm, addedLeadsList });

            console.log(`[LeadHunterService] Auto-Pilot cycle complete: ${leadsAdded} leads added for "${queryTerm}".`);

            aiActivityService.log({
                category: 'search',
                type: 'cycle_complete',
                level: 'success',
                title: `Cycle Auto-Pilot terminé avec succès`,
                detail: `🎯 ${leadsAdded} leads qualifiés chassés et injectés dans le pipeline commercial pour "${queryTerm}".`
            });

            return { success: true, ...summary, addedLeads: addedLeadsList };

        } finally {
            this.isHunting = false;
            this.config.status = 'idle';
        }
    }

    /** "Lancer un cycle immédiat" from the ERP: one search, recorded in the cycle history like a scheduled one. */
    async runManualCycle(options = {}) {
        if (this.isHunting) return this.runAutonomousHunt({ ...options, manual: true });
        const startedMs = Date.now();
        const stats = {};
        const cycleId = await hunterCycles.startCycle({ trigger: 'manual', quota: Number(this.config.leadsPerBatch) || 10, phase: 'search' });
        try {
            const r = await this.runAutonomousHunt({ ...options, manual: true, stats });
            await hunterCycles.finishCycle(cycleId, {
                startedMs, searches: stats.query ? [{ ...stats }] : [], phase: 'done',
                error: r?.success === false ? (r.message || 'Cycle non exécuté') : null
            });
            return r;
        } catch (e) {
            await hunterCycles.finishCycle(cycleId, { startedMs, searches: stats.query ? [{ ...stats, error: e.message }] : [], phase: 'done', error: e.message });
            throw e;
        }
    }

    /** Admin SMS + email after a hunt (when turned on in the Auto-Pilot settings). */
    async notifyAdmins({ leadsAdded, city, industry, queryTerm, addedLeadsList = [] }) {
            // Admin SMS Notification
            if (leadsAdded > 0 && this.config.adminAlertsEnabled && this.config.adminAlertPhone && this.config.notifyOnHunterBatch !== false) {
                try {
                    const noWebCount = addedLeadsList.filter(l => !l.website).length;
                    const alertMsg = `🎯 QUASAR AUTO-PILOT : ${leadsAdded} nouveaux prospects qualifiés chassés à ${city} (${industry}) ! ${noWebCount} sans site web. Séquences SMS initiées.`;
                    await twilioService.sendSms({
                        to: this.config.adminAlertPhone,
                        message: alertMsg
                    });
                    aiActivityService.log({
                        category: 'alert',
                        type: 'admin_sms_sent',
                        level: 'info',
                        title: `Alerte SMS Admin envoyée`,
                        detail: `SMS envoyé à Benjamin (${this.config.adminAlertPhone}) : ${leadsAdded} prospect(s) qualifié(s) trouvé(s) !`
                    });
                } catch (smsErr) {
                    console.warn('[LeadHunterService] Failed to send admin SMS alert:', smsErr.message);
                }
            }

            // Admin Email Notification
            if (leadsAdded > 0 && this.config.adminEmailAlertsEnabled !== false && this.config.adminAlertEmail && this.config.notifyOnHunterBatch !== false) {
                try {
                    const noWebCount = addedLeadsList.filter(l => !l.website).length;
                    const subject = `🎯 Rapport Lead Hunter : ${leadsAdded} nouveau(x) prospect(s) (${city})`;
                    const title = `Auto-Pilot Lead Hunter : ${leadsAdded} prospects qualifiés chassés`;
                    await emailAlertService.sendAdminAlertEmail({
                        to: this.config.adminAlertEmail,
                        subject,
                        title,
                        badgeText: 'Lead Hunter Cycle',
                        badgeColor: '#38BDF8',
                        details: [
                            { label: 'Ville / Région', value: city },
                            { label: 'Secteur d\'activité', value: industry },
                            { label: 'Prospects trouvés', value: `${leadsAdded} leads` },
                            { label: 'Sans site web', value: `${noWebCount} (Priorité Haute)` },
                            { label: 'Séquences SMS', value: 'Initiées automatiquement' }
                        ],
                        snippet: `Cycle de chasse complété avec succès sur Google Maps pour "${queryTerm}".`,
                        ctaUrl: 'https://quasar-erp-b26d5.web.app/#prospection',
                        ctaText: 'Voir les Leads dans l\'ERP'
                    });
                } catch (emailErr) {
                    console.warn('[LeadHunterService] Failed to send admin Email alert:', emailErr.message);
                }
            }
    }

    getStatus() {
        return {
            isActive: this.config.isActive,
            status: this.isHunting ? 'running' : 'idle',
            frequencyHours: this.config.frequencyHours,
            leadsPerBatch: this.config.leadsPerBatch,
            lastRunAt: this.config.lastRunAt,
            lastRunSummary: this.config.lastRunSummary,
            totalLeadsHunted: this.config.totalLeadsHunted || 0,
            hasApiKey: Boolean(this.config.apiKey || process.env.GOOGLE_PLACES_API_KEY)
        };
    }
}

const hunterInstance = new LeadHunterService();
hunterInstance.REGIONS_DATA = REGIONS_DATA;
hunterInstance.DEFAULT_INDUSTRIES = DEFAULT_HUNTER_CONFIG.targetIndustries;
module.exports = hunterInstance;

