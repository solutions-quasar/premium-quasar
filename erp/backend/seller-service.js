/**
 * Solutions Quasar Inc. — External Seller Portal Service
 * Strictly isolated API for external salespeople:
 * - Admin: provision/revoke external_seller Firebase accounts, assign leads + SMS alert
 * - Seller: read ONLY their assigned leads (sanitized, no AI audit / SMS sequences),
 *   add call notes/outcomes, mark discovery call booked, place WebRTC calls via Twilio Voice
 *   with strict anti-toll-fraud lead verification.
 */
const twilio = require('twilio');
const axios = require('axios');
const { admin, db } = require('./firebase-admin');
const twilioService = require('./twilio-service');
const smsPool = require('./sms-pool-service');

const PUBLIC_URL = process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca';
const VALID_CALL_STATUSES = new Set(['TO_CALL', 'NO_ANSWER', 'CALLBACK', 'BOOKED', 'NOT_INTERESTED']);
const VALID_PIPELINE_STATUSES = new Set(['NEW', 'APPROVED', 'CONTACTED', 'REPLIED', 'INTERESTED', 'NURTURING', 'MEETING_SCHEDULED', 'CLIENT', 'ARCHIVED']);

function cleanStr(v, max = 500) {
    return String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
}

function digitsOnly(phone) {
    return String(phone || '').replace(/\D/g, '');
}

function toNorthAmericaE164(phone) {
    const d = digitsOnly(phone);
    if (d.length === 10) return `+1${d}`;
    if (d.length === 11 && d.startsWith('1')) return `+${d}`;
    return null;
}

function sanitizeLeadForSeller(leadDoc, demo = null) {
    const d = leadDoc;
    const tr = demo?.tracking || {};
    const v = demo?.video || {};
    const views = Math.max(Number(tr.videoOpens || 0), Number(v.views || 0)) + Number(tr.siteVisits || 0);
    const lang = (d.preferredLanguage || d.language || demo?.lang || (String(d.state || '').toUpperCase() === 'QC' ? 'fr' : 'en')).toLowerCase().startsWith('fr') ? 'fr' : 'en';

    return {
        id: d.id,
        business_name: d.business_name || d.name || 'Prospect',
        dm_name: d.dm_name || '',
        city: d.city || '',
        state: d.state || '',
        phone: d.phone || d.phone_number || '',
        email: d.email || demo?.email || '',
        lang,
        status: d.status || 'INTERESTED',
        assignedSellerId: d.assignedSellerId || null,
        assignedSellerName: d.assignedSellerName || '',
        assignedAt: d.assignedAt || null,
        sellerCallStatus: d.sellerCallStatus || 'TO_CALL',
        sellerCallbackAt: d.sellerCallbackAt || null,
        sellerBookedAt: d.sellerBookedAt || demo?.booking?.appointmentTime || null,
        sellerNotes: Array.isArray(d.sellerNotes) ? d.sellerNotes.slice(-30) : [],
        sellerCallLogs: Array.isArray(d.sellerCallLogs) ? d.sellerCallLogs.slice(-20) : [],
        demo: demo ? {
            id: demo.id,
            slug: demo.slug || '',
            url: demo.slug ? `${PUBLIC_URL}/d/${demo.slug}` : `${PUBLIC_URL}/demo/index.html?id=${demo.id}`,
            videoUrl: v.status === 'done' && v.url ? v.url : null,
            views,
            bestPct: Number(tr.bestPct || 0),
            sentCount: Number(tr.sends || 0)
        } : null
    };
}

function requireStaff(req, res) {
    if (req.user?.staff === true) return true;
    res.status(403).json({ success: false, error: 'Réservé à l\'équipe Quasar.' });
    return false;
}

function getSellerContext(req, res) {
    if (req.user?.role === 'external_seller' && req.user?.sellerId) {
        return {
            sellerId: String(req.user.sellerId),
            isStaff: false,
            uid: String(req.user.uid || ''),
            name: String(req.user.name || req.user.displayName || ''),
            email: req.user.email || ''
        };
    }
    if (req.user?.staff === true) {
        const previewId = req.query.sellerId ? String(req.query.sellerId) : null;
        return {
            sellerId: previewId,
            isStaff: true,
            uid: String(req.user.uid || ''),
            name: String(req.user.name || req.user.displayName || ''),
            email: req.user.email || ''
        };
    }
    res.status(403).json({ success: false, error: 'Accès non autorisé.' });
    return null;
}

// The team member a signed-in ERP account belongs to: sellerUid, then email, then name.
// Cached a few minutes; null when the account has no team record.
const ownMemberCache = new Map();
async function findOwnTeamMember(user) {
    const uid = String(user?.uid || '');
    const hit = ownMemberCache.get(uid);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.member;
    const pick = (snap) => (snap && !snap.empty ? { id: snap.docs[0].id, ...snap.docs[0].data() } : null);
    const team = db.collection('team');
    let member = uid ? pick(await team.where('sellerUid', '==', uid).limit(1).get()) : null;
    const email = String(user?.email || '').trim();
    if (!member && email) {
        member = pick(await team.where('email', '==', email).limit(1).get())
            || (email.toLowerCase() !== email ? pick(await team.where('email', '==', email.toLowerCase()).limit(1).get()) : null);
    }
    if (!member) {
        // Last resort: same email in another case, else the account's name when exactly one member has it
        // (e.g. a team record still on an old email while the person signs in with the company one)
        const norm = (v) => String(v || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
        const all = (await team.get()).docs;
        let d = email ? all.find(x => norm(x.data().email) === norm(email)) : null;
        const name = norm(user?.name);
        if (!d && name) {
            const same = all.filter(x => norm(x.data().name) === name);
            if (same.length === 1) d = same[0];
        }
        member = d ? { id: d.id, ...d.data() } : null;
    }
    ownMemberCache.set(uid, { at: Date.now(), member });
    return member;
}

// Whose leads the Espace vendeur shows. Everyone sees only their own assignments;
// a Sales Manager may open another seller's list with ?sellerId=.
async function resolveSellerScope(req, ctx) {
    if (!ctx.isStaff) return { sellerId: ctx.sellerId, own: null };
    const own = await findOwnTeamMember(req.user);
    const canPreview = own?.role === 'Sales Manager';
    const sellerId = (ctx.sellerId && canPreview) ? ctx.sellerId : (own?.id || null);
    return { sellerId, own };
}

function resolveAuthorLabel(ctx, lead) {
    if (ctx.isStaff) return cleanStr(ctx.name || ctx.email || 'Équipe Quasar', 80);
    return cleanStr(lead?.assignedSellerName || ctx.name || ctx.email || 'Vendeur', 80);
}

async function verifySellerActive(sellerId) {
    if (!sellerId) return false;
    const snap = await db.collection('team').doc(sellerId).get();
    if (!snap.exists) return false;
    const m = snap.data();
    return m.sellerActive !== false && (m.role === 'External Seller' || m.role === 'Vendeur externe');
}

function mountSellerPortal(app, { verifyToken }) {
    // ---------------- ADMIN ROUTES (Staff only) ----------------

    app.get('/api/seller/admin/sellers', verifyToken, async (req, res) => {
        if (!requireStaff(req, res)) return;
        try {
            const snap = await db.collection('team').get();
            const sellers = [];
            snap.forEach(d => {
                const m = d.data();
                const isExternal = m.role === 'External Seller' || m.role === 'Vendeur externe';
                if (isExternal && m.sellerActive === false) return;
                sellers.push({
                    id: d.id,
                    name: m.name || m.email || 'Membre',
                    email: m.email || '',
                    phone: m.voicePhone || m.phone || '',
                    role: isExternal ? 'Vendeur externe' : (m.role || 'Interne'),
                    isExternal,
                    sellerUid: m.sellerUid || null,
                    sellerActive: m.sellerActive !== false
                });
            });
            // Show external sellers first, then internal team members
            sellers.sort((a, b) => Number(b.isExternal) - Number(a.isExternal) || a.name.localeCompare(b.name, 'fr'));
            res.json({ success: true, sellers });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.post('/api/seller/admin/account', verifyToken, async (req, res) => {
        if (!requireStaff(req, res)) return;
        try {
            const { memberId, password } = req.body || {};
            if (!memberId) return res.status(400).json({ success: false, error: 'memberId requis.' });
            const ref = db.collection('team').doc(String(memberId));
            const snap = await ref.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Membre introuvable.' });
            const m = snap.data();
            const email = cleanStr(m.email, 200).toLowerCase();
            if (!email || !email.includes('@')) return res.status(400).json({ success: false, error: 'Courriel invalide pour ce membre.' });

            let userRecord = null;
            let created = false;
            try {
                userRecord = await admin.auth().getUserByEmail(email);
                const upd = { disabled: false, displayName: m.name || email };
                if (password && String(password).length >= 6) upd.password = String(password);
                userRecord = await admin.auth().updateUser(userRecord.uid, upd);
            } catch (err) {
                if (err.code === 'auth/user-not-found') {
                    const initPwd = (password && String(password).length >= 6)
                        ? String(password)
                        : `Quasar!${Math.random().toString(36).slice(2, 10)}`;
                    userRecord = await admin.auth().createUser({
                        email,
                        password: initPwd,
                        displayName: m.name || email,
                        disabled: false
                    });
                    created = true;
                } else {
                    throw err;
                }
            }

            // Strictly scoped custom claims — NEVER staff: true!
            await admin.auth().setCustomUserClaims(userRecord.uid, {
                role: 'external_seller',
                sellerId: String(memberId)
            });

            await ref.set({
                role: 'External Seller',
                sellerUid: userRecord.uid,
                sellerActive: true,
                updated_at: new Date().toISOString()
            }, { merge: true });

            res.json({ success: true, uid: userRecord.uid, email, created });
        } catch (e) {
            console.error('[SellerAccount]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.post('/api/seller/admin/revoke', verifyToken, async (req, res) => {
        if (!requireStaff(req, res)) return;
        try {
            const { memberId } = req.body || {};
            if (!memberId) return res.status(400).json({ success: false, error: 'memberId requis.' });
            const ref = db.collection('team').doc(String(memberId));
            const snap = await ref.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Membre introuvable.' });
            const m = snap.data();

            if (m.sellerUid) {
                try {
                    await admin.auth().setCustomUserClaims(m.sellerUid, {});
                    await admin.auth().updateUser(m.sellerUid, { disabled: true });
                    await admin.auth().revokeRefreshTokens(m.sellerUid);
                } catch (err) {
                    console.warn('[SellerRevoke] Auth revoke warning:', err.message);
                }
            }
            await ref.set({ sellerActive: false, updated_at: new Date().toISOString() }, { merge: true });
            res.json({ success: true, message: 'Accès vendeur externe révoqué.' });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.post('/api/seller/admin/assign', verifyToken, async (req, res) => {
        if (!requireStaff(req, res)) return;
        try {
            const { leadId: rawLeadId, demoId, sellerId, sendSms = true, customSmsText = '' } = req.body || {};
            if ((!rawLeadId && !demoId) || !sellerId) {
                return res.status(400).json({ success: false, error: 'leadId (ou demoId) et sellerId requis.' });
            }

            const sellerSnap = await db.collection('team').doc(String(sellerId)).get();
            if (!sellerSnap.exists) return res.status(404).json({ success: false, error: 'Vendeur introuvable.' });
            const seller = sellerSnap.data();

            let leadId = rawLeadId ? String(rawLeadId) : null;
            let demo = null;
            if (demoId) {
                const dSnap = await db.collection('demos').doc(String(demoId)).get();
                if (!dSnap.exists) return res.status(404).json({ success: false, error: 'Démo introuvable.' });
                demo = { id: dSnap.id, ...dSnap.data() };
                if (!leadId && demo.leadId) leadId = String(demo.leadId);
                // If demo isn't linked to a lead yet, create one automatically so the seller portal works seamlessly
                if (!leadId) {
                    const nowIso = new Date().toISOString();
                    const newLeadRef = await db.collection('leads').add({
                        business_name: demo.clinicName || 'Prospect',
                        email: demo.email || '',
                        phone: demo.phone || '',
                        address: demo.address || '',
                        preferredLanguage: demo.lang || 'en',
                        status: 'INTERESTED',
                        statusManualOverride: true,
                        source: 'web_demo',
                        created_at: nowIso,
                        updated_at: nowIso
                    });
                    leadId = newLeadRef.id;
                    await dSnap.ref.set({ leadId }, { merge: true });
                }
            }

            const leadSnap = await db.collection('leads').doc(leadId).get();
            if (!leadSnap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = { id: leadSnap.id, ...leadSnap.data() };

            if (!demo) {
                const demoSnap = await db.collection('demos').where('leadId', '==', leadId).limit(5).get();
                demoSnap.forEach(d => { demo = { id: d.id, ...d.data() }; });
            }
            const demoUrl = demo ? (demo.slug ? `${PUBLIC_URL}/d/${demo.slug}` : `${PUBLIC_URL}/demo/index.html?id=${demo.id}`) : '';
            const erpLink = `${PUBLIC_URL}/erp/#seller?lead=${encodeURIComponent(lead.id)}`;

            const nowIso = new Date().toISOString();
            await leadSnap.ref.set({
                assignedSellerId: String(sellerId),
                assignedSellerName: seller.name || seller.email || 'Vendeur',
                assignedAt: nowIso,
                sellerCallStatus: lead.sellerCallStatus && VALID_CALL_STATUSES.has(lead.sellerCallStatus) ? lead.sellerCallStatus : 'TO_CALL'
            }, { merge: true });

            let smsResult = null;
            const sellerPhone = cleanStr(seller.voicePhone || seller.phone, 30);
            if (sendSms && sellerPhone) {
                const defaultBody = [
                    `Quasar - Nouveau prospect a appeler: ${lead.business_name || lead.name || 'Prospect'}${lead.city ? ` (${lead.city})` : ''}`,
                    lead.phone ? `Tel: ${lead.phone}` : null,
                    demoUrl ? `Demo: ${demoUrl}` : null,
                    `Script: "Salut, je vous ai envoye une demo web, l'avez-vous recue ?"`,
                    `Fiche ERP: ${erpLink}`
                ].filter(Boolean).join('\n');

                const smsBody = cleanStr(customSmsText, 1200) || defaultBody;
                try {
                    smsResult = await twilioService.sendSms(sellerPhone, smsBody, { dncExempt: 'staff' });
                } catch (smsErr) {
                    console.warn('[SellerAssign] SMS failed:', smsErr.message);
                    smsResult = { error: smsErr.message };
                }
            }

            res.json({
                success: true,
                leadId,
                assignedSellerName: seller.name || seller.email || 'Vendeur',
                smsSent: Boolean(smsResult && !smsResult.error),
                smsError: smsResult?.error || null
            });
        } catch (e) {
            console.error('[SellerAssign]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // ---------------- SELLER PORTAL ROUTES (Strictly Isolated) ----------------

    app.get('/api/seller/me', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Votre accès vendeur a été désactivé.' });
            }
            const scope = await resolveSellerScope(req, ctx);
            let name = ctx.email;
            if (scope.sellerId) {
                const snap = await db.collection('team').doc(scope.sellerId).get();
                if (snap.exists) name = snap.data().name || name;
            }
            const voiceReady = Boolean(
                process.env.TWILIO_ACCOUNT_SID &&
                (process.env.TWILIO_API_KEY_SID || process.env.TWILIO_API_KEY) &&
                (process.env.TWILIO_API_KEY_SECRET || process.env.TWILIO_API_SECRET) &&
                process.env.TWILIO_TWIML_APP_SID
            );
            res.json({
                success: true,
                sellerId: scope.sellerId,
                isStaff: ctx.isStaff,
                unlinked: ctx.isStaff && !scope.sellerId,
                name,
                email: ctx.email,
                voiceReady
            });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.get('/api/seller/leads', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            // Strictly per person: never the whole team's assignments
            const { sellerId } = await resolveSellerScope(req, ctx);
            if (!sellerId) return res.json({ success: true, leads: [], unlinked: true });
            const q = db.collection('leads').where('assignedSellerId', '==', sellerId);
            const [leadsSnap, demosSnap] = await Promise.all([
                q.get(),
                db.collection('demos').get()
            ]);

            const demosByLead = {};
            demosSnap.forEach(d => {
                const data = { id: d.id, ...d.data() };
                if (data.leadId) demosByLead[data.leadId] = data;
            });

            const leads = [];
            leadsSnap.forEach(d => {
                const raw = { id: d.id, ...d.data() };
                leads.push(sanitizeLeadForSeller(raw, demosByLead[d.id] || null));
            });

            leads.sort((a, b) => Date.parse(b.assignedAt || 0) - Date.parse(a.assignedAt || 0));
            res.json({ success: true, leads });
        } catch (e) {
            console.error('[SellerLeads]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // Reuse existing demos/tracking.history() strictly scoped to this seller's assigned leads
    app.get('/api/seller/leads/:id/views', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const leadSnap = await db.collection('leads').doc(String(req.params.id)).get();
            if (!leadSnap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = leadSnap.data();
            if (!ctx.isStaff && lead.assignedSellerId !== ctx.sellerId) {
                return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
            }

            const demoSnap = await db.collection('demos').where('leadId', '==', String(req.params.id)).limit(5).get();
            const demoIds = demoSnap.docs.map(d => d.id);
            if (!demoIds.length) return res.json({ success: true, items: [] });

            const tracking = require('./demos/tracking');
            const results = await Promise.all(demoIds.map(id => tracking.history({ demoId: id, limit: 100 })));
            const items = results.flatMap(r => r.items || [])
                .map(i => ({ ...i, leadId: String(req.params.id) }))
                .sort((a, b) => String(b.at).localeCompare(String(a.at)))
                .slice(0, 120);
            res.json({ success: true, items });
        } catch (e) {
            console.error('[SellerLeadViews]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.get('/api/seller/views-history', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const filterDemoId = String(req.query.demo || '').trim();
            const leadsQuery = ctx.sellerId
                ? db.collection('leads').where('assignedSellerId', '==', ctx.sellerId)
                : db.collection('leads').where('assignedSellerId', '!=', null).limit(100);
            const [leadsSnap, demosSnap] = await Promise.all([
                leadsQuery.get(),
                db.collection('demos').select('leadId', 'clinicName', 'slug').get()
            ]);

            const leadsById = {};
            leadsSnap.forEach(d => { leadsById[d.id] = { id: d.id, ...d.data() }; });

            const allowedDemoToLead = {};
            const sellerDemos = [];
            demosSnap.forEach(d => {
                const lid = d.get('leadId');
                if (lid && leadsById[lid]) {
                    allowedDemoToLead[d.id] = lid;
                    sellerDemos.push({
                        id: d.id,
                        leadId: lid,
                        name: d.get('clinicName') || leadsById[lid].business_name || d.get('slug') || d.id
                    });
                }
            });

            if (!sellerDemos.length) return res.json({ success: true, items: [], demos: [] });
            if (filterDemoId && !allowedDemoToLead[filterDemoId]) {
                return res.status(403).json({ success: false, error: 'Démo non attribuée.' });
            }

            const tracking = require('./demos/tracking');
            const { items: rawItems } = await tracking.history({ demoId: filterDemoId || '', limit: 350 });
            const items = (rawItems || [])
                .filter(i => Boolean(allowedDemoToLead[i.demoId]))
                .map(i => ({ ...i, leadId: allowedDemoToLead[i.demoId] }))
                .slice(0, 200);

            sellerDemos.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
            res.json({ success: true, items, demos: sellerDemos });
        } catch (e) {
            console.error('[SellerViewsHistory]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // Reuse existing demos/tracking.history() strictly scoped to this seller's assigned leads
    app.get('/api/seller/leads/:id/views', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const leadSnap = await db.collection('leads').doc(String(req.params.id)).get();
            if (!leadSnap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = leadSnap.data();
            if (!ctx.isStaff && lead.assignedSellerId !== ctx.sellerId) {
                return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
            }

            const demoSnap = await db.collection('demos').where('leadId', '==', String(req.params.id)).limit(5).get();
            const demoIds = demoSnap.docs.map(d => d.id);
            if (!demoIds.length) return res.json({ success: true, items: [] });

            const tracking = require('./demos/tracking');
            const results = await Promise.all(demoIds.map(id => tracking.history({ demoId: id, limit: 100 })));
            const items = results.flatMap(r => r.items || [])
                .map(i => ({ ...i, leadId: String(req.params.id) }))
                .sort((a, b) => String(b.at).localeCompare(String(a.at)))
                .slice(0, 120);
            res.json({ success: true, items });
        } catch (e) {
            console.error('[SellerLeadViews]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.get('/api/seller/views-history', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const filterDemoId = String(req.query.demo || '').trim();
            const leadsQuery = ctx.sellerId
                ? db.collection('leads').where('assignedSellerId', '==', ctx.sellerId)
                : db.collection('leads').where('assignedSellerId', '!=', null).limit(100);
            const [leadsSnap, demosSnap] = await Promise.all([
                leadsQuery.get(),
                db.collection('demos').select('leadId', 'clinicName', 'slug').get()
            ]);

            const leadsById = {};
            leadsSnap.forEach(d => { leadsById[d.id] = { id: d.id, ...d.data() }; });

            const allowedDemoToLead = {};
            const sellerDemos = [];
            demosSnap.forEach(d => {
                const lid = d.get('leadId');
                if (lid && leadsById[lid]) {
                    allowedDemoToLead[d.id] = lid;
                    sellerDemos.push({
                        id: d.id,
                        leadId: lid,
                        name: d.get('clinicName') || leadsById[lid].business_name || d.get('slug') || d.id
                    });
                }
            });

            if (!sellerDemos.length) return res.json({ success: true, items: [], demos: [] });
            if (filterDemoId && !allowedDemoToLead[filterDemoId]) {
                return res.status(403).json({ success: false, error: 'Démo non attribuée.' });
            }

            const tracking = require('./demos/tracking');
            const { items: rawItems } = await tracking.history({ demoId: filterDemoId || '', limit: 350 });
            const items = (rawItems || [])
                .filter(i => Boolean(allowedDemoToLead[i.demoId]))
                .map(i => ({ ...i, leadId: allowedDemoToLead[i.demoId] }))
                .slice(0, 200);

            sellerDemos.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
            res.json({ success: true, items, demos: sellerDemos });
        } catch (e) {
            console.error('[SellerViewsHistory]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.get('/api/seller/leads/:id/sms', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const leadRef = db.collection('leads').doc(String(req.params.id));
            const snap = await leadRef.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = snap.data();
            if (!ctx.isStaff && lead.assignedSellerId !== ctx.sellerId) {
                return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
            }

            const rawPhone = lead.phone || lead.phone_number || '';
            const d = digitsOnly(rawPhone);
            const last10 = d.length >= 10 ? d.slice(-10) : d;
            const candidateIds = [];
            if (d) candidateIds.push(`sms_${d}`);
            if (last10 && last10.length === 10) {
                candidateIds.push(`sms_1${last10}`, `sms_${last10}`, `sms_+1${last10}`);
            }

            let convData = null;
            for (const cid of [...new Set(candidateIds)]) {
                const cSnap = await db.collection('conversations').doc(cid).get();
                if (cSnap.exists) { convData = cSnap.data(); break; }
            }
            if (!convData) {
                const byLead = await db.collection('conversations').where('leadId', '==', String(req.params.id)).limit(3).get();
                byLead.forEach(doc => {
                    const x = doc.data();
                    if (!convData && (!x.channel || x.channel === 'sms')) convData = x;
                });
            }

            const rawMsgs = Array.isArray(convData?.messages) ? convData.messages : [];
            const messages = rawMsgs.slice(-40).map(m => {
                const r = String(m.role || m.sender || m.direction || '').toLowerCase();
                const isProspect = ['user', 'inbound', 'lead', 'client'].includes(r);
                return {
                    role: isProspect ? 'prospect' : 'quasar',
                    text: String(m.text || m.body || m.content || '').trim(),
                    timestamp: m.timestamp || m.createdAt || null
                };
            }).filter(m => m.text);

            res.json({ success: true, messages });
        } catch (e) {
            console.error('[SellerLeadSms]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.post('/api/seller/leads/:id/sms', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const text = cleanStr(req.body?.text, 600);
            if (!text) return res.status(400).json({ success: false, error: 'Message vide.' });

            const leadRef = db.collection('leads').doc(String(req.params.id));
            const snap = await leadRef.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = snap.data();
            if (!ctx.isStaff && lead.assignedSellerId !== ctx.sellerId) {
                return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
            }

            const toPhone = toNorthAmericaE164(lead.phone || lead.phone_number);
            if (!toPhone) return res.status(400).json({ success: false, error: 'Numéro de téléphone prospect invalide (+1 requis).' });

            await twilioService.sendSms(toPhone, text);

            const d = digitsOnly(toPhone);
            const last10 = d.slice(-10);
            const candidateIds = [`sms_${d}`, `sms_1${last10}`, `sms_${last10}`, `sms_+1${last10}`];
            let convRef = null;
            let convData = null;
            for (const cid of [...new Set(candidateIds)]) {
                const ref = db.collection('conversations').doc(cid);
                const cSnap = await ref.get();
                if (cSnap.exists) { convRef = ref; convData = cSnap.data(); break; }
            }
            if (!convRef) {
                convRef = db.collection('conversations').doc(`sms_${d}`);
                convData = {
                    leadId: String(req.params.id),
                    phoneNumber: toPhone,
                    clientName: lead.business_name || lead.name || toPhone,
                    companyName: lead.business_name || '',
                    channel: 'sms',
                    messages: []
                };
            }

            const nowIso = new Date().toISOString();
            const author = resolveAuthorLabel(ctx, lead);
            const msgs = Array.isArray(convData.messages) ? [...convData.messages] : [];
            const newMsg = {
                role: 'assistant',
                sender: 'agent',
                author,
                content: text,
                text,
                timestamp: nowIso
            };
            msgs.push(newMsg);

            await convRef.set({
                ...convData,
                leadId: convData.leadId || String(req.params.id),
                messages: msgs.slice(-200),
                lastMessage: { role: 'assistant', content: text, timestamp: nowIso },
                updatedAt: nowIso,
                unread: false,
                aiEnabled: false
            }, { merge: true });

            res.json({
                success: true,
                message: { role: 'quasar', text, timestamp: nowIso }
            });
        } catch (e) {
            console.error('[SellerSendSms]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.post('/api/seller/leads/:id/send-demo', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const leadRef = db.collection('leads').doc(String(req.params.id));
            const snap = await leadRef.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = snap.data();
            if (!ctx.isStaff && lead.assignedSellerId !== ctx.sellerId) {
                return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
            }

            const toPhone = toNorthAmericaE164(lead.phone || lead.phone_number);
            if (!toPhone) return res.status(400).json({ success: false, error: 'Numéro de téléphone prospect invalide.' });

            const demoSnap = await db.collection('demos').where('leadId', '==', String(req.params.id)).limit(3).get();
            let demo = null;
            demoSnap.forEach(d => { demo = { id: d.id, ...d.data() }; });
            if (!demo) return res.status(404).json({ success: false, error: 'Aucune démo liée à ce prospect.' });

            const demoUrl = demo.slug ? `${PUBLIC_URL}/d/${demo.slug}` : `${PUBLIC_URL}/demo/index.html?id=${demo.id}`;
            const isFr = String(lead.preferredLanguage || demo.lang || '').toLowerCase().startsWith('fr');
            const customMsg = cleanStr(req.body?.message, 400);
            const body = customMsg || (isFr
                ? `Bonjour, voici le lien vers la demo web preparee pour ${lead.business_name || demo.clinicName || 'votre entreprise'} : ${demoUrl}`
                : `Hi! Here is the link to the custom web demo prepared for ${lead.business_name || demo.clinicName || 'your business'}: ${demoUrl}`);

            await twilioService.sendSms(toPhone, body);

            const notes = Array.isArray(lead.sellerNotes) ? [...lead.sellerNotes] : [];
            notes.push({
                id: `n_${Date.now()}`,
                text: `Lien de la démo envoyé par SMS au prospect (${demoUrl}).`,
                author: resolveAuthorLabel(ctx, lead),
                createdAt: new Date().toISOString()
            });
            await leadRef.set({ sellerNotes: notes.slice(-50), updated_at: new Date().toISOString() }, { merge: true });

            res.json({ success: true, demoUrl, sellerNotes: notes.slice(-50) });
        } catch (e) {
            console.error('[SellerSendDemo]', e);
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.post('/api/seller/leads/:id/note', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const leadRef = db.collection('leads').doc(String(req.params.id));
            const snap = await leadRef.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = snap.data();
            if (!ctx.isStaff && lead.assignedSellerId !== ctx.sellerId) {
                return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
            }

            const { note, callStatus, callbackAt, pipelineStatus } = req.body || {};
            const patch = { updated_at: new Date().toISOString() };
            const notes = Array.isArray(lead.sellerNotes) ? [...lead.sellerNotes] : [];

            const cleanNote = cleanStr(note, 1500);
            if (cleanNote) {
                notes.push({
                    id: `n_${Date.now()}`,
                    text: cleanNote,
                    author: resolveAuthorLabel(ctx, lead),
                    createdAt: new Date().toISOString()
                });
                patch.sellerNotes = notes.slice(-50);
            }

            if (callStatus && VALID_CALL_STATUSES.has(callStatus)) {
                patch.sellerCallStatus = callStatus;
            }
            if (ctx.isStaff && pipelineStatus && VALID_PIPELINE_STATUSES.has(pipelineStatus)) {
                patch.status = pipelineStatus;
            }
            if (callbackAt !== undefined) {
                patch.sellerCallbackAt = callbackAt ? cleanStr(callbackAt, 60) : null;
            }

            await leadRef.set(patch, { merge: true });
            res.json({
                success: true,
                sellerNotes: patch.sellerNotes || notes,
                sellerCallStatus: patch.sellerCallStatus || lead.sellerCallStatus || 'TO_CALL',
                status: patch.status || lead.status || 'NEW'
            });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // Call recording made in the browser (staff or external seller): the audio goes through the server,
    // which checks the lead is the seller's own, then keeps it in Storage (sellers have no Storage access)
    app.post('/api/seller/leads/:id/call-recording', verifyToken,
        require('express').raw({ type: () => true, limit: '40mb' }),
        async (req, res) => {
            const ctx = getSellerContext(req, res);
            if (!ctx) return;
            try {
                const leadId = String(req.params.id);
                const snap = await db.collection('leads').doc(leadId).get();
                if (!snap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
                if (!ctx.isStaff && snap.data().assignedSellerId !== ctx.sellerId) {
                    return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
                }
                // Cloud Functions has already read the body (req.rawBody); locally express.raw fills req.body
                const buf = Buffer.isBuffer(req.body) && req.body.length ? req.body : (Buffer.isBuffer(req.rawBody) ? req.rawBody : null);
                if (!buf || buf.length < 500) return res.status(400).json({ success: false, error: 'Enregistrement vide.' });
                const type = String(req.get('content-type') || 'audio/webm').split(';')[0].trim();
                if (!/^audio\//.test(type)) return res.status(400).json({ success: false, error: 'Format audio attendu.' });
                const ext = /ogg/.test(type) ? 'ogg' : /mp4|m4a|aac/.test(type) ? 'm4a' : 'webm';
                const bucket = process.env.DEMO_IMAGE_BUCKET || 'quasar-erp-b26d5.firebasestorage.app';
                const path = `call_recordings/${leadId.replace(/[^\w-]/g, '_')}/${new Date().toISOString().replace(/[:.]/g, '-')}_${(ctx.sellerId || ctx.uid || 'staff').replace(/[^\w-]/g, '_').slice(0, 40)}.${ext}`;
                const token = require('crypto').randomUUID();
                await admin.storage().bucket(bucket).file(path).save(buf, {
                    resumable: false,
                    metadata: {
                        contentType: type,
                        metadata: {
                            firebaseStorageDownloadTokens: token,
                            leadId,
                            by: ctx.isStaff ? `staff:${ctx.uid}` : `seller:${ctx.sellerId}`,
                            durationSec: String(parseInt(req.query.durationSec, 10) || 0),
                            provider: cleanStr(req.query.provider || '', 20)
                        }
                    }
                });
                const url = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
                res.json({ success: true, url, path, sizeKb: Math.round(buf.length / 1024) });
            } catch (e) {
                console.error('[Call recording upload]', e.message);
                res.status(500).json({ success: false, error: e.message });
            }
        });

    app.post('/api/seller/leads/:id/call-log', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            const leadRef = db.collection('leads').doc(String(req.params.id));
            const snap = await leadRef.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = snap.data();
            if (!ctx.isStaff && lead.assignedSellerId !== ctx.sellerId) {
                return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
            }
            const { durationSec = 0, status = 'completed', recordingUrl = '', recordingPath = '', recordingKb = 0 } = req.body || {};
            const recOk = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/quasar-erp-b26d5[^/]*\/o\/call_recordings%2F/.test(String(recordingUrl));
            const nowIso = new Date().toISOString();
            const logs = Array.isArray(lead.sellerCallLogs) ? [...lead.sellerCallLogs] : [];
            logs.push({
                id: `c_${Date.now()}`,
                durationSec: Math.max(0, parseInt(durationSec, 10) || 0),
                status: cleanStr(status, 40),
                caller: resolveAuthorLabel(ctx, lead),
                createdAt: nowIso,
                ...(recOk ? { recordingUrl: String(recordingUrl).slice(0, 1000), recordingPath: cleanStr(recordingPath, 300), recordingKb: Math.max(0, parseInt(recordingKb, 10) || 0) } : {})
            });
            await leadRef.set({
                sellerCallLogs: logs.slice(-30),
                lastSellerCallAt: nowIso,
                last_call_date: nowIso,
                last_contact_channel: 'phone',
                updated_at: nowIso
            }, { merge: true });
            res.json({ success: true, sellerCallLogs: logs.slice(-30), last_call_date: nowIso });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    app.post('/api/seller/leads/:id/booked', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            const leadRef = db.collection('leads').doc(String(req.params.id));
            const snap = await leadRef.get();
            if (!snap.exists) return res.status(404).json({ success: false, error: 'Lead introuvable.' });
            const lead = snap.data();
            if (!ctx.isStaff && lead.assignedSellerId !== ctx.sellerId) {
                return res.status(403).json({ success: false, error: 'Ce prospect ne vous est pas attribué.' });
            }
            const { start, appointmentId = null } = req.body || {};
            const notes = Array.isArray(lead.sellerNotes) ? [...lead.sellerNotes] : [];
            const fmt = start ? new Date(start).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' }) : '';
            notes.push({
                id: `n_${Date.now()}`,
                text: `RDV appel de découverte réservé${fmt ? ` (${fmt})` : ''}.`,
                author: resolveAuthorLabel(ctx, lead),
                createdAt: new Date().toISOString()
            });

            await leadRef.set({
                status: 'MEETING_SCHEDULED',
                sellerCallStatus: 'BOOKED',
                sellerBookedAt: start || new Date().toISOString(),
                ...(appointmentId ? { sellerAppointmentId: String(appointmentId) } : {}),
                sellerNotes: notes.slice(-50),
                updated_at: new Date().toISOString()
            }, { merge: true });

            res.json({ success: true, sellerNotes: notes.slice(-50) });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // ---------------- TWILIO VOICE WEBRTC (Smartphone & Laptop) ----------------

    app.get('/api/seller/voice/token', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const sid = process.env.TWILIO_ACCOUNT_SID;
            const apiKey = process.env.TWILIO_API_KEY_SID || process.env.TWILIO_API_KEY;
            const apiSecret = process.env.TWILIO_API_KEY_SECRET || process.env.TWILIO_API_SECRET;
            const appSid = process.env.TWILIO_TWIML_APP_SID;
            if (!sid || !apiKey || !apiSecret || !appSid) {
                return res.status(503).json({
                    success: false,
                    error: 'Twilio Voice WebRTC non configuré (TWILIO_TWIML_APP_SID requis).'
                });
            }
            const AccessToken = twilio.jwt.AccessToken;
            const VoiceGrant = AccessToken.VoiceGrant;
            const staffKey = cleanStr(ctx.uid || ctx.email || 'admin', 40).replace(/[^a-zA-Z0-9_-]/g, '_') || 'admin';
            const identity = ctx.isStaff ? `staff_${staffKey}` : `seller_${ctx.sellerId}`;
            const token = new AccessToken(sid, apiKey, apiSecret, { identity, ttl: 3600 });
            token.addGrant(new VoiceGrant({ outgoingApplicationSid: appSid, incomingAllow: false }));
            res.json({ success: true, token: token.toJwt(), identity });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // ---------------- TELNYX WEBRTC (US Outbound Browser Calls) ----------------

    let cachedTelnyxCred = { connectionId: null, credentialId: null };

    async function getOrCreateTelnyxCredentialId(apiKey, connectionId, forceRecreate = false) {
        if (!forceRecreate && cachedTelnyxCred.connectionId === connectionId && cachedTelnyxCred.credentialId) {
            return cachedTelnyxCred.credentialId;
        }
        const cfgRef = db.collection('settings').doc('telnyx_webrtc_config');
        if (!forceRecreate) {
            const snap = await cfgRef.get();
            if (snap.exists) {
                const d = snap.data();
                if (d.connectionId === connectionId && d.credentialId) {
                    cachedTelnyxCred = { connectionId, credentialId: d.credentialId };
                    return d.credentialId;
                }
            }
        }
        const createRes = await axios.post(
            'https://api.telnyx.com/v2/telephony_credentials',
            { connection_id: String(connectionId), name: 'quasar-erp-webrtc' },
            { headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, timeout: 12000 }
        );
        const credentialId = createRes.data?.data?.id;
        if (!credentialId) throw new Error('Impossible de créer la credential Telnyx WebRTC.');
        cachedTelnyxCred = { connectionId, credentialId };
        await cfgRef.set({ connectionId, credentialId, updatedAt: new Date().toISOString() }, { merge: true });
        return credentialId;
    }

    async function fetchTelnyxWebRtcJwt(apiKey, credentialId) {
        const tokRes = await axios.post(
            `https://api.telnyx.com/v2/telephony_credentials/${encodeURIComponent(credentialId)}/token`,
            {},
            { headers: { Authorization: `Bearer ${apiKey}` }, responseType: 'text', timeout: 12000 }
        );
        const raw = typeof tokRes.data === 'string' ? tokRes.data.trim() : '';
        if (raw.startsWith('{')) {
            const parsed = JSON.parse(raw);
            return parsed?.data?.token || parsed?.token || '';
        }
        return raw;
    }

    async function resolveUsTelnyxCaller(lead) {
        let pool = smsPool.DEFAULT_US_TELNYX_PHONES;
        try {
            const cfgSnap = await db.collection('settings').doc('sms_sequence_config').get();
            const custom = cfgSnap.exists ? cfgSnap.data()?.usTelnyxPhones : null;
            if (Array.isArray(custom) && custom.length) pool = custom;
        } catch (_) { /* fallback to default pool */ }

        const activePool = pool.filter(p => p && p.active !== false && p.number);
        const norm = (n) => toNorthAmericaE164(n) || String(n || '').trim();

        // 1. Sticky sender: reuse the exact local Telnyx number that already texted this prospect
        const stickyRaw = lead?.smsFromNumber || lead?.lastSmsFrom || '';
        if (stickyRaw) {
            const sticky = norm(stickyRaw);
            const match = activePool.find(p => norm(p.number) === sticky);
            if (match) return { number: norm(match.number), label: match.label || match.state || 'Telnyx US' };
        }

        // 2. Match by prospect US state (2-letter code or full state name)
        const stateRaw = String(lead?.state || '').trim().toUpperCase();
        const STATE_ALIASES = {
            TEXAS: 'TX', FLORIDA: 'FL', GEORGIA: 'GA', 'NORTH CAROLINA': 'NC',
            ARIZONA: 'AZ', TENNESSEE: 'TN', PENNSYLVANIA: 'PA'
        };
        const stateCode = STATE_ALIASES[stateRaw] || stateRaw.slice(0, 2);
        if (stateCode) {
            const byState = activePool.find(p => String(p.state || '').trim().toUpperCase() === stateCode);
            if (byState) return { number: norm(byState.number), label: byState.label || stateCode };
        }

        // 3. Default primary US number
        const fallbackNum = process.env.TELNYX_PHONE_NUMBER || '+18327436292';
        const fallbackEntry = activePool.find(p => norm(p.number) === norm(fallbackNum));
        return { number: norm(fallbackNum), label: fallbackEntry?.label || 'Houston, TX' };
    }

    app.get('/api/seller/voice/telnyx-token', verifyToken, async (req, res) => {
        const ctx = getSellerContext(req, res);
        if (!ctx) return;
        try {
            if (!ctx.isStaff && !(await verifySellerActive(ctx.sellerId))) {
                return res.status(403).json({ success: false, error: 'Accès vendeur désactivé.' });
            }
            const apiKey = process.env.TELNYX_API_KEY;
            const connectionId = process.env.TELNYX_WEBRTC_CONNECTION_ID || '';
            if (!apiKey || !connectionId) {
                return res.status(503).json({
                    success: false,
                    fallback: 'twilio',
                    error: 'Telnyx WebRTC non configuré (TELNYX_WEBRTC_CONNECTION_ID requis).'
                });
            }

            // Load lead (for anti-toll-fraud check + local state/sticky Caller ID matching)
            const toRaw = String(req.query.to || '');
            const leadId = String(req.query.leadId || '');
            let leadData = null;
            if (leadId) {
                const snap = await db.collection('leads').doc(leadId).get();
                if (snap.exists) leadData = snap.data();
            }

            if (toRaw) {
                const e164 = toNorthAmericaE164(toRaw);
                if (!e164) {
                    return res.status(400).json({ success: false, error: 'Numéro invalide (+1 Amérique du Nord requis).' });
                }
                if (!ctx.isStaff) {
                    const target10 = digitsOnly(e164).slice(-10);
                    const l10 = leadData ? digitsOnly(leadData.phone || leadData.phone_number).slice(-10) : '';
                    const authorized = Boolean(leadData && leadData.assignedSellerId === ctx.sellerId && l10 === target10);
                    if (!authorized) {
                        return res.status(403).json({ success: false, error: 'Ce numéro ne correspond pas à un prospect qui vous est attribué.' });
                    }
                }
            }

            let credentialId = await getOrCreateTelnyxCredentialId(apiKey, connectionId, false);
            let jwt = '';
            try {
                jwt = await fetchTelnyxWebRtcJwt(apiKey, credentialId);
            } catch (err) {
                if (err.response?.status === 404) {
                    credentialId = await getOrCreateTelnyxCredentialId(apiKey, connectionId, true);
                    jwt = await fetchTelnyxWebRtcJwt(apiKey, credentialId);
                } else {
                    throw err;
                }
            }
            if (!jwt) throw new Error('Token Telnyx WebRTC vide.');

            const caller = await resolveUsTelnyxCaller(leadData);
            res.json({
                success: true,
                token: jwt,
                callerNumber: caller.number,
                callerLabel: caller.label,
                callerName: 'Solutions Quasar',
                provider: 'telnyx'
            });
        } catch (e) {
            console.error('[TelnyxWebRTCToken]', e.response?.data || e.message);
            res.status(500).json({ success: false, fallback: 'twilio', error: e.message });
        }
    });

    const VOICE_HOOK_BASE = process.env.SMS_LINE_WEBHOOK_BASE || 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api';

    function verifyTwilioWebhook(req, webhookPath) {
        const expectedSid = process.env.TWILIO_ACCOUNT_SID;
        if (expectedSid && req.body?.AccountSid && req.body.AccountSid !== expectedSid) {
            return false;
        }
        const authToken = process.env.TWILIO_AUTH_TOKEN;
        if (!authToken) return true; // API-key-only local env without AuthToken
        const sig = req.get('X-Twilio-Signature');
        if (!sig) return false;
        const candidates = new Set([
            `${VOICE_HOOK_BASE}${webhookPath}`,
            `${VOICE_HOOK_BASE}${webhookPath.replace(/^\/api/, '')}`,
            `https://${req.get('host')}${req.originalUrl}`,
            `${req.protocol}://${req.get('host')}${req.originalUrl}`
        ]);
        for (const url of candidates) {
            if (twilio.validateRequest(authToken, sig, url, req.body || {})) return true;
        }
        return false;
    }

    // Twilio Webhook for outgoing browser calls — strict anti-toll-fraud + signature validation
    app.post(['/api/seller/voice/twiml', '/seller/voice/twiml'], async (req, res) => {
        const VoiceResponse = twilio.twiml.VoiceResponse;
        const vr = new VoiceResponse();
        try {
            if (!verifyTwilioWebhook(req, '/api/seller/voice/twiml')) {
                console.warn('[SellerVoiceTwiML] Rejected unsigned or invalid Twilio webhook request');
                return res.status(403).type('text/plain').send('Forbidden');
            }
            const fromClient = String(req.body?.From || '');
            const toRaw = String(req.body?.To || '');
            const leadId = String(req.body?.leadId || '');
            const e164 = toNorthAmericaE164(toRaw);

            if (!e164) {
                vr.say({ language: 'fr-CA' }, 'Numéro invalide. Seuls les numéros Canada et États-Unis sont autorisés.');
                return res.type('text/xml').send(vr.toString());
            }

            const isStaffCall = fromClient === 'client:staff_preview' || /^client:staff_[a-zA-Z0-9_-]{1,64}$/.test(fromClient);
            const sellerMatch = fromClient.match(/^client:seller_(.+)$/);
            if (!isStaffCall && !sellerMatch) {
                vr.say({ language: 'fr-CA' }, 'Appel non autorisé.');
                return res.type('text/xml').send(vr.toString());
            }

            if (!isStaffCall) {
                const sellerId = sellerMatch[1];
                const active = await verifySellerActive(sellerId);
                if (!active) {
                    vr.say({ language: 'fr-CA' }, 'Votre accès vendeur est désactivé.');
                    return res.type('text/xml').send(vr.toString());
                }
                let authorized = false;
                const target10 = digitsOnly(e164).slice(-10);
                if (leadId) {
                    const snap = await db.collection('leads').doc(leadId).get();
                    if (snap.exists) {
                        const l = snap.data();
                        const l10 = digitsOnly(l.phone || l.phone_number).slice(-10);
                        if (l.assignedSellerId === sellerId && l10 === target10) authorized = true;
                    }
                }
                if (!authorized) {
                    vr.say({ language: 'fr-CA' }, 'Ce numéro ne correspond pas à un prospect qui vous est attribué.');
                    return res.type('text/xml').send(vr.toString());
                }
            }

            const callerId = process.env.TWILIO_CALLER_ID || process.env.TWILIO_PHONE_NUMBER || '+18193002831';
            const dial = vr.dial({ callerId, answerOnBridge: true, timeout: 30 });
            dial.number(e164);
            res.type('text/xml').send(vr.toString());
        } catch (e) {
            console.error('[SellerVoiceTwiML]', e);
            vr.say({ language: 'fr-CA' }, 'Erreur lors de la mise en relation.');
            res.type('text/xml').send(vr.toString());
        }
    });

    // ---------------- TWILIO INCOMING CALL ROUTING (Prospect → Assigned Seller GSM + Instant SMS + Whisper) ----------------

    app.post('/api/seller/voice/whisper', (req, res) => {
        const vr = new twilio.twiml.VoiceResponse();
        const company = cleanStr(req.query.company || 'Prospect', 60);
        vr.say({ language: 'fr-CA' }, `Appel prospect Quasar : ${company}.`);
        res.type('text/xml').send(vr.toString());
    });

    app.post(['/api/seller/voice/incoming', '/seller/voice/incoming'], async (req, res) => {
        const vr = new twilio.twiml.VoiceResponse();
        try {
            const fromRaw = String(req.body?.From || '');
            const toRaw = String(req.body?.To || process.env.TWILIO_PHONE_NUMBER || '+18193002831');
            const from = twilioService.normalizePhone(fromRaw);
            const variants = from ? twilioService.getPhoneVariations(from).slice(0, 10) : [];

            let lead = null;
            if (variants.length) {
                const snap = await db.collection('leads').where('phone', 'in', variants).limit(5).get();
                if (!snap.empty) {
                    const docs = snap.docs.sort((a, b) => Number(Boolean(b.data().assignedSellerId)) - Number(Boolean(a.data().assignedSellerId)));
                    lead = { id: docs[0].id, ...docs[0].data() };
                }
            }

            let seller = null;
            if (lead?.assignedSellerId) {
                const sSnap = await db.collection('team').doc(String(lead.assignedSellerId)).get();
                if (sSnap.exists) {
                    const m = sSnap.data();
                    const sPhone = twilioService.normalizePhone(m.voicePhone || m.phone || '');
                    if (m.sellerActive !== false && sPhone) {
                        seller = { id: sSnap.id, name: m.name || m.email || 'Vendeur', phone: sPhone };
                    }
                }
            }

            const cfgSnap = await db.collection('settings').doc('sms_sequence_config').get();
            const cfg = cfgSnap.exists ? cfgSnap.data() : {};
            const fallbackAdmin = twilioService.normalizePhone(cfg.inboundCallForwardTo || cfg.adminAlertPhone || '');
            const forwardTo = seller ? seller.phone : fallbackAdmin;

            if (seller) {
                const company = lead.business_name || lead.name || from;
                const cardUrl = `${PUBLIC_URL}/erp/#seller?lead=${encodeURIComponent(lead.id)}`;
                // Instant SMS banner to seller's phone while it rings
                twilioService.sendSms(
                    seller.phone,
                    `📞 Appel entrant Quasar : ${company}${lead.city ? ` (${lead.city})` : ''} · ${from}\nFiche : ${cardUrl}`,
                    { dncExempt: 'staff' }
                ).catch(err => console.warn('[SellerIncoming] Alert SMS failed:', err.message));
            } else if (fallbackAdmin && cfg.adminAlertsEnabled !== false) {
                const label = lead ? `${lead.business_name || lead.name}${lead.city ? ` (${lead.city})` : ''}` : from;
                twilioService.sendSms(fallbackAdmin, `📞 Appel entrant sur ${toRaw} : ${label} (${from})`, { dncExempt: 'staff' }).catch(() => {});
            }

            if (!forwardTo) {
                vr.say({ language: 'fr-CA' }, 'Bonjour, vous avez joint Solutions Quasar. Veuillez laisser un message après le bip.');
                vr.record({ maxLength: 120, playBeep: true });
                return res.type('text/xml').send(vr.toString());
            }

            const dial = vr.dial({
                callerId: twilioService.normalizePhone(toRaw) || forwardTo,
                timeout: 25,
                action: `${VOICE_HOOK_BASE}/api/seller/voice/dial-done?leadId=${encodeURIComponent(lead?.id || '')}&sellerPhone=${encodeURIComponent(seller?.phone || '')}&company=${encodeURIComponent(lead?.business_name || from)}&from=${encodeURIComponent(from)}`
            });
            if (seller) {
                dial.number({
                    url: `${VOICE_HOOK_BASE}/api/seller/voice/whisper?company=${encodeURIComponent(lead?.business_name || lead?.name || 'Prospect')}`
                }, forwardTo);
            } else {
                dial.number(forwardTo);
            }
            res.type('text/xml').send(vr.toString());
        } catch (e) {
            console.error('[SellerIncoming]', e);
            vr.say({ language: 'fr-CA' }, 'Bonjour, Solutions Quasar ne peut répondre pour le moment. Veuillez laisser un message.');
            vr.record({ maxLength: 120, playBeep: true });
            res.type('text/xml').send(vr.toString());
        }
    });

    app.post('/api/seller/voice/dial-done', async (req, res) => {
        const vr = new twilio.twiml.VoiceResponse();
        const dialStatus = String(req.body?.DialCallStatus || '').toLowerCase();
        const answered = dialStatus === 'completed' || dialStatus === 'answered';
        if (answered) {
            vr.hangup();
            return res.type('text/xml').send(vr.toString());
        }
        const sellerPhone = cleanStr(req.query.sellerPhone, 30);
        const leadId = cleanStr(req.query.leadId, 80);
        const company = cleanStr(req.query.company || req.query.from || 'Prospect', 80);
        const from = cleanStr(req.query.from, 30);
        if (sellerPhone) {
            const cardUrl = leadId ? `${PUBLIC_URL}/erp/#seller?lead=${encodeURIComponent(leadId)}` : `${PUBLIC_URL}/erp/#seller`;
            twilioService.sendSms(
                sellerPhone,
                `📞 Appel manqué Quasar : ${company} (${from}) vient de rappeler. Fiche : ${cardUrl}`,
                { dncExempt: 'staff' }
            ).catch(() => {});
        }
        vr.say({ language: 'fr-CA' }, 'Bonjour, Solutions Quasar ne peut prendre votre appel pour le moment. Veuillez laisser votre nom et un court message après le bip.');
        vr.record({ maxLength: 120, playBeep: true });
        vr.say({ language: 'fr-CA' }, 'Merci, au revoir.');
        vr.hangup();
        res.type('text/xml').send(vr.toString());
    });
}

module.exports = { mountSellerPortal };
