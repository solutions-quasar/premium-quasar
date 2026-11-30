// Call sheet of a lead: what its audit measured, the 3 brakes on lead capture (proof, words to say, fix),
// and the call script written for this lead (editable). Backend: erp/backend/audit (lead_audits/{id}, leads.full_audit).
import { db } from '../firebase-config.js';
import { doc, getDoc, onSnapshot, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { api } from './coldcall_live.js?v=8';
import { auditPlan, PLAN_LABELS } from './audit_plan.js?v=2';
import { erpAlert, erpConfirm } from '../services/uiService.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const OLD_DAYS = 30;
const T = {
    fr: { title: 'Fiche d’appel', plan: 'Priorités pour rendre leur site plus performant', planNo: 'Priorités en ligne', planG: 'Et sur Google', more: 'Voir toutes les priorités', less: 'Voir moins', copy: 'Copier la liste', copied: 'Copié', why: 'Pourquoi', todo: 'À faire', impact: 'Impact', effort: 'Travail', noPlan: 'Rien à corriger dans ce qui a été mesuré.', oldDiag: 'Ancien diagnostic (non vérifié)', none: 'Ce lead n’a pas encore d’audit complet.', run: 'Auditer maintenant', again: 'Refaire l’audit', report: 'Rapport complet', practice: 'S’exercer sur ce lead', say: 'À dire', fix: 'Correction', proof: 'Preuve', brakes: 'Ce qui freine la capture de leads', noBrake: 'Aucun frein prouvé : posez les questions.', unverified: 'Site non confirmé comme étant le leur : aucun constat sur ce site n’est proposé.', theirs: 'C’est bien leur site', incomplete: 'Audit incomplet', old: 'Audit de plus de 30 jours', error: 'Échec de l’audit', script: 'SCRIPT DE CE LEAD', edit: 'Modifier', save: 'Enregistrer', cancel: 'Annuler', rewrite: 'Réécrire', back: 'Revenir au script de l’IA', edited: 'modifié à la main', stale: 'L’audit a changé depuis votre version : vérifiez les chiffres.', writing: 'Écriture du script…', auto: 'Audits automatiques', autoHelp: 'Chaque nuit, audite les nouveaux leads de la liste d’appel. Environ 0,05 $ US de recherches Google par lead, plus l’IA.', max: 'Maximum par nuit', na: 'n. d.', sure: 'Remplacer votre version par un nouveau script de l’IA ?' },
    en: { title: 'Call sheet', plan: 'Priorities to make their website perform better', planNo: 'Online priorities', planG: 'And on Google', more: 'See all priorities', less: 'See less', copy: 'Copy the list', copied: 'Copied', why: 'Why', todo: 'To do', impact: 'Impact', effort: 'Work', noPlan: 'Nothing to fix in what was measured.', oldDiag: 'Old diagnosis (not verified)', none: 'No complete audit for this lead yet.', run: 'Audit now', again: 'Audit again', report: 'Full report', practice: 'Practise on this lead', say: 'Say', fix: 'Fix', proof: 'Proof', brakes: 'What slows their lead capture', noBrake: 'No proven brake: ask the questions.', unverified: 'Not confirmed as their website: nothing about this site is suggested.', theirs: 'It is their website', incomplete: 'Incomplete audit', old: 'Audit over 30 days old', error: 'Audit failed', script: 'SCRIPT FOR THIS LEAD', edit: 'Edit', save: 'Save', cancel: 'Cancel', rewrite: 'Rewrite', back: 'Back to the AI script', edited: 'edited by hand', stale: 'The audit changed since your version: check the numbers.', writing: 'Writing the script…', auto: 'Automatic audits', autoHelp: 'Every night, audits new leads of the call list. About US$0.05 of Google searches per lead, plus AI.', max: 'Maximum per night', na: 'n/a', sure: 'Replace your version with a new AI script?' }
};
const STEPS = { fr: { queued: 'En attente', google: 'Fiche Google', site: 'Lecture du site', rankings: 'Positions Google et vitesse', facts: 'Vérification', script: 'Écriture du script' }, en: { queued: 'Queued', google: 'Google listing', site: 'Reading the site', rankings: 'Google positions and speed', facts: 'Checking', script: 'Writing the script' } };
const SCORES = [['technical', 'Vitesse', 'Speed'], ['seo', 'SEO', 'SEO'], ['keywords', 'Mots-clés', 'Keywords'], ['local', 'Google local', 'Local'], ['mobile', 'Mobile', 'Mobile']];
const SECTIONS = { technical: ['Technique', 'Technical'], seo: ['SEO', 'SEO'], keywords: ['Mots-clés', 'Keywords'], local: ['Google local', 'Local'], mobile: ['Mobile', 'Mobile'], conversion: ['Conversion', 'Conversion'], competitors: ['Concurrents', 'Competitors'], content: ['Contenu', 'Content'], analytics: ['Suivi', 'Analytics'], context: ['Contexte', 'Context'] };
const STATUS = { measured: ['Mesuré', 'Measured', '#22c55e'], observed: ['Observé', 'Observed', '#60a5fa'], estimated: ['Estimé', 'Estimated', '#f59e0b'], web: ['Trouvé sur le web', 'Found on the web', '#a78bfa'], unavailable: ['Indisponible', 'Unavailable', '#94a3b8'] };
const MISSING = { google_listing: ['fiche Google', 'Google listing'], site: ['lecture du site', 'website reading'], pagespeed_mobile: ['vitesse mobile', 'mobile speed'], pagespeed_desktop: ['vitesse ordinateur', 'desktop speed'], rankings: ['positions Google', 'Google positions'] };
const color = (n) => (n == null ? '#94a3b8' : n >= 80 ? '#22c55e' : n >= 50 ? '#f59e0b' : '#ef4444');

const CSS = `
.cca{background:var(--bg-card);border:1px solid var(--border);border-radius:10px;padding:1rem 1.25rem}
.cca-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:space-between}
.cca-title{font-weight:700;color:var(--gold);display:flex;align-items:center;gap:6px;font-size:.92rem}
.cca-acts{display:flex;gap:6px;flex-wrap:wrap}
.cca-scores{display:grid;grid-template-columns:repeat(auto-fit,minmax(86px,1fr));gap:8px;margin:12px 0}
.cca-score{background:rgba(255,255,255,.03);border:1px solid var(--border);border-radius:8px;padding:8px;text-align:center}
.cca-score b{display:block;font-size:1.25rem;line-height:1.2}
.cca-score span{font-size:.74rem;color:var(--text-muted)}
.cca-label{font-size:.76rem;font-weight:700;color:var(--text-muted);margin:4px 0 6px}
.cca-brakes{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
.cca-brake{border:1px solid var(--border);border-radius:8px;padding:10px 12px;background:rgba(255,255,255,.02)}
.cca-brake h4{margin:0 0 6px;font-size:.92rem}
.cca-say{font-size:.95rem;line-height:1.45;color:var(--text-main)}
.cca-sub{font-size:.8rem;color:var(--text-muted);margin-top:6px;line-height:1.4;overflow-wrap:anywhere}
.cca-plan{display:flex;flex-direction:column;margin-top:4px}
.cca-item{border-bottom:1px solid var(--border)}.cca-item summary{display:flex;gap:10px;align-items:center;padding:8px 2px;cursor:pointer;list-style:none;font-size:.9rem;flex-wrap:wrap}.cca-item summary::-webkit-details-marker{display:none}
.cca-item summary b{flex:1;min-width:180px;font-weight:600}.cca-num{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:.75rem;font-weight:700;flex-shrink:0;border:1.5px solid}
.cca-item summary span.cca-meta{font-size:.74rem;color:var(--text-muted);white-space:nowrap}.cca-body{padding:0 2px 10px 34px}
.cca-warn{background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.35);border-radius:6px;padding:6px 10px;font-size:.82rem;margin-top:8px}
.cca-prog{height:6px;border-radius:4px;background:rgba(255,255,255,.08);overflow:hidden;margin-top:8px}.cca-prog div{height:100%;background:var(--gold);transition:width .5s}
.cca-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px;font-size:.78rem;color:var(--text-muted)}
.cca-edit{width:100%;min-height:260px;background:var(--bg-dark);color:var(--text-main);border:1px solid var(--border);border-radius:8px;padding:10px;font:inherit;line-height:1.5}
.cca-fact{display:grid;grid-template-columns:minmax(130px,1.1fr) minmax(0,1.4fr) auto;gap:10px;padding:7px 0;border-bottom:1px solid var(--border);font-size:.86rem;align-items:start}
.cca-fact>*{overflow-wrap:anywhere}
.cca-tag{font-size:.7rem;border:1px solid;border-radius:10px;padding:1px 7px;white-space:nowrap}
.cca-shots{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}.cca-shots img{height:220px;border-radius:8px;border:1px solid var(--border)}
@media(max-width:640px){.cca-fact{grid-template-columns:1fr}}`;

let current = null; // only the sheet on screen listens
const btn = (act, icon, label, cls = '') => `<button class="btn btn-sm ${cls}" data-a="${act}" style="display:inline-flex;align-items:center;gap:4px"><span class="material-icons" style="font-size:1rem">${icon}</span>${esc(label)}</button>`;
const val = (f, lang) => (f.value === true ? (lang === 'fr' ? 'oui' : 'yes') : f.value === false ? (lang === 'fr' ? 'non' : 'no') : f.value ?? T[lang].na);

/** Mounts the call sheet of a lead. */
export function mountAuditSheet(host, lead, { lang = 'en' } = {}) {
    current?.stop();
    if (!document.getElementById('cca-css')) { const s = document.createElement('style'); s.id = 'cca-css'; s.textContent = CSS; document.head.appendChild(s); }
    const st = { lang: lang === 'fr' ? 'fr' : 'en', fa: lead.full_audit || null, audit: null, job: null, own: lead.call_script || {}, writing: false, failed: {}, allPlan: false, openPlan: new Set(), un: [], jobUn: null, jobId: '', auditId: '', dead: false };
    const t = () => T[st.lang];
    st.stop = () => { st.dead = true; st.un.forEach(u => u()); st.jobUn?.(); if (current === st) { current = null; window.callScript = window.auditSheetLang = null; } };
    current = st;
    const alive = () => !st.dead && (host.isConnected || (st.stop(), false));

    // ----- the call script, shown by the teleprompter (coldcall_live.js) -----
    const PARTS = ['opening', 'observation', 'solution', 'close'];
    const ai = (l) => st.audit?.call?.scripts?.[l] || null;
    const mine = (l) => (st.own?.[l]?.parts ? st.own[l] : null);
    const paint = () => { if (!st.dead) window._rerenderTeleprompter?.(); };
    async function write(l) {
        if (st.writing) return;
        st.writing = true; paint();
        try {
            const r = await api(`/audits/${encodeURIComponent(lead.id)}/script`, { method: 'POST', body: JSON.stringify({ lang: l }) });
            if (st.audit) st.audit.call = { ...(st.audit.call || {}), scripts: { ...(st.audit.call?.scripts || {}), [l]: r.script } };
        } catch (e) { st.failed[l] = true; if (!st.dead) erpAlert(e.message); }
        st.writing = false; paint();
    }
    async function saveOwn(l, v) {
        await updateDoc(doc(db, 'leads', lead.id), { [`call_script.${l}`]: v });
        st.own = { ...st.own, [l]: v };
    }
    window.callScript = {
        leadId: lead.id,
        /** null: no audit (general script). */
        get(l) {
            if (!(st.audit?.version >= 3)) return null;
            const a = ai(l), own = mine(l);
            if (!a && !own && !st.failed[l] && !st.writing) setTimeout(() => { if (!st.dead && !ai(l)) write(l); }, 0);
            const parts = own || a ? Object.fromEntries(PARTS.map(k => [k, own?.parts?.[k] || a?.[k] || ''])) : null;
            return { parts, objections: a?.objections || [], edited: !!own, stale: !!own && own.auditId !== st.auditId, writing: st.writing };
        },
        async savePart(l, key, text) {
            const base = this.get(l)?.parts || {};
            await saveOwn(l, { parts: { ...base, [key]: text }, auditId: st.auditId, at: new Date().toISOString() });
        },
        async rewrite(l) { if (mine(l)) { if (!await erpConfirm(T[l].sure)) return; await saveOwn(l, null); } st.failed[l] = false; await write(l); },
        async back(l) { await saveOwn(l, null); }
    };
    window.auditSheetLang = (l) => { st.lang = l === 'fr' ? 'fr' : 'en'; draw(); };

    // ----- the sheet -----
    const proof = (b) => b.facts.map(id => st.audit.facts.find(f => f.id === id)).filter(Boolean).map(f => `${f.label} : ${val(f, st.lang)} (${f.source}${f.evidence ? `, ${f.evidence}` : ''})`).join(' · ');
    function draw() {
        if (!alive()) return;
        const a = st.audit, fa = st.fa || {}, busy = ['queued', 'running'].includes(fa.status), x = st.lang === 'fr' ? 0 : 1;
        const step = st.job?.progress || { step: 'queued', pct: 2 };
        const brakes = a?.version >= 3 ? a.call?.brakes || [] : [];
        const notes = [];
        if (fa.status === 'error') notes.push(`${t().error} : ${fa.error || ''}`);
        if (a?.missing?.length) notes.push(`${t().incomplete} : ${a.missing.map(m => MISSING[m]?.[x] || m).join(', ')}${a.serp?.error ? ` (${a.serp.error})` : ''}`);
        if (a && !(a.version >= 3)) notes.push(st.lang === 'fr' ? 'Audit fait avec l’ancienne version : refaites-le avant d’appeler.' : 'Made with the old version: audit again before calling.');
        if (a && Date.now() - Date.parse(a.at) > OLD_DAYS * 864e5) notes.push(t().old);
        host.innerHTML = `<div class="cca">
            <div class="cca-head"><div class="cca-title"><span class="material-icons" style="font-size:1.15rem">fact_check</span>${esc(t().title)}${a ? `<span style="font-weight:400;color:var(--text-muted);font-size:.78rem">${esc(new Date(a.at).toLocaleDateString(st.lang === 'fr' ? 'fr-CA' : 'en-CA'))}</span>` : ''}</div>
            <div class="cca-acts">${a ? btn('report', 'description', t().report) + btn('practice', 'sports_esports', t().practice) : ''}${busy ? '' : btn('run', 'travel_explore', a ? t().again : t().run, a ? '' : 'btn-primary')}<button class="btn btn-sm" data-a="settings" title="${esc(t().auto)}" aria-label="${esc(t().auto)}"><span class="material-icons" style="font-size:1rem">tune</span></button></div></div>
            ${busy ? `<div class="cca-sub">${esc(STEPS[st.lang][step.step] || '…')}</div><div class="cca-prog"><div style="width:${Math.max(3, Math.min(100, Number(step.pct) || 0))}%"></div></div>` : ''}
            ${!a && !busy ? `<div class="cca-sub">${esc(t().none)}${lead.audit_summary ? `<br><b>${esc(t().oldDiag)}</b> ${esc(lead.audit_summary)}` : ''}</div>` : ''}
            ${notes.map(n => `<div class="cca-warn">${esc(n)}</div>`).join('')}
            ${a && a.identity !== 'ok' ? `<div class="cca-warn" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${esc(t().unverified)} ${safeUrl(a.presence?.url) ? `<a href="${esc(a.presence.url)}" target="_blank" rel="noopener" style="color:#60a5fa">${esc(a.presence.url)}</a>${btn('theirs', 'verified', t().theirs)}` : ''}</div>` : ''}
            ${a ? `${a.kind === 'site' ? `<div class="cca-scores">${SCORES.map(([k, f, e]) => `<div class="cca-score"><b style="color:${color(a.scores?.[k])}">${a.scores?.[k] ?? '–'}</b><span>${esc(x ? e : f)}</span></div>`).join('')}</div>` : ''}
            <div class="cca-label" style="margin-top:12px">${esc(t().brakes)}</div>
            ${brakes.length ? `<div class="cca-brakes">${brakes.map(b => `<div class="cca-brake"><h4>${esc(b.title?.[st.lang])}</h4><div class="cca-say">« ${esc(b.say?.[st.lang])} »</div><div class="cca-sub"><b>${esc(t().fix)}</b> ${esc(b.fix?.[st.lang])}</div><div class="cca-sub"><b>${esc(t().proof)}</b> ${esc(proof(b))}</div></div>`).join('')}</div>` : `<div class="cca-sub">${esc(t().noBrake)}</div>`}` : ''}
            ${a && a.version >= 3 ? planHtml() : ''}
            <div data-set></div></div>`;
        host.querySelectorAll('details[data-plan]').forEach(d => { d.ontoggle = () => (d.open ? st.openPlan.add(d.dataset.plan) : st.openPlan.delete(d.dataset.plan)); });
        host.firstElementChild.onclick = onSheet;
    }
    function planHtml() {
        const list = auditPlan(st.audit), lng = st.lang, own = list.filter(x => x.area !== 'local'), goog = list.filter(x => x.area === 'local'), shown = [...(st.allPlan ? own : own.slice(0, 5)), ...goog], col = { 1: '#ef4444', 2: '#f59e0b', 3: '#94a3b8' };
        return `<div class="cca-head" style="margin-top:14px"><div class="cca-label" style="margin:0">${esc(st.audit.kind === 'site' ? t().plan : t().planNo)}${list.length ? ` (${list.length})` : ''}</div>${list.length ? btn('copy', 'content_copy', t().copy) : ''}</div>
            ${list.length ? `<div class="cca-plan">${shown.map((x, i) => `${x === goog[0] && own.length ? `<div class="cca-label" style="margin:10px 0 2px">${esc(t().planG)}</div>` : ''}<details class="cca-item" data-plan="${esc(x.id)}" ${st.openPlan.has(x.id) ? 'open' : ''}><summary><span class="cca-num" style="color:${col[x.priority]};border-color:${col[x.priority]}">${i + 1}</span><b>${esc(x.title[lng])}</b><span class="cca-meta">${esc(PLAN_LABELS.area[x.area][lng])} · ${esc(t().impact)} ${esc(PLAN_LABELS.impact[x.impact][lng].toLowerCase())} · ${esc(t().effort)} ${esc(PLAN_LABELS.effort[x.effort][lng].toLowerCase())}</span></summary>
            <div class="cca-body"><div class="cca-sub"><b>${esc(t().why)}</b> ${esc(x.why[lng])}</div><div class="cca-sub"><b>${esc(t().todo)}</b> ${esc(x.todo[lng])}</div><div class="cca-sub"><b>${esc(t().proof)}</b> ${esc(x.facts.length ? proof(x) : x.proof)}</div></div></details>`).join('')}</div>
            ${own.length > 5 ? `<button class="btn btn-sm" data-a="allplan" style="margin-top:8px">${esc(st.allPlan ? t().less : t().more)}</button>` : ''}` : `<div class="cca-sub">${esc(t().noPlan)}</div>`}`;
    }
    async function onSheet(e) {
        const a = e.target.closest('[data-a]')?.dataset.a;
        try {
            if (a === 'run') { e.target.closest('button').disabled = true; await api('/audits', { method: 'POST', body: JSON.stringify({ leadId: lead.id }) }); }
            if (a === 'theirs') { e.target.closest('button').disabled = true; const id = st.auditId; await api(`/audits/${encodeURIComponent(lead.id)}/confirm-site`, { method: 'POST' }); st.auditId = ''; await loadAudit(id); }
            if (a === 'allplan') { st.allPlan = !st.allPlan; draw(); }
            if (a === 'copy') {
                const b = e.target.closest('button');
                await navigator.clipboard.writeText(`${lead.business_name || ''} : ${t().plan}\n\n${[...auditPlan(st.audit)].sort((p, q) => (p.area === 'local') - (q.area === 'local')).map((x, i) => `${i + 1}. ${x.title[st.lang]}\n   ${t().why} : ${x.why[st.lang]}\n   ${t().todo} : ${x.todo[st.lang]}\n   ${t().impact} : ${PLAN_LABELS.impact[x.impact][st.lang]} · ${t().effort} : ${PLAN_LABELS.effort[x.effort][st.lang]}`).join('\n\n')}`);
                b.lastChild.textContent = t().copied;
            }
            if (a === 'report') report(st.audit, lead, st.lang);
            if (a === 'practice') practice(st.audit, lead, st.lang);
            if (a === 'settings') await openSettings(host.querySelector('[data-set]'));
        } catch (x) { erpAlert(x.message); draw(); }
    }
    async function openSettings(box) {
        if (box.innerHTML) { box.innerHTML = ''; return; }
        const c = (await api('/audit-settings')).settings;
        box.innerHTML = `<div class="cca-warn" style="background:none;border-color:var(--border)"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-auto ${c.auto ? 'checked' : ''}> <b>${esc(t().auto)}</b></label><div class="cca-sub">${esc(t().autoHelp)}</div><label class="cca-sub" style="display:flex;gap:8px;align-items:center">${esc(t().max)} <input type="number" data-max min="1" max="60" value="${Number(c.dailyMax)}" style="width:70px" class="form-input"></label></div>`;
        box.onchange = async () => {
            try { await api('/audit-settings', { method: 'PUT', body: JSON.stringify({ auto: box.querySelector('[data-auto]').checked, dailyMax: Number(box.querySelector('[data-max]').value) }) }); }
            catch (x) { erpAlert(x.message); }
        };
    }

    async function loadAudit(id) {
        if (!id || id === st.auditId) return;
        try {
            const s = await getDoc(doc(db, 'lead_audits', id));
            if (st.dead || !s.exists()) return;
            st.auditId = id; st.audit = { id, ...s.data() }; st.failed = {};
            draw(); paint();
        } catch (e) { console.warn('Audit:', e.message); }
    }
    st.un.push(onSnapshot(doc(db, 'leads', lead.id), s => {
        if (!alive() || !s.exists()) return;
        const prev = JSON.stringify(st.fa || null);
        st.fa = s.data().full_audit || null; st.own = s.data().call_script || {};
        const aq = s.data().audit_questions;
        if (Array.isArray(aq) && JSON.stringify(aq) !== JSON.stringify(lead.audit_questions || null)) { // a new audit: its questions join the call at once
            lead.audit_questions = aq;
            const cs = window._activeColdCallState;
            if (cs && !cs.callId && cs.leadId === lead.id) { const g = cs.questions.filter(q => !/^a_/.test(q.id)); cs.questions = [...g.slice(0, 1), ...aq, ...g.slice(1)]; paint(); }
        }
        const id = ['queued', 'running'].includes(st.fa?.status) ? st.fa.id : '';
        if (id !== st.jobId) {
            st.jobUn?.(); st.jobUn = null; st.job = null; st.jobId = id;
            if (id) st.jobUn = onSnapshot(doc(db, 'lead_audits', id), j => { if (alive() && j.exists()) { st.job = j.data(); draw(); } }, () => { });
        }
        if (JSON.stringify(st.fa) !== prev) draw();
        loadAudit(st.fa?.doneId);
    }, e => console.warn('Audit:', e.message)));
    draw();
    return st.stop;
}

/** Everything the audit read, with its proof (the illustrated report comes with the next step). */
export function report(a, lead, lang, box = document.getElementById('cc-modal-container')) {
    if (!document.getElementById('cca-css')) { const s = document.createElement('style'); s.id = 'cca-css'; s.textContent = CSS; document.head.appendChild(s); }
    if (!box || !a) return;
    const x = lang === 'fr' ? 0 : 1, close = () => { box.innerHTML = ''; };
    const groups = Object.entries(SECTIONS).map(([k, n]) => [n[x], (a.facts || []).filter(f => f.section === k && !/\.volume$|^seo\.backlinks$|^track\.gsc$/.test(f.id))]).filter(g => g[1].length);
    box.innerHTML = `<div class="crm-modal-overlay"><div class="crm-modal-content" style="max-width:920px;width:94vw" role="dialog" aria-modal="true">
        <div class="crm-modal-header"><div class="text-h" style="font-size:1.2rem">${esc(T[lang].report)} · ${esc(lead.business_name)}</div><button class="icon-btn" data-x aria-label="×"><span class="material-icons">close</span></button></div>
        <div class="crm-modal-body" style="max-height:75vh;overflow:auto">
        <div class="cca-shots">${['desktop', 'mobile'].map(k => safeUrl(a.shots?.[k])).filter(Boolean).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt=""></a>`).join('')}</div>
        ${groups.map(([n, fs]) => `<h3 style="font-size:1rem;color:var(--gold);margin:16px 0 4px">${esc(n)}</h3>${fs.map(f => { const s = STATUS[f.status] || STATUS.unavailable; return `<div class="cca-fact"><div>${esc(f.label)}</div><div><b style="color:${f.good === true ? '#22c55e' : f.good === false ? '#ef4444' : 'inherit'}">${esc(val(f, lang))}</b><div class="cca-sub" style="margin-top:2px">${esc([f.source, f.evidence].filter(Boolean).join(' · '))}</div></div><span class="cca-tag" style="color:${s[2]};border-color:${s[2]}">${esc(s[x])}</span></div>`; }).join('')}`).join('')}
        </div></div></div>`;
    box.firstElementChild.onclick = (e) => { if (e.target === box.firstElementChild || e.target.closest('[data-x]')) close(); };
}

/** Practice call: a made-up owner of this business, who knows only what the audit proved. */
function practice(a, lead, lang) {
    const fr = lang === 'fr', brakes = a?.call?.brakes || [];
    window.openColdCallSimulator?.(null, {
        questions: (a?.call?.questions || []).map(({ id, fr: f, en }) => ({ id, fr: f, en })),
        scenario: {
            id: `lead_${lead.id}`, title: fr ? 'Ce lead (son audit)' : 'This lead (its audit)', company: lead.business_name || '', contactName: fr ? 'Propriétaire (fictif)' : 'Owner (fictional)', role: fr ? 'Propriétaire' : 'Owner',
            industry: a?.place?.type || '', phone: '', city: a?.place?.city || lead.city || '', website: a?.presence?.url || '', difficulty: 'medium', difficultyLabel: fr ? 'Réaliste' : 'Realistic', lang, voice: 'onyx', avatarIcon: 'storefront',
            auditHighlights: brakes.map(b => b.title[lang]).join(', '), objective: fr ? 'Faire dire le besoin et fixer une démo de 15 minutes.' : 'Let them voice the need and book a 15-minute demo.',
            firstMessage: fr ? 'Oui allô ?' : 'Hello?',
            personaPrompt: `${fr ? 'Tu joues le propriétaire fictif de cette entreprise' : 'You play the fictional owner of this business'}: ${lead.business_name} (${a?.place?.type || ''}, ${a?.place?.city || lead.city || ''}). ${fr ? 'Occupé, poli, un peu sceptique. Tu ne connais pas les détails techniques. Réponds en français québécois.' : 'Busy, polite, a bit skeptical. You do not know technical details. Answer in English.'}\n${fr ? 'Situation réelle de ton entreprise en ligne' : 'Real online situation of your business'}:\n${(a?.call?.brief || []).map(b => `- ${b}`).join('\n')}\n${fr ? 'Objections possibles : déjà quelqu’un, pas le temps, envoyez un courriel, combien ça coûte.' : 'Possible objections: already have someone, no time, send an email, how much is it.'}`
        }
    });
}
