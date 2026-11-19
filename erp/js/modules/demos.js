import { db, auth } from '../firebase-config.js';
import { storage } from '../firebase-config.js';
import { collection, addDoc, getDocs, deleteDoc, doc, serverTimestamp, updateDoc, orderBy, query, where, limit } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { ref, uploadBytesResumable, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import { t } from '../services/translationService.js';
import { openDemoAssistant, isDemoAssistantOpen, closeDemoAssistant } from './demo_assistant.js?v=8';
import { designsSection, mountDesigns } from './demo_designs.js?v=5';
import { widgetBlock, mountWidget } from './demo_widget.js?v=2';
import { logoBlock, mountLogo } from './demo_logo.js?v=1';
import '../services/uiService.js'; // the ERP's own dialogs (window.erpConfirm), never the browser's

let demosList = [];

const escA = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
// Always the public site: a local ERP (localhost) has no /d/ rewrite
const PUBLIC_SITE = 'https://solutionsquasar.ca';
const demoUrl = (d) => (d.slug ? `${PUBLIC_SITE}/d/${d.slug}` : `${PUBLIC_SITE}/demo?id=${d.id}`);
const erpUrl = (d) => (d.slug ? `${PUBLIC_SITE}/d/${d.slug}/erp` : `${PUBLIC_SITE}/demo/erp.html?id=${d.id}`);

// AI adapts the demo ERP to the business: base (vocabulary, pipeline, contacts), then activity (calendar, messages)
window.generateDemoErp = async (id, btn) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo) return;
    if (demo.erp?.contacts?.length && !(await window.erpConfirm(L('Régénérer l\'ERP de démo ? Les données fictives actuelles seront remplacées.', 'Regenerate the demo ERP? The current sample data will be replaced.')))) return;
    const tab = window.open('about:blank', '_blank');     // opened now so the browser does not block it later
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">sync</span>`;
    const call = async (part) => {
        const res = await fetch(`${API_BASE}/api/demos/${id}/erp/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ part }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
    };
    try {
        window.showToast?.(L('ERP 1/2 : vocabulaire, pipeline et clients…', 'ERP 1/2: vocabulary, pipeline and clients…'), 'info');
        await call('core');
        window.showToast?.(L('ERP 2/2 : calendrier et conversations…', 'ERP 2/2: calendar and conversations…'), 'info');
        await call('activity');
        window.showToast?.(L('ERP de démo prêt.', 'Demo ERP ready.'), 'success');
        if (tab) tab.location = erpUrl(demo); else window.open(erpUrl(demo), '_blank');
        await loadDemos();
    } catch (e) {
        tab?.close();
        window.showToast?.(e.message, 'error');
        btn.disabled = false; btn.innerHTML = original;
    }
};

// AI images: pick the slots (hero, about, each service), generated in parallel (one request per image, ~25 s each)
// ---------- Quote from a demo ----------
// The quote editor opens prefilled (business, email, city, language, taxes), linked to the demo (dossier: "see it for
// real" + measured facts), and the AI assistant drafts it from what the demo shows. An existing quote is reopened.
let demoQuotes = {}; // demoId → [quotes], newest first
const quoteStage = (q) => q.declined ? ['block', L('Refusée', 'Declined'), 'bad'] : q.depositPaidAt ? ['payments', L('Acompte payé', 'Deposit paid'), 'ok'] : q.acceptance ? ['verified', L('Acceptée', 'Accepted'), 'ok'] : q.views?.count ? ['visibility', L(`Ouverte ${q.views.count}×`, `Opened ${q.views.count}×`), 'gold'] : q.sentAt ? ['send', L('Envoyée', 'Sent'), 'gold'] : ['edit_note', L('Brouillon', 'Draft'), ''];
async function loadDemoQuotes() {
    try {
        const snap = await getDocs(collection(db, 'quotes'));
        demoQuotes = {};
        snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(q => q.demoId).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).forEach(q => { (demoQuotes[q.demoId] ||= []).push(q); });
    } catch (_) { demoQuotes = {}; }
}
const PROVINCES = { QC: ['quebec', 'québec', 'qc'], NB: ['new brunswick', 'nouveau-brunswick', 'nb'], ON: ['ontario', 'on'], NS: ['nova scotia', 'nouvelle-écosse', 'ns'], PE: ['prince edward island', 'île-du-prince-édouard', 'pe', 'pei'], NL: ['newfoundland', 'terre-neuve', 'nl'], MB: ['manitoba', 'mb'], SK: ['saskatchewan', 'sk'], AB: ['alberta', 'ab'], BC: ['british columbia', 'colombie-britannique', 'bc'] };
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function provinceOf(address) {
    const a = ` ${norm(address).replace(/\./g, '').replace(/[,;]/g, ' ')} `;
    for (const [code, names] of Object.entries(PROVINCES)) if (names.some(n => a.includes(` ${norm(n)} `))) return code;
    return null;
}
function demoBrief(d) {
    const fr = d.lang === 'fr';
    const p = d.presence || {}, ps = p.pagespeed, g = p.google, w = p.website;
    const services = (d.services || []).map(s => (fr ? s.title_fr || s.title : s.title || s.title_fr)).filter(Boolean);
    const stages = (d.erp?.stages || []).map(s => (fr ? s.label_fr || s.label : s.label || s.label_fr)).filter(Boolean);
    const facts = [
        ps?.score != null && `vitesse mobile ${ps.score}/100${ps.lcp ? ` (page affichée en ${ps.lcp})` : ''}`,
        g && `${g.reviews ?? 0} avis Google${g.rating && g.reviews >= 10 ? ` (${g.rating}★)` : ''}`,
        w && !w.chat && 'pas de clavardage', w && !w.onlineBooking && 'pas de réservation en ligne',
        w?.url ? `site actuel ${w.url}` : (p.website === null ? 'pas de site actuel trouvé' : '')
    ].filter(Boolean);
    return `Prépare la soumission de ${d.clinicName}${d.industry ? ` (${d.industry})` : ''}${d.address ? `, ${d.address}` : ''}, à partir de la démo qu'on lui a construite (${PUBLIC_SITE}/d/${d.slug}).

Ce que la démo lui montre :
- Un nouveau site web ${fr ? 'en français' : 'en anglais'} (bilingue FR/EN possible) : accueil, ${services.length} services${services.length ? ` (${services.slice(0, 8).join(', ')})` : ''}, à propos, ${(d.reviews || []).length ? 'avis clients, ' : ''}contact et formulaire de demande.
- ${d.erp?.contacts?.length ? `Un logiciel de gestion sur mesure (ERP / CRM) : tableau de bord, pipeline${stages.length ? ` (${stages.join(' → ')})` : ''}, fiches clients, calendrier, messagerie unifiée.` : 'Pas encore de logiciel de démo (ERP) : propose-le quand même s\'il a du sens pour ce type d\'entreprise.'}
- ${d.erp?.agentName || 'Un agent IA'} : réceptionniste IA qui répond 24/7 au clavardage du site et au téléphone, connaît l'entreprise et prend les rendez-vous.
${facts.length ? `\nSa présence en ligne mesurée aujourd'hui : ${facts.join(', ')}.\n` : ''}
Construis une soumission complète : le site web à un prix d'entrée raisonnable, la valeur dans les modules de la grille Quasar (Harper, ERP par module, SEO local, hébergement), les extras en options. Langue du client : ${fr ? 'français' : 'anglais'}.`;
}
window.quoteFromDemo = async (id, forceNew = false) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo) return;
    let host = document.getElementById('global-sales-modal-host');
    if (!host) { host = document.createElement('div'); host.id = 'global-sales-modal-host'; document.body.appendChild(host); }
    const { openQuoteEditor } = await import('./quote_editor.js?v=20261118d');
    const ctx = { host, onClose: async () => { host.innerHTML = ''; await loadDemoQuotes(); renderDemosGrid(); } };
    const existing = (demoQuotes[id] || [])[0];
    if (existing && !forceNew) return openQuoteEditor(existing, ctx);
    // Tax rules: the Sales screen loads them; from here, read them once
    if (!window.salesSettings?.taxRules?.length) {
        try {
            const { getDoc } = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
            const s = await getDoc(doc(db, 'settings', 'sales'));
            if (s.exists()) window.salesSettings = { snippets: {}, ...(window.salesSettings || {}), ...s.data(), taxRules: s.data().taxRules || [] };
        } catch (_) { }
    }
    const code = provinceOf(demo.address);
    const rule = code && (window.salesSettings?.taxRules || []).find(r => PROVINCES[code].includes(norm(r.province)) || norm(r.province).startsWith(PROVINCES[code][0]));
    const p = demo.presence || {};
    openQuoteEditor(null, {
        ...ctx,
        prefill: {
            clientCompany: demo.clinicName || '', clientName: '', clientEmail: demo.email || '', clientPhone: demo.phone || '',
            clientAddress: demo.address || '', clientCity: String(demo.address || '').split(',').slice(1).join(',').trim(),
            clientLanguage: demo.lang === 'fr' ? 'fr' : 'en',
            ...(rule ? { taxProvince: rule.province, taxes: rule.taxes.map(t => ({ name: t.name, rate: Number(t.rate) || 0, ...(t.number ? { number: t.number } : {}) })) } : {}),
            demoId: demo.id,
            demoLink: {
                id: demo.id, slug: demo.slug, name: demo.clinicName || '', url: `${PUBLIC_SITE}/d/${demo.slug}`, erpUrl: demo.erp?.contacts?.length ? `${PUBLIC_SITE}/d/${demo.slug}/erp` : '',
                image: demo.heroImage || (demo.gallery || [])[0] || '',
                presence: (p.pagespeed || p.google || p.website) ? { score: p.pagespeed?.score ?? null, lcp: p.pagespeed?.lcp || null, rating: p.google?.rating || null, reviews: p.google?.reviews ?? null, chat: p.website ? !!p.website.chat : null, booking: p.website ? !!p.website.onlineBooking : null } : null
            }
        },
        autoAsk: demoBrief(demo)
    });
};

// Presentation video (manual only): status, live progress, player, share link — see erp/backend/demos/video-job.js
const VIDEO_STEPS = () => ({ queued: L('En file d\'attente…', 'Queued…'), audit: L('Audit de sa présence en ligne', 'Auditing their online presence'), script: L('Écriture du script', 'Writing the script'), voice: L('Narration (voix de Katie)', 'Narration (Katie\'s voice)'), recording: L('Enregistrement de l\'écran', 'Recording the screen'), editing: L('Montage', 'Editing'), upload: L('Mise en ligne', 'Uploading'), done: L('Terminé', 'Done') });
window.openDemoVideo = async (id) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo) return;
    const { onSnapshot, doc: fdoc } = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;';
    ov.innerHTML = `<div style="width:min(860px,100%);max-height:92vh;overflow-y:auto;background:var(--bg-card,#121418);border:1px solid var(--border,#2d3139);border-radius:18px;color:var(--text-main,#fff);">
        <div style="display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--border,#2d3139);"><span class="material-icons" style="color:var(--gold)">movie</span><h3 style="margin:0;flex:1;font-size:1.1rem;">${L('Vidéo de présentation', 'Presentation video')} · ${escA(demo.clinicName || '')}</h3><button class="icon-btn" data-x><span class="material-icons">close</span></button></div>
        <div data-body style="padding:20px;"></div></div>`;
    document.body.appendChild(ov);
    let unsub = null, job = null;
    const close = () => { unsub?.(); ov.remove(); };
    ov.querySelector('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    const body = ov.querySelector('[data-body]');
    const shareUrl = `${PUBLIC_SITE}/d/${demo.slug}/video`;
    // Vertical (phone) by default: prospects open the video on their phone
    const fmtPick = (cur) => `<select data-fmt class="form-input" style="width:auto;height:32px;padding:0 10px;font-size:.8rem;margin:0;" title="${L('Format de la vidéo', 'Video format')}">
        <option value="vertical" ${cur !== 'horizontal' ? 'selected' : ''}>${L('Verticale (téléphone)', 'Vertical (phone)')}</option>
        <option value="horizontal" ${cur === 'horizontal' ? 'selected' : ''}>${L('Horizontale (ordinateur)', 'Horizontal (computer)')}</option></select>`;
    const btn = (k, icon, label, main = false) => `<button class="btn ${main ? 'btn-primary' : 'btn-secondary'} btn-sm" data-k="${k}" style="display:inline-flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:16px;">${icon}</span>${label}</button>`;
    function paint() {
        const v = demo.video || {};
        const busy = job ? ['queued', 'running'].includes(job.status) : ['queued', 'running'].includes(v.status);
        const fmt = (iso) => iso ? new Date(iso).toLocaleString(L('fr-CA', 'en-CA'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
        if (busy) {
            const p = job?.progress || { step: 'queued', pct: 0 };
            body.innerHTML = `<div style="text-align:center;padding:20px 10px;">
                <span class="material-icons rotating" style="font-size:2.4rem;color:var(--gold);">autorenew</span>
                <h3 style="margin:12px 0 4px;">${escA(VIDEO_STEPS()[p.step] || p.step)}${job?.scene && p.step !== 'queued' ? ` · ${L('scène', 'scene')} ${escA(job.scene)}` : ''}</h3>
                ${p.step === 'queued' && job?.ahead ? `<div class="text-muted" style="font-size:.86rem;">${L(`${job.ahead} vidéo${job.ahead > 1 ? 's' : ''} avant celle-ci : elle démarre dès qu’une place se libère (2 à la fois).`, `${job.ahead} video${job.ahead > 1 ? 's' : ''} ahead: it starts as soon as a slot frees up (2 at a time).`)}</div>` : ''}
                <div style="height:10px;border-radius:999px;background:rgba(255,255,255,.06);overflow:hidden;margin:16px auto;max-width:480px;"><div style="height:100%;width:${Math.max(3, p.pct || 0)}%;background:linear-gradient(90deg,#DFA53A,#F0C468);transition:width .6s;"></div></div>
                <p class="text-muted" style="font-size:.86rem;">${L('Environ 4 à 6 minutes. Vous pouvez fermer cette fenêtre : la vidéo continue sur le serveur et la carte de la démo se met à jour.', 'About 4 to 6 minutes. You can close this window: the video keeps going on the server and the demo card updates.')}</p></div>`;
        } else if (v.status === 'done' && v.url) {
            const vert = v.format === 'vertical';
            body.innerHTML = `<video controls playsinline preload="metadata" poster="${escA(v.thumb || '')}" src="${escA(v.url)}" style="${vert ? 'display:block;margin:0 auto;height:min(68vh,640px);max-width:100%;aspect-ratio:9/16;' : 'width:100%;aspect-ratio:16/9;'}border-radius:12px;background:#000;">${v.captions ? `<track kind="captions" srclang="en" label="English" src="${API_BASE}/api/demos/${id}/video/captions.vtt?v=${escA(v.jobId || '')}" default>` : ''}</video>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;font-size:.84rem;" class="text-muted">
                    <span>${escA(v.title || '')}</span><span>· ${Math.floor((v.seconds || 0) / 60)}:${String((v.seconds || 0) % 60).padStart(2, '0')}</span><span>· ${L('créée le', 'made on')} ${fmt(v.at)}</span>
                    <span>· ${v.views ? `👀 ${L('vue', 'viewed')} ${v.views}× (${L('dernière', 'last')} ${fmt(v.lastViewAt)})` : L('pas encore vue par le prospect', 'not viewed by the prospect yet')}</span></div>
                ${v.error ? `<div style="color:#fca5a5;font-size:.82rem;margin-top:8px;">${L('La dernière tentative a échoué', 'The last attempt failed')} : ${escA(v.error)}</div>` : ''}
                <div style="display:flex;gap:8px;margin-top:14px;"><input class="form-input" readonly value="${escA(shareUrl)}" style="flex:1;font-family:ui-monospace,monospace;font-size:.82rem;">${btn('copy', 'content_copy', L('Copier', 'Copy'))}${btn('send', 'send', L('Envoyer', 'Send'), true)}</div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;justify-content:flex-end;">${btn('page', 'open_in_new', L('Page de partage', 'Share page'))}<a class="btn btn-secondary btn-sm" href="${escA(v.url)}" download="video-${escA(demo.slug)}.mp4" target="_blank" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none;"><span class="material-icons" style="font-size:16px;">download</span>MP4</a>${v.vttUrl ? `<a class="btn btn-secondary btn-sm" href="${escA(v.vttUrl)}" download="sous-titres-${escA(demo.slug)}.vtt" target="_blank" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none;" title="${L('Sous-titres (WebVTT) pour YouTube, LinkedIn…', 'Captions (WebVTT) for YouTube, LinkedIn…')}"><span class="material-icons" style="font-size:16px;">closed_caption</span>${L('Sous-titres', 'Captions')}</a>` : ''}${fmtPick(v.format)}${btn('make', 'refresh', L('Régénérer', 'Regenerate'))}</div>`;
        } else {
            body.innerHTML = `<p style="margin-top:0;line-height:1.6;">${L('Une vidéo d\'environ 2 minutes, en anglais, avec la voix de Katie : sa présence actuelle et ce qu\'elle lui coûte, son nouveau site, Harper en direct au clavardage et au téléphone, son logiciel, ce qui change pour lui, puis l\'invitation à réserver un appel.', 'A video of about 2 minutes, in English, with Katie\'s voice: their current presence and what it costs them, their new site, Harper live in chat and on the phone, their software, what changes for them, then the invitation to book a call.')}</p>
                <p class="text-muted" style="font-size:.84rem;line-height:1.55;">${L('Seulement pour les prospects qui ont montré de l\'intérêt. Environ 4 à 6 minutes sur le serveur. Ne passe aucun vrai appel.', 'Only for prospects who showed interest. About 4 to 6 minutes on the server. Never places a real call.')}</p>
                ${v.status === 'error' ? `<div style="color:#fca5a5;font-size:.84rem;margin-bottom:10px;">${L('La dernière tentative a échoué', 'The last attempt failed')} : ${escA(v.error || '')}</div>` : ''}
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">${fmtPick('vertical')}${btn('make', 'movie', L('Générer la vidéo', 'Generate the video'), true)}</div>`;
        }
        body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => act(b.dataset.k, b));
        // Quiet by default in the ERP (the share page for prospects keeps the normal volume)
        const vid = body.querySelector('video');
        if (vid) vid.volume = 0.1;
    }
    async function act(k, b) {
        if (k === 'copy') { await navigator.clipboard.writeText(shareUrl).catch(() => { }); return window.showToast?.(L('Lien copié.', 'Link copied.'), 'success'); }
        if (k === 'page') return window.open(`${shareUrl}?staff=1`, '_blank');
        if (k === 'send') { close(); return window.openSendVideo(id); }
        if (k === 'make') {
            if (demo.video?.status === 'done' && !(await window.erpConfirm(L('Refaire la vidéo ? La nouvelle remplacera l\'actuelle au même lien.', 'Make the video again? The new one replaces the current one at the same link.')))) return;
            b.disabled = true;
            try {
                const format = body.querySelector('[data-fmt]')?.value === 'horizontal' ? 'horizontal' : 'vertical';
                const res = await fetch(`${API_BASE}/api/demos/${id}/video`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ format }) });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
                demo.video = { ...(demo.video || {}), status: 'queued', jobId: data.jobId };
                watch(data.jobId);
            } catch (e) { window.showToast?.(e.message, 'error'); b.disabled = false; }
        }
    }
    function watch(jobId) {
        unsub?.();
        unsub = onSnapshot(fdoc(db, 'demo_videos', jobId), (s) => {
            job = s.data() || null;
            if (job?.status === 'done') demo.video = { ...(demo.video || {}), status: 'done', url: job.url, thumb: job.thumb, vttUrl: job.vttUrl, captions: !!job.vtt && !job.burned, burned: !!job.burned, format: job.format || 'horizontal', jobId: s.id, seconds: job.seconds, title: job.title, at: job.finishedAt, views: 0, error: null };
            if (job?.status === 'error') demo.video = { ...(demo.video || {}), status: demo.video?.url ? 'done' : 'error', error: job.error };
            paint();
            if (job && ['done', 'error'].includes(job.status)) { renderDemosGrid(); if (job.status === 'done') window.showToast?.(L('Vidéo prête.', 'Video ready.'), 'success'); }
        }, () => { });
    }
    paint();
    if (['queued', 'running'].includes(demo.video?.status) && demo.video.jobId) watch(demo.video.jobId);
};

// ---------- Sending the video to the prospect, and the history of what they did — see erp/backend/demos/tracking.js ----------
const OVL_CSS = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;';
const BOX_CSS = 'width:min(640px,100%);max-height:92vh;overflow-y:auto;background:var(--bg-card,#121418);border:1px solid var(--border,#2d3139);border-radius:18px;color:var(--text-main,#fff);';
const mmss = (n) => `${Math.floor((n || 0) / 60)}:${String(Math.round(n || 0) % 60).padStart(2, '0')}`;
function overlay(icon, title, width = 640) {
    const ov = document.createElement('div');
    ov.style.cssText = OVL_CSS;
    ov.innerHTML = `<div style="${BOX_CSS}width:min(${width}px,100%);">
        <div style="display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--border,#2d3139);position:sticky;top:0;background:var(--bg-card,#121418);z-index:1;"><span class="material-icons" style="color:var(--gold)">${icon}</span><h3 style="margin:0;flex:1;font-size:1.1rem;">${title}</h3><button class="icon-btn" data-x><span class="material-icons">close</span></button></div>
        <div data-body style="padding:18px 20px;"></div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    return { ov, body: ov.querySelector('[data-body]'), close };
}

window.openSendVideo = (id) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo?.video?.url) return;
    const name = demo.clinicName || '';
    const len = mmss(demo.video.seconds);
    const texts = (lg) => lg === 'fr' ? {
        subject: `Une courte vidéo préparée pour ${name}`,
        email: `Bonjour,\n\nNous avons conçu une démo d’un nouveau site Web et d’un logiciel de gestion pour ${name}, et nous en avons fait une courte présentation vidéo (${len}).\n\nJetez-y un œil, puis explorez la démo vous-même. Si elle vous plaît, vous pouvez réserver un appel gratuit directement depuis la page.\n\nL’équipe Solutions Quasar`,
        sms: `Bonjour ! Une vidéo de ${len} sur un nouveau site pour ${name} : {link} — Solutions Quasar`
    } : {
        subject: `A short video made for ${name}`,
        email: `Hi,\n\nWe built a demo of a new website and business software for ${name}, and recorded a short walkthrough of it for you (${len}).\n\nHave a look, then explore the demo yourself. If you like it, you can book a free call right from the page.\n\nThe Solutions Quasar team`,
        sms: `Hi! A ${len} video of a new website for ${name}: {link} — Solutions Quasar`
    };
    let lang = demo.lang === 'fr' ? 'fr' : 'en';
    const { body, close } = overlay('send', `${L('Envoyer la vidéo', 'Send the video')} · ${escA(name)}`);
    const field = 'class="form-input" style="width:100%;margin:0;"';
    const lab = (t) => `<label style="display:block;font-size:.78rem;color:var(--text-muted,#94a3b8);margin:10px 0 4px;">${t}</label>`;
    body.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
            <span class="text-muted" style="font-size:.84rem;flex:1;min-width:200px;">${L('Chaque envoi a son propre lien : vous verrez qui ouvre, combien de temps et ce qui est cliqué.', 'Each send gets its own link: you see who opens it, for how long and what gets clicked.')}</span>
            <select data-lang class="form-input" style="width:auto;height:32px;padding:0 10px;font-size:.8rem;margin:0;"><option value="en">English</option><option value="fr">Français</option></select>
        </div>
        <div style="border:1px solid var(--border,#2d3139);border-radius:12px;padding:12px 14px;margin-top:10px;">
            <label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;"><input type="checkbox" data-on="email" ${demo.email ? 'checked' : ''}><span class="material-icons" style="font-size:18px;color:var(--gold)">mail</span>${L('Courriel', 'Email')}</label>
            <div data-sec="email">
                ${lab(L('À', 'To'))}<input data-f="email" type="email" ${field} value="${escA(demo.email || '')}" placeholder="prospect@exemple.com">
                ${lab(L('Objet', 'Subject'))}<input data-f="subject" ${field}>
                ${lab(L('Message (l’image de la vidéo et le bouton « Regarder » sont ajoutés dessous)', 'Message (the video picture and the “Watch” button are added below)'))}<textarea data-f="message" rows="8" ${field}></textarea>
            </div>
        </div>
        <div style="border:1px solid var(--border,#2d3139);border-radius:12px;padding:12px 14px;margin-top:12px;">
            <label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;"><input type="checkbox" data-on="sms" ${demo.phone && !demo.email ? 'checked' : ''}><span class="material-icons" style="font-size:18px;color:var(--gold)">sms</span>SMS</label>
            <div data-sec="sms">
                ${lab(L('Numéro', 'Number'))}<input data-f="phone" type="tel" ${field} value="${escA(demo.phone || '')}" placeholder="+1 514 555-0123">
                ${lab(L('Message ({link} = le lien personnel)', 'Message ({link} = the personal link)'))}<textarea data-f="sms" rows="3" ${field}></textarea>
                <div data-count class="text-muted" style="font-size:.74rem;margin-top:4px;text-align:right;"></div>
            </div>
        </div>
        <div data-err style="color:#fca5a5;font-size:.84rem;margin-top:10px;"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
            <button class="btn btn-secondary btn-sm" data-cancel>${L('Annuler', 'Cancel')}</button>
            <button class="btn btn-primary btn-sm" data-go style="display:inline-flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:16px;">send</span>${L('Envoyer', 'Send')}</button>
        </div>`;
    const $ = (s) => body.querySelector(s);
    const fill = () => { const t = texts(lang); $('[data-f=subject]').value = t.subject; $('[data-f=message]').value = t.email; $('[data-f=sms]').value = t.sms; count(); };
    // SMS length with the link (~60 characters) in place of {link}
    const count = () => { const n = $('[data-f=sms]').value.replace('{link}', 'x'.repeat(60)).length; $('[data-count]').textContent = `${n} ${L('caractères', 'characters')}${n > 160 ? ` · ${Math.ceil(n / 153)} SMS` : ''}`; };
    const sync = () => ['email', 'sms'].forEach(k => { $(`[data-sec=${k}]`).style.display = $(`[data-on=${k}]`).checked ? '' : 'none'; });
    $('[data-lang]').value = lang;
    $('[data-lang]').onchange = (e) => { lang = e.target.value; fill(); };
    $('[data-f=sms]').oninput = count;
    body.querySelectorAll('[data-on]').forEach(c => c.onchange = sync);
    $('[data-cancel]').onclick = close;
    fill(); sync();
    $('[data-go]').onclick = async (e) => {
        const b = e.currentTarget, err = $('[data-err]');
        const useEmail = $('[data-on=email]').checked, useSms = $('[data-on=sms]').checked;
        const payload = { lang, email: useEmail ? $('[data-f=email]').value.trim() : '', subject: $('[data-f=subject]').value, message: $('[data-f=message]').value, phone: useSms ? $('[data-f=phone]').value.trim() : '', sms: $('[data-f=sms]').value };
        err.textContent = '';
        if (!useEmail && !useSms) return (err.textContent = L('Cochez courriel ou SMS.', 'Pick email or SMS.'));
        if (useEmail && !payload.email) return (err.textContent = L('Indiquez le courriel.', 'Enter the email.'));
        if (useSms && !payload.phone) return (err.textContent = L('Indiquez le numéro.', 'Enter the number.'));
        b.disabled = true;
        try {
            const res = await fetch(`${API_BASE}/api/demos/${id}/send`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
            const ok = data.results.filter(r => r.ok), bad = data.results.filter(r => !r.ok);
            demo.tracking = { ...(demo.tracking || {}), sends: (demo.tracking?.sends || 0) + ok.length, lastSentAt: new Date().toISOString() };
            renderDemosGrid();
            window.showToast?.(`${L('Envoyée', 'Sent')} : ${ok.map(r => r.channel === 'sms' ? 'SMS' : L('courriel', 'email')).join(' + ')}${bad.length ? ` · ${L('échec', 'failed')} : ${bad.map(r => `${r.channel === 'sms' ? 'SMS' : L('courriel', 'email')} (${r.error})`).join(', ')}` : ''}`, bad.length ? 'warning' : 'success');
            close();
        } catch (x) { err.textContent = x.message; b.disabled = false; }
    };
};

window.openDemoHistory = async (demoId = '') => {
    const { body } = overlay('history', L('Historique des démos', 'Demo history'), 760);
    const devIcon = { mobile: 'smartphone', tablet: 'tablet', desktop: 'computer' };
    const devName = (d) => ({ mobile: L('téléphone', 'phone'), tablet: L('tablette', 'tablet'), desktop: L('ordinateur', 'computer') }[d] || '');
    const via = (i) => i.via === 'sms' ? L('lien du SMS', 'SMS link') : i.via === 'email' ? L('lien du courriel', 'email link') : i.via === 'link' ? L('lien envoyé', 'sent link') : L('lien direct', 'direct link');
    const time = (iso) => new Date(iso).toLocaleTimeString(L('fr-CA', 'en-CA'), { hour: '2-digit', minute: '2-digit' });
    const day = (iso) => new Date(iso).toLocaleDateString(L('fr-CA', 'en-CA'), { weekday: 'long', day: 'numeric', month: 'long' });
    const options = [...demosList].sort((a, b) => String(a.clinicName).localeCompare(String(b.clinicName))).map(d => `<option value="${escA(d.id)}" ${d.id === demoId ? 'selected' : ''}>${escA(d.clinicName || d.slug || d.id)}</option>`).join('');
    body.innerHTML = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap;">
            <select data-demo class="form-input" style="width:auto;flex:1;min-width:200px;height:36px;margin:0;"><option value="">${L('Toutes les démos', 'All demos')}</option>${options}</select>
            <button class="btn btn-secondary btn-sm" data-reload style="display:inline-flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:16px;">refresh</span>${L('Actualiser', 'Refresh')}</button></div>
        <div data-list></div>`;
    const list = body.querySelector('[data-list]');
    const row = (i) => {
        const who = demoId ? '' : `<b>${escA(i.demo?.name || '')}</b> · `;
        let icon, color, text, extra = '';
        if (i.type === 'send') {
            icon = i.channel === 'sms' ? 'sms' : 'mail'; color = i.ok ? 'var(--gold)' : '#fca5a5';
            text = `${who}${i.ok ? L('Vidéo envoyée par', 'Video sent by') : L('Échec de l’envoi par', 'Failed to send by')} ${i.channel === 'sms' ? 'SMS' : L('courriel', 'email')} ${L('à', 'to')} ${escA(i.to || '')}`;
            extra = i.ok ? (i.by ? escA(i.by) : '') : escA(i.error || '');
        } else if (i.kind === 'site') {
            icon = 'language'; color = '#93c5fd';
            text = `${who}${L('A visité le site démo', 'Visited the demo site')}${i.seconds ? ` · ${mmss(i.seconds)}` : ''}`;
            extra = `${devName(i.device)} · ${via(i)}`;
        } else {
            icon = i.ended ? 'task_alt' : i.played ? 'play_circle' : 'visibility'; color = i.ended || i.pct >= 75 ? '#3ecf8e' : '#cbd5e1';
            text = `${who}${!i.played ? L('A ouvert la vidéo sans la lancer', 'Opened the video without playing it') : i.ended ? L('A regardé la vidéo jusqu’au bout', 'Watched the video to the end') : `${L('A regardé', 'Watched')} ${mmss(i.watched)}${i.duration ? ` ${L('sur', 'of')} ${mmss(i.duration)} · ${L('jusqu’à', 'up to')} ${i.pct} %` : ''}`}`;
            extra = `${devName(i.device)} · ${via(i)}`;
        }
        const cta = i.cta ? `<span class="dc-chip gold" style="margin-left:6px;"><span class="material-icons">touch_app</span>${L('Clic « Réserver »', '“Book” clicked')}</span>` : '';
        return `<div style="display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--border,#2d3139);">
            <span class="material-icons" style="color:${color};font-size:20px;margin-top:1px;">${icon}</span>
            <div style="flex:1;min-width:0;"><div style="font-size:.9rem;line-height:1.45;">${text}${cta}</div>
                ${extra ? `<div class="text-muted" style="font-size:.76rem;margin-top:2px;display:flex;align-items:center;gap:4px;">${i.device ? `<span class="material-icons" style="font-size:13px;">${devIcon[i.device] || 'devices'}</span>` : ''}${extra}</div>` : ''}</div>
            <span class="text-muted" style="font-size:.78rem;white-space:nowrap;">${time(i.at)}</span></div>`;
    };
    const load = async () => {
        list.innerHTML = `<div class="text-muted" style="text-align:center;padding:30px;"><span class="material-icons rotating" style="color:var(--gold)">autorenew</span></div>`;
        try {
            const res = await fetch(`${API_BASE}/api/demos/history${demoId ? `?demo=${encodeURIComponent(demoId)}` : ''}`, { headers: { Authorization: `Bearer ${await token()}` } });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
            if (!data.items.length) { list.innerHTML = `<div class="text-muted" style="text-align:center;padding:30px;font-size:.9rem;">${L('Rien pour l’instant. Envoyez une vidéo depuis une carte (icône ✈) : les ouvertures et le visionnage apparaîtront ici.', 'Nothing yet. Send a video from a card (✈ icon): opens and watch time show up here.')}</div>`; return; }
            let cur = '', html = '';
            for (const i of data.items) {
                const dd = day(i.at);
                if (dd !== cur) { cur = dd; html += `<div style="font-size:.74rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--gold);margin:16px 0 2px;">${escA(dd)}</div>`; }
                html += row(i);
            }
            list.innerHTML = html;
        } catch (e) { list.innerHTML = `<div style="color:#fca5a5;padding:20px;">${escA(e.message)}</div>`; }
    };
    body.querySelector('[data-demo]').onchange = (e) => { demoId = e.target.value; load(); };
    body.querySelector('[data-reload]').onclick = load;
    load();
};

// The demo as the client's own website: a ZIP ready for a new Firebase project (erp/backend/demos/export.js)
window.openExportSite = async (id) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo) return;
    const { body, close } = overlay('rocket_launch', `${L('Exporter le site', 'Export the site')} · ${escA(demo.clinicName || '')}`, 600);
    let names = [];
    try {
        const C = await import('./demo_designs.js?v=5').then(m => m.catalog());
        const ed = demo.style === 'editorial' || demo.theme === 'split';
        names = (Array.isArray(demo.designs) && demo.designs.length ? demo.designs.map(x => x.hero) : [`classic-${ed ? 'editorial' : 'immersive'}`, `classic-${ed ? 'immersive' : 'editorial'}`])
            .map(h => { const H = C.heroOf(h); return H ? L(H.fr, H.en) : h; });
    } catch (_) { names = ['Design 1', 'Design 2']; }
    const last = demo.lastExport;
    body.innerHTML = `
        <p style="margin-top:0;line-height:1.6;">${L('Le design que le client a choisi devient <b>son propre site</b> : un dossier prêt pour un nouveau projet Firebase (textes, services, avis, photos copiées, design et réglages). Sans la base de données des démos, sans sélecteur de designs ni assistant IA de démo.', 'The design the client picked becomes <b>their own website</b>: a folder ready for a new Firebase project (texts, services, reviews, copied photos, design and settings). Without the demo database, the design switcher or the demo AI assistant.')}</p>
        <label style="display:block;font-size:.78rem;color:var(--text-muted);margin:12px 0 6px;">${L('Design choisi par le client', 'Design picked by the client')}</label>
        <div style="display:flex;flex-direction:column;gap:6px;">${names.map((n, i) => `<label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border,#2d3139);border-radius:10px;cursor:pointer;"><input type="radio" name="xd" value="${i}" ${i ? '' : 'checked'}> <b style="font-weight:600;">Design ${i + 1}</b> · ${escA(n)}${i === 0 ? ` <span class="text-muted" style="font-size:.78rem;">(${L('recommandé', 'recommended')})</span>` : ''}</label>`).join('')}</div>
        <label style="display:block;font-size:.78rem;color:var(--text-muted);margin:14px 0 6px;">${L('Courriel qui reçoit les demandes du formulaire', 'Email receiving the form requests')}</label>
        <input data-mail type="email" class="form-input" style="width:100%;margin:0;" value="${escA(demo.email || '')}" placeholder="info@client.com">
        <div data-out style="margin-top:14px;"></div>
        ${last?.url ? `<div class="text-muted" style="font-size:.8rem;margin-top:8px;">${L('Dernier export', 'Last export')} : ${new Date(last.at).toLocaleString(L('fr-CA', 'en-CA'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · <a href="${escA(last.url)}" style="color:var(--gold);">${L('télécharger', 'download')}</a></div>` : ''}
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
            <button class="btn btn-secondary btn-sm" data-cancel>${L('Fermer', 'Close')}</button>
            <button class="btn btn-primary btn-sm" data-go style="display:inline-flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:16px;">rocket_launch</span>${L('Exporter', 'Export')}</button>
        </div>`;
    body.querySelector('[data-cancel]').onclick = close;
    body.querySelector('[data-go]').onclick = async (e) => {
        const b = e.currentTarget, out = body.querySelector('[data-out]');
        const design = Number(body.querySelector('input[name=xd]:checked')?.value || 0);
        b.disabled = true;
        out.innerHTML = `<div class="text-muted" style="display:flex;align-items:center;gap:8px;"><span class="material-icons rotating" style="color:var(--gold)">autorenew</span>${L('Préparation du site (copie des photos)…', 'Building the site (copying the photos)…')}</div>`;
        try {
            const res = await fetch(`${API_BASE}/api/demos/${id}/export`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ design, email: body.querySelector('[data-mail]').value.trim() }) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
            demo.lastExport = { at: new Date().toISOString(), url: data.url };
            out.innerHTML = `<div style="border:1px solid rgba(62,207,142,.4);background:rgba(62,207,142,.07);border-radius:12px;padding:14px;">
                <b style="color:#3ecf8e;">${L('Site prêt', 'Site ready')}</b> · ${data.files} ${L('fichiers', 'files')}, ${data.images} ${L('photos', 'photos')}, ${(data.size / 1e6).toFixed(1)} Mo
                <div style="margin-top:10px;"><a class="btn btn-primary btn-sm" href="${escA(data.url)}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none;"><span class="material-icons" style="font-size:16px;">download</span>${escA(data.name)}</a></div>
                <ol style="margin:12px 0 0;padding-left:18px;line-height:1.7;font-size:.86rem;">
                    <li>${L('Créez le projet du client sur', 'Create the client project on')} <a href="https://console.firebase.google.com" target="_blank" rel="noopener" style="color:var(--gold);">console.firebase.google.com</a>, ${L('puis activez Hosting.', 'then turn on Hosting.')}</li>
                    <li>${L('Décompressez le ZIP et remplacez <code>CHANGER-MOI</code> dans <code>.firebaserc</code> par l’identifiant du projet.', 'Unzip and replace <code>CHANGER-MOI</code> in <code>.firebaserc</code> with the project id.')}</li>
                    <li><code>firebase deploy --only hosting</code> ${L('dans le dossier (détails dans LISEZMOI.md).', 'in the folder (details in LISEZMOI.md).')}</li>
                </ol>
                ${data.warnings?.length ? `<div style="color:#fbbf24;font-size:.8rem;margin-top:8px;">${data.warnings.map(escA).join('<br>')}</div>` : ''}</div>`;
        } catch (x) { out.innerHTML = `<div style="color:#fca5a5;">${escA(x.message)}</div>`; }
        b.disabled = false;
    };
};

window.generateDemoImages = (id) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo) return;
    const urls = [demo.heroImage, demo.aboutImage, ...(demo.services || []).map(s => s.image)].filter(Boolean);
    const dup = (u) => !u || urls.filter(x => x === u).length > 1;
    const slots = [
        { slot: 'hero', label: L('Image d\'accueil', 'Hero image'), url: demo.heroImage },
        ...(demo.services || []).map((s, i) => ({ slot: `service:${i}`, label: `${L('Service', 'Service')} · ${s.title_fr || s.title}`, url: s.image })),
        { slot: 'about', label: L('Section À propos', 'About section'), url: demo.aboutImage }
    ].map(x => ({ ...x, on: dup(x.url) || x.slot.startsWith('service') && !x.url }));
    const ov = document.createElement('div');
    ov.className = 'crm-modal-overlay';
    ov.style.cssText = 'z-index:9999; background:rgba(0,0,0,.75); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;';
    ov.innerHTML = `
        <div class="card" style="width:min(620px,100%); max-height:calc(100dvh - 32px); display:flex; flex-direction:column; padding:0; background:var(--bg-card); overflow:hidden;">
            <div style="padding:22px 24px 14px; display:flex; gap:12px; align-items:flex-start;">
                <span class="material-icons" style="color:var(--gold); background:rgba(223,165,58,.1); border-radius:10px; padding:8px;">auto_awesome</span>
                <div style="flex:1;"><h3 style="margin:0; font-size:1.1rem;">${L('Images IA', 'AI images')} · ${escA(demo.clinicName)}</h3>
                <p class="text-muted text-sm" style="margin:4px 0 0;">${L('Photos d\'ambiance générées pour cette démo : lieux, équipement, matériaux. Jamais de faux employés ni de faux clients. ~0,04 $ pour l\'image d\'accueil, moins d\'un cent pour les autres.', 'Mood photos generated for this demo: places, equipment, materials. Never fake staff or customers. ~$0.04 for the hero image, under 1¢ for the others.')}</p></div>
            </div>
            <div style="padding:0 24px; overflow-y:auto; display:flex; flex-direction:column; gap:8px;" id="img-slots">
                ${slots.map((x, i) => `<label style="display:flex; align-items:center; gap:12px; padding:8px; border:1px solid var(--border); border-radius:10px; cursor:pointer;">
                    <input type="checkbox" data-i="${i}" ${x.on ? 'checked' : ''} style="width:18px; height:18px; accent-color:var(--gold);">
                    <span style="width:64px; height:44px; border-radius:6px; flex-shrink:0; background:rgba(255,255,255,.05) center/cover no-repeat; ${x.url ? `background-image:url('${escA(x.url)}')` : ''}" data-thumb="${i}"></span>
                    <span style="flex:1; min-width:0;"><span style="display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escA(x.label)}</span>
                    <small class="text-muted" data-st="${i}">${!x.url ? L('Aucune image', 'No image') : dup(x.url) ? L('Image répétée ailleurs sur la page', 'Image repeated elsewhere on the page') : L('Image du site actuel', 'Current website image')}</small></span>
                </label>`).join('')}
            </div>
            <div style="padding:16px 24px 20px; display:flex; gap:10px; justify-content:flex-end; align-items:center; border-top:1px solid var(--border); margin-top:14px;">
                <span class="text-sm text-muted" id="img-count" style="margin-right:auto;"></span>
                <button type="button" class="btn btn-secondary" data-x>${L('Fermer', 'Close')}</button>
                <button type="button" class="btn btn-primary" data-go style="display:flex; align-items:center; gap:6px;"><span class="material-icons" style="font-size:18px;">auto_awesome</span> ${L('Générer', 'Generate')}</button>
            </div>
        </div>`;
    document.body.appendChild(ov);
    const boxes = [...ov.querySelectorAll('input[data-i]')];
    const count = () => { const on = boxes.filter(b => b.checked); const n = on.length; const c = on.reduce((t, b) => t + (slots[b.dataset.i].slot === 'hero' ? 0.04 : 0.005), 0); ov.querySelector('#img-count').textContent = n ? L(`${n} image${n > 1 ? 's' : ''} · ~${c.toFixed(2).replace('.', ',')} $`, `${n} image${n > 1 ? 's' : ''} · ~$${c.toFixed(2)}`) : ''; };
    boxes.forEach(b => b.onchange = count); count();
    let running = false;
    const close = () => { if (!running) ov.remove(); };
    ov.querySelector('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    ov.querySelector('[data-go]').onclick = async (e) => {
        const todo = boxes.filter(b => b.checked).map(b => Number(b.dataset.i));
        if (!todo.length) return;
        running = true;
        const go = e.currentTarget; go.disabled = true; ov.querySelector('[data-x]').disabled = true;
        boxes.forEach(b => b.disabled = true);
        go.innerHTML = `<span class="material-icons rotating" style="font-size:18px;">sync</span> ${L('Génération…', 'Generating…')}`;
        let ok = 0, fail = 0;
        const run = async (i) => {
            const st = ov.querySelector(`[data-st="${i}"]`);
            st.style.color = 'var(--gold)'; st.textContent = L('Génération…', 'Generating…');
            try {
                const res = await fetch(`${API_BASE}/api/demos/${id}/images`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ slot: slots[i].slot }) });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
                ov.querySelector(`[data-thumb="${i}"]`).style.backgroundImage = `url('${data.url}')`;
                st.style.color = '#22c55e'; st.textContent = L('✓ Nouvelle image', '✓ New image'); ok++;
            } catch (err) { st.style.color = '#ef4444'; st.textContent = err.message; fail++; }
        };
        // 3 at a time
        const queue = [...todo];
        await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => { while (queue.length) await run(queue.shift()); }));
        running = false;
        go.innerHTML = `<span class="material-icons" style="font-size:18px;">open_in_new</span> ${L('Voir la démo', 'View demo')}`;
        go.disabled = false; ov.querySelector('[data-x]').disabled = false;
        go.onclick = () => window.open(demoUrl(demo), '_blank');
        window.showToast?.(fail ? L(`${ok} image(s) créée(s), ${fail} en échec.`, `${ok} image(s) created, ${fail} failed.`) : L(`${ok} image(s) créée(s).`, `${ok} image(s) created.`), fail ? 'error' : 'success');
        await loadDemos();
    };
};

// AI: read the business website and open the form pre-filled
function openGenerateDialog() {
    const ov = document.createElement('div');
    ov.className = 'crm-modal-overlay';
    ov.style.cssText = 'z-index:9999; background:rgba(0,0,0,.75); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;';
    ov.innerHTML = `
        <form class="card" style="width:min(560px,100%); padding:28px; display:flex; flex-direction:column; gap:14px; background:var(--bg-card); max-height:calc(100vh - 32px); overflow-y:auto;">
            <div style="display:flex; align-items:center; gap:10px;">
                <span class="material-icons" style="color:var(--gold);">auto_awesome</span>
                <h3 style="margin:0; font-size:1.15rem;">${L('Générer une démo avec l\'IA', 'Generate a demo with AI')}</h3>
            </div>
            <p class="text-muted text-sm" style="margin:0;">${L('L\'IA lit le site de l\'entreprise (textes, services, logo, photos, couleurs) et remplit la démo en français et en anglais. Vous relisez avant d\'enregistrer.', 'The AI reads the business website (copy, services, logo, photos, colors) and fills the demo in French and English. You review before saving.')}</p>
            <label class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Site web de l\'entreprise', 'Business website')}</span>
                <input name="url" class="form-input" placeholder="garagetremblay.ca" autocomplete="off"></label>
            <div class="text-xs text-muted" style="text-align:center;">${L('— ou, sans site web —', '— or, without a website —')}</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <label class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Nom de l\'entreprise', 'Business name')}</span><input name="name" class="form-input"></label>
                <label class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Ville', 'City')}</span><input name="city" class="form-input"></label>
            </div>
            <label class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Consignes (optionnel)', 'Instructions (optional)')}</span>
                <textarea name="notes" class="form-input" rows="2" placeholder="${L('Ex. : mettre l\'accent sur la prise de rendez-vous en ligne', 'E.g. focus on online booking')}"></textarea></label>
            <div class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Images de référence (optionnel, 8 max)', 'Reference images (optional, up to 8)')}</span>
                <label class="gen-drop" tabindex="0">
                    <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden>
                    <span class="material-icons">add_photo_alternate</span>
                    <span>${L('Glissez des images ici, cliquez, ou collez une capture (Ctrl+V)', 'Drop images here, click, or paste a screenshot (Ctrl+V)')}</span>
                </label>
                <div class="gen-refs"></div>
                <div class="text-xs text-muted" style="margin-top:6px; line-height:1.45;">${L('<b>Photo à utiliser</b> : vraie photo de l\'entreprise, peut apparaître sur le site. <b>Marque du client</b> : logo, ancien site, Facebook, dépliant (l\'IA y lit les faits et les couleurs). <b>Inspiration</b> : un site que vous aimez (l\'IA reprend seulement le style).', '<b>Photo to use</b>: real photo of the business, may appear on the site. <b>Client brand</b>: logo, current site, Facebook, flyer (the AI reads facts and colors). <b>Inspiration</b>: a site you like (the AI only takes the style).')}</div>
            </div>
            <div class="gen-status text-sm" style="min-height:1.2em; color:var(--text-muted);"></div>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
                <button type="button" class="btn btn-secondary" data-x>${L('Annuler', 'Cancel')}</button>
                <button type="submit" class="btn btn-primary" style="display:flex; align-items:center; gap:6px;"><span class="material-icons" style="font-size:18px;">auto_awesome</span> ${L('Générer', 'Generate')}</button>
            </div>
        </form>`;
    document.body.appendChild(ov);
    const form = ov.querySelector('form');
    const close = () => ov.remove();
    ov.querySelector('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    form.url.focus();

    // Reference images: resized in the browser (WebP), sent with the request
    if (!document.getElementById('gen-refs-css')) document.head.insertAdjacentHTML('beforeend', `<style id="gen-refs-css">
        .gen-drop{display:flex;align-items:center;justify-content:center;gap:10px;padding:14px;border:1.5px dashed var(--border-color,rgba(255,255,255,.18));border-radius:12px;color:var(--text-muted);font-size:.85rem;cursor:pointer;text-align:center;transition:border-color .15s,background .15s}
        .gen-drop:hover,.gen-drop.over{border-color:var(--gold);background:rgba(223,165,58,.06);color:var(--text-main,#fff)}
        .gen-drop .material-icons{color:var(--gold)}
        .gen-refs{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px;margin-top:8px}
        .gen-refs:empty{display:none}
        .gen-ref{position:relative;border-radius:10px;overflow:hidden;background:rgba(255,255,255,.04);border:1px solid var(--border-color,rgba(255,255,255,.1))}
        .gen-ref img{display:block;width:100%;height:74px;object-fit:cover}
        .gen-ref select{width:100%;border:0;border-top:1px solid var(--border-color,rgba(255,255,255,.1));background:transparent;color:inherit;font-size:.72rem;padding:5px 4px}
        .gen-ref select option{color:#111}
        .gen-ref button{position:absolute;top:4px;right:4px;width:22px;height:22px;border-radius:50%;border:0;background:rgba(0,0,0,.65);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
        .gen-ref button .material-icons{font-size:14px}
    </style>`);
    const refs = [];
    const drop = ov.querySelector('.gen-drop');
    const fileInput = drop.querySelector('input');
    const list = ov.querySelector('.gen-refs');
    const KINDS = [['photo', L('Photo à utiliser', 'Photo to use')], ['brand', L('Marque du client', 'Client brand')], ['inspiration', L('Inspiration', 'Inspiration')]];
    const renderRefs = () => {
        list.innerHTML = refs.map((r, i) => `<div class="gen-ref"><img src="${r.data}" alt=""><button type="button" data-rm="${i}" title="${L('Retirer', 'Remove')}"><span class="material-icons">close</span></button>
            <select data-kind="${i}">${KINDS.map(([k, l]) => `<option value="${k}" ${r.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('');
        drop.style.display = refs.length >= 8 ? 'none' : '';
    };
    list.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { refs.splice(+b.dataset.rm, 1); renderRefs(); } });
    list.addEventListener('change', (e) => { const s = e.target.closest('[data-kind]'); if (s) refs[+s.dataset.kind].kind = s.value; });
    const shrink = (file) => new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const im = new Image();
        im.onload = () => {
            // Screenshots keep more pixels (text must stay readable), photos 1600 px
            const max = file.type === 'image/png' ? 2000 : 1600;
            const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
            c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
            URL.revokeObjectURL(url);
            let data = c.toDataURL('image/webp', 0.82);
            if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', 0.85);
            resolve(data);
        };
        im.onerror = () => { URL.revokeObjectURL(url); reject(new Error(L('Image illisible.', 'Unreadable image.'))); };
        im.src = url;
    });
    const addFiles = async (files) => {
        for (const f of [...files].filter(f => /^image\/(png|jpeg|webp)$/.test(f.type))) {
            if (refs.length >= 8) break;
            try {
                const data = await shrink(f);
                if (data.length > 3_900_000) { window.showToast?.(L('Image trop lourde, ignorée.', 'Image too large, skipped.'), 'error'); continue; }
                // Screenshots (PNG, pasted) are usually the client's brand material; camera photos are photos to use
                refs.push({ data, kind: f.type === 'image/png' ? 'brand' : 'photo' });
            } catch (err) { window.showToast?.(err.message, 'error'); }
        }
        renderRefs();
    };
    fileInput.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value = ''; });
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
    ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => addFiles(e.dataTransfer?.files || []));
    ov.addEventListener('paste', (e) => {
        const files = [...(e.clipboardData?.items || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean);
        if (files.length) { e.preventDefault(); addFiles(files); }
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = { url: form.url.value.trim(), name: form.name.value.trim(), city: form.city.value.trim(), notes: form.notes.value.trim(), images: refs.map(r => ({ data: r.data, kind: r.kind })) };
        if (!body.url && !body.name) { form.url.focus(); return window.showToast?.(L('Indiquez le site web ou le nom de l\'entreprise.', 'Enter the website or the business name.'), 'error'); }
        const btn = form.querySelector('[type=submit]');
        const status = ov.querySelector('.gen-status');
        btn.disabled = true;
        btn.innerHTML = `<span class="material-icons rotating" style="font-size:18px;">sync</span> ${L('Génération…', 'Generating…')}`;
        const steps = body.url ? [L('Lecture du site…', 'Reading the website…'), L('Analyse des services et des photos…', 'Analyzing services and photos…'), L('Rédaction FR / EN…', 'Writing FR / EN copy…'), L('Presque fini…', 'Almost done…')]
            : [L('Recherche de l\'entreprise sur le Web…', 'Searching the web…'), L('Rédaction FR / EN…', 'Writing FR / EN copy…'), L('Presque fini…', 'Almost done…')];
        let i = 0; status.textContent = steps[0];
        const timer = setInterval(() => { i = Math.min(i + 1, steps.length - 1); status.textContent = steps[i]; }, 9000);
        try {
            // Straight to the function (120 s), not through the site's 60 s proxy: a site that blocks robots means web search, which takes longer
            const res = await fetch(`${location.hostname.endsWith('solutionsquasar.ca') ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : API_BASE}/api/demos/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify(body) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || (res.status === 504 ? L('Délai dépassé, réessayez.', 'Timed out, try again.') : `HTTP ${res.status}`));
            close();
            const { notes, ...demo } = data.demo;
            // A site that blocked our reading: say so, the content comes from the web and Google instead
            const blocked = data.source?.blocked ? L(`Le site n’a pas pu être lu (${data.source.blocked}) : contenu trouvé sur le Web et la fiche Google, à vérifier.`, `The website could not be read (${data.source.blocked}): content found on the web and the Google listing, to check.`) : '';
            window.openDemoModal({ ...demo, _notes: [blocked, notes].filter(Boolean).join(String.fromCharCode(10)), _generated: true });
            window.showToast?.(L('Démo générée : relisez puis enregistrez.', 'Demo generated: review, then save.'), 'success');
        } catch (err) {
            status.style.color = '#ef4444';
            status.textContent = err.message;
            btn.disabled = false;
            btn.innerHTML = `<span class="material-icons" style="font-size:18px;">auto_awesome</span> ${L('Réessayer', 'Try again')}`;
        } finally { clearInterval(timer); }
    });
}

export async function initDemos() {
    const container = document.getElementById('view-demos');
    if (!container) return;

    renderDemosUI(container);
    await loadDemos();
    // After a page refresh, reopen the quote that was open in the editor
    try {
        const { lastOpenQuote } = await import('./quote_editor.js?v=20261118d');
        const last = lastOpenQuote();
        if (last?.demoId && last.view === '#demos' && !document.querySelector('.qe')) await window.quoteFromDemo(last.demoId);
    } catch (e) { console.warn('[Demos] Reopen quote failed:', e.message); }
}

function renderDemosUI(container) {
    container.innerHTML = `
        <div class="view-header dv-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 2rem;">
            <div>
                <div class="text-h text-gold" style="font-size: 1.5rem; display:flex; align-items:center; gap:10px;">
                    <span class="material-icons" style="font-size: 1.8rem;">web</span> 
                    <span data-i18n="demos_title">${t('demos_title')}</span>
                </div>
                <div class="text-sm text-muted" data-i18n="demos_subtitle">${t('demos_subtitle')}</div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:flex-end;">
                <a class="btn btn-secondary" href="${PUBLIC_SITE}/demo/lab/" target="_blank" rel="noopener" title="${L('Les 8 sections d’accueil expérimentales, sur les vraies démos', 'The 8 experimental hero sections, on the real demos')}" style="display:flex; align-items:center; gap:5px; flex-shrink:0; text-decoration:none;">
                    <span class="material-icons">science</span> Hero Lab
                </a>
                <button class="btn btn-secondary" onclick="window.openDemoHistory()" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">history</span> ${L('Historique', 'History')}
                </button>
                <button class="btn btn-secondary" id="btn-create-demo" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">add</span> <span data-i18n="demos_new">${t('demos_new')}</span>
                </button>
                <button class="btn btn-primary" id="btn-generate-demo" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">auto_awesome</span> ${L('Générer avec l\'IA', 'Generate with AI')}
                </button>
            </div>
        </div>

        <div class="form-group" style="margin-bottom: 1.5rem;">
            <div style="position:relative;">
                <input type="text" id="demos-search" class="form-input" placeholder="${t('crm_search_placeholder')}" style="padding-left: 40px;">
                <span class="material-icons text-muted" style="position:absolute; left:12px; top:50%; transform:translateY(-50%); font-size:20px;">search</span>
            </div>
        </div>

        <style>
            #demos-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}
            /* Phones: less margin around the screen, title above the two actions (no overlap) */
            @media(max-width:600px){
                #view-demos{margin:-14px -14px 0;width:calc(100% + 28px)}
                .dv-head{flex-direction:column;align-items:stretch!important;gap:12px;margin-bottom:14px!important}
                .dv-head .text-h{font-size:1.3rem!important}
                .dv-head>div:last-child{display:grid!important;grid-template-columns:1fr 1fr;gap:8px!important}
                .dv-head>div:last-child .btn{justify-content:center;padding:0 10px;height:42px;font-size:.82rem;white-space:nowrap}
                #view-demos .form-group{margin-bottom:12px!important}
                #demos-grid{gap:12px}
                .dc{border-radius:14px}
                .dc-prev{padding:8px 8px 0}
                .dc-site{height:170px}
                .dc-hero{max-width:92%}
                .dc-body{padding:12px 12px 12px;gap:10px}
                .dc-actions{gap:5px;padding-top:10px}
                .dc-actions .btn{padding:0 9px!important;height:34px;font-size:.78rem}
                .dc-actions .icon-btn{width:32px;height:32px}
            }
            @media(max-width:1100px){#demos-grid{grid-template-columns:1fr}}
            .dc{display:flex;flex-direction:column;padding:0!important;overflow:hidden;border-radius:18px;transition:transform .2s,border-color .2s,box-shadow .2s}
            .dc:hover{transform:translateY(-3px);border-color:rgba(223,165,58,.45);box-shadow:0 22px 50px -24px rgba(0,0,0,.8)}
            .dc-prev{padding:12px 12px 0;background:linear-gradient(180deg,rgba(255,255,255,.03),transparent)}
            .dc-bar{display:flex;align-items:center;gap:6px;height:30px;padding:0 10px;background:#1a1d23;border:1px solid rgba(255,255,255,.07);border-bottom:0;border-radius:12px 12px 0 0}
            .dc-bar>i{width:9px;height:9px;border-radius:50%;background:#3a3f48;flex-shrink:0}.dc-bar>i:nth-child(1){background:#ef6a5e}.dc-bar>i:nth-child(2){background:#f4be4f}.dc-bar>i:nth-child(3){background:#61c454}
            .dc-url{flex:1;min-width:0;margin-left:8px;height:20px;line-height:20px;padding:0 10px;border-radius:6px;background:#0f1115;color:#8b93a1;font-size:.7rem;font-family:ui-monospace,Consolas,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            .dc-open{color:#8b93a1;display:flex}.dc-open:hover{color:var(--gold)}.dc-open .material-icons{font-size:15px}
            .dc-site{position:relative;height:200px;background-size:cover;background-position:center;border:1px solid rgba(255,255,255,.07);border-top:0;overflow:hidden}
            .dc-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.72) 0%,rgba(0,0,0,.35) 60%,rgba(0,0,0,.15) 100%),linear-gradient(0deg,rgba(0,0,0,.35),transparent 50%)}
            .dc-nav{position:relative;display:flex;align-items:center;justify-content:space-between;padding:12px 16px;color:#fff;font-size:.75rem}
            .dc-logo{display:inline-flex;align-items:center;background:rgba(255,255,255,.92);border-radius:7px;padding:3px 7px;height:26px}.dc-logo img{max-height:20px;max-width:90px;object-fit:contain}
            .dc-links{display:flex;align-items:center;gap:8px}.dc-links i{width:22px;height:4px;border-radius:2px;background:rgba(255,255,255,.55)}.dc-links em{width:44px;height:16px;border-radius:999px;background:var(--p)}
            .dc-hero{position:relative;padding:4px 16px 0;max-width:78%}
            .dc-h{color:#fff;font-size:1.35rem;line-height:1.08;font-weight:700;letter-spacing:-.03em;text-shadow:0 2px 14px rgba(0,0,0,.45);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
            .dc-cta{display:flex;gap:8px;margin-top:12px}.dc-cta em{width:78px;height:20px;border-radius:999px;background:var(--p)}.dc-cta i{width:58px;height:20px;border-radius:999px;border:1px solid rgba(255,255,255,.6)}
            .dc-play{position:absolute;right:12px;bottom:12px;display:inline-flex;align-items:center;gap:4px;border:0;cursor:pointer;background:rgba(0,0,0,.65);color:#fff;font-weight:700;font-size:.78rem;padding:5px 10px 5px 6px;border-radius:999px;backdrop-filter:blur(6px)}.dc-play:hover{background:var(--gold);color:#000}.dc-play .material-icons{font-size:18px}
            .dc-body{padding:16px 18px 16px;display:flex;flex-direction:column;gap:12px;flex:1}
            .dc-top{display:flex;gap:12px;align-items:flex-start}
            .dc-name{font-size:1.12rem;font-weight:700;letter-spacing:-.01em;margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            .dc-meta{display:flex;align-items:center;gap:7px;color:var(--text-muted,#94a3b8);font-size:.8rem;margin-top:3px;min-width:0}.dc-meta span:last-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dc-meta .material-icons{font-size:14px;flex-shrink:0}
            .dc-swatch{display:flex;align-items:center;gap:4px;flex-shrink:0}.dc-swatch i{width:14px;height:14px;border-radius:50%;border:1px solid rgba(255,255,255,.25)}.dc-swatch span{font-size:.65rem;font-weight:700;color:var(--text-muted,#94a3b8);border:1px solid var(--border);border-radius:6px;padding:1px 5px;margin-left:4px}
            .dc-chips{display:flex;flex-wrap:wrap;gap:6px}
            .dc-chip{display:inline-flex;align-items:center;gap:5px;font-size:.74rem;font-weight:600;border-radius:999px;padding:3px 10px;border:1px solid}.dc-chip .material-icons{font-size:14px}
            .dc-chip.ok{color:#3ecf8e;border-color:rgba(62,207,142,.4);background:rgba(62,207,142,.08)}.dc-chip.bad{color:#fca5a5;border-color:rgba(239,68,68,.4);background:rgba(239,68,68,.08)}.dc-chip.muted{color:#cbd5e1;border-color:var(--border);background:rgba(255,255,255,.03)}.dc-actions .btn.dc-q{border-color:rgba(223,165,58,.55);color:var(--gold)}.dc-chip.gold{color:#f0c468;border-color:rgba(223,165,58,.45);background:rgba(223,165,58,.08)}
            .dc-svcs{display:flex;flex-wrap:wrap;gap:6px}.dc-svcs span{font-size:.72rem;color:#cbd5e1;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.06);border-radius:7px;padding:3px 8px}.dc-svcs em{font-style:normal;font-size:.72rem;color:var(--text-muted,#94a3b8);padding:3px 4px}
            .dc-actions{margin-top:auto;padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;gap:6px;flex-wrap:wrap}.dc-actions .btn{padding:0 12px!important;height:36px}.dc-actions .icon-btn{width:34px;height:34px;padding:0;display:inline-flex;align-items:center;justify-content:center}
            .dc-actions .btn{display:inline-flex;align-items:center;gap:6px;text-decoration:none;white-space:nowrap}.dc-actions .btn .material-icons{font-size:16px}.dc-actions .icon-btn .material-icons{font-size:19px}
            .dc-actions .btn.dc-ok{border-color:rgba(62,207,142,.5);color:#3ecf8e}.dc-actions .btn.dc-busy{border-color:rgba(223,165,58,.6);color:var(--gold)}
        </style>
        <div id="demos-grid" class="crm-grid">
            <div class="text-center p-5 text-muted" style="grid-column: 1/-1;">
                <span class="material-icons rotating" style="font-size: 2rem; color: var(--gold);">refresh</span> 
                <p class="mt-2" data-i18n="demos_loading">${t('demos_loading')}</p>
            </div>
        </div>
    `;

    document.getElementById('btn-create-demo').addEventListener('click', () => openDemoModal());
    document.getElementById('btn-generate-demo').addEventListener('click', () => openGenerateDialog());
    document.getElementById('demos-search').addEventListener('input', (e) => handleDemoSearch(e));
}

function handleDemoSearch(e) {
    const term = e.target.value.toLowerCase().trim();
    const cards = document.querySelectorAll('.demo-card');
    cards.forEach(card => {
        const text = card.innerText.toLowerCase();
        card.style.display = text.includes(term) ? 'flex' : 'none';
    });
}

async function renderDemosGrid() {
    const grid = document.getElementById('demos-grid');
    if (!grid) return;

    if (demosList.length === 0) {
        grid.innerHTML = `
            <div style="grid-column: 1/-1;" class="p-5 text-center bg-darker rounded border border-dashed" style="opacity: 0.6; border-color: var(--border);">
                <span class="material-icons text-muted" style="font-size: 4rem; margin-bottom: 1rem;">web_asset</span>
                <div class="text-h text-muted" data-i18n="demos_no_items">${t('demos_no_items')}</div>
            </div>`;
        return;
    }

    grid.innerHTML = '';
    demosList.forEach(demo => {
        const card = document.createElement('div');
        card.className = 'card demo-card clickable dc';
        const fr = demo.lang === 'fr';
        const pk = (k) => (fr ? (demo[`${k}_fr`] || demo[k]) : (demo[k] || demo[`${k}_fr`])) || '';
        const hero = /^https?:/.test(demo.heroImage || '') ? demo.heroImage : ((demo.gallery || []).find(u => /^https?:/.test(u)) || '');
        const primary = /^#[0-9a-f]{3,8}$/i.test(demo.primaryColor || '') ? demo.primaryColor : '#DFA53A';
        const secondary = /^#[0-9a-f]{3,8}$/i.test(demo.secondaryColor || '') ? demo.secondaryColor : '#1f2937';
        const serif = ['instrument', 'newsreader'].includes(demo.headingFont);
        const v = demo.video || {};
        const vBusy = ['queued', 'running'].includes(v.status), vDone = v.status === 'done' && v.url;
        const dur = (n) => `${Math.floor((n || 0) / 60)}:${String((n || 0) % 60).padStart(2, '0')}`;
        const dq = (demoQuotes[demo.id] || [])[0];
        const qs = dq ? quoteStage(dq) : null;
        const tr = demo.tracking || {};
        const chips = [
            dq && `<span class="dc-chip ${qs[2] === 'bad' ? 'bad' : qs[2] || 'muted'}" title="${escA(`${dq.number || ''} · ${L('soumission', 'quote')}`)}"><span class="material-icons">${qs[0]}</span>${L('Soumission', 'Quote')} ${escA(dq.number || '')} · ${escA(qs[1])}</span>`,
            vDone && `<span class="dc-chip ok" onclick="event.stopPropagation(); window.openDemoHistory('${demo.id}')" style="cursor:pointer" title="${escA(L('Historique des envois et des visites', 'History of sends and visits'))}"><span class="material-icons">movie</span>${L('Vidéo', 'Video')}${tr.sends ? ` · ${L('envoyée', 'sent')} ${tr.sends}×` : ''}${tr.videoOpens ? ` · 👀 ${tr.videoOpens}×` : ''}${tr.bestPct ? ` · ${tr.bestPct} %` : ''}</span>`,
            tr.siteVisits && `<span class="dc-chip muted" onclick="event.stopPropagation(); window.openDemoHistory('${demo.id}')" style="cursor:pointer"><span class="material-icons">language</span>${L('Site visité', 'Site visited')} ${tr.siteVisits}×</span>`,
            tr.cta && `<span class="dc-chip gold" onclick="event.stopPropagation(); window.openDemoHistory('${demo.id}')" style="cursor:pointer"><span class="material-icons">touch_app</span>${L('Clic « Réserver »', '“Book” clicked')}${tr.cta > 1 ? ` ${tr.cta}×` : ''}</span>`,
            vBusy && `<span class="dc-chip gold"><span class="material-icons rotating">autorenew</span>${L('Vidéo en cours', 'Video in progress')}</span>`,
            demo.booking?.appointmentTime && `<span class="dc-chip gold" title="${escA(demo.booking.name || '')}"><span class="material-icons">event_available</span>${L('RDV', 'Meeting')} ${escA(new Date(demo.booking.appointmentTime).toLocaleString(L('fr-CA', 'en-CA'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span>`,
            demo.discovery?.count && `<span class="dc-chip ok" title="${escA(L('Demande de rappel envoyée depuis la démo (coordonnées dans le courriel d\'alerte)', 'Callback request sent from the demo (details in the alert email)'))}"><span class="material-icons">phone_callback</span>${L('Rappel demandé', 'Callback')} · ${escA(demo.discovery.name || '')}</span>`
        ].filter(Boolean).join('');

        // Top: a live-looking preview of the demo site (its hero image, logo, headline, colors and font)
        card.innerHTML = `
            <div class="dc-prev">
                <div class="dc-bar"><i></i><i></i><i></i><span class="dc-url">${escA(demoUrl(demo).replace(/^https?:\/\//, ''))}</span>
                    <a class="dc-open" href="${demoUrl(demo)}" target="_blank" onclick="event.stopPropagation()" title="${t('demos_view')}"><span class="material-icons">open_in_new</span></a></div>
                <div class="dc-site" style="--p:${primary}; --s:${secondary}; ${hero ? `background-image:url('${escA(hero)}')` : `background:linear-gradient(135deg, ${secondary}, ${primary})`}">
                    <div class="dc-shade"></div>
                    <div class="dc-nav">${/^https?:/.test(demo.logoUrl || '') ? `<span class="dc-logo"><img src="${escA(demo.logoUrl)}" alt="" loading="lazy"></span>` : `<b>${escA(demo.clinicName || '')}</b>`}<span class="dc-links"><i></i><i></i><i></i><em></em></span></div>
                    <div class="dc-hero">
                        <div class="dc-h" style="${serif ? "font-family:Georgia,'Times New Roman',serif; font-weight:500; letter-spacing:-.01em;" : ''}">${escA(pk('heroHeadline') || demo.clinicName || '')}</div>
                        <div class="dc-cta"><em></em><i></i></div>
                    </div>
                    ${vDone ? `<button class="dc-play" onclick="event.stopPropagation(); window.openDemoVideo('${demo.id}')" title="${L('Voir la vidéo', 'Watch the video')}"><span class="material-icons">play_arrow</span>${dur(v.seconds)}</button>` : ''}
                </div>
            </div>

            <div class="dc-body">
                <div class="dc-top">
                    <div style="min-width:0; flex:1;">
                        <div class="dc-name">${escA(demo.clinicName || '')}</div>
                        <div class="dc-meta"><span class="material-icons">location_on</span><span>${escA(demo.address || L('Pas d\'adresse', 'No address'))}</span></div>
                        <div class="dc-meta"><span class="material-icons">email</span><span>${escA(demo.email || L('Pas de courriel', 'No email'))}</span></div>
                    </div>
                    <div class="dc-swatch" title="${escA(`${demo.theme === 'split' ? '50/50 Split' : 'Full Hero'} · ${(demo.lang || 'en').toUpperCase()}`)}"><i style="background:${primary}"></i><i style="background:${secondary}"></i><span>${escA((demo.lang || 'en').toUpperCase())}</span></div>
                </div>
                ${chips ? `<div class="dc-chips">${chips}</div>` : ''}
                <div class="dc-svcs">${(demo.services || []).slice(0, 4).map(x => `<span>${escA(x.title || x.title_fr || '')}</span>`).join('')}${(demo.services || []).length > 4 ? `<em>+${demo.services.length - 4}</em>` : ''}</div>

                <div class="dc-actions">
                    <a href="${demoUrl(demo)}" target="_blank" class="btn btn-primary btn-sm" onclick="event.stopPropagation()"><span class="material-icons">visibility</span>${t('demos_view')}</a>
                    ${demo.erp?.contacts?.length
                        ? `<a href="${erpUrl(demo)}" target="_blank" class="btn btn-secondary btn-sm" onclick="event.stopPropagation()"><span class="material-icons">dashboard</span>ERP</a>`
                        : `<button class="btn btn-secondary btn-sm" onclick="event.stopPropagation(); generateDemoErp('${demo.id}', this)" title="${L('L\'IA adapte un ERP de démo à cette entreprise (~50 s)', 'The AI adapts a demo ERP to this business (~50 s)')}"><span class="material-icons">auto_awesome</span>ERP</button>`}
                    <button class="btn btn-secondary btn-sm ${vDone ? 'dc-ok' : vBusy ? 'dc-busy' : ''}" onclick="event.stopPropagation(); window.openDemoVideo('${demo.id}')" title="${L('Vidéo de présentation (générée seulement sur demande)', 'Presentation video (generated on request only)')}"><span class="material-icons">${vBusy ? 'hourglass_top' : 'movie'}</span>${L('Vidéo', 'Video')}</button>
                    <button class="btn btn-secondary btn-sm ${dq ? 'dc-q' : ''}" onclick="event.stopPropagation(); window.quoteFromDemo('${demo.id}')" title="${dq ? L(`Ouvrir la soumission ${escA(dq.number || '')}`, `Open quote ${escA(dq.number || '')}`) : L('Soumission préremplie depuis la démo, rédigée par l\'assistant IA', 'Quote prefilled from the demo, drafted by the AI assistant')}"><span class="material-icons">request_quote</span>${L('Soumission', 'Quote')}</button>
                    <button class="icon-btn" onclick='event.stopPropagation(); window.bookCallFor(${escA(JSON.stringify(JSON.stringify({ demoId: demo.id, lang: fr ? "fr" : "en", prefill: { company: demo.clinicName || "", email: demo.email || "" } })))})' title="${L('Lien de réservation pour ce prospect', 'Booking link for this prospect')}"><span class="material-icons">event_available</span></button>
                    <span style="flex:1"></span>
                    ${dq ? `<button class="icon-btn" onclick="event.stopPropagation(); window.quoteFromDemo('${demo.id}', true)" title="${L('Nouvelle soumission pour cette démo', 'New quote for this demo')}"><span class="material-icons">note_add</span></button>` : ''}
                    ${demo.erp?.contacts?.length ? `<button class="icon-btn" onclick="event.stopPropagation(); generateDemoErp('${demo.id}', this)" title="${L('Régénérer l\'ERP avec l\'IA', 'Regenerate the ERP with AI')}"><span class="material-icons">auto_awesome</span></button>` : ''}
                    ${vDone ? `<button class="icon-btn" onclick="event.stopPropagation(); window.openSendVideo('${demo.id}')" title="${L('Envoyer la vidéo au prospect', 'Send the video to the prospect')}"><span class="material-icons">send</span></button>` : ''}
                    <button class="icon-btn" onclick="event.stopPropagation(); window.openExportSite('${demo.id}')" title="${L('Exporter en site du client (nouveau projet Firebase)', 'Export as the client site (new Firebase project)')}"><span class="material-icons">rocket_launch</span></button>
                    <button class="icon-btn" onclick="event.stopPropagation(); generateDemoImages('${demo.id}')" title="${L('Images IA', 'AI images')}"><span class="material-icons">add_photo_alternate</span></button>
                    <button class="icon-btn" onclick="event.stopPropagation(); editDemoRecord('${demo.id}')" title="${t('demos_edit')}"><span class="material-icons">settings</span></button>
                    <button class="icon-btn text-danger" onclick="event.stopPropagation(); deleteDemoRecord('${demo.id}')" title="${t('btn_delete')}"><span class="material-icons">delete_outline</span></button>
                </div>
            </div>
        `;

        card.onclick = () => openDemoModal(demo);

        grid.appendChild(card);
    });
}

async function loadDemos() {
    const grid = document.getElementById('demos-grid');
    try {
        const q = query(collection(db, 'demos'), orderBy("createdAt", "desc"));
        const snap = await getDocs(q);
        demosList = [];
        snap.forEach(doc => {
            demosList.push({ id: doc.id, ...doc.data() });
        });
        await loadDemoQuotes();
        renderDemosGrid();
    } catch (error) {
        console.error("Error loading demos:", error);
        if (grid) grid.innerHTML = `<div class="p-4 text-danger text-center w-100">Error loading demos: ${error.message}</div>`;
    }
}

// AI-made fields the form does not show (section titles, 2nd design…): kept as-is on save
let demoExtras = {};
// The demo open in the editor (with the fields the form does not show: ERP, video…), for the AI assistant
let currentDemo = {};
const assistantKey = () => currentDemo.id || '_new';

const DM_CSS = `
.dm-ov{position:fixed;inset:0;z-index:9999;background:var(--bg-dark);display:flex;flex-direction:column;color:var(--text-main)}
.dm-head{display:flex;align-items:center;gap:14px;padding:12px 24px;border-bottom:1px solid var(--border);background:var(--bg-card);flex-shrink:0}
.dm-logo{width:44px;height:44px;border-radius:12px;display:grid;place-items:center;overflow:hidden;flex-shrink:0;font-weight:700;font-size:18px;color:#fff;box-shadow:0 0 0 1px rgba(255,255,255,.08)}
.dm-logo img{width:100%;height:100%;object-fit:contain;background:#fff;padding:4px}
.dm-ttl{flex:1;min-width:0}
.dm-ttl h2{margin:0;font-size:1.15rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-ttl a,.dm-ttl span{display:block;font-size:.8rem;color:var(--text-muted);text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-ttl a:hover{color:var(--gold)}
.dm-hact{display:flex;gap:8px;align-items:center}
.dm-hact .btn{display:flex;align-items:center;gap:6px;text-decoration:none;white-space:nowrap}
.dm-hact .material-icons{font-size:18px}
.dm-body{flex:1;min-height:0;display:grid;grid-template-columns:210px minmax(0,1fr) 380px}
.dm-nav{border-right:1px solid var(--border);padding:20px 12px;display:flex;flex-direction:column;gap:2px;overflow-y:auto}
.dm-nav a{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:9px;color:var(--text-muted);text-decoration:none;font-size:.9rem;cursor:pointer;white-space:nowrap}
.dm-nav a .material-icons{font-size:18px}
.dm-nav a:hover{background:rgba(255,255,255,.04);color:var(--text-main)}
.dm-nav a.on{background:rgba(223,165,58,.12);color:var(--gold)}
.dm-nav a i{margin-left:auto;font-style:normal;font-size:.72rem;background:rgba(255,255,255,.07);padding:1px 7px;border-radius:99px}
.dm-main{overflow-y:auto;padding:28px 32px 60px;scroll-behavior:smooth}
.dm-inner{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:20px}
.dm-note{padding:14px 18px;border:1px solid rgba(223,165,58,.35);background:rgba(223,165,58,.07);border-radius:12px;display:flex;gap:12px;font-size:.88rem;line-height:1.45}
.dm-note a{color:var(--gold)}
.dm-sec{background:var(--bg-card);border:1px solid var(--border);border-radius:14px;padding:22px 24px;scroll-margin-top:12px}
.dm-sh{display:flex;align-items:flex-start;gap:12px;margin-bottom:18px}
.dm-sh>.material-icons{color:var(--gold);background:rgba(223,165,58,.1);border-radius:9px;padding:7px;font-size:18px}
.dm-sh h3{margin:0;font-size:1rem;font-weight:700}
.dm-sh p{margin:2px 0 0;font-size:.8rem;color:var(--text-muted)}
.dm-sh .btn{margin-left:auto;display:flex;align-items:center;gap:4px;flex-shrink:0}
.dm-g{display:grid;grid-template-columns:1fr 1fr;gap:14px 16px}
.dm-g3{display:grid;grid-template-columns:repeat(3,1fr);gap:14px 16px}
.dm-span{grid-column:1/-1}
.dm-f{display:flex;flex-direction:column;gap:6px;min-width:0}
.dm-f>label{font-size:.7rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted);display:flex;align-items:center;gap:6px}
.dm-f .form-input{margin:0;width:100%}
.dm-f textarea.form-input{resize:vertical;line-height:1.45;font-family:inherit;font-size:.9rem}
.dm-lg{font-size:.62rem;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:5px;background:rgba(255,255,255,.08);color:var(--text-main)}
.dm-lg.fr{background:rgba(59,130,246,.18);color:#93c5fd}
.dm-sub{font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted);margin:22px 0 10px;padding-top:18px;border-top:1px dashed var(--border)}
.dm-slug{display:flex;align-items:center;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:var(--bg-dark)}
.dm-slug span{padding:0 2px 0 12px;color:var(--text-muted);font-size:.85rem;white-space:nowrap}
.dm-slug .form-input{border:0!important;padding-left:0;background:transparent}
.dm-slug button{background:none;border:0;color:var(--text-muted);padding:0 10px;cursor:pointer;display:grid;place-items:center}
.dm-slug button:hover{color:var(--gold)}
.dm-col{display:flex;align-items:center;gap:10px;border:1px solid var(--border);border-radius:8px;padding:5px;background:var(--bg-dark)}
.dm-col input[type=color]{width:34px;height:34px;border:0;padding:0;background:none;cursor:pointer;border-radius:6px;flex-shrink:0}
.dm-col input[type=color]::-webkit-color-swatch-wrapper{padding:0}
.dm-col input[type=color]::-webkit-color-swatch{border:1px solid rgba(255,255,255,.15);border-radius:6px}
.dm-col .form-input{border:0!important;background:transparent;padding:4px;font-family:monospace;text-transform:uppercase}
.dm-why{font-size:.84rem;color:var(--text-muted);line-height:1.5;background:rgba(255,255,255,.03);border-radius:10px;padding:12px 14px;margin-top:14px}
.dm-why b{color:var(--text-main)}
.dm-alt{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:.8rem;color:var(--text-muted)}
.dm-dot{width:14px;height:14px;border-radius:50%;border:1px solid rgba(255,255,255,.2);display:inline-block}
.dm-img{display:flex;align-items:center;gap:8px}
.dm-thumb{width:42px;height:42px;border-radius:8px;flex-shrink:0;background:rgba(255,255,255,.05) center/cover no-repeat;border:1px solid var(--border);display:grid;place-items:center;color:var(--text-muted)}
.dm-thumb.has .material-icons{display:none}
.dm-img .form-input{flex:1;min-width:0}
.dm-img .btn{padding:0 10px;height:42px;display:grid;place-items:center;flex-shrink:0}
.dm-list{display:flex;flex-direction:column;gap:12px}
.dm-row{position:relative;background:rgba(0,0,0,.18);border:1px solid var(--border);border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:12px}
.dm-row .dm-g{gap:10px 12px}
.dm-x{position:absolute;top:8px;right:8px;width:30px;height:30px;border-radius:8px;border:0;background:transparent;color:var(--text-muted);cursor:pointer;display:grid;place-items:center}
.dm-x:hover{background:rgba(239,68,68,.12);color:#ef4444}
.dm-x .material-icons{font-size:18px}
.dm-svc-top{display:grid;grid-template-columns:1fr 1fr 120px;gap:10px 12px;padding-right:34px}
.dm-rev-top{display:grid;grid-template-columns:1fr 1fr 1fr 90px;gap:10px 12px}
.dm-gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}
.dm-gal .dm-row{padding:0;overflow:hidden;gap:0}
.dm-gal .dm-big{aspect-ratio:4/3;background:rgba(255,255,255,.04) center/cover no-repeat;display:grid;place-items:center;color:var(--text-muted)}
.dm-gal .dm-big.has .material-icons{display:none}
.dm-gal .dm-gi{display:flex;gap:6px;padding:8px}
.dm-gal .dm-gi .form-input{flex:1;min-width:0;padding:6px 8px;font-size:.78rem}
.dm-gal .dm-gi .btn{padding:0 8px;display:grid;place-items:center}
.dm-gal .dm-x{background:rgba(0,0,0,.55);color:#fff}
.dm-empty{font-size:.85rem;color:var(--text-muted);text-align:center;padding:18px;border:1px dashed var(--border);border-radius:12px}
.dm-list:not(:empty)+.dm-empty,.dm-gal:not(:empty)+.dm-empty{display:none}
.dm-aside{border-left:1px solid var(--border);background:var(--bg-card);padding:20px;overflow-y:auto;display:flex;flex-direction:column;gap:14px}
.dm-aside-h{display:flex;align-items:center;justify-content:space-between;font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}
.dm-tog{display:flex;background:rgba(255,255,255,.05);border-radius:8px;padding:2px}
.dm-tog button{border:0;background:none;color:var(--text-muted);font-size:.72rem;font-weight:700;padding:4px 10px;border-radius:6px;cursor:pointer}
.dm-tog button.on{background:var(--gold);color:#000}
.dm-pv{border-radius:14px;overflow:hidden;background:var(--pv-bg);color:var(--pv-ink);box-shadow:0 18px 50px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.08);font-size:11px}
.dm-pv-bar{display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--pv-bg);border-bottom:1px solid rgba(0,0,0,.06)}
.dm-pv-bar img{height:20px;max-width:60px;object-fit:contain}
.dm-pv-bar b{font-size:11px;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:var(--pv-font)}
.dm-pv-btn{background:var(--pv-p);color:#fff;padding:5px 10px;border-radius:var(--pv-br);font-weight:600;font-size:10px;white-space:nowrap;display:inline-block}
.dm-pv-hero{position:relative;min-height:190px;display:flex;align-items:flex-end;background:var(--pv-s) center/cover no-repeat}
.dm-pv-hero::before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.1),rgba(0,0,0,.7))}
.dm-pv-txt{position:relative;padding:16px;color:#fff}
.dm-pv-txt h4{margin:0 0 6px;font-size:17px;line-height:1.15;font-family:var(--pv-font)}
.dm-pv-txt p{margin:0 0 10px;opacity:.85;line-height:1.4;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.dm-pv.split .dm-pv-hero{display:grid;grid-template-columns:1.1fr 1fr;align-items:center;background:var(--pv-bg)!important}
.dm-pv.split .dm-pv-hero::before{display:none}
.dm-pv.split .dm-pv-txt{color:var(--pv-ink)}
.dm-pv-side{display:none}
.dm-pv.split .dm-pv-side{display:block;height:100%;min-height:190px;background:var(--pv-s) center/cover no-repeat;border-radius:var(--pv-ir);margin:10px 10px 10px 0}
.dm-pv-svcs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:12px}
.dm-pv-svc{background:rgba(127,127,127,.08);border-radius:var(--pv-cr);overflow:hidden}
.dm-pv-svc div{aspect-ratio:4/3;background:var(--pv-p) center/cover no-repeat;opacity:.9}
.dm-pv-svc span{display:block;padding:6px;font-size:9.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-sw{display:flex;gap:6px;align-items:center;font-size:.75rem;color:var(--text-muted)}
.dm-links{display:flex;flex-direction:column;gap:8px}
.dm-links a{display:flex;align-items:center;gap:8px;justify-content:center;text-decoration:none}
.dm-ov.dm-ai .dm-body{grid-template-columns:210px minmax(0,1fr) 440px}
.dm-ov.dm-ai .dm-aside{visibility:hidden}
.dm-ai-btn.on{border-color:var(--gold)!important;color:var(--gold)!important}
.dm-foot{display:flex;align-items:center;gap:12px;padding:12px 24px;border-top:1px solid var(--border);background:var(--bg-card);flex-shrink:0}
.dm-foot .dm-hint{flex:1;font-size:.8rem;color:var(--text-muted);display:flex;align-items:center;gap:6px}
.dm-foot .btn{display:flex;align-items:center;gap:6px;justify-content:center}
@media (max-width:1280px){.dm-body,.dm-ov.dm-ai .dm-body{grid-template-columns:200px minmax(0,1fr)}.dm-aside{display:none}.dm-ov.dm-ai .dm-main{padding-right:470px}}
@media (max-width:900px){.dm-ov.dm-ai .dm-main{padding-right:14px}}
@media (max-width:900px){
 .dm-head{padding:10px 14px;gap:10px}.dm-logo{width:38px;height:38px}
 .dm-hact .dm-tx{display:none}.dm-hact .btn{padding:8px}
 .dm-body{display:flex;flex-direction:column}
 .dm-nav{flex-direction:row;border-right:0;border-bottom:1px solid var(--border);padding:8px 10px;overflow-x:auto;flex-shrink:0;scrollbar-width:none}
 .dm-nav::-webkit-scrollbar{display:none}
 .dm-nav a{padding:7px 11px;font-size:.84rem}
 .dm-main{padding:10px 8px 40px;flex:1}
 .dm-inner{gap:12px}
 .dm-sec{padding:16px 12px;border-radius:12px}
 .dm-sh{margin-bottom:14px}
 .dm-row{padding:12px}
 .dm-g,.dm-g3,.dm-svc-top,.dm-rev-top{grid-template-columns:1fr}
 .dm-svc-top{padding-right:30px}
 .dm-g3.dm-keep{grid-template-columns:repeat(3,1fr)}
 .dm-gal{grid-template-columns:1fr 1fr}
 .dm-foot{padding:10px 14px}.dm-foot .dm-hint{display:none}.dm-foot .btn{flex:1}
}
`;

const dmLabel = (text, lang) => `<label>${text}${lang ? ` <span class="dm-lg ${lang === 'FR' ? 'fr' : ''}">${lang}</span>` : ''}</label>`;
const dmInput = (id, label, value, { lang, ph = '', type = 'text', rows, cls = '', span } = {}) => `
    <div class="dm-f${span ? ' dm-span' : ''}">${dmLabel(label, lang)}
        ${rows ? `<textarea id="${id}" class="form-input ${cls}" rows="${rows}" placeholder="${escA(ph)}">${escA(value)}</textarea>`
        : `<input type="${type}" id="${id}" class="form-input ${cls}" placeholder="${escA(ph)}" value="${escA(value)}">`}
    </div>`;
// EN | FR side by side (stacks on mobile)
const dmPair = (label, idEn, idFr, vEn, vFr, opts = {}) => dmInput(idEn, label, vEn, { ...opts, lang: 'EN' }) + dmInput(idFr, label, vFr, { ...opts, lang: 'FR', ph: opts.phFr || '' });
const dmImg = (value, attrs) => `
    <div class="dm-img"><div class="dm-thumb${value ? ' has' : ''}" style="${value ? `background-image:url('${escA(value)}')` : ''}"><span class="material-icons" style="font-size:18px;">image</span></div><input type="url" ${attrs} placeholder="https://…" value="${escA(value)}"><button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)" title="${L('Téléverser', 'Upload')}"><span class="material-icons" style="font-size:18px;">upload</span></button></div>`;
const dmColor = (id, label, value) => `
    <div class="dm-f">${dmLabel(label)}
        <div class="dm-col"><input type="color" id="${id}-picker" value="${escA(value)}"><input type="text" id="${id}" class="form-input" value="${escA(value)}" maxlength="7"></div>
    </div>`;
const dmX = `<button type="button" class="dm-x" onclick="this.closest('.dm-row').remove()" title="${L('Retirer', 'Remove')}"><span class="material-icons">close</span></button>`;

const serviceRowHtml = (s = {}) => `
    <div class="service-row dm-row">${dmX}
        <div class="dm-svc-top">
            <div class="dm-f">${dmLabel(L('Nom', 'Name'), 'EN')}<input type="text" class="form-input service-title-input" value="${escA(s.title || '')}"></div>
            <div class="dm-f">${dmLabel(L('Nom', 'Name'), 'FR')}<input type="text" class="form-input service-title-fr-input" value="${escA(s.title_fr || '')}"></div>
            <div class="dm-f">${dmLabel(L('Prix', 'Price'))}<input type="text" class="form-input service-price-input" placeholder="199 $" value="${escA(s.price || '')}"></div>
        </div>
        <div class="dm-g">
            <div class="dm-f">${dmLabel('Description', 'EN')}<textarea class="form-input service-desc-input" rows="3">${escA(s.description || '')}</textarea></div>
            <div class="dm-f">${dmLabel('Description', 'FR')}<textarea class="form-input service-desc-fr-input" rows="3">${escA(s.description_fr || '')}</textarea></div>
        </div>
        <div class="dm-f">${dmLabel('Image')}${dmImg(s.image || '', 'class="form-input service-img-input"')}</div>
    </div>`;

const reviewRowHtml = (r = {}) => `
    <div class="review-row dm-row">${dmX}
        <div class="dm-g" style="padding-right:34px;">
            <div class="dm-f">${dmLabel(L('Témoignage', 'Quote'), 'EN')}<textarea class="form-input review-quote-input" rows="3">${escA(r.quote || '')}</textarea></div>
            <div class="dm-f">${dmLabel(L('Témoignage', 'Quote'), 'FR')}<textarea class="form-input review-quote-fr-input" rows="3">${escA(r.quote_fr || '')}</textarea></div>
        </div>
        <div class="dm-rev-top">
            <div class="dm-f">${dmLabel(L('Auteur', 'Author'))}<input type="text" class="form-input review-author-input" value="${escA(r.author || '')}"></div>
            <div class="dm-f">${dmLabel(L('Détail', 'Detail'), 'EN')}<input type="text" class="form-input review-role-input" placeholder="Montréal" value="${escA(r.role || '')}"></div>
            <div class="dm-f">${dmLabel(L('Détail', 'Detail'), 'FR')}<input type="text" class="form-input review-role-fr-input" placeholder="Montréal" value="${escA(r.role_fr || '')}"></div>
            <div class="dm-f">${dmLabel(L('Étoiles', 'Stars'))}<input type="number" class="form-input review-rating-input" value="${escA(r.rating || 5)}" min="1" max="5"></div>
        </div>
    </div>`;

const galleryRowHtml = (url = '') => `
    <div class="gallery-row dm-row">${dmX}
        <div class="dm-big${url ? ' has' : ''}" style="${url ? `background-image:url('${escA(url)}')` : ''}"><span class="material-icons">add_photo_alternate</span></div>
        <div class="dm-gi"><input type="url" class="form-input gallery-img-input" placeholder="https://…" value="${escA(url)}"><button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons" style="font-size:16px;">upload</span></button></div>
    </div>`;

const closeDemoModal = () => { closeDemoAssistant(); document.getElementById('modal-container').innerHTML = ''; document.body.style.overflow = ''; };

/** Everything the editor holds right now (form + fields it does not show), as a demo object. */
function readDemoForm() {
    const v = (id) => document.getElementById(id)?.value ?? '';
    const rows = (sel) => [...document.querySelectorAll(sel)];
    const q = (row, c) => row.querySelector(c)?.value ?? '';
    return {
        ...currentDemo, ...demoExtras,
        clinicName: v('demo-name').trim(), slug: v('demo-slug').trim(), websiteUrl: v('demo-website'), industry: v('demo-industry'),
        theme: v('demo-theme'), style: v('demo-theme') === 'full' ? 'immersive' : 'editorial',
        primaryColor: v('demo-color-primary'), secondaryColor: v('demo-color-secondary'), bgColor: v('demo-color-bg'),
        btnRadius: parseInt(v('demo-radius-btn')) || 0, cardRadius: parseInt(v('demo-radius-card')) || 0, imgRadius: parseInt(v('demo-radius-img')) || 0,
        email: v('demo-email'), phone: v('demo-phone'), address: v('demo-address'), logoUrl: v('demo-logo'),
        heroHeadline: v('demo-hero-headline'), heroHeadline_fr: v('demo-hero-headline-fr'), heroSubhead: v('demo-hero-subhead'), heroSubhead_fr: v('demo-hero-subhead-fr'),
        heroCta: v('demo-hero-cta'), heroCta_fr: v('demo-hero-cta-fr'), heroImage: v('demo-hero-image'), aboutImage: v('demo-about-image'),
        aboutText: v('demo-about-text'), aboutText_fr: v('demo-about-text-fr'),
        services: rows('.service-row').map(r => ({ title: q(r, '.service-title-input'), title_fr: q(r, '.service-title-fr-input'), price: q(r, '.service-price-input'), description: q(r, '.service-desc-input'), description_fr: q(r, '.service-desc-fr-input'), image: q(r, '.service-img-input') })).filter(s => s.title.trim() || s.title_fr.trim()),
        reviews: rows('.review-row').map(r => ({ quote: q(r, '.review-quote-input'), quote_fr: q(r, '.review-quote-fr-input'), author: q(r, '.review-author-input'), role: q(r, '.review-role-input'), role_fr: q(r, '.review-role-fr-input'), rating: parseInt(q(r, '.review-rating-input')) || 5 })).filter(r => (r.quote.trim() || r.quote_fr.trim()) && r.author.trim()),
        gallery: rows('.gallery-img-input').map(i => i.value.trim()).filter(Boolean)
    };
}

/** Opens the AI assistant panel next to the editor (attached again after each re-render). */
function attachAssistant() {
    const ov = document.getElementById('demo-modal-body');
    if (!ov) return;
    ov.classList.add('dm-ai');
    document.getElementById('dm-ai-btn')?.classList.add('on');
    openDemoAssistant({
        key: assistantKey(), host: ov, top: ov.querySelector('.dm-head')?.offsetHeight || 0, bottom: ov.querySelector('.dm-foot')?.offsetHeight || 0,
        apiBase: API_BASE, getToken: token, getDemo: readDemoForm,
        applyDemo: (demo) => {
            // Re-render the editor with the new values, where it was scrolled
            const y = document.getElementById('dm-main')?.scrollTop || 0;
            window.openDemoModal(demo);
            const main = document.getElementById('dm-main');
            if (main) { main.style.scrollBehavior = 'auto'; main.scrollTop = y; main.style.scrollBehavior = ''; }
        },
        onClose: () => { ov.classList.remove('dm-ai'); document.getElementById('dm-ai-btn')?.classList.remove('on'); }
    });
}
window.toggleDemoAssistant = () => {
    if (isDemoAssistantOpen(assistantKey())) {
        closeDemoAssistant();
        document.getElementById('demo-modal-body')?.classList.remove('dm-ai');
        document.getElementById('dm-ai-btn')?.classList.remove('on');
    } else attachAssistant();
};
window.closeDemoModal = closeDemoModal;

window.openDemoModal = (existingDemo = null) => {
    // A different demo: its own assistant conversation
    const nextKey = existingDemo?.id || '_new';
    if (nextKey !== assistantKey() && isDemoAssistantOpen(assistantKey())) closeDemoAssistant();
    currentDemo = existingDemo ? { ...existingDemo } : {};
    demoExtras = {};
    ['copy', 'altDesign', 'headingFont', 'designWhy', 'designWhy_fr', 'lang', 'aiImages', 'google', 'designs', 'widget', 'logo'].forEach(k => { if (existingDemo && existingDemo[k] !== undefined) demoExtras[k] = existingDemo[k]; });
    if (!document.getElementById('dm-style')) {
        const st = document.createElement('style');
        st.id = 'dm-style';
        st.textContent = DM_CSS;
        document.head.appendChild(st);
    }
    let host = document.getElementById('modal-container');
    if (!host) {
        host = document.createElement('div');
        host.id = 'modal-container';
        document.body.appendChild(host);
    }
    const d = existingDemo || {};
    const saved = !!(d.id && d.slug);
    const why = L(d.designWhy_fr || d.designWhy, d.designWhy || d.designWhy_fr);
    const alt = d.altDesign;
    const NAV = [
        ['general', 'tune', L('Général', 'General')],
        ['design', 'palette', L('Marque', 'Brand')],
        ['designs', 'auto_awesome_mosaic', 'Designs'],
        ['content', 'article', L('Contenu', 'Content')],
        ['services', 'list_alt', 'Services', 'services-list-container'],
        ['reviews', 'reviews', L('Avis', 'Reviews'), 'reviews-list-container'],
        ['gallery', 'photo_library', L('Galerie', 'Gallery'), 'gallery-list-container'],
        ['contact', 'contact_page', L('Coordonnées', 'Contact')],
    ];
    const secHead = (icon, title, hint, addFn) => `
        <div class="dm-sh"><span class="material-icons">${icon}</span><div><h3>${title}</h3>${hint ? `<p>${hint}</p>` : ''}</div>
        ${addFn ? `<button type="button" class="btn btn-sm btn-secondary" onclick="${addFn}()"><span class="material-icons" style="font-size:16px;">add</span> ${L('Ajouter', 'Add')}</button>` : ''}</div>`;

    host.innerHTML = `
    <div class="dm-ov" id="demo-modal-body">
        <div class="dm-head">
            <div class="dm-logo" id="dm-logo"></div>
            <div class="dm-ttl">
                <h2 id="dm-name">${escA(d.clinicName || L('Nouvelle démo', 'New demo'))}</h2>
                ${saved ? `<a href="${demoUrl(d)}" target="_blank" rel="noopener">solutionsquasar.ca/d/${escA(d.slug)} ↗</a>` : `<span>${existingDemo?._generated ? L('Générée par l\'IA, pas encore enregistrée', 'AI generated, not saved yet') : L('Pas encore enregistrée', 'Not saved yet')}</span>`}
            </div>
            <div class="dm-hact">
                <button type="button" class="btn btn-secondary btn-sm dm-ai-btn" id="dm-ai-btn" onclick="toggleDemoAssistant()" title="${L('Modifier la démo en discutant avec l’IA (captures, photos, avis Google…)', 'Edit the demo by talking to the AI (screenshots, photos, Google reviews…)')}"><span class="material-icons">auto_awesome</span><span class="dm-tx">${L('Assistant IA', 'AI assistant')}</span></button>
                ${saved ? `<a class="btn btn-secondary btn-sm" href="${demoUrl(d)}" target="_blank" rel="noopener" title="${L('Voir le site', 'View site')}"><span class="material-icons">visibility</span><span class="dm-tx">${L('Site', 'Site')}</span></a>` : ''}
                ${saved && d.erp?.contacts?.length ? `<a class="btn btn-secondary btn-sm" href="${erpUrl(d)}" target="_blank" rel="noopener" title="ERP"><span class="material-icons">dashboard</span><span class="dm-tx">ERP</span></a>` : ''}
                <button type="button" class="icon-btn" onclick="closeDemoModal()" title="${L('Fermer', 'Close')}"><span class="material-icons">close</span></button>
            </div>
        </div>

        <form id="new-demo-form" onsubmit="handleDemoSubmit(event)" style="display:contents;">
            <input type="hidden" id="demo-id" value="${escA(d.id || '')}">
            <div class="dm-body">
                <nav class="dm-nav" id="dm-nav">
                    ${NAV.map(([k, ic, lb, cnt], i) => `<a data-k="${k}" class="${i ? '' : 'on'}"><span class="material-icons">${ic}</span>${lb}${cnt ? `<i data-c="${cnt}">0</i>` : ''}</a>`).join('')}
                </nav>

                <div class="dm-main" id="dm-main"><div class="dm-inner">
                    ${existingDemo?._generated ? `<div class="dm-note"><span class="material-icons" style="color:var(--gold);">auto_awesome</span>
                        <div><b>${L('Généré par l\'IA', 'AI generated')}${d.websiteUrl ? ` ${L('depuis', 'from')} <a href="${escA(d.websiteUrl)}" target="_blank" rel="noopener">${escA(d.websiteUrl.replace(/^https?:\/\//, ''))}</a>` : ''}</b> — ${L('relisez avant d\'enregistrer.', 'review before saving.')}
                        ${d._notes ? `<div style="margin-top:6px; white-space:pre-line; color:var(--text-muted);">${escA(d._notes)}</div>` : ''}</div></div>` : ''}

                    <section class="dm-sec" id="dm-general">
                        ${secHead('tune', L('Général', 'General'), L('Le nom affiché partout et l\'adresse publique de la démo.', 'The name shown everywhere and the public address of the demo.'))}
                        <div class="dm-g">
                            ${dmInput('demo-name', L('Nom de l\'entreprise *', 'Business name *'), d.clinicName || '', { ph: 'Garage Tremblay' })}
                            <div class="dm-f">${dmLabel(L('Adresse de la démo', 'Demo address'))}
                                <div class="dm-slug"><span>solutionsquasar.ca/d/</span><input type="text" id="demo-slug" class="form-input" placeholder="garage-tremblay" value="${escA(d.slug || '')}">
                                <button type="button" id="dm-copy" title="${L('Copier le lien', 'Copy link')}"><span class="material-icons" style="font-size:18px;">content_copy</span></button></div>
                            </div>
                            ${dmInput('demo-website', L('Site web actuel', 'Current website'), d.websiteUrl || '', { type: 'url', ph: 'https://…' })}
                            ${dmInput('demo-industry', L('Secteur d\'activité', 'Industry'), d.industry || '', { ph: L('Clinique dentaire', 'Dental clinic') })}
                        </div>
                    </section>

                    <section class="dm-sec" id="dm-design">
                        ${secHead('palette', L('Marque', 'Brand'), L('Logo, couleurs, police et arrondis : ils s\'appliquent à tous les designs. Les designs eux-mêmes se choisissent dans la section Designs.', 'Logo, colours, font and corners: they apply to every design. The designs themselves are picked in the Designs section.'))}
                        <!-- Classic layout of the demo (immersive / editorial): set from the Designs section -->
                        <input type="hidden" id="demo-theme" value="${d.theme === 'split' || (!d.theme && d.style === 'editorial') ? 'split' : 'full'}">
                        <div class="dm-g">
                            <div class="dm-f">${dmLabel('Logo')}${dmImg(d.logoUrl || '', 'id="demo-logo" class="form-input"')}</div>
                        </div>
                        ${why ? `<div class="dm-why"><b>${L('Conseil de l\'IA', 'AI advice')}</b> — ${escA(why)}</div>` : ''}
                        ${'' && alt ? `<div class="dm-alt"><span class="material-icons" style="font-size:16px;">swap_horiz</span>${L('Design alternatif proposé au prospect', 'Alternative design shown to the prospect')} : <b id="dm-alt-style" style="font-weight:600;">${(d.theme || (d.style === 'immersive' ? 'full' : 'split')) === 'full' ? L('Éditorial', 'Editorial') : L('Immersif', 'Immersive')}</b>
                            ${['primaryColor', 'secondaryColor', 'bgColor'].filter(k => alt[k]).map(k => `<span class="dm-dot" style="background:${escA(alt[k])}"></span>`).join('')}</div>` : ''}
                        <div class="dm-sub">${L('Couleurs', 'Colors')}</div>
                        <div class="dm-g3">
                            ${dmColor('demo-color-primary', L('Principale', 'Primary'), d.primaryColor || '#B5A18C')}
                            ${dmColor('demo-color-secondary', L('Secondaire', 'Secondary'), d.secondaryColor || '#1A1A1A')}
                            ${dmColor('demo-color-bg', L('Fond', 'Background'), d.bgColor || '#F9F8F6')}
                        </div>
                        <div class="dm-sub">${L('Arrondis (px)', 'Corner radius (px)')}</div>
                        <div class="dm-g3 dm-keep">
                            ${dmInput('demo-radius-btn', L('Boutons', 'Buttons'), d.btnRadius ?? 0, { type: 'number' })}
                            ${dmInput('demo-radius-card', L('Cartes', 'Cards'), d.cardRadius ?? 0, { type: 'number' })}
                            ${dmInput('demo-radius-img', 'Images', d.imgRadius ?? 0, { type: 'number' })}
                        </div>
                        ${logoBlock()}
                        ${widgetBlock()}
                    </section>

                    ${designsSection(secHead)}

                    <section class="dm-sec" id="dm-content">
                        ${secHead('article', L('Contenu', 'Content'), L('Textes de l\'accueil et de la section À propos, en anglais et en français.', 'Home and About copy, in English and French.'))}
                        <div class="dm-g">
                            ${dmPair(L('Titre principal', 'Headline'), 'demo-hero-headline', 'demo-hero-headline-fr', d.heroHeadline || '', d.heroHeadline_fr || '')}
                            ${dmPair(L('Sous-titre', 'Sub-headline'), 'demo-hero-subhead', 'demo-hero-subhead-fr', d.heroSubhead || '', d.heroSubhead_fr || '', { rows: 3 })}
                            ${dmPair(L('Bouton d\'action', 'Call to action'), 'demo-hero-cta', 'demo-hero-cta-fr', d.heroCta || '', d.heroCta_fr || '', { ph: 'Book now', phFr: 'Réserver' })}
                            <div class="dm-f dm-span">${dmLabel(L('Image d\'accueil', 'Hero image'))}${dmImg(d.heroImage || '', 'id="demo-hero-image" class="form-input"')}</div>
                        </div>
                        <div class="dm-sub">${L('À propos', 'About')}</div>
                        <div class="dm-g">
                            ${dmPair(L('Texte', 'Text'), 'demo-about-text', 'demo-about-text-fr', d.aboutText || '', d.aboutText_fr || '', { rows: 5 })}
                            <div class="dm-f dm-span">${dmLabel('Image')}${dmImg(d.aboutImage || '', 'id="demo-about-image" class="form-input"')}</div>
                        </div>
                    </section>

                    <section class="dm-sec" id="dm-services">
                        ${secHead('list_alt', 'Services', L('Les cartes de services du site.', 'The service cards on the site.'), 'addServiceFieldRow')}
                        <div class="dm-list" id="services-list-container">${(d.services?.length ? d.services : [{}]).map(serviceRowHtml).join('')}</div>
                        <div class="dm-empty">${L('Aucun service.', 'No services.')}</div>
                    </section>

                    <section class="dm-sec" id="dm-reviews">
                        ${secHead('reviews', L('Avis clients', 'Reviews'), L('Gardez seulement de vrais avis, ou laissez vide.', 'Keep real reviews only, or leave empty.'), 'addReviewFieldRow')}
                        <div class="dm-list" id="reviews-list-container">${(d.reviews || []).map(reviewRowHtml).join('')}</div>
                        <div class="dm-empty">${L('Aucun avis.', 'No reviews.')}</div>
                    </section>

                    <section class="dm-sec" id="dm-gallery">
                        ${secHead('photo_library', L('Galerie', 'Gallery'), L('Photos affichées dans la galerie du site.', 'Photos shown in the site gallery.'), 'addGalleryFieldRow')}
                        <div class="dm-gal" id="gallery-list-container">${(d.gallery || []).map(galleryRowHtml).join('')}</div>
                        <div class="dm-empty">${L('Aucune photo.', 'No photos.')}</div>
                    </section>

                    <section class="dm-sec" id="dm-contact">
                        ${secHead('contact_page', L('Coordonnées', 'Contact'), L('Affichées dans le pied de page et la section contact.', 'Shown in the footer and the contact section.'))}
                        <div class="dm-g">
                            ${dmInput('demo-email', L('Courriel', 'Email'), d.email || '', { type: 'email', ph: 'info@entreprise.ca' })}
                            ${dmInput('demo-phone', L('Téléphone', 'Phone'), d.phone || '', { ph: '514 555-0123' })}
                            ${dmInput('demo-address', L('Adresse', 'Address'), d.address || '', { ph: L('123 rue Principale, Ville, QC', '123 Main St, City, QC'), span: true })}
                        </div>
                    </section>
                </div></div>

                <aside class="dm-aside">
                    <div class="dm-aside-h">${L('Aperçu de la marque', 'Brand preview')}<div class="dm-tog" id="dm-tog"><button type="button" data-l="en">EN</button><button type="button" data-l="fr">FR</button></div></div>
                    <div class="dm-pv" id="dm-pv">
                        <div class="dm-pv-bar"><span id="pv-logo"></span><b id="pv-name"></b><span class="dm-pv-btn" id="pv-cta1"></span></div>
                        <div class="dm-pv-hero" id="pv-hero"><div class="dm-pv-txt"><h4 id="pv-h"></h4><p id="pv-p"></p><span class="dm-pv-btn" id="pv-cta2"></span></div><div class="dm-pv-side" id="pv-side"></div></div>
                        <div class="dm-pv-svcs" id="pv-svcs"></div>
                    </div>
                    <div class="dm-sw" id="pv-sw"></div>
                    ${saved ? `<div class="dm-links">
                        <a class="btn btn-secondary btn-sm" href="${demoUrl(d)}" target="_blank" rel="noopener"><span class="material-icons" style="font-size:16px;">open_in_new</span> ${L('Ouvrir le site de démo', 'Open the demo site')}</a>
                        ${d.erp?.contacts?.length ? `<a class="btn btn-secondary btn-sm" href="${erpUrl(d)}" target="_blank" rel="noopener"><span class="material-icons" style="font-size:16px;">dashboard</span> ${L('Ouvrir l\'ERP de démo', 'Open the demo ERP')}</a>` : ''}
                    </div>` : ''}
                </aside>
            </div>

            <div class="dm-foot">
                <div class="dm-hint"><span class="material-icons" style="font-size:16px;">link</span>${L('Le lien de la démo est copié à l\'enregistrement.', 'The demo link is copied when you save.')}</div>
                <button type="button" class="btn btn-secondary" onclick="closeDemoModal()">${L('Annuler', 'Cancel')}</button>
                <button type="submit" class="btn btn-primary" id="btn-save-demo" style="min-width:170px;"><span class="material-icons" style="font-size:18px;">check</span> ${existingDemo?.id ? L('Enregistrer', 'Save') : L('Créer la démo', 'Create demo')}</button>
            </div>
        </form>
    </div>`;
    document.body.style.overflow = 'hidden';

    const $id = (i) => document.getElementById(i);
    const val = (i) => ($id(i)?.value || '').trim();
    const modal = $id('demo-modal-body');
    const main = $id('dm-main');
    const isHex = (v) => /^#([0-9A-F]{3}){1,2}$/i.test(v);

    // The alternative design is the other layout: its note follows the main design choice
    $id('demo-theme')?.addEventListener('change', () => { const a = $id('dm-alt-style'); if (a) a.textContent = $id('demo-theme').value === 'full' ? L('Éditorial', 'Editorial') : L('Immersif', 'Immersive'); });

    // Color picker <-> hex text
    ['demo-color-primary', 'demo-color-secondary', 'demo-color-bg'].forEach(id => {
        const pick = $id(id + '-picker'), txt = $id(id);
        pick.addEventListener('input', () => { txt.value = pick.value.toUpperCase(); });
        txt.addEventListener('input', () => { if (isHex(txt.value)) pick.value = txt.value; });
    });

    // Demo address follows the name until edited by hand
    const nameIn = $id('demo-name'), slugIn = $id('demo-slug');
    let slugTouched = !!slugIn.value;
    slugIn.addEventListener('input', () => { slugTouched = true; });
    slugIn.addEventListener('blur', () => { slugIn.value = slugify(slugIn.value); });
    nameIn.addEventListener('input', () => { if (!slugTouched) slugIn.value = slugify(nameIn.value); });
    $id('dm-copy').onclick = async () => {
        const s = slugify(slugIn.value) || slugify(nameIn.value);
        if (!s) return;
        try { await navigator.clipboard.writeText(`${PUBLIC_SITE}/d/${s}`); window.showToast?.(L('Lien copié', 'Link copied'), 'success'); } catch (_) { }
    };

    // Image thumbnails follow their URL field
    const setThumb = (box, url) => { if (!box) return; box.style.backgroundImage = url ? `url("${url.replace(/"/g, '%22')}")` : ''; box.classList.toggle('has', !!url); };
    modal.addEventListener('input', (e) => {
        const el = e.target;
        if (el.closest('.dm-img')) setThumb(el.closest('.dm-img').querySelector('.dm-thumb'), el.value.trim());
        if (el.classList.contains('gallery-img-input')) setThumb(el.closest('.gallery-row').querySelector('.dm-big'), el.value.trim());
    });

    // Live preview
    let pvLang = (d.lang || demoExtras.lang) === 'fr' ? 'fr' : 'en';
    const paint = () => {
        const fr = pvLang === 'fr';
        const pick = (en, frv) => (fr ? val(frv) || val(en) : val(en) || val(frv));
        const color = (i, fb) => (isHex(val(i)) ? val(i) : fb);
        const p = color('demo-color-primary', '#B5A18C'), s = color('demo-color-secondary', '#1A1A1A'), bg = color('demo-color-bg', '#F9F8F6');
        const name = val('demo-name') || L('Nouvelle démo', 'New demo');
        const logo = val('demo-logo');
        $id('dm-name').textContent = name;
        const lg = $id('dm-logo');
        lg.style.background = p;
        lg.innerHTML = logo ? `<img src="${escA(logo)}" alt="">` : escA(name.trim().charAt(0).toUpperCase());
        const pv = $id('dm-pv');
        if (!pv) return;
        const hero = val('demo-hero-image');
        pv.className = 'dm-pv' + (val('demo-theme') === 'split' ? ' split' : '');
        pv.style.cssText = `--pv-p:${p};--pv-s:${s};--pv-bg:${bg};--pv-ink:${s};--pv-br:${Math.min(+val('demo-radius-btn') || 0, 30)}px;--pv-cr:${Math.min(+val('demo-radius-card') || 0, 20)}px;--pv-ir:${Math.min(+val('demo-radius-img') || 0, 20)}px;--pv-font:${demoExtras.headingFont ? `'${demoExtras.headingFont}',` : ''}Georgia,serif`;
        $id('pv-logo').innerHTML = logo ? `<img src="${escA(logo)}" alt="">` : '';
        $id('pv-name').textContent = name;
        const cta = pick('demo-hero-cta', 'demo-hero-cta-fr') || (fr ? 'Réserver' : 'Book now');
        $id('pv-cta1').textContent = cta; $id('pv-cta2').textContent = cta;
        $id('pv-h').textContent = pick('demo-hero-headline', 'demo-hero-headline-fr') || name;
        $id('pv-p').textContent = pick('demo-hero-subhead', 'demo-hero-subhead-fr');
        const bgImg = hero ? `url("${hero.replace(/"/g, '%22')}")` : 'none';
        $id('pv-hero').style.backgroundImage = bgImg;
        $id('pv-side').style.backgroundImage = bgImg;
        const svcs = [...document.querySelectorAll('.service-row')].map(r => ({
            t: fr ? (r.querySelector('.service-title-fr-input').value || r.querySelector('.service-title-input').value) : (r.querySelector('.service-title-input').value || r.querySelector('.service-title-fr-input').value),
            i: r.querySelector('.service-img-input').value.trim(),
        })).filter(x => x.t.trim()).slice(0, 3);
        $id('pv-svcs').innerHTML = svcs.map(x => `<div class="dm-pv-svc"><div style="${x.i ? `background-image:url('${escA(x.i)}')` : ''}"></div><span>${escA(x.t)}</span></div>`).join('');
        $id('pv-svcs').style.display = svcs.length ? '' : 'none';
        $id('pv-sw').innerHTML = [[p, L('Principale', 'Primary')], [s, L('Secondaire', 'Secondary')], [bg, L('Fond', 'Background')]].map(([c, n]) => `<span class="dm-dot" style="background:${c}"></span>${n}`).join('&nbsp;&nbsp;');
        $id('dm-tog').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.l === pvLang));
    };
    let raf = 0;
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
    modal.addEventListener('input', schedule);
    modal.addEventListener('change', schedule);
    $id('dm-tog').addEventListener('click', (e) => { const l = e.target.closest('button')?.dataset.l; if (l) { pvLang = l; paint(); } });
    paint();

    // Counters in the side menu
    const counts = () => document.querySelectorAll('#dm-nav i[data-c]').forEach(i => { i.textContent = $id(i.dataset.c).children.length; });
    ['services-list-container', 'reviews-list-container', 'gallery-list-container'].forEach(id => new MutationObserver(() => { counts(); schedule(); }).observe($id(id), { childList: true }));
    counts();

    // Side menu: jump to a section, highlight the one in view
    // Prospect designs: chosen heroes, their order and settings (kept in demoExtras.designs, saved with the demo)
    mountDesigns($id('dd-root'), {
        state: {
            get: () => (Array.isArray(demoExtras.designs) ? demoExtras.designs : []),
            set: (list) => {
                demoExtras.designs = list;
                // A classic design chosen: the demo's classic layout is that one (immersive = "full", editorial = "split")
                const c = list.find(x => /^classic-/.test(x.hero));
                const th = $id('demo-theme');
                if (c && th) { th.value = c.hero === 'classic-editorial' ? 'split' : 'full'; th.dispatchEvent(new Event('input', { bubbles: true })); }
            }
        },
        demo: () => readDemoForm(),
        // Saved demo: the selection is written right away (no need to click Save); a new demo saves it with Save
        persist: async (list) => {
            const id = currentDemo.id;
            if (!id) return false;
            await updateDoc(doc(db, 'demos', id), { designs: list, updatedAt: new Date().toISOString() });
            const it = demosList.find(x => x.id === id);
            if (it) it.designs = list;
            currentDemo.designs = list;
            return true;
        }
    });
    // Logo on the site (Marque): chip, colour, sizes, dark version, cut-out; saved on the demo right away
    const saveField = (k) => async (v) => {
        const id = currentDemo.id;
        if (!id) return false;
        await updateDoc(doc(db, 'demos', id), { [k]: v, updatedAt: new Date().toISOString() });
        const it = demosList.find(x => x.id === id);
        if (it) it[k] = v;
        currentDemo[k] = v;
        return true;
    };
    mountLogo($id('dl-root'), {
        state: { get: () => demoExtras.logo || {}, set: (g) => { demoExtras.logo = g; } },
        demo: () => readDemoForm(),
        persist: saveField('logo'),
        setLogoUrl: (url) => { const i = $id('demo-logo'); if (i) { i.value = url; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); } },
        upload: (blob, name) => new Promise((ok, ko) => {
            const task = uploadBytesResumable(ref(storage, `demos/images/${Date.now()}_${String(name).replace(/[^a-zA-Z0-9.-]/g, '')}`), blob);
            task.on('state_changed', null, ko, async () => ok(await getDownloadURL(task.snapshot.ref)));
        }),
        getToken: token, apiBase: API_BASE
    });
    // Chat widget of the site (Marque): saved on the demo right away, like the designs
    mountWidget($id('dw-root'), {
        state: { get: () => demoExtras.widget || {}, set: (w) => { demoExtras.widget = w; } },
        demo: () => readDemoForm(),
        persist: async (w) => {
            const id = currentDemo.id;
            if (!id) return false;
            await updateDoc(doc(db, 'demos', id), { widget: w, updatedAt: new Date().toISOString() });
            const it = demosList.find(x => x.id === id);
            if (it) it.widget = w;
            currentDemo.widget = w;
            return true;
        }
    });
    const nav = $id('dm-nav');
    const links = [...nav.querySelectorAll('a')];
    const activate = (k) => links.forEach(a => {
        const on = a.dataset.k === k;
        a.classList.toggle('on', on);
        if (on && nav.scrollWidth > nav.clientWidth) a.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    let lock = 0;
    nav.addEventListener('click', (e) => {
        const a = e.target.closest('a[data-k]');
        if (!a) return;
        const sec = $id('dm-' + a.dataset.k);
        activate(a.dataset.k);
        lock = Date.now() + 700;
        main.scrollTo({ top: sec.offsetTop - main.offsetTop - 12, behavior: 'smooth' });
    });
    main.addEventListener('scroll', () => {
        if (Date.now() < lock) return;
        const top = main.getBoundingClientRect().top + 120;
        let cur = NAV[0][0];
        NAV.forEach(([k]) => { if ($id('dm-' + k).getBoundingClientRect().top <= top) cur = k; });
        if (main.scrollTop + main.clientHeight >= main.scrollHeight - 4) cur = NAV[NAV.length - 1][0];
        if (!links.find(a => a.dataset.k === cur)?.classList.contains('on')) activate(cur);
    }, { passive: true });

    if (isDemoAssistantOpen(assistantKey())) attachAssistant();
    else if (!existingDemo?.id) setTimeout(() => nameIn.focus(), 50);
};

const addRow = (containerId, html) => {
    const container = document.getElementById(containerId);
    container.insertAdjacentHTML('beforeend', html);
    const row = container.lastElementChild;
    row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    row.querySelector('input, textarea')?.focus({ preventScroll: true });
};
window.addServiceFieldRow = () => addRow('services-list-container', serviceRowHtml());
window.addReviewFieldRow = () => addRow('reviews-list-container', reviewRowHtml());
window.addGalleryFieldRow = () => addRow('gallery-list-container', galleryRowHtml());

window.handleDemoSubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-save-demo');
    const originalContent = btn.innerHTML;
    btn.innerHTML = '<span class="material-icons rotating">sync</span> Processing...';
    btn.disabled = true;

    try {
        const services = Array.from(document.querySelectorAll('.service-row')).map(row => ({
            id: row.querySelector('.service-title-input').value.toLowerCase().replace(/[^a-z0-9]/g, '-'),
            title: row.querySelector('.service-title-input').value,
            title_fr: row.querySelector('.service-title-fr-input').value,
            price: row.querySelector('.service-price-input') ? row.querySelector('.service-price-input').value : '',
            description: row.querySelector('.service-desc-input').value,
            description_fr: row.querySelector('.service-desc-fr-input').value,
            image: row.querySelector('.service-img-input').value
        })).filter(s => s.title.trim() !== '');

        const reviews = Array.from(document.querySelectorAll('.review-row')).map(row => ({
            quote: row.querySelector('.review-quote-input').value,
            quote_fr: row.querySelector('.review-quote-fr-input').value,
            author: row.querySelector('.review-author-input').value,
            role: row.querySelector('.review-role-input').value || '',
            role_fr: row.querySelector('.review-role-fr-input').value || '',
            rating: parseInt(row.querySelector('.review-rating-input').value) || 5
        })).filter(r => r.quote.trim() !== '' && r.author.trim() !== '');

        const gallery = Array.from(document.querySelectorAll('.gallery-row')).map(row => {
            return row.querySelector('.gallery-img-input').value;
        }).filter(url => url.trim() !== '');

        const existingId = document.getElementById('demo-id').value;
        const clinicName = document.getElementById('demo-name').value.trim();
        if (!clinicName) throw new Error(L('Indiquez le nom de l\'entreprise.', 'Enter the business name.'));
        // Demo address (solutionsquasar.ca/d/…): unique among demos
        let slug = slugify(document.getElementById('demo-slug').value) || slugify(clinicName) || 'demo';
        const taken = async (s) => (await getDocs(query(collection(db, 'demos'), where('slug', '==', s), limit(2)))).docs.some(d => d.id !== existingId);
        if (await taken(slug)) {
            const base = slug; let n = 2;
            while (await taken(`${base}-${n}`)) n++;
            slug = `${base}-${n}`;
        }
        const theme = document.getElementById('demo-theme').value;
        const demoData = {
            ...demoExtras,
            style: theme === 'full' ? 'immersive' : 'editorial',
            // The alternative design is always the other layout (else both designs look the same)
            ...(demoExtras.altDesign ? { altDesign: { ...demoExtras.altDesign, style: theme === 'full' ? 'editorial' : 'immersive', theme: theme === 'full' ? 'split' : 'full' } } : {}),
            slug,
            websiteUrl: document.getElementById('demo-website').value,
            industry: document.getElementById('demo-industry').value,
            clinicName,
            theme: document.getElementById('demo-theme').value,
            primaryColor: document.getElementById('demo-color-primary').value,
            secondaryColor: document.getElementById('demo-color-secondary').value,
            bgColor: document.getElementById('demo-color-bg').value,
            btnRadius: parseInt(document.getElementById('demo-radius-btn').value) || 0,
            cardRadius: parseInt(document.getElementById('demo-radius-card').value) || 0,
            imgRadius: parseInt(document.getElementById('demo-radius-img').value) || 0,
            email: document.getElementById('demo-email').value,
            phone: document.getElementById('demo-phone').value,
            address: document.getElementById('demo-address').value,
            logoUrl: document.getElementById('demo-logo').value,
            heroHeadline: document.getElementById('demo-hero-headline').value,
            heroHeadline_fr: document.getElementById('demo-hero-headline-fr').value,
            heroSubhead: document.getElementById('demo-hero-subhead').value,
            heroSubhead_fr: document.getElementById('demo-hero-subhead-fr').value,
            heroCta: document.getElementById('demo-hero-cta').value,
            heroCta_fr: document.getElementById('demo-hero-cta-fr').value,
            heroImage: document.getElementById('demo-hero-image').value,
            aboutImage: document.getElementById('demo-about-image').value,
            aboutText: document.getElementById('demo-about-text').value,
            aboutText_fr: document.getElementById('demo-about-text-fr').value,
            services: services,
            reviews: reviews,
            gallery: gallery,
            updatedAt: new Date().toISOString()
        };

        if (existingId) {
            await updateDoc(doc(db, 'demos', existingId), demoData);
            window.showToast("Demos settings updated!", "success");
        } else {
            demoData.createdAt = serverTimestamp();
            await addDoc(collection(db, 'demos'), demoData);
            window.showToast("New Portfolio Generated!", "success");
        }
        const link = `${PUBLIC_SITE}/d/${slug}`;
        try { await navigator.clipboard.writeText(link); window.showToast(L(`Lien copié : ${link}`, `Link copied: ${link}`), 'success'); } catch (_) { }

        closeDemoModal();
        await loadDemos();
    } catch (error) {
        console.error(error);
        window.showToast(error.message, "error");
        btn.innerHTML = originalContent;
        btn.disabled = false;
    }
};

// Deleting a demo also deletes its Vapi voice assistant (server side, needs the private key)
async function removeDemo(id) {
    try { await fetch(API_BASE + '/api/demos/' + id + '/voice', { method: 'DELETE', headers: { Authorization: 'Bearer ' + (await token()) } }); } catch (_) { }
    await deleteDoc(doc(db, 'demos', id));
}

window.deleteDemoRecord = async (id) => {
    if (window.showConfirmModal) {
        return window.showConfirmModal({
            title: t('demos_delete_confirm') || 'Confirmation',
            message: t('demos_delete_confirm'),
            confirmText: 'Supprimer',
            cancelText: 'Annuler',
            onConfirm: async () => {
                try {
                    await removeDemo(id);
                    window.showToast("Demo deleted successfully", "success");
                    await loadDemos();
                } catch (e) {
                    window.showToast(e.message, "error");
                }
            }
        });
    }
    try {
        await removeDemo(id);
        window.showToast("Demo deleted successfully", "success");
        await loadDemos();
    } catch (e) {
        window.showToast(e.message, "error");
    }
};

window.editDemoRecord = (id) => {
    const demo = demosList.find(d => d.id === id);
    if (demo) openDemoModal(demo);
};

window.triggerImageUpload = (btn) => {
    const input = btn.previousElementSibling;
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const path = `demos/images/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.]/g, '')}`;
        const storageRef = ref(storage, path);
        const uploadTask = uploadBytesResumable(storageRef, file);

        btn.innerHTML = '<span class="material-icons rotating">sync</span>';
        btn.disabled = true;

        uploadTask.on('state_changed', null,
            (error) => {
                window.showToast(error.message, "error");
                btn.innerHTML = '<span class="material-icons">upload</span>';
                btn.disabled = false;
            },
            async () => {
                const url = await getDownloadURL(uploadTask.snapshot.ref);
                input.value = url;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                btn.innerHTML = '<span class="material-icons">upload</span>';
                btn.disabled = false;
                window.showToast("Asset uploaded!", "success");
            }
        );
    };
    fileInput.click();
};
