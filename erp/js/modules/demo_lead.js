// Demo ↔ lead (prospect) link in the ERP: chip on the demo card, picker (suggestions, search, create the lead),
// "open in cold calling". Backend: erp/backend/demos/leadlink.js.
import { db, auth } from '../firebase-config.js';
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(path, opts = {}) {
    const res = await fetch(`${API_BASE}/api/demos${path}`, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}`, ...(opts.headers || {}) } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error(j.error || `HTTP ${res.status}`);
    return j;
}

const STATUS = { APPROVED: L('À appeler', 'To call'), CONTACT_QUEUED: L('À appeler', 'To call'), CONTACTED: L('Contacté', 'Contacted'), Contacted: L('Contacté', 'Contacted'), INTERESTED: L('Intéressé', 'Interested'), CALLBACK: L('À rappeler', 'Call back'), MEETING_SCHEDULED: L('RDV prévu', 'Meeting set'), MEETING_BOOKED: L('RDV prévu', 'Meeting set'), NOT_INTERESTED: L('Pas intéressé', 'Not interested'), REJECTED: L('Rejeté', 'Rejected'), ARCHIVED: L('Archivé', 'Archived') };
export const leadStatusLabel = (s) => STATUS[s] || s || '';

/** Lead details of the linked demos: { leadId: { name, status, last_call_outcome, call_count, ... } } */
export async function loadLeadInfo(demos) {
    const ids = [...new Set(demos.map(d => d.leadId).filter(Boolean))];
    const out = {};
    await Promise.all(ids.map(async id => { try { const s = await getDoc(doc(db, 'leads', id)); if (s.exists()) out[id] = { id, ...s.data() }; } catch (_) { } }));
    return out;
}

export function leadChip(demo, info) {
    const l = demo.leadId && info[demo.leadId];
    if (!l) return `<span class="dc-chip muted" onclick="event.stopPropagation(); window.openDemoLead('${demo.id}')" style="cursor:pointer" title="${esc(L('Relier cette démo à un prospect (lead)', 'Link this demo to a prospect (lead)'))}"><span class="material-icons">person_add</span>${L('Lier un prospect', 'Link a prospect')}</span>`;
    const calls = l.call_count ? ` · ${l.call_count} ${L('appel(s)', 'call(s)')}` : '';
    return `<span class="dc-chip gold" onclick="event.stopPropagation(); window.openDemoLead('${demo.id}')" style="cursor:pointer" title="${esc(L('Prospect lié — cliquer pour gérer ou appeler', 'Linked prospect — click to manage or call'))}"><span class="material-icons">person</span>${L('Prospect', 'Prospect')} · ${esc(leadStatusLabel(l.last_call_outcome || l.status))}${calls}</span>`;
}

/** Opens the lead in Cold calling (the call panel, transcript, qualification). */
export function openLeadInCall(leadId) {
    try { sessionStorage.setItem('ccOpenLead', leadId); } catch (_) { }
    location.hash = '#coldcall';
}
window.openLeadInCall = openLeadInCall;

/** Asks the server to link the best sure match (after a demo is created). leadId given → linked directly. */
export async function autoLinkDemo(demoId, leadId = null) {
    try { return leadId ? await api(`/${demoId}/lead`, { method: 'POST', body: JSON.stringify({ leadId }) }) : await api(`/${demoId}/lead/auto`, { method: 'POST' }); }
    catch (e) { console.warn('[Demo lead] auto link', e.message); return null; }
}

/** Picker: current lead, suggestions (same site / phone / name), search, create the lead from the demo. */
export function openDemoLead(demoId, { demo = {}, info = {}, onChange } = {}) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px';
    wrap.innerHTML = `<div class="card" style="width:min(600px,100%);max-height:88vh;overflow:auto;padding:18px;background:var(--bg-card)">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:2px"><span class="material-icons" style="color:var(--gold)">person_search</span><h3 style="margin:0;font-size:1.1rem">${L('Prospect de la démo', 'Demo prospect')}</h3></div>
        <div class="text-muted" style="font-size:.82rem;margin-bottom:12px">${esc(demo.clinicName || '')}</div>
        <div data-cur></div>
        <input data-q class="form-input" placeholder="${esc(L('Chercher un lead par nom…', 'Search a lead by name…'))}" style="width:100%;margin:10px 0 8px">
        <div data-list style="font-size:.85rem;color:var(--text-muted)">${L('Chargement…', 'Loading…')}</div>
        <div style="display:flex;justify-content:space-between;gap:8px;margin-top:14px;flex-wrap:wrap">
            <button class="btn btn-secondary btn-sm" data-create><span class="material-icons" style="font-size:16px">add</span> ${L('Créer le lead depuis la démo', 'Create the lead from the demo')}</button>
            <button class="btn btn-secondary btn-sm" data-close>${L('Fermer', 'Close')}</button>
        </div>
        <div data-msg style="color:var(--danger);font-size:.8rem;margin-top:6px"></div>
    </div>`;
    document.body.appendChild(wrap);
    const $ = (s) => wrap.querySelector(s);
    const close = () => wrap.remove();
    $('[data-close]').onclick = close;
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    const msg = (t) => { $('[data-msg]').textContent = t || ''; };
    let current = demo.leadId || null;

    const paintCur = () => {
        const l = current && info[current];
        $('[data-cur]').innerHTML = current ? `<div style="display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--gold);border-radius:8px;background:rgba(223,165,58,.06)">
            <span class="material-icons" style="color:var(--gold)">link</span>
            <div style="flex:1;min-width:0"><b>${esc(l?.business_name || L('Lead lié', 'Linked lead'))}</b><div class="text-muted" style="font-size:.78rem">${esc([l?.city, leadStatusLabel(l?.status), l?.last_call_outcome ? `${L('dernier appel', 'last call')} : ${leadStatusLabel(l.last_call_outcome)}` : ''].filter(Boolean).join(' · '))}</div></div>
            <button class="btn btn-primary btn-sm" data-call><span class="material-icons" style="font-size:16px">call</span> ${L('Ouvrir dans Cold calling', 'Open in Cold calling')}</button>
            <button class="btn btn-secondary btn-sm" data-unlink title="${esc(L('Délier', 'Unlink'))}"><span class="material-icons" style="font-size:16px">link_off</span></button>
        </div>` : `<div class="text-muted" style="font-size:.85rem">${L('Aucun prospect lié. Choisissez un lead ci-dessous ou créez-le.', 'No linked prospect. Pick a lead below or create it.')}</div>`;
        $('[data-call]')?.addEventListener('click', () => { close(); openLeadInCall(current); });
        $('[data-unlink]')?.addEventListener('click', () => set(null));
    };
    const set = async (leadId) => {
        msg('');
        try {
            const r = await api(`/${demoId}/lead`, { method: 'POST', body: JSON.stringify({ leadId }) });
            current = r.leadId;
            if (current && !info[current]) { const s = await getDoc(doc(db, 'leads', current)); if (s.exists()) info[current] = { id: current, ...s.data() }; }
            paintCur(); load($('[data-q]').value);
            onChange && onChange(current);
        } catch (e) { msg(e.message); }
    };
    let seq = 0;
    const load = async (q = '') => {
        const my = ++seq;
        try {
            const r = await api(`/${demoId}/lead-candidates?q=${encodeURIComponent(q)}`);
            if (my !== seq) return;
            const rows = (r.candidates || []).filter(c => c.id !== current);
            $('[data-list]').innerHTML = rows.length ? rows.map(c => `<div style="display:flex;align-items:center;gap:10px;padding:8px 6px;border-bottom:1px solid var(--border)">
                <div style="flex:1;min-width:0"><div style="color:var(--text-main)">${esc(c.name || L('(sans nom)', '(no name)'))}</div>
                <div style="font-size:.76rem">${esc([c.city, leadStatusLabel(c.status), c.website ? c.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : ''].filter(Boolean).join(' · '))}${c.why?.length && c.score ? ` · <span style="color:var(--gold)">${L('même', 'same')} ${esc(c.why.join(', '))}</span>` : ''}${c.demoId ? ` · ${L('déjà lié à une autre démo', 'already linked to another demo')}` : ''}</div></div>
                <button class="btn btn-secondary btn-sm" data-pick="${esc(c.id)}">${L('Lier', 'Link')}</button></div>`).join('')
                : `<div style="padding:6px 0">${q ? L('Aucun lead trouvé.', 'No lead found.') : L('Aucune correspondance automatique (site, téléphone, nom). Cherchez par nom ou créez le lead.', 'No automatic match (site, phone, name). Search by name or create the lead.')}</div>`;
            $('[data-list]').querySelectorAll('[data-pick]').forEach(b => b.onclick = () => set(b.dataset.pick));
        } catch (e) { $('[data-list]').innerHTML = `<span style="color:var(--danger)">${esc(e.message)}</span>`; }
    };
    let tmr;
    $('[data-q]').addEventListener('input', (e) => { clearTimeout(tmr); tmr = setTimeout(() => load(e.target.value.trim()), 250); });
    $('[data-create]').onclick = async () => {
        const btn = $('[data-create]');
        btn.disabled = true; msg('');
        try {
            const r = await api(`/${demoId}/lead/create`, { method: 'POST' });
            current = r.leadId;
            const s = await getDoc(doc(db, 'leads', current)); if (s.exists()) info[current] = { id: current, ...s.data() };
            paintCur(); load(); onChange && onChange(current);
            window.showToast?.(L('Lead créé et lié. Il apparaît dans Cold calling.', 'Lead created and linked. It shows in Cold calling.'), 'success');
        } catch (err) { msg(err.message); }
        btn.disabled = false;
    };
    paintCur(); load();
}
