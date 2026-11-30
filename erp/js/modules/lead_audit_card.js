// Complete audit of a lead, shown in the leads module: scores, main brakes, launch, report, open in cold calling.
import { db } from '../firebase-config.js';
import { doc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { api } from './coldcall_live.js?v=8';
import { report } from './coldcall_audit.js?v=10';
import { erpAlert } from '../services/uiService.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SCORES = [['technical', 'Vitesse'], ['seo', 'SEO'], ['keywords', 'Mots-clés'], ['local', 'Google'], ['mobile', 'Mobile']];
const color = (n) => (n == null ? '#94a3b8' : n >= 80 ? '#22c55e' : n >= 50 ? '#f59e0b' : '#ef4444');
let stop = null;

export function mountLeadAudit(host, lead) {
    stop?.();
    if (!host || !lead?.id) return;
    let audit = null, auditId = '', fa = lead.full_audit || null, off = false;
    const lang = lead.preferredLanguage === 'fr' ? 'fr' : 'en';
    const un = [];
    stop = () => { off = true; un.forEach(u => u()); };
    const b = (act, icon, txt, primary) => `<button type="button" class="btn btn-sm ${primary ? 'btn-primary' : ''}" data-a="${act}" style="display:inline-flex;align-items:center;gap:4px;font-size:.75rem"><span class="material-icons" style="font-size:14px">${icon}</span>${esc(txt)}</button>`;
    const draw = () => {
        if (off) return;
        if (!host.isConnected) return stop();
        const busy = ['queued', 'running'].includes(fa?.status), ok = audit && audit.version >= 3;
        host.innerHTML = `${ok && audit.kind === 'site' ? `<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-bottom:10px;text-align:center">${SCORES.map(([k, l]) => `<div><b style="font-size:1.1rem;color:${color(audit.scores?.[k])}">${audit.scores?.[k] ?? '–'}</b><div class="text-xs text-muted">${l}</div></div>`).join('')}</div>` : ''}
            ${ok ? (audit.call?.brakes || []).map(x => `<div class="text-xs" style="margin-bottom:4px">• ${esc(x.title?.fr)}</div>`).join('') || '<div class="text-xs text-muted">Aucun frein prouvé.</div>' : `<div class="text-xs text-muted">${audit ? 'Audit fait avec l’ancienne version : à refaire.' : 'Pas encore d’audit complet.'}</div>`}
            ${busy ? '<div class="text-xs text-info" style="margin-top:6px">Audit en cours (2 à 3 minutes)…</div>' : fa?.status === 'error' ? `<div class="text-xs text-danger" style="margin-top:6px">Échec de l’audit : ${esc(fa.error)}</div>` : ''}
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">${busy ? '' : b('run', 'travel_explore', audit ? 'Refaire l’audit' : 'Audit complet', !audit)}${ok ? b('report', 'description', 'Rapport') : ''}${b('call', 'call', 'Fiche d’appel')}</div>`;
    };
    // Site that refuses to be displayed here: its screenshot, taken by the audit, instead of a grey page
    const preview = () => {
        const shot = audit?.shots?.mobile, frame = document.querySelector('#iframe-wrapper iframe');
        if (off || !host.isConnected || audit?.site?.frameable !== false || !/^https:\/\//.test(shot || '') || !frame) return;
        const img = document.createElement('img');
        img.src = shot; img.alt = 'Capture mobile'; img.style.cssText = 'width:100%;height:100%;object-fit:cover;object-position:top;display:block;background:#fff';
        if (frame.previousElementSibling?.dataset?.auditShot) return;
        img.dataset.auditShot = '1'; frame.style.display = 'none'; frame.before(img); // the frame stays for the other preview buttons
    };
    host.onclick = async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        try {
            if (a === 'run') { e.target.closest('button').disabled = true; await api('/audits', { method: 'POST', body: JSON.stringify({ leadId: lead.id }) }); }
            if (a === 'report') report(audit, lead, lang, document.getElementById('audit-modal-host'));
            if (a === 'call') { try { sessionStorage.setItem('ccOpenLead', lead.id); } catch (_) { } location.hash = '#coldcall'; }
        } catch (x) { erpAlert(x.message); draw(); }
    };
    un.push(onSnapshot(doc(db, 'leads', lead.id), async (s) => {
        if (off || !s.exists()) return;
        fa = s.data().full_audit || null;
        draw();
        const id = fa?.doneId || '';
        if (!id || id === auditId) return;
        auditId = id;
        const d = await getDoc(doc(db, 'lead_audits', id)).catch(() => null);
        if (!off && auditId === id && d?.exists()) { audit = { id, ...d.data() }; draw(); preview(); }
    }, (e) => console.warn('Audit:', e.message)));
    draw();
}
