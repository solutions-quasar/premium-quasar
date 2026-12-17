/**
 * ERP › Démos Web › "Lot de démos": a spreadsheet of leads (CSV / Excel) → one draft demo per lead.
 * 1. The file is read here (Excel through SheetJS, loaded only when needed); the columns are matched automatically
 *    and can be changed. 2. "Vérifier": the server matches the existing leads and gives the cost estimate.
 * 3. "Lancer": missing leads are created (status NEW, no sequence: nothing is sent to anyone), demos are queued
 *    3 at a time. Progress and the real cost show in the batch list. Backend: erp/backend/demos/batch.js.
 */
const FIELDS = [
    ['name', 'Entreprise', 'Business', /^(entreprise|business|company|compagnie|nom( de l'?entreprise)?|business ?name|company ?name|raison sociale|name|nom|commerce|organisation|organization)$/i],
    ['website', 'Site web', 'Website', /^(site( web)?|website|web ?site|url|site internet|domain|domaine|web|website url|site url|company website|url du site)$/i],
    ['city', 'Ville', 'City', /^(ville|city|town|municipalit[ée]|localit[ée])$/i],
    ['state', 'Province / État', 'State / province', /^(province|state|[ée]tat|region|r[ée]gion|prov|st)$/i],
    ['country', 'Pays', 'Country', /^(pays|country)$/i],
    ['postal', 'Code postal', 'Postal / ZIP', /^(code postal|postal( code)?|zip( code)?|cp|postal ?code|zip ?code)$/i],
    ['address', 'Adresse', 'Address', /^(adresse|address|street|rue|adresse compl[eè]te|full address|street address|address 1|address line 1)$/i],
    ['phone', 'Téléphone', 'Phone', /^(t[ée]l[ée]phone|phone( number)?|tel|t[ée]l|mobile|cell(ulaire)?|num[ée]ro)$/i],
    ['email', 'Courriel', 'Email', /^(courriel|e-?mail|mail|adresse courriel|e-?mail address|email 1)$/i],
    ['industry', 'Industrie', 'Industry', /^(industrie|industry|cat[ée]gorie|category|secteur|sector|type|niche|domaine d'activit[ée])$/i],
    ['contact', 'Contact', 'Contact name', /^(contact|nom du contact|contact name|owner|propri[ée]taire|personne|first name|pr[ée]nom|full name)$/i],
    ['notes', 'Consignes', 'Notes', /^(notes?|consignes?|instructions?|commentaires?|comments?|remarques?)$/i]
];
const ACTIONS = {
    build: ['Démo à créer', 'Demo to build', '#16a34a'],
    has_demo: ['A déjà une démo', 'Already has a demo', '#64748b'],
    running: ['Démo en cours', 'Demo in progress', '#64748b'],
    duplicate: ['Doublon dans le fichier', 'Duplicate in file', '#d97706'],
    invalid: ['Sans nom ni site', 'No name or website', '#dc2626']
};
// How the demos are built: a copy of an industry master (no AI, ~0 $) or the full AI generation
const METHODS = [
    ['funeral', 'Copie du modèle « Résidence funéraire » · 0 $', 'Copy of the "Funeral home" master · $0'],
    ['plumber', 'Copie du modèle « Plombier » · 0 $', 'Copy of the "Plumber" master · $0'],
    ['auto', 'Automatique : copie du modèle si l’industrie en a un, sinon IA', 'Automatic: master copy when the industry has one, else AI'],
    ['ai', 'Génération IA complète · ≈ 0,85 $ par démo', 'Full AI generation · ≈ $0.85 per demo']
];
const FUNERAL = /fun[ée]r|funeral|mortuar|crémat|cremat|thanato|cemet|cimeti|obituar|funeraria|memorial home/i;
const PLUMBER = /plomb|plumb|plomer|fontaner|d[ée]bouch|drain cleaning|water heater|chauffe-eau/i;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `${(Number(n) || 0).toFixed(2)} $ US`;

// ---------- reading the file ----------
function parseCsv(text) {
    text = text.replace(/^﻿/, '');
    const first = text.split(/\r?\n/)[0] || '';
    const sep = [';', '\t', ','].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
        else if (c === '"') q = true;
        else if (c === sep) { row.push(cell); cell = ''; }
        else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => String(x).trim()));
}
async function readFile(file) {
    if (/\.(csv|tsv|txt)$/i.test(file.name)) return parseCsv(await file.text());
    const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false }).filter(r => r.some(x => String(x).trim()));
}
const guess = (headers) => Object.fromEntries(FIELDS.map(([k, , , rx]) => [k, headers.findIndex(h => rx.test(String(h).trim().replace(/[_*:]+/g, ' ').replace(/\s+/g, ' ')))]));

export function openDemoBatch({ L, token, apiRoot, publicSite, openDemo, reload }) {
    const api = async (path, body) => {
        const res = await fetch(`${apiRoot}/api/demos${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${await token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    };
    const ov = document.createElement('div');
    ov.className = 'crm-modal-overlay';
    ov.style.cssText = 'z-index:9999; background:rgba(0,0,0,.75); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;';
    ov.innerHTML = `
        <style>
            .db-card{width:min(980px,100%);padding:26px;display:flex;flex-direction:column;gap:14px;background:var(--bg-card);max-height:calc(100vh - 32px);overflow-y:auto}
            .db-drop{display:flex;align-items:center;justify-content:center;gap:10px;padding:22px;border:1.5px dashed var(--border-color,#444);border-radius:12px;cursor:pointer;color:var(--text-muted)}
            .db-drop.on,.db-drop:hover{border-color:var(--gold);color:var(--gold)}
            .db-map{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}
            .db-map label{display:flex;flex-direction:column;gap:3px;font-size:.72rem;text-transform:uppercase;color:var(--text-muted)}
            .db-map select{font-size:.85rem;padding:6px 8px}
            .db-tbl{width:100%;border-collapse:collapse;font-size:.82rem}
            .db-tbl th,.db-tbl td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border-color,#333);vertical-align:top}
            .db-tbl th{font-size:.7rem;text-transform:uppercase;color:var(--text-muted);position:sticky;top:0;background:var(--bg-card)}
            .db-wrap{max-height:300px;overflow:auto;border:1px solid var(--border-color,#333);border-radius:10px}
            .db-tag{display:inline-block;padding:2px 8px;border-radius:99px;font-size:.72rem;color:#fff;white-space:nowrap}
            .db-est{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
            .db-est>div{padding:12px 14px;border-radius:10px;background:rgba(201,168,76,.08);border:1px solid rgba(201,168,76,.25)}
            .db-est b{display:block;font-size:1.25rem;color:var(--gold)}
            .db-est span{font-size:.75rem;color:var(--text-muted)}
            .db-bar{height:6px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;display:flex}
            .db-bar i{display:block;height:100%}
            .db-batch{padding:12px 14px;border:1px solid var(--border-color,#333);border-radius:10px;display:flex;flex-direction:column;gap:8px}
            .db-row{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
            .db-muted{color:var(--text-muted);font-size:.8rem}
        </style>
        <div class="card db-card">
            <div class="db-row">
                <div style="display:flex;align-items:center;gap:10px;"><span class="material-icons" style="color:var(--gold);">dynamic_feed</span>
                    <h3 style="margin:0;font-size:1.15rem;">${L('Lot de démos à partir d’une liste de leads', 'Demo batch from a list of leads')}</h3></div>
                <button type="button" class="btn btn-secondary" data-x>${L('Fermer', 'Close')}</button>
            </div>
            <p class="db-muted" style="margin:0;">${L('Importez un fichier Excel ou CSV (une ligne par entreprise : nom, site web, ville…). Chaque lead reçoit un <b>brouillon</b> de démo, comme avec « Générer avec l’IA ». Rien n’est envoyé aux prospects : les nouveaux leads sont créés au statut NEW, sans séquence.', 'Import an Excel or CSV file (one row per business: name, website, city…). Each lead gets a <b>draft</b> demo, as with "Generate with AI". Nothing is sent to prospects: new leads are created with status NEW, no sequence.')}</p>
            <label class="db-drop" tabindex="0"><input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.ods" hidden>
                <span class="material-icons">upload_file</span><span data-fname>${L('Glissez le fichier ici ou cliquez (.xlsx, .xls, .csv)', 'Drop the file here or click (.xlsx, .xls, .csv)')}</span></label>
            <div data-step2 hidden style="display:flex;flex-direction:column;gap:12px;">
                <div class="db-muted">${L('Colonnes reconnues : vérifiez, puis cliquez Vérifier.', 'Matched columns: check them, then click Check.')}</div>
                <div class="db-map" data-map></div>
                <label style="display:flex;flex-direction:column;gap:3px;font-size:.72rem;text-transform:uppercase;color:var(--text-muted);">${L('Méthode', 'Method')}
                    <select class="form-input" data-method style="font-size:.9rem;padding:8px;">${METHODS.map(([k, fr, en]) => `<option value="${k}">${L(fr, en)}</option>`).join('')}</select></label>
                <div class="db-row"><span class="db-muted" data-count></span>
                    <button type="button" class="btn btn-primary" data-check style="display:flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:18px;">fact_check</span> ${L('Vérifier et estimer le coût', 'Check and estimate cost')}</button></div>
            </div>
            <div data-step3 hidden style="display:flex;flex-direction:column;gap:12px;"></div>
            <div class="db-muted" data-status style="min-height:1.2em;"></div>
            <div style="border-top:1px solid var(--border-color,#333);padding-top:12px;display:flex;flex-direction:column;gap:10px;">
                <div style="font-weight:600;">${L('Lots récents', 'Recent batches')}</div>
                <div data-batches class="db-muted">${L('Chargement…', 'Loading…')}</div>
            </div>
        </div>`;
    document.body.appendChild(ov);
    const $ = (s) => ov.querySelector(s);
    let timer = null;
    const close = () => { clearInterval(timer); ov.remove(); reload?.(); };
    $('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    const status = (m, err) => { $('[data-status]').textContent = m || ''; $('[data-status]').style.color = err ? '#ef4444' : ''; };

    let table = [], map = {};
    const rowsOut = () => table.slice(1).map(r => Object.fromEntries(FIELDS.map(([k]) => [k, map[k] >= 0 ? String(r[map[k]] ?? '').trim() : '']))).filter(r => Object.values(r).some(Boolean));

    async function load(file) {
        status(L('Lecture du fichier…', 'Reading the file…'));
        try { table = await readFile(file); } catch (e) { return status(L(`Fichier illisible : ${e.message}`, `Unreadable file: ${e.message}`), true); }
        if (table.length < 2) return status(L('Le fichier ne contient aucune ligne de données.', 'The file has no data rows.'), true);
        $('[data-fname]').textContent = `${file.name} · ${table.length - 1} ${L('lignes', 'rows')}`;
        map = guess(table[0]);
        const opts = (k) => `<option value="-1">—</option>${table[0].map((h, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${esc(h || `${L('Colonne', 'Column')} ${i + 1}`)}</option>`).join('')}`;
        $('[data-map]').innerHTML = FIELDS.map(([k, fr, en]) => `<label>${L(fr, en)}<select class="form-input" data-k="${k}">${opts(k)}</select></label>`).join('');
        $('[data-map]').querySelectorAll('select').forEach(s => s.onchange = () => { map[s.dataset.k] = Number(s.value); $('[data-step3]').hidden = true; });
        $('[data-count]').textContent = `${table.length - 1} ${L('lignes dans le fichier', 'rows in the file')}${table.length - 1 > 300 ? L(' (300 max par lot)', ' (300 max per batch)') : ''}`;
        // Mostly funeral homes (or plumbers) in the file → that master by default
        const names = rowsOut().map(r => `${r.name} ${r.industry}`);
        const most = (rx) => names.filter(n => rx.test(n)).length > names.length / 2;
        $('[data-method]').value = most(FUNERAL) ? 'funeral' : most(PLUMBER) ? 'plumber' : 'auto';
        $('[data-method]').onchange = () => { $('[data-step3]').hidden = true; };
        $('[data-step2]').hidden = false; $('[data-step3]').hidden = true;
        status(map.name < 0 && map.website < 0 ? L('Choisissez au moins la colonne Entreprise ou Site web.', 'Pick at least the Business or Website column.') : '', map.name < 0 && map.website < 0);
    }
    const input = $('.db-drop input');
    input.onchange = () => input.files[0] && load(input.files[0]);
    const drop = $('.db-drop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('on'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('on'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('on'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });

    $('[data-check]').onclick = async () => {
        if (map.name < 0 && map.website < 0) return status(L('Choisissez au moins la colonne Entreprise ou Site web.', 'Pick at least the Business or Website column.'), true);
        const btn = $('[data-check]'); btn.disabled = true;
        status(L('Vérification des leads existants…', 'Checking existing leads…'));
        try {
            const p = await api('/batch/preview', { rows: rowsOut(), master: $('[data-method]').value });
            showPreview(p);
            status('');
        } catch (e) { status(e.message, true); }
        finally { btn.disabled = false; }
    };

    function showPreview(p) {
        const e = p.estimate, n = (a) => p.rows.filter(r => r.action === a).length;
        const build = n('build');
        const el = $('[data-step3]');
        el.hidden = false;
        el.innerHTML = `
            <div class="db-est">
                <div><b>${build}</b><span>${L('démos à créer', 'demos to build')}${p.rows.length - build ? ` · ${p.rows.length - build} ${L('ignorées', 'skipped')}` : ''}</span></div>
                <div><b>≈ ${money(e.totalUsd)}</b><span>${L('coût total estimé (OpenAI + Google)', 'estimated total cost (OpenAI + Google)')}</span></div>
                ${e.ai ? `<div><b>${money(e.perDemoUsd)}</b><span>${L('par démo IA', 'per AI demo')}${e.us ? ` · ${money(e.perDemoUsUsd)} ${L(`aux É.-U. (+ espagnol), ${e.us} lead${e.us > 1 ? 's' : ''}`, `in the US (+ Spanish), ${e.us} lead${e.us > 1 ? 's' : ''}`)}` : ''}${e.copies ? ` · ${e.copies} ${L('copies du modèle à 0 $', 'master copies at $0')}` : ''}</span></div>`
                    : `<div><b>0 $</b><span>${L(`par démo : copie du modèle, sans IA ni Google (${e.copies})`, `per demo: master copy, no AI or Google (${e.copies})`)}</span></div>`}
                <div><b>≈ ${e.minutes < 60 ? `${e.minutes} min` : `${Math.floor(e.minutes / 60)} h ${String(e.minutes % 60).padStart(2, '0')}`}</b><span>${e.ai ? L('3 démos IA à la fois', '3 AI demos at a time') : L('quelques secondes par démo', 'a few seconds per demo')}</span></div>
            </div>
            <div class="db-muted">${!e.ai ? L('Chaque démo est une copie du modèle : seuls le nom, les coordonnées, la ville, le logo et la couleur viennent de l’entreprise (sa page d’accueil est lue une fois). Les avis sont des exemples marqués « Avis simulé ».', 'Each demo is a copy of the master: only the name, contact details, city, logo and colour come from the business (its home page is read once). Reviews are samples marked "Simulated review".') : e.basis === 'measured' ? L(`Estimation basée sur le coût réel des ${e.measured} dernières démos automatiques.`, `Estimate based on the real cost of the last ${e.measured} automatic demos.`) : L('Estimation par défaut (aucune démo mesurée encore) : le coût réel de chaque démo s’affiche dans le lot, et les prochaines estimations l’utiliseront.', 'Default estimate (no measured demo yet): the real cost of each demo shows in the batch, and the next estimates use it.')} ${e.ai ? L('Les 1 000 premières recherches Google Places du mois sont gratuites.', 'The first 1,000 Google Places lookups each month are free.') : ''}${p.truncated ? ` <b>${L('Seules les 300 premières lignes sont prises.', 'Only the first 300 rows are used.')}</b>` : ''}</div>
            <div class="db-wrap"><table class="db-tbl"><thead><tr><th>${L('Entreprise', 'Business')}</th><th>${L('Site web', 'Website')}</th><th>${L('Ville', 'City')}</th><th>${L('Lead', 'Lead')}</th><th>${L('Méthode', 'Method')}</th><th></th></tr></thead><tbody>
                ${p.rows.map(r => { const a = ACTIONS[r.action]; return `<tr><td>${esc(r.name || '—')}</td><td>${r.website ? esc(r.website.replace(/^https?:\/\/(www\.)?/, '')) : '<span class="db-muted">—</span>'}</td><td>${esc([r.city, r.state].filter(Boolean).join(', '))}${r.us ? ' · US' : ''}</td><td>${r.match ? L('Existant', 'Existing') : L('Nouveau', 'New')}</td><td>${r.method === 'ai' ? L('IA', 'AI') : L('Modèle', 'Master')}</td><td><span class="db-tag" style="background:${a[2]}">${L(a[0], a[1])}</span></td></tr>`; }).join('')}
            </tbody></table></div>
            <div class="db-row">
                <input class="form-input" data-name placeholder="${L('Nom du lot (optionnel), ex. : Dentistes Moncton', 'Batch name (optional), e.g. Dentists Moncton')}" style="flex:1;min-width:220px;">
                <button type="button" class="btn btn-primary" data-go ${build ? '' : 'disabled'} style="display:flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:18px;">rocket_launch</span> ${L(`Lancer ${build} démo${build > 1 ? 's' : ''}`, `Start ${build} demo${build > 1 ? 's' : ''}`)}</button>
            </div>`;
        el.querySelector('[data-go]').onclick = async () => {
            const ok = await window.erpConfirm(L(`Créer ${build} brouillon${build > 1 ? 's' : ''} de démo ${e.ai ? `pour environ ${money(e.totalUsd)} (OpenAI + Google)` : 'par copie du modèle (sans IA, 0 $)'} ? Les leads manquants seront ajoutés au statut NEW. Rien n’est envoyé aux prospects.`, `Build ${build} draft demo${build > 1 ? 's' : ''} for about ${money(e.totalUsd)} (OpenAI + Google)? Missing leads are added with status NEW. Nothing is sent to prospects.`), L('Lancer le lot', 'Start the batch'));
            if (!ok) return;
            const go = el.querySelector('[data-go]'); go.disabled = true;
            status(L('Création des leads et mise en file…', 'Creating leads and queueing…'));
            try {
                const r = await api('/batch', { rows: rowsOut(), master: $('[data-method]').value, name: el.querySelector('[data-name]').value.trim() });
                status(L(`Lot lancé : ${r.queued} démo${r.queued > 1 ? 's' : ''} en file, ${r.created} nouveau${r.created > 1 ? 'x' : ''} lead${r.created > 1 ? 's' : ''}.`, `Batch started: ${r.queued} demo${r.queued > 1 ? 's' : ''} queued, ${r.created} new lead${r.created > 1 ? 's' : ''}.`));
                el.hidden = true; $('[data-step2]').hidden = true; $('[data-fname]').textContent = L('Glissez un autre fichier ici ou cliquez', 'Drop another file here or click'); input.value = '';
                loadBatches(r.batchId);
            } catch (err) { status(err.message, true); go.disabled = false; }
        };
    }

    // ---------- batches ----------
    let open = null;
    async function loadBatches(openId) {
        if (openId) open = openId;
        try {
            const { batches } = await api('/batches');
            const box = $('[data-batches]');
            if (!batches.length) { box.textContent = L('Aucun lot pour l’instant.', 'No batch yet.'); return; }
            box.innerHTML = batches.map(b => {
                const pct = (x) => `${b.total ? Math.round((x || 0) / b.total * 100) : 0}%`;
                const st = { running: L('En cours', 'Running'), finished: L('Terminé', 'Finished'), cancelled: L('Annulé', 'Cancelled') }[b.status] || b.status;
                return `<div class="db-batch" data-b="${esc(b.id)}">
                    <div class="db-row"><div><b style="color:var(--text-main)">${esc(b.name)}</b> <span class="db-muted">· ${st} · ${new Date(b.createdAt).toLocaleString()}</span></div>
                        <div class="db-row" style="gap:8px;"><span class="db-muted">${b.done || 0} ${L('faites', 'done')} · ${b.failed || 0} ${L('échecs', 'failed')}${b.skipped ? ` · ${b.skipped} ${L('annulées', 'cancelled')}` : ''} / ${b.total} · <b style="color:var(--gold)">${money(b.costUsd)}</b> ${L('réel', 'real')} (${L('estimé', 'est.')} ${money(b.estimateUsd)})</span>
                        <button type="button" class="btn btn-secondary" data-open style="padding:4px 10px;font-size:.78rem;">${open === b.id ? L('Masquer', 'Hide') : L('Détail', 'Details')}</button>
                        ${b.status === 'running' ? `<button type="button" class="btn btn-secondary" data-cancel style="padding:4px 10px;font-size:.78rem;">${L('Arrêter', 'Stop')}</button>` : ''}</div></div>
                    <div class="db-bar"><i style="width:${pct(b.done)};background:#16a34a"></i><i style="width:${pct(b.failed)};background:#dc2626"></i><i style="width:${pct(b.skipped)};background:#64748b"></i></div>
                    <div data-detail></div></div>`;
            }).join('');
            box.querySelectorAll('[data-b]').forEach(card => {
                const id = card.dataset.b;
                card.querySelector('[data-open]').onclick = () => { open = open === id ? null : id; loadBatches(); };
                const c = card.querySelector('[data-cancel]');
                if (c) c.onclick = async () => {
                    if (!(await window.erpConfirm(L('Arrêter ce lot ? Les démos déjà faites restent ; celles pas encore commencées ne seront pas créées.', 'Stop this batch? Demos already built stay; the ones not started yet will not be built.'), L('Arrêter le lot', 'Stop the batch')))) return;
                    try { await api(`/batch/${id}/cancel`, {}); loadBatches(); } catch (e) { status(e.message, true); }
                };
                if (open === id) detail(id, card.querySelector('[data-detail]'));
            });
            clearInterval(timer);
            if (batches.some(b => b.status === 'running')) timer = setInterval(() => document.body.contains(ov) ? loadBatches() : clearInterval(timer), 15000);
        } catch (e) { $('[data-batches]').textContent = e.message; }
    }
    async function detail(id, el) {
        try {
            const { jobs } = await api(`/batch/${id}`);
            const st = { queued: [L('En file', 'Queued'), '#64748b'], running: [L('En cours', 'Building'), '#2563eb'], done: [L('Prête', 'Ready'), '#16a34a'], failed: [L('Échec', 'Failed'), '#dc2626'], cancelled: [L('Annulée', 'Cancelled'), '#64748b'] };
            el.innerHTML = `<div class="db-wrap" style="max-height:260px;"><table class="db-tbl"><tbody>${jobs.map(j => { const s = st[j.status] || [j.status, '#64748b']; return `<tr><td>${esc(j.name || '—')}</td><td><span class="db-tag" style="background:${s[1]}">${s[0]}</span>${j.error ? ` <span class="db-muted">${esc(j.error)}</span>` : ''}</td><td>${j.costUsd ? money(j.costUsd) : ''}</td><td style="text-align:right;white-space:nowrap;">${j.demoId ? `<a href="#" data-edit="${esc(j.demoId)}">${L('Ouvrir', 'Open')}</a>${j.slug ? ` · <a href="${publicSite}/d/${encodeURIComponent(j.slug)}" target="_blank" rel="noopener">${L('Voir', 'View')}</a>` : ''}` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
            el.querySelectorAll('[data-edit]').forEach(a => a.onclick = (ev) => { ev.preventDefault(); close(); openDemo(a.dataset.edit); });
        } catch (e) { el.textContent = e.message; }
    }
    loadBatches();
}

/**
 * ERP › Leads › "Importer": a spreadsheet of leads (CSV / Excel), leads only — no demo is built.
 * Same reading and column matching as the demo batch. New leads get status NEW and no sequence (nothing is sent);
 * leads already there (same website or phone) are kept and only get the industry when they had none.
 * An industry can be given for the whole file (e.g. "Résidence funéraire") when it has no industry column.
 * Backend: erp/backend/demos/batch.js › importLeads (POST /api/demos/batch/leads-preview, /batch/leads).
 */
export function openLeadImport({ L, token, apiRoot, onDone }) {
    const api = async (path, body) => {
        const res = await fetch(`${apiRoot}/api/demos${path}`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    };
    const ov = document.createElement('div');
    ov.className = 'crm-modal-overlay';
    ov.style.cssText = 'z-index:9999; background:rgba(0,0,0,.75); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;';
    ov.innerHTML = `
        <style>
            .li-card{width:min(940px,100%);padding:26px;display:flex;flex-direction:column;gap:14px;background:var(--bg-card);max-height:calc(100vh - 32px);overflow-y:auto}
            .li-drop{display:flex;align-items:center;justify-content:center;gap:10px;padding:22px;border:1.5px dashed var(--border-color,#444);border-radius:12px;cursor:pointer;color:var(--text-muted)}
            .li-drop.on,.li-drop:hover{border-color:var(--gold);color:var(--gold)}
            .li-map{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}
            .li-map label{display:flex;flex-direction:column;gap:3px;font-size:.72rem;text-transform:uppercase;color:var(--text-muted)}
            .li-map select,.li-map input{font-size:.85rem;padding:6px 8px}
            .li-tbl{width:100%;border-collapse:collapse;font-size:.82rem}
            .li-tbl th,.li-tbl td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border-color,#333);vertical-align:top}
            .li-tbl th{font-size:.7rem;text-transform:uppercase;color:var(--text-muted);position:sticky;top:0;background:var(--bg-card)}
            .li-wrap{max-height:300px;overflow:auto;border:1px solid var(--border-color,#333);border-radius:10px}
            .li-tag{display:inline-block;padding:2px 8px;border-radius:99px;font-size:.72rem;color:#fff;white-space:nowrap}
            .li-est{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
            .li-est>div{padding:12px 14px;border-radius:10px;background:rgba(201,168,76,.08);border:1px solid rgba(201,168,76,.25)}
            .li-est b{display:block;font-size:1.25rem;color:var(--gold)}.li-est span{font-size:.75rem;color:var(--text-muted)}
            .li-row{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
            .li-muted{color:var(--text-muted);font-size:.8rem}
        </style>
        <div class="card li-card">
            <div class="li-row">
                <div style="display:flex;align-items:center;gap:10px;"><span class="material-icons" style="color:var(--gold);">upload_file</span>
                    <h3 style="margin:0;font-size:1.15rem;">${L('Importer des leads', 'Import leads')}</h3></div>
                <button type="button" class="btn btn-secondary" data-x>${L('Fermer', 'Close')}</button>
            </div>
            <p class="li-muted" style="margin:0;">${L('Un fichier Excel ou CSV, une ligne par entreprise. Les nouveaux leads sont ajoutés au statut NEW, <b>sans séquence</b> : rien n’est envoyé. Les leads déjà présents (même site ou même téléphone) ne sont pas recréés. Aucune démo n’est créée (pour ça : Démos Web › Lot de démos).', 'An Excel or CSV file, one row per business. New leads are added with status NEW, <b>no sequence</b>: nothing is sent. Leads already there (same website or phone) are not created again. No demo is built (for that: Web demos › Demo batch).')}</p>
            <label class="li-drop" tabindex="0"><input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.ods" hidden>
                <span class="material-icons">upload_file</span><span data-fname>${L('Glissez le fichier ici ou cliquez (.xlsx, .xls, .csv)', 'Drop the file here or click (.xlsx, .xls, .csv)')}</span></label>
            <div data-step2 hidden style="display:flex;flex-direction:column;gap:12px;">
                <div class="li-muted">${L('Colonnes reconnues : vérifiez, puis cliquez Vérifier.', 'Matched columns: check them, then click Check.')}</div>
                <div class="li-map" data-map></div>
                <div class="li-map"><label>${L('Industrie pour les lignes sans industrie', 'Industry for rows without one')}<input class="form-input" data-allind placeholder="${L('ex. : Résidence funéraire', 'e.g. Funeral home')}"></label></div>
                <div class="li-row"><span class="li-muted" data-count></span>
                    <button type="button" class="btn btn-primary" data-check style="display:flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:18px;">fact_check</span> ${L('Vérifier', 'Check')}</button></div>
            </div>
            <div data-step3 hidden style="display:flex;flex-direction:column;gap:12px;"></div>
            <div class="li-muted" data-status style="min-height:1.2em;"></div>
        </div>`;
    document.body.appendChild(ov);
    const $ = (s) => ov.querySelector(s);
    const close = () => ov.remove();
    $('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    const status = (m, err) => { $('[data-status]').textContent = m || ''; $('[data-status]').style.color = err ? '#ef4444' : ''; };
    let table = [], map = {};
    const rowsOut = () => {
        const all = $('[data-allind]').value.trim();
        return table.slice(1).map(r => Object.fromEntries(FIELDS.map(([k]) => [k, map[k] >= 0 ? String(r[map[k]] ?? '').trim() : ''])))
            .filter(r => Object.values(r).some(Boolean)).map(r => (r.industry || !all ? r : { ...r, industry: all }));
    };
    async function load(file) {
        status(L('Lecture du fichier…', 'Reading the file…'));
        try { table = await readFile(file); } catch (e) { return status(L(`Fichier illisible : ${e.message}`, `Unreadable file: ${e.message}`), true); }
        if (table.length < 2) return status(L('Le fichier ne contient aucune ligne de données.', 'The file has no data rows.'), true);
        $('[data-fname]').textContent = `${file.name} · ${table.length - 1} ${L('lignes', 'rows')}`;
        map = guess(table[0]);
        const opts = (k) => `<option value="-1">—</option>${table[0].map((h, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${esc(h || `${L('Colonne', 'Column')} ${i + 1}`)}</option>`).join('')}`;
        $('[data-map]').innerHTML = FIELDS.map(([k, fr, en]) => `<label>${L(fr, en)}<select class="form-input" data-k="${k}">${opts(k)}</select></label>`).join('');
        $('[data-map]').querySelectorAll('select').forEach(s => s.onchange = () => { map[s.dataset.k] = Number(s.value); $('[data-step3]').hidden = true; });
        $('[data-count]').textContent = `${table.length - 1} ${L('lignes dans le fichier', 'rows in the file')}${table.length - 1 > 2000 ? L(' (2 000 max par import)', ' (2,000 max per import)') : ''}`;
        $('[data-step2]').hidden = false; $('[data-step3]').hidden = true;
        status(map.name < 0 && map.website < 0 ? L('Choisissez au moins la colonne Entreprise ou Site web.', 'Pick at least the Business or Website column.') : '', map.name < 0 && map.website < 0);
    }
    const input = $('.li-drop input');
    input.onchange = () => input.files[0] && load(input.files[0]);
    const drop = $('.li-drop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('on'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('on'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('on'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
    $('[data-allind]').oninput = () => { $('[data-step3]').hidden = true; };

    $('[data-check]').onclick = async () => {
        if (map.name < 0 && map.website < 0) return status(L('Choisissez au moins la colonne Entreprise ou Site web.', 'Pick at least the Business or Website column.'), true);
        const btn = $('[data-check]'); btn.disabled = true;
        status(L('Vérification des leads existants…', 'Checking existing leads…'));
        try { await show(await api('/batch/leads-preview', { rows: rowsOut() })); status(''); }
        catch (e) { status(e.message, true); }
        finally { btn.disabled = false; }
    };
    async function show(p) {
        const { industryOf, industriesIn } = await import('../services/industryService.js?v=2');
        const rows = p.rows.map(r => ({ ...r, kind: r.action === 'invalid' ? 'invalid' : r.action === 'duplicate' ? 'duplicate' : r.match ? 'existing' : 'new' }));
        const n = (k) => rows.filter(r => r.kind === k).length;
        const fresh = n('new');
        const inds = industriesIn(rows.filter(r => r.kind !== 'invalid').map(r => ({ category: r.industry, business_name: r.name })));
        const TAG = { new: [L('Nouveau', 'New'), '#16a34a'], existing: [L('Déjà là', 'Already there'), '#64748b'], duplicate: [L('Doublon', 'Duplicate'), '#d97706'], invalid: [L('Sans nom ni site', 'No name or website'), '#dc2626'] };
        const el = $('[data-step3]');
        el.hidden = false;
        el.innerHTML = `
            <div class="li-est">
                <div><b>${fresh}</b><span>${L('nouveaux leads', 'new leads')}</span></div>
                <div><b>${n('existing')}</b><span>${L('déjà dans les leads (gardés)', 'already in leads (kept)')}</span></div>
                <div><b>${n('duplicate') + n('invalid')}</b><span>${L('doublons ou lignes vides (ignorés)', 'duplicates or empty rows (skipped)')}</span></div>
            </div>
            <div class="li-muted">${L('Industries du fichier', 'Industries in the file')} : ${inds.slice(0, 6).map(i => `<b style="color:var(--text-main)">${esc(i.label)}</b> ${i.count}`).join(' · ') || '—'}${p.truncated ? ` · <b>${L('Seules les 2 000 premières lignes sont prises.', 'Only the first 2,000 rows are used.')}</b>` : ''}</div>
            <div class="li-wrap"><table class="li-tbl"><thead><tr><th>${L('Entreprise', 'Business')}</th><th>${L('Industrie', 'Industry')}</th><th>${L('Ville', 'City')}</th><th>${L('Téléphone', 'Phone')}</th><th></th></tr></thead><tbody>
                ${rows.slice(0, 500).map(r => `<tr><td>${esc(r.name || '—')}${r.website ? `<div class="li-muted">${esc(r.website.replace(/^https?:\/\/(www\.)?/, ''))}</div>` : ''}</td><td>${esc(industryOf({ category: r.industry, business_name: r.name }).label)}</td><td>${esc([r.city, r.state].filter(Boolean).join(', '))}${r.us ? ' · US' : ''}</td><td>${esc(r.phone || '')}</td><td><span class="li-tag" style="background:${TAG[r.kind][1]}">${TAG[r.kind][0]}</span></td></tr>`).join('')}
            </tbody></table></div>
            <div class="li-row">
                <input class="form-input" data-name placeholder="${L('Nom de l’import (optionnel), ex. : Maisons funéraires Québec', 'Import name (optional), e.g. Funeral homes Quebec')}" style="flex:1;min-width:220px;">
                <button type="button" class="btn btn-primary" data-go ${fresh ? '' : 'disabled'} style="display:flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:18px;">person_add</span> ${L(`Importer ${fresh} lead${fresh > 1 ? 's' : ''}`, `Import ${fresh} lead${fresh > 1 ? 's' : ''}`)}</button>
            </div>`;
        el.querySelector('[data-go]').onclick = async () => {
            const ok = await window.erpConfirm(L(`Ajouter ${fresh} lead${fresh > 1 ? 's' : ''} au statut NEW, sans séquence ? Rien n’est envoyé.`, `Add ${fresh} lead${fresh > 1 ? 's' : ''} with status NEW, no sequence? Nothing is sent.`), L('Importer', 'Import'));
            if (!ok) return;
            const go = el.querySelector('[data-go]'); go.disabled = true;
            status(L('Import en cours…', 'Importing…'));
            try {
                const r = await api('/batch/leads', { rows: rowsOut(), name: el.querySelector('[data-name]').value.trim() });
                window.showToast?.(L(`${r.created} lead${r.created > 1 ? 's' : ''} importé${r.created > 1 ? 's' : ''}${r.tagged ? ` · industrie ajoutée à ${r.tagged} lead${r.tagged > 1 ? 's' : ''} existant${r.tagged > 1 ? 's' : ''}` : ''}.`, `${r.created} lead${r.created > 1 ? 's' : ''} imported${r.tagged ? ` · industry added to ${r.tagged} existing lead${r.tagged > 1 ? 's' : ''}` : ''}.`), 'success');
                // When the file is mostly one industry, the leads page shows it right away
                const top = inds[0];
                close();
                onDone?.({ ...r, industry: top && top.key !== '_none' && top.count >= rows.length * 0.6 ? top.key : null });
            } catch (err) { status(err.message, true); go.disabled = false; }
        };
    }
}
