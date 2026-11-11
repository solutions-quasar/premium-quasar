/**
 * Client portal home (Dashboard tab): assistant status, this month's numbers, recent activity,
 * connected channels, to-do items and a subscription summary. Every block loads on its own and
 * simply hides when its data is unavailable. Mobile first, FR/EN (follows erp_lang / MP_LANG).
 *
 * Data (all routes the client may already read):
 *   /api/mp/projects/:id/conversations   inbox list (unread, last messages, channel)
 *   /api/mp/projects/:id/connect          connected channels (AI on/off)
 *   /api/voice/projects/:id               phone number, alerts, calendar, recent calls
 *   /api/billing/projects/:id             subscription, usage, next invoice
 */
const isEn = () => { if (window.MP_LANG) return window.MP_LANG !== 'fr'; try { return (localStorage.getItem('erp_lang') || 'en') !== 'fr'; } catch (_) { return true; } };
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => new Intl.NumberFormat(isEn() ? 'en-CA' : 'fr-CA', { style: 'currency', currency: 'CAD' }).format(Number(n || 0));
const day = (iso) => iso ? new Date(iso).toLocaleDateString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'long' }) : '';
const ago = (iso) => {
    if (!iso) return '';
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (m < 1) return L('à l\'instant', 'just now');
    if (m < 60) return L(`il y a ${m} min`, `${m} min ago`);
    const h = Math.round(m / 60);
    if (h < 24) return L(`il y a ${h} h`, `${h} h ago`);
    return new Date(iso).toLocaleDateString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short' });
};

const CH = {
    whatsapp: ['WhatsApp', '#25d366', 'chat_bubble'], facebook: ['Messenger', '#0084ff', 'chat'], instagram: ['Instagram', '#e1306c', 'photo_camera'],
    email: [() => L('Courriel', 'Email'), '#ea4335', 'mail'], sms: ['SMS', '#f5a524', 'sms'], voice: [() => L('Appel', 'Call'), '#a855f7', 'call']
};
const chMeta = (t) => { const [n, c, i] = CH[t] || [t, '#94a3b8', 'forum']; return { name: typeof n === 'function' ? n() : n, color: c, icon: i }; };

const STYLES = `
.ph { display:flex; flex-direction:column; gap:16px; }
.ph-hello { font-size:clamp(1.4rem, 4vw, 1.9rem); font-weight:800; letter-spacing:-.5px; margin:0; }
.ph-status { display:flex; align-items:flex-start; gap:10px; padding:12px 14px; border-radius:14px; font-size:.9rem; line-height:1.45; }
.ph-status.ok { background:rgba(62,207,142,.08); border:1px solid rgba(62,207,142,.3); }
.ph-status.warn { background:rgba(245,165,36,.08); border:1px solid rgba(245,165,36,.35); }
.ph-status .material-icons { font-size:1.3rem; }
.ph-stats { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px; }
@media (min-width: 900px) { .ph-stats { grid-template-columns:repeat(4, minmax(0, 1fr)); } }
.ph-stat { background:var(--bg-card); border:1px solid var(--border); border-radius:16px; padding:14px; display:flex; flex-direction:column; gap:6px; min-width:0; }
.ph-stat .k { font-size:.75rem; color:var(--text-dim); display:flex; align-items:center; gap:6px; }
.ph-stat .k .material-icons { font-size:1rem; color:var(--gold); }
.ph-stat .v { font-size:1.6rem; font-weight:800; letter-spacing:-.5px; }
.ph-stat .s { font-size:.72rem; color:var(--text-dim); }
.ph-stat.link { cursor:pointer; }
.ph-stat.link:hover { border-color:var(--gold); }
.ph-bar { height:6px; border-radius:6px; background:rgba(255,255,255,.08); overflow:hidden; }
.ph-bar > div { height:100%; border-radius:6px; }
.ph-grid { display:grid; grid-template-columns:1fr; gap:16px; }
@media (min-width: 1000px) { .ph-grid { grid-template-columns:minmax(0, 1.4fr) minmax(0, 1fr); align-items:start; } }
.ph-card { background:var(--bg-card); border:1px solid var(--border); border-radius:16px; padding:16px; }
.ph-card h3 { font-size:1rem; font-weight:700; margin:0 0 10px; display:flex; align-items:center; gap:8px; }
.ph-card h3 .material-icons { font-size:1.15rem; color:var(--gold); }
.ph-card h3 a { margin-left:auto; font-size:.78rem; font-weight:600; color:var(--gold); text-decoration:none; cursor:pointer; }
.ph-item { display:flex; align-items:center; gap:12px; padding:10px 0; border-top:1px solid var(--border); cursor:pointer; min-width:0; }
.ph-item:first-of-type { border-top:0; }
.ph-ico { width:36px; height:36px; border-radius:50%; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.ph-ico .material-icons { font-size:1.1rem; }
.ph-item .t { flex:1; min-width:0; }
.ph-item .t b { display:block; font-size:.9rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ph-item .t span { display:block; font-size:.8rem; color:var(--text-dim); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ph-item .when { font-size:.72rem; color:var(--text-dim); white-space:nowrap; }
.ph-dot { width:8px; height:8px; border-radius:50%; background:var(--gold); flex-shrink:0; }
.ph-chips { display:flex; flex-wrap:wrap; gap:8px; }
.ph-chip { display:inline-flex; align-items:center; gap:6px; padding:7px 11px; border-radius:20px; border:1px solid var(--border); font-size:.8rem; font-weight:600; }
.ph-chip .material-icons { font-size:1rem; }
.ph-chip small { font-weight:500; color:var(--text-dim); }
.ph-todo { display:flex; align-items:center; gap:10px; padding:10px 0; border-top:1px solid var(--border); font-size:.88rem; cursor:pointer; }
.ph-todo:first-of-type { border-top:0; }
.ph-todo .material-icons { color:#f5a524; }
.ph-todo.err .material-icons { color:#ef4444; }
.ph-muted { color:var(--text-dim); font-size:.85rem; }
.ph-agent { display:flex; align-items:center; gap:12px; padding:10px 0; border-top:1px solid var(--border); }
.ph-agent:first-of-type { border-top:0; }
`;

/**
 * @param {HTMLElement} container
 * @param {{ projectId, project, agents: Array, apiBase, getToken, go: (tab: string) => void }} opts
 */
export function renderPortalHome(container, opts) {
    const state = { convs: null, channels: null, voice: null, billing: null };
    const call = async (path) => {
        const token = await opts.getToken();
        const res = await fetch(`${opts.apiBase}${path}`, { headers: { Authorization: `Bearer ${token}` } });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || d.success === false) throw new Error(d.error || res.status);
        return d;
    };
    const pid = encodeURIComponent(opts.projectId);

    function render() {
        const p = opts.project || {};
        const name = String(p.clientName || p.name || '').replace(/\s*\([^)]*\)\s*$/, '');
        const agents = opts.agents || [];
        const live = agents.filter(a => a.active);
        const chs = state.channels || [];
        const aiOn = chs.filter(c => c.active !== false && c.aiEnabled !== false && c.agentId);
        const aiOff = chs.filter(c => c.active !== false && (c.aiEnabled === false || !c.agentId));
        const convs = state.convs || [];
        const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
        const convsThisMonth = convs.filter(c => c.lastMessageAt && Date.parse(c.lastMessageAt) >= monthStart.getTime()).length;
        const unread = convs.filter(c => c.unread).length;
        const b = state.billing, sub = b?.subscription, usage = b?.usage;
        const v = state.voice;
        const callsThisMonth = (v?.calls || []).filter(c => c.endedAt && Date.parse(c.endedAt) >= monthStart.getTime()).length;
        const hasVoice = !!(v?.agent && v?.allowed !== false);

        // Assistant status line (a stopped subscription comes first: the AI is paused)
        const stopped = sub && !['active', 'trialing', 'past_due'].includes(sub.status);
        let status;
        if (stopped) status = ['warn', 'pause_circle', L('Votre abonnement est arrêté : votre assistant est en pause. Les messages de vos clients arrivent toujours dans Messages, et vous pouvez y répondre vous-même.', 'Your subscription has stopped: your assistant is paused. Your customers\x27 messages still arrive in Messages, and you can reply yourself.')];
        else if (!live.length) status = ['warn', 'pause_circle', L('Votre assistant n\'est pas encore en service. L\'équipe Quasar termine sa configuration.', 'Your assistant is not live yet. The Quasar team is finishing its setup.')];
        else if (state.channels && !aiOn.length && !hasVoice) status = ['warn', 'link_off', L('Votre assistant est prêt, mais aucun canal n\'est encore connecté. Connectez vos comptes dans Connect.', 'Your assistant is ready, but no channel is connected yet. Connect your accounts in Connect.')];
        else {
            const where = [...new Set(aiOn.map(c => chMeta(c.type).name)), ...(hasVoice && v?.phoneNumber ? [L('téléphone', 'phone')] : [])];
            status = ['ok', 'smart_toy', where.length ? L(`Votre assistant répond sur ${where.join(', ')}.`, `Your assistant answers on ${where.join(', ')}.`) : L('Votre assistant est en service.', 'Your assistant is live.')];
            if (aiOff.length) { status[0] = 'warn'; status[2] += ' ' + L(`En pause sur ${[...new Set(aiOff.map(c => chMeta(c.type).name))].join(', ')}.`, `Paused on ${[...new Set(aiOff.map(c => chMeta(c.type).name))].join(', ')}.`); }
        }

        // To-do for the client
        const todo = [];
        if (stopped && sub.status !== 'unpaid') todo.push(['err', 'restart_alt', L('Réactivez votre abonnement pour que votre assistant reprenne.', 'Reactivate your subscription so your assistant resumes.'), 'subscription']);
        if (sub && ['past_due', 'unpaid'].includes(sub.status)) todo.push(['err', 'credit_card_off', L('Votre dernier paiement a échoué : mettez à jour votre carte.', 'Your last payment failed: update your card.'), 'subscription']);
        if (state.channels && !chs.length) todo.push(['', 'add_link', L('Connectez vos comptes (Facebook, Instagram, WhatsApp ou Gmail).', 'Connect your accounts (Facebook, Instagram, WhatsApp or Gmail).'), 'integrations']);
        if (hasVoice && !(v.settings?.alertPhone || v.settings?.alertEmail)) todo.push(['', 'notifications_off', L('Ajoutez un numéro ou un courriel pour être prévenu des messages laissés au téléphone.', 'Add a phone number or email to be told about messages left on the phone.'), 'integrations']);
        if (hasVoice && v && !v.calendarConnected) todo.push(['', 'event_busy', L('Connectez Google Agenda pour que l\'assistant prenne vos rendez-vous.', 'Connect Google Calendar so the assistant can book your appointments.'), 'integrations']);
        if (usage && usage.included && usage.used >= usage.included * 0.8) todo.push(['', 'speed', L(`Vous avez utilisé ${Math.round(usage.used / usage.included * 100)} % de vos conversations du mois.`, `You have used ${Math.round(usage.used / usage.included * 100)}% of this month's conversations.`), 'subscription']);

        const bar = (used, included) => {
            if (!included) return '';
            const pct = Math.min(100, Math.round(used / included * 100));
            return `<div class="ph-bar"><div style="width:${pct}%; background:${used > included ? '#ef4444' : pct >= 80 ? '#f5a524' : '#3ecf8e'};"></div></div>`;
        };
        const loading = `<div class="ph-muted">${L('Chargement…', 'Loading…')}</div>`;
        const recent = [
            ...convs.filter(c => c.channel !== 'voice' && !c.archived).slice(0, 5).map(c => ({ type: c.channel, who: c.contactName || c.contactId, text: c.lastMessage, at: c.lastMessageAt, unread: c.unread })),
            ...(v?.calls || []).slice(0, 5).map(c => ({ type: 'voice', who: c.caller, text: c.summary || L('Appel répondu', 'Call answered'), at: c.endedAt }))
        ].sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0)).slice(0, 6);

        container.innerHTML = `<style>${STYLES}</style>
            <div class="ph">
                <div>
                    <h2 class="ph-hello">${L('Bonjour', 'Hello')}${name ? `, ${esc(name)}` : ''}</h2>
                    <div class="ph-muted" style="margin-top:4px;">${new Date().toLocaleDateString(isEn() ? 'en-CA' : 'fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
                </div>
                <div class="ph-status ${status[0]}"><span class="material-icons" style="color:${status[0] === 'ok' ? '#3ecf8e' : '#f5a524'};">${status[1]}</span><span>${status[2]}</span></div>

                <div class="ph-stats">
                    <div class="ph-stat"><div class="k"><span class="material-icons">smart_toy</span>${L('Conversations IA', 'AI conversations')}</div>
                        <div class="v">${usage ? usage.used : (b ? '0' : '–')}</div>${usage?.included ? `${bar(usage.used, usage.included)}<div class="s">${L(`sur ${usage.included} ce mois-ci`, `of ${usage.included} this month`)}</div>` : `<div class="s">${L('ce mois-ci', 'this month')}</div>`}</div>
                    <div class="ph-stat link" data-go="messages"><div class="k"><span class="material-icons">forum</span>${L('Conversations', 'Conversations')}</div>
                        <div class="v">${state.convs ? convsThisMonth : '–'}</div><div class="s">${L('actives ce mois-ci', 'active this month')}</div></div>
                    ${hasVoice ? `<div class="ph-stat"><div class="k"><span class="material-icons">call</span>${L('Appels répondus', 'Calls answered')}</div>
                        <div class="v">${callsThisMonth}</div>${usage?.voice?.included ? `${bar(usage.voice.used, usage.voice.included)}<div class="s">${L(`${usage.voice.used} min sur ${usage.voice.included}`, `${usage.voice.used} of ${usage.voice.included} min`)}</div>` : `<div class="s">${L('ce mois-ci', 'this month')}</div>`}</div>` : ''}
                    <div class="ph-stat link" data-go="messages" style="${unread ? 'border-color:rgba(223,165,58,.5);' : ''}"><div class="k"><span class="material-icons">mark_chat_unread</span>${L('Non lus', 'Unread')}</div>
                        <div class="v" style="${unread ? 'color:var(--gold);' : ''}">${state.convs ? unread : '–'}</div><div class="s">${unread ? L('Ouvrir mes messages →', 'Open my messages →') : L('Tout est lu', 'All caught up')}</div></div>
                </div>

                <div class="ph-grid">
                    <div style="display:flex; flex-direction:column; gap:16px; min-width:0;">
                        <div class="ph-card">
                            <h3><span class="material-icons">history</span>${L('Dernière activité', 'Recent activity')}<a data-go="messages">${L('Tout voir', 'See all')}</a></h3>
                            ${state.convs === null && state.voice === null ? loading : recent.length ? recent.map(r => { const m = chMeta(r.type); return `
                                <div class="ph-item" data-go="messages">
                                    <div class="ph-ico" style="background:${m.color}1f; color:${m.color};"><span class="material-icons">${m.icon}</span></div>
                                    <div class="t"><b>${esc(r.who || '')}</b><span>${esc(String(r.text || '').replace(/\s+/g, ' '))}</span></div>
                                    ${r.unread ? '<span class="ph-dot"></span>' : ''}<span class="when">${ago(r.at)}</span>
                                </div>`; }).join('') : `<div class="ph-muted">${L('Aucune activité pour l\'instant. Les messages de vos clients apparaîtront ici.', 'No activity yet. Your customers\' messages will show here.')}</div>`}
                        </div>
                        ${todo.length ? `
                        <div class="ph-card" style="border-color:rgba(245,165,36,.35);">
                            <h3><span class="material-icons" style="color:#f5a524;">checklist</span>${L('À faire', 'To do')}</h3>
                            ${todo.map(([cls, icon, text, go]) => `<div class="ph-todo ${cls}" data-go="${go}"><span class="material-icons">${icon}</span><span style="flex:1;">${text}</span><span class="material-icons" style="color:var(--text-dim);">chevron_right</span></div>`).join('')}
                        </div>` : ''}
                    </div>

                    <div style="display:flex; flex-direction:column; gap:16px; min-width:0;">
                        <div class="ph-card">
                            <h3><span class="material-icons">hub</span>${L('Vos canaux', 'Your channels')}<a data-go="integrations">${L('Gérer', 'Manage')}</a></h3>
                            ${state.channels === null ? loading : state.channels === undefined && !v?.phoneNumber ? `<div class="ph-muted">${L('Indisponible pour le moment.', 'Unavailable right now.')}</div>` : (chs.length || v?.phoneNumber) ? `<div class="ph-chips">
                                ${chs.map(c => { const m = chMeta(c.type); const on = c.aiEnabled !== false && c.agentId; return `<span class="ph-chip" style="border-color:${m.color}55;"><span class="material-icons" style="color:${m.color};">${m.icon}</span>${m.name}<small>· ${on ? L('IA active', 'AI on') : L('IA en pause', 'AI paused')}</small></span>`; }).join('')}
                                ${v?.phoneNumber ? `<span class="ph-chip" style="border-color:#a855f755;"><span class="material-icons" style="color:#a855f7;">call</span>${esc(v.phoneNumber)}</span>` : ''}
                            </div>` : `<div class="ph-muted">${L('Aucun canal connecté.', 'No channel connected.')} <a data-go="integrations" style="color:var(--gold); cursor:pointer;">${L('Connecter un compte', 'Connect an account')}</a></div>`}
                        </div>

                        ${b && (sub || b.offer) ? `
                        <div class="ph-card">
                            <h3><span class="material-icons">workspace_premium</span>${L('Votre abonnement', 'Your subscription')}<a data-go="subscription">${L('Détails', 'Details')}</a></h3>
                            ${sub ? `<div style="font-weight:700;">${esc((isEn() && b.offer?.base?.nameEn) || b.offer?.base?.name || '')}</div>
                                <div style="margin-top:6px;"><span style="font-size:1.4rem; font-weight:800;">${money(sub.monthly)}</span> <span class="ph-muted">/ ${L('mois', 'month')}</span></div>
                                <div class="ph-muted" style="margin-top:6px;">${sub.cancelAtPeriodEnd ? L(`Se termine le ${day(sub.periodEnd)}`, `Ends on ${day(sub.periodEnd)}`) : b.upcoming ? L(`Prochaine facture : ${money(b.upcoming.total)} le ${day(b.upcoming.date)}`, `Next invoice: ${money(b.upcoming.total)} on ${day(b.upcoming.date)}`) : ''}</div>`
                    : `<div class="ph-muted">${L('Aucun abonnement actif.', 'No active subscription.')} <a data-go="subscription" style="color:var(--gold); cursor:pointer;">${L('Voir l\'offre', 'See the offer')}</a></div>`}
                        </div>` : ''}

                        <div class="ph-card">
                            <h3><span class="material-icons">smart_toy</span>${L('Votre assistant', 'Your assistant')}</h3>
                            ${agents.length ? agents.map(a => `
                                <div class="ph-agent">
                                    <div class="ph-ico" style="background:rgba(223,165,58,.12); color:var(--gold);"><span class="material-icons">${a.vapiAssistantId ? 'support_agent' : 'smart_toy'}</span></div>
                                    <div style="flex:1; min-width:0;"><div style="font-weight:700;">${esc(a.name)}</div>
                                        <div class="ph-muted" style="font-size:.78rem;">${a.vapiAssistantId ? L('Messages et téléphone', 'Messages and phone') : L('Messages', 'Messages')}</div></div>
                                    <span class="status-badge ${a.active ? 'badge-live' : 'badge-draft'}">${a.active ? L('Actif', 'Live') : L('En préparation', 'Setting up')}</span>
                                </div>`).join('') : `<div class="ph-muted">${L('Votre assistant est en cours de préparation par l\'équipe Quasar.', 'Your assistant is being set up by the Quasar team.')}</div>`}
                        </div>
                    </div>
                </div>
            </div>`;
        container.querySelectorAll('[data-go]').forEach(el => el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); opts.go(el.dataset.go); }));
    }

    render();
    // Each source loads on its own; the page re-renders as data arrives
    const load = (key, path, pick) => call(path).then(d => { state[key] = pick(d); }).catch(() => { state[key] = undefined; }).finally(render);
    load('convs', `/api/mp/projects/${pid}/conversations`, d => d.conversations || []);
    load('channels', `/api/mp/projects/${pid}/connect`, d => d.channels || []);
    load('voice', `/api/voice/projects/${pid}`, d => d);
    load('billing', `/api/billing/projects/${pid}`, d => d);

    const onLang = () => { if (!container.isConnected) return window.removeEventListener('languageChanged', onLang); render(); };
    window.addEventListener('languageChanged', onLang);
}
