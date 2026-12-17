/**
 * Marketing › Créer: the guided way to make content in quantity (backend marketing/batch.js).
 *   1 Type → 2 Plateforme → 3 Idées (the AI proposes, Benjamin ticks) → 4 Production (3 at a time, in this tab)
 *   → 5 Programmer (spread over the days, approve what the check passed, download the batch: ZIP of images + CSV).
 * Publishing stays manual: the calendar is the list of what to post each day.
 * Helpers (api, drawing, badges…) come from marketing.js through renderCreate(host, h).
 */
const LS = 'erp_marketing_create_v1';
const TYPES = {
    meme: { icon: 'sentiment_very_satisfied', label: 'Mème', desc: 'Humour sur les situations vraies des clients. Texte posé par l\'ERP, sans faute.' },
    image: { icon: 'image', label: 'Image', desc: 'Une belle image IA avec un titre court posé dessus.' },
    video: { icon: 'movie', label: 'Vidéo', desc: 'Motion graphic vertical de 15 à 30 s (Reels, Shorts). Export depuis le Studio.' },
    story: { icon: 'record_voice_over', label: 'Vidéo voix off', desc: 'Une situation d’entreprise racontée, puis la solution. 45 à 75 s, voix anglaise (Katie) et sous-titres. Export depuis le Studio.' },
    cartoon: { icon: 'theater_comedy', label: 'Vidéo personnages', desc: 'Un épisode de la série animée : le patron du métier, Q et Ringo. 18 à 35 s, une voix par personnage, bruitages et musique. Anglais. Export depuis le Studio.' },
    sms: { icon: 'sms', label: 'Conversation SMS', desc: 'L’écran d’un téléphone : un client écrit à une entreprise, Q répond (prix, heures, rendez-vous, urgence…). 15 à 35 s, sons d’envoi et de réception. Export depuis le Studio.' },
    pixel: { icon: 'videogame_asset', label: 'Vidéo pixel art', desc: 'Un niveau de jeu de plateforme rétro : le patron affronte les défis de sa journée (téléphone, paperasse, no-show…), Q arrive en power-up. 20 à 35 s, sons 8-bit et musique. Export depuis le Studio.' },
    tale: { icon: 'emoji_people', label: 'Histoire illustrée', desc: 'Des personnages simples avec de grosses émotions, en gros plans : le client qui ne joint personne, le concurrent qui gagne, Q qui répond. 25 à 40 s, voix anglaise (Katie), musique et bruitages. Export depuis le Studio.' },
    post: { icon: 'article', label: 'Texte', desc: 'Une publication texte seule.' }
};
const PLATFORMS = {
    facebook: { icon: 'facebook', label: 'Facebook', types: ['meme', 'image', 'video', 'story', 'cartoon', 'sms', 'pixel', 'tale', 'post'], note: 'Mèmes carrés, images 4:5, Reels verticaux.' },
    instagram: { icon: 'photo_camera', label: 'Instagram', types: ['meme', 'image', 'video', 'story', 'cartoon', 'sms', 'pixel', 'tale'], note: 'Format 4:5, légende avec accroche et 3 à 5 hashtags.' },
    youtube: { icon: 'smart_display', label: 'YouTube', types: ['video', 'story', 'cartoon', 'sms', 'pixel', 'tale'], note: 'Shorts verticaux, titre pensé pour la recherche.' }
};
const STEPS = ['Type', 'Plateforme', 'Idées', 'Production', 'Programmer'];
const STATUS_FR = { draft: 'brouillon', review: 'à revoir', approved: 'approuvé', rejected: 'rejeté', published: 'publié' };
const LANG_NAMES = { fr: 'Français', en: 'English', es: 'Español' };

const cs = {
    step: 0, type: '', platform: '', topic: '', count: 10, langs: null, images: true, audience: 'client',
    ideas: [], batchId: null, plan: { start: '', everyDays: 1, time: '09:00', skipWeekends: false },
    // not persisted
    batch: null, busy: false, running: false, stop: false, usage: null, batches: null, msg: ''
};
let H = null, host = null;

function load() {
    try {
        const s = JSON.parse(localStorage.getItem(LS) || '{}');
        for (const k of ['step', 'type', 'platform', 'topic', 'count', 'langs', 'images', 'audience', 'ideas', 'batchId', 'plan']) if (s[k] !== undefined) cs[k] = s[k];
    } catch (_) { }
}
function persist() {
    try { localStorage.setItem(LS, JSON.stringify({ audience: cs.audience, step: cs.step, type: cs.type, platform: cs.platform, topic: cs.topic, count: cs.count, langs: cs.langs, images: cs.images, ideas: cs.ideas, batchId: cs.batchId, plan: cs.plan })); } catch (_) { }
}
let loaded = false;

const market = () => (H.state.brand.market === 'us' ? 'us' : 'ca');
function langs() {
    if (cs.type === 'story' || cs.type === 'cartoon' || cs.type === 'tale') return ['en'];   // voice-over and characters: English only
    const allowed = market() === 'us' ? ['en', 'es'] : ['fr', 'en', 'es'];
    let l = (cs.langs || []).filter(x => allowed.includes(x));
    if (!l.length) l = market() === 'us' ? ['en', 'es'] : ['fr'];
    return l;
}
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const visible = () => host && document.body.contains(host);

export function renderCreate(el, helpers) {
    H = helpers; host = el;
    if (!loaded) { load(); loaded = true; }
    draw();
}

function go(step) { if (cs.running && step < 3) return H.toast('La production est en cours : attendez la fin ou arrêtez-la.', 'error'); cs.step = step; cs.msg = ''; cs.usage = null; persist(); draw(); }

function draw() {
    if (!visible()) return;
    const { esc } = H;
    const reach = [true, !!cs.type, !!cs.type && !!cs.platform, !!cs.batchId, !!cs.batchId];
    host.innerHTML = `<div class="mk-card mk-wiz">
        <ol class="mk-steps">${STEPS.map((s, i) => `<li><button class="${i === cs.step ? 'on' : ''} ${i < cs.step ? 'done' : ''}" data-step="${i}" ${reach[i] ? '' : 'disabled'}><b>${i < cs.step ? '<span class="material-icons">check</span>' : i + 1}</b>${s}</button></li>`).join('')}</ol>
        <div id="mk-wbody"></div></div>
        ${cs.step === 0 ? '<div id="mk-batches"></div>' : ''}`;
    host.querySelectorAll('[data-step]').forEach(b => b.onclick = () => go(Number(b.dataset.step)));
    const body = host.querySelector('#mk-wbody');
    [stepType, stepPlatform, stepIdeas, stepProduce, stepPlan][cs.step](body);
    if (cs.step === 0) recentBatches(host.querySelector('#mk-batches'));
    void esc;
}

// ---------- 1. type ----------
function stepType(body) {
    const { esc } = H;
    body.innerHTML = `<h2 class="mk-wh">Que voulez-vous créer ?</h2>
        <div class="mk-picks">${Object.entries(TYPES).map(([k, t]) => `<button class="mk-pick ${cs.type === k ? 'on' : ''}" data-type="${k}"><span class="material-icons">${t.icon}</span><b>${t.label}</b><small>${esc(t.desc)}</small></button>`).join('')}</div>`;
    body.querySelectorAll('[data-type]').forEach(b => b.onclick = () => {
        if (cs.type !== b.dataset.type) { cs.ideas = []; cs.batchId = null; cs.batch = null; }
        cs.type = b.dataset.type;
        if (cs.platform && !PLATFORMS[cs.platform].types.includes(cs.type)) cs.platform = '';
        go(1);
    });
}

// ---------- 2. platform ----------
function stepPlatform(body) {
    const { esc } = H;
    body.innerHTML = `<h2 class="mk-wh">Pour quelle plateforme ? <small>${TYPES[cs.type].label}</small></h2>
        <div class="mk-picks">${Object.entries(PLATFORMS).map(([k, p]) => { const ok = p.types.includes(cs.type); return `<button class="mk-pick ${cs.platform === k ? 'on' : ''}" data-plat="${k}" ${ok ? '' : 'disabled'}><span class="material-icons">${p.icon}</span><b>${p.label}</b><small>${ok ? esc(p.note) : `Pas de ${TYPES[cs.type].label.toLowerCase()} sur ${p.label} : ${p.types.map(t => TYPES[t].label.toLowerCase()).join(', ')} seulement.`}</small></button>`; }).join('')}</div>`;
    body.querySelectorAll('[data-plat]').forEach(b => b.onclick = () => {
        if (cs.platform !== b.dataset.plat) { cs.batchId = null; cs.batch = null; }
        cs.platform = b.dataset.plat; go(2);
    });
}

// ---------- 3. ideas ----------
const EST_TEXT = 0.04, EST_IDEAS = 0.06, EST_STORY = 0.07 + 0.03, STORY_IMAGES = 7;
const IMG = { square: 0.042, other: 0.063 };
function perItem() {
    if (cs.type === 'story') return EST_STORY + (cs.images ? STORY_IMAGES * IMG.other : 0);
    if (cs.type === 'cartoon' || cs.type === 'tale') return EST_STORY;
    const fmt = cs.platform === 'facebook' && cs.type === 'meme' ? 'square' : 'other';
    const img = cs.type === 'image' || (cs.type === 'meme' && cs.images) ? IMG[fmt] : 0;
    return EST_TEXT + img;
}

async function stepIdeas(body) {
    const { esc, opt, money, plural } = H, b = H.state.brand;
    if (!cs.usage) H.api('/usage').then(r => { cs.usage = r; if (cs.step === 2) stepIdeas(body); }).catch(() => { });
    const picked = cs.ideas.filter(i => i.on), L = langs(), n = picked.length * L.length;
    const est = n * perItem();
    const left = cs.usage ? Math.max(0, Math.min(cs.usage.settings.dailyBudgetUsd - cs.usage.usage.day, cs.usage.settings.monthlyBudgetUsd - cs.usage.usage.month)) : null;
    const langChoices = market() === 'us' ? ['en', 'es'] : ['fr', 'en', 'es'];
    body.innerHTML = `<h2 class="mk-wh">Les idées <small>${TYPES[cs.type].label} · ${PLATFORMS[cs.platform].label}</small></h2>
        <div class="mk-wgrid">
        <div class="mk-fields">
            <div class="mk-row"><div class="mk-f" style="flex:2;"><label for="mk-cname">Pour</label><input class="mk-in" id="mk-cname" value="${esc(b.name)}"></div>
                <div class="mk-f"><label for="mk-cmarket">Marché</label><select class="mk-in" id="mk-cmarket">${opt('ca', 'Canada', market())}${opt('us', 'États-Unis', market())}</select></div></div>
            <div class="mk-f"><label for="mk-cabout">Métier, ville, site <small class="mk-note">si c'est pour un client</small></label><input class="mk-in" id="mk-cabout" value="${esc(b.about)}" placeholder="Ex. : plombier à Dieppe, plomberiex.ca"></div>
            ${cs.type === 'sms' ? `<div class="mk-f"><label for="mk-caud">Qui écrit ?</label><select class="mk-in" id="mk-caud">${opt('client', 'Un client écrit à une entreprise (prix, heures, rendez-vous…)', cs.audience)}${opt('quasar', 'Un propriétaire écrit à Quasar (pourquoi vous ? je peux le faire avec l’IA…)', cs.audience)}</select></div>` : ''}
            <div class="mk-f"><label for="mk-ctopic">Thème <small class="mk-note">facultatif</small></label><textarea class="mk-in" id="mk-ctopic" rows="3" placeholder="Ex. : les appels manqués le soir et la fin de semaine">${esc(cs.topic)}</textarea></div>
            <div class="mk-row"><div class="mk-f"><label for="mk-ccount">Nombre d'idées</label><select class="mk-in" id="mk-ccount">${[5, 10, 20, 30, 40].map(v => opt(String(v), String(v), String(cs.count))).join('')}</select></div>
                <div class="mk-f"><label>Langues</label>${cs.type === 'story' || cs.type === 'cartoon' || cs.type === 'tale' ? `<p class="mk-note" style="margin:8px 0;">Anglais seulement (${cs.type !== 'cartoon' ? 'voix Katie' : 'une voix par personnage'})</p>` : `<div class="mk-checks">${langChoices.map(l => `<label><input type="checkbox" data-lang="${l}" ${L.includes(l) ? 'checked' : ''}>${LANG_NAMES[l]}</label>`).join('')}</div>`}</div></div>
            ${cs.type === 'meme' ? `<label class="mk-ack"><input type="checkbox" id="mk-cimg" ${cs.images ? 'checked' : ''}><span>Image de fond IA pour chaque mème (sinon fond aux couleurs de la marque, sans frais d'image).</span></label>` : ''}
            ${cs.type === 'image' ? '<p class="mk-note">Chaque contenu a son image IA.</p>' : ''}
            ${cs.type === 'story' ? `<label class="mk-ack"><input type="checkbox" id="mk-cimg" ${cs.images ? 'checked' : ''}><span>Une illustration IA pour chaque scène (environ ${STORY_IMAGES} images par vidéo). Sinon : animation aux couleurs de la marque seulement.</span></label>` : ''}
            <div class="mk-row"><button class="mk-btn primary" id="mk-cgen" ${cs.busy ? 'disabled' : ''}><span class="material-icons ${cs.busy ? 'rotating' : ''}">${cs.busy ? 'autorenew' : 'lightbulb'}</span>${cs.busy ? 'L\'IA cherche des idées…' : cs.ideas.length ? `${cs.count} idées de plus` : `Proposer ${cs.count} idées`}</button>
                <span class="mk-note" style="align-self:center;">≈ ${money(EST_IDEAS)}</span></div>
            ${cs.msg ? `<p class="mk-note" style="color:#fca5a5;">${esc(cs.msg)}</p>` : ''}
        </div>
        <div class="mk-ideas">
            ${cs.ideas.length ? `<div class="mk-row" style="align-items:center;"><b>${plural(picked.length, 'idée')} sur ${cs.ideas.length}</b>
                <button class="mk-btn" id="mk-call">Tout cocher</button><button class="mk-btn" id="mk-cnone">Tout décocher</button></div>
                <ul class="mk-ilist">${cs.ideas.map((i, k) => `<li class="${i.on ? 'on' : ''}"><input type="checkbox" data-on="${k}" ${i.on ? 'checked' : ''} aria-label="Garder cette idée">
                    <div><input class="mk-iin" data-title="${k}" value="${esc(i.title)}" aria-label="Idée"><small>${esc(i.angle)}</small></div>
                    <button class="mk-ibtn" data-del="${k}" title="Retirer" aria-label="Retirer"><span class="material-icons">close</span></button></li>`).join('')}</ul>`
            : `<p class="mk-empty">Cliquez « Proposer des idées » : l'IA propose des idées courtes. Vous gardez celles qui vous plaisent, vous pouvez les réécrire ou ajouter les vôtres.</p>`}
            <div class="mk-row"><input class="mk-in" id="mk-cown" placeholder="Ajouter ma propre idée" style="flex:3;"><button class="mk-btn" id="mk-cadd"><span class="material-icons">add</span>Ajouter</button></div>
        </div></div>
        <div class="mk-wfoot">
            <span>${n ? `<b>${plural(n, 'contenu')}</b> (${plural(picked.length, 'idée')} × ${plural(L.length, 'langue')}) · coût estimé ≈ <b>${money(est)}</b>` : 'Cochez les idées à produire.'}
                ${left !== null && n ? ` · reste au plafond : ${money(left)}${est > left ? ' <b style="color:#fca5a5;">· le plafond arrêtera la production avant la fin (Coûts)</b>' : ''}` : ''}</span>
            <button class="mk-btn primary" id="mk-claunch" ${n && !cs.busy ? '' : 'disabled'}><span class="material-icons">play_arrow</span>Lancer la production</button></div>`;
    const $ = (id) => body.querySelector(id);
    $('#mk-cname').oninput = (e) => { b.name = e.target.value; b.site = /quasar/i.test(b.name) ? 'solutionsquasar.ca' : ''; H.persistMain(); };
    $('#mk-cabout').oninput = (e) => { b.about = e.target.value; H.persistMain(); };
    $('#mk-cmarket').onchange = (e) => { b.market = e.target.value; cs.langs = null; H.persistMain(); persist(); stepIdeas(body); };
    $('#mk-ctopic').oninput = (e) => { cs.topic = e.target.value; persist(); };
    $('#mk-caud')?.addEventListener('change', (e) => { cs.audience = e.target.value; persist(); });
    $('#mk-ccount').onchange = (e) => { cs.count = Number(e.target.value); persist(); stepIdeas(body); };
    body.querySelectorAll('[data-lang]').forEach(c => c.onchange = () => { cs.langs = [...body.querySelectorAll('[data-lang]:checked')].map(x => x.dataset.lang); persist(); stepIdeas(body); });
    $('#mk-cimg')?.addEventListener('change', (e) => { cs.images = e.target.checked; persist(); stepIdeas(body); });
    $('#mk-cgen').onclick = () => genIdeas(body);
    $('#mk-call')?.addEventListener('click', () => { cs.ideas.forEach(i => { i.on = true; }); persist(); stepIdeas(body); });
    $('#mk-cnone')?.addEventListener('click', () => { cs.ideas.forEach(i => { i.on = false; }); persist(); stepIdeas(body); });
    body.querySelectorAll('[data-on]').forEach(c => c.onchange = () => { cs.ideas[Number(c.dataset.on)].on = c.checked; persist(); stepIdeas(body); });
    body.querySelectorAll('[data-title]').forEach(i => i.oninput = () => { cs.ideas[Number(i.dataset.title)].title = i.value; persist(); });
    body.querySelectorAll('[data-del]').forEach(x => x.onclick = () => { cs.ideas.splice(Number(x.dataset.del), 1); persist(); stepIdeas(body); });
    const add = () => { const v = $('#mk-cown').value.trim(); if (!v) return; cs.ideas.push({ id: Math.random().toString(16).slice(2, 10), title: v, angle: 'Idée ajoutée par vous.', on: true }); persist(); stepIdeas(body); };
    $('#mk-cadd').onclick = add;
    $('#mk-cown').onkeydown = (e) => { if (e.key === 'Enter') add(); };
    $('#mk-claunch').onclick = () => launch();
}

async function genIdeas(body) {
    if (cs.busy) return;
    cs.busy = true; cs.msg = ''; stepIdeas(body);
    try {
        const b = H.state.brand;
        const r = await H.api('/ideas', { method: 'POST', body: { type: cs.type, audience: cs.audience, platform: cs.platform, count: cs.count, topic: cs.topic, market: market(), brand: { name: b.name, about: b.about, accent: b.accent }, exclude: cs.ideas.map(i => i.title) } });
        cs.ideas.push(...(r.ideas || []).map(i => ({ ...i, on: false })));
        cs.usage = null;
    } catch (e) { cs.msg = e.message; }
    cs.busy = false; persist();
    if (cs.step === 2 && visible()) stepIdeas(body);
}

async function launch() {
    const picked = cs.ideas.filter(i => i.on);
    if (!picked.length) return;
    cs.busy = true; draw();
    try {
        const b = H.state.brand;
        const r = await H.api('/batches', { method: 'POST', body: { type: cs.type, audience: cs.audience, platform: cs.platform, langs: langs(), market: market(), images: cs.images, topic: cs.topic, brand: { name: b.name, about: b.about, accent: b.accent }, ideas: picked.map(i => ({ id: i.id, title: i.title, angle: i.angle })) } });
        cs.batchId = r.batch.id; cs.batch = { ...r.batch, items: [] }; cs.plan = { ...cs.plan, start: '' };
        cs.ideas = cs.ideas.filter(i => !i.on);   // what was not picked stays for a next batch
        cs.busy = false; cs.step = 3; persist(); draw();
        run();
    } catch (e) { cs.busy = false; cs.msg = e.message; draw(); }
}

// ---------- 4. production ----------
async function refreshBatch() {
    if (!cs.batchId) return null;
    const r = await H.api(`/batches/${encodeURIComponent(cs.batchId)}`);
    cs.batch = r.batch; return cs.batch;
}
let redrawTimer = 0;
function redrawSoon() { clearTimeout(redrawTimer); redrawTimer = setTimeout(async () => { await refreshBatch().catch(() => { }); if (visible() && (cs.step === 3 || cs.step === 4)) draw(); }, 600); }

async function run() {
    if (cs.running || !cs.batchId) return;
    cs.running = true; cs.stop = false; cs.msg = '';
    try { await refreshBatch(); } catch (e) { cs.running = false; cs.msg = e.message; draw(); return; }
    const id = encodeURIComponent(cs.batchId);
    const todo = cs.batch.jobs.filter(j => j.status === 'pending' || (j.status === 'done' && hasMedia(cs.batch) && !j.image));
    let i = 0, fatal = '';
    const worker = async () => {
        while (!cs.stop && !fatal && i < todo.length) {
            const j = todo[i++];
            try {
                let needsImage = hasMedia(cs.batch) && j.status === 'done';
                if (j.status === 'pending') { const r = await H.api(`/batches/${id}/produce`, { method: 'POST', body: { key: j.key } }); needsImage = hasMedia(cs.batch) && r.needsImage !== false; }
                redrawSoon();
                // media: the image of a meme, or the voices then the scene images of a voice-over video (one call each)
                for (let n = 0; needsImage && !cs.stop && !fatal && n < 20; n++) {
                    const m = await H.api(`/batches/${id}/media`, { method: 'POST', body: { key: j.key } });
                    redrawSoon();
                    if (!m.remaining) break;
                }
            } catch (e) {
                if (/plafond/i.test(e.message)) fatal = e.message;
                redrawSoon();
            }
        }
    };
    draw();
    await Promise.all([worker(), worker(), worker()]);
    cs.running = false;
    if (fatal) cs.msg = fatal;
    await refreshBatch().catch(() => { });
    if (visible() && cs.step === 3) draw();
    const b = cs.batch;
    if (b && !fatal && !cs.stop) H.toast(b.errors ? `Production terminée : ${b.errors} à reprendre.` : 'Production terminée.');
}

const hasMedia = (b) => !!(b?.images || b?.type === 'story' || b?.type === 'cartoon' || b?.type === 'tale');   // voice-over and character videos always have their voices to make
function progress(b) {
    const total = b.jobs.length;
    const imgTotal = hasMedia(b) ? b.jobs.filter(j => j.image !== 'none').length : 0, imgDone = hasMedia(b) ? b.jobs.filter(j => j.image === 'done').length : 0;
    const done = b.done + imgDone, all = total + imgTotal;
    return { total, pct: all ? Math.round(done / all * 100) : 0, imgDone, imgTotal };
}

async function stepProduce(body) {
    const { esc, money, plural } = H;
    if (!cs.batch || cs.batch.id !== cs.batchId) {
        body.innerHTML = '<p class="mk-sub">Chargement du lot…</p>';
        try { await refreshBatch(); } catch (e) { body.innerHTML = `<p class="mk-sub">Lot introuvable : ${esc(e.message)}</p>`; return; }
        if (cs.step === 3 && visible()) draw();
        return;
    }
    const b = cs.batch, pr = progress(b);
    const errs = b.jobs.filter(j => j.status === 'error' || j.image === 'error');
    const left = b.jobs.some(j => j.status === 'pending' || (hasMedia(b) && j.status === 'done' && !j.image));
    const spent = (b.items || []).reduce((s, x) => s + (x.cost?.usd || 0), 0);
    body.innerHTML = `<h2 class="mk-wh">Production <small>${TYPES[b.type]?.label || ''} · ${PLATFORMS[b.platform]?.label || ''} · ${b.langs.map(l => LANG_NAMES[l]).join(' + ')}</small></h2>
        <div class="mk-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pr.pct}"><div style="width:${pr.pct}%"></div></div>
        <p class="mk-note">${b.done} / ${plural(pr.total, 'contenu')} écrit${b.done > 1 ? 's' : ''}${hasMedia(b) ? ` · ${pr.imgDone} / ${pr.imgTotal} ${b.type === 'story' ? 'avec voix et images' : b.type === 'cartoon' || b.type === 'tale' ? 'avec leurs voix' : pr.imgTotal > 1 ? 'images' : 'image'}` : ''} · dépensé ${money(spent)} (estimé ${money(b.estimate?.usd)})
            ${cs.running ? ' · <span class="material-icons rotating" style="font-size:14px;vertical-align:-2px;color:var(--gold)">autorenew</span> en cours : gardez cet onglet ouvert' : ''}</p>
        ${cs.msg ? `<p class="mk-note" style="color:#fca5a5;">${esc(cs.msg)}</p>` : ''}
        <div class="mk-row">
            ${cs.running ? '<button class="mk-btn" id="mk-pstop"><span class="material-icons">pause</span>Arrêter</button>' : left ? '<button class="mk-btn primary" id="mk-prun"><span class="material-icons">play_arrow</span>Reprendre la production</button>' : ''}
            ${errs.length && !cs.running ? `<button class="mk-btn" id="mk-pretry"><span class="material-icons">replay</span>Reprendre les ${plural(errs.length, 'erreur')}</button>` : ''}
            ${!cs.running && b.done ? '<button class="mk-btn primary" id="mk-pnext"><span class="material-icons">event</span>Programmer</button>' : ''}</div>
        ${errs.length ? `<ul class="mk-errs">${errs.map(j => `<li><span class="material-icons">error</span>${esc(b.ideas.find(x => x.id === j.ideaId)?.title || j.key)} (${j.lang.toUpperCase()}) : ${esc(j.error || 'erreur')}</li>`).join('')}</ul>` : ''}
        ${itemsGrid(b)}`;
    const $ = (id) => body.querySelector(id);
    $('#mk-pstop')?.addEventListener('click', () => { cs.stop = true; H.toast('Arrêt après les contenus en cours.'); });
    $('#mk-prun')?.addEventListener('click', run);
    $('#mk-pnext')?.addEventListener('click', () => go(4));
    $('#mk-pretry')?.addEventListener('click', async () => {
        for (const j of errs) await H.api(`/batches/${encodeURIComponent(b.id)}/retry`, { method: 'POST', body: { key: j.key } }).catch(() => { });
        run();
    });
    wireGrid(body, b);
}

function itemsGrid(b) {
    const { esc, badge, guardSummary } = H;
    const order = new Map(b.jobs.map((j, i) => [j.itemId, i]));
    const items = [...(b.items || [])].sort((x, y) => (order.get(x.id) ?? 999) - (order.get(y.id) ?? 999));
    if (!items.length) return '<p class="mk-empty">Les contenus s\'affichent ici au fur et à mesure.</p>';
    return `<div class="mk-lib">${items.map(it => `<div class="mk-card mk-libc">${it.kind === 'post' ? `<div class="mk-post" style="border:0;border-radius:0;aspect-ratio:1;overflow:hidden;font-size:.8rem;">${esc(it.spec?.post?.text || '')}</div>` : `<canvas data-bthumb="${esc(it.id)}" width="540" height="540"></canvas>`}
        <div class="mk-libb"><strong title="${esc(it.title)}">${esc(it.title)}</strong>
            <div class="mk-meta">${badge(it.status)}${guardSummary(it.guard)}</div>
            <small>${(it.lang || '').toUpperCase()}${it.schedule ? ` · ${H.fmtDate(it.schedule.date)}${it.schedule.time ? ' ' + it.schedule.time.replace(':', ' h ') : ''}` : ''} · ${H.money(it.cost?.usd)}</small>
            <div class="mk-row"><button class="mk-btn" data-brev="${esc(it.id)}"><span class="material-icons">rate_review</span>Revoir</button><button class="mk-ibtn" data-bopen="${esc(it.id)}" title="Modifier dans le Studio" aria-label="Modifier dans le Studio"><span class="material-icons">edit</span></button></div></div></div>`).join('')}</div>`;
}
function wireGrid(body, b) {
    const byId = (id) => (b.items || []).find(x => x.id === id);
    body.querySelectorAll('[data-bthumb]').forEach(cv => { const it = byId(cv.dataset.bthumb); if (it) H.drawThumb(cv, it); });
    body.querySelectorAll('[data-brev]').forEach(x => x.onclick = () => H.review(x.dataset.brev));
    body.querySelectorAll('[data-bopen]').forEach(x => x.onclick = () => { const it = byId(x.dataset.bopen); if (it) H.openInStudio(it); });
}

// ---------- 5. plan ----------
async function stepPlan(body) {
    const { esc, plural, money } = H;
    if (!cs.batch || cs.batch.id !== cs.batchId) { body.innerHTML = '<p class="mk-sub">Chargement du lot…</p>'; try { await refreshBatch(); } catch (e) { body.innerHTML = `<p class="mk-sub">${esc(e.message)}</p>`; return; } if (visible()) draw(); return; }
    const b = cs.batch, p = cs.plan;
    if (!p.start) p.start = b.plan?.start || tomorrow();
    const items = b.items || [];
    const slots = new Set(b.jobs.filter(j => items.some(x => x.id === j.itemId && x.status !== 'rejected')).map(j => j.ideaId)).size;
    const count = (s) => items.filter(x => x.status === s).length;
    const clean = items.filter(x => (x.status === 'draft' || x.status === 'review') && !x.guard?.errors && !x.guard?.warnings).length;
    const warn = items.filter(x => (x.status === 'draft' || x.status === 'review') && !x.guard?.errors && x.guard?.warnings).length;
    const blocked = items.filter(x => (x.status === 'draft' || x.status === 'review') && x.guard?.errors).length;
    let range = '';
    try { const d = planDates(p, slots); range = d.length ? `du ${H.fmtDate(d[0])} au ${H.fmtDate(d[d.length - 1])}` : ''; } catch (_) { }
    const visual = items.filter(x => x.kind === 'meme').length, videos = items.filter(x => x.kind === 'video').length;
    body.innerHTML = `<h2 class="mk-wh">Programmer <small>${plural(items.length, 'contenu')} · ${PLATFORMS[b.platform]?.label || ''}</small></h2>
        <div class="mk-wgrid">
        <div class="mk-fields"><h3 class="mk-h3">1. Les dates</h3>
            <div class="mk-row"><div class="mk-f"><label for="mk-pstart">Premier jour</label><input type="date" class="mk-in" id="mk-pstart" value="${esc(p.start)}"></div>
                <div class="mk-f"><label for="mk-pevery">Rythme</label><select class="mk-in" id="mk-pevery">${[[1, 'Chaque jour'], [2, 'Aux 2 jours'], [3, 'Aux 3 jours'], [7, 'Chaque semaine']].map(([v, l]) => H.opt(String(v), l, String(p.everyDays))).join('')}</select></div>
                <div class="mk-f"><label for="mk-ptime">Heure</label><input type="time" class="mk-in" id="mk-ptime" value="${esc(p.time)}"></div></div>
            <label class="mk-ack"><input type="checkbox" id="mk-pwe" ${p.skipWeekends ? 'checked' : ''}><span>Sauter les samedis et dimanches</span></label>
            <p class="mk-note">${plural(slots, 'jour')} de publication ${range}${b.langs.length > 1 ? ` · les ${b.langs.length} langues d'une même idée partagent le même jour` : ''}<br>Les dates se changent ensuite une par une dans le calendrier.</p>
            <div class="mk-row"><button class="mk-btn primary" id="mk-papply" ${slots ? '' : 'disabled'}><span class="material-icons">event</span>${b.plan ? 'Replanifier' : 'Placer dans le calendrier'}</button></div>
        </div>
        <div class="mk-fields"><h3 class="mk-h3">2. L'approbation</h3>
            <p class="mk-note">${count('approved')} approuvé${count('approved') > 1 ? 's' : ''} · ${plural(clean, 'contenu')} sans alerte · ${plural(warn, 'contenu')} avec alertes à revoir un par un${blocked ? ` · <b style="color:#fca5a5;">${blocked} bloqué${blocked > 1 ? 's' : ''} par une erreur (à corriger dans le Studio)</b>` : ''}</p>
            <div class="mk-row"><button class="mk-btn primary" id="mk-papprove" ${clean ? '' : 'disabled'}><span class="material-icons">done_all</span>Approuver tout ce qui est sans alerte</button></div>
            <p class="mk-note">Relisez la grille ci-dessous avant : ce bouton approuve d'un coup ce que le contrôle a passé sans rien signaler. Ceux avec alertes passent « À revoir ».</p>
            <h3 class="mk-h3">3. Publier</h3>
            <div class="mk-row"><button class="mk-btn" id="mk-pzip" ${items.length ? '' : 'disabled'}><span class="material-icons">folder_zip</span>Télécharger le lot (images + tableau)</button>
                <button class="mk-btn" id="mk-pcal"><span class="material-icons">calendar_month</span>Voir le calendrier</button></div>
            <p class="mk-note">Le ZIP contient ${visual ? `les ${plural(visual, 'image')} (JPEG haute qualité) et ` : ''}un tableau (date, heure, titre, description, hashtags) pour publier ou programmer dans Meta Business Suite.${videos ? ` Les vidéos s'exportent une par une depuis le Studio (enregistrement en temps réel).` : ''} Une fois publié, cliquez « Marquer publié » dans le calendrier.</p>
            <p class="mk-note">Coût réel du lot : ${money(items.reduce((s, x) => s + (x.cost?.usd || 0), 0))}</p>
        </div></div>
        ${itemsGrid(b)}`;
    const $ = (id) => body.querySelector(id);
    $('#mk-pstart').onchange = (e) => { p.start = e.target.value; persist(); stepPlan(body); };
    $('#mk-pevery').onchange = (e) => { p.everyDays = Number(e.target.value); persist(); stepPlan(body); };
    $('#mk-ptime').onchange = (e) => { p.time = e.target.value; persist(); };
    $('#mk-pwe').onchange = (e) => { p.skipWeekends = e.target.checked; persist(); stepPlan(body); };
    $('#mk-papply').onclick = async (ev) => {
        ev.currentTarget.disabled = true;
        try {
            const r = await H.api(`/batches/${encodeURIComponent(b.id)}/schedule`, { method: 'POST', body: p });
            H.toast(`${plural(r.scheduled, 'contenu')} placé${r.scheduled > 1 ? 's' : ''} du ${H.fmtDate(r.first)} au ${H.fmtDate(r.last)}`);
            H.invalidateLib(); await refreshBatch(); draw();
        } catch (e) { H.toast(e.message, 'error'); ev.currentTarget.disabled = false; }
    };
    $('#mk-papprove').onclick = async (ev) => {
        const btn = ev.currentTarget;
        if (!(await H.confirm(`Approuver ${plural(clean, 'contenu')} sans alerte d'un coup ?${warn ? ` Les ${warn} avec alertes passeront « À revoir ».` : ''}`))) return;
        btn.disabled = true;
        try {
            const r = await H.api(`/batches/${encodeURIComponent(b.id)}/approve`, { method: 'POST' });
            H.toast(`${plural(r.approved, 'contenu')} approuvé${r.approved > 1 ? 's' : ''}${r.toReview ? `, ${r.toReview} à revoir` : ''}${r.blocked ? `, ${r.blocked} bloqué${r.blocked > 1 ? 's' : ''}` : ''}.`);
            H.invalidateLib(); await refreshBatch(); draw();
        } catch (e) { H.toast(e.message, 'error'); btn.disabled = false; }
    };
    $('#mk-pzip').onclick = (ev) => downloadBatch(b, ev.currentTarget);
    $('#mk-pcal').onclick = () => H.goTab('calendar', b.plan?.start || p.start);
    wireGrid(body, b);
}

function planDates({ start, everyDays = 1, skipWeekends = false }, n) {   // same as batch.js planDates
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(start || ''))) throw new Error('date');
    const d = new Date(`${start}T12:00:00Z`), out = [], we = () => [0, 6].includes(d.getUTCDay());
    while (skipWeekends && we()) d.setUTCDate(d.getUTCDate() + 1);
    for (let i = 0; i < n; i++) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + Number(everyDays || 1)); while (skipWeekends && we()) d.setUTCDate(d.getUTCDate() + 1); }
    return out;
}

// ---------- download: ZIP (PNG + CSV) ----------
async function downloadBatch(b, btn) {
    btn.disabled = true; const old = btn.innerHTML;
    btn.innerHTML = '<span class="material-icons rotating">autorenew</span>Préparation…';
    try {
        const order = new Map(b.jobs.map((j, i) => [j.itemId, i]));
        const items = [...(b.items || [])].filter(x => x.status !== 'rejected').sort((x, y) => (x.schedule?.date || '9').localeCompare(y.schedule?.date || '9') || (order.get(x.id) ?? 0) - (order.get(y.id) ?? 0));
        const files = [], rows = [['date', 'heure', 'plateforme', 'langue', 'statut', 'fichier', 'titre', 'description', 'hashtags']];
        let n = 0;
        for (const it of items) {
            n++;
            const base = `${String(n).padStart(2, '0')}-${it.schedule?.date || 'sans-date'}-${H.slug(it.title).slice(0, 40).replace(/-+$/, '')}-${it.lang || 'xx'}`;
            let file = '';
            if (it.kind === 'meme') {
                const blob = await H.renderPng(it);
                if (blob) { file = `${base}.jpg`; files.push({ name: file, data: new Uint8Array(await blob.arrayBuffer()) }); }
            }
            const desc = it.kind === 'post' ? (it.spec?.post?.text || '') : (it.spec?.caption || '');
            rows.push([it.schedule?.date || '', it.schedule?.time || '', PLATFORMS[it.channel || b.platform]?.label || '', (it.lang || '').toUpperCase(), STATUS_FR[it.status] || it.status, file || (it.kind === 'video' ? '(vidéo : exporter depuis le Studio)' : ''), it.title, desc, (it.spec?.hashtags || []).map(h => '#' + h).join(' ')]);
        }
        const csv = '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
        files.unshift({ name: 'publications.csv', data: new TextEncoder().encode(csv) });
        H.downloadBlob(zip(files), `lot-${PLATFORMS[b.platform]?.label.toLowerCase() || 'marketing'}-${(b.plan?.start || new Date().toISOString().slice(0, 10))}.zip`);
    } catch (e) { H.toast(`Téléchargement : ${e.message}`, 'error'); }
    btn.disabled = false; btn.innerHTML = old;
}

// Minimal ZIP writer (stored, no compression: PNGs are already compressed)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(d) { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
export function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const f of files) {
        const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
        const h = new DataView(new ArrayBuffer(30));
        h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
        h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
        h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
        parts.push(new Uint8Array(h.buffer), name, f.data);
        const c = new DataView(new ArrayBuffer(46));
        c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
        c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
        c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
        central.push(new Uint8Array(c.buffer), name);
        offset += 30 + name.length + size;
    }
    const csize = central.reduce((s, p) => s + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}

// ---------- recent batches ----------
async function recentBatches(el) {
    if (!el) return;
    const { esc, plural } = H;
    if (!cs.batches) {
        el.innerHTML = '';
        try { cs.batches = (await H.api('/batches')).batches || []; } catch (_) { cs.batches = []; }
        if (!visible() || cs.step !== 0) return;
    }
    if (!cs.batches.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="mk-card" style="padding:16px; margin-top:16px;"><h3 class="mk-h3">Lots récents</h3>
        <table class="mk-table"><tbody>${cs.batches.map(x => `<tr><td>${new Date(x.createdAt || Date.now()).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' })}</td>
            <td>${TYPES[x.type]?.label || ''} · ${PLATFORMS[x.platform]?.label || ''} · ${(x.langs || []).map(l => l.toUpperCase()).join('+')}</td>
            <td>${esc(x.brand?.name || '')}</td><td class="n">${x.done} / ${plural(x.count, 'contenu')}${x.errors ? ` · ${x.errors} erreur${x.errors > 1 ? 's' : ''}` : ''}</td>
            <td><button class="mk-btn" data-bat="${esc(x.id)}">Ouvrir</button></td></tr>`).join('')}</tbody></table></div>`;
    el.querySelectorAll('[data-bat]').forEach(btn => btn.onclick = () => {
        const x = cs.batches.find(y => y.id === btn.dataset.bat); if (!x) return;
        cs.batchId = x.id; cs.batch = null; cs.type = x.type; cs.platform = x.platform; cs.plan = { ...cs.plan, start: '' };
        go(x.pending || x.errors ? 3 : 4);
    });
}

/** The wizard is starting over (the "Nouveau contenu" button). */
export function newCreate() {
    if (cs.running) { H?.toast('La production est en cours : attendez la fin ou arrêtez-la.', 'error'); return false; }
    Object.assign(cs, { step: 0, type: '', platform: '', topic: '', ideas: [], batchId: null, batch: null, msg: '', batches: null });
    cs.plan = { ...cs.plan, start: '' };   // a new batch starts tomorrow unless changed
    persist(); return true;
}
export const createRunning = () => cs.running;
