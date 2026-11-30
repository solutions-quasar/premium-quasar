// Lead card, "Communications" tab: every exchange with the prospect in time order, live.
// SMS + email threads (conversations), calls and voicemails (sms_line_calls), sequence steps (sequence_instances).
// Read-only: the same Firestore documents as the Messages inbox (staff rule).
import { db } from '../firebase-config.js';
import { collection, query, where, limit, doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** +1XXXXXXXXXX, same form as the inbox */
function e164(p) {
    const raw = String(p || '').split(/ext|poste|x/i)[0].replace(/[^\d+]/g, '');
    const d = raw.replace(/\D/g, '');
    if (d.length === 10) return `+1${d}`;
    if (d.length === 11 && d[0] === '1') return `+${d}`;
    return raw.startsWith('+') && d.length >= 8 ? `+${d}` : '';
}
function ms(t) {
    if (!t) return NaN;
    if (typeof t.toDate === 'function') return t.toDate().getTime();
    if (typeof t.seconds === 'number') return t.seconds * 1000;
    return new Date(t).getTime();
}
const fmtTime = (t) => new Date(t).toLocaleString(L('fr-CA', 'en-CA'), { hour: '2-digit', minute: '2-digit' });
const fmtDay = (t) => new Date(t).toLocaleDateString(L('fr-CA', 'en-CA'), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtFull = (t) => new Date(t).toLocaleString(L('fr-CA', 'en-CA'), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const ICON = { sms: 'sms', email: 'mail', call: 'call', voicemail: 'voicemail' };
const CH_LABEL = () => ({ sms: 'SMS', email: L('Courriel', 'Email'), call: L('Appel', 'Call'), voicemail: L('Message vocal', 'Voicemail') });

function authorOf(m) {
    if (m.role === 'user') return { key: 'prospect', label: L('Prospect', 'Prospect') };
    const a = String(m.author || '').toLowerCase();
    if (a === 'sequence') return { key: 'sequence', label: L('Séquence', 'Sequence') };
    if (a === 'human' || a === 'agent') return { key: 'human', label: m.agentName || L('Humain', 'Human') };
    if (a === 'system') return { key: 'system', label: L('Système', 'System') };
    if (a === 'ai_followup') return { key: 'ai', label: L('IA · relance', 'AI · follow-up') };
    if (a === 'ai_soft_bump') return { key: 'ai', label: L('IA · rappel', 'AI · nudge') };
    if (a === 'ai_breakup') return { key: 'ai', label: L('IA · dernier message', 'AI · breakup') };
    return { key: 'ai', label: L('IA', 'AI') };
}

const CSS = `
.lc { display:flex; flex-direction:column; flex:1; min-height:0; }
.lc-bar { display:flex; align-items:center; gap:6px; flex-wrap:wrap; padding:10px 20px; border-bottom:1px solid var(--border); }
.lc-chip { border:1px solid var(--border); background:none; color:var(--text-muted); border-radius:99px; padding:3px 11px; font-size:.75rem; cursor:pointer; font-family:inherit; }
.lc-chip.on { border-color:var(--gold,#dfa53a); color:var(--gold,#dfa53a); }
.lc-chip b { font-weight:600; opacity:.75; margin-left:3px; }
.lc-open { margin-left:auto; display:inline-flex; align-items:center; gap:4px; font-size:.78rem; color:var(--gold,#dfa53a); text-decoration:none; }
.lc-open:hover { text-decoration:underline; } .lc-open .material-icons { font-size:15px; }
.lc-list { flex:1; overflow-y:auto; padding:14px 20px 30px; display:flex; flex-direction:column; gap:10px; }
.lc-day { align-self:center; font-size:.7rem; text-transform:uppercase; letter-spacing:.06em; color:var(--text-muted); padding:8px 0 2px; }
.lc-it { max-width:78%; align-self:flex-start; border:1px solid var(--border); background:rgba(255,255,255,.04); border-radius:12px; padding:9px 12px; }
.lc-it.out { align-self:flex-end; background:rgba(223,165,58,.09); border-color:rgba(223,165,58,.28); }
.lc-it.sys { align-self:center; max-width:90%; background:transparent; border-style:dashed; }
.lc-it.next { align-self:flex-end; background:transparent; border:1px dashed rgba(223,165,58,.55); opacity:.9; }
.lc-meta { display:flex; align-items:center; gap:6px; flex-wrap:wrap; font-size:.7rem; color:var(--text-muted); margin-bottom:5px; }
.lc-meta .material-icons { font-size:15px; }
.lc-ch { display:inline-flex; align-items:center; gap:3px; font-weight:700; color:var(--text-main); }
.lc-dir { display:inline-flex; align-items:center; gap:2px; }
.lc-tag { border-radius:5px; padding:0 6px; font-size:.66rem; font-weight:700; letter-spacing:.02em; background:rgba(255,255,255,.07); color:var(--text-main); }
.lc-tag.prospect { background:rgba(59,130,246,.18); color:#93c5fd; } .lc-tag.sequence { background:rgba(168,85,247,.18); color:#d8b4fe; }
.lc-tag.ai { background:rgba(16,185,129,.16); color:#6ee7b7; } .lc-tag.human { background:rgba(223,165,58,.2); color:#fcd34d; }
.lc-tag.warn { background:rgba(239,68,68,.18); color:#fca5a5; }
.lc-meta a { color:var(--text-muted); display:inline-flex; } .lc-meta a:hover { color:var(--gold,#dfa53a); }
.lc-subj { font-weight:700; font-size:.84rem; margin-bottom:3px; color:var(--text-main); }
.lc-txt { white-space:pre-wrap; overflow-wrap:anywhere; font-size:.84rem; line-height:1.45; color:var(--text-main); }
.lc-more { background:none; border:0; color:var(--gold,#dfa53a); font-size:.74rem; cursor:pointer; padding:4px 0 0; font-family:inherit; }
.lc-it audio { width:100%; height:34px; margin-top:6px; }
.lc-empty { margin:auto; text-align:center; color:var(--text-muted); font-size:.85rem; line-height:1.6; padding:30px; }
.lc-err { color:#fca5a5; font-size:.74rem; padding:6px 20px; }
@media (max-width:680px) { .lc-it { max-width:92%; } .lc-list, .lc-bar { padding-left:12px; padding-right:12px; } }`;

let active = null; // one card open at a time

/**
 * Mounts the timeline in host. onCount(n) is told the number of exchanges (for the tab badge).
 * Listeners stop when the host leaves the page or another lead is opened.
 */
export function mountLeadComms(host, lead, { onCount } = {}) {
    active?.stop();
    if (!host || !lead?.id) return;
    if (!document.getElementById('lc-css')) { const s = document.createElement('style'); s.id = 'lc-css'; s.textContent = CSS; document.head.appendChild(s); }

    const unsubs = [];
    const convs = new Map();      // conversations by id (merged from several queries)
    const convSrc = new Map();    // query key -> ids it returned
    const calls = new Map();
    const callSrc = new Map();
    const insts = new Map();
    const errors = new Map();
    const pending = new Set();
    const expanded = new Set();
    let filter = 'all', stopped = false, firstPaint = true;

    const stop = () => { if (stopped) return; stopped = true; unsubs.forEach(u => { try { u(); } catch (_) { } }); obs?.disconnect(); if (active?.host === host) active = null; };
    active = { host, stop };
    const overlay = document.getElementById('lead-detail-overlay');
    const obs = overlay ? new MutationObserver(() => { if (!host.isConnected) stop(); }) : null;
    obs?.observe(overlay, { childList: true });

    const phones = [...new Set([lead.phone, lead.phone_number, lead.dm_phone].map(e164).filter(Boolean))];
    const leadLang = lead.preferredLanguage || 'fr';

    // Merge several queries into one map: a query's snapshot replaces only the ids it returned before
    function listen(key, ref, store, src) {
        pending.add(key);
        unsubs.push(onSnapshot(ref, (snap) => {
            if (stopped) return;
            if (!host.isConnected) return stop();
            const ids = new Set();
            const docs = snap.docs ? snap.docs : (snap.exists() ? [snap] : []);
            for (const d of docs) { ids.add(d.id); store.set(d.id, { id: d.id, ...d.data() }); }
            for (const old of src.get(key) || []) {
                if (!ids.has(old) && ![...src.entries()].some(([k, v]) => k !== key && v.has(old))) store.delete(old);
            }
            src.set(key, ids);
            errors.delete(key); pending.delete(key);
            paint();
        }, (err) => {
            console.warn('[Lead comms]', key, err.message);
            errors.set(key, err.message); pending.delete(key);
            paint();
        }));
    }

    const conversations = collection(db, 'conversations');
    listen('conv:lead', query(conversations, where('leadId', '==', lead.id), limit(30)), convs, convSrc);
    for (const p of phones) {
        listen(`conv:doc:${p}`, doc(db, 'conversations', `sms_${p.slice(1)}`), convs, convSrc);
        listen(`conv:phone:${p}`, query(conversations, where('phoneNumber', '==', p), limit(10)), convs, convSrc);
    }
    const instSrc = new Map();
    listen('seq', query(collection(db, 'sequence_instances'), where('leadId', '==', lead.id), limit(10)), insts, instSrc);
    listen('calls:lead', query(collection(db, 'sms_line_calls'), where('leadId', '==', lead.id), limit(50)), calls, callSrc);
    for (const p of phones) listen(`calls:${p}`, query(collection(db, 'sms_line_calls'), where('from', '==', p), limit(50)), calls, callSrc);

    function build() {
        const items = [];
        const callTimes = [...calls.values()].map(c => ms(c.createdAt)).filter(t => !isNaN(t));
        const seqMsgs = []; // sequence messages already in a thread: [channel, time, step]

        for (const c of convs.values()) {
            const channel = c.channel === 'email' ? 'email' : (c.channel || 'sms');
            for (const m of c.messages || []) {
                if (m.role === 'system') continue;
                const t = ms(m.timestamp || m.created_at || m.createdAt);
                if (m.author === 'call') {
                    // Already shown from sms_line_calls (fuller: status + audio)
                    if (!isNaN(t) && callTimes.some(ct => Math.abs(ct - t) < 15 * 60000)) continue;
                    const vm = /message vocal|voicemail/i.test(m.content || '');
                    items.push({ t, channel: vm ? 'voicemail' : 'call', dir: 'in', author: { key: 'prospect', label: L('Prospect', 'Prospect') }, text: m.content || '', conv: c.id });
                    continue;
                }
                const author = authorOf(m);
                let text = m.content || '', subject = m.subject || '';
                if (channel === 'email' && subject && text.startsWith(subject)) text = text.slice(subject.length).replace(/^\s+/, '');
                if (author.key === 'sequence') seqMsgs.push([m.channel || channel, t, m.sequenceStep]);
                items.push({ t, channel: ['sms', 'email'].includes(channel) ? channel : 'sms', channelName: ['sms', 'email'].includes(channel) ? '' : channel, dir: m.role === 'user' ? 'in' : 'out', author, subject, text, conv: c.id, step: m.sequenceStep, test: c.isTest });
            }
        }

        for (const c of calls.values()) {
            const t = ms(c.createdAt);
            const st = String(c.status || '').toLowerCase();
            const status = st === 'answered' ? L('répondu', 'answered') : st === 'missed' ? L('manqué', 'missed') : st === 'voicemail' ? L('message laissé', 'voicemail left') : st === 'ringing' ? L('en cours', 'ringing') : st;
            items.push({ t, channel: 'call', dir: 'in', author: { key: 'prospect', label: L('Prospect', 'Prospect') }, text: `${L('Appel entrant', 'Incoming call')}${c.to ? ` ${L('sur', 'on')} ${c.to}` : ''}${c.from && !phones.includes(c.from) ? ` ${L('depuis', 'from')} ${c.from}` : ''}`, tag: status, tagWarn: st === 'missed' });
            if (c.voicemail) {
                const vt = ms(c.voicemail.at);
                items.push({ t: isNaN(vt) ? t + 1 : vt, channel: 'voicemail', dir: 'in', author: { key: 'prospect', label: L('Prospect', 'Prospect') }, text: c.voicemail.text || L('(pas de transcription)', '(no transcript)'), audio: c.voicemail.url, tag: c.voicemail.seconds ? `${c.voicemail.seconds} s` : '' });
            }
        }

        let next = null;
        for (const inst of insts.values()) {
            const steps = inst.steps || [];
            steps.forEach((s, i) => {
                const n = s.stepNumber || i + 1;
                const ch = s.channel === 'email' ? 'email' : 'sms';
                const st = String(s.status || '').toUpperCase();
                if (st === 'SENT' || st === 'SIMULATED' || st === 'FAILED') {
                    const t = ms(s.sentAt || s.failedAt || s.updatedAt || s.scheduledFor);
                    // A sent step is normally already in its thread: show it once
                    if (st === 'SENT' && seqMsgs.some(([c, mt, ms_]) => c === ch && ((ms_ && ms_ === n) || (!isNaN(t) && !isNaN(mt) && Math.abs(mt - t) < 10 * 60000)))) return;
                    items.push({ t, channel: ch, dir: 'out', author: { key: 'sequence', label: L('Séquence', 'Sequence') }, subject: s.subject || '', text: s.executedBody || s.error || '', step: n, seqName: inst.sequenceName, tag: st === 'SIMULATED' ? L('simulation, non envoyé', 'simulated, not sent') : st === 'FAILED' ? L('échec', 'failed') : '', tagWarn: st !== 'SENT' });
                } else if ((st === 'PENDING' || st === 'SCHEDULED') && String(inst.status || 'ACTIVE').toUpperCase() === 'ACTIVE') {
                    const t = ms(s.scheduledFor);
                    if (!next || (!isNaN(t) && t < next.t)) {
                        const en = leadLang === 'en';
                        next = { t, channel: ch, dir: 'out', next: true, author: { key: 'sequence', label: L('Séquence', 'Sequence') }, subject: (en && s.subject_en) || s.subject || '', text: s.executedBody || (en && s.template_en) || s.template || '', step: n, total: steps.length, seqName: inst.sequenceName, dryRun: inst.dryRun };
                    }
                }
            });
        }

        items.sort((a, b) => (isNaN(a.t) ? 0 : a.t) - (isNaN(b.t) ? 0 : b.t));
        return { items, next };
    }

    function itemHtml(it, idx) {
        const lab = CH_LABEL();
        const chName = it.channelName ? it.channelName : lab[it.channel];
        const dir = it.dir === 'in'
            ? `<span class="lc-dir"><span class="material-icons" style="font-size:14px">call_received</span>${esc(L('Reçu', 'Received'))}</span>`
            : `<span class="lc-dir"><span class="material-icons" style="font-size:14px">call_made</span>${esc(it.next ? L('À envoyer', 'To send') : L('Envoyé', 'Sent'))}</span>`;
        const when = isNaN(it.t) ? '' : it.next ? `${L('prévue', 'planned')} ${fmtFull(it.t)}` : fmtTime(it.t);
        const stepTag = it.step ? `<span class="lc-tag">${esc(L('Étape', 'Step'))} ${it.step}${it.total ? `/${it.total}` : ''}</span>` : '';
        const link = it.conv ? `<a href="${esc(location.pathname)}#sms?id=${encodeURIComponent(it.conv)}" target="_blank" rel="noopener" title="${esc(L('Ouvrir ce fil dans Messages', 'Open this thread in Messages'))}"><span class="material-icons" style="font-size:14px">open_in_new</span></a>` : '';
        const key = `${it.channel}:${it.t}:${idx}`;
        const long = (it.text || '').length > 600 && !expanded.has(key);
        const text = long ? `${it.text.slice(0, 600).trimEnd()}…` : it.text;
        const cls = it.next ? 'next' : it.dir === 'out' ? 'out' : '';
        return `<div class="lc-it ${cls}">
            <div class="lc-meta">
                <span class="lc-ch"><span class="material-icons">${ICON[it.channel] || 'chat'}</span>${esc(it.next ? L('Prochaine étape', 'Next step') + ' · ' + chName : chName)}</span>
                ${dir}<span class="lc-tag ${esc(it.author.key)}">${esc(it.author.label)}</span>${stepTag}
                ${it.tag ? `<span class="lc-tag ${it.tagWarn ? 'warn' : ''}">${esc(it.tag)}</span>` : ''}
                ${it.next && it.dryRun ? `<span class="lc-tag warn">${esc(L('mode simulation', 'dry run'))}</span>` : ''}
                ${it.test ? '<span class="lc-tag warn">TEST</span>' : ''}
                <span>${esc(when)}</span>${link}
            </div>
            ${it.subject ? `<div class="lc-subj">${esc(it.subject)}</div>` : ''}
            ${text ? `<div class="lc-txt">${esc(text)}</div>` : ''}
            ${long ? `<button type="button" class="lc-more" data-more="${esc(key)}">${esc(L('Voir tout', 'Show all'))}</button>` : ''}
            ${it.audio ? `<audio controls preload="none" src="${esc(it.audio)}"></audio>` : ''}
        </div>`;
    }

    function messagesHref(items) {
        const sms = [...convs.values()].find(c => (c.channel || 'sms') === 'sms') || [...convs.values()][0];
        if (sms) return `${location.pathname}#sms?id=${encodeURIComponent(sms.id)}`;
        const p = new URLSearchParams({ leadId: lead.id, phone: phones[0] || '', name: lead.business_name || lead.name || '' });
        return `${location.pathname}#sms?${p.toString()}`;
    }

    function paint() {
        if (stopped) return;
        const { items, next } = build();
        const counts = { all: items.length, sms: 0, email: 0, call: 0 };
        for (const it of items) counts[it.channel === 'voicemail' ? 'call' : it.channel] = (counts[it.channel === 'voicemail' ? 'call' : it.channel] || 0) + 1;
        onCount?.(items.length);
        const shown = items.filter(it => filter === 'all' || it.channel === filter || (filter === 'call' && it.channel === 'voicemail'));
        const showNext = next && (filter === 'all' || filter === next.channel);
        const chips = [['all', L('Tout', 'All')], ['sms', 'SMS'], ['email', L('Courriels', 'Emails')], ['call', L('Appels', 'Calls')]]
            .map(([k, l]) => `<button type="button" class="lc-chip ${filter === k ? 'on' : ''}" data-f="${k}">${esc(l)}<b>${counts[k] || 0}</b></button>`).join('');

        let html = '', day = '';
        shown.forEach((it, i) => {
            const d = isNaN(it.t) ? L('Date inconnue', 'Unknown date') : fmtDay(it.t);
            if (d !== day) { day = d; html += `<div class="lc-day">${esc(d)}</div>`; }
            html += itemHtml(it, i);
        });
        if (showNext) html += `<div class="lc-day">${esc(L('À venir', 'Upcoming'))}</div>${itemHtml(next, -1)}`;
        const loading = pending.size > 0;
        if (!html) html = `<div class="lc-empty"><span class="material-icons" style="font-size:34px;opacity:.4">forum</span><br>${esc(loading ? L('Chargement des échanges…', 'Loading the exchanges…') : L('Aucun échange avec ce prospect pour le moment.', 'No exchange with this prospect yet.'))}</div>`;

        const list = host.querySelector('.lc-list');
        const atBottom = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 60;
        const prevTop = list?.scrollTop || 0;
        host.innerHTML = `<div class="lc">
            <div class="lc-bar">${chips}<a class="lc-open" href="${esc(messagesHref(items))}" target="_blank" rel="noopener"><span class="material-icons">open_in_new</span>${esc(L('Fil complet dans Messages', 'Full thread in Messages'))}</a></div>
            ${errors.size ? `<div class="lc-err">${esc(L('Une partie de l’historique n’a pas pu être lue', 'Part of the history could not be read'))} (${esc([...errors.values()][0])})</div>` : ''}
            <div class="lc-list" aria-live="polite">${html}</div></div>`;
        const nl = host.querySelector('.lc-list');
        // Newest at the bottom: follow it unless the user scrolled up to read
        nl.scrollTop = firstPaint || atBottom ? nl.scrollHeight : prevTop;
        if (!loading) firstPaint = false;
    }

    host.onclick = (e) => {
        const f = e.target.closest('[data-f]')?.dataset.f;
        if (f) { filter = f; firstPaint = true; return paint(); }
        const more = e.target.closest('[data-more]')?.dataset.more;
        if (more) {
            const list = host.querySelector('.lc-list'); const top = list?.scrollTop || 0;
            expanded.add(more); const fp = firstPaint; firstPaint = false; paint();
            const nl = host.querySelector('.lc-list'); if (nl) nl.scrollTop = top; firstPaint = fp;
        }
    };

    paint();
    return stop;
}
