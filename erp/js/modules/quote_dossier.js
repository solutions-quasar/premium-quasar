/**
 * Client dossier panel of the quote editor (ERP › Sales › Quotes).
 *
 * The dossier turns the quote into a plan for the client ("you want these results, here is how we get there"):
 * headline, their situation, what holds them back, the results they want, the strategy in 2–3 phases (with AI images),
 * and optionally their demo (site + software) with the measured facts of their current presence.
 * Each quote line also gets a "benefit" sentence and a phase (edited on the line itself, see quote_editor.js).
 *
 * The panel lives in its own element and handles its own events; it edits q.dossier / q.items and calls onChange().
 */
import { db } from '../firebase-config.js';
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { erpConfirm } from '../services/uiService.js';

const isEn = () => localStorage.getItem('erp_lang') === 'en';
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICONS = ['phone_in_talk', 'event_available', 'trending_up', 'language', 'speed', 'forum', 'hub', 'devices', 'shield', 'star', 'groups', 'schedule', 'search', 'payments', 'auto_awesome', 'support_agent', 'storefront', 'rocket_launch', 'visibility', 'handshake', 'insights', 'notifications_active'];
const PUBLIC_SITE = 'https://solutionsquasar.ca';

export const DOSSIER_STYLES = `
.qd-card { background:linear-gradient(180deg, rgba(223,165,58,.06), transparent 140px), var(--bg-card, #121418); border:1px solid rgba(223,165,58,.35); border-radius:16px; padding:18px; }
.qd-empty { display:flex; gap:16px; align-items:center; flex-wrap:wrap; }
.qd-empty p { margin:4px 0 0; color:var(--text-muted, #94a3b8); font-size:.86rem; line-height:1.5; max-width:520px; }
.qd-sec { border-top:1px solid var(--border, #2d3139); margin-top:14px; padding-top:14px; }
.qd-sec > .qe-h { margin-bottom:8px; }
.qd-head { font-size:1.25rem; font-weight:800; letter-spacing:-.3px; }
.qd-row { display:flex; gap:8px; align-items:flex-start; margin-bottom:8px; }
.qd-row .grow { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
.qd-ico { width:46px; height:40px; border-radius:10px; border:1px solid var(--border, #2d3139); background:var(--bg-dark, #0d0f12); color:var(--gold, #dfa53a); font-family:'Material Icons'; font-size:20px; cursor:pointer; flex-shrink:0; }
.qd-phase { display:grid; grid-template-columns:120px 1fr auto; gap:12px; align-items:start; padding:10px; border:1px solid var(--border, #2d3139); border-radius:12px; margin-bottom:8px; }
.qd-img { width:120px; aspect-ratio:3/2; border-radius:10px; background:#0d0f12 center/cover no-repeat; border:1px dashed var(--border, #2d3139); display:flex; align-items:center; justify-content:center; color:#5b6270; font-size:.7rem; text-align:center; position:relative; overflow:hidden; }
.qd-img.has { border-style:solid; }
.qd-img.busy::after { content:''; position:absolute; inset:0; background:rgba(0,0,0,.55) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 50 50'%3E%3Ccircle cx='25' cy='25' r='20' fill='none' stroke='%23dfa53a' stroke-width='5' stroke-dasharray='80 50'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 25 25' to='360 25 25' dur='.9s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/svg%3E") center no-repeat; }
.qd-cover { display:grid; grid-template-columns:220px 1fr; gap:14px; align-items:center; }
.qd-cover .qd-img { width:220px; }
.qd-demo { display:flex; gap:12px; align-items:center; padding:10px; border:1px solid var(--border, #2d3139); border-radius:12px; }
.qd-demo .qd-img { width:96px; }
.qd-facts { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }
.qd-facts span { font-size:.72rem; border:1px solid var(--border, #2d3139); border-radius:999px; padding:2px 8px; color:var(--text-muted, #94a3b8); }
.qd-small { font-size:.76rem; color:var(--text-muted, #94a3b8); }
.qd-busy { opacity:.6; pointer-events:none; }
.qe-benefit { display:flex; align-items:center; gap:6px; margin:2px 0 0 8px; }
.qe-benefit .material-icons { font-size:16px; color:var(--gold, #dfa53a); }
.qe-benefit input { flex:1; font-size:.84rem; color:#e9d5a7; padding:4px 6px; }
.qe-benefit select { background:var(--bg-dark, #0d0f12); color:var(--text-muted, #94a3b8); border:1px solid var(--border, #2d3139); border-radius:8px; font-size:.72rem; padding:3px 6px; max-width:170px; }
@media (max-width: 640px) { .qd-phase, .qd-cover { grid-template-columns:1fr; } .qd-cover .qd-img, .qd-img { width:100%; }
  /* Phones: step title on its own line, duration under it; the remove button in the corner */
  .qd-phase { position:relative; padding:10px 8px; gap:8px; }
  .qd-phase > .qe-x { position:absolute; top:6px; right:6px; background:rgba(0,0,0,.55); }
  .qd-pt { flex-direction:column; }
  .qd-phase .qd-img { aspect-ratio:21/9; }
  .qd-cover .qd-img { aspect-ratio:16/9; }
  .qd-pt input { max-width:none !important; width:100%; }
  .qd-row { flex-wrap:wrap; }
  .qd-demo { flex-wrap:wrap; }
}
`;

/** Demo → the snapshot kept on the quote (the client page never reads the demos collection). */
function demoSnapshot(d) {
    const p = d.presence || {};
    return {
        id: d.id, slug: d.slug, name: d.clinicName || '', url: `${PUBLIC_SITE}/d/${d.slug}`, erpUrl: `${PUBLIC_SITE}/d/${d.slug}/erp`,
        image: d.heroImage || (d.gallery || [])[0] || '',
        presence: (p.pagespeed || p.google || p.website) ? {
            score: p.pagespeed?.score ?? null, lcp: p.pagespeed?.lcp || null,
            rating: p.google?.rating || null, reviews: p.google?.reviews ?? null,
            chat: p.website ? !!p.website.chat : null, booking: p.website ? !!p.website.onlineBooking : null
        } : null
    };
}

/**
 * @param {HTMLElement} el   container (re-rendered on each paint)
 * @param {object} q         the quote being edited
 * @param {{ onChange: Function, onLines: Function, apiBase: string, getToken: Function, flush: Function }} ctx
 */
export function mountDossier(el, q, ctx) {
    let busy = '', demos = null;
    const imgBusy = new Set();
    const d = () => q.dossier;

    function paint() {
        const x = d();
        if (!x) {
            el.innerHTML = `<div class="qd-card"><div class="qd-empty">
                <span class="material-icons" style="font-size:2.2rem; color:var(--gold, #dfa53a);">auto_stories</span>
                <div style="flex:1; min-width:220px;"><b>${L('Dossier client', 'Client dossier')}</b>
                    <p>${L('Présentez la soumission comme un vrai plan : les résultats que le client veut, la stratégie en étapes illustrées, et ce que chaque élément change pour lui. Les détails techniques restent disponibles, repliés.', 'Present the quote as a real plan: the results the client wants, the strategy in illustrated steps, and what each item changes for them. Technical details stay available, folded.')}</p></div>
                <button class="qe-btn main" data-d="write" ${busy ? 'disabled' : ''}><span class="material-icons ${busy === 'write' ? 'rotating' : ''}">${busy === 'write' ? 'refresh' : 'auto_awesome'}</span>${busy === 'write' ? L('Rédaction…', 'Writing…') : L('Rédiger avec l\'IA', 'Write with AI')}</button>
            </div></div>`;
            return;
        }
        const img = (slot, label) => {
            const url = x.images?.[slot];
            return `<div class="qd-img ${url ? 'has' : ''} ${imgBusy.has(slot) ? 'busy' : ''}" style="${url ? `background-image:url('${esc(url)}')` : ''}">${url ? '' : esc(label)}</div>`;
        };
        const facts = (p) => !p ? '' : `<div class="qd-facts">${[
            p.score != null && L(`Vitesse mobile ${p.score}/100`, `Mobile speed ${p.score}/100`),
            p.lcp && L(`Affichage ${p.lcp}`, `Shows in ${p.lcp}`),
            p.rating && `${p.rating}★ · ${p.reviews || 0} ${L('avis', 'reviews')}`,
            p.chat === false && L('Pas de clavardage', 'No chat'),
            p.booking === false && L('Pas de réservation en ligne', 'No online booking')
        ].filter(Boolean).map(f => `<span>${esc(f)}</span>`).join('')}</div>`;
        el.innerHTML = `<div class="qd-card ${busy === 'write' ? 'qd-busy' : ''}">
            <div class="qe-h"><span class="material-icons" style="color:var(--gold, #dfa53a); font-size:1.1rem;">auto_stories</span><span>${L('Dossier client', 'Client dossier')}</span>
                <button class="qe-link" data-d="rewrite">${busy === 'write' ? L('Rédaction…', 'Writing…') : L('Réécrire avec l\'IA', 'Rewrite with AI')}</button>
                <button class="qe-x" data-d="remove" title="${L('Retirer le dossier (la page client redevient une soumission simple)', 'Remove the dossier (the client page goes back to a plain quote)')}"><span class="material-icons" style="font-size:16px;">close</span></button></div>

            <div class="qd-cover">
                ${img('cover', L('Image de couverture', 'Cover image'))}
                <div>
                    <span class="qe-lbl">${L('Titre du dossier (le résultat visé)', 'Dossier title (the result they want)')}</span>
                    <input class="qe-in qe-field qd-head" data-dk="headline" value="${esc(x.headline || '')}" placeholder="${L('Votre plan pour ne plus perdre un seul client', 'Your plan to never miss a customer again')}">
                    <div style="display:flex; gap:8px; align-items:center; margin-top:10px; flex-wrap:wrap;">
                        <button class="qe-btn" data-d="images" ${imgBusy.size || !q.id ? 'disabled' : ''}><span class="material-icons">add_photo_alternate</span>${Object.keys(x.images || {}).length ? L('Régénérer les images', 'Regenerate images') : L('Générer les images', 'Generate images')}</button>
                        <span class="qd-small">${!q.id ? L('Enregistrez d\'abord la soumission.', 'Save the quote first.') : L(`IA · couverture + ${(x.phases || []).length} étape(s) · ≈ ${(0.04 + 0.005 * (x.phases || []).length).toFixed(2).replace('.', ',')} $`, `AI · cover + ${(x.phases || []).length} step(s) · ≈ $${(0.04 + 0.005 * (x.phases || []).length).toFixed(2)}`)}</span>
                    </div>
                </div>
            </div>

            <div class="qd-sec"><div class="qe-h"><span>${L('Sa situation (ce qu\'il nous a dit)', 'Their situation (what they told us)')}</span></div>
                <textarea class="qe-ta qe-field" data-dk="situation" rows="2">${esc(x.situation || '')}</textarea>
                <div class="qe-h" style="margin-top:10px;"><span>${L('Ce qui le freine aujourd\'hui · une idée par ligne', 'What holds them back today · one per line')}</span></div>
                <textarea class="qe-ta qe-field" data-dk="challenges" rows="2">${esc((x.challenges || []).join('\n'))}</textarea></div>

            <div class="qd-sec"><div class="qe-h"><span>${L('Les résultats visés', 'The results they want')}</span></div>
                ${(x.goals || []).map((g, i) => `<div class="qd-row" data-g="${i}">
                    <button class="qd-ico" data-d="icon" title="${L('Changer l\'icône', 'Change icon')}">${esc(g.icon || 'auto_awesome')}</button>
                    <div class="grow"><input class="qe-in qe-field" data-gk="title" value="${esc(g.title)}" placeholder="${L('Plus aucun appel manqué', 'No more missed calls')}" style="font-weight:700;">
                        <textarea class="qe-ta" data-gk="text" rows="1" placeholder="${L('Le résultat et comment le système l\'apporte', 'The result and how the system delivers it')}">${esc(g.text)}</textarea></div>
                    <button class="qe-x" data-d="delGoal"><span class="material-icons" style="font-size:16px;">close</span></button></div>`).join('')}
                ${(x.goals || []).length < 4 ? `<div class="qe-add" style="margin-top:4px;"><button data-d="addGoal"><span class="material-icons">add</span>${L('Résultat', 'Result')}</button></div>` : ''}</div>

            <div class="qd-sec"><div class="qe-h"><span>${L('La stratégie · étapes', 'The strategy · steps')}</span></div>
                ${(x.phases || []).map((p, i) => `<div class="qd-phase" data-p="${i}">
                    ${img(`phase${i}`, L(`Image étape ${i + 1}`, `Step ${i + 1} image`))}
                    <div style="display:flex; flex-direction:column; gap:4px; min-width:0;">
                        <div class="qd-pt" style="display:flex; gap:6px;"><input class="qe-in qe-field" data-pk="title" value="${esc(p.title)}" placeholder="${L(`Étape ${i + 1}`, `Step ${i + 1}`)}" style="font-weight:700;"><input class="qe-in qe-field" data-pk="duration" value="${esc(p.duration)}" placeholder="${L('Semaines 1 à 3', 'Weeks 1–3')}" style="max-width:150px;"></div>
                        <textarea class="qe-ta" data-pk="outcome" rows="1" placeholder="${L('Ce que cette étape change pour le client', 'What this step changes for the client')}">${esc(p.outcome)}</textarea>
                        <div class="qd-small">${q.items.filter(it => Number(it.phase) === i).map(it => esc(String(it.desc || '').split('\n')[0])).join(' · ') || L('Aucune ligne dans cette étape (choisissez l\'étape sur chaque ligne).', 'No line in this step (pick the step on each line).')}</div>
                    </div>
                    <button class="qe-x" data-d="delPhase" title="${L('Retirer l\'étape', 'Remove step')}"><span class="material-icons" style="font-size:16px;">close</span></button></div>`).join('')}
                ${(x.phases || []).length < 3 ? `<div class="qe-add" style="margin-top:4px;"><button data-d="addPhase"><span class="material-icons">add</span>${L('Étape', 'Step')}</button></div>` : ''}</div>

            <div class="qd-sec"><div class="qe-h"><span>${L('Sa démo (site + logiciel)', 'Their demo (site + software)')}</span></div>
                ${x.demo ? `<div class="qd-demo">${x.demo.image ? `<div class="qd-img has" style="background-image:url('${esc(x.demo.image)}')"></div>` : ''}
                    <div style="flex:1; min-width:0;"><b>${esc(x.demo.name)}</b><div class="qd-small">${esc(x.demo.url.replace(/^https?:\/\//, ''))}</div>${facts(x.demo.presence)}
                    ${x.demo.presence ? '' : `<div class="qd-small" style="margin-top:4px;">${L('Pas d\'audit de présence pour cette démo : les chiffres actuels ne seront pas affichés.', 'No presence audit for this demo: current numbers will not be shown.')}</div>`}</div>
                    <button class="qe-x" data-d="unlinkDemo" title="${L('Retirer', 'Remove')}"><span class="material-icons" style="font-size:16px;">close</span></button></div>`
                : `<button class="qe-btn" data-d="linkDemo"><span class="material-icons">web</span>${L('Lier une démo', 'Link a demo')}</button> <span class="qd-small">${L('Le client voit son nouveau site et son logiciel, et les chiffres mesurés de sa présence actuelle.', 'The client sees their new site and software, and the measured facts of their current presence.')}</span>`}
            </div>
        </div>`;
        el.querySelectorAll('.qe-ta').forEach(ta => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; });
    }

    async function api(path, body) {
        const res = await fetch(`${ctx.apiBase}/api/quotes${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await ctx.getToken()}` }, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    }

    async function write() {
        if (!q.items.length) return window.showToast?.(L('Ajoutez d\'abord les lignes de la soumission.', 'Add the quote lines first.'), 'error');
        busy = 'write'; paint();
        try {
            const demo = q.dossier?.demo || q.demoLink || null;
            const r = await api('/dossier/write', { quote: { ...ctx.getQuote(), dossier: demo ? { demo } : null } });
            q.dossier = { ...r.dossier, images: q.dossier?.images || {}, demo };
            r.items.forEach((x, i) => { if (q.items[i]) { q.items[i].benefit = x.benefit; q.items[i].phase = x.phase; } });
            window.showToast?.(L('Dossier rédigé. Relisez-le et générez les images.', 'Dossier written. Review it and generate the images.'), 'success');
        } catch (e) { window.showToast?.(e.message, 'error'); }
        busy = ''; paint(); ctx.onLines(); ctx.onChange();
    }

    async function images() {
        await ctx.flush();
        const slots = ['cover', ...(d().phases || []).map((_, i) => `phase${i}`)];
        slots.forEach(s => imgBusy.add(s)); paint();
        let failed = 0;
        await Promise.all(slots.map(async (slot) => {
            try {
                const r = await api(`/${q.id}/dossier/image`, { slot });
                q.dossier.images = { ...(q.dossier.images || {}), [slot]: r.url };
            } catch (e) { failed++; console.warn('[Dossier] image', slot, e.message); }
            imgBusy.delete(slot); paint();
        }));
        ctx.onChange();
        window.showToast?.(failed ? L(`${failed} image(s) n'ont pas pu être générées. Réessayez.`, `${failed} image(s) could not be generated. Try again.`) : L('Images prêtes.', 'Images ready.'), failed ? 'error' : 'success');
    }

    async function linkDemo(anchor) {
        if (!demos) {
            const snap = await getDocs(collection(db, 'demos'));
            demos = snap.docs.map(x => ({ id: x.id, ...x.data() })).filter(x => x.slug).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        }
        const term = `${q.clientCompany || ''} ${q.clientName || ''}`.toLowerCase();
        const score = (x) => String(x.clinicName || '').toLowerCase().split(/\W+/).filter(w => w.length > 3 && term.includes(w)).length;
        const list = [...demos].sort((a, b) => score(b) - score(a));
        const ov = document.createElement('div');
        ov.className = 'qe-modal';
        ov.innerHTML = `<div class="qe-dlg"><h3>${L('Lier une démo', 'Link a demo')}</h3>
            <input class="qe-in" id="qd-f" placeholder="${L('Filtrer…', 'Filter…')}" style="margin-bottom:10px;">
            <div class="qe-pick">${list.map(x => `<button data-id="${x.id}"><b>${esc(x.clinicName || x.slug)}</b><small>/d/${esc(x.slug)}${x.presence ? L(' · audit de présence ✓', ' · presence audit ✓') : ''}</small></button>`).join('') || `<div class="qd-small">${L('Aucune démo.', 'No demo.')}</div>`}</div>
            <div style="margin-top:16px; padding-top:14px; border-top:1px solid var(--border, #2d3139);">
                <b style="font-size:.9rem;">${L('Ou une démo hébergée ailleurs', 'Or a demo hosted elsewhere')}</b>
                <div class="qd-small" style="margin:2px 0 8px;">${L('GitHub Pages, Netlify… Collez les adresses : le client les ouvre depuis son dossier.', 'GitHub Pages, Netlify… Paste the addresses: the client opens them from their dossier.')}</div>
                <input class="qe-in" id="qd-x-url" placeholder="${L('Adresse du site · https://…', 'Website address · https://…')}" style="margin-bottom:6px;">
                <input class="qe-in" id="qd-x-erp" placeholder="${L('Adresse du logiciel (facultatif) · https://…', 'Software address (optional) · https://…')}" style="margin-bottom:6px;">
                <input class="qe-in" id="qd-x-img" placeholder="${L('Image (facultatif) · https://… sinon un aperçu du site', 'Image (optional) · https://… otherwise a preview of the site')}">
                <div class="qd-small" id="qd-x-err" style="color:#f87171; margin-top:6px; display:none;"></div>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;"><button class="qe-btn" data-x>${L('Fermer', 'Close')}</button><button class="qe-btn main" data-ext>${L('Lier ces adresses', 'Link these addresses')}</button></div></div>`;
        document.body.appendChild(ov);
        const close = () => ov.remove();
        ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
        ov.querySelector('[data-x]').addEventListener('click', close);
        const f = ov.querySelector('#qd-f'); f.focus();
        f.addEventListener('input', () => ov.querySelectorAll('[data-id]').forEach(b => { b.style.display = b.textContent.toLowerCase().includes(f.value.toLowerCase()) ? '' : 'none'; }));
        ov.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => {
            q.dossier.demo = demoSnapshot(demos.find(x => x.id === b.dataset.id));
            close(); paint(); ctx.onChange();
        }));
        // A demo built outside Quasar (e.g. GitHub Pages): just its addresses
        ov.querySelector('[data-ext]').addEventListener('click', () => {
            const val = (id) => ov.querySelector(id).value.trim();
            const ok = (u) => !u || /^https:\/\/[^\s"'<>]+$/i.test(u);
            const url = val('#qd-x-url'), erpUrl = val('#qd-x-erp'), image = val('#qd-x-img');
            const err = ov.querySelector('#qd-x-err');
            if (!url || !ok(url) || !ok(erpUrl) || !ok(image)) {
                err.textContent = L('Entrez des adresses complètes qui commencent par https://', 'Enter full addresses starting with https://');
                err.style.display = 'block'; return;
            }
            q.dossier.demo = { external: true, name: q.clientCompany || q.clientName || '', url, erpUrl, image, presence: null };
            close(); paint(); ctx.onChange();
        });
    }

    function pickIcon(btn, i) {
        document.querySelector('.qe-menu')?.remove();
        const m = document.createElement('div');
        m.className = 'qe-menu';
        m.style.cssText += 'display:grid; grid-template-columns:repeat(6, 40px); gap:4px; min-width:0;';
        m.innerHTML = ICONS.map(ic => `<button data-ic="${ic}" style="padding:8px; justify-content:center;" title="${ic}"><span class="material-icons" style="color:var(--gold, #dfa53a);">${ic}</span></button>`).join('');
        document.body.appendChild(m);
        const r = btn.getBoundingClientRect();
        m.style.top = `${Math.min(window.innerHeight - m.offsetHeight - 8, r.bottom + 6)}px`; m.style.left = `${r.left}px`;
        const off = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off, true); } };
        setTimeout(() => document.addEventListener('mousedown', off, true));
        m.querySelectorAll('[data-ic]').forEach(b => b.addEventListener('click', () => { q.dossier.goals[i].icon = b.dataset.ic; m.remove(); document.removeEventListener('mousedown', off, true); paint(); ctx.onChange(); }));
    }

    el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-d]');
        if (!b) return;
        const g = b.closest('[data-g]'), p = b.closest('[data-p]');
        switch (b.dataset.d) {
            case 'write': return write();
            case 'rewrite':
                if (busy) return;
                if (!await erpConfirm(L('Réécrire le titre, la situation, les résultats, les étapes et le bénéfice de chaque ligne ? Vos modifications du dossier seront remplacées (les images et la démo restent).', 'Rewrite the title, situation, results, steps and the benefit of each line? Your dossier edits will be replaced (images and demo stay).'))) return;
                return write();
            case 'remove':
                if (!await erpConfirm(L('Retirer le dossier client ? La page du client redevient une soumission simple.', 'Remove the client dossier? The client page goes back to a plain quote.'))) return;
                q.dossier = null; q.items.forEach(it => { delete it.benefit; delete it.phase; });
                paint(); ctx.onLines(); return ctx.onChange();
            case 'images': return images();
            case 'linkDemo': return linkDemo(b);
            case 'unlinkDemo': q.dossier.demo = null; paint(); return ctx.onChange();
            case 'icon': return pickIcon(b, +g.dataset.g);
            case 'addGoal': (q.dossier.goals ||= []).push({ icon: 'auto_awesome', title: '', text: '' }); paint(); return el.querySelector(`[data-g="${q.dossier.goals.length - 1}"] [data-gk=title]`)?.focus();
            case 'delGoal': q.dossier.goals.splice(+g.dataset.g, 1); paint(); return ctx.onChange();
            case 'addPhase': (q.dossier.phases ||= []).push({ title: '', outcome: '', duration: '' }); paint(); ctx.onLines(); return el.querySelector(`[data-p="${q.dossier.phases.length - 1}"] [data-pk=title]`)?.focus();
            case 'delPhase': {
                const i = +p.dataset.p;
                q.dossier.phases.splice(i, 1);
                // Images and lines follow their step
                const imgs = { ...(q.dossier.images || {}) };
                for (let k = i; k < 3; k++) { if (imgs[`phase${k + 1}`]) imgs[`phase${k}`] = imgs[`phase${k + 1}`]; else delete imgs[`phase${k}`]; }
                q.dossier.images = imgs;
                q.items.forEach(it => { const n = Number(it.phase); if (Number.isInteger(n) && n >= i) it.phase = Math.max(0, n - 1); });
                paint(); ctx.onLines(); return ctx.onChange();
            }
        }
    });
    el.addEventListener('input', (e) => {
        const t = e.target;
        if (t.matches('.qe-ta')) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; }
        if (t.dataset.dk === 'challenges') q.dossier.challenges = t.value.split('\n').map(s => s.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
        else if (t.dataset.dk) q.dossier[t.dataset.dk] = t.value;
        else if (t.dataset.gk) q.dossier.goals[+t.closest('[data-g]').dataset.g][t.dataset.gk] = t.value;
        else if (t.dataset.pk) { q.dossier.phases[+t.closest('[data-p]').dataset.p][t.dataset.pk] = t.value; if (t.dataset.pk === 'title') ctx.onLinesSoft?.(); }
        else return;
        ctx.onChange();
    });
    paint();
    return { paint };
}
