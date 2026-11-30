/**
 * Solutions Quasar Inc. — External Seller Portal Service
 * Strictly isolated API for external salespeople:
 * - Admin: provision/revoke external_seller Firebase accounts, assign leads + SMS alert
 * - Seller: read ONLY their assigned leads (sanitized, no AI audit / SMS sequences),
 *   add call notes/outcomes, mark discovery call booked, place WebRTC calls via Twilio Voice
 *   with strict anti-toll-fraud lead verification.
 */
const twilio = require('twilio');
const { admin, db } = require('./firebase-admin');
const twilioService = require('./twilio-service');

const PUBLIC_URL = process.env.PUBLIC_APP_URL || 'https://solutionsquasar.ca';
const VALID_CALL_STATUSES = new Set(['TO_CALL', 'NO_ANSWER', 'CALLBACK', 'BOOKED', 'NOT_INTERESTED']);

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
        return { sellerId: String(req.user.sellerId), isStaff: false, email: req.user.email || '' };
    }
    if (req.user?.staff === true) {
        const previewId = req.query.sellerId ? String(req.query.sellerId) : null;
        return { sellerId: previewId, isStaff: true, email: req.user.email || '' };
    }
    res.status(403).json({ success: false, error: 'Accès non autorisé.' });
    return null;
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
                    smsResult = await twilioService.sendSms(sellerPhone, smsBody);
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
            let name = ctx.email;
            if (ctx.sellerId) {
                const snap = await db.collection('team').doc(ctx.sellerId).get();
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
                sellerId: ctx.sellerId,
                isStaff: ctx.isStaff,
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
            let q;
            if (ctx.sellerId) {
                q = db.collection('leads').where('assignedSellerId', '==', ctx.sellerId);
            } else {
                // Admin preview without specific sellerId: show recently assigned leads
                q = db.collection('leads').where('assignedSellerId', '!=', null).limit(100);
            }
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
            const author = lead.assignedSellerName || ctx.email || 'Vendeur';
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
                author: lead.assignedSellerName || ctx.email || 'Vendeur',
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

            const { note, callStatus, callbackAt } = req.body || {};
            const patch = { updated_at: new Date().toISOString() };
            const notes = Array.isArray(lead.sellerNotes) ? [...lead.sellerNotes] : [];

            const cleanNote = cleanStr(note, 1500);
            if (cleanNote) {
                notes.push({
                    id: `n_${Date.now()}`,
                    text: cleanNote,
                    author: lead.assignedSellerName || ctx.email || 'Vendeur',
                    createdAt: new Date().toISOString()
                });
                patch.sellerNotes = notes.slice(-50);
            }

            if (callStatus && VALID_CALL_STATUSES.has(callStatus)) {
                patch.sellerCallStatus = callStatus;
            }
            if (callbackAt !== undefined) {
                patch.sellerCallbackAt = callbackAt ? cleanStr(callbackAt, 60) : null;
            }

            await leadRef.set(patch, { merge: true });
            res.json({ success: true, sellerNotes: patch.sellerNotes || notes, sellerCallStatus: patch.sellerCallStatus || lead.sellerCallStatus || 'TO_CALL' });
        } catch (e) {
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
            const { durationSec = 0, status = 'completed' } = req.body || {};
            const logs = Array.isArray(lead.sellerCallLogs) ? [...lead.sellerCallLogs] : [];
            logs.push({
                id: `c_${Date.now()}`,
                durationSec: Math.max(0, parseInt(durationSec, 10) || 0),
                status: cleanStr(status, 40),
                caller: lead.assignedSellerName || ctx.email || 'Vendeur',
                createdAt: new Date().toISOString()
            });
            await leadRef.set({
                sellerCallLogs: logs.slice(-30),
                lastSellerCallAt: new Date().toISOString()
            }, { merge: true });
            res.json({ success: true, sellerCallLogs: logs.slice(-30) });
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
                author: lead.assignedSellerName || ctx.email || 'Vendeur',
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
            const identity = ctx.isStaff ? 'staff_preview' : `seller_${ctx.sellerId}`;
            const token = new AccessToken(sid, apiKey, apiSecret, { identity, ttl: 3600 });
            token.addGrant(new VoiceGrant({ outgoingApplicationSid: appSid, incomingAllow: false }));
            res.json({ success: true, token: token.toJwt(), identity });
        } catch (e) {
            res.status(500).json({ success: false, error: e.message });
        }
    });

    // Twilio Webhook for outgoing browser calls — strict anti-toll-fraud validation
    app.post('/api/seller/voice/twiml', async (req, res) => {
        const VoiceResponse = twilio.twiml.VoiceResponse;
        const vr = new VoiceResponse();
        try {
            const fromClient = String(req.body?.From || '');
            const toRaw = String(req.body?.To || '');
            const leadId = String(req.body?.leadId || '');
            const e164 = toNorthAmericaE164(toRaw);

            if (!e164) {
                vr.say({ language: 'fr-CA' }, 'Numéro invalide. Seuls les numéros Canada et États-Unis sont autorisés.');
                return res.type('text/xml').send(vr.toString());
            }

            const isStaffCall = fromClient === 'client:staff_preview';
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

    const VOICE_HOOK_BASE = process.env.SMS_LINE_WEBHOOK_BASE || 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api';

    app.post('/api/seller/voice/whisper', (req, res) => {
        const vr = new twilio.twiml.VoiceResponse();
        const company = cleanStr(req.query.company || 'Prospect', 60);
        vr.say({ language: 'fr-CA' }, `Appel prospect Quasar : ${company}.`);
        res.type('text/xml').send(vr.toString());
    });

    app.post('/api/seller/voice/incoming', async (req, res) => {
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
                    `📞 Appel entrant Quasar : ${company}${lead.city ? ` (${lead.city})` : ''} · ${from}\nFiche : ${cardUrl}`
                ).catch(err => console.warn('[SellerIncoming] Alert SMS failed:', err.message));
            } else if (fallbackAdmin && cfg.adminAlertsEnabled !== false) {
                const label = lead ? `${lead.business_name || lead.name}${lead.city ? ` (${lead.city})` : ''}` : from;
                twilioService.sendSms(fallbackAdmin, `📞 Appel entrant sur ${toRaw} : ${label} (${from})`).catch(() => {});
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
                `📞 Appel manqué Quasar : ${company} (${from}) vient de rappeler. Fiche : ${cardUrl}`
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
