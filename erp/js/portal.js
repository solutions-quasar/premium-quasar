import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getFirestore, collection, query, where, getDocs, doc, getDoc, onSnapshot, orderBy, limit, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { erpAlert } from './services/uiService.js';

const firebaseConfig = {
    apiKey: "AIzaSyB84uWdhZK08M6PNpL0PtB9sfa26EfmjCQ",
    authDomain: "quasar-erp-b26d5.firebaseapp.com",
    projectId: "quasar-erp-b26d5",
    storageBucket: "quasar-erp-b26d5.firebasestorage.app",
    messagingSenderId: "317018641428",
    appId: "1:317018641428:web:abcc068eec07827c140301"
};

// INITIALIZE INDEPENDENT APP FOR PORTAL
// This prevents sharing the same 'localStorage' key with ERP Admin
const portalApp = initializeApp(firebaseConfig, "portal_app");
const db = getFirestore(portalApp);
const auth = getAuth(portalApp);

const apiBase = window.location.hostname.includes('localhost') ? 'http://localhost:5000' : '';

// 1. STATE
let currentProjectId = null;
let projectData = null;

// 2. AUTH OBSERVER
onAuthStateChanged(auth, async (user) => {
    console.log("[Portal] Auth State Changed:", user ? user.email : "No User");

    if (user) {
        // Logged in
        try {
            const token = await user.getIdToken(true); // Force fresh token with claims
            const res = await fetch(`${apiBase}/api/public/portal/session`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json();

            if (data.success) {
                currentProjectId = data.projectId;
                projectData = data.projectData;
                showDashboard();
            } else {
                // If it's not a valid portal session, we log out ONLY the portal app
                console.warn("[Portal] Invalid session detected, logging out portal instance.", data.error);
                signOut(auth);
                showLoginOrSetup();
            }
        } catch (e) {
            console.error("[Portal] Session Error:", e);
            signOut(auth);
            showLoginOrSetup();
        }
    } else {
        // Logged out
        showLoginOrSetup();
    }
});

const showLoginOrSetup = async () => {
    // Signed out: a clean address. A screen asked for (link from an email or a notification) is kept
    // for after sign-in.
    if (location.hash.length > 1) {
        try { sessionStorage.setItem('portal_after_login', location.hash); } catch (_) { }
        history.replaceState(null, '', location.pathname + location.search);
    }
    const urlParams = new URLSearchParams(window.location.search);
    const inviteToken = urlParams.get('invite');

    if (inviteToken) {
        await verifyInvitation(inviteToken);
    } else {
        showLogin();
    }
};

const verifyInvitation = async (token) => {
    try {
        const res = await fetch(`${apiBase}/api/public/portal/verify-invite/${token}`);
        const data = await res.json();

        if (data.success) {
            showSetup(data.email, data.projectName, token);
        } else {
            await erpAlert(data.error || "Invalid invitation");
            showLogin();
        }
    } catch (e) {
        console.error(e);
        showLogin();
    }
};

const showLogin = () => {
    const loginView = document.getElementById('portal-login');
    const setupView = document.getElementById('portal-setup');
    const appView = document.getElementById('portal-app');
    const rememberCheckbox = document.getElementById('remember-email');
    const emailInput = document.getElementById('login-email');

    loginView.style.display = 'flex';
    setupView.style.display = 'none';
    appView.style.display = 'none';
    document.body.style.alignItems = 'center';

    // Auto-fill email if remembered
    const savedEmail = localStorage.getItem('portal_remembered_email');
    if (savedEmail && emailInput) {
        emailInput.value = savedEmail;
        if (rememberCheckbox) rememberCheckbox.checked = true;
    }

    // 3. LOGIN LOGIC
    document.getElementById('login-form').onsubmit = async (e) => {
        e.preventDefault();
        const email = emailInput.value;
        const pass = document.getElementById('login-pass').value;
        const btnText = document.getElementById('btn-text');
        const loader = document.getElementById('btn-loader');
        const errorEl = document.getElementById('login-error');

        // Handle Remember Email
        if (rememberCheckbox && rememberCheckbox.checked) {
            localStorage.setItem('portal_remembered_email', email);
        } else {
            localStorage.removeItem('portal_remembered_email');
        }

        btnText.style.display = 'none';
        loader.style.display = 'inline-block';
        errorEl.style.display = 'none';

        try {
            // Explicitly set persistence for the portal
            await setPersistence(auth, browserLocalPersistence);
            await signInWithEmailAndPassword(auth, email, pass);
        } catch (err) {
            console.error(err);
            errorEl.innerText = "Invalid email or password.";
            errorEl.style.display = 'block';
            btnText.style.display = 'inline-block';
            loader.style.display = 'none';
        }
    };
};

// --- PASSWORD VISIBILITY TOGGLE ---
window.togglePasswordVisibility = (inputId, btn) => {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    const icon = btn.querySelector('.material-icons');
    if (icon) {
        icon.textContent = isPass ? 'visibility_off' : 'visibility';
    }
};

// --- PASSWORD STRENGTH EVALUATION ---
function evaluatePasswordStrength(val) {
    if (!val || val.length === 0) return { score: 0, label: '', color: '' };
    let score = 0;
    if (val.length >= 6) score++;
    if (val.length >= 8) score++;
    if (/[a-z]/.test(val) && /[A-Z]/.test(val)) score++;
    if (/\d/.test(val) || /[^A-Za-z0-9]/.test(val)) score++;
    if (val.length >= 10 && /\d/.test(val) && /[^A-Za-z0-9]/.test(val)) score = Math.max(score, 4);

    const levels = [
        { label: 'Très faible', color: '#ef4444' },
        { label: 'Faible', color: '#ef4444' },
        { label: 'Moyen', color: '#f97316' },
        { label: 'Bon', color: '#dfa53a' },
        { label: 'Robuste', color: '#22c55e' }
    ];

    const idx = Math.min(4, Math.max(1, score));
    return {
        score: idx,
        label: levels[idx].label,
        color: levels[idx].color
    };
}

let passwordListenersAttached = false;
function setupPasswordStrengthListeners() {
    if (passwordListenersAttached) return;
    passwordListenersAttached = true;

    const passInput = document.getElementById('setup-pass');
    const confirmInput = document.getElementById('setup-pass-confirm');
    const meterWrap = document.getElementById('setup-pass-strength');
    const labelEl = document.getElementById('setup-pass-strength-label');
    const matchHint = document.getElementById('setup-pass-match-hint');

    if (!passInput) return;

    passInput.addEventListener('input', () => {
        const val = passInput.value;
        if (!val) {
            if (meterWrap) meterWrap.style.display = 'none';
        } else {
            if (meterWrap) meterWrap.style.display = 'flex';
            const { score, label, color } = evaluatePasswordStrength(val);
            if (labelEl) {
                labelEl.textContent = label;
                labelEl.style.color = color;
            }
            for (let i = 1; i <= 4; i++) {
                const bar = document.getElementById(`str-bar-${i}`);
                if (bar) {
                    bar.style.background = i <= score ? color : 'rgba(255, 255, 255, 0.08)';
                }
            }
        }
        checkPasswordMatch();
    });

    if (confirmInput) {
        confirmInput.addEventListener('input', checkPasswordMatch);
    }

    function checkPasswordMatch() {
        if (!confirmInput || !matchHint) return;
        const p1 = passInput.value;
        const p2 = confirmInput.value;
        if (!p2) {
            matchHint.style.display = 'none';
            return;
        }
        matchHint.style.display = 'block';
        if (p1 === p2) {
            matchHint.innerHTML = '<span class="material-icons" style="font-size:14px; vertical-align:middle; margin-right:4px;">check_circle</span> Mots de passe identiques';
            matchHint.style.color = '#22c55e';
        } else {
            matchHint.innerHTML = '<span class="material-icons" style="font-size:14px; vertical-align:middle; margin-right:4px;">cancel</span> Les mots de passe ne correspondent pas';
            matchHint.style.color = '#ef4444';
        }
    }
}

const showSetup = (email, projectName, token) => {
    document.getElementById('portal-login').style.display = 'none';
    document.getElementById('portal-setup').style.display = 'flex';
    document.getElementById('portal-app').style.display = 'none';
    document.body.style.alignItems = 'center';

    document.getElementById('setup-email').value = email;
    document.getElementById('setup-welcome').innerHTML = `Welcome <strong>${projectName}</strong>! Setup your password to access your AI workforce.`;

    setupPasswordStrengthListeners();

    document.getElementById('setup-form').onsubmit = async (e) => {
        e.preventDefault();
        const pass = document.getElementById('setup-pass').value;
        const confirm = document.getElementById('setup-pass-confirm').value;

        if (pass !== confirm) {
            await erpAlert("Passwords do not match.");
            return;
        }
        if (pass.length < 6) {
            await erpAlert("Password must be at least 6 characters.");
            return;
        }

        const btn = e.target.querySelector('button');
        btn.disabled = true;
        btn.innerText = "Securing Account...";

        try {
            const setupRes = await fetch(`${apiBase}/api/public/portal/setup-account`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, password: pass })
            });
            const setupData = await setupRes.json();

            if (setupData.success) {
                // Remove ?invite=... from URL so page doesn't get stuck in setup mode
                window.history.replaceState({}, document.title, window.location.pathname);

                // Explicitly hide setup view
                document.getElementById('portal-setup').style.display = 'none';

                // Auto Login
                await setPersistence(auth, browserLocalPersistence);
                const cred = await signInWithEmailAndPassword(auth, email, pass);
                await cred.user.getIdToken(true); // Force token refresh with latest claims
                // Auth observer will handle calling showDashboard()
            } else {
                throw new Error(setupData.error);
            }
        } catch (err) {
            await erpAlert(err.message);
            btn.disabled = false;
            btn.innerText = "Secure Account & Enter";
        }
    };
};

// 4. DASHBOARD LOGIC
const showDashboard = async () => {
    document.getElementById('portal-login').style.display = 'none';
    document.getElementById('portal-setup').style.display = 'none';
    document.getElementById('portal-app').style.display = 'flex';
    document.body.style.alignItems = 'flex-start';

    document.getElementById('project-name').innerText = projectData.name;

    loadAgents();
    refreshUnreadBadge();
    // Back from Google after connecting Gmail: the Connect screen; back from Stripe: Subscription.
    // Otherwise the address decides (#messages, #connect, #subscription, #messages/<conversation>).
    const qs = new URLSearchParams(window.location.search);
    if (qs.has('gmail')) history.replaceState(null, '', '#connect');
    else if (qs.has('billing')) history.replaceState(null, '', '#subscription');
    else if (qs.has('google') && location.hash.length <= 1) history.replaceState(null, '', `${location.search}#agenda`);
    // Back to the screen asked for before sign-in, if any
    try {
        const wanted = sessionStorage.getItem('portal_after_login');
        sessionStorage.removeItem('portal_after_login');
        if (wanted && location.hash.length <= 1) history.replaceState(null, '', wanted);
    } catch (_) { }
    applyRoute();
    startNotifications();
    savePortalLang();
    clearInterval(badgeTimer);
    badgeTimer = setInterval(refreshUnreadBadge, 60000);
};

// Messages: the client Messaging Platform inbox (same module as the ERP, client mode: no channel settings)
let messagesMounted = false;
const mountMessages = async () => {
    const el = document.getElementById('tab-messages');
    if (!el || !currentProjectId) return;
    try {
        const { renderProjectMessaging } = await import('./modules/mp_inbox.js?v=20261118a');
        inbox = renderProjectMessaging(el, {
            projectId: currentProjectId,
            apiBase,
            getToken: () => auth.currentUser.getIdToken(),
            agents: [],
            isStaff: false,
            // The client can start a WhatsApp conversation with an approved template
            canCompose: true,
            initialConvId: pendingConv,
            // Keep the open conversation in the address (refresh and links land on it)
            onConversation: (id) => {
                viewingConv = id;
                // Opening a conversation marks it read: update the count right after
                if (id) setTimeout(refreshUnreadBadge, 900);
                // Each conversation opened = one step in the browser history (Back returns to the previous one, then the list)
                const r = id ? `messages/${encodeURIComponent(id)}` : 'messages';
                if (decodeURIComponent(location.hash.slice(1)) === decodeURIComponent(r)) return;
                if (id) history.pushState({ portalConv: id }, '', `#${r}`);
                else if (history.state?.portalConv) history.back(); // closed from the screen: same as Back
                else history.replaceState(null, '', `#${r}`);
                lastRoute = location.hash;
            },
            // Real-time: new messages and "AI is typing" show up instantly
            realtime: { db, fs: { onSnapshot, collection, doc, query, orderBy, limit } }
        });
        messagesMounted = true;
        pendingConv = null;
    } catch (e) {
        console.error('[Portal] Messages load error:', e);
        el.innerHTML = '<div class="portal-card" style="text-align:center;">Impossible de charger les messages.</div>';
    }
};

// Unread conversations: one number for all channels, shown on "Messages", in the tab title and on the tab icon.
// Refreshed right away on a new message or when a conversation is read, and every minute as a safety net.
const portalLang = () => { try { return (localStorage.getItem('erp_lang') || 'en') === 'fr' ? 'fr' : 'en'; } catch (_) { return 'en'; } };
const FAVICON_URL = '/erp/favicon.svg';
let faviconImg = null;
function setTabIcon(n) {
    const link = document.querySelector('link[rel="icon"]');
    if (!link) return;
    if (!n) { link.type = 'image/svg+xml'; link.href = FAVICON_URL; return; }
    const draw = () => {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const ctx = c.getContext('2d');
        ctx.drawImage(faviconImg, 0, 0, 64, 64);
        // Gold dot with the count, top right (like Gmail or Slack)
        const label = n > 9 ? '9+' : String(n);
        ctx.beginPath();
        ctx.arc(44, 20, 20, 0, Math.PI * 2);
        ctx.fillStyle = '#dfa53a';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0b0c10';
        ctx.stroke();
        ctx.fillStyle = '#000';
        ctx.font = `bold ${label.length > 1 ? 22 : 28}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 44, 22);
        link.type = 'image/png';
        link.href = c.toDataURL('image/png');
    };
    if (faviconImg?.complete) return draw();
    faviconImg = new Image();
    faviconImg.onload = draw;
    faviconImg.src = FAVICON_URL;
}
let badgeRefreshing = null;
const refreshUnreadBadge = async () => {
    const badge = document.getElementById('nav-msg-badge');
    if (!badge || !auth.currentUser || !currentProjectId) return;
    if (badgeRefreshing) return badgeRefreshing; // one request at a time
    badgeRefreshing = (async () => {
        try {
            const token = await auth.currentUser.getIdToken();
            const res = await fetch(`${apiBase}/api/mp/projects/${currentProjectId}/conversations`, { headers: { Authorization: `Bearer ${token}` } });
            const data = await res.json();
            // One count for all channels (archived conversations excluded)
            const n = (data.conversations || []).filter(c => c.unread && !c.archived).length;
            badge.textContent = n > 99 ? '99+' : n;
            badge.style.display = n ? '' : 'none';
            const fr = portalLang() === 'fr';
            document.title = n ? `(${n}) Messages · Quasar` : (fr ? 'Quasar · Portail client' : 'Quasar · Client portal');
            setTabIcon(n);
            document.getElementById('menu-fab')?.classList.toggle('has-unread', n > 0);
        } catch (_) { /* badge is optional */ }
        finally { badgeRefreshing = null; }
    })();
    return badgeRefreshing;
};
let badgeTimer = null;

// Notifications: live event feed (pop-up + bell), new-message pop-ups, browser notifications
let notifyStarted = false;
const startNotifications = async () => {
    if (notifyStarted || !currentProjectId) return;
    notifyStarted = true;
    try {
        const { initPortalNotify } = await import('./modules/portal_notify.js?v=20261112c');
        initPortalNotify({
            db, fs: { onSnapshot, collection, query, orderBy, limit, getDocs, updateDoc, doc },
            projectId: currentProjectId, apiBase, getToken: () => auth.currentUser.getIdToken(),
            go: (route) => { location.hash = route; },
            isViewing: (id) => currentTab === 'messages' && viewingConv === id && !document.hidden,
            onMessage: () => refreshUnreadBadge(),
            onChange: () => refreshUnreadBadge(),
            onEvent: refreshAfterEvent
        });
    } catch (e) {
        notifyStarted = false;
        console.warn('[Portal] Notifications unavailable:', e);
    }
};
// An event changed something: refresh the screens that show it, without reloading the page
function refreshAfterEvent(e) {
    loadAgents();
    if (/^channel_/.test(e.type) && connectMounted) mountConnect();
    if (/^(subscription|payment)/.test(e.type) && currentTab === 'subscription') mountBilling();
}
// Language of the client's emails and notifications = the one the portal shows
const savePortalLang = async () => {
    try {
        const lang = (localStorage.getItem('erp_lang') || 'en') === 'fr' ? 'fr' : 'en';
        await fetch(`${apiBase}/api/mp/projects/${currentProjectId}/portal/prefs`, {
            method: 'POST', headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ lang })
        });
    } catch (_) { /* optional */ }
};

// Subscription tab: plan, usage, add-ons, invoices (Stripe)
const mountBilling = async () => {
    const el = document.getElementById('billing-root');
    if (!el || !currentProjectId) return;
    try {
        const { renderProjectBilling } = await import('./modules/billing_ui.js?v=20261112t');
        renderProjectBilling(el, { projectId: currentProjectId, apiBase, getToken: () => auth.currentUser.getIdToken(), isStaff: false });
    } catch (e) {
        console.error('[Portal] Billing load error:', e);
    }
};

// Connect tab: messaging channels the client links itself (Facebook/Instagram, WhatsApp, Gmail)
let connectMounted = false;
const mountConnect = async () => {
    const el = document.getElementById('mp-connect');
    if (!el || !currentProjectId) return;
    connectMounted = true;
    try {
        const { renderChannelConnect } = await import('./modules/mp_connect.js?v=20261114a');
        renderChannelConnect(el, {
            projectId: currentProjectId, apiBase, getToken: () => auth.currentUser.getIdToken(),
            // WhatsApp templates: the inbox module holds the template manager
            onTemplates: async (ch) => {
                if (!inbox) await mountMessages();
                inbox?.openTemplates(ch);
            }
        });
    } catch (e) {
        connectMounted = false;
        console.error('[Portal] Connect load error:', e);
    }
};

// Phone screen: number, alerts, recent calls (booking hours are on the Calendar screen)
let phoneMounted = false;
const mountPhone = async () => {
    const el = document.getElementById('voice-root');
    if (!el || !currentProjectId) return;
    phoneMounted = true;
    try {
        const { renderVoice } = await import('./modules/voice_ui.js?v=20261113b');
        renderVoice(el, { projectId: currentProjectId, apiBase, getToken: () => auth.currentUser.getIdToken(), isStaff: false, booking: false, onAgenda: () => window.switchTab('agenda') });
    } catch (e) { phoneMounted = false; console.error('[Portal] Phone load error:', e); }
};

// Calendar screen: Google Calendar read live (nothing stored), booking hours, reminders
let agenda = null;
const mountAgenda = async () => {
    const el = document.getElementById('agenda-root');
    if (!el || !currentProjectId) return;
    if (agenda) return agenda.refresh(); // fresh events each time the screen opens
    try {
        const { renderAgenda } = await import('./modules/agenda_ui.js?v=20261113');
        const { renderReminders } = await import('./modules/reminders_ui.js?v=20261112');
        agenda = renderAgenda(el, {
            projectId: currentProjectId, apiBase, getToken: () => auth.currentUser.getIdToken(),
            renderReminders: (box) => renderReminders(box, { projectId: currentProjectId, apiBase, getToken: () => auth.currentUser.getIdToken(), isStaff: false })
        });
    } catch (e) { agenda = null; console.error('[Portal] Calendar load error:', e); }
};

// Side menu: floating burger toggles it; closes on navigation, overlay tap or Escape
window.togglePortalMenu = (open) => {
    const isOpen = typeof open === 'boolean' ? open : !document.body.classList.contains('menu-open');
    document.body.classList.toggle('menu-open', isOpen);
    const fab = document.getElementById('menu-fab');
    fab?.setAttribute('aria-expanded', String(isOpen));
    const icon = fab?.querySelector('.material-icons');
    if (icon) icon.textContent = isOpen ? 'close' : 'menu';
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.togglePortalMenu(false); });

// ---------- Navigation: each screen has its own address, so refresh, Back/Forward and links work ----------
const ROUTE_TO_TAB = { dashboard: 'dashboard', messages: 'messages', agenda: 'agenda', calendar: 'agenda', phone: 'phone', connect: 'integrations', integrations: 'integrations', subscription: 'subscription' };
const TAB_TO_ROUTE = { dashboard: 'dashboard', messages: 'messages', agenda: 'agenda', phone: 'phone', integrations: 'connect', subscription: 'subscription' };
let currentTab = 'dashboard';
let inbox = null;        // inbox controller (open a conversation)
let pendingConv = null;  // conversation to open once the inbox is loaded
let viewingConv = null;  // conversation open in the inbox
function parseRoute() {
    const [r, ...rest] = decodeURIComponent(location.hash.slice(1)).split('/');
    return { tab: ROUTE_TO_TAB[r] || 'dashboard', conv: rest.join('/') || null };
}
let lastRoute = null;
function applyRoute() {
    lastRoute = location.hash;
    const { tab, conv } = parseRoute();
    if (tab === 'messages') {
        if (conv) { if (inbox) inbox.open(conv); else pendingConv = conv; }
        else { pendingConv = null; inbox?.close(); } // Back to #messages: the list, no conversation open
    }
    showTab(tab);
}
// Back / Forward / typed address: show what the address says (once per change)
const onNav = () => { if (currentProjectId && location.hash !== lastRoute) applyRoute(); };
window.addEventListener('hashchange', onNav);
window.addEventListener('popstate', onNav);

// Menu buttons: change the address; the router shows the screen
window.switchTab = (tab) => {
    const r = TAB_TO_ROUTE[tab] || 'dashboard';
    if (location.hash.slice(1) === r) showTab(tab);
    else location.hash = r;
};

function showTab(tab) {
    // Each screen opens at its top (the page itself scrolls on phones)
    if (tab !== currentTab) window.scrollTo(0, 0);
    currentTab = tab;
    window.togglePortalMenu(false);
    document.getElementById('tab-dashboard').style.display = tab === 'dashboard' ? 'block' : 'none';
    document.getElementById('tab-integrations').style.display = tab === 'integrations' ? 'block' : 'none';
    const msg = document.getElementById('tab-messages');
    if (msg) msg.style.display = tab === 'messages' ? 'block' : 'none';
    if (tab === 'messages' && !messagesMounted) mountMessages();
    if (tab === 'integrations' && !connectMounted) mountConnect();
    const subTab = document.getElementById('tab-subscription');
    if (subTab) subTab.style.display = tab === 'subscription' ? 'block' : 'none';
    if (tab === 'subscription') mountBilling();
    for (const t of ['agenda', 'phone']) { const el = document.getElementById(`tab-${t}`); if (el) el.style.display = tab === t ? 'block' : 'none'; }
    if (tab === 'agenda') mountAgenda();
    if (tab === 'phone' && !phoneMounted) mountPhone();

    // Update Nav UI
    document.querySelectorAll('.nav-link').forEach(el => {
        const isTarget = el.getAttribute('onclick')?.includes(tab);
        el.classList.toggle('active', !!isTarget);
    });
};

// Home: assistant status, this month, recent activity, channels, to-do, subscription (modules/portal_home.js)
const loadAgents = async () => {
    const home = document.getElementById('tab-dashboard');
    if (!home) return;
    let agents = [];
    try {
        const snap = await getDocs(query(collection(db, 'ai_agents'), where('projectId', '==', currentProjectId)));
        agents = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) { console.warn('[Portal] Agents load error:', e); }
    try {
        const { renderPortalHome } = await import('./modules/portal_home.js?v=20261113');
        renderPortalHome(home, {
            projectId: currentProjectId, project: projectData, agents, apiBase,
            getToken: () => auth.currentUser.getIdToken(),
            go: (tab) => window.switchTab(tab)
        });
    } catch (e) { console.error('[Portal] Home load error:', e); }
};

// 5. GOOGLE INTEGRATION
window.connectGoogle = async () => {
    try {
        const res = await fetch(`${apiBase}/api/integrations/google/auth-url?projectId=${currentProjectId}`);
        const data = await res.json();
        if (data.url) {
            window.location.href = data.url;
        }
    } catch (e) {
        await erpAlert("Failed to start Google connection.");
    }
};

window.logout = () => {
    // Leaving on purpose: no screen to come back to
    try { sessionStorage.removeItem('portal_after_login'); } catch (_) { }
    history.replaceState(null, '', location.pathname);
    signOut(auth).then(() => window.location.reload());
};

