// Ventes › Paramètres : the Quasar feature catalog (every feature à la carte) the quote assistant prices from.
// settings/quote_catalog via /api/quotes/catalog. The assistant builds the packs itself.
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
.qcat .qc-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.qcat .qc-head h3{margin:0}
.qcat .qc-sub{color:var(--text-muted);font-size:13px;margin:6px 0 14px;line-height:1.5}
.qcat .qc-tools{display:flex;gap:8px;align-items:center}
.qcat .qc-search{width:220px;padding:6px 10px;font-size:13px}
.qcat details.qc-cat{background:var(--bg-dark);border:1px solid var(--border);border-radius:8px;margin-bottom:10px}
.qcat details.qc-cat>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:10px;padding:12px 14px;font-weight:600}
.qcat details.qc-cat>summary::-webkit-details-marker{display:none}
.qcat details.qc-cat>summary .material-icons{transition:transform .15s;color:var(--text-muted)}
.qcat details[open].qc-cat>summary .material-icons{transform:rotate(90deg)}
.qcat .qc-count{color:var(--text-muted);font-weight:400;font-size:12px}
.qcat .qc-from{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:12px;font-weight:400;color:var(--text-muted)}
.qcat .qc-from input{width:90px;padding:4px 6px;font-size:12px;text-align:right}
.qcat .qc-body{padding:0 14px 12px}
.qcat .qc-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,2fr) 104px 86px 96px 80px 54px 24px;gap:6px;align-items:start;padding:6px 0;border-top:1px solid var(--border)}
.qcat .qc-row.hd{border-top:0;font-size:11px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.04em;padding-bottom:2px}
.qcat .qc-row input,.qcat .qc-row select,.qcat .qc-row textarea{min-width:0;width:100%;padding:5px 7px;font-size:12.5px;box-sizing:border-box}
.qcat .qc-row textarea{resize:vertical;min-height:30px;line-height:1.35;font-family:inherit}
.qcat .qc-row input[type=number]{text-align:right}
.qcat .qc-texts{display:flex;flex-direction:column;gap:4px;min-width:0}
.qcat .qc-why{color:#e9d5a7}
.qcat .qc-row label{display:flex;align-items:center;gap:4px;font-size:11.5px;color:var(--text-muted);padding-top:6px}
.qcat .qc-row label input{width:auto}
.qcat .icon-btn{background:none;border:0;cursor:pointer;color:var(--text-muted);padding:4px 0 0}
.qcat .icon-btn:hover{color:#e66}
.qcat .qc-packs{background:var(--bg-dark);border:1px solid var(--border);border-radius:8px;padding:14px;margin-top:14px}
.qcat .qc-packs h4{margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--gold,#d4af37)}
.qcat .qc-pack{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1.6fr) 90px 90px 90px 24px;gap:6px;align-items:center;margin-bottom:6px}
.qcat .qc-pack input{min-width:0;padding:5px 7px;font-size:12.5px}
.qcat .qc-pack small{grid-column:1/-1;color:var(--text-muted);font-size:11.5px;margin:-2px 0 4px}
.qcat .qc-hide{display:none}
@media (max-width:900px){.qcat .qc-row{grid-template-columns:1fr 1fr}.qcat .qc-row.hd{display:none}.qcat .qc-pack{grid-template-columns:1fr 1fr}}
/* Phones: the name of a category uses the line, its "from" price goes under it; each line item stacks */
@media (max-width:600px){
 .qcat.card{padding:14px 12px}.qcat .qc-head h3{font-size:1.15rem}
 .qcat .qc-tools{width:100%}.qcat .qc-search{flex:1;width:auto;min-width:0}
 .qcat details.qc-cat>summary{flex-wrap:wrap;gap:4px 8px;padding:12px 10px}
 .qcat details.qc-cat>summary>.material-icons{margin-right:-2px}
 .qcat .qc-from{margin-left:32px;flex-basis:100%;font-size:12px}
 .qcat .qc-from input{width:110px}
 .qcat .qc-body{padding:0 10px 10px}
 .qcat .qc-row{gap:6px;padding:10px 0}
 .qcat .qc-row>:first-child,.qcat .qc-row .qc-texts{grid-column:1/-1}
 .qcat .qc-packs{padding:12px 10px}
 .qcat .qc-pack>:first-child,.qcat .qc-pack>:nth-child(2){grid-column:1/-1}
}`;

export async function mountQuoteCatalog(el) {
    if (!document.getElementById('qcat-styles')) document.head.insertAdjacentHTML('beforeend', `<style id="qcat-styles">${STYLES}</style>`);
    el.innerHTML = '<div class="card qcat"><div class="text-muted">Chargement du catalogue…</div></div>';
    let c;
    try { c = await api('GET'); } catch (e) { el.innerHTML = `<div class="card qcat text-danger">Catalogue indisponible : ${esc(e.message)}</div>`; return; }
    const open = new Set();
    let dirty = false;

    const itemRow = (o, ci, ii) => {
        const mo = o.monthly != null;
        return `<div class="qc-row" data-ci="${ci}" data-ii="${ii}" data-text="${esc(`${o.name} ${o.desc} ${o.why || ''}`.toLowerCase())}">
            <input class="form-input" data-f="name" value="${esc(o.name)}" placeholder="Fonctionnalité" title="${o.key ? `Code : ${esc(o.key)}` : ''}">
            <div class="qc-texts"><textarea class="form-input" data-f="desc" rows="2" placeholder="Ce qui est inclus">${esc(o.desc)}</textarea>
                <textarea class="form-input qc-why" data-f="why" rows="2" placeholder="Pour le client : ce que ça change pour lui, sans jargon">${esc(o.why || '')}</textarea></div>
            <select class="form-input" data-f="type"><option value="once" ${mo || o.yearly ? '' : 'selected'}>Prix unique</option><option value="monthly" ${mo ? 'selected' : ''}>Mensuel</option><option value="yearly" ${!mo && o.yearly ? 'selected' : ''}>Annuel</option></select>
            <input class="form-input" type="number" min="0" data-f="amount" value="${mo ? o.monthly : o.price}" title="${mo ? 'Prix par mois' : o.yearly ? 'Prix par an' : 'Prix'}">
            <input class="form-input" data-f="unit" value="${esc(o.unit)}" placeholder="unité" title="Unité (forfait, page, heure, mois…)">
            <input class="form-input" type="number" min="0" data-f="setup" value="${o.setup || ''}" placeholder="—" title="Installation (frais uniques d'un service mensuel)" ${mo ? '' : 'disabled'}>
            <label title="Affiché « à partir de »"><input type="checkbox" data-f="from" ${o.from ? 'checked' : ''}>dès</label>
            <button class="icon-btn" data-del title="Retirer"><span class="material-icons" style="font-size:16px">close</span></button>
        </div>`;
    };

    function paint() {
        const total = c.categories.reduce((t, cat) => t + cat.items.length, 0);
        el.innerHTML = `<div class="card qcat">
            <div class="qc-head"><h3 class="text-gold">Catalogue des fonctionnalités</h3>
                <div class="qc-tools"><input class="form-input qc-search" placeholder="Chercher…"><button class="btn btn-sm btn-primary" id="qc-save">Enregistrer</button></div></div>
            <p class="qc-sub">${total} fonctionnalités à la carte, avant taxes. C'est la base tarifaire : l'assistant de soumission part de ces prix, compose les forfaits et affiche l'économie au client. Le prix « à partir de » de chaque catégorie est celui qu'on affiche sur le site. Distinct de la facturation Stripe de l'agent IA.</p>
            ${c.categories.map((cat, ci) => `<details class="qc-cat" data-cat="${ci}" ${open.has(ci) ? 'open' : ''}>
                <summary><span class="material-icons">chevron_right</span>${esc(cat.name)} <span class="qc-count">${cat.items.length}</span>
                    <span class="qc-from">site : à partir de <input class="form-input" type="number" min="0" data-from="${ci}" value="${cat.publicFrom || ''}" placeholder="—"> $</span></summary>
                <div class="qc-body">
                    <div class="qc-row hd"><span>Fonctionnalité</span><span>Inclus · pour le client</span><span>Type</span><span>Prix</span><span>Unité</span><span>Installation</span><span></span><span></span></div>
                    ${cat.items.map((o, ii) => itemRow(o, ci, ii)).join('')}
                    <button class="btn btn-xs" data-add="${ci}" style="margin-top:8px">+ Ajouter une fonctionnalité</button>
                </div></details>`).join('')}
            <div class="qc-packs"><h4>Forfaits</h4>
                <p class="qc-sub" style="margin-top:0">L'assistant compose les forfaits lui-même avec un rabais entre
                    <input class="form-input" type="number" min="0" max="90" data-pk="minDiscount" value="${c.packs.minDiscount}" style="width:60px;padding:3px 6px"> % et
                    <input class="form-input" type="number" min="0" max="90" data-pk="maxDiscount" value="${c.packs.maxDiscount}" style="width:60px;padding:3px 6px"> %.
                    Les forfaits de référence ci-dessous ont un prix fixe qu'il reprend tel quel.</p>
                ${c.packs.examples.map((e, pi) => packRow(e, pi)).join('')}
                <button class="btn btn-xs" data-addpack>+ Forfait de référence</button>
            </div></div>`;
        bind();
    }

    const byKey = () => Object.fromEntries(c.categories.flatMap(cat => cat.items.map(o => [o.key, o])));
    function packRow(e, pi) {
        const items = e.items.map(k => byKey()[k]).filter(Boolean);
        const once = items.reduce((t, o) => t + (o.yearly ? 0 : o.price || 0), 0), mo = items.reduce((t, o) => t + (o.monthly || 0), 0);
        const save = [once && e.price ? `${fmt(once - e.price)} de moins sur ${fmt(once)}` : '', mo && e.monthly ? `${fmt(mo - e.monthly)} / mois de moins sur ${fmt(mo)}` : ''].filter(Boolean).join(' · ');
        return `<div class="qc-pack" data-pi="${pi}">
            <input class="form-input" data-p="name" value="${esc(e.name)}" placeholder="Nom du forfait">
            <input class="form-input" data-p="items" value="${esc(e.items.join(', '))}" placeholder="codes : host_site, host_maint" title="Codes des fonctionnalités, séparés par des virgules">
            <input class="form-input" type="number" min="0" data-p="price" value="${e.price || ''}" placeholder="unique" title="Prix unique du forfait">
            <input class="form-input" type="number" min="0" data-p="monthly" value="${e.monthly || ''}" placeholder="/ mois" title="Prix mensuel du forfait">
            <input class="form-input" type="number" min="0" data-p="setup" value="${e.setup || ''}" placeholder="install." title="Installation du forfait">
            <button class="icon-btn" data-delpack title="Retirer"><span class="material-icons" style="font-size:16px">close</span></button>
            <small>${items.map(o => esc(o.name)).join(' + ') || 'Aucun code reconnu'}${save ? ` — ${save}` : ''}</small>
        </div>`;
    }

    function bind() {
        el.querySelectorAll('details.qc-cat').forEach(d => d.ontoggle = () => { const ci = +d.dataset.cat; d.open ? open.add(ci) : open.delete(ci); });
        el.querySelectorAll('[data-from]').forEach(inp => { inp.onclick = (e) => e.stopPropagation(); inp.oninput = () => { c.categories[+inp.dataset.from].publicFrom = Number(inp.value) || 0; dirty = true; }; });
        el.querySelectorAll('.qc-row[data-ci]').forEach(row => {
            const o = c.categories[+row.dataset.ci].items[+row.dataset.ii];
            row.querySelectorAll('[data-f]').forEach(inp => inp.oninput = inp.onchange = () => {
                dirty = true;
                const f = inp.dataset.f;
                if (f === 'name' || f === 'desc' || f === 'why' || f === 'unit') o[f] = inp.value;
                else if (f === 'from') o.from = inp.checked;
                else if (f === 'setup') o.setup = Number(inp.value) || 0;
                else if (f === 'amount') { if (o.monthly != null) o.monthly = Number(inp.value) || 0; else o.price = Number(inp.value) || 0; }
                else if (f === 'type') {
                    const v = o.monthly ?? o.price ?? 0;
                    const word = { once: 'forfait', monthly: 'mois', yearly: 'an' };
                    if (['forfait', 'mois', 'an'].includes(o.unit)) o.unit = word[inp.value];
                    delete o.yearly;
                    if (inp.value === 'monthly') { delete o.price; o.monthly = v; }
                    else { delete o.monthly; delete o.setup; o.price = v; if (inp.value === 'yearly') o.yearly = true; }
                    paint();
                }
            });
            row.querySelector('[data-del]').onclick = () => { c.categories[+row.dataset.ci].items.splice(+row.dataset.ii, 1); dirty = true; paint(); };
        });
        el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { const ci = +b.dataset.add; c.categories[ci].items.push({ key: '', name: '', desc: '', price: 0, unit: 'forfait' }); open.add(ci); dirty = true; paint(); el.querySelector(`.qc-row[data-ci="${ci}"]:last-of-type input`)?.focus(); });
        el.querySelectorAll('[data-pk]').forEach(inp => inp.oninput = () => { c.packs[inp.dataset.pk] = Number(inp.value) || 0; dirty = true; });
        el.querySelectorAll('.qc-pack').forEach(row => {
            const e = c.packs.examples[+row.dataset.pi];
            row.querySelectorAll('[data-p]').forEach(inp => inp.onchange = () => {
                const f = inp.dataset.p; dirty = true;
                if (f === 'name') e.name = inp.value;
                else if (f === 'items') e.items = inp.value.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
                else e[f] = Number(inp.value) || 0;
                row.outerHTML = packRow(e, +row.dataset.pi); bind();
            });
            row.querySelector('[data-delpack]').onclick = () => { c.packs.examples.splice(+row.dataset.pi, 1); dirty = true; paint(); };
        });
        el.querySelector('[data-addpack]').onclick = () => { c.packs.examples.push({ name: 'Nouveau forfait', items: [] }); dirty = true; paint(); };
        const search = el.querySelector('.qc-search');
        search.oninput = () => {
            const q = search.value.trim().toLowerCase();
            el.querySelectorAll('details.qc-cat').forEach(d => {
                let hits = 0;
                d.querySelectorAll('.qc-row[data-ci]').forEach(r => { const ok = !q || r.dataset.text.includes(q); r.classList.toggle('qc-hide', !ok); hits += ok; });
                d.classList.toggle('qc-hide', !!q && !hits);
                if (q && hits) d.open = true;
            });
        };
        el.querySelector('#qc-save').onclick = async (ev) => {
            ev.target.disabled = true;
            try { c = await api('PUT', { catalog: c }); dirty = false; paint(); window.showToast?.('Catalogue enregistré', 'success'); }
            catch (err) { window.showToast?.(`Erreur : ${err.message}`, 'error'); ev.target.disabled = false; }
        };
    }
    window.addEventListener('beforeunload', (e) => { if (dirty && el.isConnected) { e.preventDefault(); e.returnValue = ''; } });
    paint();
}
