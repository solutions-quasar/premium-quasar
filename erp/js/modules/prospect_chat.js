// Chat with a prospect from anywhere in the ERP (demo, lead card, quote): the same conversations as the Messages inbox.
// Nothing is sent without a click on Send. Also the demo of a lead on its card (link / open).
import { db, auth } from '../firebase-config.js';
import { collection, query, where, limit, doc, getDoc, getDocs, onSnapshot, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import '../services/uiService.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const SITE = 'https://solutionsquasar.ca';
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
async function api(path, method, body) {
    const res = await fetch(`${API_BASE}/api${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify(body || {}) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error(j.error || `HTTP ${res.status}`);
    return j;
}

const CHANNEL = { sms: 'SMS', whatsapp: 'WhatsApp', facebook: 'Messenger', instagram: 'Instagram', email: L('Courriel', 'Email') };
/** Same form as the numbers of the inbox: +1XXXXXXXXXX */
export function e164(p) {
    const raw = String(p || '').split(/ext|poste|x/i)[0].replace(/[^\d+]/g, '');
    const d = raw.replace(/\D/g, '');
    if (d.length === 10) return `+1${d}`;
    if (d.length === 11 && d[0] === '1') return `+${d}`;
    return raw.startsWith('+') && d.length >= 8 ? `+${d}` : '';
}
const STOP_RE = /^\s*(stop|stopall|arr[eê]te?r?|unsubscribe|cancel|quit|end|fin|d[eé]sabonn(er|ement|ez)(-moi)?)(\s+(svp|merci|please|thanks))?[\s.!?,]*$/i;
const START_RE = /^\s*(start|unstop|recommencer|r[eé]activer|subscribe|reprendre)[\s.!]*$/i;
export function optedOut(conv, lead = {}) {
    if (lead.smsOptOut || lead.doNotContact || conv?.optedOut) return true;
    let out = false;
    for (const m of conv?.messages || []) if (m.role === 'user') { if (STOP_RE.test(m.content || '')) out = true; else if (START_RE.test(m.content || '')) out = false; }
    return out;
}
async function leadById(id) {
    if (!id) return null;
    for (const c of ['leads', 'crm_leads']) { const s = await getDoc(doc(db, c, id)).catch(() => null); if (s?.exists()) return { id, ...s.data() }; }
    return null;
}

const CSS = `
.pc { position:fixed; right:18px; bottom:18px; width:min(400px,calc(100vw - 24px)); height:min(600px,calc(100dvh - 36px)); z-index:10050; display:flex; flex-direction:column; background:var(--bg-card,#121418); color:var(--text-main,#fff); border:1px solid var(--border,#2d3139); border-radius:14px; box-shadow:0 20px 60px rgba(0,0,0,.6); overflow:hidden; font-size:.9rem; }
.pc-h { display:flex; align-items:center; gap:8px; padding:11px 12px; border-bottom:1px solid var(--border,#2d3139); }
.pc-h > div { flex:1; min-width:0; } .pc-h b, .pc-h small { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; } .pc-h small { color:var(--text-muted,#94a3b8); font-size:.75rem; }
.pc button { font:inherit; cursor:pointer; } .pc button:disabled, .pc textarea:disabled { opacity:.5; cursor:not-allowed; }
.pc-i { background:none; border:0; color:var(--text-muted,#94a3b8); padding:6px; border-radius:8px; display:flex; } .pc-i:hover { color:var(--text-main,#fff); background:rgba(255,255,255,.06); } .pc-i .material-icons { font-size:19px; }
.pc-t { display:flex; gap:6px; padding:8px 12px 0; flex-wrap:wrap; align-items:center; }
.pc-c { border:1px solid var(--border,#2d3139); background:none; color:var(--text-muted,#94a3b8); border-radius:99px; padding:3px 10px; font-size:.75rem !important; } .pc-c.on { border-color:var(--gold,#dfa53a); color:var(--gold,#dfa53a); }
.pc-m { flex:1; overflow-y:auto; padding:12px; display:flex; flex-direction:column; gap:8px; }
.pc-b { max-width:84%; padding:8px 11px; border-radius:12px; background:rgba(255,255,255,.07); white-space:pre-wrap; overflow-wrap:anywhere; line-height:1.4; align-self:flex-start; } .pc-b.me { align-self:flex-end; background:rgba(223,165,58,.16); } .pc-b small { display:block; margin-top:3px; font-size:.68rem; color:var(--text-muted,#94a3b8); }
.pc-e { margin:auto; text-align:center; color:var(--text-muted,#94a3b8); padding:16px; line-height:1.5; }
.pc-f { border-top:1px solid var(--border,#2d3139); padding:10px 12px; display:flex; flex-direction:column; gap:8px; }
.pc-f textarea { width:100%; box-sizing:border-box; resize:none; height:72px; background:var(--bg-dark,#0d0f12); color:inherit; border:1px solid var(--border,#2d3139); border-radius:9px; padding:9px; font:inherit; font-size:16px; }
.pc-r { display:flex; gap:8px; align-items:center; } .pc-r small { flex:1; color:var(--text-muted,#94a3b8); font-size:.72rem; }
.pc-s { background:var(--gold,#dfa53a); color:#000; border:0; border-radius:9px; padding:8px 14px; font-weight:700; display:flex; gap:5px; align-items:center; } .pc-s .material-icons { font-size:16px; }
.pc-w { color:#fca5a5; font-size:.78rem; }
@media (max-width:680px) { .pc { right:0; bottom:0; left:0; width:100%; height:min(78dvh,620px); border-radius:16px 16px 0 0; padding-bottom:env(safe-area-inset-bottom); } }`;

const drafts = new Map(); // text being typed, per prospect
let open = null;

/**
 * Opens the chat panel. who: { leadId?, phone?, name?, company?, links?: [{ label, url }] }
 * The conversations are found by lead, then by phone number.
 */
export async function openProspectChat(who) {
    open?.close();
    if (!document.getElementById('pc-css')) { const s = document.createElement('style'); s.id = 'pc-css'; s.textContent = CSS; document.head.appendChild(s); }
    const root = document.createElement('div');
    root.className = 'pc';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', L('Discussion avec le prospect', 'Chat with the prospect'));
    document.body.appendChild(root);
    const unsubs = [], convs = new Map();
    let lead = null, phone = '', current = null, sending = false, error = '', closed = false, ready = false;
    const key = who.leadId || e164(who.phone) || who.company || who.name || '?';
    const $ = (s) => root.querySelector(s);
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.erp-modal-backdrop')) { e.stopPropagation(); e.preventDefault(); close(); } };
    // Escape closes the panel first, not the editor under it
    window.addEventListener('keydown', onKey, true);
    function close() { closed = true; unsubs.forEach(u => u()); window.removeEventListener('keydown', onKey, true); root.remove(); if (open?.root === root) open = null; }
    open = { root, close };

    const list = () => [...convs.values()].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    const title = () => who.company || lead?.business_name || who.name || L('Prospect', 'Prospect');
    root.innerHTML = `<div class="pc-h"><span class="material-icons" style="color:var(--gold,#dfa53a)">forum</span><div><b></b><small></small></div>
            <button type="button" class="pc-i" data-a="inbox" title="${esc(L('Ouvrir dans Messages', 'Open in Messages'))}" aria-label="${esc(L('Ouvrir dans Messages', 'Open in Messages'))}"><span class="material-icons">open_in_new</span></button>
            <button type="button" class="pc-i" data-a="close" title="${esc(L('Fermer', 'Close'))}" aria-label="${esc(L('Fermer', 'Close'))}"><span class="material-icons">close</span></button></div>
        <div class="pc-t"></div><div class="pc-m" aria-live="polite"></div>
        <div class="pc-f"><div class="pc-t" data-links style="padding:0"></div><textarea aria-label="${esc(L('Message', 'Message'))}"></textarea><div class="pc-w" hidden></div>
            <div class="pc-r"><small></small><button type="button" class="pc-c" data-a="suggest">${esc(L('Suggérer IA', 'AI suggestion'))}</button><button type="button" class="pc-s" data-a="send"><span class="material-icons">send</span>${esc(L('Envoyer', 'Send'))}</button></div></div>`;
    const ta = $('textarea');
    ta.value = drafts.get(key) || '';

    function links() {
        const out = [...(who.links || [])];
        if (lead?.demo_slug && !out.some(l => l.url.endsWith(`/d/${lead.demo_slug}`))) out.push({ label: L('Lien de la démo', 'Demo link'), url: `${SITE}/d/${lead.demo_slug}` });
        return out;
    }
    const channel = () => (current ? current.channel || 'sms' : 'sms');
    function blocked() {
        if (!ready) return L('Chargement…', 'Loading…');
        if (optedOut(current, lead || {})) return L('Ce prospect a demandé de ne plus recevoir de messages (STOP).', 'This prospect asked not to receive messages (STOP).');
        if (!current && !phone) return L('Aucun numéro de téléphone valide pour ce prospect.', 'No valid phone number for this prospect.');
        if (channel() === 'sms' && (lead?.phone_type === 'landline' || lead?.sms_eligible === false)) return L('Ligne fixe : SMS impossible.', 'Landline: no SMS possible.');
        return '';
    }
    function paintFoot() {
        const b = blocked(), w = $('.pc-w');
        w.hidden = !(b || error) || !ready; w.textContent = error || b;
        ta.disabled = !!b || sending;
        ta.placeholder = b || L(`Message par ${CHANNEL[channel()] || 'SMS'}…`, `Message by ${CHANNEL[channel()] || 'SMS'}…`);
        $('[data-a=send]').disabled = !!b || sending || !ta.value.trim();
        $('[data-a=suggest]').hidden = !current?.messages?.length;
        $('[data-a=suggest]').disabled = !!b || sending;
        const n = ta.value.length;
        $('.pc-r small').textContent = channel() === 'sms' && n ? `${n} ${L('car.', 'chars')}` : '';
    }
    function paint() {
        if (closed) return;
        const all = list();
        current = (current && convs.get(current.id)) || all[0] || null;
        $('.pc-h b').textContent = title();
        $('.pc-h small').textContent = [channel() === 'sms' ? phone || current?.phoneNumber : '', CHANNEL[channel()], current?.isTest ? 'TEST' : ''].filter(Boolean).join(' · ');
        const ai = current && `<button type="button" class="pc-c ${current.aiEnabled !== false ? 'on' : ''}" data-a="ai" style="margin-left:auto" title="${esc(L('Réponses automatiques de l’IA à ce prospect', 'Automatic AI replies to this prospect'))}">${esc(current.aiEnabled !== false ? L('IA active', 'AI on') : L('Manuel', 'Manual'))}</button>`;
        $('.pc-t').innerHTML = (all.length > 1 ? all.map(c => `<button type="button" class="pc-c ${c === current ? 'on' : ''}" data-conv="${esc(c.id)}">${esc(CHANNEL[c.channel || 'sms'] || c.channel)}</button>`).join('') : '') + (ai || '');
        $('[data-links]').innerHTML = links().map((l, i) => `<button type="button" class="pc-c" data-link="${i}" title="${esc(l.url)}">+ ${esc(l.label)}</button>`).join('');
        const msgs = (current?.messages || []).filter(m => m.role !== 'system');
        const when = (t) => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleString(L('fr-CA', 'en-CA'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
        const who_ = (m) => m.role === 'user' ? '' : m.author === 'human' || m.author === 'agent' ? L('Vous', 'You') : m.author === 'sequence' ? L('Séquence', 'Sequence') : L('IA', 'AI');
        const box = $('.pc-m');
        box.innerHTML = msgs.length ? msgs.map(m => `<div class="pc-b ${m.role === 'user' ? '' : 'me'}">${esc(m.content)}<small>${esc([who_(m), when(m.timestamp || m.created_at)].filter(Boolean).join(' · '))}</small></div>`).join('')
            : `<div class="pc-e">${esc(ready ? L('Aucun message avec ce prospect pour le moment.', 'No message with this prospect yet.') : L('Chargement…', 'Loading…'))}</div>`;
        box.scrollTop = box.scrollHeight;
        paintFoot();
        if (current?.unread && document.visibilityState === 'visible') updateDoc(doc(db, 'conversations', current.id), { unread: false }).catch(() => { });
    }
    const keep = (snapDoc) => {
        const d = snapDoc.data();
        if (!d || (!d.channel && d.agentId)) return;
        if (!CHANNEL[d.channel || 'sms']) return;
        convs.set(snapDoc.id, { ...d, id: snapDoc.id });
    };
    /** The first answer of each listener is awaited: no new thread may start while one could still be found. */
    const listen = (ref) => new Promise((done) => {
        unsubs.push(onSnapshot(ref, (s) => {
            if (s.docChanges) s.docChanges().forEach(c => (c.type === 'removed' ? convs.delete(c.doc.id) : keep(c.doc)));
            else if (s.exists()) keep(s);
            done(true); if (ready) paint();
        }, (e) => { console.warn('[Prospect chat]', e.message); done(false); }));
    });

    async function send() {
        const text = ta.value.trim();
        if (!text || sending || blocked()) return;
        sending = true; error = ''; paintFoot();
        try {
            let r;
            if (current) r = await api(`/sms/conversations/${encodeURIComponent(current.id)}/reply`, 'POST', { message: text });
            else r = await api('/sms/conversations/start', 'POST', { to: phone, message: text, clientName: who.name || lead?.dm_name || lead?.contact_name || lead?.business_name || who.company || null, companyName: who.company || lead?.business_name || null, leadId: who.leadId || null, channel: 'sms' });
            ta.value = ''; drafts.delete(key);
            window.showToast?.(r.test ? L('Conversation de test : rien n’a été envoyé.', 'Test conversation: nothing was sent.') : L('Message envoyé.', 'Message sent.'), r.test ? 'info' : 'success');
        } catch (e) { error = e.message; }
        sending = false;
        if (!closed) { paintFoot(); ta.focus(); }
    }
    ta.oninput = () => { drafts.set(key, ta.value); error = ''; paintFoot(); };
    ta.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } };
    root.onclick = async (e) => {
        const el = e.target.closest('button');
        if (!el) return;
        if (el.dataset.conv) { current = convs.get(el.dataset.conv); error = ''; return paint(); }
        if (el.dataset.link) {
            const l = links()[Number(el.dataset.link)];
            ta.value = [ta.value.trimEnd(), l.url].filter(Boolean).join(' '); drafts.set(key, ta.value); paintFoot(); return ta.focus();
        }
        const a = el.dataset.a;
        if (a === 'close') return close();
        if (a === 'send') return send();
        if (a === 'inbox') {
            const p = phone, c = current;
            // New tab: the editor under the panel keeps its unsaved changes
            const hash = c ? `#sms?id=${encodeURIComponent(c.id)}` : `#sms?leadId=${encodeURIComponent(who.leadId || '')}&phone=${encodeURIComponent(p)}&name=${encodeURIComponent(title())}`;
            window.open(location.pathname + hash, '_blank', 'noopener');
            return;
        }
        if (a === 'ai' && current) {
            el.disabled = true;
            try { await api(`/sms/conversations/${encodeURIComponent(current.id)}/toggle-ai`, 'PATCH', { aiEnabled: current.aiEnabled === false }); } catch (x) { error = x.message; }
            return paint();
        }
        if (a === 'suggest' && current) {
            const t = el.textContent; el.disabled = true; el.textContent = '…';
            try { const r = await api(`/sms/conversations/${encodeURIComponent(current.id)}/suggest-reply`, 'POST'); if (r.suggestion) { ta.value = r.suggestion; drafts.set(key, ta.value); } } catch (x) { error = x.message; }
            el.textContent = t; if (!closed) { paintFoot(); ta.focus(); }
        }
    };

    paint();
    lead = await leadById(who.leadId);
    if (closed) return;
    phone = e164(who.phone) || e164(lead?.dm_phone) || e164(lead?.phone) || e164(lead?.phone_number);
    const col = collection(db, 'conversations'), waits = [];
    if (who.leadId) waits.push(listen(query(col, where('leadId', '==', who.leadId), limit(10))));
    for (const p of new Set([phone, e164(lead?.phone), e164(lead?.phone_number), e164(lead?.dm_phone)].filter(Boolean))) {
        waits.push(listen(query(col, where('phoneNumber', '==', p), limit(10))));
        waits.push(listen(doc(db, 'conversations', `sms_${p.slice(1)}`))); // some old threads have no phone field
    }
    const okAll = (await Promise.all(waits)).every(Boolean);
    if (closed) return;
    ready = true;
    if (!okAll) error = L('Une partie des conversations n’a pas pu être lue.', 'Some conversations could not be read.');
    paint(); ta.focus();
}
window.openProspectChat = openProspectChat;

/** Lead card: its demo (open / link / unlink) and the chat button. */
export function mountLeadDemoChat(host, lead) {
    if (!host || !lead?.id) return;
    let demo = null, picking = false, demos = null, error = '';
    const url = () => `${SITE}/d/${demo.slug}`;
    const draw = () => {
        if (!host.isConnected) return;
        host.innerHTML = `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="material-icons" style="font-size:18px;color:var(--gold)">web</span>
            ${demo ? `<a href="${esc(url())}?staff=1" target="_blank" rel="noopener" style="flex:1;min-width:0;color:var(--text-main);font-size:.85rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(L('Démo', 'Demo'))} · ${esc(demo.clinicName || demo.slug)} ↗</a><button type="button" class="btn btn-xs" data-d="off" title="${esc(L('Délier la démo', 'Unlink the demo'))}"><span class="material-icons" style="font-size:14px">link_off</span></button>`
                : `<span class="text-xs text-muted" style="flex:1">${esc(L('Aucune démo liée', 'No linked demo'))}</span><button type="button" class="btn btn-xs" data-d="pick">${esc(L('Lier une démo', 'Link a demo'))}</button>`}
            <button type="button" class="btn btn-xs btn-primary" data-d="chat" style="display:inline-flex;align-items:center;gap:4px"><span class="material-icons" style="font-size:14px">forum</span>${esc(L('Discuter', 'Chat'))}</button></div>
            ${picking ? `<select class="form-input" data-sel style="width:100%;margin-top:8px;font-size:.85rem"><option value="">${esc(demos ? L('Choisir une démo…', 'Pick a demo…') : L('Chargement…', 'Loading…'))}</option>${(demos || []).map(d => `<option value="${esc(d.id)}">${esc(d.clinicName || d.slug)}${d.leadId ? esc(L(' (déjà liée à un autre prospect)', ' (already linked to another prospect)')) : ''}</option>`).join('')}</select>` : ''}
            ${error ? `<div class="text-xs text-danger" style="margin-top:5px">${esc(error)}</div>` : ''}`;
        const sel = host.querySelector('[data-sel]');
        if (sel) sel.onchange = () => sel.value && set(sel.value, lead.id);
    };
    async function set(demoId, leadId) {
        error = '';
        try {
            await api(`/demos/${encodeURIComponent(demoId)}/lead`, 'POST', { leadId });
            demo = leadId ? demos.find(d => d.id === demoId) : null;
            if (demo) demo.leadId = leadId;
            lead.demo_id = demo?.id || null; lead.demo_slug = demo?.slug || null; picking = false;
        } catch (e) { error = e.message; }
        draw();
    }
    host.onclick = async (e) => {
        const d = e.target.closest('[data-d]')?.dataset.d;
        if (d === 'chat') return openProspectChat({ leadId: lead.id, phone: document.getElementById('edit-phone')?.value || lead.phone, name: lead.dm_name || lead.contact_name || '', company: lead.business_name || lead.name || '' });
        if (d === 'off') { const id = demo.id; if (await window.erpConfirm(L('Délier cette démo du prospect ?', 'Unlink this demo from the prospect?'))) set(id, null); return; }
        if (d === 'pick') {
            picking = !picking; draw();
            if (picking && !demos) {
                try { demos = (await getDocs(collection(db, 'demos'))).docs.map(s => ({ id: s.id, slug: s.data().slug, clinicName: s.data().clinicName, leadId: s.data().leadId })).sort((a, b) => String(a.clinicName).localeCompare(String(b.clinicName))); }
                catch (x) { error = x.message; }
                draw();
            }
        }
    };
    draw();
    (async () => {
        try {
            if (lead.demo_id) { const s = await getDoc(doc(db, 'demos', lead.demo_id)); if (s.exists()) demo = { id: s.id, ...s.data() }; }
            else { const s = await getDocs(query(collection(db, 'demos'), where('leadId', '==', lead.id), limit(1))); if (!s.empty) demo = { id: s.docs[0].id, ...s.docs[0].data() }; }
        } catch (e) { error = e.message; }
        draw();
    })();
}

/** Chat from a quote: its lead, else the lead of its demo, else the client's phone. */
export async function openQuoteChat(q) {
    let leadId = q.leadId || null;
    if (!leadId && q.demoId) leadId = (await getDoc(doc(db, 'demos', q.demoId)).catch(() => null))?.data()?.leadId || null;
    return openProspectChat({
        leadId, phone: q.clientPhone, name: q.clientName || '', company: q.clientCompany || '',
        links: [
            ...(q.sentAt && (q.publicToken || q.number) ? [{ label: L('Lien de la soumission', 'Quote link'), url: `${SITE}/q/${q.number || q.publicToken}` }] : []),
            ...(q.demoLink?.url ? [{ label: L('Lien de la démo', 'Demo link'), url: q.demoLink.url }] : [])
        ]
    });
}
