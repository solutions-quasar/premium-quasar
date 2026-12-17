// Demo ERP — a sandbox of the Quasar ERP adapted to a prospect (config + fictional data on demos/{id}.erp)
// URLs: /d/<slug>/erp   or   /demo/erp.html?id=<id>     (+ ?lang=fr|en, ?design=2)
// Changes made by the visitor stay in their browser (localStorage) and can be reset.
import { db } from '../erp/js/firebase-config.js';
import { mountAgent, loadChat, demoLang } from '/demo/agent-chat.js?v=5';
import { mountVoice, loadCalls } from '/demo/voice-call.js?v=8';
import { mountQuasarCta } from '/demo/quasar-cta.js?v=5';
import { doc, getDoc, collection, getDocs, query, where, limit, orderBy } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const params = new URLSearchParams(location.search);
let LANG = 'en';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mi = (n) => `<span class="mi" aria-hidden="true">${n}</span>`;
const pick = (o, k) => (o ? (LANG === 'fr' ? (o[`${k}_fr`] || o[k]) : (o[k] || o[`${k}_fr`])) : '') || '';
const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);

const TXT = {
    fr: {
        dashboard: 'Tableau de bord', crm: 'CRM', calendar: 'Calendrier', inbox: 'Messages', more: 'Plus', menu: 'Menu',
        workspace: 'Espace de travail', hello: 'Bonjour', search: 'Rechercher…', add: 'Nouveau', back: 'Voir le site',
        demoBanner: 'Démo interactive : explorez librement, rien n\'est enregistré chez vous.', reset: 'Réinitialiser', resetDone: 'Démo réinitialisée.',
        newLeads: (t) => `Nouveaux ${t} (7 j)`, pipeValue: 'Valeur du pipeline', thisWeek: (t) => `${cap(t)} cette semaine`, aiRate: 'Réponses instantanées IA',
        vsLast: 'vs semaine dernière', byStage: (p) => p, bySource: (t) => `Provenance des ${t}`, upcoming: (t) => `Prochain(e)s ${t}`, recent: 'Messages récents', seeAll: 'Tout voir',
        agentOn: 'en ligne 24/7', agentTitle: (n) => `Agent IA · ${n}`, agentReplies: 'réponses envoyées', agentBooked: 'rendez-vous proposés', agentTime: 'temps de réponse',
        pipeline: 'Pipeline', list: 'Liste', name: 'Nom', stage: 'Étape', value: 'Valeur', service: 'Service', source: 'Source', owner: 'Responsable', created: 'Créé',
        phone: 'Téléphone', email: 'Courriel', city: 'Ville', notes: 'Notes', tags: 'Étiquettes', activity: 'Activité', openConv: 'Ouvrir la conversation', call: 'Appeler', write: 'Écrire',
        moved: (s) => `Déplacé vers « ${s} »`, added: 'Ajouté.', save: 'Enregistrer', cancel: 'Annuler', close: 'Fermer', required: 'Le nom est requis.',
        today: 'Aujourd\'hui', tomorrow: 'Demain', week: 'Semaine', prev: 'Précédente', next: 'Suivante', title: 'Titre', date: 'Date', time: 'Heure', duration: 'Durée (min)', contact: 'Contact', none: 'Aucun',
        noMsg: 'Choisissez une conversation', reply: 'Écrire une réponse…', send: 'Envoyer', aiBadge: 'IA', you: 'Vous', from: 'Formulaire du site', webLead: 'Nouvelle demande reçue depuis votre site web.',
        ago: { now: 'à l\'instant', m: 'min', h: 'h', d: 'j' }, days: ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'],
        sources: { website: 'Site web', facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp', google: 'Google', referral: 'Référence', phone: 'Téléphone', 'walk-in': 'En personne' },
        types: { appointment: 'Rendez-vous', call: 'Appel', visit: 'Visite', meeting: 'Rencontre', task: 'Tâche' },
        callAgent: 'Appeler l\'agent', caller: 'Appelant (vous)', callLog: (m, s) => `Appel de ${m}:${String(s).padStart(2, '0')} avec l'agent IA`, testAgent: 'Tester l\'agent', visitor: 'Visiteur du site (vous)', notFound: 'Démo introuvable', notFoundText: 'Ce lien de démo a expiré ou n\'existe pas.', noEvents: 'Rien de prévu.'
    },
    en: {
        dashboard: 'Dashboard', crm: 'CRM', calendar: 'Calendar', inbox: 'Messages', more: 'More', menu: 'Menu',
        workspace: 'Workspace', hello: 'Hello', search: 'Search…', add: 'New', back: 'View website',
        demoBanner: 'Interactive demo: explore freely, nothing is saved on your side.', reset: 'Reset', resetDone: 'Demo reset.',
        newLeads: (t) => `New ${t} (7 d)`, pipeValue: 'Pipeline value', thisWeek: (t) => `${cap(t)} this week`, aiRate: 'Instant AI replies',
        vsLast: 'vs last week', byStage: (p) => p, bySource: (t) => `Where ${t} come from`, upcoming: (t) => `Upcoming ${t}`, recent: 'Recent messages', seeAll: 'See all',
        agentOn: 'online 24/7', agentTitle: (n) => `AI agent · ${n}`, agentReplies: 'replies sent', agentBooked: 'times proposed', agentTime: 'response time',
        pipeline: 'Pipeline', list: 'List', name: 'Name', stage: 'Stage', value: 'Value', service: 'Service', source: 'Source', owner: 'Owner', created: 'Created',
        phone: 'Phone', email: 'Email', city: 'City', notes: 'Notes', tags: 'Tags', activity: 'Activity', openConv: 'Open conversation', call: 'Call', write: 'Message',
        moved: (s) => `Moved to “${s}”`, added: 'Added.', save: 'Save', cancel: 'Cancel', close: 'Close', required: 'Name is required.',
        today: 'Today', tomorrow: 'Tomorrow', week: 'Week', prev: 'Previous', next: 'Next', title: 'Title', date: 'Date', time: 'Time', duration: 'Duration (min)', contact: 'Contact', none: 'None',
        noMsg: 'Pick a conversation', reply: 'Write a reply…', send: 'Send', aiBadge: 'AI', you: 'You', from: 'Website form', webLead: 'New request received from your website.',
        ago: { now: 'just now', m: 'min', h: 'h', d: 'd' }, days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        sources: { website: 'Website', facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp', google: 'Google', referral: 'Referral', phone: 'Phone', 'walk-in': 'Walk-in' },
        types: { appointment: 'Appointment', call: 'Call', visit: 'Visit', meeting: 'Meeting', task: 'Task' },
        callAgent: 'Call the agent', caller: 'Caller (you)', callLog: (m, s) => `${m}:${String(s).padStart(2, '0')} call with the AI agent`, testAgent: 'Test the agent', visitor: 'Website visitor (you)', notFound: 'Demo not found', notFoundText: 'This demo link has expired or never existed.', noEvents: 'Nothing planned.'
    }
};
let T = TXT.en;

const CH = {
    messenger: { icon: 'chat', color: '#0084FF', name: 'Messenger' }, instagram: { icon: 'photo_camera', color: '#E1306C', name: 'Instagram' },
    whatsapp: { icon: 'call', color: '#25D366', name: 'WhatsApp' }, email: { icon: 'mail', color: '#6B7280', name: 'Email' },
    sms: { icon: 'sms', color: '#7C3AED', name: 'SMS' }, webchat: { icon: 'language', color: '#0EA5E9', name: 'Web' },
    phone: { icon: 'phone_in_talk', color: '#16A34A', name: 'Phone · AI' }
};
const TYPE_COLOR = { appointment: '#2563eb', call: '#7c3aed', visit: '#059669', meeting: '#d97706', task: '#64748b' };
const AV_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#059669', '#d97706', '#0891b2', '#4f46e5', '#be123c'];

// ---------- colors (same rules as the website template) ----------
function hexToRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function lum(rgb) { const c = rgb.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); }
function mix(rgb, target, t) { return rgb.map((v, i) => Math.round(v + (target[i] - v) * t)); }
const toHex = (rgb) => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
function applyBrand(design) {
    const r = document.documentElement.style;
    const primary = hexToRgb(design.primaryColor) || [201, 165, 74];
    let side = hexToRgb(design.secondaryColor) || [17, 24, 39];
    if (lum(side) > .08) side = mix(side, [0, 0, 0], .6);
    let ink = primary, i = 0;
    while (contrast(ink, [255, 255, 255]) < 4.5 && i++ < 12) ink = mix(ink, [0, 0, 0], .15);
    r.setProperty('--primary', toHex(primary));
    r.setProperty('--primary-ink', toHex(ink));
    r.setProperty('--primary-soft', `rgba(${primary.join(',')}, .14)`);
    r.setProperty('--on-primary', contrast(primary, [255, 255, 255]) >= 3 ? '#ffffff' : '#111111');
    r.setProperty('--side', toHex(side));
    const bg = hexToRgb(design.bgColor);
    if (bg && lum(bg) > .8) r.setProperty('--bg', toHex(mix(bg, [245, 246, 248], .5)));
    $('meta[name=theme-color]').content = toHex(side);
}

// ---------- state ----------
let DEMO = null, CFG = null, STORE_KEY = '', LOCAL = {}, LIVE = {}, AGENT = null, VOICE = null, CTA = null;
let DATA = { contacts: [], events: [], convs: [] };
let CALLS = [];
let VIEW = 'dashboard', CRM_MODE = 'board', WEEK_OFFSET = 0, OPEN_CONV = null, SEARCH = '';

const loadLocal = () => { try { LOCAL = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (_) { LOCAL = {}; } LOCAL.stages ||= {}; LOCAL.contacts ||= []; LOCAL.events ||= []; LOCAL.sent ||= {}; LOCAL.read ||= {}; };
const saveLocal = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(LOCAL)); } catch (_) { } };

const DAY = 86400e3;
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const fmtMoney = (n) => new Intl.NumberFormat(LANG === 'fr' ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Number(n) || 0);
const fmtTime = (d) => d.toLocaleTimeString(LANG === 'fr' ? 'fr-CA' : 'en-US', { hour: LANG === 'fr' ? '2-digit' : 'numeric', minute: '2-digit' });
const fmtDay = (d) => d.toLocaleDateString(LANG === 'fr' ? 'fr-CA' : 'en-CA', { weekday: 'long', day: 'numeric', month: 'long' });
const ago = (date) => { const m = Math.max(0, Math.round((Date.now() - date) / 60000)); if (m < 1) return T.ago.now; if (m < 60) return `${m} ${T.ago.m}`; const h = Math.round(m / 60); if (h < 24) return `${h} ${T.ago.h}`; return `${Math.round(h / 24)} ${T.ago.d}`; };
const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const avColor = (s) => AV_COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % AV_COLORS.length];
const av = (name, cls = '') => `<span class="av ${cls}" style="background:${avColor(name)}">${esc(initials(name))}</span>`;
const TERM_FALLBACK = {
    fr: { contact: 'client', contacts: 'clients', appointment: 'rendez-vous', appointments: 'rendez-vous', pipeline: 'Pipeline', deal: 'dossier' },
    en: { contact: 'client', contacts: 'clients', appointment: 'appointment', appointments: 'appointments', pipeline: 'Pipeline', deal: 'deal' }
};
const term = (k) => pick(CFG.terms, k) || TERM_FALLBACK[LANG][k] || k;
const stageOf = (key) => CFG.stages.find(s => s.key === key) || CFG.stages[0];
const stageColor = (key) => { const i = CFG.stages.findIndex(s => s.key === key); const n = CFG.stages.length; if (key === 'won') return '#16a34a'; return `hsl(${210 + (i / Math.max(1, n - 1)) * 120}, 70%, 50%)`; };
const contactById = (id) => DATA.contacts.find(c => c.id === id);

// Default config when the AI has not generated the ERP yet
function defaultConfig(d) {
    const fr = LANG === 'fr';
    const services = (d.services || []).map(s => (fr ? s.title_fr || s.title : s.title || s.title_fr)).filter(Boolean);
    const first = ['Sophie Gagnon', 'Marc Tremblay', 'Julie Côté', 'Éric Bouchard', 'Nadia Roy', 'Simon Lavoie', 'Chloé Pelletier', 'David Morin', 'Isabelle Fortin', 'Louis Bergeron', 'Annie Girard', 'Kevin Ouellet'];
    const stages = [{ key: 'new', label: 'New', label_fr: 'Nouveau' }, { key: 'contacted', label: 'Contacted', label_fr: 'Contacté' }, { key: 'quote', label: 'Quote sent', label_fr: 'Soumission envoyée' }, { key: 'negotiation', label: 'Follow-up', label_fr: 'Suivi' }, { key: 'won', label: 'Won', label_fr: 'Gagné' }];
    const srcs = ['website', 'facebook', 'google', 'referral', 'instagram', 'phone'];
    return {
        lang: 'fr', terms: {}, stages, agentName: 'Alex',
        team: [{ name: 'Propriétaire', role: 'Owner', role_fr: 'Propriétaire' }, { name: 'Équipe', role: 'Team', role_fr: 'Équipe' }],
        contacts: first.map((n, i) => ({ name: n, company: '', email: `${n.split(' ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}@example.com`, phone: `(418) 555-01${String(10 + i)}`, city: '', source: srcs[i % srcs.length], stage: stages[Math.min(i % 6, 4)].key, value: 300 + ((i * 377) % 2400), service: services[i % Math.max(1, services.length)] || '', tags: [], notes: '', createdDaysAgo: (i * 5) % 40, owner: i % 2 })),
        events: Array.from({ length: 9 }, (_, i) => ({ title: `${services[i % Math.max(1, services.length)] || (fr ? 'Rendez-vous' : 'Appointment')} – ${first[i].split(' ')[1]}`, contact: i, dayOffset: i - 2, start: ['09:00', '10:30', '13:00', '14:30', '16:00'][i % 5], duration: 60, type: ['appointment', 'call', 'visit', 'meeting'][i % 4], owner: i % 2 })),
        conversations: []
    };
}

function buildData(webLeads) {
    const now = Date.now(), today = startOfDay(now);
    const contacts = CFG.contacts.map((c, i) => ({ ...c, id: `c${i}`, createdAt: new Date(now - c.createdDaysAgo * DAY - (i * 3613e3) % DAY) }));
    // Requests sent from the demo website: live leads
    webLeads.forEach(l => contacts.unshift({ id: `w${l.id}`, name: `${l.firstName || ''} ${l.lastName || ''}`.trim() || 'Web', company: '', email: l.email || '', phone: l.phone || '', city: '', source: 'website', stage: CFG.stages[0].key, value: 0, service: l.service || '', tags: [T.from], notes: l.message || '', createdAt: l.createdAt?.toDate ? l.createdAt.toDate() : new Date(), owner: 0, live: true }));
    LOCAL.contacts.forEach(c => contacts.unshift({ ...c, createdAt: new Date(c.createdAt) }));
    contacts.forEach(c => { if (LOCAL.stages[c.id]) c.stage = LOCAL.stages[c.id]; if (!CFG.stages.some(s => s.key === c.stage)) c.stage = CFG.stages[0].key; });
    // Live chat with the AI agent (website bubble or "Test the agent"), stored in this browser
    const live = loadChat(DEMO.id);
    if (live.messages?.length && !contacts.some(c => c.id === live.contactId)) contacts.unshift({ id: 'live', name: T.visitor, company: '', email: '', phone: '', city: '', source: 'website', stage: CFG.stages[0].key, value: 0, service: '', tags: ['AI'], notes: '', createdAt: new Date(live.messages[0].at), owner: 0, live: true });
    LIVE = live;
    CALLS = loadCalls(DEMO.id);
    CALLS.forEach((c, i) => { if (!c.contactId || !contacts.some(x => x.id === c.contactId)) contacts.unshift({ id: `call${i}`, name: c.name || T.caller, company: '', email: '', phone: c.phone || '', city: '', source: 'phone', stage: CFG.stages[0].key, value: 0, service: c.booking?.service || '', tags: ['AI'], notes: c.summary || '', createdAt: new Date(c.at), owner: 0, live: true }); });

    const events = CFG.events.map((e, i) => {
        const [h, m] = e.start.split(':').map(Number);
        const start = new Date(today.getTime() + e.dayOffset * DAY); start.setHours(h, m, 0, 0);
        return { ...e, id: `e${i}`, contactId: `c${e.contact}`, start, end: new Date(start.getTime() + e.duration * 60000) };
    }).concat(LOCAL.events.map(e => ({ ...e, start: new Date(e.start), end: new Date(new Date(e.start).getTime() + e.duration * 60000) })));
    // Slots booked on the demo website (automated booking): real appointments in the calendar
    const bkLen = Math.max(15, Math.min(240, Number(DEMO.booking?.duration) || 60));
    webLeads.forEach(l => {
        const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(l.slot || ''); if (!m) return;
        const start = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
        const who = `${l.firstName || ''} ${l.lastName || ''}`.trim() || 'Web';
        events.push({ id: `wb${l.id}`, title: `${l.service && l.service !== 'Other' ? l.service : T.from} – ${who}`, contactId: `w${l.id}`, start, end: new Date(start.getTime() + bkLen * 60000), duration: bkLen, type: 'appointment', owner: 0, live: true });
    });

    const convs = CFG.conversations.map((c, i) => ({ id: `v${i}`, contactId: `c${c.contact}`, channel: c.channel, unread: c.unread && !LOCAL.read[`v${i}`], messages: c.messages.map(m => ({ ...m, at: new Date(now - m.minutesAgo * 60000) })) }));
    CALLS.forEach((c, i) => {
        const at = new Date(c.at).getTime();
        const msgs = (c.transcript || []).map((m, k) => ({ from: m.role === 'user' ? 'client' : 'ai', text: m.text, at: new Date(at + k * 4000) }));
        msgs.unshift({ from: 'ai', text: `📞 ${T.callLog(Math.floor(c.duration / 60), c.duration % 60)}${c.summary ? ` — ${c.summary}` : ''}`, at: new Date(at) });
        convs.unshift({ id: `vcall${i}`, contactId: c.contactId && contacts.some(x => x.id === c.contactId) ? c.contactId : `call${i}`, channel: 'phone', unread: !LOCAL.read[`vcall${i}`], messages: msgs });
    });
    if (LIVE.messages?.length) {
        const msgs = LIVE.messages.map(m => ({ from: m.from === 'client' ? 'client' : 'ai', text: m.text, at: new Date(m.at) }));
        convs.unshift({ id: 'vlive', live: true, contactId: LIVE.contactId || 'live', channel: 'webchat', unread: LOCAL.read.vlive !== msgs.length, messages: msgs });
    }
    webLeads.forEach(l => convs.unshift({ id: `vw${l.id}`, contactId: `w${l.id}`, channel: 'webchat', unread: !LOCAL.read[`vw${l.id}`], messages: [{ from: 'client', text: [l.service, l.message].filter(Boolean).join(' — ') || T.webLead, at: l.createdAt?.toDate ? l.createdAt.toDate() : new Date() }] }));
    convs.forEach(c => (LOCAL.sent[c.id] || []).forEach(m => c.messages.push({ ...m, at: new Date(m.at) })));
    convs.sort((a, b) => b.messages[b.messages.length - 1].at - a.messages[a.messages.length - 1].at);
    DATA = { contacts, events: events.sort((a, b) => a.start - b.start), convs };
}

// ---------- shell ----------
const NAV = [['dashboard', 'space_dashboard'], ['crm', 'view_kanban'], ['calendar', 'calendar_month'], ['inbox', 'forum']];
const navLabel = (k) => (k === 'crm' ? cap(term('contacts')) : T[k]);
const unread = () => DATA.convs.filter(c => c.unread).length;
const siteUrl = () => (DEMO.slug ? `/d/${DEMO.slug}` : `/demo/?id=${DEMO.id}`) + (params.get('lang') ? `${DEMO.slug ? '?' : '&'}lang=${LANG}` : '');

function shell() {
    const name = DEMO.clinicName || 'Demo';
    const logo = /^https?:/.test(DEMO.logoUrl || '') ? `<img src="${esc(DEMO.logoUrl)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('b'),{textContent:'${esc(initials(name))}'}))">` : `<b>${esc(initials(name))}</b>`;
    const me = CFG.team[0] || { name: 'Admin' };
    $('#erp').innerHTML = `
    <div class="demo-banner">${mi('auto_awesome')}<span class="hide-sm">${esc(T.demoBanner)}</span><button id="reset">${esc(T.reset)}</button><a href="${siteUrl()}">${esc(T.back)} →</a></div>
    <div class="app">
        <aside class="side">
            <div class="brand"><div class="logo">${logo}</div><div><div class="brand-name">${esc(name)}</div><div class="brand-sub">${esc(T.workspace)}</div></div></div>
            ${NAV.map(([k, ic]) => `<button class="nav-item" data-nav="${k}">${mi(ic)}<span>${esc(navLabel(k))}</span>${k === 'inbox' ? '<span class="badge" data-unread></span>' : ''}</button>`).join('')}
            <div class="side-foot">
                <button class="agent-pill" data-agent style="border:0;color:inherit;cursor:pointer;text-align:left;font:inherit"><span class="pulse"></span><span><b>${esc(T.agentTitle(CFG.agentName))}</b><br><span style="opacity:.6">${esc(T.testAgent)}</span></span></button>
                <div class="row" style="gap:6px;"><button class="nav-item" data-lang="fr" style="justify-content:center;${LANG === 'fr' ? 'opacity:1;background:rgba(255,255,255,.1)' : ''}">FR</button><button class="nav-item" data-lang="en" style="justify-content:center;${LANG === 'en' ? 'opacity:1;background:rgba(255,255,255,.1)' : ''}">EN</button></div>
                <div class="me">${av(me.name)}<div class="ellipsis"><b>${esc(me.name)}</b><small>${esc(pick(me, 'role'))}</small></div></div>
            </div>
        </aside>
        <div class="main">
            <header class="top">
                <span class="mobile-brand">${logo}</span>
                <h1 id="title"></h1><span class="grow"></span>
                <label class="search">${mi('search')}<input id="search" placeholder="${esc(T.search)}" autocomplete="off"></label>
                ${CTA ? CTA.buttonHtml('top-cta') : ''}
                <button class="btn btn-primary" id="add">${mi('add')}<span class="btn-label">${esc(T.add)}</span></button>
            </header>
            <main class="content" id="view"></main>
        </div>
    </div>
    <nav class="tabs">${NAV.map(([k, ic]) => `<button data-nav="${k}">${mi(ic)}<span>${esc(navLabel(k))}</span>${k === 'inbox' ? '<span class="badge" data-unread></span>' : ''}</button>`).join('')}<button data-nav="more">${mi('menu')}<span>${esc(T.more)}</span></button></nav>`;

    $$('[data-nav]').forEach(b => b.onclick = () => (b.dataset.nav === 'more' ? moreSheet() : go(b.dataset.nav)));
    $$('[data-lang]').forEach(b => b.onclick = () => setLang(b.dataset.lang));
    $$('.side [data-agent]').forEach(b => b.onclick = () => AGENT?.open());
    $$('[data-qcta]').forEach(b => b.onclick = () => CTA?.open());
    $('#reset').onclick = () => { localStorage.removeItem(STORE_KEY); loadLocal(); buildData(WEB); toast(T.resetDone); go(VIEW); };
    $('#add').onclick = () => (VIEW === 'calendar' ? eventModal() : contactModal());
    $('#search').oninput = (e) => { SEARCH = e.target.value.trim().toLowerCase(); if (VIEW !== 'crm') { CRM_MODE = 'list'; go('crm'); $('#search').focus(); } else renderView(); };
}

function setLang(l) {
    const u = new URL(location.href); u.searchParams.set('lang', l); history.replaceState(null, '', u);
    LANG = l; T = TXT[l]; document.documentElement.lang = l; buildData(WEB); shell(); go(VIEW);
}

function moreSheet() {
    const s = overlay(`<div class="modal"><h3>${esc(DEMO.clinicName)}</h3>
        <button class="agent-pill" data-agent style="background:var(--side);color:#fff;border:0;cursor:pointer;font:inherit;text-align:left"><span class="pulse"></span><span><b>${esc(T.agentTitle(CFG.agentName))}</b> · ${esc(T.testAgent)}</span></button>
        <button class="btn" data-voice>${mi('mic')} ${esc(T.callAgent)}</button>
        <div class="row"><button class="btn" data-l="fr" style="flex:1">Français</button><button class="btn" data-l="en" style="flex:1">English</button></div>
        <a class="btn" href="${siteUrl()}">${mi('language')} ${esc(T.back)}</a>
        <button class="btn" data-reset>${mi('restart_alt')} ${esc(T.reset)}</button>
        <div class="acts"><button class="btn" data-x>${esc(T.close)}</button></div></div>`);
    $$('[data-l]', s).forEach(b => b.onclick = () => { s.close(); setLang(b.dataset.l); });
    $('[data-reset]', s).onclick = () => { s.close(); $('#reset').click(); };
    $('[data-agent]', s).onclick = () => { s.close(); AGENT?.open(); };
    $('[data-voice]', s).onclick = () => { s.close(); VOICE?.open(); };
}

function go(view) {
    VIEW = view;
    $$('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === view));
    const n = unread(); $$('[data-unread]').forEach(b => { b.textContent = n; b.style.display = n ? '' : 'none'; });
    $('#title').textContent = view === 'crm' ? cap(term('contacts')) : T[view];
    renderView();
    scrollTo({ top: 0 });
}
function renderView() {
    const v = $('#view');
    v.innerHTML = '';
    v.className = 'content fade-in'; void v.offsetWidth;
    ({ dashboard, crm, calendar, inbox })[VIEW](v);
}

// ---------- overlays ----------
function overlay(html) {
    const scrim = document.createElement('div'); scrim.className = 'scrim';
    const wrap = document.createElement('div'); wrap.innerHTML = html;
    const panel = wrap.firstElementChild;
    document.body.append(scrim, panel);
    const close = () => { scrim.remove(); panel.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    scrim.onclick = close;
    $$('[data-x]', panel).forEach(b => b.onclick = close);
    panel.close = close;
    return panel;
}
function toast(msg) { $('.toast')?.remove(); const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 2600); }

// ---------- dashboard ----------
function dashboard(v) {
    const now = Date.now(), today = startOfDay(now);
    const week = DATA.contacts.filter(c => now - c.createdAt < 7 * DAY).length;
    const lastWeek = DATA.contacts.filter(c => now - c.createdAt >= 7 * DAY && now - c.createdAt < 14 * DAY).length;
    const open = DATA.contacts.filter(c => c.stage !== 'won');
    const pipeValue = open.reduce((n, c) => n + (Number(c.value) || 0), 0);
    const weekEvents = DATA.events.filter(e => e.start >= today && e.start < today.getTime() + 7 * DAY);
    const firstReplies = DATA.convs.filter(c => c.messages.length > 1 && c.messages[0].from === 'client');
    const aiFirst = firstReplies.filter(c => c.messages[1].from === 'ai').length;
    const aiRate = firstReplies.length ? Math.round(aiFirst / firstReplies.length * 100) : 100;
    const aiMsgs = DATA.convs.reduce((n, c) => n + c.messages.filter(m => m.from === 'ai').length, 0);
    const aiBooked = DATA.convs.filter(c => c.messages.some(m => m.from === 'ai' && /\d{1,2}\s?(h|:|am|pm)|\b(lundi|mardi|mercredi|jeudi|vendredi|monday|tuesday|wednesday|thursday|friday|demain|tomorrow)\b/i.test(m.text))).length;
    const delta = week - lastWeek;
    const me = (CFG.team[0]?.name || '').split(' ')[0];

    const stageRows = CFG.stages.map(s => { const list = DATA.contacts.filter(c => c.stage === s.key); return { s, n: list.length, v: list.reduce((a, c) => a + (Number(c.value) || 0), 0) }; });
    const maxN = Math.max(1, ...stageRows.map(r => r.n));
    const srcCount = {}; DATA.contacts.forEach(c => { srcCount[c.source] = (srcCount[c.source] || 0) + 1; });
    const srcRows = Object.entries(srcCount).sort((a, b) => b[1] - a[1]);
    const maxS = Math.max(1, ...srcRows.map(r => r[1]));
    const upcoming = DATA.events.filter(e => e.end >= now).slice(0, 5);

    v.innerHTML = `
    <div class="hello"><div><div class="muted">${esc(cap(fmtDay(new Date())))}</div><h2>${esc(T.hello)}${me ? ` ${esc(me)}` : ''} 👋</h2></div></div>
    <div class="kpis">
        ${kpi('person_add', week, T.newLeads(term('contacts')), delta >= 0 ? `+${delta} ${T.vsLast}` : '')}
        ${kpi('payments', fmtMoney(pipeValue), T.pipeValue, `${open.length} ${term('contacts')}`)}
        ${kpi('event_available', weekEvents.length, T.thisWeek(term('appointments')), '')}
        ${kpi('bolt', `${aiRate}%`, T.aiRate, `${aiMsgs} ${T.agentReplies}`)}
    </div>
    <div class="dash">
        <div>
            <div class="card"><div class="card-h"><h3>${esc(pick(CFG.terms, 'pipeline') || T.pipeline)}</h3><button class="link" data-go="crm">${esc(T.seeAll)}</button></div>
                <div class="card-b bars">${stageRows.map(r => `<div class="bar-row"><span class="ellipsis"><span class="dot" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${stageColor(r.s.key)};margin-right:6px"></span>${esc(pick(r.s, 'label'))}</span><div class="bar"><i style="width:${r.n / maxN * 100}%;background:${stageColor(r.s.key)}"></i></div><b>${r.n} · ${esc(fmtMoney(r.v))}</b></div>`).join('')}</div></div>
            <div class="card"><div class="card-h"><h3>${esc(T.recent)}</h3><button class="link" data-go="inbox">${esc(T.seeAll)}</button></div>
                <div class="card-b">${DATA.convs.slice(0, 4).map(convRow).join('') || `<div class="empty">—</div>`}</div></div>
            <div class="card"><div class="card-h"><h3>${esc(T.bySource(term('contacts')))}</h3></div>
                <div class="card-b bars">${srcRows.map(([s, n]) => `<div class="bar-row"><span>${esc(T.sources[s] || s)}</span><div class="bar"><i style="width:${n / maxS * 100}%"></i></div><b>${n}</b></div>`).join('')}</div></div>
        </div>
        <div>
            <div class="card agent-card"><h3><span class="pulse"></span>${esc(T.agentTitle(CFG.agentName))}</h3><div style="opacity:.65;font-size:.82rem;margin-top:4px;position:relative;z-index:1">${esc(T.agentOn)}</div>
                <div class="row" style="position:relative;z-index:1;margin-top:14px;flex-wrap:wrap"><button class="btn" data-agent style="background:var(--primary);color:var(--on-primary);border:0">${mi('chat')} ${esc(T.testAgent)}</button><button class="btn" data-voice style="background:rgba(255,255,255,.12);color:#fff;border:0">${mi('mic')} ${esc(T.callAgent)}</button></div>
                <div class="agent-stats"><div><b>${aiMsgs}</b><small>${esc(T.agentReplies)}</small></div><div><b>${aiBooked}</b><small>${esc(T.agentBooked)}</small></div><div><b>&lt; 5 s</b><small>${esc(T.agentTime)}</small></div></div></div>
            <div class="card"><div class="card-h"><h3>${esc(T.upcoming(term('appointments')))}</h3><button class="link" data-go="calendar">${esc(T.seeAll)}</button></div>
                <div class="card-b">${upcoming.map(eventRow).join('') || `<div class="empty">${esc(T.noEvents)}</div>`}</div></div>
        </div>
    </div>`;
    $$('[data-go]', v).forEach(b => b.onclick = () => go(b.dataset.go));
    $$('[data-agent]', v).forEach(b => b.onclick = () => AGENT?.open());
    $$('[data-voice]', v).forEach(b => b.onclick = () => VOICE?.open());
    $$('[data-conv]', v).forEach(b => b.onclick = () => { OPEN_CONV = b.dataset.conv; go('inbox'); });
    $$('[data-event]', v).forEach(b => b.onclick = () => eventDetail(b.dataset.event));
}
const kpi = (ic, val, label, sub) => `<div class="card kpi"><div class="ic">${mi(ic)}</div><div class="v">${esc(val)}</div><div class="l">${esc(label)}</div>${sub ? `<div class="d">${esc(sub)}</div>` : ''}</div>`;
function convRow(c) {
    const ct = contactById(c.contactId) || { name: '?' };
    const last = c.messages[c.messages.length - 1];
    return `<div class="list-item conv-row" data-conv="${c.id}">${avWithCh(ct.name, c.channel)}<div class="ellipsis" style="flex:1"><div class="row"><b class="ellipsis">${esc(ct.name)}</b>${c.unread ? '<span class="badge" style="background:var(--info);min-width:8px;height:8px;padding:0"></span>' : ''}<small class="muted" style="margin-left:auto">${esc(ago(last.at))}</small></div><div class="muted ellipsis">${last.from === 'ai' ? `<span class="chip ai" style="padding:0 6px">${esc(T.aiBadge)}</span> ` : ''}${esc(last.text)}</div></div></div>`;
}
const avWithCh = (name, ch) => `<span class="av-wrap">${av(name)}<span class="ch" style="background:${CH[ch]?.color || '#999'}">${mi(CH[ch]?.icon || 'chat')}</span></span>`;
function eventRow(e) {
    const ct = contactById(e.contactId);
    const d = e.start;
    return `<div class="list-item" data-event="${e.id}"><div class="when"><b>${d.getDate()}</b><small>${esc(T.days[d.getDay()])}</small></div><div class="ellipsis" style="flex:1"><b class="ellipsis" style="display:block">${esc(e.title)}</b><span class="muted">${esc(fmtTime(d))} · ${esc(T.types[e.type] || e.type)}${ct ? ` · ${esc(ct.name)}` : ''}</span></div><span style="width:10px;height:10px;border-radius:50%;background:${TYPE_COLOR[e.type]}"></span></div>`;
}

// ---------- CRM ----------
function crm(v) {
    const list = DATA.contacts.filter(c => !SEARCH || [c.name, c.company, c.email, c.phone, c.service, c.city].join(' ').toLowerCase().includes(SEARCH));
    v.innerHTML = `
    <div class="toolbar"><div class="seg"><button data-mode="board" class="${CRM_MODE === 'board' ? 'on' : ''}">${mi('view_kanban')} ${esc(T.pipeline)}</button><button data-mode="list" class="${CRM_MODE === 'list' ? 'on' : ''}">${mi('list')} ${esc(T.list)}</button></div>
    <span class="muted">${list.length} ${esc(term('contacts'))} · ${esc(fmtMoney(list.filter(c => c.stage !== 'won').reduce((n, c) => n + (Number(c.value) || 0), 0)))}</span></div>
    <div id="crm-body"></div>`;
    $$('[data-mode]', v).forEach(b => b.onclick = () => { CRM_MODE = b.dataset.mode; renderView(); });
    const body = $('#crm-body', v);
    if (CRM_MODE === 'board') {
        body.innerHTML = `<div class="board">${CFG.stages.map(s => {
            const items = list.filter(c => c.stage === s.key);
            return `<section class="col" data-stage="${esc(s.key)}"><div class="col-h"><b><span class="dot" style="background:${stageColor(s.key)}"></span>${esc(pick(s, 'label'))}</b><small>${items.length} · ${esc(fmtMoney(items.reduce((n, c) => n + (Number(c.value) || 0), 0)))}</small></div>
                ${items.map(c => `<article class="deal" draggable="true" data-id="${esc(c.id)}"><div class="t ellipsis">${esc(c.name)}${c.live ? ` <span class="chip ai">${mi('bolt')}Live</span>` : ''}</div><div class="s ellipsis">${esc(c.service || c.company || c.city)}</div>
                <div class="f"><span class="val">${c.value ? esc(fmtMoney(c.value)) : ''}</span><span class="row" style="gap:6px"><small class="muted">${esc(ago(c.createdAt))}</small>${av(CFG.team[c.owner]?.name || '?', 'sm')}</span></div></article>`).join('')}
            </section>`;
        }).join('')}</div>`;
        $$('.deal', body).forEach(card => {
            card.onclick = () => contactDrawer(card.dataset.id);
            card.ondragstart = (e) => { e.dataTransfer.setData('text/plain', card.dataset.id); card.classList.add('dragging'); };
            card.ondragend = () => card.classList.remove('dragging');
        });
        $$('.col', body).forEach(col => {
            col.ondragover = (e) => { e.preventDefault(); col.classList.add('over'); };
            col.ondragleave = () => col.classList.remove('over');
            col.ondrop = (e) => { e.preventDefault(); col.classList.remove('over'); moveStage(e.dataTransfer.getData('text/plain'), col.dataset.stage); };
        });
    } else {
        const row = (c) => `<tr data-id="${esc(c.id)}"><td><div class="row">${av(c.name, 'sm')}<div class="ellipsis"><b>${esc(c.name)}</b><div class="muted" style="font-size:.78rem">${esc(c.company || c.email)}</div></div></div></td><td>${stagePill(c.stage)}</td><td>${esc(c.service)}</td><td><b>${c.value ? esc(fmtMoney(c.value)) : '—'}</b></td><td>${esc(T.sources[c.source] || c.source)}</td><td>${esc(CFG.team[c.owner]?.name || '')}</td><td class="muted">${esc(ago(c.createdAt))}</td></tr>`;
        body.innerHTML = `<div class="card table-wrap" style="overflow-x:auto"><table class="table"><thead><tr><th>${esc(T.name)}</th><th>${esc(T.stage)}</th><th>${esc(T.service)}</th><th>${esc(T.value)}</th><th>${esc(T.source)}</th><th>${esc(T.owner)}</th><th>${esc(T.created)}</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>
        <div class="mlist">${list.map(c => `<div class="item" data-id="${esc(c.id)}">${av(c.name)}<div class="ellipsis" style="flex:1"><b>${esc(c.name)}</b><div class="muted ellipsis" style="font-size:.8rem">${esc(c.service || c.email)}</div></div><div style="text-align:right">${stagePill(c.stage)}<div style="font-weight:800;font-size:.82rem;margin-top:4px">${c.value ? esc(fmtMoney(c.value)) : ''}</div></div></div>`).join('')}</div>`;
        $$('[data-id]', body).forEach(r => r.onclick = () => contactDrawer(r.dataset.id));
    }
}
const stagePill = (key) => { const c = stageColor(key); return `<span class="stage-pill" style="background:color-mix(in srgb, ${c} 14%, transparent);color:color-mix(in srgb, ${c} 75%, #000)">${esc(pick(stageOf(key), 'label'))}</span>`; };
function moveStage(id, stage) {
    const c = contactById(id); if (!c || c.stage === stage) return;
    c.stage = stage; LOCAL.stages[id] = stage;
    const added = LOCAL.contacts.find(x => x.id === id); if (added) added.stage = stage;
    saveLocal(); toast(T.moved(pick(stageOf(stage), 'label'))); renderView();
}

function contactDrawer(id) {
    const c = contactById(id); if (!c) return;
    const evs = DATA.events.filter(e => e.contactId === id);
    const conv = DATA.convs.find(x => x.contactId === id);
    const d = overlay(`<div class="drawer">
        <div class="drawer-h">${av(c.name, 'lg')}<div class="ellipsis" style="flex:1"><b style="font-size:1.1rem">${esc(c.name)}</b><div class="muted ellipsis">${esc([c.company, c.city].filter(Boolean).join(' · ') || T.sources[c.source])}</div></div><button class="btn btn-icon" data-x aria-label="${esc(T.close)}">${mi('close')}</button></div>
        <div class="drawer-b">
            <div class="row" style="flex-wrap:wrap">${c.phone ? `<a class="btn" href="tel:${esc(c.phone)}">${mi('call')} ${esc(T.call)}</a>` : ''}${conv ? `<button class="btn" data-open-conv="${conv.id}">${mi('forum')} ${esc(T.openConv)}</button>` : ''}</div>
            <div class="field"><label>${esc(T.stage)}</label><select class="input" id="d-stage">${CFG.stages.map(s => `<option value="${esc(s.key)}" ${s.key === c.stage ? 'selected' : ''}>${esc(pick(s, 'label'))}</option>`).join('')}</select></div>
            <div class="facts">
                <div><small>${esc(T.value)}</small><b>${c.value ? esc(fmtMoney(c.value)) : '—'}</b></div>
                <div><small>${esc(T.service)}</small><b>${esc(c.service || '—')}</b></div>
                <div><small>${esc(T.phone)}</small><b>${esc(c.phone || '—')}</b></div>
                <div><small>${esc(T.email)}</small><b>${esc(c.email || '—')}</b></div>
                <div><small>${esc(T.source)}</small><b>${esc(T.sources[c.source] || c.source)}</b></div>
                <div><small>${esc(T.owner)}</small><b>${esc(CFG.team[c.owner]?.name || '—')}</b></div>
            </div>
            ${c.tags?.length ? `<div class="row" style="flex-wrap:wrap">${c.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
            ${c.notes ? `<div class="field"><label>${esc(T.notes)}</label><div class="card" style="padding:12px;box-shadow:none">${esc(c.notes)}</div></div>` : ''}
            <div class="field"><label>${esc(T.activity)}</label><div class="timeline">
                ${evs.map(e => `<div class="tl">${mi('event')}<div><b>${esc(e.title)}</b><div class="muted">${esc(cap(fmtDay(e.start)))} · ${esc(fmtTime(e.start))}</div></div></div>`).join('')}
                ${conv ? `<div class="tl">${mi('forum')}<div><b>${esc(CH[conv.channel]?.name)}</b><div class="muted ellipsis" style="max-width:320px">${esc(conv.messages[conv.messages.length - 1].text)}</div></div></div>` : ''}
                <div class="tl">${mi('person_add')}<div><b>${esc(T.created)}</b><div class="muted">${esc(cap(fmtDay(c.createdAt)))} · ${esc(T.sources[c.source] || '')}</div></div></div>
            </div></div>
        </div></div>`);
    $('#d-stage', d).onchange = (e) => moveStage(id, e.target.value);
    $('[data-open-conv]', d)?.addEventListener('click', (e) => { OPEN_CONV = e.currentTarget.dataset.openConv; d.close(); go('inbox'); });
}

function contactModal() {
    const services = [...new Set(DATA.contacts.map(c => c.service).filter(Boolean))];
    const m = overlay(`<form class="modal"><h3>${esc(T.add)} · ${esc(term('contact'))}</h3>
        <div class="field"><label>${esc(T.name)} *</label><input class="input" name="name" autofocus></div>
        <div class="grid2"><div class="field"><label>${esc(T.phone)}</label><input class="input" name="phone" type="tel"></div><div class="field"><label>${esc(T.email)}</label><input class="input" name="email" type="email"></div></div>
        <div class="grid2"><div class="field"><label>${esc(T.service)}</label><select class="input" name="service"><option value="">—</option>${services.map(s => `<option>${esc(s)}</option>`).join('')}</select></div><div class="field"><label>${esc(T.value)} ($)</label><input class="input" name="value" type="number" min="0" inputmode="numeric"></div></div>
        <div class="field"><label>${esc(T.notes)}</label><textarea class="input" name="notes" rows="2"></textarea></div>
        <div class="acts"><button type="button" class="btn" data-x>${esc(T.cancel)}</button><button class="btn btn-primary">${esc(T.save)}</button></div></form>`);
    m.onsubmit = (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(m));
        if (!f.name.trim()) return toast(T.required);
        const c = { id: `n${Date.now()}`, name: f.name.trim(), company: '', email: f.email, phone: f.phone, city: '', source: 'phone', stage: CFG.stages[0].key, value: Number(f.value) || 0, service: f.service, tags: [], notes: f.notes, createdAt: new Date().toISOString(), owner: 0 };
        LOCAL.contacts.push(c); saveLocal(); buildData(WEB); m.close(); toast(T.added);
        if (VIEW !== 'crm') go('crm'); else renderView();
    };
}

// ---------- calendar ----------
const H0 = 7, H1 = 20, HPX = 52;
function calendar(v) {
    const today = startOfDay(Date.now());
    // Rolling week (yesterday + 6 days): always shows what is coming, whatever the weekday
    const monday = new Date(today); monday.setDate(today.getDate() - 1 + WEEK_OFFSET * 7);
    const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * DAY));
    const range = `${days[0].toLocaleDateString(LANG === 'fr' ? 'fr-CA' : 'en-CA', { day: 'numeric', month: 'short' })} – ${days[6].toLocaleDateString(LANG === 'fr' ? 'fr-CA' : 'en-CA', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    const now = new Date();
    const evIn = (d) => DATA.events.filter(e => startOfDay(e.start).getTime() === d.getTime());

    // Mobile agenda: today → +13 days
    const agendaDays = Array.from({ length: 14 }, (_, i) => new Date(today.getTime() + i * DAY)).map(d => ({ d, evs: evIn(d) })).filter(x => x.evs.length);

    v.innerHTML = `
    <div class="toolbar"><div class="seg cal-nav"><button data-w="-1" aria-label="${esc(T.prev)}">${mi('chevron_left')}</button><button data-w="0" class="${WEEK_OFFSET === 0 ? 'on' : ''}">${esc(T.today)}</button><button data-w="1" aria-label="${esc(T.next)}">${mi('chevron_right')}</button></div><b class="cal-nav">${esc(range)}</b>
        <span class="grow" style="flex:1"></span>${Object.entries(T.types).map(([k, l]) => `<span class="chip"><span style="width:8px;height:8px;border-radius:50%;background:${TYPE_COLOR[k]}"></span>${esc(l)}</span>`).join('')}</div>
    <div class="week">
        <div class="dh"></div>${days.map(d => `<div class="dh ${d.getTime() === today.getTime() ? 'today' : ''}">${esc(T.days[d.getDay()])}<b>${d.getDate()}</b></div>`).join('')}
        <div class="hours">${Array.from({ length: H1 - H0 }, (_, i) => `<div class="hl">${String(H0 + i).padStart(2, '0')}:00</div>`).join('')}</div>
        ${days.map(d => `<div class="day ${d.getTime() === today.getTime() ? 'today' : ''}" style="height:${(H1 - H0) * HPX}px">
            ${evIn(d).map(e => { const top = ((e.start.getHours() + e.start.getMinutes() / 60) - H0) * HPX; const h = Math.max(24, e.duration / 60 * HPX - 3); const c = TYPE_COLOR[e.type]; return `<div class="ev" data-event="${e.id}" style="top:${Math.max(0, top)}px;height:${h}px;background:color-mix(in srgb, ${c} 13%, white);border-color:${c};color:color-mix(in srgb, ${c} 70%, black)"><b>${esc(e.title)}</b>${esc(fmtTime(e.start))}</div>`; }).join('')}
            ${d.getTime() === today.getTime() && now.getHours() >= H0 && now.getHours() < H1 ? `<div class="now-line" style="top:${(now.getHours() + now.getMinutes() / 60 - H0) * HPX}px"></div>` : ''}
        </div>`).join('')}
    </div>
    <div class="agenda">${agendaDays.map(({ d, evs }) => `<div class="agenda-day ${d.getTime() === today.getTime() ? 'today' : ''}"><h4>${d.getTime() === today.getTime() ? esc(T.today) : d.getTime() === today.getTime() + DAY ? esc(T.tomorrow) : esc(cap(fmtDay(d)))}</h4>
        ${evs.map(e => { const ct = contactById(e.contactId); return `<div class="item" data-event="${e.id}" style="border-left-color:${TYPE_COLOR[e.type]}"><span class="time">${esc(fmtTime(e.start))}</span><div class="ellipsis" style="flex:1"><b class="ellipsis" style="display:block">${esc(e.title)}</b><span class="muted">${esc(T.types[e.type])}${ct ? ` · ${esc(ct.name)}` : ''}</span></div>${av(CFG.team[e.owner]?.name || '?', 'sm')}</div>`; }).join('')}</div>`).join('') || `<div class="empty">${esc(T.noEvents)}</div>`}</div>`;
    $$('[data-w]', v).forEach(b => b.onclick = () => { const w = Number(b.dataset.w); WEEK_OFFSET = w === 0 ? 0 : WEEK_OFFSET + w; renderView(); });
    $$('[data-event]', v).forEach(b => b.onclick = () => eventDetail(b.dataset.event));
    // Scroll the week grid near 8 am is implicit (grid starts at 7)
}

function eventDetail(id) {
    const e = DATA.events.find(x => x.id === id); if (!e) return;
    const ct = contactById(e.contactId);
    const m = overlay(`<div class="modal"><div class="row"><span class="chip" style="background:color-mix(in srgb, ${TYPE_COLOR[e.type]} 14%, white);color:${TYPE_COLOR[e.type]}">${esc(T.types[e.type])}</span></div>
        <h3>${esc(e.title)}</h3>
        <div class="facts"><div><small>${esc(T.date)}</small><b>${esc(cap(fmtDay(e.start)))}</b></div><div><small>${esc(T.time)}</small><b>${esc(fmtTime(e.start))} – ${esc(fmtTime(e.end))}</b></div>
        <div><small>${esc(T.contact)}</small><b>${esc(ct?.name || '—')}</b></div><div><small>${esc(T.owner)}</small><b>${esc(CFG.team[e.owner]?.name || '—')}</b></div></div>
        <div class="acts">${ct ? `<button class="btn" data-ct>${mi('person')} ${esc(ct.name)}</button>` : ''}<button class="btn btn-primary" data-x>${esc(T.close)}</button></div></div>`);
    $('[data-ct]', m)?.addEventListener('click', () => { m.close(); contactDrawer(ct.id); });
}

function eventModal() {
    const d = new Date(Date.now() + DAY);
    const m = overlay(`<form class="modal"><h3>${esc(T.add)} · ${esc(term('appointment'))}</h3>
        <div class="field"><label>${esc(T.title)} *</label><input class="input" name="title" autofocus></div>
        <div class="grid2"><div class="field"><label>${esc(T.date)}</label><input class="input" type="date" name="date" value="${d.toISOString().slice(0, 10)}"></div><div class="field"><label>${esc(T.time)}</label><input class="input" type="time" name="time" value="10:00" step="900"></div></div>
        <div class="grid2"><div class="field"><label>${esc(T.duration)}</label><input class="input" type="number" name="duration" value="60" min="15" step="15"></div><div class="field"><label>${esc(T.contact)}</label><select class="input" name="contact"><option value="">${esc(T.none)}</option>${DATA.contacts.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div></div>
        <div class="field"><label>Type</label><select class="input" name="type">${Object.entries(T.types).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
        <div class="acts"><button type="button" class="btn" data-x>${esc(T.cancel)}</button><button class="btn btn-primary">${esc(T.save)}</button></div></form>`);
    m.onsubmit = (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(m));
        if (!f.title.trim()) return toast(T.required);
        const start = new Date(`${f.date}T${f.time || '10:00'}`);
        LOCAL.events.push({ id: `ne${Date.now()}`, title: f.title.trim(), contactId: f.contact, start: start.toISOString(), duration: Number(f.duration) || 60, type: f.type, owner: 0 });
        saveLocal(); buildData(WEB); m.close(); toast(T.added);
        const today = startOfDay(Date.now()); const monday = new Date(today); monday.setDate(today.getDate() - 1);
        WEEK_OFFSET = Math.floor((startOfDay(start) - monday) / (7 * DAY));
        if (VIEW !== 'calendar') go('calendar'); else renderView();
    };
}

// ---------- inbox ----------
function inbox(v) {
    const c = OPEN_CONV ? DATA.convs.find(x => x.id === OPEN_CONV) : (matchMedia('(min-width: 961px)').matches ? DATA.convs[0] : null);
    if (c && c.unread) { c.unread = false; LOCAL.read[c.id] = c.live ? c.messages.length : true; saveLocal(); const n = unread(); $$('[data-unread]').forEach(b => { b.textContent = n; b.style.display = n ? '' : 'none'; }); }
    const ct = c ? contactById(c.contactId) || { name: '?' } : null;
    v.innerHTML = `<div class="card inbox ${OPEN_CONV ? 'open' : ''}">
        <div class="convs">${DATA.convs.map(x => { const p = contactById(x.contactId) || { name: '?' }; const last = x.messages[x.messages.length - 1]; return `<div class="conv ${x.id === c?.id ? 'on' : ''} ${x.unread ? 'unread' : ''}" data-c="${x.id}">${avWithCh(p.name, x.channel)}<div class="ellipsis" style="flex:1"><div class="row"><span class="who ellipsis">${esc(p.name)}</span><span class="ago">${esc(ago(last.at))}</span></div><div class="pv ellipsis">${last.from === 'ai' ? `${esc(T.aiBadge)} · ` : last.from === 'team' ? `${esc(T.you)} : ` : ''}${esc(last.text)}</div></div></div>`; }).join('')}</div>
        <div class="thread">${c ? `
            <div class="thread-h"><button class="btn btn-icon back-btn" data-back aria-label="←">${mi('arrow_back')}</button>${avWithCh(ct.name, c.channel)}<div class="ellipsis" style="flex:1"><b>${esc(ct.name)}</b><div class="muted" style="font-size:.78rem">${esc(CH[c.channel]?.name)} · ${esc(pick(stageOf(ct.stage), 'label'))}</div></div><button class="btn" data-ct>${mi('person')}<span class="btn-label">${esc(term('contact'))}</span></button></div>
            <div class="msgs" id="msgs">${c.messages.map(msgHtml).join('')}</div>
            <form class="composer"><input class="input" name="t" placeholder="${esc(T.reply)}" autocomplete="off"><button class="btn btn-primary" aria-label="${esc(T.send)}">${mi('send')}</button></form>`
            : `<div class="empty" style="margin:auto">${mi('forum')}<br>${esc(T.noMsg)}</div>`}</div>
    </div>`;
    $$('[data-c]', v).forEach(b => b.onclick = () => { OPEN_CONV = b.dataset.c; renderView(); });
    $('[data-back]', v)?.addEventListener('click', () => { OPEN_CONV = null; renderView(); });
    $('[data-ct]', v)?.addEventListener('click', () => contactDrawer(ct.id));
    const msgs = $('#msgs', v); if (msgs) msgs.scrollTop = msgs.scrollHeight;
    const form = $('.composer', v);
    if (form) form.onsubmit = (e) => {
        e.preventDefault();
        const text = form.t.value.trim(); if (!text) return;
        const m = { from: 'team', text, at: new Date().toISOString() };
        (LOCAL.sent[c.id] ||= []).push(m); saveLocal();
        c.messages.push({ ...m, at: new Date() });
        msgs.insertAdjacentHTML('beforeend', msgHtml(c.messages[c.messages.length - 1]));
        msgs.scrollTop = msgs.scrollHeight; form.t.value = '';
    };
}
const msgHtml = (m) => `<div class="msg ${m.from}">${esc(m.text)}<div class="meta">${m.from === 'ai' ? `${mi('auto_awesome')} ${esc(CFG.agentName)} · ` : m.from === 'team' ? `${esc(T.you)} · ` : ''}${esc(fmtTime(m.at))}</div></div>`;

// ---------- load ----------
let WEB = [];
function notFound() {
    $('#erp').innerHTML = `<div class="empty" style="min-height:100vh;display:grid;place-items:center"><div><h2>${esc(T.notFound)}</h2><p>${esc(T.notFoundText)}</p></div></div>`;
    hideLoader();
}
function hideLoader() { const l = $('#erp-loader'); if (l) { l.style.opacity = '0'; setTimeout(() => l.remove(), 400); } }

async function load() {
    let id = params.get('id');
    const slug = (location.pathname.match(/^\/d\/([a-z0-9-]+)/i) || [])[1];
    try {
        if (!id && slug) {
            const snap = await getDocs(query(collection(db, 'demos'), where('slug', '==', slug.toLowerCase()), limit(1)));
            if (!snap.empty) id = snap.docs[0].id;
        }
        if (!id) return notFound();
        const snap = await getDoc(doc(db, 'demos', id));
        if (!snap.exists()) return notFound();
        DEMO = { ...snap.data(), id: snap.id };
    } catch (e) { console.error('ERP demo load failed:', e); return notFound(); }

    const urlLang = params.get('lang');
    // English unless the business is clearly francophone (or ?lang=…)
    // Order: ?lang= in the address (the site's ERP button sets it), the language chosen for the ERP demo in the ERP
    // editor (erpLang), English for Spanish sites, else the site's language
    LANG = ['fr', 'en'].includes(urlLang) ? urlLang : ['fr', 'en'].includes(DEMO.erpLang) ? DEMO.erpLang : (DEMO.lang2 === 'es' || DEMO.lang2 === 'ko') ? 'en' : demoLang(DEMO);
    T = TXT[LANG]; document.documentElement.lang = LANG;
    CFG = DEMO.erp?.contacts?.length ? { ...DEMO.erp } : defaultConfig(DEMO);
    CFG.events ||= []; CFG.conversations ||= []; CFG.terms ||= {};
    if (!CFG.events.length && !DEMO.erp?.events?.length) CFG.events = defaultConfig(DEMO).events;

    const design = (Number(params.get('design')) === 2 && DEMO.altDesign) ? DEMO.altDesign : DEMO;
    applyBrand(design);
    document.title = `${DEMO.clinicName || 'ERP'} · ERP`;
    if (/^https?:/.test(DEMO.logoUrl || '')) $('#erp-favicon').href = DEMO.logoUrl;

    STORE_KEY = `qdemo-erp-${DEMO.id}`;
    loadLocal();
    try {
        const s = await getDocs(query(collection(db, 'demos', DEMO.id, 'mockup_appointments'), orderBy('createdAt', 'desc'), limit(20)));
        WEB = s.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (_) { WEB = []; }
    buildData(WEB);
    // Quasar call-to-action for the prospect (top bar button + invitation)
    CTA = mountQuasarCta({ demo: DEMO, getLang: () => LANG, page: 'erp' });
    shell();
    const refresh = () => { loadLocal(); buildData(WEB); const n = unread(); $$('[data-unread]').forEach(b => { b.textContent = n; b.style.display = n ? '' : 'none'; }); if (!document.querySelector('.drawer, .modal')) renderView(); };
    AGENT = mountAgent({ demo: DEMO, lang: LANG, launcher: false, onChange: refresh });
    VOICE = mountVoice({ demo: DEMO, lang: LANG, fab: false, onChange: refresh });
    // The website demo (other tab) writes the same browser storage: update live
    addEventListener('storage', (e) => { if (e.key && e.key.startsWith('qdemo-')) refresh(); });
    const start = (location.hash || '').replace('#', '');
    go(['dashboard', 'crm', 'calendar', 'inbox'].includes(start) ? start : 'dashboard');
    hideLoader();
}

load();
