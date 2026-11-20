// "Who opened the quote": every open of the client page (device, place when known, time spent, how far they
// scrolled), grouped by device; the team's own opens are shown greyed and not counted. Reset button.
// Backend: GET /api/quotes/:id/opens, POST /api/quotes/:id/opens/reset (erp/backend/quotes/opens.js).
import { auth } from '../firebase-config.js';
import { erpConfirm } from '../services/uiService.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (iso) => iso ? new Date(iso).toLocaleString(L('fr-CA', 'en-CA'), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const dur = (s) => !s ? '' : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
const PARTS = { plan: L('plan', 'plan'), prix: L('prix', 'prices'), accepter: L('bouton accepter', 'accept button') };
const icon = (device = '') => /iPhone|Android(?! T)/.test(device) ? 'smartphone' : /iPad|Tablette/.test(device) ? 'tablet_mac' : 'computer';

const CSS = `
.qo-wrap{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px}
.qo{width:min(680px,100%);max-height:88vh;overflow:auto;background:var(--bg-card,#16181d);border:1px solid var(--border);border-radius:12px;padding:18px;color:var(--text-main)}
.qo h3{margin:0 0 2px;font-size:1.1rem}
.qo-sub{font-size:.8rem;color:var(--text-muted);margin-bottom:14px}
.qo-h{font-size:.7rem;text-transform:uppercase;letter-spacing:1px;color:var(--text-muted);margin:14px 0 6px}
.qo-dev{display:flex;gap:10px;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:6px;font-size:.85rem}
.qo-dev .material-icons{color:var(--gold)}
.qo-dev b{font-weight:600}
.qo-row{display:flex;gap:10px;padding:7px 4px;border-bottom:1px solid rgba(255,255,255,.05);font-size:.83rem;align-items:flex-start}
.qo-row .material-icons{font-size:1.05rem;color:var(--text-muted);margin-top:1px}
.qo-row.staff{opacity:.45}
.qo-tag{display:inline-block;font-size:.68rem;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.08);margin-left:4px}
.qo-tag.gold{background:rgba(223,165,58,.15);color:var(--gold)}
.qo-foot{display:flex;justify-content:space-between;gap:8px;margin-top:16px;align-items:center}
.qo-btn{background:transparent;border:1px solid var(--border);color:var(--text-main);border-radius:7px;padding:7px 12px;font-size:.82rem;cursor:pointer}
.qo-btn:hover{border-color:var(--gold);color:var(--gold)}
.qo-btn.danger:hover{border-color:var(--danger);color:var(--danger)}
`;

/** Opens the dialog. `onChange` is called after a reset (to refresh the list / editor). */
export async function openQuoteOpens(id, { title = '', onChange } = {}) {
    if (!document.getElementById('qo-css')) { const s = document.createElement('style'); s.id = 'qo-css'; s.textContent = CSS; document.head.appendChild(s); }
    const wrap = document.createElement('div');
    wrap.className = 'qo-wrap';
    wrap.innerHTML = `<div class="qo"><h3>${L('Qui a ouvert la soumission', 'Who opened the quote')}</h3><div class="qo-sub">${esc(title)}</div><div data-body style="color:var(--text-muted);font-size:.85rem">${L('Chargement…', 'Loading…')}</div>
        <div class="qo-foot"><button class="qo-btn danger" data-reset>${L('Remettre à zéro', 'Reset')}</button><button class="qo-btn" data-close>${L('Fermer', 'Close')}</button></div></div>`;
    document.body.appendChild(wrap);
    const close = () => { wrap.remove(); removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', onKey);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.querySelector('[data-close]').onclick = close;
    const body = wrap.querySelector('[data-body]');

    const load = async () => {
        try {
            const res = await fetch(`${API_BASE}/api/quotes/${id}/opens`, { headers: { Authorization: `Bearer ${await token()}` } });
            const j = await res.json().catch(() => ({}));
            if (!res.ok || j.success === false) throw new Error(j.error || `HTTP ${res.status}`);
            render(j.opens || []);
        } catch (e) { body.innerHTML = `<span style="color:var(--danger)">${esc(e.message)}</span>`; }
    };
    const render = (opens) => {
        const client = opens.filter(o => o.counted);
        const team = opens.filter(o => o.staff);
        if (!opens.length) { body.innerHTML = L('Aucune ouverture enregistrée depuis la mise en place du suivi détaillé.', 'No open recorded since detailed tracking started.'); return; }
        // Devices of the client (grouped by the browser's id)
        const groups = new Map();
        for (const o of client) {
            const k = o.vid || o.device;
            const g = groups.get(k) || { device: o.device, geo: o.geo, n: 0, secs: 0, first: o.at, last: o.at, reached: new Set(), depth: 0 };
            g.n++; g.secs += o.secs || 0; g.depth = Math.max(g.depth, o.depth || 0);
            (o.reached || []).forEach(r => g.reached.add(r));
            if (o.at < g.first) g.first = o.at; if (o.at > g.last) g.last = o.at; if (!g.geo && o.geo) g.geo = o.geo;
            groups.set(k, g);
        }
        const letters = 'ABCDEFGHIJKLMNOPQRST';
        const keys = [...groups.keys()].sort((a, b) => groups.get(a).first.localeCompare(groups.get(b).first));
        const name = new Map(keys.map((k, i) => [k, `${L('Appareil', 'Device')} ${letters[i] || i + 1}`]));
        const devHtml = keys.map(k => {
            const g = groups.get(k);
            return `<div class="qo-dev"><span class="material-icons">${icon(g.device)}</span><div style="flex:1"><b>${esc(name.get(k))}</b> · ${esc(g.device)}${g.geo ? ` · ${esc(g.geo)}` : ''}
                <div style="font-size:.76rem;color:var(--text-muted)">${g.n} ${L('ouverture(s)', 'open(s)')}${g.secs ? ` · ${dur(g.secs)} ${L('au total', 'in total')}` : ''} · ${L('dernière', 'last')} ${esc(when(g.last))}${g.reached.size ? ` · ${L('a vu', 'saw')} ${[...g.reached].map(r => PARTS[r] || r).join(', ')}` : ''}</div></div></div>`;
        }).join('');
        const rows = opens.map(o => {
            const tag = o.staff ? `<span class="qo-tag">${L('Équipe — non comptée', 'Team — not counted')}</span>` : o.bot ? `<span class="qo-tag">${L('Robot — non comptée', 'Bot — not counted')}</span>` : o.draft ? `<span class="qo-tag">${L('Brouillon — non comptée', 'Draft — not counted')}</span>` : `<span class="qo-tag gold">${esc(name.get(o.vid || o.device) || '')}</span>`;
            const detail = [o.secs ? dur(o.secs) : '', o.depth ? `${L('défilé', 'scrolled')} ${o.depth} %` : '', (o.reached || []).length ? `${L('a vu', 'saw')} ${(o.reached || []).map(r => PARTS[r] || r).join(', ')}` : ''].filter(Boolean).join(' · ');
            return `<div class="qo-row ${o.staff || o.bot || o.draft ? 'staff' : ''}"><span class="material-icons">${icon(o.device)}</span><div style="flex:1"><div>${esc(when(o.at))} ${tag}</div>
                <div style="color:var(--text-muted);font-size:.78rem">${esc(o.device)}${o.geo ? ` · ${esc(o.geo)}` : ''}${detail ? ` · ${esc(detail)}` : ''}</div></div></div>`;
        }).join('');
        body.innerHTML = `<div style="font-size:.9rem;color:var(--text-main)">${L(`<b>${client.length}</b> ouverture(s) par le client sur <b>${groups.size}</b> appareil(s)`, `<b>${client.length}</b> open(s) by the client on <b>${groups.size}</b> device(s)`)}${team.length ? ` · <span style="color:var(--text-muted)">${team.length} ${L('par l’équipe (non comptées)', 'by the team (not counted)')}</span>` : ''}</div>
            ${groups.size > 1 ? `<div style="font-size:.78rem;color:var(--gold);margin-top:4px">${L('Ouverte sur plusieurs appareils : elle a peut-être été transférée (associé, conjoint, comptable).', 'Opened on several devices: it may have been forwarded (partner, spouse, accountant).')}</div>` : ''}
            ${devHtml ? `<div class="qo-h">${L('Appareils du client', 'Client devices')}</div>${devHtml}` : ''}
            <div class="qo-h">${L('Historique', 'History')}</div>${rows}`;
    };
    wrap.querySelector('[data-reset]').onclick = async () => {
        if (!(await erpConfirm(L('Effacer toutes les ouvertures de cette soumission et remettre le compteur à zéro ?', 'Delete all opens of this quote and reset the counter?')))) return;
        try {
            const res = await fetch(`${API_BASE}/api/quotes/${id}/opens/reset`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}` } });
            const j = await res.json().catch(() => ({}));
            if (!res.ok || j.success === false) throw new Error(j.error || `HTTP ${res.status}`);
            window.showToast?.(L('Compteur remis à zéro.', 'Counter reset.'), 'success');
            onChange && onChange();
            load();
        } catch (e) { window.showToast?.(e.message, 'error'); }
    };
    load();
}

window.openQuoteOpens = openQuoteOpens;
