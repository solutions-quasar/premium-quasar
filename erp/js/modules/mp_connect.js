/**
 * Messaging Platform — self-service channel connection (client portal "Connect" tab).
 * Facebook Login for Business (Pages + Instagram), WhatsApp Embedded Signup, Gmail OAuth.
 * Talks to /api/mp/projects/:projectId/connect/* (see erp/backend/messaging-platform/connect.js).
 */

import { tip, bindTips } from './mp_help.js';

const isEn = () => { try { return (localStorage.getItem('erp_lang') || 'en') !== 'fr'; } catch (_) { return true; } };
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TYPES = {
    facebook: { label: 'Messenger', icon: 'chat', color: '#0084ff' },
    instagram: { label: 'Instagram', icon: 'photo_camera', color: '#e1306c' },
    whatsapp: { label: 'WhatsApp', icon: 'forum', color: '#25d366' },
    email: { get label() { return L('Courriel', 'Email'); }, icon: 'mail', color: '#ea4335' },
    sms: { label: 'SMS', icon: 'sms', color: '#dfa53a' }
};
const SUPPORT_EMAIL = 'info@solutionsquasar.ca';

const STYLES = `
.mpc { display:flex; flex-direction:column; gap:14px; }
/* The portal shrinks cards while pressed: not this one (it holds buttons) */
.portal-card:has(.mpc):active { transform:none; }
.mpc-head { display:flex; align-items:flex-start; gap:12px; }
.mpc-title { font-weight:700; font-size:1.05rem; }
.mpc-dim { color:var(--text-dim, var(--text-muted, #94a3b8)); font-size:.8rem; line-height:1.45; }
.mpc-tiles { display:grid; grid-template-columns:repeat(auto-fill, minmax(230px, 1fr)); gap:10px; }
.mpc-tile { display:flex; flex-direction:column; gap:10px; padding:14px; border-radius:12px; background:rgba(0,0,0,.2); border:1px solid var(--border, #2d3139); }
.mpc-tile-top { display:flex; align-items:flex-start; gap:10px; flex:1; }
.mpc-tile > .mpc-btn { margin-top:auto; width:100%; height:40px; box-sizing:border-box; white-space:nowrap; overflow:hidden; }
.mpc-ico { width:38px; height:38px; border-radius:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.mpc-btn { border:0; border-radius:9px; padding:9px 12px; font-weight:700; font-size:.82rem; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; }
.mpc-btn:disabled { opacity:.45; cursor:not-allowed; }
.mpc-btn.ghost { background:transparent; color:inherit; border:1px solid var(--border, #2d3139); }
.mpc-list { display:flex; flex-direction:column; border:1px solid var(--border, #2d3139); border-radius:12px; overflow:hidden; }
.mpc-row { display:flex; align-items:center; gap:10px 12px; padding:10px 14px; border-top:1px solid var(--border, #2d3139); flex-wrap:wrap; }
.mpc-row:first-child { border-top:0; }
.mpc-row-main { display:flex; align-items:center; gap:12px; flex:1 1 220px; min-width:0; }
.mpc-row-side { display:flex; align-items:center; gap:8px; flex-wrap:wrap; justify-content:flex-end; margin-left:auto; }
.mpc-ai { display:flex; align-items:center; gap:6px; font-size:.75rem; }
.mpc-switch { position:relative; width:36px; height:20px; flex-shrink:0; display:inline-block; }
.mpc-switch input { opacity:0; width:0; height:0; }
.mpc-switch span { position:absolute; inset:0; background:#444; border-radius:20px; cursor:pointer; transition:.2s; }
.mpc-switch span::before { content:''; position:absolute; width:14px; height:14px; left:3px; top:3px; background:#fff; border-radius:50%; transition:.2s; }
.mpc-switch input:checked + span { background:#3ecf8e; }
.mpc-switch input:checked + span::before { transform:translateX(16px); }
.mpc-switch input:disabled + span { opacity:.4; cursor:not-allowed; }
.mpc-chip.off { color:var(--text-dim, #94a3b8); border:1px solid var(--border, #2d3139); }
@media (max-width: 600px) { .mpc-row-side { width:100%; justify-content:space-between; margin-left:0; } }
.mpc-chip { font-size:.7rem; padding:2px 8px; border-radius:20px; white-space:nowrap; }
.mpc-chip.ok { color:#3ecf8e; background:#3ecf8e14; border:1px solid #3ecf8e55; }
.mpc-chip.warn { color:#f5a524; background:#f5a52414; border:1px solid #f5a52455; }
.mpc-note { padding:10px 12px; border-radius:10px; font-size:.82rem; display:flex; gap:8px; align-items:flex-start; }
.mpc-note.ok { background:#3ecf8e14; border:1px solid #3ecf8e55; }
.mpc-note.err { background:#ef444414; border:1px solid #ef444455; }
.mpc-note.info { background:rgba(223,165,58,.08); border:1px solid rgba(223,165,58,.3); }
.mpc-progress { padding:14px 16px; border-radius:12px; background:rgba(37,211,102,.06); border:1px solid rgba(37,211,102,.35); }
.mpc-progress .hd { display:flex; align-items:center; gap:10px; font-weight:700; font-size:.92rem; margin-bottom:10px; }
.mpc-progress .hd small { display:block; font-weight:500; color:var(--text-dim, #94a3b8); font-size:.76rem; margin-top:2px; }
.mpc-spin { width:22px; height:22px; border-radius:50%; border:3px solid rgba(37,211,102,.25); border-top-color:#25d366; animation:mpcSpin .8s linear infinite; flex-shrink:0; }
@keyframes mpcSpin { to { transform:rotate(360deg); } }
.mpc-steps { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:7px; }
.mpc-steps li { display:flex; align-items:center; gap:9px; font-size:.83rem; color:var(--text-dim, #94a3b8); }
.mpc-steps li .material-icons { font-size:1.05rem; }
.mpc-steps li.done { color:var(--text-main, #fff); }
.mpc-steps li.done .material-icons { color:#25d366; }
.mpc-steps li.now { color:var(--text-main, #fff); font-weight:600; }
.mpc-steps li.now .mpc-dot { width:10px; height:10px; margin:0 4px; border-radius:50%; background:#25d366; animation:mpcPulse 1s ease-in-out infinite; }
.mpc-steps li.fail { color:#ef4444; }
@keyframes mpcPulse { 0%,100% { opacity:.3; transform:scale(.8); } 50% { opacity:1; transform:scale(1.15); } }
.mpc-modal { position:fixed; inset:0; z-index:10000; background:rgba(0,0,0,.8); display:flex; align-items:center; justify-content:center; padding:20px; }
.mpc-wa-steps { margin:12px 0 0; padding:0; list-style:none; counter-reset:wa; display:flex; flex-direction:column; gap:10px; }
.mpc-wa-steps li { counter-increment:wa; display:flex; gap:10px; font-size:.86rem; line-height:1.45; }
.mpc-wa-steps li::before { content:counter(wa); flex-shrink:0; width:24px; height:24px; border-radius:50%; background:rgba(37,211,102,.15); color:#25d366; font-weight:800; font-size:.8rem; display:flex; align-items:center; justify-content:center; }
.mpc-wa-key { margin-top:14px; padding:12px 14px; border-radius:12px; background:rgba(24,119,242,.1); border:1px solid rgba(24,119,242,.45); font-size:.86rem; line-height:1.45; }
.mpc-wa-key .fake-btn { display:inline-block; margin-top:8px; padding:7px 14px; border-radius:6px; background:#1877f2; color:#fff; font-weight:700; font-size:.82rem; }
.mpc-modal > div { width:min(520px, 100%); max-height:90vh; overflow-y:auto; background:var(--bg-card, #121418); border:1px solid rgba(223,165,58,.4); border-radius:14px; padding:18px; }
.mpc-check { display:flex; align-items:center; gap:10px; padding:9px 0; border-top:1px solid var(--border, #2d3139); cursor:pointer; }
`;

// Facebook JS SDK, loaded once; FB.login must then run directly in the click handler (popup blockers).
let fbPromise = null;
function loadFacebookSdk(appId, version) {
    if (window.FB) return Promise.resolve(window.FB);
    if (fbPromise) return fbPromise;
    fbPromise = new Promise((resolve, reject) => {
        window.fbAsyncInit = () => {
            window.FB.init({ appId, autoLogAppEvents: false, xfbml: false, version });
            resolve(window.FB);
        };
        const s = document.createElement('script');
        s.src = 'https://connect.facebook.net/en_US/sdk.js';
        s.async = true; s.defer = true; s.crossOrigin = 'anonymous';
        s.onerror = () => { fbPromise = null; reject(new Error('Facebook SDK')); };
        document.head.appendChild(s);
    });
    return fbPromise;
}

/**
 * @param {HTMLElement} container
 * @param {{ projectId: string, apiBase: string, getToken: () => Promise<string> }} opts
 */
export function renderChannelConnect(container, opts) {
    const state = { config: null, channels: [], fb: null, confirmDelete: null };

    const api = async (path, { method = 'GET', body } = {}) => {
        const token = await opts.getToken();
        const res = await fetch(`${opts.apiBase}/api/mp/projects/${opts.projectId}/connect${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
            body: body ? JSON.stringify(body) : undefined
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    };

    const notice = (type, html) => {
        const el = container.querySelector('#mpc-notice');
        if (!el) return;
        el.innerHTML = html ? `<div class="mpc-note ${type}"><span class="material-icons" style="font-size:1.1rem;">${type === 'ok' ? 'check_circle' : type === 'err' ? 'error' : 'info'}</span><div>${html}</div></div>` : '';
    };

    // Step-by-step progress of the WhatsApp connection (Meta window, then our server talking to Meta)
    const WA_STEPS = () => [
        L('Fenêtre Meta : terminez l\x27inscription', 'Meta window: finish the signup'),
        L('Réception des informations de Meta', 'Receiving the details from Meta'),
        L('Sécurisation de l\x27accès à votre compte WhatsApp', 'Securing access to your WhatsApp account'),
        L('Branchement des messages sur votre portail', 'Routing your messages to your portal'),
        L('Activation du numéro chez Meta', 'Activating the number at Meta')
    ];
    const waProgress = (current, { failed = false, sub = '' } = {}) => {
        const el = container.querySelector('#mpc-notice');
        if (!el) return;
        const steps = WA_STEPS();
        el.innerHTML = `<div class="mpc-progress" role="status" aria-live="polite">
            <div class="hd">${failed ? '<span class="material-icons" style="color:#ef4444;">error</span>' : '<span class="mpc-spin"></span>'}
                <div>${failed ? L('La connexion WhatsApp n\x27a pas abouti', 'The WhatsApp connection did not finish') : L('Connexion de WhatsApp en cours…', 'Connecting WhatsApp…')}
                <small>${sub || L('Cela prend quelques secondes : Meta prépare votre numéro. Ne fermez pas cette page.', 'This takes a few seconds: Meta is preparing your number. Keep this page open.')}</small></div></div>
            <ul class="mpc-steps">${steps.map((t, i) => {
                const cls = i < current ? 'done' : i === current ? (failed ? 'fail' : 'now') : '';
                const icon = i < current ? '<span class="material-icons">check_circle</span>' : i === current ? (failed ? '<span class="material-icons">cancel</span>' : '<span class="mpc-dot"></span>') : '<span class="material-icons">radio_button_unchecked</span>';
                return `<li class="${cls}">${icon}${esc(t)}</li>`;
            }).join('')}</ul></div>`;
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };

    // Back from Google (Gmail): the callback adds ?gmail=connected|error to the portal URL
    const params = new URLSearchParams(window.location.search);
    const gmailResult = params.get('gmail');
    const gmailEmail = params.get('email') || '';
    if (gmailResult) {
        ['gmail', 'email', 'message'].forEach(k => params.delete(k));
        const q = params.toString();
        window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`);
    }

    container.innerHTML = `
        <style>${STYLES}</style>
        <div class="mpc">
            <div class="mpc-head">
                <div style="flex:1;" data-tip-host>
                    <div class="mpc-title">${L('Canaux de messagerie', 'Messaging channels')} ${tip(L('Reliez ici les comptes où vos clients vous écrivent. Chaque canal connecté envoie ses messages dans l\'onglet Messages. Vous pouvez déconnecter un canal à tout moment : vos conversations sont conservées.', 'Link the accounts where your customers write to you. Each connected channel sends its messages to the Messages tab. You can disconnect a channel at any time: your conversations are kept.'))}</div>
                    <div class="mpc-dim">${L('Connectez vos comptes : les messages de vos clients arrivent dans l\'onglet Messages et votre assistant IA peut y répondre.', 'Connect your accounts: your customers\' messages arrive in the Messages tab and your AI assistant can reply.')}</div>
                </div>
            </div>
            <div id="mpc-notice"></div>
            <div class="mpc-tiles" id="mpc-tiles"><div class="mpc-dim">${L('Chargement…', 'Loading…')}</div></div>
            <div id="mpc-connected"></div>
        </div>`;

    if (gmailResult === 'connected') notice('ok', `${L('Gmail connecté', 'Gmail connected')} : <strong>${esc(gmailEmail)}</strong>`);
    if (gmailResult === 'error') notice('err', L('La connexion Gmail n\'a pas abouti. Réessayez.', 'The Gmail connection did not complete. Please try again.'));

    function tile(type, title, desc, btnHtml, help) {
        const t = TYPES[type];
        return `
            <div class="mpc-tile">
                <div class="mpc-tile-top" data-tip-host>
                    <div class="mpc-ico" style="background:${t.color}1f; color:${t.color};"><span class="material-icons">${t.icon}</span></div>
                    <div style="min-width:0; flex:1;"><div style="font-weight:700;">${title}</div><div class="mpc-dim">${desc}</div></div>
                    ${help ? tip(help) : ''}
                </div>
                ${btnHtml}
            </div>`;
    }

    function renderTiles() {
        const c = state.config || {};
        const soon = `<button class="mpc-btn ghost" disabled>${L('Bientôt disponible', 'Coming soon')}</button>`;
        container.querySelector('#mpc-tiles').innerHTML = [
            tile('facebook', 'Facebook & Instagram', L('Messenger de votre Page et messages directs Instagram', 'Your Page\'s Messenger and Instagram direct messages'),
                c.fbConfigId ? `<button class="mpc-btn" id="mpc-fb" style="background:#1877f2; color:#fff;"><span class="material-icons" style="font-size:1.1rem;">facebook</span> ${L('Continuer avec Facebook', 'Continue with Facebook')}</button>` : soon,
                L('Il faut être administrateur de la Page Facebook. Meta vous demande quelles Pages partager, puis vous choisissez celles à connecter. Pour Instagram, le compte doit être professionnel et relié à la Page.', 'You must be an admin of the Facebook Page. Meta asks which Pages to share, then you pick the ones to connect. For Instagram, the account must be a professional account linked to the Page.')),
            tile('whatsapp', 'WhatsApp Business', L('Votre numéro WhatsApp, créé ou relié dans la fenêtre de Meta', 'Your WhatsApp number, created or linked in Meta\'s window'),
                c.waConfigId ? `<button class="mpc-btn" id="mpc-wa" style="background:#25d366; color:#000;"><span class="material-icons" style="font-size:1.1rem;">forum</span> ${L('Connecter WhatsApp', 'Connect WhatsApp')}</button>` : soon,
                L('Prévoyez un numéro de téléphone qui n\'est pas déjà utilisé dans l\'application WhatsApp. Meta vous envoie un code par SMS ou par appel pour le vérifier. Comptez environ 5 minutes.', 'Have a phone number that is not already used in the WhatsApp app. Meta sends you a code by text or call to verify it. It takes about 5 minutes.')),
            tile('email', 'Gmail', L('Votre boîte Gmail ou Google Workspace', 'Your Gmail or Google Workspace inbox'),
                // Gmail stays off for clients until Google's restricted-scope review (CASA) is done
                soon,
                L('La connexion de votre boîte courriel arrive bientôt.', 'Connecting your email inbox is coming soon.')),
            tile('sms', L('Texto (SMS)', 'Text messages (SMS)'), L('Un numéro texto dédié, fourni par notre équipe', 'A dedicated texting number, set up by our team'),
                `<a class="mpc-btn ghost" style="text-decoration:none;" href="mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(L('Demande de numéro texto', 'Texting number request'))}"><span class="material-icons" style="font-size:1.1rem;">sms</span> ${L('Demander un numéro', 'Request a number')}</a>`,
                L('Notre équipe réserve un numéro local pour vous et l\'enregistre auprès des opérateurs. Comptez quelques jours. Vos clients pourront ensuite vous texter.', 'Our team reserves a local number for you and registers it with the carriers. It takes a few days. Your customers can then text you.'))
        ].join('');
        container.querySelector('#mpc-fb')?.addEventListener('click', connectFacebook);
        container.querySelector('#mpc-wa')?.addEventListener('click', explainWhatsApp);
        container.querySelector('#mpc-gmail')?.addEventListener('click', connectGmail);
    }

    function renderConnected() {
        const el = container.querySelector('#mpc-connected');
        if (!state.channels.length) {
            el.innerHTML = `<div class="mpc-dim">${L('Aucun canal connecté pour le moment.', 'No channel connected yet.')}</div>`;
            return;
        }
        el.innerHTML = `
            <div data-tip-host style="font-weight:700; margin-bottom:8px; display:flex; align-items:center; gap:8px;">${L('Canaux connectés', 'Connected channels')} ${tip(L('« Réponses IA » : quand c\'est activé, votre assistant répond automatiquement sur ce canal. Désactivez-le pour répondre vous-même. « Aucun assistant » : l\'équipe Quasar doit encore configurer votre assistant pour ce canal. « À reconnecter » : l\'accès a expiré, cliquez de nouveau sur le bouton de connexion du canal.', '"AI replies": when on, your assistant replies automatically on this channel. Turn it off to reply yourself. "No assistant": the Quasar team still has to set up your assistant for this channel. "Reconnect needed": access expired, click the channel\'s connect button again.'))}</div>
            <div class="mpc-list">${state.channels.map(ch => {
                const t = TYPES[ch.type] || TYPES.sms;
                const ok = ch.type === 'sms' || (ch.hasToken && !ch.lastError);
                const confirming = state.confirmDelete === ch.id;
                const hasAgent = !!ch.agentId;
                const aiOn = hasAgent && ch.aiEnabled !== false;
                return `
                    <div class="mpc-row">
                        <div class="mpc-row-main">
                            <div class="mpc-ico" style="width:32px; height:32px; background:${t.color}1f; color:${t.color};"><span class="material-icons" style="font-size:1.1rem;">${t.icon}</span></div>
                            <div style="flex:1; min-width:0;">
                                <div style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(ch.label || ch.externalId)}</div>
                                <div class="mpc-dim" style="color:${t.color};">${t.label}${ch.active ? '' : ` · ${L('en pause', 'paused')}`}</div>
                                ${!ok && ch.lastError ? `<div class="mpc-dim" style="color:#f5a524; white-space:normal;">${esc(ch.lastError)}</div>` : ''}
                            </div>
                        </div>
                        <div class="mpc-row-side">
                            <span class="mpc-chip ${ok ? 'ok' : 'warn'}">${ok ? L('Connecté', 'Connected') : L('À reconnecter', 'Reconnect needed')}</span>
                            ${hasAgent
                                ? `<label class="mpc-ai" title="${L('Réponses IA sur ce canal', 'AI replies on this channel')}"><span class="mpc-switch"><input type="checkbox" data-ai="${esc(ch.id)}" ${aiOn ? 'checked' : ''}><span></span></span><span style="color:${aiOn ? '#3ecf8e' : 'var(--text-dim, #94a3b8)'}; font-weight:600;">${aiOn ? L('IA activée', 'AI on') : L('IA désactivée', 'AI off')}</span></label>`
                                : `<span class="mpc-chip off">🤖 ${L('Aucun assistant', 'No assistant')}</span>`}
                            ${ch.type === 'whatsapp' && opts.onTemplates ? `<button class="mpc-btn ghost" data-tpl="${esc(ch.id)}" style="padding:6px 10px;" title="${L('Modèles WhatsApp', 'WhatsApp templates')}"><span class="material-icons" style="font-size:1.05rem;">description</span> ${L('Modèles', 'Templates')}</button>` : ''}
                            <button class="mpc-btn ghost" data-del="${esc(ch.id)}" style="padding:6px 10px; ${confirming ? 'color:#ef4444; border-color:#ef4444;' : ''}" title="${L('Déconnecter', 'Disconnect')}">
                                ${confirming ? L('Confirmer', 'Confirm') : '<span class="material-icons" style="font-size:1.05rem;">link_off</span>'}
                            </button>
                        </div>
                    </div>`;
            }).join('')}</div>`;
        el.querySelectorAll('[data-tpl]').forEach(b => b.addEventListener('click', () => {
            const ch = state.channels.find(c => c.id === b.dataset.tpl);
            if (ch) opts.onTemplates(ch);
        }));
        el.querySelectorAll('[data-ai]').forEach(input => input.addEventListener('change', async () => {
            input.disabled = true;
            try {
                await api(`/channels/${encodeURIComponent(input.dataset.ai)}`, { method: 'PATCH', body: { aiEnabled: input.checked } });
                const ch = state.channels.find(c => c.id === input.dataset.ai);
                if (ch) ch.aiEnabled = input.checked;
                notice('ok', input.checked
                    ? L('Réponses IA activées : votre assistant répond automatiquement sur ce canal.', 'AI replies on: your assistant replies automatically on this channel.')
                    : L('Réponses IA désactivées : vous répondez vous-même sur ce canal.', 'AI replies off: you reply yourself on this channel.'));
                renderConnected();
            } catch (e) {
                input.checked = !input.checked;
                input.disabled = false;
                notice('err', esc(e.message));
            }
        }));
        el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
            const id = b.dataset.del;
            if (state.confirmDelete !== id) { state.confirmDelete = id; renderConnected(); return; }
            state.confirmDelete = null;
            b.disabled = true;
            try {
                await api(`/channels/${encodeURIComponent(id)}`, { method: 'DELETE' });
                notice('ok', L('Canal déconnecté. Vos conversations sont conservées.', 'Channel disconnected. Your conversations are kept.'));
                await load();
            } catch (e) { notice('err', esc(e.message)); b.disabled = false; }
        }));
    }

    async function load() {
        try {
            const d = await api('');
            state.config = d.config;
            state.channels = d.channels || [];
            renderTiles();
            renderConnected();
            if (d.config.fbConfigId || d.config.waConfigId) {
                loadFacebookSdk(d.config.appId, d.config.graphVersion).then(FB => { state.fb = FB; }).catch(() => {
                    notice('err', L('Impossible de charger Facebook. Désactivez le bloqueur de publicités pour ce site, puis rechargez la page.', 'Facebook could not be loaded. Turn off your ad blocker for this site, then reload the page.'));
                });
            }
        } catch (e) {
            container.querySelector('#mpc-tiles').innerHTML = `<div class="mpc-note err">${esc(e.message)}</div>`;
        }
    }

    // ---------- Facebook & Instagram ----------
    function connectFacebook() {
        if (!state.fb) { notice('info', L('Facebook se charge encore, réessayez dans un instant.', 'Facebook is still loading, try again in a moment.')); return; }
        notice('', '');
        state.fb.login((resp) => {
            const token = resp?.authResponse?.accessToken;
            if (!token) { notice('info', L('Connexion Facebook annulée.', 'Facebook connection cancelled.')); return; }
            pickMetaAssets(token);
        }, { config_id: state.config.fbConfigId });
    }

    async function pickMetaAssets(userToken) {
        notice('info', L('Lecture de vos Pages…', 'Reading your Pages…'));
        let pages;
        try { pages = (await api('/meta/assets', { method: 'POST', body: { userToken } })).pages; }
        catch (e) { notice('err', esc(e.message)); return; }
        notice('', '');
        if (!pages.length) {
            notice('err', L('Aucune Page autorisée. Relancez « Continuer avec Facebook » et cochez votre Page.', 'No Page was granted. Click "Continue with Facebook" again and select your Page.'));
            return;
        }
        const linked = new Set(state.channels.map(c => c.externalId));
        const row = (kind, id, label, sub, blocked) => `
            <label class="mpc-check" style="${blocked ? 'opacity:.5; cursor:not-allowed;' : ''}">
                <input type="checkbox" data-kind="${kind}" value="${esc(id)}" ${blocked ? 'disabled' : 'checked'}>
                <span class="material-icons" style="color:${TYPES[kind].color};">${TYPES[kind].icon}</span>
                <span style="flex:1;"><strong>${esc(label)}</strong><br><span class="mpc-dim">${sub}${linked.has(id) ? ` · ${L('déjà connecté', 'already connected')}` : ''}</span></span>
            </label>`;
        const ov = document.createElement('div');
        ov.className = 'mpc-modal';
        ov.innerHTML = `<div>
            <div class="mpc-title" style="margin-bottom:4px;">${L('Choisissez les comptes à connecter', 'Choose the accounts to connect')}</div>
            <div class="mpc-dim" style="margin-bottom:10px;">${L('Les messages de ces comptes arriveront dans votre onglet Messages.', 'Messages from these accounts will arrive in your Messages tab.')}</div>
            ${pages.map(p => row('facebook', p.id, p.name, 'Messenger', p.blocked) + (p.instagram ? row('instagram', p.instagram.id, p.instagram.username ? `@${p.instagram.username}` : p.name, 'Instagram', p.instagram.blocked) : '')).join('')}
            <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:14px;">
                <button class="mpc-btn ghost" data-cancel>${L('Annuler', 'Cancel')}</button>
                <button class="mpc-btn" data-ok style="background:var(--gold, #dfa53a); color:#000;">${L('Connecter', 'Connect')}</button>
            </div>
        </div>`;
        // On <body>: inside the portal card, a transformed ancestor would trap the fixed overlay and its clicks
        document.querySelectorAll('.mpc-modal').forEach(m => m.remove());
        document.body.appendChild(ov);
        ov.addEventListener('click', (ev) => { if (ev.target === ov) ov.remove(); });
        ov.querySelector('[data-cancel]').addEventListener('click', () => ov.remove());
        ov.querySelector('[data-ok]').addEventListener('click', async (e) => {
            const picked = (kind) => [...ov.querySelectorAll(`input[data-kind=${kind}]:checked`)].map(i => i.value);
            const body = { userToken, pageIds: picked('facebook'), instagramIds: picked('instagram') };
            if (!body.pageIds.length && !body.instagramIds.length) return;
            e.currentTarget.disabled = true;
            e.currentTarget.textContent = L('Connexion…', 'Connecting…');
            try {
                const { results } = await api('/meta', { method: 'POST', body });
                ov.remove();
                const ok = results.filter(r => r.ok), ko = results.filter(r => !r.ok);
                notice(ko.length ? 'err' : 'ok', [
                    ok.length ? `${L('Connecté', 'Connected')} : ${ok.map(r => `<strong>${esc(r.name)}</strong>`).join(', ')}` : '',
                    ...ko.map(r => `${esc(r.name)} : ${esc(r.error)}`)
                ].filter(Boolean).join('<br>'));
                await load();
            } catch (err) {
                ov.remove();
                notice('err', esc(err.message));
            }
        });
    }

    // ---------- WhatsApp Embedded Signup ----------
    // What happens in Meta's window, shown before opening it (the last blue button is the one people miss)
    function explainWhatsApp() {
        const ov = document.createElement('div');
        ov.className = 'mpc-modal';
        ov.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="mpc-wa-title">
            <div style="display:flex; align-items:center; gap:10px;">
                <span class="material-icons" style="color:#25d366; font-size:1.6rem;">forum</span>
                <div class="mpc-title" id="mpc-wa-title" style="flex:1;">${L('Connecter WhatsApp : ce qui va se passer', 'Connect WhatsApp: what happens next')}</div>
            </div>
            <div class="mpc-dim" style="margin-top:6px;">${L('Une fenêtre de Meta (Facebook) va s\'ouvrir. Comptez 3 à 5 minutes.', 'A Meta (Facebook) window will open. Allow 3 to 5 minutes.')}</div>
            <ol class="mpc-wa-steps">
                <li><span>${L('Connectez-vous avec le compte Facebook qui gère votre entreprise.', 'Sign in with the Facebook account that manages your business.')}</span></li>
                <li><span>${L('Choisissez votre portefeuille d\'entreprise (ou créez-en un), puis votre compte WhatsApp Business, ou laissez Meta en créer un.', 'Pick your business portfolio (or create one), then your WhatsApp Business account, or let Meta create one.')}</span></li>
                <li><span>${L('Entrez le numéro de téléphone de l\'entreprise et le code reçu par texto ou par appel. Ce numéro ne doit pas être utilisé dans l\'app WhatsApp.', 'Enter the business phone number and the code you get by text or call. This number must not be in use in the WhatsApp app.')}</span></li>
                <li><span>${L('Sur le dernier écran, deux cases « Améliorez votre expérience » sont déjà cochées. Elles servent seulement à la publicité de Meta et ne changent rien à votre portail : vous pouvez les décocher, sauf si vous faites des publicités « clic vers WhatsApp ».', 'On the last screen, two "Improve your experience" boxes are already checked. They are only for Meta\'s advertising and change nothing in your portal: you can uncheck them, unless you run "click to WhatsApp" ads.')}</span></li>
            </ol>
            <div class="mpc-wa-key">
                <strong>${L('Important : à la fin, cliquez sur le bouton bleu de Meta', 'Important: at the end, click Meta\'s blue button')}</strong><br>
                ${L('Sur le dernier écran (« compte créé »), ne fermez pas la fenêtre avec la croix : cliquez sur le grand bouton bleu, par exemple :', 'On the last screen ("account created"), do not close the window with the X: click the big blue button, for example:')}<br>
                <span class="fake-btn">${L('Continuer vers la configuration de la fonctionnalité', 'Continue to feature setup')}</span>
                <span class="mpc-dim" style="display:block; margin-top:8px;">${L('C\'est ce clic qui renvoie la connexion à votre portail. Si Meta ouvre ensuite une page « WhatsApp Manager » dans un nouvel onglet, fermez-la simplement et revenez ici.', 'That click sends the connection back to your portal. If Meta then opens a "WhatsApp Manager" page in a new tab, just close it and come back here.')}</span>
            </div>
            <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:16px; flex-wrap:wrap;">
                <button class="mpc-btn ghost" data-cancel>${L('Annuler', 'Cancel')}</button>
                <button class="mpc-btn" data-ok style="background:#25d366; color:#000;"><span class="material-icons" style="font-size:1.1rem;">open_in_new</span> ${L('J\'ai compris, ouvrir la fenêtre Meta', 'Got it, open the Meta window')}</button>
            </div>
        </div>`;
        // On <body>: inside the portal card, a transformed ancestor would trap the fixed overlay
        document.querySelectorAll('.mpc-modal').forEach(m => m.remove());
        document.body.appendChild(ov);
        const close = () => ov.remove();
        ov.addEventListener('click', (ev) => { if (ev.target === ov) close(); });
        ov.querySelector('[data-cancel]').addEventListener('click', close);
        // Opened straight from this click, so the browser does not block Meta's pop-up
        ov.querySelector('[data-ok]').addEventListener('click', () => { close(); connectWhatsApp(); });
        ov.querySelector('[data-ok]').focus();
    }

    function connectWhatsApp() {
        if (!state.fb) { notice('info', L('Facebook se charge encore, réessayez dans un instant.', 'Facebook is still loading, try again in a moment.')); return; }
        notice('', '');
        let session = null;
        const onMessage = (event) => {
            let host = '';
            try { host = new URL(event.origin).hostname; } catch (_) { return; }
            if (!host.endsWith('facebook.com')) return;
            try {
                const d = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
                if (d?.type === 'WA_EMBEDDED_SIGNUP') session = d;
            } catch (_) { /* other Facebook messages */ }
        };
        window.addEventListener('message', onMessage);
        waProgress(0, { sub: L('Suivez les étapes dans la fenêtre Meta qui vient de s\x27ouvrir.', 'Follow the steps in the Meta window that just opened.') });
        state.fb.login((resp) => {
            const code = resp?.authResponse?.code;
            if (!code) {
                window.removeEventListener('message', onMessage);
                notice('info', L('Inscription WhatsApp annulée.', 'WhatsApp signup cancelled.'));
                return;
            }
            finishWhatsApp(code, () => session).finally(() => window.removeEventListener('message', onMessage));
        }, {
            config_id: state.config.waConfigId,
            response_type: 'code',
            override_default_response_type: true,
            extras: { setup: {}, featureType: '', sessionInfoVersion: '3' }
        });
    }

    async function finishWhatsApp(code, getSession) {
        waProgress(1);
        // The session message (WABA + number ids) can arrive just after the login callback
        for (let i = 0; i < 20 && !getSession()?.data?.phone_number_id; i++) await new Promise(r => setTimeout(r, 250));
        const data = getSession()?.data || {};
        if (!data.phone_number_id || !data.waba_id) {
            waProgress(1, { failed: true, sub: L('Meta n\x27a pas transmis le numéro.', 'Meta did not return the number.') });
            await new Promise(r => setTimeout(r, 2500));
            notice('err', L('Meta n\'a pas transmis le numéro WhatsApp. Recommencez et allez jusqu\'au bout de la fenêtre Meta.', 'Meta did not return the WhatsApp number. Start again and complete every step of Meta\'s window.'));
            return;
        }
        // One server call does steps 2 to 4 with Meta; the list moves on while it works
        let step = 2;
        waProgress(step);
        const tick = setInterval(() => { if (step < 4) waProgress(++step); }, 1800);
        try {
            const r = await api('/whatsapp', { method: 'POST', body: { code, wabaId: data.waba_id, phoneNumberId: data.phone_number_id } });
            clearInterval(tick);
            waProgress(5);
            await new Promise(res => setTimeout(res, 600));
            notice('ok', `${L('WhatsApp connecté', 'WhatsApp connected')} : <strong>${esc(r.channel?.label || data.phone_number_id)}</strong>${r.registerWarning ? `<br><span style="opacity:.8;">${esc(r.registerWarning)}</span>` : ''}`);
            await load();
        } catch (e) {
            clearInterval(tick);
            waProgress(step, { failed: true, sub: esc(e.message) });
        }
    }

    // ---------- Gmail ----------
    async function connectGmail(e) {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
            const back = `${window.location.origin}${window.location.pathname}`;
            const { url } = await api(`/gmail/auth-url?returnTo=${encodeURIComponent(back)}`);
            window.location.href = url;
        } catch (err) { notice('err', esc(err.message)); btn.disabled = false; }
    }

    bindTips(container);
    load();
}
