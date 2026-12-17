/**
 * Sending a demo to the prospect (its video page, or the demo site itself), and what the prospect does with it.
 *
 *   POST /api/demos/:id/send (staff)  → email and/or SMS with a personal link …/d/<slug>/video?r=<sendId>
 *       ({ what: 'site' } → …/d/<slug>?r=<sendId>, no video needed)
 *       demo_sends/{sendId} { demoId, channel, to, subject, message, lang, at, by, ok, error }
 *   POST /api/demos/:id/track (public) → one doc per visit of the video page or the demo site
 *       demo_sessions/{s} { demoId, kind: video|site, sendId, device, startedAt, lastAt,
 *                           played, watched (s), maxPos (s), duration (s), ended, cta, seconds (site) }
 *   GET  /api/demos/history (staff)   → sends + visits of every demo (or one), newest first
 *
 * Summary on the demo for the cards: demos/{id}.tracking { sends, lastSentAt, videoOpens, videoLastAt,
 * bestPct, watchedMax, siteVisits, siteLastAt, cta, siteSends }. The team is emailed on the first open (video, and
 * demo site), when the
 * prospect watches most of the video and when they click "Book a call" (once each per demo).
 * Staff visits are not tracked (the pages skip them: flag set by the ERP, ?staff=1, automated browsers).
 */
const { admin, db } = require('../firebase-admin');

const PUBLIC = process.env.DEMO_PUBLIC_SITE || 'https://solutionsquasar.ca';
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const nowIso = () => new Date().toISOString();
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.round(s || 0) % 60).padStart(2, '0')}`;

// ---------- Sending ----------

/**
 * what: 'video' (the video page, with its picture) or 'site' (the demo site itself, no video needed).
 * Each email / SMS gets its own link (?r=<sendId>): the visits it brings are tied to it.
 */
// The demo SMS shows in the inbox thread with this prospect (created if there is none yet)
async function logDemoSmsInConversation(convRef, conv, { normalized, text, sendRes, user, demo, demoId, sendId }) {
    const at = nowIso();
    const message = {
        role: 'assistant', author: 'human',
        senderName: user?.name || user?.email || 'Agent Solutions Quasar',
        content: text, channel: 'sms', timestamp: at,
        messageId: sendRes?.messageSid || sendRes?.message_id || sendRes?.messageId || `demo_${sendId}`,
        demoId, demoSendId: sendId
    };
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(convRef);
        const history = snap.exists ? (snap.data().messages || []) : [];
        if (history.some(m => m.messageId === message.messageId)) return;
        history.push(message);
        tx.set(convRef, {
            ...(snap.exists ? {} : {
                sessionId: convRef.id, channel: 'sms', phoneNumber: normalized,
                clientName: demo.clinicName || null, companyName: demo.clinicName || null
            }),
            ...(!conv?.leadId && demo.leadId ? { leadId: demo.leadId } : {}),
            ...(sendRes?.provider ? { provider: sendRes.provider } : {}),
            ...(sendRes?.from ? { fromNumber: sendRes.from } : {}),
            updatedAt: at, unread: false,
            messages: history.slice(-50)
        }, { merge: true });
    });
}

async function sendVideo(demoId, user, { email, phone, subject, message, sms, lang, what } = {}) {
    const ref = db.collection('demos').doc(String(demoId));
    const snap = await ref.get();
    if (!snap.exists) throw err('Démo introuvable.', 404);
    const d = snap.data();
    const site = what === 'site';
    if (!site && (d.video?.status !== 'done' || !d.video.url)) throw err('La vidéo de cette démo n’est pas encore prête.');
    if (!d.slug) throw err('Cette démo n’a pas encore d’adresse (slug).');
    lang = lang === 'fr' ? 'fr' : 'en';
    email = String(email || '').trim();
    phone = String(phone || '').trim();
    if (!email && !phone) throw err('Indiquez un courriel ou un numéro de téléphone.');
    if (email && !EMAIL.test(email)) throw err('Courriel invalide.');
    const name = String(d.clinicName || '').trim();
    const results = [];
    const link = (sendId) => `${PUBLIC}/d/${d.slug}${site ? '' : '/video'}?r=${sendId}${lang === 'fr' ? '&lang=fr' : ''}`;

    if (email) {
        const doc = db.collection('demo_sends').doc();
        const url = link(doc.id);
        const fr = lang === 'fr';
        const subj = String(subject || '').trim().slice(0, 160) || (site ? (fr ? `Une démo de site Web préparée pour ${name}` : `A website demo made for ${name}`) : (fr ? `Une courte vidéo préparée pour ${name}` : `A short video made for ${name}`));
        const text = String(message || '').trim().slice(0, 3000);
        // Picture: the video's, or the demo's own hero photo for the site
        const pic = site ? (/^https:\/\//.test(d.heroImage || '') ? d.heroImage : '') : d.video.thumb;
        const r = await require('../email-alert-service').sendAdminAlertEmail({
            to: email, subject: subj,
            title: esc(site ? (fr ? `Votre nouveau site Web, ${name}` : `Your new website, ${name}`) : (fr ? `Votre démo vidéo, ${name}` : `Your demo video, ${name}`)),
            badgeText: fr ? 'Préparé pour vous' : 'Made for you', badgeColor: '#DFA53A',
            image: pic ? { src: pic, href: url, alt: site ? (fr ? 'Voir la démo' : 'See the demo') : (fr ? 'Regarder la vidéo' : 'Watch the video') } : null,
            snippet: text, ctaUrl: url,
            ctaText: site ? (fr ? 'Voir la démo de votre site' : 'See your website demo') : (fr ? `Regarder la vidéo (${mmss(d.video.seconds)})` : `Watch the video (${mmss(d.video.seconds)})`)
        });
        await doc.set({ demoId: ref.id, what: site ? 'site' : 'video', channel: 'email', to: email, subject: subj, message: text, lang, url, at: nowIso(), by: user?.email || null, ok: !!r.success, error: r.success ? null : String(r.error || 'erreur').slice(0, 300) });
        results.push({ channel: 'email', ok: !!r.success, error: r.success ? null : r.error || 'erreur' });
    }
    if (phone) {
        const doc = db.collection('demo_sends').doc();
        const url = link(doc.id);
        // {link} marks where the personal link goes; added at the end otherwise
        let text = String(sms || '').trim().slice(0, 600) || (site
            ? (lang === 'fr' ? `Bonjour ! Nous avons préparé une démo de nouveau site Web pour ${name} : {link}` : `Hi! We built a demo of a new website for ${name}: {link}`)
            : (lang === 'fr' ? `Bonjour ! Nous avons préparé une courte vidéo pour ${name} : {link}` : `Hi! We made a short video for ${name}: {link}`));
        text = text.includes('{link}') ? text.replace(/\{link\}/g, url) : `${text} ${url}`;
        let ok = true, error = null, sendRes = null;
        const twilio = require('../twilio-service');
        // The message also lands in the inbox thread with this prospect (sendSms keeps the thread's sender number)
        const normalized = twilio.normalizePhone(phone);
        const convRef = normalized ? db.collection('conversations').doc(`sms_${normalized.replace('+', '')}`) : null;
        const conv = convRef ? await convRef.get().then(x => (x.exists ? x.data() : null)).catch(() => null) : null;
        try {
            sendRes = await twilio.sendSms({ to: phone, message: text, leadContext: { address: d.address } });
        }
        catch (e) { ok = false; error = String(e.message || e).slice(0, 300); }
        await doc.set({ demoId: ref.id, what: site ? 'site' : 'video', channel: 'sms', to: phone, message: text, lang, url, at: nowIso(), by: user?.email || null, ok, error });
        if (ok && convRef) await logDemoSmsInConversation(convRef, conv, { normalized, text, sendRes, user, demo: d, demoId: ref.id, sendId: doc.id })
            .catch(e => console.warn('[Demo send] Conversation log failed:', e.message));
        results.push({ channel: 'sms', ok, error });
    }
    const sent = results.filter(r => r.ok).length;
    if (sent) await ref.set({ tracking: { sends: admin.firestore.FieldValue.increment(sent), lastSentAt: nowIso(), ...(site ? { siteSends: admin.firestore.FieldValue.increment(sent) } : {}) } }, { merge: true });
    if (!sent) throw err(results.map(r => `${r.channel === 'sms' ? 'SMS' : 'Courriel'} : ${r.error}`).join(' · '));
    return { results };
}

// ---------- Tracking (public) ----------

const lastHit = new Map();
const deviceOf = (ua) => /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop';

async function track(demoId, body, { ua = '', headers = {} } = {}) {
    const s = String(body?.s || '');
    if (!/^[a-z0-9]{12,40}$/i.test(s)) throw err('bad_session');
    const kind = body.kind === 'site' ? 'site' : 'video';
    const type = String(body.type || '');
    if (!['open', 'play', 'progress', 'ended', 'cta'].includes(type)) throw err('bad_type');
    // Progress pings at most every 4 s per visit
    if (type === 'progress' && Date.now() - (lastHit.get(s) || 0) < 4000) return { ok: true };
    lastHit.set(s, Date.now()); if (lastHit.size > 20000) lastHit.clear();

    const demoRef = db.collection('demos').doc(String(demoId));
    const ref = db.collection('demo_sessions').doc(s);
    const [demoSnap, snap] = await Promise.all([demoRef.get(), ref.get()]);
    if (!demoSnap.exists) throw err('not_found', 404);
    const demo = demoSnap.data();
    // Public showcase demo (linked from solutionsquasar.ca): no prospect behind it, nothing recorded, no alert
    if (demo.showcase) return { ok: true };
    const cur = snap.exists ? snap.data() : null;
    if (cur && cur.demoId !== demoRef.id) throw err('bad_session');
    const now = nowIso();
    const num = (v, max) => Math.max(0, Math.min(max, Number(v) || 0));
    const duration = num(body.dur, 3600) || cur?.duration || 0;
    const sendId = /^[A-Za-z0-9]{15,30}$/.test(String(body.r || '')) ? String(body.r) : null;

    const next = {
        demoId: demoRef.id, kind, lastAt: now,
        ...(cur ? {} : {
            startedAt: now, sendId, device: deviceOf(ua), played: false, watched: 0, maxPos: 0, ended: false, cta: false, seconds: 0,
            // Which device: model + browser, the browser's id (groups visits by device, same id as on the quote page),
            // place when the hosting layer gives it, where the visitor came from
            deviceLabel: require('../quotes/opens').deviceLabel(ua), geo: require('../quotes/opens').geoOf(headers),
            vid: String(body.vid || '').replace(/[^\w-]/g, '').slice(0, 40) || null,
            ref: String(body.ref || '').replace(/[^\w.-]/g, '').slice(0, 80) || null,
            lang: String(body.lang || '').replace(/[^\w-]/g, '').slice(0, 10) || null,
            screen: String(body.screen || '').replace(/[^\d×x]/g, '').slice(0, 12) || null
        }),
        ...(duration ? { duration } : {})
    };
    if (cur && !cur.sendId && sendId) next.sendId = sendId;
    // Only ever grows: a replayed or late ping never lowers what was seen
    if (type === 'play') next.played = true;
    if (body.watched != null) next.watched = Math.max(cur?.watched || 0, Math.min(num(body.watched, 7200), duration ? duration * 3 : 7200));
    if (body.pos != null) next.maxPos = Math.max(cur?.maxPos || 0, Math.min(num(body.pos, 3600), duration || 3600));
    if (body.seconds != null) next.seconds = Math.max(cur?.seconds || 0, num(body.seconds, 86400));
    if (body.depth != null) next.depth = Math.max(cur?.depth || 0, num(body.depth, 100));
    if (type === 'ended') { next.ended = true; next.played = true; next.maxPos = duration || next.maxPos || cur?.maxPos || 0; }
    if (type === 'cta') next.cta = true;
    await ref.set(next, { merge: true });

    // Summary on the demo for the cards + alerts to the team (once each per demo)
    const t = demo.tracking || {};
    const sum = {};
    const alerts = [];
    const pct = duration ? Math.round(100 * Math.max(next.maxPos ?? cur?.maxPos ?? 0) / duration) : 0;
    if (!cur) {
        if (kind === 'video') { sum.videoOpens = admin.firestore.FieldValue.increment(1); sum.videoLastAt = now; }
        else { sum.siteVisits = admin.firestore.FieldValue.increment(1); sum.siteLastAt = now; }
        if (kind === 'video' && !t.alertOpen) { sum.alertOpen = now; alerts.push('open'); }
        // Demo site: first visit ever, or the first one from a sent link (older demos already visited stay quiet)
        if (kind === 'site' && !t.alertSiteOpen && (sendId || !(t.siteVisits > 0))) { sum.alertSiteOpen = now; alerts.push('siteOpen'); }
    }
    if (kind === 'video' && pct > (t.bestPct || 0)) sum.bestPct = Math.min(100, pct);
    if (kind === 'video' && (next.watched || 0) > (t.watchedMax || 0)) sum.watchedMax = Math.round(next.watched);
    if (kind === 'video' && pct >= 75 && !t.alertWatched) { sum.alertWatched = now; alerts.push('watched'); }
    if (type === 'cta') { sum.cta = admin.firestore.FieldValue.increment(1); if (!t.alertCta) { sum.alertCta = now; alerts.push('cta'); } }
    // Older counter shown in the video window: plays of the video page
    if (kind === 'video' && type === 'play' && !cur?.played) {
        await demoRef.update({ 'video.views': admin.firestore.FieldValue.increment(1), 'video.lastViewAt': now, ...(demo.video?.views ? {} : { 'video.firstViewAt': now }) }).catch(() => { });
    }
    if (Object.keys(sum).length) await demoRef.set({ tracking: sum }, { merge: true });
    for (const a of alerts) alert(demo, demoRef.id, a, { ...cur, ...next, pct }).catch(() => { });
    return { ok: true };
}

async function alert(demo, demoId, what, sess) {
    const name = String(demo.clinicName || 'Le prospect').replace(/[<>&]/g, '');
    let via = '';
    if (sess.sendId) {
        const s = (await db.collection('demo_sends').doc(sess.sendId).get()).data();
        if (s) via = `${s.channel === 'sms' ? 'SMS' : 'courriel'}${s.what === 'site' ? ' (lien de la démo)' : ''} du ${new Date(s.at).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', timeZone: 'America/Toronto' })}`;
    }
    const title = { open: `${name} a ouvert sa vidéo de présentation`, siteOpen: `${name} a ouvert sa démo de site Web`, watched: `${name} a regardé sa vidéo presque en entier`, cta: `${name} a cliqué sur « Réserver un appel »` }[what];
    const subject = { open: `🎬 Vidéo ouverte : ${name}`, siteOpen: `🌐 Démo ouverte : ${name}`, watched: `👀 Vidéo regardée à ${sess.pct} % : ${name}`, cta: `📅 Clic « Réserver » : ${name}` }[what];
    await require('../email-alert-service').sendAdminAlertEmail({
        subject, title, badgeText: 'Démo', badgeColor: '#DFA53A',
        details: [
            { label: 'Démo', value: name },
            via && { label: 'Lien reçu par', value: esc(via) },
            { label: 'Appareil', value: { mobile: 'Téléphone', tablet: 'Tablette', desktop: 'Ordinateur' }[sess.device] || '—' },
            sess.kind === 'video' && sess.watched ? { label: 'Regardé', value: `${mmss(sess.watched)}${sess.duration ? ` sur ${mmss(sess.duration)} (${sess.pct} %)` : ''}` } : null
        ].filter(Boolean),
        ctaUrl: `${PUBLIC}/erp/#demos`, ctaText: 'Voir l’historique'
    });
}

// ---------- History (staff) ----------

async function history({ demoId = '', limit = 200 } = {}) {
    limit = Math.max(20, Math.min(500, Number(limit) || 200));
    const q = (col, field) => demoId
        ? db.collection(col).where('demoId', '==', String(demoId)).get()
        : db.collection(col).orderBy(field, 'desc').limit(limit).get();
    const [sends, sessions, demos] = await Promise.all([q('demo_sends', 'at'), q('demo_sessions', 'startedAt'), db.collection('demos').select('clinicName', 'slug', 'logoUrl').get()]);
    const names = Object.fromEntries(demos.docs.map(d => [d.id, { name: d.get('clinicName') || '', slug: d.get('slug') || '', logo: d.get('logoUrl') || '' }]));
    const sendMap = Object.fromEntries(sends.docs.map(d => [d.id, d.data()]));
    const items = [
        ...sends.docs.map(d => { const x = d.data(); return { type: 'send', id: d.id, at: x.at, demoId: x.demoId, what: x.what || 'video', channel: x.channel, to: x.to, ok: x.ok, error: x.error || null, by: x.by || null }; }),
        ...sessions.docs.map(d => {
            const x = d.data();
            const pct = x.duration ? Math.min(100, Math.round(100 * (x.maxPos || 0) / x.duration)) : 0;
            const s = x.sendId ? sendMap[x.sendId] : null;
            return { type: 'visit', id: d.id, at: x.startedAt, lastAt: x.lastAt, demoId: x.demoId, kind: x.kind, device: x.device, sendId: x.sendId || null, via: s ? s.channel : x.sendId ? 'link' : null, played: !!x.played, watched: Math.round(x.watched || 0), duration: Math.round(x.duration || 0), pct, ended: !!x.ended, cta: !!x.cta, seconds: Math.round(x.seconds || 0), deviceLabel: x.deviceLabel || null, vid: x.vid || null, geo: x.geo || null, ref: x.ref || null, depth: Math.round(x.depth || 0) };
        })
    ].filter(i => i.at).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit)
        .map(i => ({ ...i, demo: names[i.demoId] || { name: '(démo supprimée)' } }));
    return { items };
}

module.exports = { sendVideo, track, history };
