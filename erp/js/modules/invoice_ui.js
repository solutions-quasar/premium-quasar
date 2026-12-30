// Shared by the invoice editor and the "invoice this quote" window: styles, dialog, API calls, words.
import { auth } from '../firebase-config.js';

export const isEn = () => localStorage.getItem('erp_lang') === 'en';
export const L = (fr, en) => (isEn() ? en : fr);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const moneyIn = (cur) => { const f = new Intl.NumberFormat(isEn() ? 'en-CA' : 'fr-CA', { style: 'currency', currency: cur === 'USD' ? 'USD' : 'CAD' }); return (n) => f.format(num(n)); };
export const day = (iso) => iso ? new Date(String(iso).length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** "1 200,50", "$1,200.50", "1200.5" → 1200.5 */
export function parseAmount(text) {
    let s = String(text ?? '').replace(/[^\d.,-]/g, '');
    if (s.includes(',') && s.includes('.')) s = s.lastIndexOf('.') > s.lastIndexOf(',') ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    return num(parseFloat(s));
}
export const STATUS = () => ({ Draft: L('Brouillon', 'Draft'), Sent: L('Envoyée', 'Sent'), Overdue: L('En retard', 'Overdue'), Paid: L('Payée', 'Paid'), Cancelled: L('Annulée', 'Cancelled') });
export const METHODS = () => [['etransfer', L('Virement Interac', 'Interac e-Transfer')], ['cheque', L('Chèque', 'Check')], ['transfer', L('Virement bancaire', 'Bank transfer')], ['card', L('Carte', 'Card')], ['cash', L('Comptant', 'Cash')], ['other', L('Autre', 'Other')]];
export const methodOptions = () => METHODS().map(([k, v]) => `<option value="${k}">${v}</option>`).join('');

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
export async function api(path, body) {
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : localStorage.getItem('authToken');
    const res = await fetch(`${API_BASE}/api/invoices${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.success) throw Object.assign(new Error(j.error || L(`Le serveur n’a pas répondu (${res.status}).`, `The server did not answer (${res.status}).`)), { status: res.status, data: j });
    return j;
}

const CSS = `
.ie{position:fixed;inset:0;z-index:10000;background:var(--bg-dark,#0d0f12);color:var(--text-main,#fff);display:flex;flex-direction:column}
.ie-top{display:flex;align-items:center;gap:10px;padding:12px 18px;border-bottom:1px solid var(--border,#2d3139);background:var(--bg-card,#121418);flex-wrap:wrap}
.ie-id{flex:1;min-width:150px}
.ie-id b{display:block;font-size:1.02rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ie-id span,.ie-save{font-size:.82rem;color:var(--text-muted,#94a3b8)}
.ie-save.err{color:#fca5a5}
.ie-btn{height:40px;border-radius:10px;border:1px solid var(--border,#2d3139);background:transparent;color:var(--text-main,#fff);padding:0 14px;font:inherit;font-weight:600;font-size:.86rem;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;white-space:nowrap}
.ie-btn:hover{border-color:var(--gold,#dfa53a)}
.ie-btn.main{background:var(--gold,#dfa53a);border-color:var(--gold,#dfa53a);color:#000}
.ie-btn.icon{width:40px;padding:0}
.ie-btn.danger{color:#fca5a5}
.ie-btn:disabled{opacity:.5;cursor:default}
.ie-btn .material-icons{font-size:1.2rem}
.ie-body{flex:1;overflow-y:auto;padding:24px 16px 70px}
.ie-note{max-width:816px;margin:0 auto 14px;font-size:.9rem;color:var(--text-muted,#94a3b8);line-height:1.5}
.ie-modal{position:fixed;inset:0;z-index:10020;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px}
.ie-dlg{width:min(540px,100%);max-height:92vh;overflow-y:auto;background:var(--bg-card,#121418);color:var(--text-main,#fff);border:1px solid var(--border,#2d3139);border-radius:14px;padding:22px;font-size:.92rem;line-height:1.5;box-sizing:border-box}
.ie-dlg h3{margin:0 0 16px;font-size:1.12rem}
.ie-dlg h4{margin:20px 0 6px;font-size:.88rem;color:var(--text-muted,#94a3b8);font-weight:600}
.ie-dlg p{margin:0 0 10px}
.ie-row{display:flex;justify-content:space-between;gap:16px;padding:6px 0}
.ie-row.total{border-top:1px solid var(--border,#2d3139);font-weight:700;margin-top:4px;padding-top:10px}
.ie-row small,.ie-soft{color:var(--text-muted,#94a3b8)}
.ie-row small{display:block}
.ie-warn{border:1px solid rgba(245,165,36,.45);border-radius:10px;padding:10px 12px;margin:14px 0 0}
.ie-err{color:#fca5a5;margin:12px 0 0}
.ie-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ie-grid .wide{grid-column:1/-1}
.ie-dlg label.f{display:block;font-size:.82rem;color:var(--text-muted,#94a3b8)}
.ie-in{display:block;width:100%;box-sizing:border-box;margin-top:4px;background:var(--bg-dark,#0d0f12);color:var(--text-main,#fff);border:1px solid var(--border,#2d3139);border-radius:8px;padding:10px;font:inherit;font-size:.92rem;color-scheme:dark}
.ie-in:focus{outline:0;border-color:var(--gold,#dfa53a)}
.ie-pick{display:flex;gap:10px;align-items:flex-start;padding:8px 0;cursor:pointer}
.ie-pick input{margin-top:4px;accent-color:var(--gold,#dfa53a)}
.ie-list button{display:flex;width:100%;justify-content:space-between;align-items:center;gap:12px;text-align:left;font:inherit;background:none;color:inherit;border:1px solid var(--border,#2d3139);border-radius:10px;padding:12px;margin-bottom:8px;cursor:pointer}
.ie-list button:hover{border-color:var(--gold,#dfa53a)}
.ie-list small{display:block;color:var(--text-muted,#94a3b8)}
.ie-end{display:flex;justify-content:flex-end;gap:10px;margin-top:22px;flex-wrap:wrap}
.ie-menu{position:fixed;z-index:10010;background:var(--bg-card,#121418);border:1px solid var(--border,#2d3139);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.6);padding:6px;min-width:230px}
.ie-menu button{display:block;width:100%;background:none;border:0;color:var(--text-main,#fff);padding:11px 12px;border-radius:8px;font:inherit;font-size:.9rem;cursor:pointer;text-align:left}
.ie-menu button:hover{background:rgba(255,255,255,.06)}
.ie-menu button.danger{color:#fca5a5}
@media (max-width:640px){.ie-top{padding:8px 10px;gap:8px}.ie-id{flex:1 1 calc(100% - 60px)}.ie-save{margin-right:auto}.ie-body{padding:0 0 60px}.ie-note{padding:12px 16px 0}.ie-grid{grid-template-columns:1fr}}
`;
export function ensureStyles() {
    if (document.getElementById('ie-styles')) return;
    const s = document.createElement('style'); s.id = 'ie-styles'; s.textContent = CSS; document.head.appendChild(s);
}
/** In-page window. Escape or a click outside closes it. → { el, close } */
export function dialog(html, { onClose } = {}) {
    ensureStyles();
    const ov = document.createElement('div');
    ov.className = 'ie-modal';
    ov.innerHTML = `<div class="ie-dlg" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(ov);
    const back = document.activeElement;
    const close = () => { if (!ov.isConnected) return; ov.remove(); document.removeEventListener('keydown', key, true); back?.focus?.(); onClose?.(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', key, true);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    ov.addEventListener('click', (e) => { if (e.target.closest('[data-x]')) close(); });
    return { el: ov.firstElementChild, close };
}
