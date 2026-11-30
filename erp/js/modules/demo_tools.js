/**
 * Demo editor tools (ERP › Démos Web › demo editor header):
 *  - Photos IA: photos made for the demo open in the editor (hero, about, each service, gallery), from the form's
 *    current values; they go into the form (POST /api/demos/images/draft), the team saves.
 *  - Audit IA: what to fix before sending the demo to the prospect (POST /api/demos/audit). Each point opens its
 *    section, or hands its fix to the demo assistant.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const https = (u) => /^https:\/\//.test(u || '');

function overlay(width, html) {
    const ov = document.createElement('div');
    ov.className = 'crm-modal-overlay';
    ov.style.cssText = 'z-index:10050; background:rgba(0,0,0,.72); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;';
    ov.innerHTML = `<div class="card" style="width:min(${width}px,100%); max-height:calc(100dvh - 32px); display:flex; flex-direction:column; padding:0; background:var(--bg-card); overflow:hidden;">${html}</div>`;
    document.body.appendChild(ov);
    return ov;
}
const head = (icon, title, sub) => `<div style="padding:20px 22px 12px; display:flex; gap:12px; align-items:flex-start;">
    <span class="material-icons" style="color:var(--gold); background:rgba(223,165,58,.1); border-radius:10px; padding:8px;">${icon}</span>
    <div style="flex:1;"><h3 style="margin:0; font-size:1.08rem;">${title}</h3>${sub ? `<p class="text-muted text-sm" style="margin:4px 0 0; line-height:1.5;">${sub}</p>` : ''}</div></div>`;

/**
 * ctx: { L, token, apiRoot, getDemo: () => demo (form values), applyDemo: (demo) => void (re-renders the editor) }
 */
export function openEditorPhotos(ctx) {
    const { L } = ctx;
    const d = ctx.getDemo();
    const urls = [d.heroImage, d.aboutImage, ...(d.services || []).map(s => s.image)].filter(Boolean);
    const dup = (u) => !u || urls.filter(x => x === u).length > 1;
    const slots = [
        { slot: 'hero', label: L('Photo d’accueil (pleine largeur)', 'Hero photo (full width)'), url: d.heroImage, cost: 0.04 },
        { slot: 'about', label: L('Section À propos', 'About section'), url: d.aboutImage, cost: 0.005 },
        ...(d.services || []).map((s, i) => ({ slot: `service:${i}`, label: `${L('Service', 'Service')} · ${s.title_fr || s.title || i + 1}`, url: s.image, cost: 0.005 })),
        { slot: 'gallery', label: L('Galerie : une photo de plus', 'Gallery: one more photo'), url: '', cost: 0.005 }
    ].map(x => ({ ...x, on: x.slot !== 'gallery' && (dup(x.url) || !https(x.url)) }));
    const ov = overlay(620, `${head('add_photo_alternate', L('Photos IA', 'AI photos'), L('Photos d’ambiance générées pour cette démo : lieux, équipement, matériaux, jamais de faux employés ni de faux clients. Elles vont dans le formulaire : relisez, puis enregistrez.', 'Mood photos generated for this demo: places, equipment, materials, never fake staff or customers. They go into the form: review, then save.'))}
        <div style="padding:0 22px; overflow-y:auto; display:flex; flex-direction:column; gap:8px;">
            ${slots.map((x, i) => `<label style="display:flex; align-items:center; gap:12px; padding:8px; border:1px solid var(--border); border-radius:10px; cursor:pointer;">
                <input type="checkbox" data-i="${i}" ${x.on ? 'checked' : ''} style="width:18px; height:18px; accent-color:var(--gold);">
                <span data-thumb="${i}" style="width:72px; height:48px; border-radius:6px; flex-shrink:0; background:rgba(255,255,255,.05) center/cover no-repeat; ${https(x.url) ? `background-image:url('${esc(x.url)}')` : ''}"></span>
                <span style="flex:1; min-width:0;"><span style="display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(x.label)}</span>
                <small class="text-muted" data-st="${i}">${x.slot === 'gallery' ? L('Ajoute une photo', 'Adds a photo') : !https(x.url) ? L('Aucune photo', 'No photo') : dup(x.url) ? L('Photo répétée ailleurs', 'Photo repeated elsewhere') : L('Photo actuelle', 'Current photo')}</small></span>
            </label>`).join('')}
        </div>
        <div style="padding:14px 22px 18px; display:flex; gap:10px; justify-content:flex-end; align-items:center; border-top:1px solid var(--border); margin-top:14px;">
            <span class="text-sm text-muted" data-count style="margin-right:auto;"></span>
            <button type="button" class="btn btn-secondary" data-x>${L('Fermer', 'Close')}</button>
            <button type="button" class="btn btn-primary" data-go style="display:flex; align-items:center; gap:6px;"><span class="material-icons" style="font-size:18px;">auto_awesome</span> ${L('Générer', 'Generate')}</button>
        </div>`);
    const boxes = [...ov.querySelectorAll('input[data-i]')];
    const count = () => { const on = boxes.filter(b => b.checked).map(b => slots[b.dataset.i]); const c = on.reduce((t, x) => t + x.cost, 0); ov.querySelector('[data-count]').textContent = on.length ? L(`${on.length} photo${on.length > 1 ? 's' : ''} · ~${c.toFixed(2).replace('.', ',')} $`, `${on.length} photo${on.length > 1 ? 's' : ''} · ~$${c.toFixed(2)}`) : ''; };
    boxes.forEach(b => b.onchange = count); count();
    let running = false;
    const close = () => { if (!running) ov.remove(); };
    ov.querySelector('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    ov.querySelector('[data-go]').onclick = async (e) => {
        const todo = boxes.filter(b => b.checked).map(b => Number(b.dataset.i));
        if (!todo.length) return;
        running = true;
        const go = e.currentTarget; go.disabled = true; ov.querySelector('[data-x]').disabled = true; boxes.forEach(b => b.disabled = true);
        go.innerHTML = `<span class="material-icons rotating" style="font-size:18px;">sync</span> ${L('Génération…', 'Generating…')}`;
        const made = {};
        const demo = ctx.getDemo();
        const run = async (i) => {
            const st = ov.querySelector(`[data-st="${i}"]`);
            st.style.color = 'var(--gold)'; st.textContent = L('Génération… (20 à 40 s)', 'Generating… (20 to 40 s)');
            try {
                const res = await fetch(`${ctx.apiRoot}/api/demos/images/draft`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await ctx.token()}` }, body: JSON.stringify({ demo, slot: slots[i].slot }) });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
                made[slots[i].slot] = data.url;
                ov.querySelector(`[data-thumb="${i}"]`).style.backgroundImage = `url('${data.url}')`;
                st.style.color = '#22c55e'; st.textContent = L('✓ Nouvelle photo', '✓ New photo');
            } catch (err) { st.style.color = '#ef4444'; st.textContent = err.message; }
        };
        const queue = [...todo];
        await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => { while (queue.length) await run(queue.shift()); }));
        running = false;
        const n = Object.keys(made).length;
        if (!n) { go.disabled = false; ov.querySelector('[data-x]').disabled = false; go.innerHTML = L('Réessayer', 'Try again'); boxes.forEach(b => b.disabled = false); return; }
        // Into the form as it is now (keeps what was typed meanwhile)
        const now = ctx.getDemo();
        if (made.hero) now.heroImage = made.hero;
        if (made.about) now.aboutImage = made.about;
        if (made.gallery) now.gallery = [...(now.gallery || []), made.gallery];
        now.services = (now.services || []).map((s, i) => (made[`service:${i}`] ? { ...s, image: made[`service:${i}`] } : s));
        ov.remove();
        ctx.applyDemo(now);
        const failed = todo.length - n;
        window.showToast?.(L(`${n} photo${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''} au formulaire${failed ? `, ${failed} en échec (réessayez)` : ''} : enregistrez la démo.`, `${n} photo${n > 1 ? 's' : ''} added to the form${failed ? `, ${failed} failed (try again)` : ''}: save the demo.`), failed ? 'info' : 'success');
    };
}

const LEVEL = { critical: ['#ef4444', 'Critique', 'Critical'], important: ['#f59e0b', 'Important', 'Important'], suggestion: ['#64748b', 'Suggestion', 'Suggestion'] };
const AREA = { general: ['Général', 'General'], pricing: ['Tarif', 'Pricing'], pages: ['Pages', 'Pages'], funeral: ['Funérailles', 'Funeral'], design: ['Marque', 'Brand'], designs: ['Design', 'Design'], content: ['Contenu', 'Content'], services: ['Services', 'Services'], reviews: ['Avis', 'Reviews'], gallery: ['Galerie', 'Gallery'], sections: ['Sections', 'Sections'], contact: ['Coordonnées', 'Contact'] };
const lastAudit = new Map();

/**
 * ctx: { L, token, apiRoot, key, getDemo, jump: (area) => void, ask: (text) => void (pre-fills the demo assistant) }
 */
export function openDemoAudit(ctx) {
    const { L } = ctx;
    const ov = overlay(720, `${head('fact_check', L('Audit IA de la démo', 'AI audit of the demo'), L('Ce qu’il faut corriger avant d’envoyer la démo au prospect : informations manquantes, contenu d’exemple, textes, cohérence. Rien n’est modifié.', 'What to fix before sending the demo to the prospect: missing information, sample content, texts, consistency. Nothing is changed.'))}
        <div data-out style="padding:0 22px 6px; overflow-y:auto; flex:1;"></div>
        <div style="padding:12px 22px 16px; display:flex; gap:10px; justify-content:flex-end; align-items:center; border-top:1px solid var(--border);">
            <span class="text-sm text-muted" data-meta style="margin-right:auto;"></span>
            <button type="button" class="btn btn-secondary" data-x>${L('Fermer', 'Close')}</button>
            <button type="button" class="btn btn-primary" data-run style="display:flex; align-items:center; gap:6px;"><span class="material-icons" style="font-size:18px;">refresh</span> ${L('Relancer l’audit', 'Run again')}</button>
        </div>`);
    const out = ov.querySelector('[data-out]');
    const close = () => ov.remove();
    ov.querySelector('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });

    const show = (r) => {
        const color = r.score >= 85 ? '#22c55e' : r.score >= 65 ? '#f59e0b' : '#ef4444';
        const n = (lv) => r.items.filter(x => x.level === lv).length;
        out.innerHTML = `
            <div style="display:flex; gap:16px; align-items:center; padding:6px 0 14px;">
                <div style="width:72px; height:72px; border-radius:50%; display:grid; place-items:center; border:4px solid ${color}; font-size:1.4rem; font-weight:800; color:${color}; flex-shrink:0;">${r.score}</div>
                <div style="flex:1; min-width:0;"><div style="font-weight:600;">${r.score >= 85 ? L('Prête à envoyer', 'Ready to send') : r.score >= 65 ? L('Presque prête', 'Almost ready') : L('À corriger avant l’envoi', 'Fix before sending')}</div>
                    ${r.summary ? `<div class="text-muted text-sm" style="margin-top:3px; line-height:1.5;">${esc(r.summary)}</div>` : ''}
                    <div class="text-sm" style="margin-top:6px; display:flex; gap:12px; flex-wrap:wrap;">${['critical', 'important', 'suggestion'].map(lv => `<span style="color:${LEVEL[lv][0]};">● ${n(lv)} ${L(LEVEL[lv][1], LEVEL[lv][2]).toLowerCase()}${n(lv) > 1 && lv !== 'important' ? 's' : ''}</span>`).join('')}</div></div>
            </div>
            ${r.items.length ? r.items.map((x, i) => `<div style="border:1px solid var(--border); border-left:3px solid ${LEVEL[x.level][0]}; border-radius:10px; padding:10px 12px; margin-bottom:8px;">
                <div style="display:flex; gap:8px; align-items:baseline; flex-wrap:wrap;"><b style="font-size:.92rem;">${esc(x.title)}</b>
                    <span class="text-muted" style="font-size:.72rem; text-transform:uppercase; letter-spacing:.05em;">${L(LEVEL[x.level][1], LEVEL[x.level][2])} · ${esc(L(...(AREA[x.area] || AREA.content)))}${x.source === 'ai' ? ' · IA' : ''}</span></div>
                ${x.detail ? `<div class="text-sm text-muted" style="margin-top:4px; line-height:1.5;">${esc(x.detail)}</div>` : ''}
                <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-secondary btn-sm" data-jump="${esc(x.area)}"><span class="material-icons" style="font-size:15px;">arrow_forward</span> ${L('Ouvrir la section', 'Open the section')}</button>
                    ${x.fix ? `<button type="button" class="btn btn-secondary btn-sm" data-fix="${i}" title="${esc(x.fix)}"><span class="material-icons" style="font-size:15px;">auto_awesome</span> ${L('Corriger avec l’assistant', 'Fix with the assistant')}</button>` : ''}
                </div></div>`).join('') : `<div class="text-muted" style="padding:20px 0; text-align:center;">${L('Aucun point à corriger.', 'Nothing to fix.')}</div>`}`;
        ov.querySelector('[data-meta]').textContent = `${new Date(r.at).toLocaleTimeString(L('fr-CA', 'en-CA'), { hour: '2-digit', minute: '2-digit' })}${r.costUsd ? ` · ~${r.costUsd.toFixed(2)} $` : ''}`;
        out.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => { close(); ctx.jump(b.dataset.jump); });
        out.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { close(); ctx.ask(r.items[Number(b.dataset.fix)].fix); });
    };
    const run = async () => {
        const btn = ov.querySelector('[data-run]'); btn.disabled = true;
        out.innerHTML = `<div class="text-muted" style="padding:30px 0; text-align:center; display:flex; gap:10px; justify-content:center; align-items:center;"><span class="material-icons rotating">sync</span> ${L('L’IA relit la démo… (20 à 60 s)', 'The AI is reviewing the demo… (20 to 60 s)')}</div>`;
        try {
            const res = await fetch(`${ctx.apiRoot}/api/demos/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await ctx.token()}` }, body: JSON.stringify({ demo: ctx.getDemo() }) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
            const r = { ...data, at: Date.now() };
            lastAudit.set(ctx.key, r);
            if (document.body.contains(ov)) show(r);
        } catch (e) { out.innerHTML = `<div style="color:#ef4444; padding:20px 0;">${esc(e.message)}</div>`; }
        finally { btn.disabled = false; }
    };
    ov.querySelector('[data-run]').onclick = run;
    // The last audit of this demo stays on screen until it is run again
    if (lastAudit.has(ctx.key)) show(lastAudit.get(ctx.key)); else run();
}
