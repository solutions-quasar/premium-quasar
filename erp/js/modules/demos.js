import { db, auth } from '../firebase-config.js';
import { storage } from '../firebase-config.js';
import { collection, addDoc, getDocs, deleteDoc, doc, serverTimestamp, updateDoc, orderBy, query, where, limit, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { ref, uploadBytesResumable, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import { t } from '../services/translationService.js';
import { openDemoAssistant, isDemoAssistantOpen, closeDemoAssistant } from './demo_assistant.js?v=12';
import { sectionsBlock, mountSectionsEditor } from './demo_sections.js?v=1';
import { designsSection, mountDesigns } from './demo_designs.js?v=9';
import { widgetBlock, mountWidget } from './demo_widget.js?v=2';
import { logoBlock, mountLogo } from './demo_logo.js?v=8';
import { navBlock, mountNav } from './demo_nav.js?v=4';
import { mbarBlock, mountMbar } from './demo_mbar.js?v=6';
import { heroLookBlock, mountHeroLook } from './demo_hero_look.js?v=7';
import { aboutLookBlock, mountAboutLook } from './demo_about_look.js?v=1';
import { revLookBlock, mountRevLook } from './demo_rev_look.js?v=1';
import { pagesBlock, mountPagesEditor } from './demo_pages.js?v=3';
import { livePreviewHtml, mountLivePreview } from './demo_live_preview.js?v=4';
import { catalogPrice, loadOfferPrice } from '/demo/offer-price.js?v=1';
import { mountHeroTrim } from './demo_hero_trim.js?v=1';
import { funeralBlock, mountFuneralEditor } from './demo_funeral.js?v=2';
import { applyFuneralTemplate, isFuneralIndustry } from '/demo/verticals/funeral-preset.js?v=3';
import { openProspectChat } from './prospect_chat.js?v=1';
import { openDemoBatch } from './demo_batch.js?v=6';
import { industryOf, industriesIn } from '../services/industryService.js?v=2';
import { openEditorPhotos, openDemoAudit } from './demo_tools.js?v=1';
import { loadLeadInfo, leadChip, openDemoLead, autoLinkDemo } from './demo_lead.js?v=1';
import { DEMO_STAGES, getDemoStageMeta, computeDemoStage, getDemoViewsTotal, getDemoLastActivityMs, toMs, saveDemoStageOverride, invalidateDemosIndexCache } from '../services/demoStageService.js?v=2';

/** Prospect button of the editor's header. */
function paintDemoProspect(demo) {
    const b = document.getElementById('dm-prospect-btn');
    if (!b || document.getElementById('demo-id')?.value !== demo.id) return;
    b.querySelector('.dm-tx').textContent = demo.leadId ? (leadInfo[demo.leadId]?.business_name || L('Prospect lié', 'Linked prospect')) : L('Lier un prospect', 'Link a prospect');
    b.querySelector('.material-icons').textContent = demo.leadId ? 'person' : 'person_add';
}
// Prospect (lead) of each demo, and the lead a new demo is being made for (from Cold calling)
let leadInfo = {};
let pendingLeadId = null;
window.openDemoLead = (id) => {
    const demo = demosList.find(d => d.id === id) || {};
    openDemoLead(id, { demo, info: leadInfo, onChange: (leadId) => { demo.leadId = leadId; renderDemosGrid(); paintDemoProspect(demo); } });
};
/** Chat with the demo's prospect: its linked lead, else the phone of the demo. */
window.chatFromDemo = (id) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo) return;
    const l = leadInfo[demo.leadId];
    openProspectChat({ leadId: demo.leadId || null, phone: l ? '' : demo.phone, name: l?.dm_name || '', company: l?.business_name || demo.clinicName || '', links: [{ label: L('Lien de la démo', 'Demo link'), url: `${PUBLIC_SITE}/d/${demo.slug}` }] });
};
import '../services/uiService.js'; // the ERP's own dialogs (window.erpConfirm), never the browser's

let demosList = [];

const escA = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
// Always the public site: a local ERP (localhost) has no /d/ rewrite
const PUBLIC_SITE = 'https://solutionsquasar.ca';
const IS_LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const shareDemoUrl = (d) => (d.slug ? `${PUBLIC_SITE}/d/${d.slug}` : `${PUBLIC_SITE}/demo?id=${d.id}`);
const demoUrl = (d) => (IS_LOCAL && d.id ? `/demo/index.html?id=${encodeURIComponent(d.id)}` : shareDemoUrl(d));
const erpUrl = (d) => (IS_LOCAL && d.id ? `/demo/erp.html?id=${encodeURIComponent(d.id)}` : (d.slug ? `${PUBLIC_SITE}/d/${d.slug}/erp` : `${PUBLIC_SITE}/demo/erp.html?id=${d.id}`));

// AI adapts the demo ERP to the business: base (vocabulary, pipeline, contacts), then activity (calendar, messages)
function renderErpLoaderTab(tab, demo) {
    if (!tab || tab.closed) return null;
    const name = escA(demo.clinicName || L('Votre entreprise', 'Your business'));
    const accent = /^#[0-9a-f]{6}$/i.test(demo.primaryColor || '') ? demo.primaryColor : '#DFA53A';
    const logo = /^https?:\/\//i.test(demo.logoUrl || '') ? `<img src="${escA(demo.logoUrl)}" alt="" style="max-height:42px;max-width:160px;object-fit:contain;margin-bottom:14px;background:#fff;padding:6px 10px;border-radius:10px;">` : '';
    try {
        tab.document.open();
        tab.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${L('Préparation de l’ERP', 'Preparing ERP')} · ${name}</title>
<style>
  *{box-sizing:border-box}html,body{margin:0;height:100%;background:#0b0d12;color:#f4f4f6;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px}
  .card{width:min(460px,100%);background:#12151d;border:1px solid rgba(255,255,255,.1);border-radius:18px;padding:30px 28px;text-align:center;box-shadow:0 24px 70px rgba(0,0,0,.55)}
  .ring{width:46px;height:46px;margin:0 auto 18px;border-radius:50%;border:3px solid rgba(255,255,255,.1);border-top-color:${accent};animation:spin .85s linear infinite}
  @keyframes spin{to{transform:rotate(360deg)}}
  .step{display:inline-block;font-size:.74rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${accent};background:rgba(223,165,58,.12);padding:4px 10px;border-radius:999px;margin-bottom:10px}
  h1{margin:0 0 8px;font-size:1.18rem;font-weight:700;line-height:1.3}
  p{margin:0 0 18px;font-size:.9rem;color:#94a3b8;line-height:1.5}
  .bar{height:8px;border-radius:999px;background:rgba(255,255,255,.07);overflow:hidden}
  .fill{height:100%;width:35%;background:linear-gradient(90deg,${accent},#F0C468);border-radius:999px;transition:width .6s ease}
  .hint{margin-top:12px;font-size:.78rem;color:#64748b}
  .err{display:none;margin-top:16px;padding:12px 14px;border-radius:10px;background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.3);color:#fca5a5;font-size:.86rem}
  .btn{display:none;margin-top:14px;padding:9px 18px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#fff;font-weight:600;cursor:pointer}
</style></head><body><div class="card">${logo}<div class="ring" id="pring"></div><div class="step" id="pstep">${L('Étape 1 / 2', 'Step 1 / 2')}</div><h1>${L('Génération de l’ERP de démo', 'Generating demo ERP')} · ${name}</h1><p id="pmsg">${L(`Adaptation du CRM, du pipeline et des fiches clients pour ${name}…`, `Tailoring the CRM, pipeline and client records for ${name}…`)}</p><div class="bar"><div class="fill" id="pfill"></div></div><div class="hint" id="phint">${L('Environ 40 à 50 secondes — cette page s’ouvrira automatiquement.', 'About 40 to 50 seconds — this page will open automatically.')}</div><div class="err" id="perr"></div><button class="btn" id="pclose" onclick="window.close()">${L('Fermer cet onglet', 'Close tab')}</button></div></body></html>`);
        tab.document.close();
    } catch (_) { return null; }
    return {
        step(pct, label, msg) {
            if (!tab || tab.closed) return;
            try {
                const d = tab.document;
                const fill = d.getElementById('pfill'), st = d.getElementById('pstep'), ms = d.getElementById('pmsg');
                if (fill) fill.style.width = `${pct}%`;
                if (st) st.textContent = label;
                if (ms) ms.textContent = msg;
            } catch (_) { }
        },
        fail(message) {
            if (!tab || tab.closed) return;
            try {
                const d = tab.document;
                const ring = d.getElementById('pring'), st = d.getElementById('pstep'), err = d.getElementById('perr'), cls = d.getElementById('pclose'), hint = d.getElementById('phint');
                if (ring) ring.style.display = 'none';
                if (hint) hint.style.display = 'none';
                if (st) st.textContent = L('Erreur', 'Error');
                if (err) { err.textContent = message; err.style.display = 'block'; }
                if (cls) cls.style.display = 'inline-block';
            } catch (_) { }
        }
    };
}

window.generateDemoErp = async (id, btn) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo) return;
    if (demo.erp?.contacts?.length && !(await window.erpConfirm(L('Régénérer l\'ERP de démo ? Les données fictives actuelles seront remplacées.', 'Regenerate the demo ERP? The current sample data will be replaced.')))) return;
    const tab = window.open('about:blank', '_blank');     // opened now so the browser does not block it later
    const tabUi = renderErpLoaderTab(tab, demo);
    const name = demo.clinicName || L('l’entreprise', 'this business');
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">sync</span> 1/2`;
    const apiRoot = /(solutionsquasar\.ca|quasar-erp-b26d5\.web\.app)$/.test(location.hostname) ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : API_BASE;
    const call = async (part) => {
        const res = await fetch(`${apiRoot}/api/demos/${id}/erp/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ part }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
    };
    try {
        window.showToast?.(L('ERP 1/2 : vocabulaire, pipeline et clients…', 'ERP 1/2: vocabulary, pipeline and clients…'), 'info');
        await call('core');
        btn.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">sync</span> 2/2`;
        tabUi?.step(75, L('Étape 2 / 2', 'Step 2 / 2'), L(`Génération du calendrier, des rendez-vous et des conversations pour ${name}…`, `Generating the calendar, appointments and conversations for ${name}…`));
        window.showToast?.(L('ERP 2/2 : calendrier et conversations…', 'ERP 2/2: calendar and conversations…'), 'info');
        await call('activity');
        tabUi?.step(100, L('Prêt !', 'Ready!'), L('Ouverture de l’ERP de démo…', 'Opening the demo ERP…'));
        window.showToast?.(L('ERP de démo prêt.', 'Demo ERP ready.'), 'success');
        await loadDemos();
        if (tab && !tab.closed) tab.location.replace(erpUrl(demo)); else window.open(erpUrl(demo), '_blank');
    } catch (e) {
        if (tab && !tab.closed && tabUi) tabUi.fail(e.message); else tab?.close();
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
    const { openQuoteEditor } = await import('./quote_editor.js?v=20261203p');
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
            ...(demo.leadId ? { leadId: demo.leadId } : {}),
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
                    <span>${escA(v.title || '')}</span><span>· ${Math.floor((v.seconds || 0) / 60)}:${String((v.seconds || 0) % 60).padStart(2, '0')}</span><span>· ${L('créée le', 'made on')} ${fmt(v.at)}</span>${typeof v.costUsd === 'number' ? `<span title="${escA(L('Coût réel : script IA, fiche Google, voix, serveur de rendu', 'Real cost: AI script, Google listing, voice, render server'))}">· ${L('coût', 'cost')} ${v.costUsd.toFixed(2)} $ US</span>` : ''}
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

window.openSendVideo = (id) => window.openSendDemo(id, 'video');
/** Send a demo to the prospect: what = 'video' (its video page) or 'site' (the demo site, no video needed). */
window.openSendDemo = (id, what = 'video') => {
    const demo = demosList.find(d => d.id === id);
    const site = what === 'site';
    if (!demo || (!site && !demo.video?.url)) return;
    const name = demo.clinicName || '';
    const len = site ? '' : mmss(demo.video.seconds);
    const texts = (lg) => site ? (lg === 'fr' ? {
        subject: `Une démo de site Web préparée pour ${name}`,
        email: `Bonjour,\n\nNous avons conçu une démo d’un nouveau site Web pour ${name}, avec vos services, vos coordonnées et vos avis.\n\nPrenez quelques minutes pour la parcourir sur votre téléphone ou votre ordinateur. Si elle vous plaît, vous pouvez réserver un appel gratuit directement depuis la démo.\n\nL’équipe Solutions Quasar`,
        sms: `Bonjour ! Nous avons préparé une démo de nouveau site Web pour ${name} : {link} — Solutions Quasar`
    } : {
        subject: `A website demo made for ${name}`,
        email: `Hi,\n\nWe built a demo of a new website for ${name}, with your services, contact details and reviews.\n\nTake a few minutes to look through it on your phone or computer. If you like it, you can book a free call right from the demo.\n\nThe Solutions Quasar team`,
        sms: `Hi! We built a demo of a new website for ${name}: {link} — Solutions Quasar`
    }) : lg === 'fr' ? {
        subject: `Une courte vidéo préparée pour ${name}`,
        email: `Bonjour,\n\nNous avons conçu une démo d’un nouveau site Web et d’un logiciel de gestion pour ${name}, et nous en avons fait une courte présentation vidéo (${len}).\n\nJetez-y un œil, puis explorez la démo vous-même. Si elle vous plaît, vous pouvez réserver un appel gratuit directement depuis la page.\n\nL’équipe Solutions Quasar`,
        sms: `Bonjour ! Une vidéo de ${len} sur un nouveau site pour ${name} : {link} — Solutions Quasar`
    } : {
        subject: `A short video made for ${name}`,
        email: `Hi,\n\nWe built a demo of a new website and business software for ${name}, and recorded a short walkthrough of it for you (${len}).\n\nHave a look, then explore the demo yourself. If you like it, you can book a free call right from the page.\n\nThe Solutions Quasar team`,
        sms: `Hi! A ${len} video of a new website for ${name}: {link} — Solutions Quasar`
    };
    let lang = demo.lang === 'fr' ? 'fr' : 'en';
    // The demo's own contact first, else the linked prospect's (lead sheet)
    const lead = demo.leadId ? leadInfo[demo.leadId] : null;
    const toPhone = String(demo.phone || lead?.phone || lead?.phone_number || lead?.mobile || '').trim();
    const toEmail = String(demo.email || lead?.email || lead?.dm_email || '').trim();
    const hint = (v) => v ? `<span style="font-weight:500;color:var(--text-muted,#94a3b8);font-size:.82rem;margin-left:4px;">· ${escA(v)}</span>` : '';
    const { body, close } = overlay('send', `${site ? L('Envoyer le lien de la démo', 'Send the demo link') : L('Envoyer la vidéo', 'Send the video')} · ${escA(name)}`);
    const field = 'class="form-input" style="width:100%;margin:0;"';
    const lab = (t) => `<label style="display:block;font-size:.78rem;color:var(--text-muted,#94a3b8);margin:10px 0 4px;">${t}</label>`;
    body.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
            <span class="text-muted" style="font-size:.84rem;flex:1;min-width:200px;">${L('Chaque envoi a son propre lien : vous verrez qui ouvre, combien de temps et ce qui est cliqué.', 'Each send gets its own link: you see who opens it, for how long and what gets clicked.')}</span>
            <select data-lang class="form-input" style="width:auto;height:32px;padding:0 10px;font-size:.8rem;margin:0;"><option value="en">English</option><option value="fr">Français</option></select>
        </div>
        <div style="border:1px solid var(--border,#2d3139);border-radius:12px;padding:12px 14px;margin-top:10px;">
            <label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;"><input type="checkbox" data-on="email" ${toEmail ? 'checked' : ''}><span class="material-icons" style="font-size:18px;color:var(--gold)">mail</span>${L('Courriel', 'Email')}${hint(toEmail)}</label>
            <div data-sec="email">
                ${lab(L('À', 'To'))}<input data-f="email" type="email" ${field} value="${escA(toEmail)}" placeholder="prospect@exemple.com">
                ${lab(L('Objet', 'Subject'))}<input data-f="subject" ${field}>
                ${lab(site ? L('Message (la photo de la démo et le bouton « Voir la démo » sont ajoutés dessous)', 'Message (the demo photo and the “See the demo” button are added below)') : L('Message (l’image de la vidéo et le bouton « Regarder » sont ajoutés dessous)', 'Message (the video picture and the “Watch” button are added below)'))}<textarea data-f="message" rows="8" ${field}></textarea>
            </div>
        </div>
        <div style="border:1px solid var(--border,#2d3139);border-radius:12px;padding:12px 14px;margin-top:12px;">
            <label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;"><input type="checkbox" data-on="sms" ${toPhone && !toEmail ? 'checked' : ''}><span class="material-icons" style="font-size:18px;color:var(--gold)">sms</span>SMS${hint(toPhone)}</label>
            <div data-sec="sms">
                ${lab(L('Numéro', 'Number'))}<input data-f="phone" type="tel" ${field} value="${escA(toPhone)}" placeholder="+1 514 555-0123">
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
        const payload = { what: site ? 'site' : 'video', lang, email: useEmail ? $('[data-f=email]').value.trim() : '', subject: $('[data-f=subject]').value, message: $('[data-f=message]').value, phone: useSms ? $('[data-f=phone]').value.trim() : '', sms: $('[data-f=sms]').value };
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
    // Devices of each demo's visitors: "Device A, B…" in order of first visit (same browser = same device,
    // shared with the quote page). Older visits (before this tracking) only know phone / computer.
    let letters = {};
    const devKey = (i) => i.vid || null;
    const nameDevices = (items) => {
        letters = {};
        for (const i of [...items].reverse()) {
            if (i.type !== 'visit' || !devKey(i)) continue;
            const m = (letters[i.demoId] ||= {});
            if (!m[devKey(i)]) m[devKey(i)] = `${L('Appareil', 'Device')} ${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Object.keys(m).length] || Object.keys(m).length + 1}`;
        }
    };
    const devLetter = (i) => devKey(i) ? (letters[i.demoId] || {})[devKey(i)] : '';
    const visitMeta = (i) => [
        devLetter(i) ? `<b style="color:var(--gold);font-weight:600">${escA(devLetter(i))}</b>` : '',
        escA(i.deviceLabel || devName(i.device)),
        i.geo ? escA(i.geo) : '',
        escA(via(i)),
        i.ref ? `${L('venu de', 'from')} ${escA(i.ref)}` : ''
    ].filter(Boolean).join(' · ');
    const deviceSummary = (items) => {
        const g = new Map();
        for (const i of items) {
            if (i.type !== 'visit' || !devKey(i)) continue;
            const x = g.get(devKey(i)) || { name: devLetter(i), label: i.deviceLabel || devName(i.device), device: i.device, geo: i.geo, n: 0, secs: 0, best: 0, last: i.at };
            x.n++; x.secs += (i.seconds || 0) + (i.watched || 0); x.best = Math.max(x.best, i.pct || 0); if (!x.geo && i.geo) x.geo = i.geo; if (i.at > x.last) x.last = i.at;
            g.set(devKey(i), x);
        }
        if (!g.size) return '';
        const rows = [...g.values()].sort((a, b) => a.name.localeCompare(b.name)).map(x => `<div style="display:flex;gap:10px;align-items:center;padding:7px 10px;border:1px solid var(--border,#2d3139);border-radius:8px;margin-bottom:6px;font-size:.84rem">
            <span class="material-icons" style="color:var(--gold);font-size:20px">${devIcon[x.device] || 'devices'}</span>
            <div style="flex:1;min-width:0"><b>${escA(x.name)}</b> · ${escA(x.label)}${x.geo ? ` · ${escA(x.geo)}` : ''}
            <div class="text-muted" style="font-size:.76rem">${x.n} ${L('visite(s)', 'visit(s)')}${x.secs ? ` · ${mmss(x.secs)} ${L('au total', 'in total')}` : ''}${x.best ? ` · ${L('vidéo vue à', 'video watched to')} ${x.best} %` : ''} · ${L('dernière', 'last')} ${escA(day(x.last))} ${escA(time(x.last))}</div></div></div>`).join('');
        return `<div style="font-size:.74rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text-muted);margin:4px 0 6px;">${L('Appareils du prospect', 'Prospect devices')}</div>${rows}
            ${g.size > 1 ? `<div style="font-size:.78rem;color:var(--gold);margin-bottom:6px">${L('Plusieurs appareils : la démo a peut-être été montrée ou transférée à quelqu’un d’autre.', 'Several devices: the demo may have been shown or forwarded to someone else.')}</div>` : ''}`;
    };
    const row = (i) => {
        const who = demoId ? '' : `<b>${escA(i.demo?.name || '')}</b> · `;
        let icon, color, text, extra = '';
        if (i.type === 'send') {
            icon = i.channel === 'sms' ? 'sms' : 'mail'; color = i.ok ? 'var(--gold)' : '#fca5a5';
            text = `${who}${i.ok ? (i.what === 'site' ? L('Lien de la démo envoyé par', 'Demo link sent by') : L('Vidéo envoyée par', 'Video sent by')) : L('Échec de l’envoi par', 'Failed to send by')} ${i.channel === 'sms' ? 'SMS' : L('courriel', 'email')} ${L('à', 'to')} ${escA(i.to || '')}`;
            extra = i.ok ? (i.by ? escA(i.by) : '') : escA(i.error || '');
        } else if (i.kind === 'site') {
            icon = 'language'; color = '#93c5fd';
            text = `${who}${L('A visité le site démo', 'Visited the demo site')}${i.seconds ? ` · ${mmss(i.seconds)}` : ''}${i.depth ? ` · ${L('défilé', 'scrolled')} ${i.depth} %` : ''}`;
            extra = visitMeta(i);
        } else {
            icon = i.ended ? 'task_alt' : i.played ? 'play_circle' : 'visibility'; color = i.ended || i.pct >= 75 ? '#3ecf8e' : '#cbd5e1';
            text = `${who}${!i.played ? L('A ouvert la vidéo sans la lancer', 'Opened the video without playing it') : i.ended ? L('A regardé la vidéo jusqu’au bout', 'Watched the video to the end') : `${L('A regardé', 'Watched')} ${mmss(i.watched)}${i.duration ? ` ${L('sur', 'of')} ${mmss(i.duration)} · ${L('jusqu’à', 'up to')} ${i.pct} %` : ''}`}`;
            extra = visitMeta(i);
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
            nameDevices(data.items);
            let cur = '', html = demoId ? deviceSummary(data.items) : '';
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
        const C = await import('./demo_designs.js?v=9').then(m => m.catalog());
        // One design only: "Classique immersif"
        const H = C.heroOf('classic-immersive');
        names = [H ? L(H.fr, H.en) : 'Classique immersif'];
    } catch (_) { names = ['Classique immersif']; }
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
function openGenerateDialog(prefill = {}) {
    pendingLeadId = prefill.leadId || null;
    const ov = document.createElement('div');
    ov.className = 'crm-modal-overlay';
    ov.style.cssText = 'z-index:9999; background:rgba(0,0,0,.75); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;';
    ov.innerHTML = `
        <form class="card" style="width:min(560px,100%); padding:28px; display:flex; flex-direction:column; gap:14px; background:var(--bg-card); max-height:calc(100vh - 32px); overflow-y:auto;">
            <div style="display:flex; align-items:center; gap:10px;">
                <span class="material-icons" style="color:var(--gold);">auto_awesome</span>
                <h3 style="margin:0; font-size:1.15rem;">${L('Générer une démo avec l\'IA', 'Generate a demo with AI')}</h3>
            </div>
            <p class="text-muted text-sm" style="margin:0;">${L('L\'IA lit le site de l\'entreprise (textes, services, logo, photos, couleurs) et remplit la démo en français et en anglais. La démo est enregistrée dès qu\'elle est prête, puis vous la relisez.', 'The AI reads the business website (copy, services, logo, photos, colors) and fills the demo in French and English. The demo is saved as soon as it is ready, then you review it.')}</p>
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
    // Opened from a lead in Cold calling: its website / name / city
    if (prefill.url) form.url.value = prefill.url;
    if (prefill.name) form.name.value = prefill.name;
    if (prefill.city) form.city.value = prefill.city;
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
        const body = { url: form.url.value.trim(), name: form.name.value.trim(), city: form.city.value.trim(), notes: form.notes.value.trim(), images: refs.map(r => ({ data: r.data, kind: r.kind })), ...(pendingLeadId ? { leadId: pendingLeadId } : {}) };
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
            // The demo shows the website offered: Home, main service, About, Contact
            status.textContent = L('Création des pages du site…', 'Creating the site pages…');
            let pagesNote = '';
            if (isFuneralIndustry(data.demo)) {
                data.demo = applyFuneralTemplate(data.demo, { pages: true });
                pagesNote = L('Résidence funéraire : modèle funéraire appliqué (pages, avis de décès d’exemple, prix d’exemple à remplacer). Section Funérailles.', 'Funeral home: funeral model applied (pages, sample obituaries, sample prices to replace). Funeral home section.');
            } else try { data.demo.pages = (await demoAi('pages', { demo: data.demo, mode: 'all' })).pages; } catch (err) { pagesNote = L('Les pages n’ont pas pu être créées : section Pages › Pages de l’offre.', 'The pages could not be created: Pages section › Offer pages.'); }
            close();
            const { notes, ...demo } = data.demo;
            // A site that blocked our reading: say so, the content comes from the web and Google instead
            const blocked = data.source?.blocked ? L(`Le site n’a pas pu être lu (${data.source.blocked}) : contenu trouvé sur le Web et la fiche Google, à vérifier.`, `The website could not be read (${data.source.blocked}): content found on the web and the Google listing, to check.`) : '';
            window.openDemoModal({ ...demo, _notes: [blocked, pagesNote, notes].filter(Boolean).join(String.fromCharCode(10)), _generated: true });
            // Saved right away: a generated demo is never lost if the editor is closed without clicking "Create demo".
            // The editor stays open on the saved demo, to review it.
            await window.handleDemoSubmit({ preventDefault() { } });
            if (currentDemo.id) window.showToast?.(L('Démo générée et enregistrée : relisez-la.', 'Demo generated and saved: review it.'), 'success');
            else window.showToast?.(L('Démo générée mais pas enregistrée : cliquez sur « Créer la démo ».', 'Demo generated but not saved: click "Create demo".'), 'error');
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
    // "Create a demo" from a lead in Cold calling
    try {
        const p = JSON.parse(sessionStorage.getItem('demoGenPrefill') || 'null');
        sessionStorage.removeItem('demoGenPrefill');
        if (p && (p.leadId || p.name || p.url)) { openGenerateDialog(p); return; }
    } catch (_) { }
    // After a page refresh, reopen the quote that was open in the editor
    try {
        const { lastOpenQuote } = await import('./quote_editor.js?v=20261203p');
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
                <button class="btn btn-secondary" onclick="window.openDemoHistory()" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">history</span> ${L('Historique', 'History')}
                </button>
                <button class="btn btn-secondary" id="btn-demo-batch" title="${L('Importer une liste de leads (Excel / CSV) et créer une démo pour chacun', 'Import a list of leads (Excel / CSV) and build a demo for each')}" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">dynamic_feed</span> ${L('Lot de démos', 'Demo batch')}
                </button>
                <button class="btn btn-secondary" id="btn-create-funeral" title="${L('Nouvelle démo à partir du modèle maître « Résidence funéraire »', 'New demo from the "Funeral home" master template')}" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">local_florist</span> ${L('Modèle funéraire', 'Funeral template')}
                </button>
                <button class="btn btn-secondary" id="btn-create-plumber" title="${L('Nouvelle démo à partir du modèle maître « Plombier » (site + ERP)', 'New demo from the "Plumber" master template (site + ERP)')}" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">plumbing</span> ${L('Modèle plombier', 'Plumber template')}
                </button>
                <button class="btn btn-secondary" id="btn-create-demo" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">add</span> <span data-i18n="demos_new">${t('demos_new')}</span>
                </button>
                <button class="btn btn-primary" id="btn-generate-demo" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">auto_awesome</span> ${L('Générer avec l\'IA', 'Generate with AI')}
                </button>
            </div>
        </div>

        <div id="demos-stage-tabs" class="dm-tabs" role="tablist">
            <button type="button" class="dm-tab ${demosStageTab === 'ALL' ? 'active' : ''}" data-stage="ALL">
                <span>${L('Toutes', 'All')}</span>
                <span class="dm-tab-cnt" id="demo-tab-count-ALL">0</span>
            </button>
            ${DEMO_STAGES.map(st => `
                <button type="button" class="dm-tab ${demosStageTab === st.key ? 'active' : ''}" data-stage="${st.key}" style="--st-col:${st.color};--st-bg:${st.bg};--st-bd:${st.border};">
                    <span class="material-icons" style="font-size:15px;">${st.icon}</span>
                    <span>${L(st.fr, st.en)}</span>
                    <span class="dm-tab-cnt" id="demo-tab-count-${st.key}">0</span>
                </button>
            `).join('')}
        </div>

        <div class="dm-toolbar">
            <div class="dm-search-wrap">
                <input type="text" id="demos-search" class="form-input" value="${escA(demosSearchTerm)}" placeholder="${t('crm_search_placeholder')}" style="padding-left:38px;height:38px;">
                <span class="material-icons text-muted" style="position:absolute;left:11px;top:50%;transform:translateY(-50%);font-size:19px;">search</span>
            </div>
            <div class="dm-controls">
                <select id="demos-filter-industry" class="dm-sel" title="${L('Industrie', 'Industry')}"><option value="ALL">${L('Toutes industries', 'All industries')}</option></select>
                <select id="demos-filter-lang" class="dm-sel" title="${L('Langue', 'Language')}">
                    <option value="ALL">${L('Toutes langues', 'All languages')}</option>
                    <option value="fr" ${demosFilterLang === 'fr' ? 'selected' : ''}>FR</option>
                    <option value="en" ${demosFilterLang === 'en' ? 'selected' : ''}>EN</option>
                </select>
                <select id="demos-filter-lead" class="dm-sel" title="${L('Prospect lié', 'Linked prospect')}">
                    <option value="ALL">${L('Tous prospects', 'All prospects')}</option>
                    <option value="linked" ${demosFilterLead === 'linked' ? 'selected' : ''}>${L('Prospect lié', 'Linked')}</option>
                    <option value="unlinked" ${demosFilterLead === 'unlinked' ? 'selected' : ''}>${L('Non lié', 'Unlinked')}</option>
                </select>
                <select id="demos-filter-video" class="dm-sel" title="${L('Vidéo', 'Video')}">
                    <option value="ALL">${L('Toutes vidéos', 'All videos')}</option>
                    <option value="done" ${demosFilterVideo === 'done' ? 'selected' : ''}>${L('Vidéo prête', 'Video ready')}</option>
                    <option value="none" ${demosFilterVideo === 'none' ? 'selected' : ''}>${L('Sans vidéo', 'No video')}</option>
                </select>
                <select id="demos-filter-engage" class="dm-sel" title="${L('Engagement', 'Engagement')}">
                    <option value="ALL">${L('Tout engagement', 'All engagement')}</option>
                    <option value="cta" ${demosFilterEngage === 'cta' ? 'selected' : ''}>${L('Clic « Réserver »', '“Book” clicked')}</option>
                    <option value="quote" ${demosFilterEngage === 'quote' ? 'selected' : ''}>${L('Avec soumission', 'With quote')}</option>
                </select>
                <select id="demos-sort" class="dm-sel" title="${L('Trier par', 'Sort by')}">
                    <option value="newest" ${demosSortBy === 'newest' ? 'selected' : ''}>${L('Tri : Plus récentes', 'Sort: Newest')}</option>
                    <option value="oldest" ${demosSortBy === 'oldest' ? 'selected' : ''}>${L('Tri : Plus anciennes', 'Sort: Oldest')}</option>
                    <option value="last_activity" ${demosSortBy === 'last_activity' ? 'selected' : ''}>${L('Tri : Dernière activité', 'Sort: Last activity')}</option>
                    <option value="most_viewed" ${demosSortBy === 'most_viewed' ? 'selected' : ''}>${L('Tri : Plus visionnées', 'Sort: Most viewed')}</option>
                    <option value="followup_first" ${demosSortBy === 'followup_first' ? 'selected' : ''}>${L('Tri : Priorité relance', 'Sort: Follow-up priority')}</option>
                    <option value="name_asc" ${demosSortBy === 'name_asc' ? 'selected' : ''}>${L('Tri : Nom (A → Z)', 'Sort: Name (A → Z)')}</option>
                </select>
                <div class="dm-view-toggle" role="group" aria-label="${L('Mode d\'affichage', 'View mode')}">
                    <button type="button" class="dm-vt ${demosViewMode === 'grid' ? 'active' : ''}" data-view="grid" title="${L('Vue Grille', 'Grid view')}"><span class="material-icons">grid_view</span></button>
                    <button type="button" class="dm-vt ${demosViewMode === 'list' ? 'active' : ''}" data-view="list" title="${L('Vue Liste', 'List view')}"><span class="material-icons">view_list</span></button>
                </div>
            </div>
        </div>

        <style>
            .dm-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:center}
            .dm-tab{display:inline-flex;align-items:center;gap:6px;padding:7px 13px;border-radius:999px;border:1px solid rgba(255,255,255,.1);background:#14171D;color:#CBD5E1;font-size:.8rem;font-weight:600;cursor:pointer;transition:all .15s}
            .dm-tab:hover{border-color:rgba(223,165,58,.45);color:#fff}
            .dm-tab.active{background:var(--st-bg,rgba(223,165,58,.16));border-color:var(--st-bd,rgba(223,165,58,.55));color:var(--st-col,var(--gold))}
            .dm-tab-cnt{font-size:.72rem;font-weight:700;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.08);color:inherit}
            .dm-toolbar{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:16px}
            .dm-search-wrap{position:relative;flex:1 1 240px;min-width:200px}
            .dm-controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
            .dm-sel{height:38px;padding:0 10px;border-radius:8px;border:1px solid rgba(255,255,255,.1);background:#14171D;color:#E2E8F0;font-size:.79rem;font-weight:500;cursor:pointer}
            .dm-sel:focus{outline:none;border-color:var(--gold)}
            .dm-view-toggle{display:inline-flex;background:#14171D;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:3px;gap:2px}
            .dm-vt{width:32px;height:30px;border:0;border-radius:6px;background:transparent;color:#94A3B8;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
            .dm-vt.active{background:rgba(223,165,58,.18);color:var(--gold)}
            .dm-vt .material-icons{font-size:18px}
            .dm-stage-sel{height:24px;padding:0 7px;border-radius:999px;font-size:.72rem;font-weight:700;cursor:pointer;border:1px solid var(--st-bd);background:var(--st-bg);color:var(--st-col)}
            .dm-stage-sel option{background:#12151C;color:#E2E8F0}
            #demos-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}
            #demos-grid.is-list{display:flex;flex-direction:column;gap:8px}
            .dl-head{display:grid;grid-template-columns:minmax(240px,2.1fr) minmax(180px,1.4fr) 90px 278px;gap:14px;padding:8px 14px;font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#64748B;border-bottom:1px solid rgba(255,255,255,.07);align-items:center}
            .dl-row{display:grid;grid-template-columns:minmax(240px,2.1fr) minmax(180px,1.4fr) 90px 278px;gap:14px;align-items:center;padding:10px 14px;border-radius:12px;background:#13171F;border:1px solid rgba(255,255,255,.07);cursor:pointer;transition:border-color .15s,background .15s}
            .dl-row:hover{border-color:rgba(223,165,58,.42);background:#171C26}
            .dl-main{display:flex;align-items:center;gap:11px;min-width:0}
            .dl-thumb{width:54px;height:38px;border-radius:8px;background-size:cover;background-position:center;flex-shrink:0;border:1px solid rgba(255,255,255,.1)}
            .dl-title{font-weight:700;font-size:.88rem;color:#F8FAFC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            .dl-sub{font-size:.74rem;color:#94A3B8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
            .dl-acts{display:flex;align-items:center;gap:4px;justify-content:flex-end;flex-wrap:nowrap}
            .dl-acts .icon-btn{width:30px;height:30px;padding:0;display:inline-flex;align-items:center;justify-content:center}
            .dl-acts .icon-btn .material-icons{font-size:17px}
            .dm-pag{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px;padding:10px 14px;border-radius:12px;background:#13171F;border:1px solid rgba(255,255,255,.07);font-size:.8rem;color:#94A3B8}
            .dm-pag-btns{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
            .dm-pbtn{min-width:32px;height:32px;padding:0 9px;border-radius:8px;border:1px solid rgba(255,255,255,.1);background:#0F1218;color:#CBD5E1;font-size:.78rem;font-weight:600;cursor:pointer}
            .dm-pbtn.active{background:var(--gold);color:#0A0C10;border-color:var(--gold)}
            .dm-pbtn:disabled{opacity:.35;cursor:not-allowed}
            @media(max-width:1180px){.dl-head{display:none}.dl-row{grid-template-columns:1fr;gap:8px}.dl-acts{justify-content:flex-start;flex-wrap:wrap}}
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
        <div id="demos-pagination"></div>
    `;

    document.getElementById('btn-create-demo').addEventListener('click', () => openDemoModal());
    document.getElementById('btn-demo-batch')?.addEventListener('click', () => openDemoBatch({
        L, token, publicSite: PUBLIC_SITE, reload: () => loadDemos(),
        apiRoot: /(solutionsquasar\.ca|quasar-erp-b26d5\.web\.app)$/.test(location.hostname) ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : API_BASE,
        openDemo: async (id) => { await loadDemos(); window.editDemoRecord(id); }
    }));
    document.getElementById('btn-create-funeral')?.addEventListener('click', () => openDemoModal(applyFuneralTemplate({ lang2: 'fr' }, { pages: true })));
    document.getElementById('btn-create-plumber')?.addEventListener('click', async () => {
        const { applyPlumberTemplate } = await import('/demo/verticals/plumber-preset.js?v=1');
        openDemoModal(applyPlumberTemplate({ lang: 'fr', lang2: 'fr' }, { pages: true }));
    });
    document.getElementById('btn-generate-demo').addEventListener('click', () => openGenerateDialog());
    document.getElementById('demos-search').addEventListener('input', (e) => {
        demosSearchTerm = e.target.value || '';
        demosPage = 1;
        renderDemosGrid();
    });

    container.querySelectorAll('#demos-stage-tabs .dm-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            demosStageTab = btn.dataset.stage || 'ALL';
            demosPage = 1;
            container.querySelectorAll('#demos-stage-tabs .dm-tab').forEach(b => b.classList.toggle('active', b.dataset.stage === demosStageTab));
            renderDemosGrid();
        });
    });

    const bindSel = (id, setter) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', (e) => { setter(e.target.value); demosPage = 1; renderDemosGrid(); });
    };
    bindSel('demos-filter-industry', v => { demosFilterIndustry = v; localStorage.setItem('quasar_demos_industry', v); });
    bindSel('demos-filter-lang', v => { demosFilterLang = v; });
    bindSel('demos-filter-lead', v => { demosFilterLead = v; });
    bindSel('demos-filter-video', v => { demosFilterVideo = v; });
    bindSel('demos-filter-engage', v => { demosFilterEngage = v; });
    bindSel('demos-sort', v => { demosSortBy = v; localStorage.setItem('quasar_demos_sort', v); });

    container.querySelectorAll('.dm-vt').forEach(btn => {
        btn.addEventListener('click', () => {
            demosViewMode = btn.dataset.view || 'grid';
            localStorage.setItem('quasar_demos_view_mode', demosViewMode);
            container.querySelectorAll('.dm-vt').forEach(b => b.classList.toggle('active', b.dataset.view === demosViewMode));
            renderDemosGrid();
        });
    });
}

let demosStageTab = 'ALL';
let demosViewMode = localStorage.getItem('quasar_demos_view_mode') || 'grid';
let demosSearchTerm = '';
let demosFilterLang = 'ALL';
// Industry filter (same families as ERP › Leads, services/industryService.js); a funeral demo is "funeral" by its vertical
let demosFilterIndustry = localStorage.getItem('quasar_demos_industry') || 'ALL';
const demoIndustryOf = (d) => (d.vertical === 'funeral' ? industryOf({ category: 'funeral' }) : industryOf({ category: d.industry, business_name: d.clinicName }));
function fillDemoIndustryFilter() {
    const sel = document.getElementById('demos-filter-industry');
    if (!sel) return;
    const list = industriesIn(demosList.map(d => (d.vertical === 'funeral' ? { category: 'funeral' } : { category: d.industry, business_name: d.clinicName })));
    const html = `<option value="ALL">${L('Toutes industries', 'All industries')} (${demosList.length})</option>` + list.map(i => `<option value="${escA(i.key)}">${escA(i.label)} (${i.count})</option>`).join('');
    if (sel.dataset.sig !== html) { sel.innerHTML = html; sel.dataset.sig = html; }
    sel.value = list.some(i => i.key === demosFilterIndustry) ? demosFilterIndustry : 'ALL';
    sel.style.borderColor = sel.value === 'ALL' ? '' : 'rgba(223,165,58,.6)';
    sel.style.color = sel.value === 'ALL' ? '' : 'var(--gold)';
}
let demosFilterLead = 'ALL';
let demosFilterVideo = 'ALL';
let demosFilterEngage = 'ALL';
let demosSortBy = localStorage.getItem('quasar_demos_sort') || 'newest';
let demosPage = 1;
let demosPageSize = Number(localStorage.getItem('quasar_demos_page_size')) || 12;

window.openAssignSellerFromDemo = async (demoId) => {
    const demo = demosList.find(d => d.id === demoId);
    if (!demo) return;
    const linked = demo.leadId ? leadInfo[demo.leadId] : null;
    const phone = linked?.phone || demo.phone || '';
    const dUrl = demo.slug ? `${PUBLIC_SITE}/d/${demo.slug}` : `${PUBLIC_SITE}/demo/index.html?id=${demo.id}`;
    const erpLink = demo.leadId ? `${PUBLIC_SITE}/erp/#seller?lead=${encodeURIComponent(demo.leadId)}` : `${PUBLIC_SITE}/erp/#seller`;
    const defaultSms = [
        `Quasar - Nouveau prospect a appeler: ${demo.clinicName || 'Prospect'}`,
        phone ? `Tel: ${phone}` : null,
        `Demo: ${dUrl}`,
        `Script: "Salut, je vous ai envoye une demo web, l'avez-vous recue ?"`,
        `Fiche ERP: ${erpLink}`
    ].filter(Boolean).join('\n');

    const bg = document.createElement('div');
    bg.className = 'modal-overlay';
    bg.style.cssText = 'position:fixed;inset:0;background:rgba(5,7,11,.8);backdrop-filter:blur(6px);z-index:2400;display:flex;align-items:center;justify-content:center;padding:14px;';
    bg.innerHTML = `<div class="card" style="width:520px;max-width:96vw;background:#13171F;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div>
                <h3 style="margin:0;font-size:1.05rem;color:var(--gold);">${L('Attribuer la démo à un vendeur', 'Assign demo to a seller')}</h3>
                <div class="text-xs text-muted">${escA(demo.clinicName || '')}${demo.leadId ? '' : ' · (créera et liera le prospect automatiquement)'}</div>
            </div>
            <button type="button" class="icon-btn" data-close><span class="material-icons">close</span></button>
        </div>
        <div class="form-group">
            <label class="form-label">${L('Vendeur', 'Seller')}</label>
            <select id="dm-assign-seller-sel" class="form-input" style="background:#0C0F15;color:#fff;"><option value="">Chargement…</option></select>
        </div>
        <div class="form-group" style="margin-top:10px;">
            <label style="display:flex;align-items:center;gap:8px;font-size:.82rem;color:#E2E8F0;cursor:pointer;">
                <input type="checkbox" id="dm-assign-seller-sms" checked>
                <span>${L('Envoyer le SMS récapitulatif sur son cellulaire', 'Send summary SMS to their cell phone')}</span>
            </label>
        </div>
        <div class="form-group" style="margin-top:8px;">
            <label class="form-label">${L('Texte du SMS', 'SMS text')}</label>
            <textarea id="dm-assign-seller-msg" class="form-input" rows="5" style="font-size:.8rem;background:#0C0F15;color:#E2E8F0;">${escA(defaultSms)}</textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
            <button type="button" class="btn btn-secondary" data-close>${L('Annuler', 'Cancel')}</button>
            <button type="button" class="btn btn-primary" id="dm-assign-seller-go">${L('Attribuer & Envoyer SMS', 'Assign & Send SMS')}</button>
        </div>
    </div>`;

    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    document.body.appendChild(bg);

    const sel = bg.querySelector('#dm-assign-seller-sel');
    const goBtn = bg.querySelector('#dm-assign-seller-go');
    try {
        const tok = await token();
        const r = await fetch(`${API_BASE}/api/seller/admin/sellers`, { headers: { Authorization: `Bearer ${tok}` } });
        const d = await r.json();
        const sellers = (d.sellers || []).filter(s => s.sellerActive !== false);
        if (!sellers.length) {
            sel.innerHTML = `<option value="">Aucun membre trouvé dans Équipe (#team)</option>`;
            goBtn.disabled = true;
        } else {
            sel.innerHTML = sellers.map(s => `<option value="${escA(s.id)}">${escA(s.name)} · ${escA(s.role || 'Vendeur')} (${escA(s.phone || 'Sans cell')})</option>`).join('');
        }
    } catch (e) {
        sel.innerHTML = `<option value="">Erreur : ${escA(e.message)}</option>`;
        goBtn.disabled = true;
    }

    goBtn.onclick = async () => {
        const sellerId = sel.value;
        if (!sellerId) return;
        goBtn.disabled = true;
        goBtn.textContent = L('Envoi en cours…', 'Sending…');
        try {
            const tok = await token();
            const sendSms = bg.querySelector('#dm-assign-seller-sms').checked;
            const customSmsText = bg.querySelector('#dm-assign-seller-msg').value.trim();
            const r = await fetch(`${API_BASE}/api/seller/admin/assign`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
                body: JSON.stringify({ demoId: demo.id, ...(demo.leadId ? { leadId: demo.leadId } : {}), sellerId, sendSms, customSmsText })
            });
            const res = await r.json();
            if (!res.success) throw new Error(res.error || 'Échec attribution');
            if (res.leadId && !demo.leadId) { demo.leadId = res.leadId; invalidateDemosIndexCache(); }
            bg.remove();
            if (window.showToast) window.showToast(res.smsSent ? `✓ Démo attribuée à ${res.assignedSellerName} + SMS envoyé !` : `✓ Démo attribuée à ${res.assignedSellerName}${res.smsError ? ` (${res.smsError})` : ''}`, 'success');
        } catch (err) {
            if (window.showToast) window.showToast(`Erreur : ${err.message}`, 'error');
            goBtn.disabled = false;
            goBtn.textContent = L('Attribuer & Envoyer SMS', 'Assign & Send SMS');
        }
    };
};

window.setDemoStageOverride = async (demoId, val) => {
    const demo = demosList.find(d => d.id === demoId);
    if (!demo) return;
    const override = val === 'AUTO' ? null : val;
    try {
        await saveDemoStageOverride(demoId, override);
        demo.stageOverride = override;
        renderDemosGrid();
        if (window.showToast) window.showToast(override ? L('Statut de la démo mis à jour', 'Demo stage updated') : L('Statut remis en mode automatique', 'Stage reset to automatic'), 'success');
    } catch (e) {
        if (window.showToast) window.showToast(e.message, 'error');
    }
};

function renderStageSelect(demo, stageKey) {
    const meta = getDemoStageMeta(stageKey);
    const curVal = demo.stageOverride || 'AUTO';
    return `<select class="dm-stage-sel" style="--st-col:${meta.color};--st-bg:${meta.bg};--st-bd:${meta.border};" onclick="event.stopPropagation()" onchange="event.stopPropagation(); window.setDemoStageOverride('${demo.id}', this.value)" title="${L('Statut (Auto ou manuel)', 'Stage (Auto or manual)')}">
        <option value="AUTO" ${curVal === 'AUTO' ? 'selected' : ''}>${L('Auto', 'Auto')} · ${L(meta.fr, meta.en)}</option>
        ${DEMO_STAGES.map(st => `<option value="${st.key}" ${curVal === st.key ? 'selected' : ''}>${L(st.fr, st.en)}</option>`).join('')}
    </select>`;
}

function getFilteredAndSortedDemos() {
    const term = demosSearchTerm.toLowerCase().trim();
    const stageCounts = { ALL: 0, draft: 0, ready: 0, sent: 0, viewed: 0, followup: 0 };

    const baseFiltered = demosList.filter(demo => {
        const dq = (demoQuotes[demo.id] || [])[0];
        const vDone = demo.video?.status === 'done' && Boolean(demo.video?.url);
        const tr = demo.tracking || {};

        if (demosFilterIndustry !== 'ALL' && demoIndustryOf(demo).key !== demosFilterIndustry) return false;
        if (demosFilterLang !== 'ALL' && (demo.lang || 'en') !== demosFilterLang) return false;
        if (demosFilterLead === 'linked' && !demo.leadId) return false;
        if (demosFilterLead === 'unlinked' && demo.leadId) return false;
        if (demosFilterVideo === 'done' && !vDone) return false;
        if (demosFilterVideo === 'none' && vDone) return false;
        if (demosFilterEngage === 'cta' && !tr.cta) return false;
        if (demosFilterEngage === 'quote' && !dq) return false;

        if (term) {
            const linkedName = demo.leadId ? (leadInfo[demo.leadId]?.business_name || '') : '';
            const svcs = (demo.services || []).map(x => `${x.title || ''} ${x.title_fr || ''}`).join(' ');
            const hay = `${demo.clinicName || ''} ${demo.address || ''} ${demo.email || ''} ${demo.slug || ''} ${linkedName} ${svcs}`.toLowerCase();
            if (!hay.includes(term)) return false;
        }
        return true;
    });

    baseFiltered.forEach(demo => {
        const dq = (demoQuotes[demo.id] || [])[0];
        const st = computeDemoStage(demo, dq);
        demo._computedStage = st;
        stageCounts.ALL++;
        if (stageCounts[st] !== undefined) stageCounts[st]++;
    });

    Object.entries(stageCounts).forEach(([k, v]) => {
        const el = document.getElementById(`demo-tab-count-${k}`);
        if (el) el.textContent = v;
    });

    const list = demosStageTab === 'ALL'
        ? [...baseFiltered]
        : baseFiltered.filter(d => d._computedStage === demosStageTab);

    list.sort((a, b) => {
        if (demosSortBy === 'oldest') return toMs(a.createdAt) - toMs(b.createdAt);
        if (demosSortBy === 'last_activity') return getDemoLastActivityMs(b) - getDemoLastActivityMs(a);
        if (demosSortBy === 'most_viewed') return getDemoViewsTotal(b) - getDemoViewsTotal(a);
        if (demosSortBy === 'followup_first') {
            const pa = getDemoStageMeta(a._computedStage).priority;
            const pb = getDemoStageMeta(b._computedStage).priority;
            return pa !== pb ? pa - pb : getDemoLastActivityMs(b) - getDemoLastActivityMs(a);
        }
        if (demosSortBy === 'name_asc') return String(a.clinicName || '').localeCompare(String(b.clinicName || ''), 'fr');
        return toMs(b.createdAt) - toMs(a.createdAt);
    });

    return list;
}

function renderDemosPagination(total) {
    const host = document.getElementById('demos-pagination');
    if (!host) return;
    if (total === 0) { host.innerHTML = ''; return; }
    const totalPages = Math.max(1, Math.ceil(total / demosPageSize));
    if (demosPage > totalPages) demosPage = totalPages;
    const start = (demosPage - 1) * demosPageSize + 1;
    const end = Math.min(total, demosPage * demosPageSize);

    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
        if (p === 1 || p === totalPages || Math.abs(p - demosPage) <= 1) pages.push(p);
        else if (pages[pages.length - 1] !== '…') pages.push('…');
    }

    host.innerHTML = `<div class="dm-pag">
        <div>${L(`Affichage ${start}–${end} sur ${total} démo${total > 1 ? 's' : ''}`, `Showing ${start}–${end} of ${total} demo${total > 1 ? 's' : ''}`)}</div>
        <div class="dm-pag-btns">
            <select class="dm-sel" id="demos-page-size" style="height:32px;font-size:.76rem;">
                ${[12, 24, 50].map(n => `<option value="${n}" ${demosPageSize === n ? 'selected' : ''}>${n} / ${L('page', 'page')}</option>`).join('')}
            </select>
            <button type="button" class="dm-pbtn" id="demos-prev" ${demosPage <= 1 ? 'disabled' : ''}>‹</button>
            ${pages.map(p => p === '…'
                ? `<span style="padding:0 4px;">…</span>`
                : `<button type="button" class="dm-pbtn ${p === demosPage ? 'active' : ''}" data-dpage="${p}">${p}</button>`).join('')}
            <button type="button" class="dm-pbtn" id="demos-next" ${demosPage >= totalPages ? 'disabled' : ''}>›</button>
        </div>
    </div>`;

    host.querySelector('#demos-page-size')?.addEventListener('change', (e) => {
        demosPageSize = Number(e.target.value) || 12;
        localStorage.setItem('quasar_demos_page_size', String(demosPageSize));
        demosPage = 1;
        renderDemosGrid();
    });
    host.querySelector('#demos-prev')?.addEventListener('click', () => { if (demosPage > 1) { demosPage--; renderDemosGrid(); } });
    host.querySelector('#demos-next')?.addEventListener('click', () => { if (demosPage < totalPages) { demosPage++; renderDemosGrid(); } });
    host.querySelectorAll('[data-dpage]').forEach(b => b.addEventListener('click', () => { demosPage = Number(b.dataset.dpage); renderDemosGrid(); }));
}

function handleDemoSearch(e) {
    demosSearchTerm = e.target.value || '';
    demosPage = 1;
    renderDemosGrid();
}

async function renderDemosGrid() {
    fillDemoIndustryFilter();
    const grid = document.getElementById('demos-grid');
    if (!grid) return;

    const filtered = getFilteredAndSortedDemos();
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / demosPageSize));
    if (demosPage > totalPages) demosPage = totalPages;
    const paged = filtered.slice((demosPage - 1) * demosPageSize, demosPage * demosPageSize);

    grid.classList.toggle('is-list', demosViewMode === 'list');
    renderDemosPagination(total);

    if (total === 0) {
        grid.innerHTML = `
            <div style="grid-column: 1/-1; opacity: 0.7; border-color: var(--border);" class="p-5 text-center bg-darker rounded border border-dashed">
                <span class="material-icons text-muted" style="font-size: 3.2rem; margin-bottom: 0.6rem;">web_asset</span>
                <div class="text-h text-muted">${demosList.length === 0 ? t('demos_no_items') : L('Aucune démo dans cette vue', 'No demos match these filters')}</div>
            </div>`;
        return;
    }

    const fmtDate = (ms) => ms ? new Date(ms).toLocaleDateString(L('fr-CA', 'en-CA'), { day: 'numeric', month: 'short' }) : '—';

    grid.innerHTML = '';

    // LIST VIEW MODE
    if (demosViewMode === 'list') {
        const header = document.createElement('div');
        header.className = 'dl-head';
        header.innerHTML = `
            <span>${L('Démo', 'Demo')}</span>
            <span>${L('Tracking', 'Tracking')}</span>
            <span>${L('Activité', 'Activity')}</span>
            <span style="text-align:right;">${L('Actions', 'Actions')}</span>
        `;
        grid.appendChild(header);

        paged.forEach(demo => {
            const row = document.createElement('div');
            row.className = 'dl-row';
            const hero = /^https?:/.test(demo.heroImage || '') ? demo.heroImage : ((demo.gallery || []).find(u => /^https?:/.test(u)) || '');
            const primary = /^#[0-9a-f]{3,8}$/i.test(demo.primaryColor || '') ? demo.primaryColor : '#DFA53A';
            const secondary = /^#[0-9a-f]{3,8}$/i.test(demo.secondaryColor || '') ? demo.secondaryColor : '#1f2937';
            const v = demo.video || {};
            const vBusy = ['queued', 'running'].includes(v.status), vDone = v.status === 'done' && v.url;
            const dq = (demoQuotes[demo.id] || [])[0];
            const qs = dq ? quoteStage(dq) : null;
            const tr = demo.tracking || {};
            const actMs = getDemoLastActivityMs(demo);
            const totalViews = getDemoViewsTotal(demo);

            const trackChips = [
                totalViews > 0
                    ? `<span class="dc-chip ok" onclick="event.stopPropagation(); window.openDemoHistory('${demo.id}')" style="cursor:pointer"><span class="material-icons">visibility</span>${totalViews}×${tr.bestPct ? ` · ${tr.bestPct}%` : ''}</span>`
                    : (tr.sends ? `<span class="dc-chip muted" onclick="event.stopPropagation(); window.openDemoHistory('${demo.id}')" style="cursor:pointer"><span class="material-icons">send</span>${L('Envoyée', 'Sent')} ${tr.sends}×</span>`
                    : (vDone ? `<span class="dc-chip muted"><span class="material-icons">movie</span>${L('Vidéo prête', 'Video ready')}</span>` : '')),
                demo.booking?.appointmentTime
                    ? `<span class="dc-chip gold"><span class="material-icons">event_available</span>RDV</span>`
                    : (tr.cta ? `<span class="dc-chip gold" onclick="event.stopPropagation(); window.openDemoHistory('${demo.id}')" style="cursor:pointer"><span class="material-icons">touch_app</span>Book</span>` : ''),
                dq && `<span class="dc-chip ${qs[2] === 'bad' ? 'bad' : qs[2] || 'muted'}"><span class="material-icons">${qs[0]}</span>${escA(qs[1])}</span>`
            ].filter(Boolean).join('');

            row.innerHTML = `
                <div class="dl-main">
                    <div class="dl-thumb" style="${hero ? `background-image:url('${escA(hero)}')` : `background:linear-gradient(135deg,${secondary},${primary})`}"></div>
                    <div style="min-width:0;flex:1;">
                        <div class="dl-title">${escA(demo.clinicName || '')} <span style="font-size:.66rem;font-weight:700;color:#94A3B8;border:1px solid rgba(255,255,255,.12);border-radius:5px;padding:0 4px;margin-left:4px;">${escA((demo.lang || 'en').toUpperCase())}</span></div>
                        <div class="dl-sub">${escA(demo.email || demo.address || demoUrl(demo).replace(/^https?:\/\//, ''))}</div>
                    </div>
                </div>
                <div class="dc-chips" style="flex-wrap:nowrap;overflow:hidden;">${trackChips || `<span class="text-xs text-muted" style="opacity:.5;">—</span>`}</div>
                <div style="font-size:.76rem;color:#94A3B8;white-space:nowrap;">${fmtDate(actMs)}</div>
                <div class="dl-acts" onclick="event.stopPropagation()">
                    <a href="${demoUrl(demo)}" target="_blank" class="icon-btn" title="${t('demos_view')}"><span class="material-icons">visibility</span></a>
                    <button class="icon-btn ${vDone ? 'dc-ok' : vBusy ? 'dc-busy' : ''}" onclick="window.openDemoVideo('${demo.id}')" title="${L('Vidéo', 'Video')}"><span class="material-icons">${vBusy ? 'hourglass_top' : 'movie'}</span></button>
                    ${vDone ? `<button class="icon-btn" onclick="window.openSendVideo('${demo.id}')" title="${L('Envoyer la vidéo', 'Send video')}"><span class="material-icons">send</span></button>` : ''}
                    <button class="icon-btn" onclick="window.openSendDemo('${demo.id}', 'site')" title="${L('Envoyer le lien de la démo', 'Send the demo link')}"><span class="material-icons">forward_to_inbox</span></button>
                    <button class="icon-btn ${dq ? 'dc-q' : ''}" onclick="window.quoteFromDemo('${demo.id}')" title="${L('Soumission', 'Quote')}"><span class="material-icons">request_quote</span></button>
                    <button class="icon-btn" onclick="window.chatFromDemo('${demo.id}')" title="${L('Discuter avec le prospect', 'Chat with prospect')}"><span class="material-icons">forum</span></button>
                    <button class="icon-btn" style="color:#C4B5FD;" onclick="window.openAssignSellerFromDemo('${demo.id}')" title="${L('Attribuer à un vendeur + SMS', 'Assign to seller + SMS')}"><span class="material-icons">support_agent</span></button>
                    <button class="icon-btn" onclick="editDemoRecord('${demo.id}')" title="${t('demos_edit')}"><span class="material-icons">settings</span></button>
                    <button class="icon-btn text-danger" onclick="deleteDemoRecord('${demo.id}')" title="${t('btn_delete')}"><span class="material-icons">delete_outline</span></button>
                </div>
            `;
            row.onclick = () => openDemoModal(demo);
            grid.appendChild(row);
        });
        return;
    }

    // GRID VIEW MODE
    paged.forEach(demo => {
        const card = document.createElement('div');
        card.className = 'card demo-card clickable dc';
        const fr = demo.lang === 'fr';
        const pk = (k) => (fr ? (demo[`${k}_fr`] || demo[k]) : (demo[k] || demo[`${k}_fr`])) || '';
        const hero = /^https?:/.test(demo.heroImage || '') ? demo.heroImage : ((demo.gallery || []).find(u => /^https?:/.test(u)) || '');
        const primary = /^#[0-9a-f]{3,8}$/i.test(demo.primaryColor || '') ? demo.primaryColor : '#DFA53A';
        const secondary = /^#[0-9a-f]{3,8}$/i.test(demo.secondaryColor || '') ? demo.secondaryColor : '#1f2937';
        const serif = ['fraunces', 'instrument', 'newsreader'].includes(demo.headingFont);
        const v = demo.video || {};
        const vBusy = ['queued', 'running'].includes(v.status), vDone = v.status === 'done' && v.url;
        const dur = (n) => `${Math.floor((n || 0) / 60)}:${String((n || 0) % 60).padStart(2, '0')}`;
        const dq = (demoQuotes[demo.id] || [])[0];
        const qs = dq ? quoteStage(dq) : null;
        const tr = demo.tracking || {};
        const stageKey = demo._computedStage || computeDemoStage(demo, dq);
        const chips = [
            renderStageSelect(demo, stageKey),
            leadChip(demo, leadInfo),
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
                    <button class="icon-btn" onclick="event.stopPropagation(); window.openSendDemo('${demo.id}', 'site')" title="${L('Envoyer le lien de la démo (courriel ou SMS, lien suivi)', 'Send the demo link (email or SMS, tracked link)')}"><span class="material-icons">forward_to_inbox</span></button>
                    <button class="btn btn-secondary btn-sm ${dq ? 'dc-q' : ''}" onclick="event.stopPropagation(); window.quoteFromDemo('${demo.id}')" title="${dq ? L(`Ouvrir la soumission ${escA(dq.number || '')}`, `Open quote ${escA(dq.number || '')}`) : L('Soumission préremplie depuis la démo, rédigée par l\'assistant IA', 'Quote prefilled from the demo, drafted by the AI assistant')}"><span class="material-icons">request_quote</span>${L('Soumission', 'Quote')}</button>
                    <button class="icon-btn" onclick="event.stopPropagation(); window.chatFromDemo('${demo.id}')" title="${L('Discuter avec le prospect', 'Chat with the prospect')}"><span class="material-icons">forum</span></button>
                    <button class="icon-btn" style="color:#C4B5FD;" onclick="event.stopPropagation(); window.openAssignSellerFromDemo('${demo.id}')" title="${L('Attribuer à un vendeur + SMS', 'Assign to seller + SMS')}"><span class="material-icons">support_agent</span></button>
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

let demosRealtimeUnsub = null;

async function loadDemos() {
    const grid = document.getElementById('demos-grid');
    try {
        const quotesReady = loadDemoQuotes();
        const q = query(collection(db, 'demos'), orderBy("createdAt", "desc"));
        if (demosRealtimeUnsub) {
            try { demosRealtimeUnsub(); } catch (_) {}
            demosRealtimeUnsub = null;
        }

        let firstLoad = true;
        await new Promise((resolve, reject) => {
            demosRealtimeUnsub = onSnapshot(q, async (snap) => {
                demosList = [];
                snap.forEach(doc => {
                    demosList.push({ id: doc.id, ...doc.data() });
                });
                invalidateDemosIndexCache();
                renderDemosGrid();

                if (firstLoad) {
                    firstLoad = false;
                    try {
                        const [, info] = await Promise.all([quotesReady, loadLeadInfo(demosList).catch(() => ({}))]);
                        leadInfo = info;
                        renderDemosGrid();
                        const hashQ = (window.location.hash.split('?')[1] || '');
                        const openId = new URLSearchParams(hashQ).get('id');
                        if (openId) {
                            const target = demosList.find(d => d.id === openId);
                            if (target) {
                                history.replaceState(null, '', '#demos');
                                openDemoModal(target);
                            }
                        }
                    } catch (_) {}
                    resolve();
                } else {
                    // Refresh linked lead info silently on live updates
                    loadLeadInfo(demosList).then(info => { leadInfo = info; renderDemosGrid(); }).catch(() => {});
                }
            }, (error) => {
                console.error("Error listening to demos:", error);
                if (firstLoad) {
                    firstLoad = false;
                    if (grid) grid.innerHTML = `<div class="p-4 text-danger text-center w-100">Error loading demos: ${error.message}</div>`;
                    reject(error);
                }
            });
        });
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
.dm-body{flex:1;min-height:0;display:grid;grid-template-columns:210px minmax(0,1fr) var(--dm-w,430px)}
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
.dm-fonts{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.dm-font{display:flex;flex-direction:column;gap:3px;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--bg-dark);cursor:pointer;min-width:0}
.dm-font:hover{border-color:rgba(255,255,255,.25)}
.dm-font.on{border-color:var(--gold);box-shadow:0 0 0 1px var(--gold) inset}
.dm-font input{position:absolute;opacity:0;pointer-events:none}
.dm-font b{font-size:1.15rem;line-height:1.2;color:var(--text-main,#fff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-font span{font-size:.78rem;color:var(--text-muted)}
.dm-font small{font-size:.7rem;color:var(--text-muted);opacity:.8}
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
#dm-gallery.dm-drop{outline:2px dashed var(--primary,#f5b335);outline-offset:4px;background:rgba(245,179,53,.06)}
.dm-gal-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px}
.dm-gal-status{font-size:.82rem;color:var(--text-muted);white-space:pre-line}
.dm-gal-status.err{color:#f87171}
.dm-gal .dm-row.up .dm-big{opacity:.6}
.dm-gal .dm-row.up .dm-big .material-icons{display:block!important;animation:spin 1s linear infinite}
.dm-toggle-wrap{display:flex;align-items:center;justify-content:space-between;background:rgba(255,255,255,.03);border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin-bottom:14px}
.dm-toggle-label{display:flex;flex-direction:column;gap:2px}
.dm-toggle-title{font-weight:600;font-size:.9rem;color:var(--text-main)}
.dm-toggle-desc{font-size:.78rem;color:var(--text-muted)}
.dm-preview-badge{display:inline-flex;align-items:center;gap:8px;background:linear-gradient(135deg,rgba(223,165,58,.15),rgba(240,196,104,.25));border:1px solid rgba(223,165,58,.4);padding:8px 14px;border-radius:999px;font-size:.85rem;color:#F0C468;font-weight:700}
.dm-benefit-card{background:rgba(255,255,255,.02);border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;display:flex;gap:12px;align-items:flex-start}
.dm-benefit-card .material-icons{color:var(--gold);font-size:20px;padding:6px;background:rgba(223,165,58,.1);border-radius:8px;flex-shrink:0}
.dm-aside{border-left:1px solid var(--border);background:var(--bg-card);padding:20px;overflow-y:auto;display:flex;flex-direction:column;gap:14px}
.dm-aside-h{display:flex;align-items:center;justify-content:space-between;font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}
.dm-tog{display:flex;background:rgba(255,255,255,.05);border-radius:8px;padding:2px}
.dm-tog button{border:0;background:none;color:var(--text-muted);font-size:.72rem;font-weight:700;padding:4px 10px;border-radius:6px;cursor:pointer}
.dm-tog button.on{background:var(--gold);color:#000}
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
 .dm-fonts{grid-template-columns:repeat(2,1fr)}
 .dm-svc-top{padding-right:30px}
 .dm-g3.dm-keep{grid-template-columns:repeat(3,1fr)}
 .dm-gal{grid-template-columns:1fr 1fr}
 .dm-foot{padding:10px 14px}.dm-foot .dm-hint{display:none}.dm-foot .btn{flex:1}
}
`;

// The language a demo site opens in: its saved choice, else French for Québec businesses, else English
const openLang = (d) => (demoExtras.lang === 'fr' || demoExtras.lang === 'en' ? demoExtras.lang : (d?.lang === 'fr' || d?.lang === 'en' ? d.lang : (d?.erp?.lang === 'fr' || /(QC|Québec|Quebec)/i.test(d?.address || '') ? 'fr' : 'en')));
const dmLabel = (text, lang) => `<label>${text}${lang ? ` <span class="dm-lg ${lang === 'FR' ? 'fr' : ''}">${lang === 'FR' && ['es', 'ko'].includes(demoExtras.lang2) ? demoExtras.lang2.toUpperCase() : lang}</span>` : ''}</label>`;
const dmInput = (id, label, value, { lang, ph = '', type = 'text', rows, cls = '', span } = {}) => `
    <div class="dm-f${span ? ' dm-span' : ''}">${dmLabel(label, lang)}
        ${rows ? `<textarea id="${id}" class="form-input ${cls}" rows="${rows}" placeholder="${escA(ph)}">${escA(value)}</textarea>`
        : `<input type="${type}" id="${id}" class="form-input ${cls}" placeholder="${escA(ph)}" value="${escA(value)}">`}
    </div>`;
// Footer extras (Coordonnées): opening hours and social networks (https links only)
const SOCIAL_KEYS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['tiktok', 'TikTok']];
const contactExtras = () => {
    const val = (id) => (document.getElementById(id)?.value || '').trim();
    const social = Object.fromEntries(SOCIAL_KEYS.map(([k]) => [k, val(`demo-social-${k}`)]).filter(([, u]) => /^https:\/\//.test(u)));
    return { hours: val('demo-hours'), hours_fr: val('demo-hours-fr'), social };
};
// EN | FR side by side (stacks on mobile)
const dmPair = (label, idEn, idFr, vEn, vFr, opts = {}) => dmInput(idEn, label, vEn, { ...opts, lang: 'EN' }) + dmInput(idFr, label, vFr, { ...opts, lang: 'FR', ph: opts.phFr || '' });
const dmImg = (value, attrs) => `
    <div class="dm-img"><div class="dm-thumb${value ? ' has' : ''}" style="${value ? `background-image:url('${escA(value)}')` : ''}"><span class="material-icons" style="font-size:18px;">image</span></div><input type="url" ${attrs} placeholder="https://…" value="${escA(value)}"><button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)" title="${L('Téléverser', 'Upload')}"><span class="material-icons" style="font-size:18px;">upload</span></button></div>`;
const dmVid = (value, brightness = 100, opacity = 100) => {
    const vb = Math.max(25, Math.min(160, Number(brightness) || 100));
    const vo = Math.max(15, Math.min(100, Number(opacity) || 100));
    return `
    <div class="dm-img dm-vid" style="flex-wrap:wrap;"><div class="dm-thumb dm-vthumb${value ? ' has' : ''}" style="overflow:hidden;background:#0b0d10;">${value ? `<video src="${escA(value)}" muted loop playsinline autoplay style="width:100%;height:100%;object-fit:cover;border-radius:7px;filter:brightness(${vb}%);opacity:${vo / 100};"></video>` : ''}<span class="material-icons" style="font-size:18px;">videocam</span></div><input type="url" id="demo-hero-video" class="form-input" style="min-width:140px;" placeholder="https://… (.mp4)" value="${escA(value)}"><button type="button" class="btn btn-secondary" onclick="triggerHeroVideoUpload(this)" title="${L('Téléverser et compresser (720p, sans son) ; ensuite, choisissez le passage affiché', 'Upload and compress (720p, muted), then choose the part shown')}" style="display:flex;align-items:center;gap:6px;padding:0 12px;width:auto;"><span class="material-icons" style="font-size:18px;">movie</span><span class="text-xs" style="white-space:nowrap;">${L('Téléverser & compresser', 'Upload & compress')}</span></button><button type="button" class="btn btn-secondary" onclick="openHeroVeo()" title="${L('Générer la vidéo d’accueil avec Google Veo (payant : le coût est affiché avant de lancer)', 'Generate the hero video with Google Veo (paid: the cost is shown before running)')}" style="display:flex;align-items:center;gap:6px;padding:0 12px;width:auto;"><span class="material-icons" style="font-size:18px;">auto_awesome</span><span class="text-xs" style="white-space:nowrap;">Veo 3</span></button><button type="button" class="btn btn-secondary" id="dm-hero-video-clear" onclick="clearHeroVideo()" title="${L('Retirer la vidéo', 'Remove video')}" style="${value ? '' : 'display:none;'}"><span class="material-icons" style="font-size:18px;">close</span></button></div>
    <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:10px 14px;align-items:end;margin-top:10px;">
        <div class="dm-f"><label style="display:flex;justify-content:space-between;"><span>${L('Luminosité (sombre ↔ clair)', 'Brightness (dark ↔ bright)')}</span><b id="dm-hv-b-val">${vb} %</b></label><input type="range" id="demo-hero-video-brightness" min="25" max="160" step="5" value="${vb}" style="accent-color:var(--gold);width:100%;"></div>
        <div class="dm-f"><label style="display:flex;justify-content:space-between;"><span>${L('Opacité (transparence)', 'Opacity (transparency)')}</span><b id="dm-hv-o-val">${vo} %</b></label><input type="range" id="demo-hero-video-opacity" min="15" max="100" step="5" value="${vo}" style="accent-color:var(--gold);width:100%;"></div>
        <button type="button" class="btn btn-secondary btn-sm" onclick="resetHeroVideoStyle()" style="height:32px;white-space:nowrap;">${L('100 % (défaut)', '100% (default)')}</button>
    </div>
    <div id="dm-hero-video-status" class="text-xs text-muted" style="margin-top:4px;min-height:1.1em;"></div>
    <div id="dm-hv-veo"></div>
    <div id="dm-hv-trim"></div>`;
};
const dmColor = (id, label, value) => `
    <div class="dm-f">${dmLabel(label)}
        <div class="dm-col"><input type="color" id="${id}-picker" value="${escA(value)}"><input type="text" id="${id}" class="form-input" value="${escA(value)}" maxlength="7"></div>
    </div>`;
// Type pairings of the demo (same keys as FONTS in demo/template-loader.js): heading font + body font
const DEMO_FONTS = () => [
    ['geist', 'Geist', 'Geist', 600, L('Moderne, épuré', 'Modern, clean')],
    ['intertight', 'Inter Tight', 'Inter', 600, L('Neutre, professionnel', 'Neutral, professional')],
    ['manrope', 'Manrope', 'Manrope', 700, L('Doux, accueillant', 'Soft, welcoming')],
    ['outfit', 'Outfit', 'Outfit', 600, L('Rond, amical', 'Round, friendly')],
    ['bricolage', 'Bricolage Grotesque', 'Inter', 700, L('Caractère, créatif', 'Bold, creative')],
    ['spacegrotesk', 'Space Grotesk', 'Inter', 600, L('Technique, actuel', 'Technical, current')],
    ['fraunces', 'Fraunces', 'Inter', 500, L('Élégant, chaleureux (spas, beauté)', 'Elegant, warm (spas, beauty)')],
    ['instrument', 'Instrument Serif', 'Inter', 400, L('Étroit, éditorial', 'Narrow, editorial')],
    ['newsreader', 'Newsreader', 'Inter', 500, L('Classique, rassurant', 'Classic, reassuring')]
];
// The demo's own fallback: old 'serif' / 'sans' keys, else Geist (the only design is immersive)
const demoFontKey = (k) => (DEMO_FONTS().some(f => f[0] === k) ? k : k === 'serif' ? 'newsreader' : k === 'sans' ? 'intertight' : 'geist');
const loadDemoFonts = () => {
    if (document.getElementById('dm-fonts-css')) return;
    const fam = ['Geist:wght@400;600', 'Inter+Tight:wght@600', 'Inter:wght@400', 'Manrope:wght@400;700', 'Outfit:wght@400;600', 'Bricolage+Grotesque:wght@700', 'Space+Grotesk:wght@600', 'Fraunces:wght@500', 'Instrument+Serif', 'Newsreader:wght@500'];
    document.head.insertAdjacentHTML('beforeend', `<link id="dm-fonts-css" rel="stylesheet" href="https://fonts.googleapis.com/css2?${fam.map(f => `family=${f}`).join('&')}&display=swap">`);
};
const dmFonts = (value) => {
    const cur = demoFontKey(value);
    loadDemoFonts();
    return `<div class="dm-fonts" role="radiogroup" aria-label="${L('Police', 'Font')}">${DEMO_FONTS().map(([k, head, body, w, mood]) => `
        <label class="dm-font${k === cur ? ' on' : ''}"><input type="radio" name="demo-font" value="${k}"${k === cur ? ' checked' : ''}>
            <b style="font-family:'${head}',system-ui;font-weight:${w};">${head.replace(' Grotesque', '')}</b>
            <span style="font-family:'${body}',system-ui;">${body === head ? L('Titres et texte', 'Headings and text') : `+ ${body}`}</span>
            <small>${mood}</small></label>`).join('')}</div>`;
};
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
        <label class="text-xs text-muted" style="display:flex;align-items:center;gap:6px;margin-top:6px;cursor:pointer;" title="${L('Affiche « Avis simulé » sur la démo, et aucune note moyenne. Décochez quand c’est un vrai avis.', 'Shows "Simulated review" on the demo, and no average rating. Untick when it is a real review.')}"><input type="checkbox" class="review-sample-input" ${r.sample ? 'checked' : ''}> ${L('Avis simulé (exemple)', 'Simulated review (sample)')}</label>
    </div>`;

// Team: the real people of the business (never made up): photo, name, role and short bio in both languages
const teamRowHtml = (m = {}) => `
    <div class="team-row dm-row">${dmX}
        <div class="dm-svc-top" style="padding-right:34px;">
            <div class="dm-f">${dmLabel(L('Nom', 'Name'))}<input type="text" class="form-input team-name-input" placeholder="Dre Julie Roy" value="${escA(m.name || '')}"></div>
            <div class="dm-f">${dmLabel(L('Rôle', 'Role'), 'EN')}<input type="text" class="form-input team-role-input" placeholder="Founder & dentist" value="${escA(m.role || '')}"></div>
            <div class="dm-f">${dmLabel(L('Rôle', 'Role'), 'FR')}<input type="text" class="form-input team-role-fr-input" value="${escA(m.role_fr || '')}"></div>
        </div>
        <div class="dm-g">
            <div class="dm-f">${dmLabel(L('Courte bio', 'Short bio'), 'EN')}<textarea class="form-input team-bio-input" rows="2">${escA(m.bio || '')}</textarea></div>
            <div class="dm-f">${dmLabel(L('Courte bio', 'Short bio'), 'FR')}<textarea class="form-input team-bio-fr-input" rows="2">${escA(m.bio_fr || '')}</textarea></div>
        </div>
        <div class="dm-f">${dmLabel(L('Photo (vraie photo de la personne, sinon ses initiales)', 'Photo (a real photo of the person, else their initials)'))}${dmImg(m.photo || '', 'class="form-input team-photo-input"')}</div>
    </div>`;
const readTeam = () => [...document.querySelectorAll('.team-row')].map(r => {
    const q = (c) => (r.querySelector(c)?.value || '').trim();
    return { name: q('.team-name-input'), role: q('.team-role-input'), role_fr: q('.team-role-fr-input'), bio: q('.team-bio-input'), bio_fr: q('.team-bio-fr-input'), photo: q('.team-photo-input') };
}).filter(m => m.name);

const galleryRowHtml = (url = '') => `
    <div class="gallery-row dm-row">${dmX}
        <div class="dm-big${url ? ' has' : ''}" style="${url ? `background-image:url('${escA(url)}')` : ''}"><span class="material-icons">add_photo_alternate</span></div>
        <div class="dm-gi"><input type="url" class="form-input gallery-img-input" placeholder="https://…" value="${escA(url)}"><button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons" style="font-size:16px;">upload</span></button></div>
    </div>`;

// ---------- unsaved changes: the main button is "Save" when something changed, "Close" otherwise ----------
let saveBase = null;      // what is saved, field by field (JSON); null: a demo not created yet
let storedSeen = {};      // fields of currentDemo already counted (some panels save on their own)
let saving = false;
let translating = false;   // the AI translates the demo open: nothing else is saved meanwhile
const formFields = () => {
    const out = {};
    for (const [k, v] of Object.entries(readDemoForm())) if (!['updatedAt', 'createdAt', 'leadId', 'id'].includes(k) && k[0] !== '_') out[k] = JSON.stringify(v) ?? '';
    return out;
};
const storedFields = () => Object.fromEntries(Object.entries(currentDemo).map(([k, v]) => [k, JSON.stringify(v) ?? '']));
function isDemoDirty() {
    if (!saveBase) return true;
    const stored = storedFields();
    // Saved right away by its own panel (designs, logo, widget, video…): part of what is saved
    for (const k of Object.keys(stored)) if (stored[k] !== storedSeen[k]) saveBase[k] = stored[k];
    storedSeen = stored;
    const now = formFields();
    return [...new Set([...Object.keys(now), ...Object.keys(saveBase)])].some(k => !['updatedAt', 'createdAt', 'leadId', 'id'].includes(k) && k[0] !== '_' && (now[k] ?? '') !== (saveBase[k] ?? ''));
}
function paintSaveButton() {
    const btn = document.getElementById('btn-save-demo');
    if (!btn || saving) return;
    const mode = translating ? 'busy' : !currentDemo.id ? 'create' : (isDemoDirty() ? 'save' : 'close');
    if (btn.dataset.mode === mode) return;
    btn.dataset.mode = mode;
    // "Close" is not a submit button: Enter in a field never closes the editor
    btn.type = mode === 'close' || mode === 'busy' ? 'button' : 'submit';
    btn.disabled = mode === 'busy';
    if (mode === 'busy') { btn.innerHTML = `<span class="material-icons rotating" style="font-size:18px;">sync</span> ${L('Traduction…', 'Translating…')}`; return; }
    btn.classList.toggle('btn-primary', mode !== 'close');
    btn.classList.toggle('btn-secondary', mode === 'close');
    btn.innerHTML = `<span class="material-icons" style="font-size:18px;">${mode === 'close' ? 'close' : 'check'}</span> ${mode === 'create' ? L('Créer la démo', 'Create demo') : mode === 'save' ? L('Enregistrer', 'Save') : L('Fermer', 'Close')}`;
    const cancel = document.getElementById('btn-cancel-demo');
    if (cancel) cancel.style.display = mode === 'close' ? 'none' : '';
}
/** Click on "Close": a change not noticed yet is never lost, the button becomes "Save" instead. */
window.demoMainButton = (e) => {
    if (e.currentTarget.dataset.mode !== 'close') return;
    e.preventDefault();
    if (isDemoDirty()) return paintSaveButton();
    closeDemoModal();
};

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
        email: v('demo-email'), phone: v('demo-phone'), address: v('demo-address'), ...contactExtras(), logoUrl: v('demo-logo'), faviconUrl: v('demo-favicon-url').trim(), logoMobileUrl: v('demo-logo-mobile').trim(),
        heroHeadline: v('demo-hero-headline'), heroHeadline_fr: v('demo-hero-headline-fr'), heroSubhead: v('demo-hero-subhead'), heroSubhead_fr: v('demo-hero-subhead-fr'),
        heroCta: v('demo-hero-cta'), heroCta_fr: v('demo-hero-cta-fr'), heroImage: v('demo-hero-image'), heroImageMobile: v('demo-hero-image-mobile').trim(), headingFont: demoFontKey(document.querySelector('input[name=demo-font]:checked')?.value || currentDemo.headingFont), heroVideo: v('demo-hero-video').trim(), heroVideoBrightness: Number(v('demo-hero-video-brightness')) || 100, heroVideoOpacity: Number(v('demo-hero-video-opacity')) || 100, aboutImage: v('demo-about-image'),
        aboutText: v('demo-about-text'), aboutText_fr: v('demo-about-text-fr'),
        pricing: {
            enabled: document.getElementById('demo-pricing-enabled') ? document.getElementById('demo-pricing-enabled').checked : true,
            source: v('demo-pricing-source') === 'custom' ? 'custom' : 'catalog',
            amount: v('demo-pricing-source') === 'custom' ? Number(v('demo-pricing-amount')) || 0 : null,
            currency: v('demo-pricing-currency') || 'USD',
            period: v('demo-pricing-period') || 'one-time',
            monthlyAmount: v('demo-pricing-source') === 'custom' ? Number(v('demo-pricing-monthly')) || 0 : null,
            customLabel: v('demo-pricing-custom'),
            customLabel_fr: v('demo-pricing-custom-fr'),
            benefits: rows('.pricing-benefit-item').map(el => ({
                key: el.dataset.key,
                enabled: el.querySelector('.pb-check')?.checked ?? true,
                title: el.querySelector('.pb-title')?.value || '',
                title_fr: el.querySelector('.pb-title-fr')?.value || '',
                outcome: el.querySelector('.pb-outcome')?.value || '',
                outcome_fr: el.querySelector('.pb-outcome-fr')?.value || ''
            }))
        },
        booking: document.getElementById('demo-booking-enabled') ? {
            enabled: document.getElementById('demo-booking-enabled').checked,
            days: rows('.bk-day-input:checked').map(i => Number(i.value)),
            start: v('demo-booking-start') || '09:00', end: v('demo-booking-end') || '17:00',
            duration: Number(v('demo-booking-duration')) || 60,
            horizon: Math.max(1, Math.min(60, Number(v('demo-booking-horizon')) || 14)),
            notice: Math.max(0, Math.min(168, Number(v('demo-booking-notice')) || 0))
        } : (currentDemo?.booking || { enabled: false }),
        services: rows('.service-row').map(r => ({ title: q(r, '.service-title-input'), title_fr: q(r, '.service-title-fr-input'), price: q(r, '.service-price-input'), description: q(r, '.service-desc-input'), description_fr: q(r, '.service-desc-fr-input'), image: q(r, '.service-img-input') })).filter(s => s.title.trim() || s.title_fr.trim()),
        reviews: rows('.review-row').map(r => ({ quote: q(r, '.review-quote-input'), quote_fr: q(r, '.review-quote-fr-input'), author: q(r, '.review-author-input'), role: q(r, '.review-role-input'), role_fr: q(r, '.review-role-fr-input'), rating: parseInt(q(r, '.review-rating-input')) || 5, ...(r.querySelector('.review-sample-input')?.checked ? { sample: true } : {}) })).filter(r => (r.quote.trim() || r.quote_fr.trim()) && r.author.trim()),
        team: readTeam(),
        gallery: rows('.gallery-img-input').map(i => i.value.trim()).filter(Boolean)
    };
}

/** The draft without what the AI does not need (ERP data, video, history). */
function cleanForAi() {
    const { erp, video, sectionHistory, aiImages, updatedAt, createdAt, ...d } = readDemoForm();
    return d;
}
/** Long AI calls: straight on the function, not through the site's 60 s proxy. */
async function demoAi(path, body) {
    const base = location.hostname.endsWith('solutionsquasar.ca') ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : API_BASE;
    const res = await fetch(`${base}/api/demos/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
}
/** Draws the editor again with new values, where it was scrolled; they stay unsaved changes. */
function reopenEditor(demo) {
    const y = document.getElementById('dm-main')?.scrollTop || 0;
    window.openDemoModal(demo, { keepBase: true });
    const main = document.getElementById('dm-main');
    if (main) { main.style.scrollBehavior = 'auto'; main.scrollTop = y; main.style.scrollBehavior = ''; }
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
            window.openDemoModal(demo, { keepBase: true });
            const main = document.getElementById('dm-main');
            if (main) { main.style.scrollBehavior = 'auto'; main.scrollTop = y; main.style.scrollBehavior = ''; }
        },
        onClose: () => { ov.classList.remove('dm-ai'); document.getElementById('dm-ai-btn')?.classList.remove('on'); }
    });
}
// Editor tools (demo_tools.js): photos generated into the form, and the AI audit before sending the demo
const editorApi = () => (/(solutionsquasar\.ca|quasar-erp-b26d5\.web\.app)$/.test(location.hostname) ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : API_BASE);
const reRender = (demo) => {
    const y = document.getElementById('dm-main')?.scrollTop || 0;
    window.openDemoModal(demo, { keepBase: true });
    const main = document.getElementById('dm-main');
    if (main) { main.style.scrollBehavior = 'auto'; main.scrollTop = y; main.style.scrollBehavior = ''; }
};
const askAssistant = (text) => {
    if (!isDemoAssistantOpen(assistantKey())) attachAssistant();
    const i = document.querySelector('.da-in');
    if (i) { i.value = text; i.dispatchEvent(new Event('input')); i.focus(); i.setSelectionRange(text.length, text.length); }
};
window.openDemoPhotos = () => openEditorPhotos({ L, token, apiRoot: editorApi(), getDemo: readDemoForm, applyDemo: reRender });
window.openDemoAudit = () => openDemoAudit({
    L, token, apiRoot: editorApi(), key: assistantKey(), getDemo: readDemoForm, ask: askAssistant,
    jump: (area) => (document.querySelector(`#dm-nav a[data-k="${area}"]`) || document.querySelector('#dm-nav a[data-k="content"]'))?.click()
});
window.toggleDemoAssistant = () => {
    if (isDemoAssistantOpen(assistantKey())) {
        closeDemoAssistant();
        document.getElementById('demo-modal-body')?.classList.remove('dm-ai');
        document.getElementById('dm-ai-btn')?.classList.remove('on');
    } else attachAssistant();
};
window.closeDemoModal = closeDemoModal;

const DEFAULT_DEMO_BENEFITS = [
    { key: 'calls', icon: 'phone_in_talk', title: 'No more missed calls', title_fr: '0 appel manqué', outcome: 'AI receptionist answers 24/7 by phone & chat — never lose a client when you are busy.', outcome_fr: 'Réceptionniste IA 24/7 au téléphone et clavardage — ne perdez plus aucun prospect quand vous êtes occupé.' },
    { key: 'leads', icon: 'trending_up', title: 'Stop losing business', title_fr: 'Capture & Relance 100 %', outcome: 'Every inquiry is captured in your CRM and followed up automatically with SMS reminders.', outcome_fr: 'Chaque demande est enregistrée et relancée automatiquement avec rappels par SMS.' },
    { key: 'hub', icon: 'hub', title: 'Everything in one place', title_fr: 'Tout au même endroit', outcome: 'Website, CRM, schedule, quotes and messages unified in one system.', outcome_fr: 'Site web, CRM, agenda, devis et messagerie réunis en un seul outil unifié sans outils éparpillés.' },
    { key: 'custom', icon: 'tune', title: 'Built 100% for you', title_fr: '100 % sur mesure', outcome: 'Shaped around your exact workflow — no bloated templates, nothing you do not need.', outcome_fr: 'Conçu exactement selon votre façon de travailler — aucun outil superflu.' },
    { key: 'owner', icon: 'key', title: 'You own it', title_fr: 'Vous êtes propriétaire', outcome: 'Your proprietary digital asset — not an endless software rental trap.', outcome_fr: 'Votre actif numérique exclusif — pas un piège de location mensuelle sans fin.' },
    { key: 'devices', icon: 'devices', title: 'Runs on every device', title_fr: 'Disponible partout', outcome: 'Lightning fast on iPhone, Android, tablet and desktop to run your business from anywhere.', outcome_fr: 'Fluide et ultra-rapide sur mobile, tablette et ordinateur.' }
];

window.openDemoModal = (existingDemo = null, { keepBase = false } = {}) => {
    // A different demo: its own assistant conversation
    const nextKey = existingDemo?.id || '_new';
    if (nextKey !== assistantKey() && isDemoAssistantOpen(assistantKey())) closeDemoAssistant();
    currentDemo = existingDemo ? { ...existingDemo } : {};
    demoExtras = {};
    ['heroVideoSource', 'heroVideoStart', 'heroVideoEnd', 'copy', 'altDesign', 'headingFont', 'designWhy', 'designWhy_fr', 'lang', 'lang2', 'erpLang', 'aiImages', 'google', 'designs', 'widget', 'logo', 'nav', 'mbar', 'heroLook', 'aboutLook', 'revLook', 'pricing', 'customSections', 'sectionHistory', 'pages', 'faviconUrl', 'customCss', 'vertical', 'funeral', 'siteDesign'].forEach(k => { if (existingDemo && existingDemo[k] !== undefined) demoExtras[k] = existingDemo[k]; });
    // A new demo from a master that carries its ERP demo data (plumber): kept on the first save (saved demos keep theirs untouched)
    if (existingDemo && !existingDemo.id && existingDemo.erp?.contacts?.length) demoExtras.erp = existingDemo.erp;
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
        ['pricing', 'sell', L('Tarif & Atouts', 'Pricing & Benefits')],
        ['booking', 'event_available', L('Réservation', 'Booking')],
        ['pages', 'layers', L('Pages', 'Pages'), 'pages-list-container'],
        ['funeral', 'local_florist', L('Funérailles', 'Funeral home')],
        ['design', 'palette', L('Marque', 'Brand')],
        ['designs', 'auto_awesome_mosaic', 'Designs'],
        ['content', 'article', L('Contenu', 'Content')],
        ['services', 'list_alt', 'Services', 'services-list-container'],
        ['reviews', 'reviews', L('Avis', 'Reviews'), 'reviews-list-container'],
        ['team', 'groups', L('Équipe', 'Team'), 'team-list-container'],
        ['gallery', 'photo_library', L('Galerie', 'Gallery'), 'gallery-list-container'],
        ['sections', 'dashboard_customize', 'Sections', 'sections-list-container'],
        ['contact', 'contact_page', L('Coordonnées', 'Contact')],
    ];
    const secHead = (icon, title, hint, addFn) => `
        <div class="dm-sh"><span class="material-icons">${icon}</span><div><h3>${title}</h3>${hint ? `<p>${hint}</p>` : ''}</div>
        ${addFn ? `<button type="button" class="btn btn-sm btn-secondary" onclick="${addFn}()"><span class="material-icons" style="font-size:16px;">add</span> ${L('Ajouter', 'Add')}</button>` : ''}</div>`;

    const pr = d.pricing || {};
    const isUsDemo = pr.currency === 'USD' || (pr.currency !== 'CAD' && (
        (d.address && /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|USA|United States)\b/i.test(d.address)) ||
        (d.phone && !d.phone.startsWith('+1 (514)') && !d.phone.startsWith('+1 (438)') && !d.phone.startsWith('+1 (450)') && !d.phone.startsWith('+1 (819)') && !d.phone.startsWith('+1 (418)') && !d.phone.startsWith('+1 (581)') && !/ (QC|Québec|Quebec) /i.test(d.address || ''))
    ));
    const prCurrency = pr.currency || (isUsDemo ? 'USD' : 'CAD');
    const prSource = pr.source === 'custom' ? 'custom' : 'catalog';
    const prAmount = prSource === 'custom' ? (pr.amount ?? '') : catalogPrice(prCurrency).amount;
    const prEnabled = pr.enabled !== false;
    // Automated booking (demo/booking.js): off unless turned on here
    const bk = { enabled: false, days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', duration: 60, horizon: 14, notice: 2, ...(d.booking || {}) };
    const bkDays = [[1, L('Lun', 'Mon')], [2, L('Mar', 'Tue')], [3, L('Mer', 'Wed')], [4, L('Jeu', 'Thu')], [5, L('Ven', 'Fri')], [6, L('Sam', 'Sat')], [0, L('Dim', 'Sun')]];
    const prPeriod = prSource === 'catalog' && pr.period === 'month' ? 'one-time' : (pr.period || 'one-time');
    const prMonthly = prSource === 'custom' ? (pr.monthlyAmount ?? '') : catalogPrice(prCurrency).monthly;
    const prCustom = pr.customLabel || '';
    const prCustomFr = pr.customLabel_fr || '';
    const prBenefits = Array.isArray(pr.benefits) && pr.benefits.length ? pr.benefits : DEFAULT_DEMO_BENEFITS;

    const dLead = demosList.find(x => x.id === d.id);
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
                <button type="button" class="btn btn-secondary btn-sm" onclick="openDemoPhotos()" title="${L('Générer les photos de la démo (accueil, à propos, services, galerie) : elles vont dans le formulaire', 'Generate the demo photos (hero, about, services, gallery): they go into the form')}"><span class="material-icons">add_photo_alternate</span><span class="dm-tx">${L('Photos IA', 'AI photos')}</span></button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="openDemoAudit()" title="${L('Ce qu’il faut corriger avant d’envoyer la démo', 'What to fix before sending the demo')}"><span class="material-icons">fact_check</span><span class="dm-tx">${L('Audit IA', 'AI audit')}</span></button>
                ${saved ? `<button type="button" class="btn btn-secondary btn-sm" id="dm-prospect-btn" onclick="window.openDemoLead('${escA(d.id)}')" title="${L('Prospect de cette démo', 'Prospect of this demo')}"><span class="material-icons">${dLead?.leadId ? 'person' : 'person_add'}</span><span class="dm-tx" style="max-width:150px;overflow:hidden;text-overflow:ellipsis">${dLead?.leadId ? escA(leadInfo[dLead.leadId]?.business_name || L('Prospect lié', 'Linked prospect')) : L('Lier un prospect', 'Link a prospect')}</span></button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="window.chatFromDemo('${escA(d.id)}')" title="${L('Discuter avec le prospect', 'Chat with the prospect')}"><span class="material-icons">forum</span><span class="dm-tx">${L('Discuter', 'Chat')}</span></button>` : ''}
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
                            <div class="dm-f dm-span">${dmLabel(L('Langues du site', 'Site languages'))}
                                <select id="demo-lang2" class="form-input"><option value="fr" ${['es', 'ko'].includes(demoExtras.lang2) ? '' : 'selected'}>${L('Anglais + français (Canada)', 'English + French (Canada)')}</option><option value="es" ${demoExtras.lang2 === 'es' ? 'selected' : ''}>${L('Anglais + espagnol (États-Unis)', 'English + Spanish (United States)')}</option><option value="ko" ${demoExtras.lang2 === 'ko' ? 'selected' : ''}>${L('Anglais + coréen', 'English + Korean')}</option></select>
                                <small id="demo-lang2-note" style="color:var(--text-muted);">${L('Changer la langue traduit tous les textes par IA (environ 30 secondes) et enregistre la démo.', 'Changing it translates every text with AI (about 30 seconds) and saves the demo.')}</small></div>
                            <div class="dm-f">${dmLabel(L('Langue d’ouverture du site', 'Site opening language'))}
                                <select id="demo-lang-open" class="form-input"><option value="en" ${openLang(d) === 'en' ? 'selected' : ''}>${L('Anglais', 'English')}</option><option value="fr" ${openLang(d) === 'fr' ? 'selected' : ''}>${demoExtras.lang2 === 'es' ? L('Espagnol', 'Spanish') : demoExtras.lang2 === 'ko' ? L('Coréen', 'Korean') : L('Français', 'French')}</option></select>
                                <small style="color:var(--text-muted);">${L('Le visiteur peut toujours changer avec FR / EN.', 'Visitors can still switch with FR / EN.')}</small></div>
                            <div class="dm-f">${dmLabel(L('Langue de la démo ERP', 'ERP demo language'))}
                                <select id="demo-erp-lang" class="form-input"><option value="" ${!['fr', 'en'].includes(demoExtras.erpLang) ? 'selected' : ''}>${L('Comme le site', 'Same as the site')}</option><option value="fr" ${demoExtras.erpLang === 'fr' ? 'selected' : ''}>${L('Français', 'French')}</option><option value="en" ${demoExtras.erpLang === 'en' ? 'selected' : ''}>${L('Anglais', 'English')}</option></select>
                                <small style="color:var(--text-muted);">${L('Le bouton « ERP » de la démo l’ouvre dans cette langue.', 'The demo’s "ERP" button opens it in this language.')}</small></div>
                            ${dmInput('demo-industry', L('Secteur d\'activité', 'Industry'), d.industry || '', { ph: L('Clinique dentaire', 'Dental clinic') })}
                        </div>
                    </section>

                    <section class="dm-sec" id="dm-pricing">
                        ${secHead('sell', L('Tarif & Atouts du produit', 'Pricing & Benefits'), L('Prix de départ affiché au prospect ("Starting from") et cartes d\'atouts (outcomes) pour son entreprise.', 'Starting price shown to the prospect ("Starting from") and benefit cards (outcomes) for their business.'))}
                        
                        <div class="dm-toggle-wrap">
                            <div class="dm-toggle-label">
                                <span class="dm-toggle-title">${L('Afficher le tarif et les atouts sur la démo', 'Show starting price & benefits on demo')}</span>
                                <span class="dm-toggle-desc">${L('Le prospect verra le badge de départ dans la barre flottante et pourra ouvrir les bénéfices complets.', 'The prospect will see the starting badge in the floating switcher and can explore full outcomes.')}</span>
                            </div>
                            <label style="position:relative;display:inline-block;width:44px;height:24px;cursor:pointer;">
                                <input type="checkbox" id="demo-pricing-enabled" ${prEnabled ? 'checked' : ''} style="opacity:0;width:0;height:0;">
                                <span id="demo-pricing-slider" style="position:absolute;inset:0;background:${prEnabled ? 'var(--gold)' : '#333'};border-radius:24px;transition:.25s;"></span>
                                <span id="demo-pricing-knob" style="position:absolute;top:3px;left:${prEnabled ? '23px' : '3px'};width:18px;height:18px;border-radius:50%;background:#fff;transition:.25s;"></span>
                            </label>
                        </div>

                        <div class="dm-g">
                            <div class="dm-f dm-span">
                                ${dmLabel(L('Source du prix', 'Price source'))}
                                <select id="demo-pricing-source" class="form-input">
                                    <option value="catalog" ${prSource === 'catalog' ? 'selected' : ''}>${L('Catalogue : site web bilingue + SEO de lancement (suit le catalogue)', 'Price list: bilingual website + launch SEO (follows the price list)')}</option>
                                    <option value="custom" ${prSource === 'custom' ? 'selected' : ''}>${L('Prix personnalisé pour cette démo', 'Custom price for this demo')}</option>
                                </select>
                                <small id="demo-pricing-note" style="color:var(--text-muted);"></small>
                            </div>
                            <div class="dm-f">
                                ${dmLabel(L('Prix "À partir de" *', 'Starting price amount *'))}
                                <input type="number" id="demo-pricing-amount" class="form-input" min="0" step="any" value="${escA(prAmount)}" placeholder="2499">
                            </div>
                            <div class="dm-f">
                                ${dmLabel(L('Devise', 'Currency'))}
                                <select id="demo-pricing-currency" class="form-input">
                                    <option value="USD" ${prCurrency === 'USD' ? 'selected' : ''}>USD ($ · États-Unis)</option>
                                    <option value="CAD" ${prCurrency === 'CAD' ? 'selected' : ''}>CAD ($ · Canada)</option>
                                </select>
                            </div>
                            <div class="dm-f">
                                ${dmLabel(L('Modalité tarifaire', 'Pricing period'))}
                                <select id="demo-pricing-period" class="form-input">
                                    <option value="one-time" ${prPeriod === 'one-time' ? 'selected' : ''}>${L('Forfait unique', 'One-time fee')}</option>
                                    <option value="month" ${prPeriod === 'month' ? 'selected' : ''}>${L('Mensuel (prix personnalisé seulement)', 'Monthly (custom price only)')}</option>
                                    <option value="both" ${prPeriod === 'both' ? 'selected' : ''}>${L('Forfait + mensuel (hébergement)', 'One-time + monthly (hosting)')}</option>
                                </select>
                            </div>
                            <div class="dm-f" id="dm-pricing-monthly-wrap" style="${prPeriod === 'one-time' ? 'display:none;' : ''}">
                                ${dmLabel(L('Montant mensuel (si applicable)', 'Monthly amount (if applicable)'))}
                                <input type="number" id="demo-pricing-monthly" class="form-input" min="0" step="any" value="${escA(prMonthly)}" placeholder="149">
                            </div>
                        </div>

                        <div class="dm-f" style="margin-top:14px;">
                            ${dmLabel(L('Aperçu en direct du badge', 'Live demo badge preview'))}
                            <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-top:6px;">
                                <div><small style="color:var(--text-muted);display:block;margin-bottom:4px;">EN (US / International) :</small><span id="dm-badge-preview-en" class="dm-preview-badge"></span></div>
                                <div><small style="color:var(--text-muted);display:block;margin-bottom:4px;">FR (Québec) :</small><span id="dm-badge-preview-fr" class="dm-preview-badge"></span></div>
                            </div>
                        </div>

                        <div class="dm-sub">${L('Libellé personnalisé (Optionnel)', 'Custom badge label (Optional)')}</div>
                        <div class="dm-g">
                            ${dmPair(L('Surcharger le libellé du badge', 'Override badge label'), 'demo-pricing-custom', 'demo-pricing-custom-fr', prCustom, prCustomFr, { ph: 'Starting from…', phFr: 'À partir de…' })}
                        </div>

                        <div class="dm-sub">${L('Cartes d\'atouts & Résultats pour l\'entreprise (Outcomes)', 'Product benefits & Outcomes for the business')}</div>
                        <div class="dm-benefits-list" id="demo-benefits-list">
                            ${prBenefits.map((b, idx) => `
                                <div class="dm-benefit-card pricing-benefit-item" data-key="${escA(b.key || `b_${idx}`)}">
                                    <input type="checkbox" class="pb-check" ${b.enabled !== false ? 'checked' : ''} style="margin-top:4px;cursor:pointer;">
                                    <span class="material-icons">${escA(b.icon || 'star')}</span>
                                    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;">
                                        <div class="dm-g" style="gap:8px;">
                                            <div>${dmLabel('Titre (EN)')}<input type="text" class="form-input pb-title" value="${escA(b.title || '')}" placeholder="Title (EN)" style="font-weight:600;font-size:.85rem;"></div>
                                            <div>${dmLabel('Titre (FR)')}<input type="text" class="form-input pb-title-fr" value="${escA(b.title_fr || '')}" placeholder="Titre (FR)" style="font-weight:600;font-size:.85rem;"></div>
                                        </div>
                                        <div class="dm-g" style="gap:8px;">
                                            <div>${dmLabel('Résultat / Outcome (EN)')}<textarea class="form-input pb-outcome" rows="2" placeholder="Outcome for the business (EN)" style="font-size:.82rem;">${escA(b.outcome || '')}</textarea></div>
                                            <div>${dmLabel('Résultat / Outcome (FR)')}<textarea class="form-input pb-outcome-fr" rows="2" placeholder="Résultat pour l'entreprise (FR)" style="font-size:.82rem;">${escA(b.outcome_fr || '')}</textarea></div>
                                        </div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </section>

                    <section class="dm-sec" id="dm-booking">
                        ${secHead('event_available', L('Réservation automatisée', 'Automated booking'), L('Le visiteur choisit lui-même une plage libre dans le formulaire de contact. La réservation arrive dans le calendrier de la démo ERP et dans le courriel de confirmation.', 'Visitors pick a free slot themselves in the contact form. The booking lands in the ERP demo calendar and in the confirmation email.'))}
                        <div class="dm-toggle-wrap">
                            <div class="dm-toggle-label">
                                <span class="dm-toggle-title">${L('Activer la réservation en ligne sur la démo', 'Turn on online booking on the demo')}</span>
                                <span class="dm-toggle-desc">${L('Désactivé : le formulaire reste une simple demande.', 'Off: the form stays a plain request.')}</span>
                            </div>
                            <label style="position:relative;display:inline-block;width:44px;height:24px;cursor:pointer;">
                                <input type="checkbox" id="demo-booking-enabled" ${bk.enabled === true ? 'checked' : ''} style="opacity:0;width:0;height:0;">
                                <span id="demo-booking-slider" style="position:absolute;inset:0;background:${bk.enabled === true ? 'var(--gold)' : '#333'};border-radius:24px;transition:.25s;"></span>
                                <span id="demo-booking-knob" style="position:absolute;top:3px;left:${bk.enabled === true ? '23px' : '3px'};width:18px;height:18px;border-radius:50%;background:#fff;transition:.25s;"></span>
                            </label>
                        </div>
                        <div class="dm-g" id="dm-booking-opts" style="${bk.enabled === true ? '' : 'opacity:.45;'}">
                            <div class="dm-f dm-span">${dmLabel(L('Jours ouverts', 'Open days'))}
                                <div style="display:flex;flex-wrap:wrap;gap:12px;">${bkDays.map(([n, lb]) => `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="bk-day-input" value="${n}" ${(bk.days || []).map(Number).includes(n) ? 'checked' : ''} style="accent-color:var(--gold);"> ${lb}</label>`).join('')}</div>
                            </div>
                            ${dmInput('demo-booking-start', L('Ouverture', 'Opens at'), bk.start, { type: 'time' })}
                            ${dmInput('demo-booking-end', L('Fermeture', 'Closes at'), bk.end, { type: 'time' })}
                            <div class="dm-f">${dmLabel(L('Durée d’un rendez-vous', 'Appointment length'))}
                                <select id="demo-booking-duration" class="form-input">${[15, 20, 30, 45, 60, 90, 120].map(m => `<option value="${m}" ${Number(bk.duration) === m ? 'selected' : ''}>${m} min</option>`).join('')}</select></div>
                            ${dmInput('demo-booking-horizon', L('Réservable jusqu’à (jours)', 'Bookable up to (days)'), bk.horizon, { type: 'number' })}
                            ${dmInput('demo-booking-notice', L('Délai minimum (heures)', 'Minimum notice (hours)'), bk.notice, { type: 'number' })}
                        </div>
                    </section>

                    <section class="dm-sec" id="dm-pages">
                        ${secHead('layers', L('Pages du site web', 'Website Pages'), L('Créez un site multi-pages (Accueil, Services, À propos, Contact, etc.) avec leur propre menu et URL.', 'Create a multi-page site (Home, Services, About, Contact, etc.) with their own menu and URLs.'))}
                        <div id="pages-list-container">${pagesBlock()}</div>
                    </section>

                    <section class="dm-sec" id="dm-funeral">
                        ${secHead('local_florist', L('Résidence funéraire', 'Funeral home'), L('Modèle maître du secteur funéraire : avis de décès, besoin immédiat, préarrangements, prix, soutien au deuil. Enregistré avec la démo.', 'Master template of the funeral industry: obituaries, immediate need, plan ahead, prices, grief support. Saved with the demo.'))}
                        ${funeralBlock()}
                    </section>

                    <section class="dm-sec" id="dm-design">
                        ${secHead('palette', L('Marque', 'Brand'), L('Logo, couleurs, police et arrondis : ils s\'appliquent à tous les designs. Les designs eux-mêmes se choisissent dans la section Designs.', 'Logo, colours, font and corners: they apply to every design. The designs themselves are picked in the Designs section.'))}
                        <!-- Classic layout of the demo (immersive / editorial): set from the Designs section -->
                        <input type="hidden" id="demo-theme" value="${d.theme === 'split' || (!d.theme && d.style === 'editorial') ? 'split' : 'full'}">
                        <div class="dm-g">
                            <div class="dm-f">${dmLabel('Logo')}<div style="display:flex;gap:6px;align-items:center;"><div style="flex:1;min-width:0;">${dmImg(d.logoUrl || '', 'id="demo-logo" class="form-input"')}</div><button type="button" class="btn btn-secondary" onclick="window.openDemoLogoCrop?.()" title="${L('Recadrer le logo (enlever l’espace inutile autour)', 'Crop logo (remove empty space around it)')}" style="height:40px;padding:0 12px;display:inline-flex;align-items:center;gap:6px;flex-shrink:0;"><span class="material-icons" style="font-size:18px;">crop</span><span class="text-xs">${L('Recadrer', 'Crop')}</span></button></div></div>
                            <div class="dm-f">${dmLabel(L('Favicon (icône d’onglet)', 'Favicon (browser tab icon)'))}${dmImg(d.faviconUrl || '', 'id="demo-favicon-url" class="form-input"')}<small class="text-xs text-muted">${L('Image carrée de préférence. Vide = le logo.', 'Square image works best. Empty = the logo.')}</small></div>
                            <div class="dm-f">${dmLabel(L('Logo mobile', 'Mobile logo'))}<div style="display:flex;gap:6px;align-items:center;"><div style="flex:1;min-width:0;">${dmImg(d.logoMobileUrl || '', 'id="demo-logo-mobile" class="form-input"')}</div><button type="button" class="btn btn-secondary" onclick="window.openDemoMobileLogoCrop?.()" title="${L('Recadrer le logo mobile', 'Crop the mobile logo')}" style="height:40px;padding:0 12px;display:inline-flex;align-items:center;gap:6px;flex-shrink:0;"><span class="material-icons" style="font-size:18px;">crop</span><span class="text-xs">${L('Recadrer', 'Crop')}</span></button></div><small class="text-xs text-muted">${L('Affiché sur téléphone seulement. Vide = le logo principal.', 'Shown on phones only. Empty = the main logo.')}</small></div>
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
                        <div class="dm-sub">${L('Police', 'Font')}</div>
                        ${dmFonts(d.headingFont)}
                        <div class="dm-sub">${L('Arrondis (px)', 'Corner radius (px)')}</div>
                        <div class="dm-g3 dm-keep">
                            ${dmInput('demo-radius-btn', L('Boutons', 'Buttons'), d.btnRadius ?? 0, { type: 'number' })}
                            ${dmInput('demo-radius-card', L('Cartes', 'Cards'), d.cardRadius ?? 0, { type: 'number' })}
                            ${dmInput('demo-radius-img', 'Images', d.imgRadius ?? 0, { type: 'number' })}
                        </div>
                        ${logoBlock()}
                        ${heroLookBlock()}
                        ${aboutLookBlock()}
                        ${revLookBlock()}
                        ${navBlock()}
                        ${mbarBlock()}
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
                            <div class="dm-f dm-span">${dmLabel(L('Image mobile (verticale)', 'Mobile image (portrait)'))}${dmImg(d.heroImageMobile || '', 'id="demo-hero-image-mobile" class="form-input"')}<small class="text-xs text-muted">${L('Photo en hauteur affichée sur téléphone à la place de l’image d’accueil. Vide = l’image d’accueil.', 'Portrait photo shown on phones instead of the hero image. Empty = the hero image.')}</small></div>
                            <div class="dm-f dm-span">${dmLabel(L('Vidéo d\'accueil (Hero)', 'Hero video'))}${dmVid(d.heroVideo || '', d.heroVideoBrightness ?? 100, d.heroVideoOpacity ?? 100)}</div>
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

                    <section class="dm-sec" id="dm-team">
                        ${secHead('groups', L('Équipe', 'Team'), L('Les vraies personnes de l’entreprise (site, Google, ce que le client nous dit). Jamais inventées. Vide = section masquée.', 'The business’s real people (website, Google, what the client tells us). Never made up. Empty = section hidden.'), 'addTeamFieldRow')}
                        <div class="dm-list" id="team-list-container">${(d.team || []).map(teamRowHtml).join('')}</div>
                        <div class="dm-empty">${L('Aucun membre : la section Équipe n’apparaît pas sur le site.', 'No members: the Team section is not shown on the site.')}</div>
                    </section>

                    <section class="dm-sec" id="dm-gallery">
                        ${secHead('photo_library', L('Galerie', 'Gallery'), L('Photos affichées dans la galerie du site. Glissez-déposez plusieurs images ici, ou « Ajouter » pour en choisir plusieurs.', 'Photos shown in the site gallery. Drag and drop several images here, or “Add” to pick several.'), 'pickGalleryPhotos')}
                        <div class="dm-gal" id="gallery-list-container">${(d.gallery || []).map(galleryRowHtml).join('')}</div>
                        <div class="dm-empty">${L('Aucune photo. Glissez vos images ici.', 'No photos. Drop your images here.')}</div>
                        <div class="dm-gal-foot"><span id="dm-gal-status" class="dm-gal-status" aria-live="polite"></span><button type="button" class="btn btn-sm btn-secondary" onclick="addGalleryFieldRow()" title="${L('Ajouter une photo par son lien', 'Add a photo by its link')}"><span class="material-icons" style="font-size:16px;">link</span> ${L('Par lien', 'By link')}</button></div>
                    </section>

                    <section class="dm-sec" id="dm-sections">
                        ${secHead('dashboard_customize', L('Sections sur mesure', 'Custom sections'), L('Codées par l’assistant IA : équipe, FAQ, tarifs, avant/après… Enregistrées avec la démo (bouton Enregistrer).', 'Coded by the AI assistant: team, FAQ, pricing, before/after… Saved with the demo (Save button).'))}
                        ${sectionsBlock()}
                    </section>

                    <section class="dm-sec" id="dm-contact">
                        ${secHead('contact_page', L('Coordonnées', 'Contact'), L('Affichées dans le pied de page et la section contact.', 'Shown in the footer and the contact section.'))}
                        <div class="dm-g">
                            ${dmInput('demo-email', L('Courriel', 'Email'), d.email || '', { type: 'email', ph: 'info@entreprise.ca' })}
                            ${dmInput('demo-phone', L('Téléphone', 'Phone'), d.phone || '', { ph: '514 555-0123' })}
                            ${dmInput('demo-address', L('Adresse', 'Address'), d.address || '', { ph: L('123 rue Principale, Ville, QC', '123 Main St, City, QC'), span: true })}
                            ${dmPair(L('Heures d’ouverture (pied de page)', 'Opening hours (footer)'), 'demo-hours', 'demo-hours-fr', d.hours || '', d.hours_fr || '', { rows: 2, ph: 'Mon–Fri 9 am–5 pm', phFr: 'Lun–ven 9 h–17 h' })}
                        </div>
                        <div class="dm-g" style="margin-top:10px;">
                            ${SOCIAL_KEYS.map(([k, label]) => dmInput(`demo-social-${k}`, label, d.social?.[k] || '', { type: 'url', ph: `https://${k}.com/…` })).join('')}
                        </div>
                    </section>
                </div></div>

                <aside class="dm-aside lp" id="dm-aside">
                    ${livePreviewHtml()}
                    ${saved ? `<div class="dm-links">
                        <a class="btn btn-secondary btn-sm" href="${demoUrl(d)}" target="_blank" rel="noopener"><span class="material-icons" style="font-size:16px;">open_in_new</span> ${L('Ouvrir le site de démo', 'Open the demo site')}</a>
                        ${d.erp?.contacts?.length ? `<a class="btn btn-secondary btn-sm" href="${erpUrl(d)}" target="_blank" rel="noopener"><span class="material-icons" style="font-size:16px;">dashboard</span> ${L('Ouvrir l\'ERP de démo', 'Open the demo ERP')}</a>` : ''}
                    </div>` : ''}
                </aside>
            </div>

            <div class="dm-foot">
                <div class="dm-hint"><span class="material-icons" style="font-size:16px;">link</span>${L('Le lien de la démo est copié à l\'enregistrement.', 'The demo link is copied when you save.')}</div>
                <button type="button" class="btn btn-secondary" id="btn-cancel-demo" onclick="closeDemoModal()">${L('Annuler', 'Cancel')}</button>
                <button type="submit" class="btn btn-primary" id="btn-save-demo" onclick="demoMainButton(event)" style="min-width:170px;"><span class="material-icons" style="font-size:18px;">check</span> ${existingDemo?.id ? L('Enregistrer', 'Save') : L('Créer la démo', 'Create demo')}</button>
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
    let hvSaveTimer = null;
    // Font cards: the checked one is outlined
    modal.addEventListener('change', (e) => { if (e.target.name === 'demo-font') modal.querySelectorAll('.dm-font').forEach(c => c.classList.toggle('on', c.contains(e.target))); });
    modal.addEventListener('input', (e) => {
        const el = e.target;
        if (el.id === 'demo-hero-video') {
            const u = el.value.trim();
            const thumb = el.closest('.dm-img')?.querySelector('.dm-vthumb');
            const clr = $id('dm-hero-video-clear');
            const vb = Number(val('demo-hero-video-brightness')) || 100;
            const vo = Number(val('demo-hero-video-opacity')) || 100;
            if (thumb) {
                thumb.querySelector('video')?.remove();
                if (/^https?:\/\//i.test(u)) {
                    const v = document.createElement('video');
                    v.src = u; v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
                    v.style.cssText = `width:100%;height:100%;object-fit:cover;border-radius:7px;filter:brightness(${vb}%);opacity:${vo / 100};`;
                    thumb.prepend(v);
                }
                thumb.classList.toggle('has', /^https?:\/\//i.test(u));
            }
            if (clr) clr.style.display = u ? '' : 'none';
            return;
        }
        if (el.id === 'demo-hero-video-brightness' || el.id === 'demo-hero-video-opacity') {
            const vb = Number(val('demo-hero-video-brightness')) || 100;
            const vo = Number(val('demo-hero-video-opacity')) || 100;
            if ($id('dm-hv-b-val')) $id('dm-hv-b-val').textContent = `${vb} %`;
            if ($id('dm-hv-o-val')) $id('dm-hv-o-val').textContent = `${vo} %`;
            modal.querySelectorAll('.dm-vthumb video').forEach(v => {
                v.style.filter = `brightness(${vb}%)`;
                v.style.opacity = String(vo / 100);
            });
            if (currentDemo.id) {
                clearTimeout(hvSaveTimer);
                hvSaveTimer = setTimeout(async () => {
                    try {
                        const patch = { heroVideoBrightness: vb, heroVideoOpacity: vo, updatedAt: new Date().toISOString() };
                        await updateDoc(doc(db, 'demos', currentDemo.id), patch);
                        const it = demosList.find(x => x.id === currentDemo.id);
                        if (it) Object.assign(it, patch);
                        Object.assign(currentDemo, patch);
                        const f = $id('dd-frame');
                        if (f && f.src) f.src = f.src;
                    } catch (_) { }
                }, 500);
            }
            return;
        }
        if (el.closest('.dm-img')) setThumb(el.closest('.dm-img').querySelector('.dm-thumb'), el.value.trim());
        if (el.classList.contains('gallery-img-input')) setThumb(el.closest('.gallery-row').querySelector('.dm-big'), el.value.trim());
    });

    // Hero video: the part the site plays (start / end), cut from the kept source
    window.paintHeroTrim = () => mountHeroTrim($id('dm-hv-trim'), {
        get: () => ({ video: val('demo-hero-video'), source: demoExtras.heroVideoSource || '', start: demoExtras.heroVideoStart, end: demoExtras.heroVideoEnd }),
        apply: async ({ start, end, source }) => {
            const base = location.hostname.endsWith('solutionsquasar.ca') ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : API_BASE;
            const res = await fetch(`${base}/api/demos/hero-video`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ videoUrl: source, demoId: currentDemo.id || 'new', start, end }) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
            if (!modal.isConnected) return;
            // A video cut before this tool: it becomes the source, so the next cuts start from the same file
            Object.assign(demoExtras, { heroVideoSource: demoExtras.heroVideoSource || source, heroVideoStart: data.start, heroVideoEnd: data.end });
            const vIn = $id('demo-hero-video'), iIn = $id('demo-hero-image');
            vIn.value = data.url;
            // The poster follows the new part when the photo was the video's own poster
            const posterWas = /\/demos\/hero-videos\//.test(decodeURIComponent(iIn.value || '')) || !iIn.value.trim();
            if (posterWas && data.posterUrl) iIn.value = data.posterUrl;
            [vIn, ...(posterWas && data.posterUrl ? [iIn] : [])].forEach(x => { x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); });
            if (currentDemo.id) {
                const patch = { heroVideo: data.url, heroVideoSource: demoExtras.heroVideoSource, heroVideoStart: data.start, heroVideoEnd: data.end, ...(posterWas && data.posterUrl ? { heroImage: data.posterUrl } : {}), updatedAt: new Date().toISOString() };
                await updateDoc(doc(db, 'demos', currentDemo.id), patch);
                const it = demosList.find(x => x.id === currentDemo.id);
                if (it) Object.assign(it, patch);
                Object.assign(currentDemo, patch);
            }
            window.showToast?.(L(`Passage appliqué (${(data.end - data.start).toFixed(1)} s)${currentDemo.id ? ' et enregistré' : ''}.`, `Part applied (${(data.end - data.start).toFixed(1)} s)${currentDemo.id ? ' and saved' : ''}.`), 'success');
        }
    });
    window.paintHeroTrim();
    // A Veo video still being made for this demo: follow it again
    if (['running', 'finishing'].includes(currentDemo.heroVeo?.status)) { paintVeoRunning(currentDemo.heroVeo); pollVeo(); }
    $id('demo-hero-video')?.addEventListener('change', () => { if (!/^https?:/.test(demoExtras.heroVideoSource || '') || val('demo-hero-video') === '') window.paintHeroTrim(); });

    // Live preview
    const paint = () => {
        const name = val('demo-name') || L('Nouvelle démo', 'New demo');
        const logo = val('demo-logo');
        $id('dm-name').textContent = name;
        const lg = $id('dm-logo');
        lg.style.background = isHex(val('demo-color-primary')) ? val('demo-color-primary') : '#B5A18C';
        lg.innerHTML = logo ? `<img src="${escA(logo)}" alt="">` : escA(name.trim().charAt(0).toUpperCase());
    };
    // The real demo site, fed with the draft. Language: the one a prospect gets
    const siteLang = d.lang === 'fr' || d.lang === 'en' ? d.lang : (d.erp?.lang === 'fr' || /(QC|Québec|Quebec)/i.test(d.address || '') ? 'fr' : 'en');
    const refreshPreview = mountLivePreview($id('dm-aside'), { body: modal.querySelector('.dm-body'), main, demo: readDemoForm, lang: siteLang });
    let raf = 0;
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); refreshPreview(); };
    modal.addEventListener('input', schedule);
    modal.addEventListener('change', schedule);
    paint();

    const updateBookingToggle = () => {
        const on = !!$id('demo-booking-enabled')?.checked;
        if ($id('demo-booking-slider')) $id('demo-booking-slider').style.background = on ? 'var(--gold)' : '#333';
        if ($id('demo-booking-knob')) $id('demo-booking-knob').style.left = on ? '23px' : '3px';
        if ($id('dm-booking-opts')) $id('dm-booking-opts').style.opacity = on ? '' : '.45';
    };
    $id('demo-booking-enabled')?.addEventListener('change', updateBookingToggle);

    const updatePricingBadge = () => {
        const enCb = $id('demo-pricing-enabled');
        const isEnb = enCb ? enCb.checked : true;
        const slider = $id('demo-pricing-slider');
        const knob = $id('demo-pricing-knob');
        if (slider) slider.style.background = isEnb ? 'var(--gold)' : '#333';
        if (knob) knob.style.left = isEnb ? '23px' : '3px';

        const cur = val('demo-pricing-currency') || 'USD';
        const fromList = val('demo-pricing-source') !== 'custom';
        const amtIn = $id('demo-pricing-amount'), moIn = $id('demo-pricing-monthly'), perIn = $id('demo-pricing-period');
        amtIn.readOnly = moIn.readOnly = fromList;
        amtIn.style.opacity = moIn.style.opacity = fromList ? '.6' : '';
        perIn.querySelector('[value=month]').disabled = fromList;
        if (fromList) {
            const c = catalogPrice(cur);
            amtIn.value = c.amount; moIn.value = c.monthly;
            if (perIn.value === 'month') perIn.value = 'one-time';
        }
        $id('demo-pricing-note').textContent = fromList && cur === 'USD' ? L(`${catalogPrice('CAD').amount.toLocaleString('fr-CA')} $ CA convertis au taux de la Banque du Canada, arrondis à la dizaine.`, `CA$${catalogPrice('CAD').amount.toLocaleString('en-CA')} converted at the Bank of Canada rate, rounded to the nearest 10.`) : '';
        const amt = Number(val('demo-pricing-amount')) || 0;
        const period = val('demo-pricing-period') || 'one-time';
        const mo = Number(val('demo-pricing-monthly')) || 0;
        const customEn = val('demo-pricing-custom');
        const customFr = val('demo-pricing-custom-fr');

        const moWrap = $id('dm-pricing-monthly-wrap');
        if (moWrap) moWrap.style.display = period === 'one-time' ? 'none' : '';

        const fmtEn = (n, c) => c === 'USD' ? `$${n.toLocaleString('en-US')}` : `$${n.toLocaleString('en-US')} CAD`;
        const fmtFr = (n, c) => c === 'USD' ? `${n.toLocaleString('fr-CA')} $ US` : `${n.toLocaleString('fr-CA')} $`;

        let enText = customEn;
        if (!enText) {
            if (period === 'month') enText = `Starting from ${fmtEn(mo || amt, cur)}/mo`;
            else if (period === 'both' && mo > 0) enText = `Starting from ${fmtEn(amt, cur)} + ${fmtEn(mo, cur)}/mo`;
            else enText = `Starting from ${fmtEn(amt, cur)}`;
        }

        let frText = customFr;
        if (!frText) {
            if (period === 'month') frText = `À partir de ${fmtFr(mo || amt, cur)}/mois`;
            else if (period === 'both' && mo > 0) frText = `À partir de ${fmtFr(amt, cur)} + ${fmtFr(mo, cur)}/mois`;
            else frText = `À partir de ${fmtFr(amt, cur)}`;
        }

        if (!isEnb) {
            enText = `${enText} (${L('Masqué', 'Hidden')})`;
            frText = `${frText} (${L('Masqué', 'Hidden')})`;
        }

        const bEn = $id('dm-badge-preview-en');
        if (bEn) bEn.textContent = enText;
        const bFr = $id('dm-badge-preview-fr');
        if (bFr) bFr.textContent = frText;
    };
    modal.addEventListener('input', updatePricingBadge);
    modal.addEventListener('change', updatePricingBadge);
    updatePricingBadge();
    loadOfferPrice(8000).then(() => { if (modal.isConnected) updatePricingBadge(); });

    // Counters in the side menu
    const counts = () => {
        document.querySelectorAll('#dm-nav i[data-c]').forEach(i => {
            const el = $id(i.dataset.c);
            if (el) i.textContent = el.children.length;
        });
        const pageCnt = document.querySelector('#dm-nav i[data-c="pages-list-container"]');
        if (pageCnt) pageCnt.textContent = Array.isArray(demoExtras.pages) ? demoExtras.pages.length : 0;
    };
    ['services-list-container', 'reviews-list-container', 'team-list-container', 'gallery-list-container'].forEach(id => new MutationObserver(() => { counts(); schedule(); }).observe($id(id), { childList: true }));
    counts();

    // Gallery: drop several image files on the section to upload them all
    const galSec = $id('dm-gallery');
    if (galSec) {
        const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
        let depth = 0;
        galSec.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; galSec.classList.add('dm-drop'); });
        galSec.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
        galSec.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; galSec.classList.remove('dm-drop'); } });
        galSec.addEventListener('drop', (e) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            depth = 0;
            galSec.classList.remove('dm-drop');
            window.uploadGalleryFiles(e.dataTransfer.files);
        });
    }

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
        upload: (blob, name) => shrinkImage(blob, name, 800).then(small => new Promise((ok, ko) => { // a logo never needs more than 800 px
            const task = uploadBytesResumable(ref(storage, `demos/images/${Date.now()}_${String(small.name).replace(/[^a-zA-Z0-9.-]/g, '')}`), small.blob, { contentType: small.blob.type || 'image/png', cacheControl: 'public, max-age=31536000' });
            task.on('state_changed', null, ko, async () => ok(await getDownloadURL(task.snapshot.ref)));
        })),
        getToken: token, apiBase: API_BASE,
        tone: () => currentDemo.logoTone, saveTone: saveField('logoTone')
    });
    // Site template (Design): '' = Classique immersif, 'medspa' = the med spa page, chosen by hand; saved right away
    const sd = $id('demo-site-design');
    if (sd) {
        sd.value = demoExtras.siteDesign || '';
        sd.addEventListener('change', (e) => { const v = e.target.value || null; demoExtras.siteDesign = v; saveField('siteDesign')(v).then(ok => ok !== false && window.showToast?.(L('Modèle de site enregistré.', 'Site template saved.'), 'success')); });
    }
    // Opening languages (site, ERP demo): saved on the demo right away
    $id('demo-lang-open')?.addEventListener('change', (e) => { demoExtras.lang = e.target.value; saveField('lang')(e.target.value).then(ok => ok !== false && window.showToast?.(L('Langue d’ouverture enregistrée.', 'Opening language saved.'), 'success')); });
    $id('demo-erp-lang')?.addEventListener('change', (e) => { const v = e.target.value || null; demoExtras.erpLang = v; saveField('erpLang')(v).then(ok => ok !== false && window.showToast?.(L('Langue de la démo ERP enregistrée.', 'ERP demo language saved.'), 'success')); });
    mountRevLook($id('drl-root'), {
        state: { get: () => demoExtras.revLook || {}, set: (r) => { demoExtras.revLook = r; } },
        demo: () => readDemoForm(),
        persist: saveField('revLook')
    });
    mountAboutLook($id('dal-root'), {
        state: { get: () => demoExtras.aboutLook || {}, set: (a) => { demoExtras.aboutLook = a; } },
        demo: () => readDemoForm(),
        persist: saveField('aboutLook')
    });
    mountHeroLook($id('dhl-root'), {
        state: { get: () => demoExtras.heroLook || {}, set: (h) => { demoExtras.heroLook = h; } },
        demo: () => readDemoForm(),
        persist: saveField('heroLook')
    });
    mountMbar($id('dmb-root'), {
        state: { get: () => demoExtras.mbar || {}, set: (m) => { demoExtras.mbar = m; } },
        demo: () => readDemoForm(),
        persist: saveField('mbar')
    });
    mountNav($id('dn-root'), {
        state: { get: () => demoExtras.nav || {}, set: (n) => { demoExtras.nav = n; } },
        demo: () => readDemoForm(),
        persist: saveField('nav')
    });
    // Funeral home vertical (master template): saved with the demo, the preview follows every change
    mountFuneralEditor($id('df-root'), {
        state: { get: () => demoExtras.funeral || {}, set: (f) => { demoExtras.funeral = f; } },
        vertical: { get: () => demoExtras.vertical || '', set: (v) => { demoExtras.vertical = v; } },
        demo: () => readDemoForm(),
        changed: schedule,
        // Model applied: the editor is drawn again with the demo turned into a funeral demo (nothing saved yet)
        apply: (next) => {
            const y = $id('dm-main')?.scrollTop || 0;
            window.openDemoModal({ ...next, _generated: existingDemo?._generated, _notes: existingDemo?._notes }, { keepBase: true });
            const m = document.getElementById('dm-main');
            if (m) { m.style.scrollBehavior = 'auto'; m.scrollTop = y; m.style.scrollBehavior = ''; }
            window.showToast?.(L('Modèle funéraire appliqué : relisez puis enregistrez.', 'Funeral model applied: review, then save.'), 'success');
        }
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
    $id('demo-lang2').addEventListener('change', async (e) => {
        const sel = e.target, to = sel.value, note = $id('demo-lang2-note'), id = currentDemo, savedId = currentDemo.id || null;
        const sent = cleanForAi(), before = JSON.stringify(readDemoForm());
        const texts = { lang2: to, ...(to === 'es' || to === 'ko' ? { lang: 'en' } : {}) };
        // The form waits for the translation (Close still works: the translation is then saved in the background)
        main.inert = true; translating = true; paintSaveButton();
        note.style.color = '';
        note.textContent = L('Traduction en cours (environ 30 secondes)… Elle s’enregistre toute seule.', 'Translating (about 30 seconds)… It saves by itself.');
        try {
            const r = await demoAi('translate', { demo: sent, to });
            translating = false;
            if (!modal.isConnected || currentDemo !== id) {
                if (!savedId) return;
                const patch = { ...texts, updatedAt: new Date().toISOString() };
                for (const k of Object.keys(r.demo)) if (k !== 'id' && k !== 'lang2' && JSON.stringify(r.demo[k]) !== JSON.stringify(sent[k])) patch[k] = r.demo[k];
                await updateDoc(doc(db, 'demos', savedId), patch);
                const it = demosList.find(x => x.id === savedId);
                if (it) Object.assign(it, patch);
                // Opened again meanwhile: it must not save the old language over the new one
                if (currentDemo.id === savedId && document.getElementById('demo-modal-body') && it) window.openDemoModal(it);
                window.showToast?.(L(`Traduction enregistrée : ${sent.clinicName || ''}`, `Translation saved: ${sent.clinicName || ''}`), 'success');
                return;
            }
            if (JSON.stringify(readDemoForm()) !== before) throw new Error(L('La démo a changé pendant la traduction. Réessayez.', 'The demo changed during the translation. Try again.'));
            reopenEditor({ ...readDemoForm(), ...r.demo, ...texts });
            if (savedId) document.getElementById('new-demo-form').requestSubmit();
            else window.showToast?.(L('Traduction faite : vérifiez puis créez la démo.', 'Translated: review, then create the demo.'), 'success');
        } catch (err) {
            translating = false;
            if (!modal.isConnected) return window.showToast?.(err.message, 'error');
            main.inert = false; paintSaveButton();
            sel.value = ['es', 'ko'].includes(demoExtras.lang2) ? demoExtras.lang2 : 'fr';
            note.textContent = err.message; note.style.color = '#ef4444';
        }
    });
    mountPagesEditor($id('dp-root'), {
        generate: async (mode) => demoAi('pages', { demo: cleanForAi(), mode }),
        state: {
            get: () => (Array.isArray(demoExtras.pages) ? demoExtras.pages : []),
            set: (list) => {
                demoExtras.pages = list;
                schedule();
                const cnt = document.querySelector('#dm-nav i[data-c="pages-list-container"]');
                if (cnt) cnt.textContent = list.length;
            }
        },
        demo: () => readDemoForm(),
        upload: (file) => shrinkImage(file, file.name, 1600).then(small => new Promise((ok, ko) => {
            const task = uploadBytesResumable(ref(storage, `demos/images/${Date.now()}_${String(small.name).replace(/[^a-zA-Z0-9.-]/g, '')}`), small.blob, { contentType: small.blob.type || 'image/jpeg', cacheControl: 'public, max-age=31536000' });
            task.on('state_changed', null, ko, async () => ok(await getDownloadURL(task.snapshot.ref)));
        })),
        onCount: (n) => {
            const cnt = document.querySelector('#dm-nav i[data-c="pages-list-container"]');
            if (cnt) cnt.textContent = n;
        }
    });
    // Sections coded by the AI: list, texts, photos, order, history, preview (saved with the form)
    mountSectionsEditor($id('ds-root'), {
        state: { get: () => demoExtras.customSections || [], set: (v) => { demoExtras.customSections = v; } },
        history: { get: () => demoExtras.sectionHistory || {}, set: (v) => { demoExtras.sectionHistory = v; } },
        demo: () => readDemoForm(),
        ask: (text) => {
            if (!isDemoAssistantOpen(assistantKey())) attachAssistant();
            const i = document.querySelector('.da-in');
            if (i) { i.value = text; i.dispatchEvent(new Event('input')); i.focus(); i.setSelectionRange(text.length, text.length); }
        },
        upload: (file) => shrinkImage(file, file.name, 1600).then(small => new Promise((ok, ko) => {
            const task = uploadBytesResumable(ref(storage, `demos/images/${Date.now()}_${String(small.name).replace(/[^a-zA-Z0-9.-]/g, '')}`), small.blob, { contentType: small.blob.type || 'image/jpeg', cacheControl: 'public, max-age=31536000' });
            task.on('state_changed', null, ko, async () => ok(await getDownloadURL(task.snapshot.ref)));
        })),
        onCount: (n) => { const b = document.querySelector('#dm-nav i[data-c="sections-list-container"]'); if (b) b.textContent = n; }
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

    translating = false;
    // Changes of the assistant are not saved yet: compared with what was saved before them
    storedSeen = storedFields();
    if (!keepBase) saveBase = currentDemo.id ? formFields() : null;
    paintSaveButton();
    modal.addEventListener('input', () => setTimeout(paintSaveButton, 0));
    modal.addEventListener('change', () => setTimeout(paintSaveButton, 0));
    const watch = setInterval(() => (modal.isConnected ? paintSaveButton() : clearInterval(watch)), 800);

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
window.addTeamFieldRow = () => addRow('team-list-container', teamRowHtml());
window.addGalleryFieldRow = () => addRow('gallery-list-container', galleryRowHtml());

window.handleDemoSubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-save-demo');
    if (saving || translating || btn.dataset.mode === 'close') return;
    const modal = document.getElementById('demo-modal-body');
    const snapshot = formFields();
    saving = true;
    btn.innerHTML = '<span class="material-icons rotating">sync</span> ' + L('Enregistrement…', 'Saving…');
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
            rating: parseInt(row.querySelector('.review-rating-input').value) || 5,
            ...(row.querySelector('.review-sample-input')?.checked ? { sample: true } : {})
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
            headingFont: demoFontKey(document.querySelector('input[name=demo-font]:checked')?.value || demoExtras.headingFont),
            btnRadius: parseInt(document.getElementById('demo-radius-btn').value) || 0,
            cardRadius: parseInt(document.getElementById('demo-radius-card').value) || 0,
            imgRadius: parseInt(document.getElementById('demo-radius-img').value) || 0,
            email: document.getElementById('demo-email').value,
            phone: document.getElementById('demo-phone').value,
            address: document.getElementById('demo-address').value,
            ...contactExtras(),
            logoUrl: document.getElementById('demo-logo').value,
            faviconUrl: (document.getElementById('demo-favicon-url')?.value || '').trim(),
            logoMobileUrl: (document.getElementById('demo-logo-mobile')?.value || '').trim(),
            heroHeadline: document.getElementById('demo-hero-headline').value,
            heroHeadline_fr: document.getElementById('demo-hero-headline-fr').value,
            heroSubhead: document.getElementById('demo-hero-subhead').value,
            heroSubhead_fr: document.getElementById('demo-hero-subhead-fr').value,
            heroCta: document.getElementById('demo-hero-cta').value,
            heroCta_fr: document.getElementById('demo-hero-cta-fr').value,
            heroImage: document.getElementById('demo-hero-image').value,
            heroImageMobile: (document.getElementById('demo-hero-image-mobile')?.value || '').trim(),
            heroVideo: document.getElementById('demo-hero-video')?.value.trim() || '',
            heroVideoBrightness: Number(document.getElementById('demo-hero-video-brightness')?.value) || 100,
            heroVideoOpacity: Number(document.getElementById('demo-hero-video-opacity')?.value) || 100,
            aboutImage: document.getElementById('demo-about-image').value,
            aboutText: document.getElementById('demo-about-text').value,
            aboutText_fr: document.getElementById('demo-about-text-fr').value,
            pricing: {
                enabled: document.getElementById('demo-pricing-enabled') ? document.getElementById('demo-pricing-enabled').checked : true,
                source: document.getElementById('demo-pricing-source')?.value === 'custom' ? 'custom' : 'catalog',
                amount: document.getElementById('demo-pricing-source')?.value === 'custom' ? Number(document.getElementById('demo-pricing-amount')?.value) || 0 : null,
                currency: document.getElementById('demo-pricing-currency')?.value || 'USD',
                period: document.getElementById('demo-pricing-period')?.value || 'one-time',
                monthlyAmount: document.getElementById('demo-pricing-source')?.value === 'custom' ? Number(document.getElementById('demo-pricing-monthly')?.value) || 0 : null,
                customLabel: document.getElementById('demo-pricing-custom')?.value.trim() || '',
                customLabel_fr: document.getElementById('demo-pricing-custom-fr')?.value.trim() || '',
                benefits: Array.from(document.querySelectorAll('.pricing-benefit-item')).map(el => ({
                    key: el.dataset.key,
                    enabled: el.querySelector('.pb-check')?.checked ?? true,
                    title: el.querySelector('.pb-title')?.value.trim() || '',
                    title_fr: el.querySelector('.pb-title-fr')?.value.trim() || '',
                    outcome: el.querySelector('.pb-outcome')?.value.trim() || '',
                    outcome_fr: el.querySelector('.pb-outcome-fr')?.value.trim() || ''
                }))
            },
            // Automated booking (section Réservation): same reading as the preview, so what is seen is what is saved
            booking: readDemoForm().booking,
            services: services,
            reviews: reviews,
            team: readTeam(),
            gallery: gallery,
            updatedAt: new Date().toISOString()
        };

        let newId = null, newLead = null;
        if (existingId) {
            await updateDoc(doc(db, 'demos', existingId), demoData);
            window.showToast(L('Démo enregistrée.', 'Demo saved.'), "success");
        } else {
            demoData.createdAt = serverTimestamp();
            const created = await addDoc(collection(db, 'demos'), demoData);
            window.showToast("New Portfolio Generated!", "success");
            // Link the prospect: the lead it was made for (from Cold calling), else the sure match (site, phone, name)
            const r = await autoLinkDemo(created.id, pendingLeadId);
            pendingLeadId = null;
            newId = created.id; newLead = r?.leadId || null;
            if (r?.leadId) window.showToast(L('Démo reliée au prospect.', 'Demo linked to the prospect.'), 'success');
        }
        const link = `${PUBLIC_SITE}/d/${slug}`;
        try { await navigator.clipboard.writeText(link); window.showToast(L(`Lien copié : ${link}`, `Link copied: ${link}`), 'success'); } catch (_) { }

        // The editor stays open (unless it was closed meanwhile)
        if (modal.isConnected) {
            const { createdAt, ...stored } = demoData;
            const moved = !existingId || slug !== (currentDemo.slug || '');
            Object.assign(currentDemo, stored);
            if (moved) {
                // New demo or new address: the links of the editor change, drawn again where it was
                if (newId) currentDemo.id = newId;
                if (newLead) currentDemo.leadId = newLead;
                const y = document.getElementById('dm-main')?.scrollTop || 0;
                window.openDemoModal({ ...readDemoForm(), slug }, { keepBase: true });
                const main = document.getElementById('dm-main');
                if (main) { main.style.scrollBehavior = 'auto'; main.scrollTop = y; main.style.scrollBehavior = ''; }
            }
            storedSeen = storedFields();
            saveBase = { ...snapshot, slug: JSON.stringify(slug) };
        }
        const slugField = document.getElementById('demo-slug');
        if (modal.isConnected && slugField) slugField.value = slug;
        saving = false; btn.disabled = false; delete btn.dataset.mode;
        paintSaveButton();
        await loadDemos();
    } catch (error) {
        console.error(error);
        window.showToast(error.message, "error");
    } finally {
        saving = false;
        btn.disabled = false;
        delete btn.dataset.mode;
        paintSaveButton();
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

/**
 * Shrinks an image before it goes to Storage: WebP, at most `max` px on the long side (transparency kept).
 * The demo cards and the prospect's site load these files: a 2.6 MB PNG becomes ~150-300 KB with the same look.
 * SVG / GIF and anything the browser cannot decode are sent as they are; so is a result that would not be smaller.
 */
async function shrinkImage(blob, name = 'image', max = 1920) {
    try {
        if (!/^image\/(png|jpe?g|webp|avif|bmp|heic|heif)$/i.test(blob.type || '') || blob.size < 120 * 1024) return { blob, name };
        const bmp = await createImageBitmap(blob);
        const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
        bmp.close?.();
        const out = await new Promise(r => canvas.toBlob(r, 'image/webp', 0.82));
        if (!out || out.type !== 'image/webp' || out.size >= blob.size) return { blob, name };
        return { blob: out, name: String(name).replace(/\.[a-z0-9]+$/i, '') + '.webp' };
    } catch (_) { return { blob, name }; }
}

window.triggerImageUpload = (btn) => {
    const input = btn.previousElementSibling;
    const isHero = input?.id === 'demo-hero-image';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = isHero ? 'image/*,video/*' : 'image/*';
    fileInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (isHero && /^video\//i.test(file.type)) {
            return uploadAndCompressHeroVideo(file, btn, { forcePoster: true });
        }

        btn.innerHTML = '<span class="material-icons rotating">sync</span>';
        btn.disabled = true;
        try {
            input.value = await uploadDemoImageFile(file);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            window.showToast(L('Image téléversée.', 'Image uploaded.'), 'success');
        } catch (error) {
            window.showToast(error.message, 'error');
        } finally {
            btn.innerHTML = '<span class="material-icons">upload</span>';
            btn.disabled = false;
        }
    };
    fileInput.click();
};

// One image -> shrunk, stored in demos/images/, returns its public URL
async function uploadDemoImageFile(file) {
    const small = await shrinkImage(file, file.name);
    const path = `demos/images/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${small.name.replace(/[^a-zA-Z0-9.]/g, '')}`;
    const task = uploadBytesResumable(ref(storage, path), small.blob, { contentType: small.blob.type || file.type, cacheControl: 'public, max-age=31536000' });
    await new Promise((resolve, reject) => task.on('state_changed', null, reject, resolve));
    return getDownloadURL(task.snapshot.ref);
}

// Gallery: several photos at once (multi-select picker or drag & drop)
const isImageFile = (f) => /^image\//i.test(f.type || '') || (!f.type && /\.(png|jpe?g|webp|avif|gif|bmp|heic|heif|svg)$/i.test(f.name || ''));

window.pickGalleryPhotos = () => {
    const fi = document.createElement('input');
    fi.type = 'file';
    fi.accept = 'image/*';
    fi.multiple = true;
    fi.onchange = () => uploadGalleryFiles(fi.files);
    fi.click();
};

window.uploadGalleryFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    const box = document.getElementById('gallery-list-container');
    const status = document.getElementById('dm-gal-status');
    if (!files.length || !box) return;
    const images = files.filter(isImageFile);
    const errors = files.filter(f => !isImageFile(f)).map(f => `${f.name} : ${L('pas une image', 'not an image')}`);
    let done = 0, failed = 0;
    const paint = () => {
        if (!status) return;
        const total = images.length;
        const line = total ? (done + failed < total
            ? L(`${done}/${total} téléversées…`, `${done}/${total} uploaded…`)
            : L(`${done}/${total} photo${total > 1 ? 's' : ''} ajoutée${done > 1 ? 's' : ''} à la galerie.`, `${done}/${total} photo${total > 1 ? 's' : ''} added to the gallery.`)) : '';
        status.textContent = [line, ...errors].filter(Boolean).join('\n');
        status.classList.toggle('err', errors.length > 0);
    };
    paint();
    if (!images.length) return;
    // Rows go in now, in file order, so the gallery keeps the order picked
    const rows = images.map(() => {
        box.insertAdjacentHTML('beforeend', galleryRowHtml());
        const row = box.lastElementChild;
        row.classList.add('up');
        row.querySelector('.dm-big .material-icons').textContent = 'sync';
        return row;
    });
    rows[0].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    let next = 0;
    const worker = async () => {
        while (next < images.length) {
            const i = next++, file = images[i], row = rows[i];
            try {
                const url = await uploadDemoImageFile(file);
                const inp = row.querySelector('.gallery-img-input');
                inp.value = url;
                row.classList.remove('up');
                row.querySelector('.dm-big .material-icons').textContent = 'add_photo_alternate';
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                done++;
            } catch (err) {
                row.remove();
                failed++;
                errors.push(`${file.name} : ${L('échec du téléversement', 'upload failed')} (${err?.code || err?.message || err})`);
            }
            paint();
        }
    };
    await Promise.all(Array.from({ length: Math.min(3, images.length) }, worker));
    const okMsg = L(`${done} photo${done > 1 ? 's' : ''} ajoutée${done > 1 ? 's' : ''} à la galerie.`, `${done} photo${done > 1 ? 's' : ''} added to the gallery.`);
    const koMsg = L(`${failed} en échec (détail dans la Galerie).`, `${failed} failed (details in the Gallery).`);
    window.showToast(failed ? `${okMsg} ${koMsg}` : okMsg, failed ? 'error' : 'success');
};

window.clearHeroVideo = () => {
    const inp = document.getElementById('demo-hero-video');
    if (!inp) return;
    inp.value = '';
    Object.assign(demoExtras, { heroVideoSource: '', heroVideoStart: 0, heroVideoEnd: 0 });
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    const st = document.getElementById('dm-hero-video-status');
    if (st) st.textContent = '';
    window.paintHeroTrim?.();
};

// ---------- Hero video generated by Google Veo (one click per demo, cost shown first; see backend demos/hero-veo.js) ----------
let veoTimer = null;
const usd = (n) => L(`${Number(n || 0).toFixed(2).replace('.', ',')} $ US`, `US$${Number(n || 0).toFixed(2)}`);
async function veoApi(method, sub = '', body) {
    const base = location.hostname.endsWith('solutionsquasar.ca') ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : API_BASE;
    const res = await fetch(`${base}/api/demos/${encodeURIComponent(currentDemo.id)}/hero-veo${sub}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
}
const veoBox = (inner, color = 'var(--border,#2d3139)') => `<div style="margin-top:10px;border:1px solid ${color};border-radius:12px;padding:12px 14px;background:rgba(255,255,255,.02);">${inner}</div>`;

window.openHeroVeo = async () => {
    const box = document.getElementById('dm-hv-veo');
    if (!box) return;
    if (box.dataset.open === '1' && !veoTimer) { box.innerHTML = ''; box.dataset.open = ''; return; }
    box.dataset.open = '1';
    if (!currentDemo.id) { box.innerHTML = veoBox(`<span class="text-xs">${L('Enregistrez d’abord la démo : la vidéo Veo s’attache à une démo enregistrée.', 'Save the demo first: the Veo video belongs to a saved demo.')}</span>`); return; }
    box.innerHTML = veoBox(`<span class="text-xs text-muted"><span class="material-icons rotating" style="font-size:14px;vertical-align:-3px;">sync</span> ${L('Vérification de Veo…', 'Checking Veo…')}</span>`);
    let info;
    try { info = await veoApi('GET'); } catch (e) { box.innerHTML = veoBox(`<span class="text-xs" style="color:#ef4444;">${escA(e.message)}</span>`, '#ef4444'); return; }
    if (!box.isConnected) return;
    if (info.job && ['running', 'finishing'].includes(info.job.status)) { paintVeoRunning(info.job); pollVeo(); return; }
    const est = info.estimates;
    const last = info.job?.status === 'done' ? `<div class="text-xs text-muted" style="margin-top:6px;">${L('Dernière vidéo Veo', 'Last Veo video')} : ${usd(info.job.costUsd)} · ${escA(String(info.job.finishedAt || '').slice(0, 10))}</div>`
        : info.job?.status === 'error' ? `<div class="text-xs" style="margin-top:6px;color:#ef4444;">${L('Dernier essai', 'Last attempt')} : ${escA(info.job.error || '')}</div>` : '';
    box.innerHTML = veoBox(`
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;"><span class="material-icons" style="font-size:18px;color:var(--gold);">auto_awesome</span><b style="font-size:13px;">${L('Vidéo d’accueil générée par Google Veo', 'Hero video generated by Google Veo')}</b></div>
        ${info.available ? '' : `<div class="text-xs" style="color:#ef4444;margin-bottom:8px;line-height:1.5;"><b>${L('Veo n’est pas disponible', 'Veo is not available')} :</b> ${escA(info.missing)}</div>`}
        <label class="text-xs" style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:${info.hasImage ? 'pointer' : 'default'};">
            <input type="checkbox" id="veo-use-image" ${info.hasImage ? 'checked' : 'disabled'}>
            ${info.hasImage ? `<span style="width:54px;height:30px;border-radius:5px;background:url('${escA(info.heroImage)}') center/cover;flex:none;"></span>` : ''}
            <span>${info.hasImage ? L('Partir de la photo d’accueil (première image de la vidéo)', 'Start from the hero photo (first frame of the video)') : L('Pas de photo d’accueil : vidéo à partir du texte seul', 'No hero photo: video from the text only')}</span>
        </label>
        <textarea id="veo-prompt" class="form-input" rows="4" style="width:100%;font-size:12px;">${escA(info.hasImage ? info.prompt : info.promptNoImage)}</textarea>
        <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:8px;" class="text-xs">
            <label style="cursor:pointer;"><input type="radio" name="veo-q" value="fast" checked> ${L('Rapide', 'Fast')} (${est.fast.seconds} s, ${usd(est.fast.usd)})</label>
            <label style="cursor:pointer;"><input type="radio" name="veo-q" value="standard"> ${L('Qualité max', 'Best quality')} (${est.standard.seconds} s, ${usd(est.standard.usd)})</label>
        </div>
        <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="veo-go" ${info.available ? '' : 'disabled'}>${L('Générer', 'Generate')} (${usd(est.fast.usd)})</button>
            <span class="text-xs text-muted">${L('720p, sans son, 1 à 3 minutes. La vidéo remplace celle d’accueil (l’ancienne reste dans l’historique Veo).', '720p, muted, 1 to 3 minutes. It replaces the hero video (the old one is kept in the Veo history).')}</span>
        </div>${last}`);
    const prompt = box.querySelector('#veo-prompt'), useImg = box.querySelector('#veo-use-image'), go = box.querySelector('#veo-go');
    let edited = false;
    prompt.addEventListener('input', () => { edited = true; });
    useImg.addEventListener('change', () => { if (!edited) prompt.value = useImg.checked ? info.prompt : info.promptNoImage; });
    const q = () => box.querySelector('input[name=veo-q]:checked')?.value || 'fast';
    box.querySelectorAll('input[name=veo-q]').forEach(r => r.addEventListener('change', () => { go.textContent = `${L('Générer', 'Generate')} (${usd(est[q()].usd)})`; }));
    go.addEventListener('click', async () => {
        go.disabled = true;
        go.innerHTML = `<span class="material-icons rotating" style="font-size:14px;">sync</span> ${L('Lancement…', 'Starting…')}`;
        try {
            const { job } = await veoApi('POST', '', { prompt: prompt.value, quality: q(), useImage: useImg.checked });
            currentDemo.heroVeo = job;
            paintVeoRunning(job); pollVeo();
        } catch (e) {
            go.disabled = false; go.textContent = `${L('Générer', 'Generate')} (${usd(est[q()].usd)})`;
            window.showToast?.(e.message, 'error');
        }
    });
};

function paintVeoRunning(job, elapsed) {
    const box = document.getElementById('dm-hv-veo');
    if (!box) return;
    box.dataset.open = '1';
    box.innerHTML = veoBox(`<div class="text-xs" style="display:flex;align-items:center;gap:8px;"><span class="material-icons rotating" style="font-size:16px;color:var(--gold);">sync</span>
        <span>${L('Veo génère la vidéo', 'Veo is generating the video')} (${job.seconds} s, ${usd(job.estUsd)})${elapsed ? ` · ${elapsed} s` : ''}… ${L('Vous pouvez continuer à modifier la démo.', 'You can keep editing the demo.')}</span></div>
        ${job.imageNote ? `<div class="text-xs text-muted" style="margin-top:4px;">${escA(job.imageNote)}</div>` : ''}`);
}

function pollVeo() {
    clearTimeout(veoTimer);
    veoTimer = setTimeout(async () => {
        veoTimer = null;
        const box = document.getElementById('dm-hv-veo');
        if (!box?.isConnected || !currentDemo.id) return;   // editor closed: the next opening picks it up
        let job;
        try { ({ job } = await veoApi('POST', '/poll')); } catch (e) { paintVeoRunning(currentDemo.heroVeo || {}, null); pollVeo(); return; }
        if (job) currentDemo.heroVeo = job;
        if (job && ['running', 'finishing'].includes(job.status)) { paintVeoRunning(job, job.elapsed); pollVeo(); return; }
        if (job?.status === 'error') {
            box.innerHTML = veoBox(`<span class="text-xs" style="color:#ef4444;">${escA(job.error || 'Erreur')}${job.costUsd ? ` (${L('facturé', 'billed')} ${usd(job.costUsd)})` : ''}</span>`, '#ef4444');
            window.showToast?.(job.error || 'Veo', 'error');
            return;
        }
        if (job?.status !== 'done') return;
        // Saved by the server: the form and the preview follow
        Object.assign(demoExtras, { heroVideoSource: job.sourceUrl || job.url, heroVideoStart: job.start || 0, heroVideoEnd: job.end || job.seconds });
        const vIn = document.getElementById('demo-hero-video'), iIn = document.getElementById('demo-hero-image');
        const patch = { heroVideo: job.url, heroVideoSource: demoExtras.heroVideoSource, heroVideoStart: demoExtras.heroVideoStart, heroVideoEnd: demoExtras.heroVideoEnd, heroVeo: job };
        if (vIn) { vIn.value = job.url; vIn.dispatchEvent(new Event('input', { bubbles: true })); vIn.dispatchEvent(new Event('change', { bubbles: true })); }
        if (iIn && !iIn.value.trim() && job.posterUrl) { iIn.value = job.posterUrl; patch.heroImage = job.posterUrl; iIn.dispatchEvent(new Event('input', { bubbles: true })); }
        Object.assign(currentDemo, patch);
        const it = demosList.find(x => x.id === currentDemo.id);
        if (it) Object.assign(it, patch);
        window.paintHeroTrim?.();
        const f = document.getElementById('dd-frame');
        if (f && f.src) f.src = f.src;
        box.innerHTML = veoBox(`<span class="text-xs" style="color:#3ecf8e;">✓ ${L('Vidéo Veo en place et enregistrée', 'Veo video in place and saved')} (${job.seconds} s, ${usd(job.costUsd)}). ${L('Choisissez le passage ci-dessous si besoin.', 'Pick the part below if needed.')}</span>`, '#3ecf8e');
        window.showToast?.(L('Vidéo Veo prête !', 'Veo video ready!'), 'success');
    }, 8000);
}

window.resetHeroVideoStyle = () => {
    const b = document.getElementById('demo-hero-video-brightness');
    const o = document.getElementById('demo-hero-video-opacity');
    if (b) { b.value = 100; b.dispatchEvent(new Event('input', { bubbles: true })); }
    if (o) { o.value = 100; o.dispatchEvent(new Event('input', { bubbles: true })); }
};

function uploadAndCompressHeroVideo(file, btn, { forcePoster = false } = {}) {
    const input = document.getElementById('demo-hero-video');
    const st = document.getElementById('dm-hero-video-status');
    if (!input || !file) return;
    if (file.size > 200 * 1024 * 1024) {
        window.showToast?.(L('Vidéo trop lourde (200 Mo maximum).', 'Video too large (200 MB max).'), 'error');
        return;
    }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '') || 'video.mp4';
    const rawPath = `demos/raw-videos/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, rawPath);
    const uploadTask = uploadBytesResumable(storageRef, file);

    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="material-icons rotating" style="font-size:18px;">sync</span>`;
    if (st) {
        st.style.color = 'var(--text-muted)';
        st.textContent = L('1/2 Téléversement… (0 %)', '1/2 Uploading… (0%)');
    }

    uploadTask.on('state_changed',
        (snap) => {
            if (!snap.totalBytes || !st) return;
            const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
            st.textContent = L(`1/2 Téléversement… (${pct} %)`, `1/2 Uploading… (${pct}%)`);
        },
        (error) => {
            window.showToast?.(error.message, 'error');
            if (st) {
                st.style.color = '#ef4444';
                st.textContent = error.message;
            }
            btn.innerHTML = origHtml;
            btn.disabled = false;
        },
        async () => {
            try {
                if (st) {
                    st.style.color = 'var(--gold)';
                    st.textContent = L('2/2 Compression FFmpeg (5 s, 720p, sans audio)…', '2/2 Compressing with FFmpeg (5 s, 720p, muted)…');
                }
                const endpointBase = location.hostname.endsWith('solutionsquasar.ca')
                    ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api'
                    : API_BASE;
                const demoId = document.getElementById('demo-id')?.value || 'new';
                const res = await fetch(`${endpointBase}/api/demos/hero-video`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${await token()}`
                    },
                    body: JSON.stringify({ storagePath: rawPath, demoId, maxSeconds: 5, keepSource: true })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);

                Object.assign(demoExtras, { heroVideoSource: data.sourceUrl || '', heroVideoStart: data.start || 0, heroVideoEnd: data.end || 0 });
                input.value = data.url;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                window.paintHeroTrim?.();

                let filledHeroImage = false;
                const heroImgInput = document.getElementById('demo-hero-image');
                if (heroImgInput && data.posterUrl && (forcePoster || !heroImgInput.value.trim())) {
                    heroImgInput.value = data.posterUrl;
                    heroImgInput.dispatchEvent(new Event('input', { bubbles: true }));
                    heroImgInput.dispatchEvent(new Event('change', { bubbles: true }));
                    filledHeroImage = true;
                }

                if (st) {
                    const mbBefore = (data.sizeBefore / 1e6).toFixed(1).replace('.', L(',', '.'));
                    const mbAfter = (data.sizeAfter / 1e6).toFixed(2).replace('.', L(',', '.'));
                    const pctSaved = data.sizeBefore > 0 ? Math.max(0, Math.round((1 - data.sizeAfter / data.sizeBefore) * 100)) : 0;
                    st.style.color = '#3ecf8e';
                    st.textContent = L(
                        `✓ Compressée (${data.seconds} s) : ${mbBefore} Mo → ${mbAfter} Mo (-${pctSaved} %)`,
                        `✓ Compressed (${data.seconds} s): ${mbBefore} MB → ${mbAfter} MB (-${pctSaved}%)`
                    );
                }

                if (currentDemo.id) {
                    const patch = {
                        heroVideo: data.url, heroVideoSource: demoExtras.heroVideoSource, heroVideoStart: demoExtras.heroVideoStart, heroVideoEnd: demoExtras.heroVideoEnd,
                        ...(filledHeroImage ? { heroImage: data.posterUrl } : {}),
                        updatedAt: new Date().toISOString()
                    };
                    await updateDoc(doc(db, 'demos', currentDemo.id), patch);
                    const it = demosList.find(x => x.id === currentDemo.id);
                    if (it) Object.assign(it, patch);
                    Object.assign(currentDemo, patch);
                    const f = document.getElementById('dd-frame');
                    if (f && f.src) f.src = f.src;
                }
                window.showToast?.(L('Vidéo Hero compressée et prête !', 'Hero video compressed and ready!'), 'success');
            } catch (err) {
                window.showToast?.(err.message, 'error');
                if (st) {
                    st.style.color = '#ef4444';
                    st.textContent = err.message;
                }
            } finally {
                btn.innerHTML = origHtml;
                btn.disabled = false;
            }
        }
    );
}

window.triggerHeroVideoUpload = (btn) => {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'video/mp4,video/quicktime,video/webm,video/x-m4v,video/*';
    fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (file) uploadAndCompressHeroVideo(file, btn);
    };
    fileInput.click();
};
