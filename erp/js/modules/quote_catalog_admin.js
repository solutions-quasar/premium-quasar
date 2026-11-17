// Ventes › Paramètres : the Quasar price list the quote assistant follows (settings/quote_catalog via /api/quotes/catalog).
import { auth } from '../firebase-config.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v) => `${Number(v || 0).toLocaleString('fr-CA')} $`;

async function api(method, body) {
    const r = await fetch(`${API_BASE}/api/quotes/catalog`, { method, headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) throw new Error(j.error || `HTTP ${r.status}`);
    return j.catalog;
}

const STYLES = `
.qcat{margin:0 auto 20px;max-width:1200px}
.qcat h3{margin:0}.qcat .qc-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:6px}
.qcat .qc-sub{color:var(--text-muted);font-size:13px;margin:0 0 16px}
.qcat .qc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:16px}
.qcat .qc-sec{background:var(--bg-dark);border:1px solid var(--border);border-radius:8px;padding:14px}
.qcat .qc-sec h4{margin:0 0 10px;font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--gold,#d4af37)}
.qcat .qc-row{display:grid;grid-template-columns:1fr 92px 92px 26px;gap:6px;align-items:center;margin-bottom:6px}
.qcat .qc-row.two{grid-template-columns:1fr 92px 26px}
.qcat .qc-row input{min-width:0;padding:6px 8px;font-size:13px}
.qcat .qc-row input[type=number]{text-align:right}
.qcat .qc-lbl{font-size:11px;color:var(--text-muted);text-align:right}
.qcat .qc-note{font-size:12px;color:var(--text-muted);margin-top:8px;line-height:1.45}
.qcat .qc-note b{color:var(--text-main)}
.qcat .icon-btn{background:none;border:0;cursor:pointer;color:var(--text-muted);padding:0}
.qcat .icon-btn:hover{color:#e66}
@media (max-width:640px){.qcat .qc-row{grid-template-columns:1fr 80px 80px 26px}}`;

export async function mountQuoteCatalog(el) {
    if (!document.getElementById('qcat-styles')) document.head.insertAdjacentHTML('beforeend', `<style id="qcat-styles">${STYLES}</style>`);
    el.innerHTML = '<div class="card qcat"><div class="text-muted">Chargement de la grille de prix…</div></div>';
    let c;
    try { c = await api('GET'); } catch (e) { el.innerHTML = `<div class="card qcat text-danger">Grille de prix indisponible : ${esc(e.message)}</div>`; return; }

    const rows = (list, sec, cols) => list.map((o, i) => `
        <div class="qc-row ${cols === 1 ? 'two' : ''}">
            <input class="form-input" data-sec="${sec}" data-i="${i}" data-f="name" value="${esc(o.name)}">
            ${cols === 1
                ? `<input class="form-input" type="number" min="0" data-sec="${sec}" data-i="${i}" data-f="${'monthly' in o ? 'monthly' : 'price'}" value="${o.monthly ?? o.price}">`
                : `<input class="form-input" type="number" min="0" data-sec="${sec}" data-i="${i}" data-f="monthly" value="${o.monthly}"><input class="form-input" type="number" min="0" data-sec="${sec}" data-i="${i}" data-f="setup" value="${o.setup || 0}">`}
            ${o.required ? '<span></span>' : `<button class="icon-btn" title="Retirer" data-del="${sec}" data-i="${i}"><span class="material-icons" style="font-size:16px">close</span></button>`}
        </div>`).join('');
    const sec = (title, key, list, cols = 1, extra = '') => `<div class="qc-sec"><h4>${title}</h4>${cols === 2 ? '<div class="qc-row"><span></span><span class="qc-lbl">/ mois</span><span class="qc-lbl">installation</span><span></span></div>' : ''}${rows(list, key, cols)}${extra}${cols === 1 ? `<button class="btn btn-xs" data-add="${key}">+ Ajouter</button>` : ''}</div>`;

    function paint() {
        const h = c.harper, carte = h.modules.reduce((t, m) => t + (+m.monthly || 0), 0), carteSetup = h.modules.reduce((t, m) => t + (+m.setup || 0), 0);
        el.innerHTML = `<div class="card qcat">
            <div class="qc-head"><h3 class="text-gold">Grille de prix des soumissions</h3><button class="btn btn-sm btn-primary" id="qc-save">Enregistrer</button></div>
            <p class="qc-sub">L'assistant de soumission suit ces prix (avant taxes). Distinct de la facturation Stripe de l'agent IA.</p>
            <div class="qc-grid">
                ${sec('Site web', 'site', c.site)}
                ${sec('ERP — prix par module', 'erp', c.erp, 1, `<div class="qc-row two" style="margin-top:10px"><span class="qc-lbl" style="text-align:left">Hébergement ERP : base / mois</span><input class="form-input" type="number" min="0" data-erpm="base" value="${c.erpMonthly.base}"><span></span></div><div class="qc-row two"><span class="qc-lbl" style="text-align:left">+ par utilisateur / mois</span><input class="form-input" type="number" min="0" data-erpm="perUser" value="${c.erpMonthly.perUser}"><span></span></div>`)}
                ${sec('Harper — à la carte', 'harper', h.modules, 2, `
                    <h4 style="margin-top:14px">Forfait</h4>
                    <div class="qc-row"><input class="form-input" data-pack="name" value="${esc(h.pack.name)}"><input class="form-input" type="number" min="0" data-pack="monthly" value="${h.pack.monthly}"><input class="form-input" type="number" min="0" data-pack="setup" value="${h.pack.setup}"><span></span></div>
                    <div class="qc-note">À la carte : <b>${fmt(carte)} / mois</b> + ${fmt(carteSetup)} d'installation. Forfait : <b>${fmt(h.pack.monthly)} / mois</b> + ${fmt(h.pack.setup)}, soit <b>${fmt(carte - h.pack.monthly)} de moins par mois</b>.</div>`)}
                ${sec('SEO (paiement unique)', 'seo', c.seo)}
                ${sec('Hébergement du site (mensuel)', 'hosting', c.hosting)}
            </div></div>`;
        const list = (k) => (k === 'harper' ? c.harper.modules : c[k]);
        el.querySelectorAll('[data-sec]').forEach(inp => inp.oninput = () => {
            const o = list(inp.dataset.sec)[+inp.dataset.i];
            o[inp.dataset.f] = inp.type === 'number' ? Number(inp.value) : inp.value;
            if (inp.dataset.sec === 'harper') repaintNote();
        });
        el.querySelectorAll('[data-pack]').forEach(inp => inp.oninput = () => { c.harper.pack[inp.dataset.pack] = inp.type === 'number' ? Number(inp.value) : inp.value; repaintNote(); });
        el.querySelectorAll('[data-erpm]').forEach(inp => inp.oninput = () => { c.erpMonthly[inp.dataset.erpm] = Number(inp.value); });
        el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { list(b.dataset.del).splice(+b.dataset.i, 1); paint(); });
        el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
            const k = b.dataset.add;
            list(k).push(k === 'hosting' ? { key: '', name: 'Nouveau service', monthly: 0 } : { key: '', name: k === 'erp' ? 'Nouveau module' : 'Nouvelle ligne', price: 0 });
            paint();
        });
        el.querySelector('#qc-save').onclick = async (e) => {
            e.target.disabled = true;
            try { c = await api('PUT', { catalog: c }); paint(); window.showToast?.('Grille de prix enregistrée', 'success'); }
            catch (err) { window.showToast?.(`Erreur : ${err.message}`, 'error'); e.target.disabled = false; }
        };
    }
    function repaintNote() {
        const h = c.harper, carte = h.modules.reduce((t, m) => t + (+m.monthly || 0), 0), carteSetup = h.modules.reduce((t, m) => t + (+m.setup || 0), 0);
        const n = el.querySelector('.qc-note');
        if (n) n.innerHTML = `À la carte : <b>${fmt(carte)} / mois</b> + ${fmt(carteSetup)} d'installation. Forfait : <b>${fmt(h.pack.monthly)} / mois</b> + ${fmt(h.pack.setup)}, soit <b>${fmt(carte - h.pack.monthly)} de moins par mois</b>.`;
    }
    paint();
}
