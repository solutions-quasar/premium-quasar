/**
 * Solutions Quasar ERP — Customizable Mobile Bottom Bar (Quick Access)
 * Lets the user choose which shortcuts appear in .bottom-nav and reorder all items,
 * including moving the Menu (burger) button to any position.
 */
import { getCurrentLanguage } from './translationService.js';

const STORAGE_KEY = 'quasar_mobile_bottom_nav_v1';
const MAX_ITEMS = 6;

export const MOBILE_NAV_CATALOG = [
    { id: 'menu', isBurger: true, icon: 'menu', fr: 'Menu', en: 'Menu' },
    { id: 'sms', hash: '#sms', target: 'view-sms', icon: 'forum', fr: 'Messages', en: 'Messages' },
    { id: 'demos', hash: '#demos', target: 'view-demos', icon: 'web', fr: 'Démos', en: 'Web demos' },
    { id: 'sales', hash: '#sales', target: 'view-sales', icon: 'request_quote', fr: 'Devis', en: 'Quotes' },
    { id: 'calendar', hash: '#calendar', target: 'view-calendar', icon: 'event', fr: 'Agenda', en: 'Calendar' },
    { id: 'workspace', hash: '#workspace', target: 'view-workspace', icon: 'edit_note', fr: 'Notion', en: 'Notion' },
    { id: 'dashboard', hash: '#dashboard', target: 'view-dashboard', icon: 'space_dashboard', fr: 'Accueil', en: 'Home' },
    { id: 'leads', hash: '#leads', target: 'view-leads', icon: 'track_changes', fr: 'Pipeline', en: 'Pipeline' },
    { id: 'prospection-stats', hash: '#prospection-stats', target: 'view-prospection-stats', icon: 'insights', fr: 'Stats', en: 'Analytics' },
    { id: 'coldcall', hash: '#coldcall', target: 'view-coldcall', icon: 'call', fr: 'Appels', en: 'Calls' },
    { id: 'crm', hash: '#crm', target: 'view-crm', icon: 'people', fr: 'Clients', en: 'Clients' },
    { id: 'campaigns', hash: '#campaigns', target: 'view-campaigns', icon: 'campaign', fr: 'Campagnes', en: 'Campaigns' },
    { id: 'cashflow', hash: '#cashflow', target: 'view-cashflow', icon: 'account_balance_wallet', fr: 'Trésorerie', en: 'Cashflow' },
    { id: 'ai-agents', hash: '#ai-agents', target: 'view-ai-agents', icon: 'smart_toy', fr: 'Agents IA', en: 'AI agents' },
    { id: 'investments', hash: '#investments', target: 'view-investments', icon: 'rocket_launch', fr: 'Invest.', en: 'Invest.' },
    { id: 'team', hash: '#team', target: 'view-team', icon: 'groups', fr: 'Équipe', en: 'Team' },
    { id: 'emails', hash: '#emails', target: 'view-emails', icon: 'mail', fr: 'Modèles', en: 'Emails' }
];

export const DEFAULT_MOBILE_NAV = ['sms', 'demos', 'menu', 'sales', 'calendar', 'workspace'];

const byId = (id) => MOBILE_NAV_CATALOG.find(item => item.id === id);
const isEn = () => (typeof getCurrentLanguage === 'function' ? getCurrentLanguage() === 'en' : localStorage.getItem('erp_lang') === 'en');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let menuToggleHandler = null;

export function getMobileNavIds() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                const valid = [...new Set(parsed)].filter(id => !!byId(id)).slice(0, MAX_ITEMS);
                if (!valid.includes('menu')) valid.splice(Math.min(2, valid.length), 0, 'menu');
                if (valid.length >= 2) return valid.slice(0, MAX_ITEMS);
            }
        }
    } catch (_) {}
    return [...DEFAULT_MOBILE_NAV];
}

export function saveMobileNavIds(ids) {
    const clean = [...new Set(ids)].filter(id => !!byId(id)).slice(0, MAX_ITEMS);
    if (!clean.includes('menu')) clean.push('menu');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean.slice(0, MAX_ITEMS)));
    renderMobileBottomNav();
}

export function renderMobileBottomNav() {
    const nav = document.querySelector('.bottom-nav');
    if (!nav) return;
    const ids = getMobileNavIds();
    const en = isEn();
    const baseHash = (window.location.hash || '#dashboard').split('?')[0];

    nav.innerHTML = ids.map(id => {
        const item = byId(id);
        if (!item) return '';
        const label = en ? item.en : item.fr;
        if (item.isBurger) {
            return `<button id="menu-btn" class="nav-link mobile-burger-btn" type="button" aria-label="${esc(label)}">
                <span class="material-icons">${item.icon}</span>
                <span data-fr="${esc(item.fr)}" data-en="${esc(item.en)}">${esc(label)}</span>
            </button>`;
        }
        const active = item.hash === baseHash ? ' active' : '';
        return `<a href="${item.hash}" class="nav-link${active}" data-target="${item.target}">
            <span class="material-icons">${item.icon}</span>
            <span data-fr="${esc(item.fr)}" data-en="${esc(item.en)}">${esc(label)}</span>
        </a>`;
    }).join('');

    const menuBtn = document.getElementById('menu-btn');
    if (menuBtn && typeof menuToggleHandler === 'function') {
        menuBtn.onclick = menuToggleHandler;
    }
}

export function initMobileBottomNav(onMenuToggle) {
    if (typeof onMenuToggle === 'function') menuToggleHandler = onMenuToggle;
    renderMobileBottomNav();
}

function injectCustomizerStyles() {
    if (document.getElementById('mnav-customizer-styles')) return;
    const s = document.createElement('style');
    s.id = 'mnav-customizer-styles';
    s.textContent = `
    .mnav-bg { position:fixed; inset:0; background:rgba(5,7,11,.78); backdrop-filter:blur(6px); z-index:2400; display:flex; align-items:center; justify-content:center; padding:14px; }
    .mnav-modal { background:#13171F; border:1px solid rgba(255,255,255,.12); border-radius:16px; width:100%; max-width:520px; max-height:90dvh; display:flex; flex-direction:column; overflow:hidden; color:#E2E8F0; }
    .mnav-head { padding:15px 18px; border-bottom:1px solid rgba(255,255,255,.08); display:flex; justify-content:space-between; align-items:center; gap:10px; background:#0F131A; }
    .mnav-head h3 { margin:0; font-size:1rem; color:var(--gold); font-weight:750; }
    .mnav-body { padding:16px 18px; overflow:auto; display:flex; flex-direction:column; gap:16px; }
    .mnav-sec-t { font-size:.73rem; text-transform:uppercase; letter-spacing:.05em; color:#94A3B8; font-weight:700; margin-bottom:8px; display:flex; justify-content:space-between; }
    .mnav-list { display:flex; flex-direction:column; gap:6px; }
    .mnav-row { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border-radius:10px; background:#0E1219; border:1px solid rgba(255,255,255,.08); }
    .mnav-row.burger { border-color:rgba(223,165,58,.4); background:rgba(223,165,58,.08); }
    .mnav-row-l { display:flex; align-items:center; gap:9px; font-size:.85rem; font-weight:600; min-width:0; }
    .mnav-row-l .material-icons { font-size:19px; color:var(--gold); }
    .mnav-row-r { display:flex; align-items:center; gap:4px; }
    .mnav-ibtn { width:30px; height:30px; border-radius:7px; border:1px solid rgba(255,255,255,.1); background:#171C26; color:#E2E8F0; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; font-size:.85rem; }
    .mnav-ibtn:disabled { opacity:.3; cursor:not-allowed; }
    .mnav-ibtn.del { color:#F87171; border-color:rgba(248,113,113,.3); }
    .mnav-pool { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:7px; }
    .mnav-chip { display:flex; align-items:center; gap:7px; padding:8px 10px; border-radius:9px; border:1px solid rgba(255,255,255,.08); background:rgba(255,255,255,.03); color:#CBD5E1; font-size:.8rem; font-weight:600; cursor:pointer; text-align:left; }
    .mnav-chip.on { border-color:rgba(223,165,58,.5); background:rgba(223,165,58,.14); color:var(--gold); }
    .mnav-chip .material-icons { font-size:17px; }
    .mnav-foot { padding:12px 18px; border-top:1px solid rgba(255,255,255,.08); background:#0F131A; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; }
    .mnav-btn { height:36px; padding:0 14px; border-radius:9px; border:1px solid rgba(255,255,255,.12); background:#171C26; color:#E2E8F0; font:600 .8rem inherit; cursor:pointer; }
    .mnav-btn.primary { background:var(--gold); color:#0A0C10; border-color:var(--gold); }
    `;
    document.head.appendChild(s);
}

export function openMobileNavCustomizerModal() {
    injectCustomizerStyles();
    const en = isEn();
    let draft = getMobileNavIds();

    const bg = document.createElement('div');
    bg.className = 'mnav-bg';
    bg.innerHTML = `<div class="mnav-modal" role="dialog" aria-modal="true">
        <div class="mnav-head">
            <h3>${en ? 'Customize Mobile Bottom Bar' : 'Personnaliser la barre mobile'}</h3>
            <button type="button" class="mnav-ibtn" data-close aria-label="Close">✕</button>
        </div>
        <div class="mnav-body">
            <div>
                <div class="mnav-sec-t">
                    <span>${en ? 'Active bar order (left → right)' : 'Ordre dans la barre (gauche → droite)'}</span>
                    <span id="mnav-count"></span>
                </div>
                <div class="mnav-list" id="mnav-active-list"></div>
            </div>
            <div>
                <div class="mnav-sec-t"><span>${en ? 'Available shortcuts (tap to add / remove)' : 'Raccourcis disponibles (cliquer pour ajouter / retirer)'}</span></div>
                <div class="mnav-pool" id="mnav-pool"></div>
            </div>
        </div>
        <div class="mnav-foot">
            <button type="button" class="mnav-btn" id="mnav-reset">${en ? 'Reset default' : 'Par défaut'}</button>
            <div style="display:flex;gap:8px;">
                <button type="button" class="mnav-btn" data-close>${en ? 'Cancel' : 'Annuler'}</button>
                <button type="button" class="mnav-btn primary" id="mnav-save">${en ? 'Save' : 'Enregistrer'}</button>
            </div>
        </div>
    </div>`;

    const listEl = bg.querySelector('#mnav-active-list');
    const poolEl = bg.querySelector('#mnav-pool');
    const countEl = bg.querySelector('#mnav-count');

    const render = () => {
        countEl.textContent = `${draft.length} / ${MAX_ITEMS}`;
        listEl.innerHTML = draft.map((id, idx) => {
            const item = byId(id);
            if (!item) return '';
            const label = en ? item.en : item.fr;
            const burgerBadge = item.isBurger
                ? `<span style="font-size:.68rem;padding:2px 6px;border-radius:5px;background:rgba(223,165,58,.2);color:var(--gold);">${en ? 'Movable' : 'Déplaçable'}</span>`
                : '';
            return `<div class="mnav-row ${item.isBurger ? 'burger' : ''}">
                <div class="mnav-row-l">
                    <span class="material-icons">${item.icon}</span>
                    <span>${esc(label)}</span>
                    ${burgerBadge}
                </div>
                <div class="mnav-row-r">
                    <button type="button" class="mnav-ibtn" data-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="${en ? 'Move left' : 'Déplacer à gauche'}">↑</button>
                    <button type="button" class="mnav-ibtn" data-down="${idx}" ${idx === draft.length - 1 ? 'disabled' : ''} title="${en ? 'Move right' : 'Déplacer à droite'}">↓</button>
                    ${item.isBurger ? '' : `<button type="button" class="mnav-ibtn del" data-del="${esc(id)}" title="${en ? 'Remove' : 'Retirer'}">✕</button>`}
                </div>
            </div>`;
        }).join('');

        poolEl.innerHTML = MOBILE_NAV_CATALOG.filter(i => !i.isBurger).map(item => {
            const active = draft.includes(item.id);
            const label = en ? item.en : item.fr;
            return `<button type="button" class="mnav-chip ${active ? 'on' : ''}" data-toggle="${esc(item.id)}">
                <span class="material-icons">${item.icon}</span>
                <span>${esc(label)}</span>
            </button>`;
        }).join('');

        listEl.querySelectorAll('[data-up]').forEach(b => b.onclick = () => {
            const i = Number(b.dataset.up);
            if (i > 0) { [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]]; render(); }
        });
        listEl.querySelectorAll('[data-down]').forEach(b => b.onclick = () => {
            const i = Number(b.dataset.down);
            if (i < draft.length - 1) { [draft[i + 1], draft[i]] = [draft[i], draft[i + 1]]; render(); }
        });
        listEl.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
            draft = draft.filter(x => x !== b.dataset.del);
            render();
        });
        poolEl.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => {
            const id = b.dataset.toggle;
            if (draft.includes(id)) {
                draft = draft.filter(x => x !== id);
            } else {
                if (draft.length >= MAX_ITEMS) {
                    if (window.showToast) window.showToast(en ? `Maximum ${MAX_ITEMS} buttons in mobile bar.` : `Maximum ${MAX_ITEMS} boutons dans la barre mobile.`, 'warning');
                    return;
                }
                draft.push(id);
            }
            render();
        });
    };

    bg.querySelector('#mnav-reset').onclick = () => { draft = [...DEFAULT_MOBILE_NAV]; render(); };
    bg.querySelector('#mnav-save').onclick = () => {
        saveMobileNavIds(draft);
        bg.remove();
        if (window.showToast) window.showToast(en ? 'Mobile bottom bar updated!' : 'Barre mobile mise à jour !', 'success');
    };
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });

    render();
    document.body.appendChild(bg);
}
