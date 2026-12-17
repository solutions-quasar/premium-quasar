/**
 * Client portal notifications:
 *  - live feed of the project's events (ai_projects/{id}/portal_events): pop-up + bell history + onEvent hook
 *    so the page refreshes the affected screens without a reload
 *  - pop-up when a customer writes while you are elsewhere in the portal
 *  - browser notifications (service worker /portal-sw.js + Web Push), switchable from the bell panel
 * Falls back to polling every minute when the Firestore live connection is blocked (ad blockers).
 */
const isEn = () => { try { return (localStorage.getItem('erp_lang') || 'en') !== 'fr'; } catch (_) { return true; } };
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = (iso) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (m < 1) return L('à l\'instant', 'just now');
    if (m < 60) return L(`il y a ${m} min`, `${m} min ago`);
    const h = Math.round(m / 60);
    if (h < 24) return L(`il y a ${h} h`, `${h} h ago`);
    return new Date(iso).toLocaleDateString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short' });
};
const LEVEL = { success: ['#3ecf8e', 'check_circle'], info: ['#5b8def', 'info'], warning: ['#f5a524', 'warning'], error: ['#ef4444', 'error'] };
const TYPE_ICON = {
    channel_connected: 'link', channel_disconnected: 'link_off', channel_error: 'sync_problem', channel_restored: 'sync',
    subscription_started: 'workspace_premium', subscription_stopped: 'pause_circle', payment_failed: 'credit_card_off',
    voice_message: 'voicemail', appointment_booked: 'event_available', message: 'chat',
    template_status: 'description', whatsapp_account: 'gpp_maybe', whatsapp_quality: 'speed'
};

const STYLES = `
#pn-toasts { position:fixed; top:16px; right:16px; z-index:3000; display:flex; flex-direction:column; gap:10px; width:min(360px, calc(100vw - 32px)); pointer-events:none; }
.pn-toast { pointer-events:auto; display:flex; gap:12px; align-items:flex-start; background:#14161b; border:1px solid var(--border, #2d3139); border-left:4px solid var(--c); border-radius:14px; padding:12px 14px; box-shadow:0 12px 32px rgba(0,0,0,.45); animation:pnIn .25s ease-out; }
.pn-toast .material-icons { color:var(--c); font-size:1.35rem; }
.pn-toast b { display:block; font-size:.92rem; }
.pn-toast p { margin:3px 0 0; font-size:.82rem; color:var(--text-dim, #94a3b8); line-height:1.4; }
.pn-toast .pn-act { margin-top:8px; display:inline-block; font-size:.8rem; font-weight:700; color:var(--gold, #dfa53a); cursor:pointer; }
.pn-toast .pn-x { background:none; border:0; color:var(--text-dim, #94a3b8); cursor:pointer; padding:0; margin-left:auto; }
@keyframes pnIn { from { opacity:0; transform:translateY(-8px); } to { opacity:1; transform:none; } }
#pn-bell { position:fixed; top:14px; right:16px; z-index:1250; width:44px; height:44px; border-radius:50%; background:#14161b; border:1px solid var(--border, #2d3139); color:var(--text-main, #fff); display:flex; align-items:center; justify-content:center; cursor:pointer; box-shadow:0 6px 18px rgba(0,0,0,.35); }
#pn-bell:hover { border-color:var(--gold, #dfa53a); }
/* Notifications count: quieter than the unread-messages count (gold), so the two are not confused */
#pn-bell .pn-count { position:absolute; top:-3px; right:-3px; min-width:16px; height:16px; padding:0 4px; border-radius:8px; background:#3a3f4a; color:#fff; border:1px solid #14161b; font-size:.62rem; font-weight:700; display:flex; align-items:center; justify-content:center; }
#pn-panel { position:fixed; top:66px; right:16px; z-index:1260; width:min(380px, calc(100vw - 32px)); max-height:min(560px, calc(100vh - 90px)); display:flex; flex-direction:column; background:#14161b; border:1px solid var(--border, #2d3139); border-radius:16px; box-shadow:0 18px 44px rgba(0,0,0,.55); overflow:hidden; }
#pn-panel header { display:flex; align-items:center; gap:8px; padding:12px 14px; border-bottom:1px solid var(--border, #2d3139); font-weight:700; }
#pn-panel header a { margin-left:auto; font-size:.78rem; font-weight:600; color:var(--gold, #dfa53a); cursor:pointer; }
#pn-list { overflow-y:auto; flex:1; }
.pn-item { display:flex; gap:10px; padding:11px 14px; border-bottom:1px solid var(--border, #2d3139); cursor:pointer; }
.pn-item:hover { background:rgba(255,255,255,.03); }
.pn-item.unread { background:rgba(223,165,58,.06); }
.pn-item .material-icons { font-size:1.2rem; color:var(--c); margin-top:1px; }
.pn-item b { display:block; font-size:.86rem; }
.pn-item p { margin:2px 0 0; font-size:.78rem; color:var(--text-dim, #94a3b8); line-height:1.35; }
.pn-item small { color:var(--text-dim, #94a3b8); font-size:.7rem; }
#pn-panel footer { padding:11px 14px; border-top:1px solid var(--border, #2d3139); display:flex; align-items:center; gap:10px; font-size:.8rem; }
#pn-panel footer label { display:flex; align-items:center; gap:10px; cursor:pointer; flex:1; }
.pn-switch { position:relative; width:36px; height:20px; flex-shrink:0; }
.pn-switch input { opacity:0; width:0; height:0; }
.pn-switch span { position:absolute; inset:0; background:#2d3139; border-radius:20px; transition:.2s; }
.pn-switch span::before { content:''; position:absolute; width:14px; height:14px; left:3px; top:3px; background:#fff; border-radius:50%; transition:.2s; }
.pn-switch input:checked + span { background:var(--gold, #dfa53a); }
.pn-switch input:checked + span::before { transform:translateX(16px); }
/* Out of the page content: next to the menu button (phones, tablets), in the sidebar corner (desktop) */
@media (max-width: 1023px) {
  #pn-bell { top:auto; right:auto; bottom:calc(18px + env(safe-area-inset-bottom, 0px)); left:72px; }
  #pn-panel { top:auto; right:auto; bottom:calc(74px + env(safe-area-inset-bottom, 0px)); left:12px; max-height:min(560px, calc(100vh - 110px)); }
  #pn-toasts { top:12px; right:12px; }
}
@media (min-width: 1024px) {
  #pn-bell { top:16px; right:auto; left:190px; width:40px; height:40px; box-shadow:none; }
  #pn-panel { top:14px; right:auto; left:256px; }
  .portal-drawer .drawer-head { padding-right:54px; }
}
`;

/**
 * @param {{ db, fs: { onSnapshot, collection, query, orderBy, limit, getDocs, updateDoc, doc },
 *   projectId, apiBase, getToken, onEvent?: (e) => void, go: (route: string) => void, isViewing?: (convId) => boolean }} o
 */
export function initPortalNotify(o) {
    if (!document.getElementById('pn-styles')) {
        const st = document.createElement('style'); st.id = 'pn-styles'; st.textContent = STYLES; document.head.appendChild(st);
    }
    document.getElementById('pn-toasts')?.remove(); document.getElementById('pn-bell')?.remove(); document.getElementById('pn-panel')?.remove();
    const toasts = Object.assign(document.createElement('div'), { id: 'pn-toasts' });
    const bell = Object.assign(document.createElement('button'), { id: 'pn-bell', type: 'button', title: L('Notifications', 'Notifications') });
    bell.innerHTML = '<span class="material-icons">notifications</span>';
    document.body.append(toasts, bell);

    const { db, fs, projectId } = o;
    let events = []; // newest first
    const seen = new Set();
    let primed = false;

    // ---------- Pop-ups ----------
    function toast({ level = 'info', icon, title, body = '', action, onAction, ttl = 8000 }) {
        const [c, defIcon] = LEVEL[level] || LEVEL.info;
        const el = document.createElement('div');
        el.className = 'pn-toast'; el.style.setProperty('--c', c);
        el.innerHTML = `<span class="material-icons">${icon || defIcon}</span>
            <div style="flex:1; min-width:0;"><b>${esc(title)}</b>${body ? `<p>${esc(body)}</p>` : ''}${action ? `<span class="pn-act">${esc(action)} →</span>` : ''}</div>
            <button class="pn-x" title="${L('Fermer', 'Close')}"><span class="material-icons" style="font-size:1.1rem; color:inherit;">close</span></button>`;
        const close = () => el.remove();
        el.querySelector('.pn-x').addEventListener('click', close);
        el.querySelector('.pn-act')?.addEventListener('click', () => { close(); onAction?.(); });
        toasts.prepend(el);
        while (toasts.children.length > 4) toasts.lastChild.remove();
        setTimeout(close, ttl);
    }

    const lang = () => (isEn() ? 'en' : 'fr');
    const textOf = (e) => ({ title: e.title?.[lang()] || e.title?.fr || '', body: e.body?.[lang()] || e.body?.fr || '' });

    // ---------- Bell ----------
    const unreadCount = () => events.filter(e => !e.read).length;
    function renderBell() {
        const n = unreadCount();
        bell.innerHTML = `<span class="material-icons">notifications</span>${n ? `<span class="pn-count">${n > 9 ? '9+' : n}</span>` : ''}`;
        const panel = document.getElementById('pn-panel');
        if (panel) renderPanel(panel);
    }
    function renderPanel(panel) {
        const pushOn = localStorage.getItem('pn_push') === 'on' && Notification?.permission === 'granted';
        panel.innerHTML = `
            <header><span class="material-icons" style="color:var(--gold, #dfa53a);">notifications</span>${L('Notifications', 'Notifications')}${unreadCount() ? `<a id="pn-readall">${L('Tout marquer comme lu', 'Mark all as read')}</a>` : ''}</header>
            <div id="pn-list">${events.length ? events.map(e => { const t = textOf(e); const [c] = LEVEL[e.level] || LEVEL.info; return `
                <div class="pn-item ${e.read ? '' : 'unread'}" data-id="${esc(e.id)}" style="--c:${c};">
                    <span class="material-icons">${TYPE_ICON[e.type] || 'notifications'}</span>
                    <div style="flex:1; min-width:0;"><b>${esc(t.title)}</b>${t.body ? `<p>${esc(t.body)}</p>` : ''}<small>${ago(e.createdAt)}</small></div>
                </div>`; }).join('') : `<div style="padding:24px 14px; text-align:center; color:var(--text-dim, #94a3b8); font-size:.85rem;">${L('Aucune notification pour l\'instant.', 'No notifications yet.')}</div>`}</div>
            ${'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window ? `
            <footer><label><span class="pn-switch"><input type="checkbox" id="pn-push" ${pushOn ? 'checked' : ''}><span></span></span>
                <span>${L('Notifications du navigateur (même portail fermé)', 'Browser notifications (even with the portal closed)')}</span></label></footer>` : ''}`;
        panel.querySelector('#pn-readall')?.addEventListener('click', markAllRead);
        panel.querySelectorAll('.pn-item').forEach(it => it.addEventListener('click', () => {
            const e = events.find(x => x.id === it.dataset.id);
            if (!e) return;
            markRead([e]);
            closePanel();
            o.go(e.tab || 'dashboard');
        }));
        panel.querySelector('#pn-push')?.addEventListener('change', (ev) => setPush(ev.target.checked, ev.target));
    }
    function closePanel() { document.getElementById('pn-panel')?.remove(); }
    bell.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (document.getElementById('pn-panel')) return closePanel();
        toasts.innerHTML = ''; // the panel lists them anyway
        const panel = Object.assign(document.createElement('div'), { id: 'pn-panel' });
        panel.addEventListener('click', e => e.stopPropagation());
        document.body.appendChild(panel);
        renderPanel(panel);
    });
    document.addEventListener('click', closePanel);

    async function markRead(list) {
        const todo = list.filter(e => !e.read);
        todo.forEach(e => { e.read = true; });
        renderBell();
        await Promise.all(todo.map(e => fs.updateDoc(fs.doc(db, 'ai_projects', projectId, 'portal_events', e.id), { read: true }).catch(() => { })));
    }
    const markAllRead = () => markRead(events);

    // ---------- Event feed ----------
    function ingest(docs) {
        const fresh = [];
        events = docs.map(d => ({ id: d.id, ...d.data() }));
        for (const e of events) {
            if (!seen.has(e.id)) { seen.add(e.id); if (primed) fresh.push(e); }
        }
        primed = true;
        renderBell();
        for (const e of fresh.reverse()) {
            const t = textOf(e);
            toast({ level: e.level, icon: TYPE_ICON[e.type], title: t.title, body: t.body, action: L('Voir', 'View'), onAction: () => { markRead([e]); o.go(e.tab || 'dashboard'); } });
            o.onEvent?.(e);
        }
    }
    const feedQuery = fs.query(fs.collection(db, 'ai_projects', projectId, 'portal_events'), fs.orderBy('createdAt', 'desc'), fs.limit(30));
    let pollTimer = null;
    const startPolling = () => {
        if (pollTimer) return;
        const tick = () => fs.getDocs(feedQuery).then(s => ingest(s.docs)).catch(() => { });
        tick(); pollTimer = setInterval(tick, 60000);
    };
    try {
        fs.onSnapshot(feedQuery, (s) => ingest(s.docs), () => startPolling());
    } catch (_) { startPolling(); }

    // ---------- New customer messages ----------
    const lastSeen = new Map();
    let convPrimed = false;
    try {
        const convQuery = fs.query(fs.collection(db, 'ai_projects', projectId, 'mp_conversations'), fs.orderBy('lastMessageAt', 'desc'), fs.limit(10));
        fs.onSnapshot(convQuery, (snap) => {
            for (const d of snap.docs) {
                const c = d.data();
                const prev = lastSeen.get(d.id);
                lastSeen.set(d.id, c.lastMessageAt);
                if (!convPrimed || prev === c.lastMessageAt || c.lastAuthor !== 'user' || c.archived) continue;
                o.onMessage?.(d.id, c);
                if (o.isViewing?.(d.id)) continue;
                toast({
                    level: 'info', icon: 'chat', title: L(`Nouveau message · ${c.contactName || c.contactId}`, `New message · ${c.contactName || c.contactId}`),
                    body: String(c.lastMessage || '').slice(0, 140), action: L('Ouvrir', 'Open'), onAction: () => o.go(`messages/${d.id}`)
                });
            }
            // Any change (new message, conversation read): refresh the unread count
            if (convPrimed) o.onChange?.();
            convPrimed = true;
        }, () => { });
    } catch (_) { /* the inbox badge still refreshes every minute */ }

    // ---------- Browser notifications (Web Push) ----------
    const b64ToBytes = (b64) => { const pad = '='.repeat((4 - b64.length % 4) % 4); const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map(ch => ch.charCodeAt(0))); };
    const api = async (path, method = 'GET', body) => {
        const res = await fetch(`${o.apiBase}/api/mp${path}`, { method, headers: { Authorization: `Bearer ${await o.getToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || d.success === false) throw new Error(d.error || `HTTP ${res.status}`);
        return d;
    };
    async function setPush(on, input) {
        try {
            const reg = await navigator.serviceWorker.register('/portal-sw.js');
            if (on) {
                const perm = await Notification.requestPermission();
                if (perm !== 'granted') throw new Error(L('Notifications refusées dans le navigateur. Autorisez-les dans les réglages du site.', 'Notifications are blocked in the browser. Allow them in the site settings.'));
                const { publicKey } = await api('/push-key');
                if (!publicKey) throw new Error(L('Notifications indisponibles pour le moment.', 'Notifications are not available right now.'));
                const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
                await api(`/projects/${encodeURIComponent(projectId)}/push`, 'POST', { subscription: sub.toJSON() });
                localStorage.setItem('pn_push', 'on');
                toast({ level: 'success', icon: 'notifications_active', title: L('Notifications activées', 'Notifications on'), body: L('Vous serez averti des nouveaux messages même quand le portail est fermé.', 'You will be told about new messages even when the portal is closed.') });
            } else {
                const sub = await reg.pushManager.getSubscription();
                if (sub) { await api(`/projects/${encodeURIComponent(projectId)}/push`, 'DELETE', { endpoint: sub.endpoint }).catch(() => { }); await sub.unsubscribe(); }
                localStorage.setItem('pn_push', 'off');
            }
        } catch (e) {
            if (input) input.checked = !on;
            toast({ level: 'error', title: L('Notifications du navigateur', 'Browser notifications'), body: e.message });
        }
    }
    // Keep an existing subscription registered (e.g. after the browser renewed it)
    if (localStorage.getItem('pn_push') === 'on' && 'serviceWorker' in navigator && Notification?.permission === 'granted') {
        navigator.serviceWorker.register('/portal-sw.js').then(reg => reg.pushManager.getSubscription()).then(sub => sub && api(`/projects/${encodeURIComponent(projectId)}/push`, 'POST', { subscription: sub.toJSON() })).catch(() => { });
    }

    return { toast };
}
