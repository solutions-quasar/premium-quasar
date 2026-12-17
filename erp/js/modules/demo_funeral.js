/**
 * Demo editor › Funérailles: everything the funeral home vertical shows (demo.vertical === 'funeral', demo.funeral).
 * Main buttons, obituaries, price packages, plan-ahead estimator, immediate-need steps, grief events, faiths, notes,
 * section titles. Read by /demo/verticals/funeral.js; model content from /demo/verticals/funeral-preset.js.
 *
 * The data lives in the editor's state (demoExtras.funeral) and is saved with the demo (Save button), like the
 * custom sections. Every change refreshes the live preview.
 */
import { funeralPreset, applyFuneralTemplate } from '/demo/verticals/funeral-preset.js?v=3';
import { KEYS, LABELS } from '/demo/verticals/funeral.js?v=1';

const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o ?? null));

export { KEYS as FUNERAL_SECTIONS, LABELS as FUNERAL_LABELS };

const CSS = `
.df{display:flex;flex-direction:column;gap:14px}
.df-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:12px 14px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,.02)}
.df-bar p{margin:0 auto 0 0;font-size:.84rem;color:var(--text-muted);flex:1 1 260px}
.df-off{padding:18px;border:1px dashed var(--border);border-radius:12px;color:var(--text-muted);font-size:.9rem;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.df-grp{border:1px solid var(--border);border-radius:12px;overflow:hidden}
.df-grp>summary{list-style:none;display:flex;align-items:center;gap:10px;padding:12px 16px;cursor:pointer;background:rgba(255,255,255,.02);font-weight:600;font-size:.92rem}
.df-grp>summary::-webkit-details-marker{display:none}
.df-grp>summary i{margin-left:auto;font-style:normal;font-size:.72rem;background:rgba(255,255,255,.07);padding:1px 8px;border-radius:99px;color:var(--text-muted)}
.df-grp>summary .material-icons{font-size:18px;color:var(--gold)}
.df-body{padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.df-hint{font-size:.78rem;color:var(--text-muted);margin:0}
.df-g{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px}
.df-f{display:flex;flex-direction:column;gap:5px;min-width:0}.df-f.span{grid-column:1/-1}
.df-f>label{font-size:.68rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}
.df-f .form-input{margin:0;width:100%}.df-f textarea.form-input{resize:vertical;font-family:inherit;font-size:.88rem;line-height:1.45}
.df-chk{display:inline-flex;align-items:center;gap:7px;font-size:.84rem;cursor:pointer}.df-chk input{accent-color:var(--gold)}
.df-item{border:1px solid var(--border);border-radius:10px;background:rgba(0,0,0,.18)}
.df-item>header{display:flex;align-items:center;gap:6px;padding:8px 10px 8px 14px;border-bottom:1px solid var(--border);font-size:.86rem;font-weight:600}
.df-item>header span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.df-item>header button{background:none;border:0;color:var(--text-muted);cursor:pointer;padding:4px;border-radius:6px;display:grid;place-items:center}
.df-item>header button:hover{color:var(--text-main);background:rgba(255,255,255,.06)}.df-item>header button.del:hover{color:#fca5a5}
.df-item>header .material-icons{font-size:17px}
.df-item>.df-g{padding:12px 14px}
.df-sub{grid-column:1/-1;border-top:1px dashed var(--border);padding-top:10px;display:flex;flex-direction:column;gap:8px}
.df-sub>b{font-size:.7rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted);font-weight:600}
.df-add{align-self:flex-start}
@media (max-width:760px){.df-g{grid-template-columns:1fr}}
`;

/** Fields of each list. pair: second language + English. */
const SCHEMA = () => ({
    obits: {
        label: L('Avis de décès', 'Obituaries'), icon: 'local_florist', title: (x) => x.name || L('Nouvel avis', 'New obituary'),
        hint: L('Dates : 2026-12-03, ou +3 / -5 (jours à partir d’aujourd’hui : la démo reste à jour). « Exemple » affiche une étiquette sur la démo (personne fictive).', 'Dates: 2026-12-03, or +3 / -5 (days from today: the demo stays current). "Sample" shows a tag on the demo (fictional person).'),
        blank: () => ({ id: `o${Date.now().toString(36)}`, name: '', born: '', died: '-1', city: '', photo: '', candles: 0, sample: false, services: [] }),
        fields: [['name', L('Nom complet', 'Full name')], ['city', L('Ville', 'Town')], ['born', L('Naissance', 'Born'), { ph: '1948-05-02' }], ['died', L('Décès', 'Died'), { ph: '-3' }],
            ['photo', 'Photo (URL)', { span: true, ph: 'https://…' }], ['quote', L('Citation', 'Quote'), { pair: true }], ['story', L('Histoire (un paragraphe par ligne)', 'Life story (one paragraph per line)'), { pair: true, area: 5 }],
            ['donation', L('Dons à', 'Donations to'), { pair: true }], ['livestream', L('Diffusion en direct', 'Livestream'), { ph: '+5T11:00' }], ['candles', L('Lampions déjà allumés', 'Candles already lit'), { type: 'number' }],
            ['sample', L('Exemple (personne fictive)', 'Sample (fictional person)'), { type: 'check' }],
            ['services', L('Cérémonies', 'Services'), { list: 'services' }]]
    },
    services: {
        label: L('Cérémonies', 'Services'), title: (x) => [x.kind, x.date].filter(Boolean).join(' · ') || L('Cérémonie', 'Service'),
        blank: () => ({ kind: 'funeral', date: '+3', start: '11:00', end: '12:00', place: '', addr: '' }),
        fields: [['kind', L('Type', 'Kind'), { options: [['visitation', L('Visites', 'Visitation')], ['funeral', L('Funérailles', 'Funeral')], ['celebration', L('Célébration de la vie', 'Celebration of life')], ['memorial', L('Rassemblement commémoratif', 'Memorial')], ['graveside', L('Au cimetière', 'Graveside')]] }],
            ['date', 'Date', { ph: '+3' }], ['start', L('Début', 'Start'), { ph: '11:00' }], ['end', L('Fin', 'End'), { ph: '12:30' }], ['place', L('Lieu', 'Place')], ['addr', L('Adresse (itinéraire)', 'Address (directions)')]]
    },
    packages: {
        label: L('Forfaits et prix', 'Packages & prices'), icon: 'sell', title: (x) => x.title_fr || x.title || L('Forfait', 'Package'),
        blank: () => ({ title: '', title_fr: '', price: 0, items: '', items_fr: '', featured: false }),
        fields: [['title', L('Nom', 'Name'), { pair: true }], ['price', L('Prix « à partir de »', 'Price "from"'), { type: 'number' }], ['featured', L('Mis en avant', 'Highlighted'), { type: 'check' }], ['items', L('Ce qui est compris (une ligne par élément)', 'What is included (one line each)'), { pair: true, area: 4 }]]
    },
    plan: {
        label: L('Estimateur de préarrangements', 'Plan-ahead estimator'), icon: 'calculate', title: (x) => x.title_fr || x.title || L('Étape', 'Step'),
        hint: L('Une étape par question. « Plusieurs choix » = cases à cocher, sinon un seul choix (obligatoire). La dernière étape (coordonnées) est ajoutée automatiquement.', 'One step per question. "Several choices" = checkboxes, otherwise one choice (required). The last step (contact details) is added automatically.'),
        blank: () => ({ title: '', title_fr: '', sub: '', sub_fr: '', multi: false, options: [] }),
        fields: [['title', L('Question', 'Question'), { pair: true }], ['sub', L('Précision', 'Hint'), { pair: true }], ['multi', L('Plusieurs choix', 'Several choices'), { type: 'check' }], ['options', L('Choix', 'Choices'), { list: 'options' }]]
    },
    options: {
        label: L('Choix', 'Choices'), title: (x) => x.title_fr || x.title || L('Choix', 'Choice'),
        blank: () => ({ title: '', title_fr: '', desc: '', desc_fr: '', price: 0 }),
        fields: [['title', L('Choix', 'Choice'), { pair: true }], ['desc', 'Description', { pair: true }], ['price', L('Prix (0 = inclus)', 'Price (0 = included)'), { type: 'number' }]]
    },
    checklist: {
        label: L('Besoin immédiat : étapes', 'Immediate need: steps'), icon: 'checklist', title: (x) => x.title_fr || x.title || L('Étape', 'Step'),
        blank: () => ({ title: '', title_fr: '', text: '', text_fr: '' }),
        fields: [['title', L('Étape', 'Step'), { pair: true }], ['text', L('Texte', 'Text'), { pair: true, area: 3 }]]
    },
    events: {
        label: L('Soutien au deuil : rencontres', 'Grief support: gatherings'), icon: 'event', title: (x) => x.title_fr || x.title || L('Rencontre', 'Gathering'),
        blank: () => ({ date: '+7', title: '', title_fr: '', text: '', text_fr: '' }),
        fields: [['date', 'Date', { ph: '+7' }], ['title', L('Titre', 'Title'), { pair: true }], ['text', L('Détails', 'Details'), { pair: true }]]
    }
});

const TITLES = [['recentTitle', L('Titre : avis récents', 'Title: recent obituaries')], ['obitsTitle', L('Titre : avis de décès', 'Title: obituaries')], ['immTitle', L('Titre : besoin immédiat', 'Title: immediate need')], ['planTitle', L('Titre : préarrangements', 'Title: plan ahead')], ['pricesTitle', L('Titre : prix', 'Title: prices')], ['faithsTitle', L('Titre : fois et traditions', 'Title: faiths')], ['griefTitle', L('Titre : soutien au deuil', 'Title: grief support')]];

export function funeralBlock() { return `<div class="df" id="df-root"></div>`; }

/**
 * root: #df-root · state: { get, set } of demo.funeral · vertical: { get, set } of demo.vertical
 * demo(): the demo as edited · apply(demo): replaces the editor's demo (pages, copy…) after "Apply the model".
 */
export function mountFuneralEditor(root, { state, vertical, demo, apply, changed }) {
    if (!root) return;
    if (!document.getElementById('df-css')) { const st = document.createElement('style'); st.id = 'df-css'; st.textContent = CSS; document.head.appendChild(st); }
    const open = new Set(['obits']);
    const second = () => (['es', 'ko'].includes(demo().lang2) ? demo().lang2.toUpperCase() : 'FR');
    const F = () => state.get() || {};
    const save = (f) => { state.set(f); changed?.(); };

    const input = (path, k, lab, o = {}, obj) => {
        const v = obj?.[k];
        if (o.type === 'check') return `<label class="df-chk df-f"><input type="checkbox" data-p="${path}.${k}" ${v ? 'checked' : ''}> ${esc(lab)}</label>`;
        if (o.options) return `<div class="df-f"><label>${esc(lab)}</label><select class="form-input" data-p="${path}.${k}">${o.options.map(([val, l]) => `<option value="${esc(val)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
        const field = (kk, l) => (o.area ? `<textarea class="form-input" rows="${o.area}" data-p="${path}.${kk}">${esc(obj?.[kk])}</textarea>` : `<input class="form-input" type="${o.type === 'number' ? 'number' : 'text'}" data-p="${path}.${kk}" value="${esc(obj?.[kk])}" placeholder="${esc(o.ph || '')}">`);
        if (o.pair) return `<div class="df-f"><label>${esc(lab)} (${second()})</label>${field(`${k}_fr`)}</div><div class="df-f"><label>${esc(lab)} (EN)</label>${field(k)}</div>`;
        return `<div class="df-f ${o.span ? 'span' : ''}"><label>${esc(lab)}</label>${field(k)}</div>`;
    };
    const list = (path, kind, arr) => {
        const S = SCHEMA()[kind];
        const items = Array.isArray(arr) ? arr : [];
        return `${items.map((x, i) => `<div class="df-item"><header><span>${esc(S.title(x))}</span>
            <button type="button" data-act="up" data-l="${path}" data-i="${i}" ${i ? '' : 'disabled'} title="${L('Monter', 'Move up')}"><span class="material-icons">arrow_upward</span></button>
            <button type="button" data-act="down" data-l="${path}" data-i="${i}" ${i < items.length - 1 ? '' : 'disabled'} title="${L('Descendre', 'Move down')}"><span class="material-icons">arrow_downward</span></button>
            <button type="button" class="del" data-act="del" data-l="${path}" data-i="${i}" title="${L('Retirer', 'Remove')}"><span class="material-icons">delete_outline</span></button></header>
            <div class="df-g">${S.fields.map(([k, lab, o = {}]) => o.list ? `<div class="df-sub"><b>${esc(lab)}</b>${list(`${path}.${i}.${k}`, o.list, x[k])}</div>` : input(`${path}.${i}`, k, lab, o, x)).join('')}</div></div>`).join('')}
            <button type="button" class="btn btn-secondary btn-sm df-add" data-act="add" data-l="${path}" data-kind="${kind}"><span class="material-icons" style="font-size:16px;">add</span> ${L('Ajouter', 'Add')}</button>`;
    };
    const group = (key, icon, label, count, body) => `<details class="df-grp" data-g="${key}" ${open.has(key) ? 'open' : ''}><summary><span class="material-icons">${icon}</span>${esc(label)}${count !== null ? `<i>${count}</i>` : ''}</summary><div class="df-body">${body}</div></details>`;

    const render = () => {
        if (vertical.get() !== 'funeral') {
            root.innerHTML = `<div class="df-off"><span class="material-icons" style="color:var(--gold)">local_florist</span><span style="flex:1 1 260px">${L('Transforme cette démo en site de résidence funéraire : avis de décès (lampions, livre de condoléances, diffusion en direct), besoin immédiat 24/7, estimateur de préarrangements, prix, soutien au deuil. Vos textes, photos, couleurs et designs sont conservés.', 'Turns this demo into a funeral home site: obituaries (candles, guestbook, livestream), 24/7 immediate need, plan-ahead estimator, prices, grief support. Your texts, photos, colours and designs are kept.')}</span>
                <button type="button" class="btn btn-primary btn-sm" data-act="enable"><span class="material-icons" style="font-size:16px;">auto_awesome</span> ${L('Appliquer le modèle funéraire', 'Apply the funeral model')}</button></div>`;
            return;
        }
        const f = F(), S = SCHEMA();
        const pairRow = (k, lab, o = {}) => input('f', k, lab, o, f);
        root.innerHTML = `
            <div class="df-bar"><p>${L('Modèle « Résidence funéraire » actif. Ces sections se placent sur les pages (section Pages) : clés', 'Funeral home model on. These sections are placed on the pages (Pages section): keys')} ${KEYS.map(k => `<code>${k}</code>`).join(' ')}.</p>
                <button type="button" class="btn btn-secondary btn-sm" data-act="pages" title="${L('Remplace les pages par les 7 pages du modèle', 'Replaces the pages with the 7 model pages')}"><span class="material-icons" style="font-size:16px;">layers</span> ${L('Pages du modèle', 'Model pages')}</button>
                <button type="button" class="btn btn-secondary btn-sm" data-act="reset" title="${L('Remet les avis, prix, étapes… du modèle, dans la langue 2 actuelle', 'Puts back the model obituaries, prices, steps… in the current second language')}"><span class="material-icons" style="font-size:16px;">restart_alt</span> ${L('Contenu du modèle', 'Model content')}</button>
                <button type="button" class="btn btn-secondary btn-sm" data-act="disable" title="${L('Retire le modèle funéraire (les données restent enregistrées)', 'Turns the funeral model off (the data stays saved)')}"><span class="material-icons" style="font-size:16px;">block</span> ${L('Désactiver', 'Turn off')}</button></div>
            ${group('main', 'ads_click', L('Boutons d’action et réglages', 'Action buttons & settings'), null, `<p class="df-hint">${L('Le bouton principal mène à la page qui contient « Besoin immédiat » (f_immediate), le second à « Préarrangements » (f_plan).', 'The main button goes to the page holding "Immediate need" (f_immediate), the second one to "Plan ahead" (f_plan).')}</p>
                <div class="df-g">${pairRow('ctaHelp', L('Bouton principal', 'Main button'))}${pairRow('ctaPlan', L('Bouton secondaire', 'Secondary button'))}
                <div class="df-f"><label>${L('Devise des prix', 'Price currency')}</label><select class="form-input" data-p="f.currency">${['CAD', 'USD'].map(c => `<option ${(f.currency || 'CAD') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
                <div class="df-f"><label>${L('Ligne de crise (vide = cachée)', 'Crisis line (empty = hidden)')}</label><input class="form-input" data-p="f.crisisLine" value="${esc(f.crisisLine ?? (f.currency === 'USD' ? '988' : '9-8-8'))}"></div></div>`)}
            ${['obits', 'packages', 'plan', 'checklist', 'events'].map(k => group(k, S[k].icon, S[k].label, (f[k] || []).length, `${S[k].hint ? `<p class="df-hint">${S[k].hint}</p>` : ''}${list(`f.${k}`, k, f[k])}`)).join('')}
            ${group('texts', 'notes', L('Textes et titres', 'Texts & titles'), null, `<div class="df-g">${pairRow('faiths', L('Fois et traditions (une par ligne)', 'Faiths (one per line)'), { area: 5 })}${pairRow('priceNote', L('Note sous les prix', 'Note under the prices'), { area: 3 })}${pairRow('estimateNote', L('Note sous l’estimation', 'Note under the estimate'), { area: 2 })}${pairRow('griefSub', L('Sous-titre soutien au deuil', 'Grief support subtitle'), { area: 2 })}</div>
                <p class="df-hint">${L('Titres des sections : vide = titre par défaut.', 'Section titles: empty = default title.')}</p><div class="df-g">${TITLES.map(([k, lab]) => input('f.labels', k, lab, { pair: true }, f.labels || {})).join('')}</div>`)}`;
    };

    // ---------- state by path ("f.obits.0.services.1.date") ----------
    const walk = (f, path) => {
        const parts = path.split('.').slice(1);
        let o = f;
        for (let i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null) o[parts[i]] = /^\d+$/.test(parts[i + 1]) ? [] : {}; o = o[parts[i]]; }
        return [o, parts[parts.length - 1]];
    };
    root.addEventListener('input', (e) => {
        const el = e.target.closest('[data-p]'); if (!el) return;
        e.stopPropagation();                                  // the editor refreshes once, below
        const f = clone(F()) || {};
        const [o, k] = walk(f, el.dataset.p);
        o[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (Number(el.value) || 0) : el.value;
        if (/^f\.labels\./.test(el.dataset.p) && !o[k]) delete o[k];
        save(f);
        const head = el.closest('.df-item')?.querySelector(':scope > header span');
        if (head) { const path = el.dataset.p.split('.'); const kind = path[path.length - 3]; const S = SCHEMA()[kind]; if (S) head.textContent = S.title(o); }
    });
    root.addEventListener('change', (e) => { if (e.target.closest('[data-p]')) e.stopPropagation(); });   // saved on "input" already
    root.addEventListener('toggle', (e) => { const g = e.target.closest?.('.df-grp'); if (g) { if (g.open) open.add(g.dataset.g); else open.delete(g.dataset.g); } }, true);
    root.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        e.preventDefault();
        const act = b.dataset.act;
        if (act === 'enable') { apply(applyFuneralTemplate(demo(), { pages: !(demo().pages || []).length || await ask(L('Remplacer les pages actuelles par les 7 pages du modèle funéraire ? (Accueil, Avis de décès, Services et prix, Préarrangements, À propos, Soutien au deuil, Besoin immédiat)', 'Replace the current pages with the 7 funeral model pages? (Home, Obituaries, Services & prices, Plan ahead, About, Grief support, Immediate need)')) })); return render(); }
        if (act === 'disable') { vertical.set(''); changed?.(); return render(); }
        if (act === 'pages') { if (await ask(L('Remplacer toutes les pages par les 7 pages du modèle funéraire ?', 'Replace every page with the 7 funeral model pages?'))) { apply(applyFuneralTemplate(demo(), { pages: true })); render(); } return; }
        if (act === 'reset') { if (await ask(L('Remettre les avis de décès, prix, étapes et rencontres du modèle ? Ce que vous avez changé ici sera remplacé.', 'Put back the model obituaries, prices, steps and gatherings? What you changed here will be replaced.'))) { const d = demo(); save(funeralPreset({ lang2: d.lang2 === 'es' ? 'es' : 'fr', currency: F().currency || d.pricing?.currency || 'CAD', name: d.clinicName }).funeral); render(); } return; }
        const f = clone(F()) || {};
        const path = b.dataset.l;
        const [o, k] = walk(f, path); if (!Array.isArray(o[k])) o[k] = [];
        const arr = o[k], i = Number(b.dataset.i);
        if (act === 'add') { arr.push(SCHEMA()[b.dataset.kind].blank()); const g = path.split('.')[1]; open.add(g); }
        else if (act === 'del') arr.splice(i, 1);
        else if (act === 'up' && i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
        else if (act === 'down' && i < arr.length - 1) [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
        save(f); render();
    });
    const ask = async (msg) => (window.erpConfirm ? window.erpConfirm(msg) : true);
    render();
    return { render };
}
