// Cold call panel: calls the prospect through the ERP (Twilio rings your cell, then dials the prospect),
// live transcript, qualification questions filled in by the AI, coaching, then summary + follow-up after the call.
// Backend: erp/backend/coldcall/index.js (cc_calls/{id} + segments).
import { db, auth } from '../firebase-config.js';
import { collection, query, where, getDocs, getDoc, doc, onSnapshot, orderBy, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { erpConfirm } from '../services/uiService.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { } } };
async function api(path, opts = {}) {
    const res = await fetch(`${API_BASE}/api/coldcall${path}`, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}`, ...(opts.headers || {}) } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error(j.error || `Erreur ${res.status}`);
    return j;
}

const STATUS = {
    'ringing-me': 'Votre cellulaire sonne… répondez pour lancer l’appel',
    'me-ringing': 'Votre cellulaire sonne… répondez pour lancer l’appel',
    'me-initiated': 'Appel en préparation…',
    dialing: 'Composition du numéro du prospect…',
    connected: 'En ligne avec le prospect',
    ended: 'Appel terminé',
    failed: 'Échec de l’appel',
    'me-busy': 'Votre ligne était occupée', 'me-no-answer': 'Vous n’avez pas répondu', 'me-failed': 'Impossible de joindre votre cellulaire', 'me-canceled': 'Appel annulé'
};
const OUTCOMES = { INTERESTED: 'Intéressé', CALLBACK: 'Rappeler', NOT_INTERESTED: 'Pas intéressé', VOICEMAIL: 'Boîte vocale', WRONG_NUMBER: 'Mauvais numéro', NO_ANSWER: 'Pas de réponse' };
const isLive = (s) => ['ringing-me', 'me-ringing', 'me-initiated', 'me-in-progress', 'dialing', 'connected'].includes(s);

let unsub = [];
let questionsCache = null;
const stopListening = () => { unsub.forEach(f => { try { f(); } catch (_) { } }); unsub = []; };

const CSS = `
.ccl{border:1px solid var(--gold-dim,#5a4520);border-radius:10px;background:rgba(223,165,58,.04);padding:12px;margin-bottom:1rem}
.ccl-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ccl input,.ccl select{background:var(--bg-dark);color:var(--text-main);border:1px solid var(--border);border-radius:6px;padding:7px 9px;font-size:.85rem}
.ccl-call{background:#16a34a;border:0;color:#fff;border-radius:8px;padding:9px 16px;font-weight:700;cursor:pointer;display:inline-flex;gap:6px;align-items:center}
.ccl-call:disabled{opacity:.5;cursor:default}
.ccl-hang{background:#dc2626}
.ccl-status{font-size:.85rem;color:var(--text-muted);display:flex;align-items:center;gap:6px}
.ccl-dot{width:9px;height:9px;border-radius:50%;background:#888}
.ccl-dot.on{background:#16a34a;box-shadow:0 0 0 0 rgba(22,163,74,.6);animation:cclp 1.4s infinite}
@keyframes cclp{70%{box-shadow:0 0 0 8px rgba(22,163,74,0)}100%{box-shadow:0 0 0 0 rgba(22,163,74,0)}}
.ccl-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:12px;margin-top:12px}
@media(max-width:1100px){.ccl-grid{grid-template-columns:1fr}}
.ccl-box{background:var(--bg-card);border:1px solid var(--border);border-radius:8px;padding:10px;min-height:60px}
.ccl-h{font-size:.7rem;text-transform:uppercase;letter-spacing:1px;color:var(--text-muted);margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:6px}
.ccl-tr{max-height:300px;overflow-y:auto;font-size:.88rem;line-height:1.45;display:flex;flex-direction:column;gap:5px}
.ccl-l{padding:5px 8px;border-radius:8px;max-width:92%}
.ccl-l.me{align-self:flex-end;background:rgba(96,165,250,.13)}
.ccl-l.prospect{align-self:flex-start;background:rgba(223,165,58,.13)}
.ccl-l.partial{opacity:.6;font-style:italic}
.ccl-l b{font-size:.68rem;display:block;opacity:.7;font-weight:600}
.ccl-q{display:flex;gap:7px;align-items:flex-start;padding:5px 4px;border-radius:6px;font-size:.84rem;cursor:pointer}
.ccl-q:hover{background:rgba(255,255,255,.04)}
.ccl-q .material-icons{font-size:1.05rem;color:var(--text-muted);margin-top:1px}
.ccl-q.done .material-icons{color:#16a34a}
.ccl-q.next{outline:1px solid var(--gold);background:rgba(223,165,58,.08)}
.ccl-q small{display:block;color:#93c5fd;font-size:.78rem}
.ccl-coach{border-left:3px solid var(--gold);padding:6px 9px;margin-bottom:8px;font-size:.85rem;background:rgba(223,165,58,.06);border-radius:4px}
.ccl-sum{white-space:pre-wrap;font-size:.88rem;line-height:1.5}
.ccl-btn{background:transparent;border:1px solid var(--border);color:var(--text-main);border-radius:6px;padding:5px 9px;font-size:.78rem;cursor:pointer}
.ccl-btn:hover{border-color:var(--gold);color:var(--gold)}
.ccl-pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:.72rem;font-weight:700;background:rgba(255,255,255,.08)}
.ccl-hist{font-size:.8rem;display:flex;flex-direction:column;gap:4px;margin-top:6px}
.ccl-hist div{cursor:pointer;padding:4px 6px;border-radius:5px}.ccl-hist div:hover{background:rgba(255,255,255,.05)}
.ccl textarea{width:100%;background:var(--bg-dark);color:var(--text-main);border:1px solid var(--border);border-radius:6px;padding:7px;font-size:.84rem;font-family:inherit}
`;

async function loadQuestions(lead) {
    if (!questionsCache) questionsCache = (await api('/qualification')).config;
    return [...(questionsCache.general || []), ...((questionsCache.byCategory || {})[lead.lead_quality_category] || [])];
}

/** Mounts the call panel for a lead in `host` (an element of the cold call workspace). */
export async function mountCallPanel(host, lead) {
    stopListening();
    if (!document.getElementById('ccl-css')) { const s = document.createElement('style'); s.id = 'ccl-css'; s.textContent = CSS; document.head.appendChild(s); }
    const phone = lead.dm_phone || lead.phone || '';
    const defLang = store.get('ccLang:' + lead.id) || (/\b(QC|Qu[ée]bec)\b/i.test(`${lead.address || ''} ${lead.province || ''} ${lead.state || ''}`) || lead.language === 'fr' ? 'fr' : 'en');
    host.innerHTML = `<div class="ccl">
        <div data-demo style="margin-bottom:10px"></div>
        <div class="ccl-row" style="justify-content:space-between">
            <div class="ccl-row">
                <button class="ccl-call" data-call ${phone ? '' : 'disabled'}><span class="material-icons" style="font-size:1.1rem">call</span> Appeler ${esc(phone || '(pas de numéro)')}</button>
                <select data-lang title="Langue de l’appel (transcription)"><option value="fr" ${defLang === 'fr' ? 'selected' : ''}>Français</option><option value="en" ${defLang === 'en' ? 'selected' : ''}>English</option></select>
                <span class="ccl-status"><span class="ccl-dot" data-dot></span><span data-status>Prêt</span> <span data-timer></span></span>
            </div>
            <div class="ccl-row">
                <label style="font-size:.75rem;color:var(--text-muted)">Mon cellulaire</label>
                <input data-me placeholder="+1 514 555 1234" style="width:150px" value="${esc(store.get('ccMyPhone'))}">
            </div>
        </div>
        <div data-err style="color:var(--danger);font-size:.8rem;margin-top:6px;display:none"></div>
        <div class="ccl-grid">
            <div class="ccl-box"><div class="ccl-h"><span>Transcription en direct</span><span data-rec></span></div><div class="ccl-tr" data-tr><div style="color:var(--text-muted);font-size:.82rem">La transcription apparaît ici pendant l’appel. L’ERP fait sonner votre cellulaire, puis compose le prospect.</div></div></div>
            <div class="ccl-box"><div class="ccl-h"><span>Questions de qualification</span><button class="ccl-btn" data-editq title="Modifier les questions">Modifier</button></div><div data-coach></div><div data-qs><div style="color:var(--text-muted);font-size:.82rem">Chargement…</div></div></div>
        </div>
        <div data-after></div>
        <div data-hist class="ccl-hist"></div>
    </div>`;
    const $ = (s) => host.querySelector(s);
    const state = { questions: [], qa: { ...(lead.qualification || {}) }, coach: {}, callId: null, call: null };

    const renderQs = () => {
        const box = $('[data-qs]');
        if (!box) return;
        box.innerHTML = state.questions.map(x => {
            const a = state.qa[x.id] || {};
            return `<div class="ccl-q ${a.done ? 'done' : ''} ${state.coach.next === x.id ? 'next' : ''}" data-q="${esc(x.id)}" title="Cliquer pour marquer comme répondu / non répondu">
                <span class="material-icons">${a.done ? 'check_circle' : 'radio_button_unchecked'}</span>
                <div>${esc(x.fr)}${a.answer ? `<small>${esc(a.answer)}</small>` : ''}</div></div>`;
        }).join('') || '<div style="color:var(--text-muted);font-size:.82rem">Aucune question.</div>';
        const c = state.coach || {};
        $('[data-coach]').innerHTML = (c.objection || c.tip) ? `<div class="ccl-coach">${c.objection ? `<div><b>Objection :</b> ${esc(c.objection)}</div>${c.reply ? `<div style="margin-top:3px">💬 ${esc(c.reply)}</div>` : ''}` : ''}${c.tip ? `<div style="margin-top:3px;color:var(--text-muted)">💡 ${esc(c.tip)}</div>` : ''}</div>` : '';
    };
    // Manual tick: saved on the lead (and on the call while it runs)
    $('[data-qs]').addEventListener('click', async (e) => {
        const el = e.target.closest('[data-q]'); if (!el) return;
        const id = el.dataset.q, cur = state.qa[id] || {};
        state.qa[id] = { ...cur, done: !cur.done, at: new Date().toISOString() };
        renderQs();
        try {
            await updateDoc(doc(db, 'leads', lead.id), { [`qualification.${id}`]: state.qa[id] });
            if (state.callId) await updateDoc(doc(db, 'cc_calls', state.callId), { [`qa.${id}`]: { answer: state.qa[id].answer || '', done: state.qa[id].done } });
        } catch (err) { console.warn('qualification save', err); }
    });
    $('[data-editq]').addEventListener('click', () => editQuestions(lead, async () => { state.questions = await loadQuestions(lead); renderQs(); }));
    $('[data-lang]').addEventListener('change', (e) => store.set('ccLang:' + lead.id, e.target.value));

    let timer = null;
    const setStatus = (call) => {
        const st = call?.status || '';
        $('[data-status]').textContent = STATUS[st] || (st ? st : 'Prêt');
        $('[data-dot]').classList.toggle('on', st === 'connected');
        const btn = $('[data-call]');
        if (isLive(st)) { btn.classList.add('ccl-hang'); btn.innerHTML = '<span class="material-icons" style="font-size:1.1rem">call_end</span> Raccrocher'; }
        else { btn.classList.remove('ccl-hang'); btn.innerHTML = `<span class="material-icons" style="font-size:1.1rem">call</span> ${state.call ? 'Rappeler' : 'Appeler'} ${esc(phone)}`; }
        clearInterval(timer);
        if (st === 'connected' && call.connectedAt) {
            const t0 = Date.parse(call.connectedAt);
            const tick = () => { const s = Math.max(0, Math.round((Date.now() - t0) / 1000)); const el = $('[data-timer]'); if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; else clearInterval(timer); };
            tick(); timer = setInterval(tick, 1000);
        } else if (call?.duration) $('[data-timer]').textContent = `${Math.floor(call.duration / 60)}:${String(call.duration % 60).padStart(2, '0')}`;
        else $('[data-timer]').textContent = '';
    };

    const renderTranscript = (segs, live) => {
        const tr = $('[data-tr]'); if (!tr) return;
        const atBottom = tr.scrollHeight - tr.scrollTop - tr.clientHeight < 40;
        const who = (w) => w === 'me' ? 'Vous' : 'Prospect';
        tr.innerHTML = segs.map(s => `<div class="ccl-l ${s.who}"><b>${who(s.who)}</b>${esc(s.text)}</div>`).join('')
            + ['me', 'prospect'].filter(w => live?.[w]).map(w => `<div class="ccl-l ${w} partial"><b>${who(w)}</b>${esc(live[w])}</div>`).join('')
            || '<div style="color:var(--text-muted);font-size:.82rem">En attente de paroles…</div>';
        if (atBottom) tr.scrollTop = tr.scrollHeight;
    };

    const renderAfter = (call) => {
        const box = $('[data-after]'); if (!box) return;
        $('[data-rec]').innerHTML = call.recordingUrl ? '<span class="ccl-pill">● enregistré</span>' : (call.status === 'connected' ? '<span class="ccl-pill" style="color:#f87171">● REC</span>' : '');
        if (isLive(call.status) || !call.status) { box.innerHTML = ''; return; }
        if (call.summaryStatus === 'running' || (!call.summaryStatus && call.prospectAnswered)) { box.innerHTML = `<div class="ccl-box" style="margin-top:12px;color:var(--text-muted);font-size:.85rem">⏳ Résumé de l’appel en préparation (après l’enregistrement, ~30 s)…</div>`; return; }
        if (!call.summary && !call.recordingUrl) { box.innerHTML = call.summaryStatus === 'error' ? `<div class="ccl-box" style="margin-top:12px;color:var(--danger);font-size:.85rem">Résumé impossible : ${esc(call.summaryError || '')}</div>` : ''; return; }
        const f = call.followup || {}, na = call.nextAction || {};
        box.innerHTML = `<div class="ccl-box" style="margin-top:12px">
            <div class="ccl-h"><span>Après l’appel</span><span>${call.fit != null ? `Adéquation <span class="ccl-pill">${call.fit}/100</span>` : ''}</span></div>
            ${call.recordingUrl ? `<audio controls preload="none" src="${esc(call.recordingUrl)}" style="width:100%;height:34px;margin-bottom:8px"></audio>` : ''}
            ${call.summary ? `<div class="ccl-sum">${esc(call.summary)}</div>` : ''}
            ${na.type && na.type !== 'none' ? `<div style="margin-top:8px;font-size:.85rem"><b>Prochaine étape :</b> ${esc(na.note)}${na.when ? ` — <span class="ccl-pill">${esc(new Date(na.when).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' }))}</span>` : ''}</div>` : ''}
            ${call.outcome ? `<div class="ccl-row" style="margin-top:10px"><span style="font-size:.82rem">Résultat suggéré : <span class="ccl-pill">${esc(OUTCOMES[call.outcome] || call.outcome)}</span></span>
                ${['INTERESTED', 'CALLBACK', 'NOT_INTERESTED'].includes(call.outcome) ? `<button class="ccl-btn" data-apply="${call.outcome}">Enregistrer ce résultat</button>` : ''}</div>` : ''}
            ${f.email || f.sms ? `<div style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:8px">
                ${f.email ? `<div><div class="ccl-h"><span>Courriel de suivi</span><button class="ccl-btn" data-copy="email">Copier</button></div><textarea rows="7" data-f="email">${esc((f.subject ? f.subject + '\n\n' : '') + f.email)}</textarea></div>` : ''}
                ${f.sms ? `<div><div class="ccl-h"><span>SMS de suivi</span><button class="ccl-btn" data-copy="sms">Copier</button></div><textarea rows="7" data-f="sms">${esc(f.sms)}</textarea></div>` : ''}
            </div>` : ''}
        </div>`;
        box.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => { navigator.clipboard.writeText(box.querySelector(`[data-f="${b.dataset.copy}"]`).value); b.textContent = 'Copié ✓'; setTimeout(() => b.textContent = 'Copier', 1500); }));
        const ap = box.querySelector('[data-apply]');
        if (ap) ap.addEventListener('click', () => { const notes = document.getElementById('cc-notes'); if (notes && call.summary && !notes.value.includes(call.summary.slice(0, 40))) { notes.value = (notes.value ? notes.value + '\n\n' : '') + call.summary; notes.dispatchEvent(new Event('input')); } window.logOutcome && window.logOutcome(ap.dataset.apply); });
    };

    // Follow one call (the one just started, or one picked in the history)
    const watch = (callId) => {
        stopListening();
        state.callId = callId;
        let segs = [], live = {};
        unsub.push(onSnapshot(doc(db, 'cc_calls', callId), (s) => {
            if (!host.isConnected) { stopListening(); return; }
            const call = s.data(); if (!call) return;
            state.call = call;
            if (Array.isArray(call.questions) && call.questions.length) state.questions = call.questions;
            state.qa = { ...state.qa, ...(call.qa || {}) };
            state.coach = isLive(call.status) ? (call.coach || {}) : {};
            live = call.live || {};
            setStatus(call); renderQs(); renderTranscript(segs, live); renderAfter(call);
            if (call.error) { const e = $('[data-err]'); e.textContent = call.error; e.style.display = 'block'; }
        }));
        unsub.push(onSnapshot(query(collection(db, 'cc_calls', callId, 'segments'), orderBy('seq')), (s) => { segs = s.docs.map(d => d.data()); renderTranscript(segs, live); }));
    };

    $('[data-call]').addEventListener('click', async () => {
        const err = $('[data-err]'); err.style.display = 'none';
        const btn = $('[data-call]');
        if (state.call && isLive(state.call.status)) {
            btn.disabled = true;
            try { await api(`/calls/${state.callId}/hangup`, { method: 'POST' }); } catch (e) { err.textContent = e.message; err.style.display = 'block'; }
            btn.disabled = false; return;
        }
        const me = $('[data-me]').value.trim();
        if (!me) { err.textContent = 'Indiquez votre numéro de cellulaire (l’ERP vous appelle d’abord).'; err.style.display = 'block'; $('[data-me]').focus(); return; }
        store.set('ccMyPhone', me);
        if (state.call && !(await erpConfirm(`Rappeler ${lead.business_name} ?`))) return;
        btn.disabled = true;
        try {
            const r = await api('/calls', { method: 'POST', body: JSON.stringify({ leadId: lead.id, myPhone: me, lang: $('[data-lang]').value }) });
            $('[data-tr]').innerHTML = '';
            watch(r.callId);
            loadHistory();
        } catch (e) { err.textContent = e.message; err.style.display = 'block'; }
        btn.disabled = false;
    });

    const loadHistory = async () => {
        try {
            const s = await getDocs(query(collection(db, 'cc_calls'), where('leadId', '==', lead.id)));
            const rows = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 8);
            const h = $('[data-hist]'); if (!h) return;
            h.innerHTML = rows.length ? `<div class="ccl-h" style="margin:8px 0 0;cursor:default">Appels précédents</div>` + rows.map(c => `<div data-c="${c.id}">${esc(new Date(c.createdAt).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' }))} · ${c.duration ? `${Math.floor(c.duration / 60)} min ${c.duration % 60} s` : '—'} ${c.outcome ? `<span class="ccl-pill">${esc(OUTCOMES[c.outcome] || c.outcome)}</span>` : ''} ${c.recordingUrl ? '🎧' : ''}${c.id === state.callId ? ' ←' : ''}</div>`).join('') : '';
            h.querySelectorAll('[data-c]').forEach(el => el.addEventListener('click', () => watch(el.dataset.c)));
            // A call still running (page reloaded during a call): follow it again
            if (!state.callId && rows[0] && isLive(rows[0].status) && Date.now() - Date.parse(rows[0].createdAt) < 2 * 3600e3) watch(rows[0].id);
        } catch (e) { console.warn('call history', e); }
    };

    // The prospect's web demo (linked in Démos web): visits, video, quote — or make one
    const paintDemo = async () => {
        const box = $('[data-demo]'); if (!box) return;
        let d = null;
        if (lead.demo_id) { try { const s = await getDoc(doc(db, 'demos', lead.demo_id)); if (s.exists()) d = { id: s.id, ...s.data() }; } catch (_) { } }
        if (!d) {
            box.innerHTML = `<div class="ccl-row" style="font-size:.82rem;color:var(--text-muted)"><span class="material-icons" style="font-size:1.05rem">web</span> ${'Pas encore de démo web pour ce prospect.'}
                <button class="ccl-btn" data-mkdemo><span class="material-icons" style="font-size:.95rem;vertical-align:-3px">auto_awesome</span> Créer une démo</button></div>`;
            box.querySelector('[data-mkdemo]').onclick = () => {
                try { sessionStorage.setItem('demoGenPrefill', JSON.stringify({ leadId: lead.id, url: lead.website || '', name: lead.business_name || '', city: lead.city || '' })); } catch (_) { }
                location.hash = '#demos';
            };
            return;
        }
        const tr = d.tracking || {};
        const url = `https://solutionsquasar.ca/d/${encodeURIComponent(d.slug || d.id)}`;
        const facts = [
            tr.siteVisits ? `site visité ${tr.siteVisits}×` : 'site pas encore visité',
            d.video?.status === 'done' ? `vidéo${tr.sends ? ` envoyée ${tr.sends}×` : ''}${tr.videoOpens ? `, vue ${tr.videoOpens}×` : ''}${tr.bestPct ? ` (${tr.bestPct} %)` : ''}` : '',
            tr.cta ? `a cliqué « Réserver » ${tr.cta}×` : ''
        ].filter(Boolean).join(' · ');
        box.innerHTML = `<div class="ccl-row" style="font-size:.82rem;background:rgba(255,255,255,.03);border:1px solid var(--border);border-radius:8px;padding:7px 10px">
            <span class="material-icons" style="font-size:1.05rem;color:var(--gold)">web</span>
            <span style="flex:1;min-width:0"><b>Démo web</b> · ${esc(facts)}</span>
            <a class="ccl-btn" href="${esc(url)}" target="_blank" rel="noopener" style="text-decoration:none">Ouvrir la démo ↗</a>
            <button class="ccl-btn" data-copydemo>Copier le lien</button></div>`;
        box.querySelector('[data-copydemo]').onclick = async (e) => { await navigator.clipboard.writeText(url).catch(() => { }); e.target.textContent = 'Copié ✓'; };
    };
    paintDemo();

    try { state.questions = await loadQuestions(lead); } catch (e) { $('[data-qs]').innerHTML = `<div style="color:var(--danger);font-size:.8rem">${esc(e.message)}</div>`; }
    renderQs();
    loadHistory();
}

// Editing the qualification questions (general + per lead category), in-page
async function editQuestions(lead, done) {
    const { config, defaults } = await api('/qualification');
    const cat = lead.lead_quality_category || 'OTHER';
    const toText = (list) => (list || []).map(x => `${x.id}: ${x.fr}${x.en && x.en !== x.fr ? ` | ${x.en}` : ''}`).join('\n');
    const parse = (txt) => txt.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
        const m = l.match(/^([\w-]{1,40}):\s*(.*)$/);
        const [fr, en] = (m ? m[2] : l).split('|').map(s => s.trim());
        return { id: m ? m[1] : `q_${Date.now().toString(36)}_${i}`, fr, en: en || fr };
    });
    const host = document.getElementById('cc-modal-container') || document.body;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
    wrap.innerHTML = `<div class="card" style="width:min(760px,100%);max-height:90vh;overflow:auto;padding:1.2rem">
        <div class="text-h" style="font-size:1.1rem;margin-bottom:4px">Questions de qualification</div>
        <div style="font-size:.8rem;color:var(--text-muted);margin-bottom:10px">Une question par ligne : <code>id: question en français | question in English</code>. L’IA les remplit pendant l’appel ; garder le même id conserve les réponses déjà notées.</div>
        <label style="font-size:.8rem">Toutes les entreprises</label>
        <textarea data-g rows="10" style="width:100%;background:var(--bg-dark);color:var(--text-main);border:1px solid var(--border);border-radius:6px;padding:8px;font-size:.82rem">${esc(toText(config.general))}</textarea>
        <label style="font-size:.8rem;margin-top:8px;display:block">En plus pour la catégorie <b>${esc(cat)}</b></label>
        <textarea data-c rows="4" style="width:100%;background:var(--bg-dark);color:var(--text-main);border:1px solid var(--border);border-radius:6px;padding:8px;font-size:.82rem">${esc(toText((config.byCategory || {})[cat]))}</textarea>
        <div style="display:flex;gap:8px;justify-content:space-between;margin-top:12px">
            <button class="btn" data-reset>Valeurs par défaut</button>
            <div style="display:flex;gap:8px"><button class="btn" data-cancel>Annuler</button><button class="btn btn-primary" data-save>Enregistrer</button></div>
        </div>
        <div data-msg style="font-size:.8rem;color:var(--danger);margin-top:6px"></div>
    </div>`;
    host.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.querySelector('[data-cancel]').onclick = close;
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.querySelector('[data-reset]').onclick = () => { wrap.querySelector('[data-g]').value = toText(defaults.general); wrap.querySelector('[data-c]').value = toText((defaults.byCategory || {})[cat]); };
    wrap.querySelector('[data-save]').onclick = async () => {
        try {
            await api('/qualification', { method: 'PUT', body: JSON.stringify({ general: parse(wrap.querySelector('[data-g]').value), byCategory: { ...(config.byCategory || {}), [cat]: parse(wrap.querySelector('[data-c]').value) } }) });
            questionsCache = null; close(); done && done();
        } catch (e) { wrap.querySelector('[data-msg]').textContent = e.message; }
    };
}

export const stopCallPanel = stopListening;
