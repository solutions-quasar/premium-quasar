/**
 * Client portal feed: important events of a client project, for the portal (live refresh, pop-up,
 * notification bell), the client's email, the team's email and browser push notifications.
 *
 *   ai_projects/{projectId}/portal_events/{id} = { type, level, title{fr,en}, body{fr,en}, tab, createdAt, read }
 *
 * Readable only by that project's portal client and the team (firestore.rules); no secrets inside.
 * Emails go out only for events that need attention or confirm an action; never for each message.
 */
const { db } = require('./firebase-admin');

const PORTAL_URL = 'https://solutionsquasar.ca/portal';
const ERP_URL = (projectId) => `https://solutionsquasar.ca/erp/#ai-agents?projectId=${encodeURIComponent(projectId)}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowIso = () => new Date().toISOString();
const LEVEL_COLOR = { success: '#3ecf8e', info: '#5b8def', warning: '#f5a524', error: '#ef4444' };

/** Portal tab for each event type (also the deep link of emails and notifications). */
const TAB = {
    channel_connected: 'connect', channel_disconnected: 'connect', channel_error: 'connect', channel_restored: 'connect',
    subscription_started: 'subscription', subscription_stopped: 'subscription', payment_failed: 'subscription',
    voice_message: 'messages', appointment_booked: 'messages'
};

/**
 * @param {string} projectId
 * @param {object} e  { type, level, title:{fr,en}, body:{fr,en}, emailClient?, emailTeam?, push?, details? }
 */
async function emit(projectId, e) {
    if (!projectId) return null;
    const tab = e.tab || TAB[e.type] || 'dashboard';
    const doc = {
        type: e.type, level: e.level || 'info', title: e.title, body: e.body || null, tab,
        createdAt: nowIso(), read: false
    };
    let id = null;
    try {
        const ref = await db.collection('ai_projects').doc(projectId).collection('portal_events').add(doc);
        id = ref.id;
    } catch (err) { console.warn('[Portal events] Write failed:', err.message); }

    const project = (await db.collection('ai_projects').doc(projectId).get().catch(() => null))?.data() || {};
    const alerts = require('./email-alert-service');
    const link = `${PORTAL_URL}#${tab}`;

    if (e.emailClient && project.portalEmail) {
        const lang = project.portalLang === 'en' ? 'en' : 'fr';
        await alerts.sendAdminAlertEmail({
            to: project.portalEmail,
            subject: e.title[lang],
            title: esc(e.title[lang]),
            badgeText: lang === 'en' ? 'Your assistant' : 'Votre assistant',
            badgeColor: LEVEL_COLOR[doc.level],
            details: (e.details || []).map(d => ({ label: esc(d.label[lang] || d.label), value: esc(d.value) })),
            snippet: e.body?.[lang] || '',
            ctaUrl: link,
            ctaText: lang === 'en' ? 'Open my portal' : 'Ouvrir mon portail'
        }).catch(err => console.warn('[Portal events] Client email failed:', err.message));
    }
    if (e.emailTeam) {
        await alerts.sendAdminAlertEmail({
            subject: `${project.name || projectId} · ${e.title.fr}`,
            title: `${esc(project.name || projectId)} · ${esc(e.title.fr)}`,
            badgeText: 'Portail client',
            badgeColor: LEVEL_COLOR[doc.level],
            details: (e.details || []).map(d => ({ label: esc(d.label.fr || d.label), value: esc(d.value) })),
            snippet: e.body?.fr || '',
            ctaUrl: ERP_URL(projectId),
            ctaText: 'Ouvrir le projet'
        }).catch(err => console.warn('[Portal events] Team email failed:', err.message));
    }
    if (e.push !== false) {
        const lang = project.portalLang === 'en' ? 'en' : 'fr';
        require('./web-push').sendToProject(projectId, { title: e.title[lang], body: e.body?.[lang] || '', url: link, tag: e.type })
            .catch(err => console.warn('[Portal events] Push failed:', err.message));
    }
    return id;
}

// ---------- Ready-made events ----------

const CH_NAME = { facebook: 'Messenger', instagram: 'Instagram', whatsapp: 'WhatsApp', email: 'Gmail', sms: 'SMS' };
const chName = (type) => CH_NAME[type] || type;

const channelConnected = (projectId, { type, label }) => emit(projectId, {
    type: 'channel_connected', level: 'success', emailClient: true, emailTeam: true,
    title: { fr: `${chName(type)} connecté`, en: `${chName(type)} connected` },
    body: {
        fr: `${label ? `${label} est relié à votre portail. ` : ''}Les messages reçus sur ${chName(type)} arrivent maintenant dans votre boîte, et votre assistant peut y répondre.`,
        en: `${label ? `${label} is linked to your portal. ` : ''}Messages received on ${chName(type)} now arrive in your inbox, and your assistant can reply to them.`
    },
    details: [{ label: { fr: 'Canal', en: 'Channel' }, value: chName(type) }, ...(label ? [{ label: { fr: 'Compte', en: 'Account' }, value: label }] : [])]
});

const channelDisconnected = (projectId, { type, label }) => emit(projectId, {
    type: 'channel_disconnected', level: 'info', emailTeam: true,
    title: { fr: `${chName(type)} déconnecté`, en: `${chName(type)} disconnected` },
    body: {
        fr: `${label ? `${label} : ` : ''}les nouveaux messages de ce canal n'arrivent plus. Vos conversations sont conservées.`,
        en: `${label ? `${label}: ` : ''}new messages from this channel no longer arrive. Your conversations are kept.`
    }
});

const channelError = (projectId, { type, label, error }) => emit(projectId, {
    type: 'channel_error', level: 'error', emailClient: true, emailTeam: true,
    title: { fr: `${chName(type)} ne fonctionne plus`, en: `${chName(type)} stopped working` },
    body: {
        fr: `${label ? `${label} : ` : ''}la connexion a expiré ou l'accès a été retiré. Les messages de ce canal risquent de ne plus arriver. Ouvrez Connect, déconnectez puis reconnectez ${chName(type)}.`,
        en: `${label ? `${label}: ` : ''}the connection expired or access was removed. Messages from this channel may no longer arrive. Open Connect, disconnect and reconnect ${chName(type)}.`
    },
    details: [{ label: { fr: 'Détail', en: 'Detail' }, value: String(error || '').slice(0, 200) }]
});

const channelRestored = (projectId, { type, label }) => emit(projectId, {
    type: 'channel_restored', level: 'success', emailTeam: true,
    title: { fr: `${chName(type)} fonctionne de nouveau`, en: `${chName(type)} is working again` },
    body: { fr: `${label ? `${label} : ` : ''}la connexion est rétablie.`, en: `${label ? `${label}: ` : ''}the connection is back.` }
});

const subscriptionStarted = (projectId) => emit(projectId, {
    type: 'subscription_started', level: 'success', emailClient: true,
    title: { fr: 'Votre abonnement est actif', en: 'Your subscription is active' },
    body: { fr: 'Merci ! Votre assistant est en service. Vous pouvez suivre vos conversations et votre forfait dans votre portail.', en: 'Thank you! Your assistant is live. You can follow your conversations and your plan in your portal.' }
});

const subscriptionStopped = (projectId, { status }) => emit(projectId, {
    type: 'subscription_stopped', level: 'warning', emailClient: true,
    title: { fr: 'Votre assistant est en pause', en: 'Your assistant is paused' },
    body: {
        fr: 'Votre abonnement est arrêté : l\'assistant ne répond plus. Les messages de vos clients arrivent toujours dans votre portail. Réactivez votre abonnement pour qu\'il reprenne.',
        en: 'Your subscription has stopped: the assistant no longer replies. Your customers\' messages still arrive in your portal. Reactivate your subscription so it resumes.'
    },
    details: [{ label: { fr: 'Statut', en: 'Status' }, value: status || '—' }]
});

const paymentFailed = (projectId) => emit(projectId, {
    type: 'payment_failed', level: 'error', emailClient: true, emailTeam: true,
    title: { fr: 'Le paiement a échoué', en: 'Payment failed' },
    body: {
        fr: 'Votre dernier paiement n\'est pas passé. Mettez à jour votre carte dans Abonnement : votre assistant reste actif pendant les nouvelles tentatives.',
        en: 'Your last payment did not go through. Update your card in Subscription: your assistant stays on during the retries.'
    }
});

const voiceMessage = (projectId, { caller }) => emit(projectId, {
    type: 'voice_message', level: 'info',
    title: { fr: 'Message laissé au téléphone', en: 'Message left on the phone' },
    body: { fr: `${caller || 'Un appelant'} a laissé un message à votre assistant téléphonique.`, en: `${caller || 'A caller'} left a message with your phone assistant.` }
});

const appointmentBooked = (projectId, { when, name }) => emit(projectId, {
    type: 'appointment_booked', level: 'success',
    title: { fr: 'Nouveau rendez-vous', en: 'New appointment' },
    body: { fr: `${name || 'Un client'} a pris rendez-vous${when ? ` : ${when}` : ''}.`, en: `${name || 'A customer'} booked an appointment${when ? `: ${when}` : ''}.` }
});

module.exports = {
    emit, channelConnected, channelDisconnected, channelError, channelRestored,
    subscriptionStarted, subscriptionStopped, paymentFailed, voiceMessage, appointmentBooked
};
