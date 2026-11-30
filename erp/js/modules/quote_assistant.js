/**
 * AI quote assistant: a panel next to the quote editor (ERP › Sales › Quotes).
 * Benjamin describes the client's need; the AI asks what it needs, researches market prices on the web,
 * checks Quasar's own prices and fills the quote through tools (backend quotes/index.js).
 * Each server call is one AI step (Firebase Hosting cuts requests at 60 s); this panel chains the steps.
 */
const isEn = () => localStorage.getItem('erp_lang') === 'en';
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let CUR = 'CAD'; // currency of the open quote
const money = (n) => new Intl.NumberFormat(isEn() ? 'en-CA' : 'fr-CA', { style: 'currency', currency: CUR, maximumFractionDigits: 0 }).format(Number(n) || 0);

const STYLES = `
.qa { width:min(440px, 100vw); flex-shrink:0; height:100%; min-height:0; display:flex; flex-direction:column; background:var(--bg-card, #121418); border-left:1px solid var(--border, #2d3139); }
.qa-head { padding:14px 16px 0; border-bottom:1px solid var(--border, #2d3139); }
.qa-title { display:flex; align-items:center; gap:10px; }
.qa-title .material-icons { color:var(--gold, #dfa53a); }
.qa-title strong { flex:1; font-size:1rem; }
.qa-x { background:none; border:0; color:var(--text-muted, #94a3b8); cursor:pointer; padding:4px; border-radius:8px; }
.qa-x:hover { background:rgba(255,255,255,.06); color:var(--text-main, #fff); }
.qa-tabs { display:flex; gap:4px; margin-top:10px; }
.qa-tab { background:none; border:0; border-bottom:2px solid transparent; color:var(--text-muted, #94a3b8); padding:8px 10px; font-weight:600; font-size:.82rem; cursor:pointer; }
.qa-tab.on { color:var(--gold, #dfa53a); border-bottom-color:var(--gold, #dfa53a); }
.qa-body { flex:1; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:12px; }
.qa-msg { max-width:92%; padding:10px 12px; border-radius:14px; font-size:.86rem; line-height:1.5; word-wrap:break-word; }
.qa-msg.user { align-self:flex-end; background:rgba(223,165,58,.14); border:1px solid rgba(223,165,58,.35); border-bottom-right-radius:4px; white-space:pre-wrap; }
.qa-msg.assistant { align-self:flex-start; background:rgba(255,255,255,.04); border:1px solid var(--border, #2d3139); border-bottom-left-radius:4px; }
.qa-msg.error { align-self:stretch; background:rgba(239,68,68,.1); border:1px solid rgba(239,68,68,.4); color:#fca5a5; }
.qa-msg a { color:var(--gold, #dfa53a); }
.qa-acts { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
.qa-act { font-size:.7rem; padding:2px 8px; border-radius:999px; background:rgba(255,255,255,.06); color:var(--text-muted, #94a3b8); }
.qa-act.gold { background:rgba(223,165,58,.15); color:var(--gold, #dfa53a); }
.qa-empty { color:var(--text-muted, #94a3b8); font-size:.85rem; line-height:1.55; }
.qa-empty b { color:var(--text-main, #fff); }
.qa-chips { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
.qa-chip { border:1px solid var(--border, #2d3139); background:rgba(255,255,255,.03); color:var(--text-main, #fff); border-radius:999px; padding:6px 12px; font-size:.78rem; cursor:pointer; }
.qa-chip:hover { border-color:var(--gold, #dfa53a); }
.qa-think { align-self:flex-start; display:flex; align-items:center; gap:8px; color:var(--text-muted, #94a3b8); font-size:.8rem; }
.qa-dots span { display:inline-block; width:6px; height:6px; margin:0 1px; border-radius:50%; background:var(--gold, #dfa53a); animation:qa-b 1.2s infinite ease-in-out; }
.qa-dots span:nth-child(2) { animation-delay:.15s } .qa-dots span:nth-child(3) { animation-delay:.3s }
@keyframes qa-b { 0%,80%,100% { opacity:.25; transform:scale(.8) } 40% { opacity:1; transform:scale(1) } }
.qa-foot { border-top:1px solid var(--border, #2d3139); padding:12px; display:flex; gap:8px; align-items:flex-end; }
.qa-in { flex:1; resize:none; min-height:44px; max-height:180px; background:var(--bg-dark, #0d0f12); color:var(--text-main, #fff); border:1px solid var(--border, #2d3139); border-radius:12px; padding:10px 12px; font:inherit; font-size:.86rem; }
.qa-in:focus { outline:none; border-color:var(--gold, #dfa53a); }
.qa-send { width:44px; height:44px; border-radius:12px; border:0; background:var(--gold, #dfa53a); color:#000; cursor:pointer; display:flex; align-items:center; justify-content:center; }
.qa-send:disabled { opacity:.4; cursor:default; }
.qa-an-sum { font-size:.86rem; line-height:1.55; background:rgba(223,165,58,.08); border:1px solid rgba(223,165,58,.3); border-radius:12px; padding:12px; }
.qa-cmp { border:1px solid var(--border, #2d3139); border-radius:12px; padding:10px 12px; }
.qa-cmp-h { display:flex; gap:8px; align-items:flex-start; font-weight:600; font-size:.84rem; }
.qa-cmp-h span:first-child { flex:1; }
.qa-v { font-size:.68rem; padding:2px 8px; border-radius:999px; font-weight:700; white-space:nowrap; }
.qa-v.low { background:rgba(56,189,248,.15); color:#7dd3fc; } .qa-v.fair { background:rgba(62,207,142,.15); color:#3ecf8e; } .qa-v.high { background:rgba(245,165,36,.15); color:#f5a524; }
.qa-range { position:relative; height:8px; border-radius:4px; background:linear-gradient(90deg, rgba(56,189,248,.35), rgba(62,207,142,.45), rgba(245,165,36,.45)); margin:14px 0 6px; }
.qa-pin { position:absolute; top:-5px; width:4px; height:18px; border-radius:2px; background:#fff; box-shadow:0 0 0 2px rgba(0,0,0,.4); }
.qa-scale { display:flex; justify-content:space-between; font-size:.7rem; color:var(--text-muted, #94a3b8); }
.qa-src { font-size:.78rem; line-height:1.6; }
.qa-src a { color:var(--gold, #dfa53a); word-break:break-all; }
`;

/** Assistant text → safe HTML: links ([t](url) and bare URLs), line breaks. */
function richText(text) {
    let h = esc(text);
    h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`);
    h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, p, u) => `${p}<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}</a>`);
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return h.replace(/\n/g, '<br>');
}

let current = null;

export function closeQuoteAssistant() {
    if (current) { current.el.remove(); current = null; }
}

/**
 * @param {{ host: HTMLElement, apiBase: string, getToken: () => Promise<string>, getQuote: () => object,
 *           applyPatch: (patch) => void, state: { aiChat: [], analysis: object|null, ai: { responseId? } } }} o
 */
export function openQuoteAssistant(o) {
    if (current && !document.body.contains(current.el)) current = null; // the editor was closed
    if (current) { current.el.querySelector('.qa-in')?.focus(); return; }
    if (!document.getElementById('qa-styles')) {
        const s = document.createElement('style'); s.id = 'qa-styles'; s.textContent = STYLES; document.head.appendChild(s);
    }
    const st = o.state;
    CUR = st.currency === 'USD' ? 'USD' : 'CAD';
    st.aiChat = st.aiChat || []; st.ai = st.ai || {};
    let tab = 'chat';
    let busy = false;
    let status = '';

    const el = document.createElement('div');
    el.className = 'qa';
    o.host.appendChild(el);
    current = { el };

    const post = async (body) => {
        const res = await fetch(`${o.apiBase}/api/quotes/assistant`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await o.getToken()}` },
            body: JSON.stringify(body)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) throw new Error(data.error || (res.status === 504 ? L('L\'IA a pris trop de temps. Réessayez.', 'The AI took too long. Try again.') : `HTTP ${res.status}`));
        return data;
    };

    function chatHtml() {
        if (!st.aiChat.length && !busy) {
            const chips = [
                L('Étudie les prix du marché pour cette soumission', 'Research market prices for this quote'),
                L('Propose des options à ajouter', 'Suggest add-ons'),
                L('Rends-la plus abordable sans couper l\'essentiel', 'Make it more affordable without cutting essentials'),
                L('Rédige le message d\'introduction au client', 'Write the intro message to the client')
            ];
            return `<div class="qa-empty">
                ${L('<b>Décrivez le besoin du client</b>, comme vous le feriez à un collègue : son entreprise, ce qu\'il veut, son budget, ses délais, ce qu\'il fournit.', '<b>Describe the client\'s need</b>, as you would to a colleague: their business, what they want, budget, timing, what they provide.')}
                <br><br>${L('L\'assistant pose les questions utiles, étudie les prix du marché sur le web, vérifie vos prix passés et remplit la soumission à gauche. Vous gardez le contrôle : tout reste modifiable, et rien ne part sans vous.', 'The assistant asks the useful questions, researches market prices on the web, checks your past prices and fills in the quote on the left. You stay in control: everything stays editable and nothing is sent without you.')}
                <div class="qa-chips">${chips.map(c => `<button class="qa-chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>
            </div>`;
        }
        return st.aiChat.map(m => {
            if (m.role === 'user') return `<div class="qa-msg user">${esc(m.text)}</div>`;
            if (m.role === 'error') return `<div class="qa-msg error">${esc(m.text)}</div>`;
            const acts = [];
            if (m.searches) acts.push(`<span class="qa-act">🔎 ${L(`${m.searches} recherche(s) web`, `${m.searches} web search(es)`)}</span>`);
            if (m.updated) acts.push(`<span class="qa-act gold">✏️ ${L('Soumission mise à jour', 'Quote updated')}</span>`);
            if (m.analysis) acts.push(`<span class="qa-act gold" data-goto="market" style="cursor:pointer;">📊 ${L('Analyse du marché', 'Market analysis')} →</span>`);
            return `<div class="qa-msg assistant">${richText(m.text || L('(Soumission mise à jour.)', '(Quote updated.)'))}${acts.length ? `<div class="qa-acts">${acts.join('')}</div>` : ''}</div>`;
        }).join('') + (busy ? `<div class="qa-think"><span class="qa-dots"><span></span><span></span><span></span></span>${esc(status || L('Réflexion…', 'Thinking…'))}</div>` : '');
    }

    function marketHtml() {
        const a = st.analysis;
        if (!a) return `<div class="qa-empty">${L('Aucune analyse pour l\'instant. Demandez à l\'assistant : « Étudie les prix du marché ».', 'No analysis yet. Ask the assistant: "Research market prices".')}<div class="qa-chips"><button class="qa-chip" data-chip="${esc(L('Étudie les prix du marché pour cette soumission', 'Research market prices for this quote'))}">${L('Étudier les prix du marché', 'Research market prices')}</button></div></div>`;
        const verdict = { low: L('Sous le marché', 'Below market'), fair: L('Dans le marché', 'In the market'), high: L('Au-dessus', 'Above market') };
        return `
            <div class="qa-an-sum">${richText(a.summary)}<div class="qa-scale" style="margin-top:8px;">${L('Analyse interne, jamais montrée au client', 'Internal analysis, never shown to the client')} · ${a.at ? new Date(a.at).toLocaleDateString() : ''}</div></div>
            ${(a.comparisons || []).map(c => {
                const lo = Math.min(c.low, c.ours ?? c.low), hi = Math.max(c.high, c.ours ?? c.high);
                const pos = (v) => hi > lo ? Math.min(100, Math.max(0, (v - lo) / (hi - lo) * 100)) : 50;
                return `<div class="qa-cmp">
                    <div class="qa-cmp-h"><span>${esc(c.item)}</span>${c.verdict ? `<span class="qa-v ${c.verdict}">${verdict[c.verdict]}</span>` : ''}</div>
                    <div class="qa-range">${c.ours != null ? `<div class="qa-pin" style="left:calc(${pos(c.ours)}% - 2px);" title="${L('Votre prix', 'Your price')}"></div>` : ''}</div>
                    <div class="qa-scale"><span>${money(c.low)}</span><span>${L('typique', 'typical')} ${money(c.typical)}</span><span>${money(c.high)}</span></div>
                    ${c.ours != null ? `<div style="font-size:.78rem; margin-top:6px;">${L('Votre prix', 'Your price')} : <strong>${money(c.ours)}</strong>${c.unit ? ` <span class="qa-scale" style="display:inline;">${esc(c.unit)}</span>` : ''}</div>` : ''}
                </div>`;
            }).join('')}
            ${(a.sources || []).length ? `<div class="qa-src"><strong>${L('Sources consultées', 'Sources checked')}</strong><br>${a.sources.map(s => `• <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('<br>')}</div>` : ''}`;
    }

    function render() {
        el.innerHTML = `
            <div class="qa-head">
                <div class="qa-title"><span class="material-icons">auto_awesome</span><strong>${L('Assistant de soumission', 'Quote assistant')}</strong>
                    ${st.aiChat.length ? `<button class="qa-x" data-new title="${L('Nouvelle conversation', 'New conversation')}"><span class="material-icons" style="font-size:20px;">refresh</span></button>` : ''}
                    <button class="qa-x" data-close title="${L('Fermer', 'Close')}"><span class="material-icons">close</span></button></div>
                <div class="qa-tabs">
                    <button class="qa-tab ${tab === 'chat' ? 'on' : ''}" data-tab="chat">${L('Conversation', 'Conversation')}</button>
                    <button class="qa-tab ${tab === 'market' ? 'on' : ''}" data-tab="market">${L('Prix du marché', 'Market prices')}${st.analysis ? ' •' : ''}</button>
                </div>
            </div>
            <div class="qa-body">${tab === 'chat' ? chatHtml() : marketHtml()}</div>
            <div class="qa-foot">
                <textarea class="qa-in" rows="1" placeholder="${L('Décrivez le besoin ou demandez un changement…', 'Describe the need or ask for a change…')}" ${busy ? 'disabled' : ''}></textarea>
                <button class="qa-send" ${busy ? 'disabled' : ''} title="${L('Envoyer', 'Send')}"><span class="material-icons">arrow_upward</span></button>
            </div>`;
        const body = el.querySelector('.qa-body');
        body.scrollTop = body.scrollHeight;
        const input = el.querySelector('.qa-in');
        const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(180, input.scrollHeight) + 'px'; };
        input.addEventListener('input', grow);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); } });
        el.querySelector('.qa-send').addEventListener('click', () => send(input.value));
        el.querySelector('[data-close]').addEventListener('click', () => { closeQuoteAssistant(); o.onClose?.(); });
        el.querySelector('[data-new]')?.addEventListener('click', () => { if (busy) return; st.aiChat = []; st.ai = {}; o.state.aiChat = st.aiChat; o.state.ai = st.ai; render(); });
        el.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
        el.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.goto; render(); }));
        el.querySelectorAll('[data-chip]').forEach(b => b.addEventListener('click', () => { tab = 'chat'; send(b.dataset.chip); }));
        if (!busy && tab === 'chat') input.focus();
    }

    async function send(text) {
        text = String(text || '').trim();
        if (!text || busy) return;
        busy = true; status = L('Réflexion…', 'Thinking…'); tab = 'chat';
        st.aiChat.push({ role: 'user', text, at: new Date().toISOString() });
        render();
        const summary = { searches: 0, updated: false, analysis: false, citations: [] };
        try {
            let r = await post({ message: text, quote: o.getQuote(), previousResponseId: st.ai.responseId || null });
            for (let step = 0; ; step++) {
                if (r.patch) { o.applyPatch(r.patch); summary.updated = true; }
                if (r.analysis) { st.analysis = r.analysis; o.state.analysis = r.analysis; summary.analysis = true; }
                summary.searches += r.searches || 0;
                summary.citations.push(...(r.citations || []));
                st.ai.responseId = r.responseId;
                if (!r.toolOutputs?.length || step >= 7) break;
                status = r.analysis ? L('Analyse du marché enregistrée…', 'Market analysis saved…')
                    : r.patch ? L('Soumission mise à jour, je termine…', 'Quote updated, finishing…')
                    : r.searches ? L('Recherche des prix sur le web…', 'Researching prices on the web…')
                    : L('Je consulte vos prix et vos soumissions passées…', 'Checking your prices and past quotes…');
                render();
                r = await post({ previousResponseId: r.responseId, toolOutputs: r.toolOutputs, quote: o.getQuote() });
            }
            st.aiChat.push({ role: 'assistant', text: r.reply || '', at: new Date().toISOString(), ...summary, citations: summary.citations.slice(0, 8) });
        } catch (e) {
            st.aiChat.push({ role: 'error', text: `${L('Erreur', 'Error')} : ${e.message}`, at: new Date().toISOString() });
            // A broken tool chain cannot be continued: next message starts a fresh AI thread (the chat stays)
            st.ai.responseId = null;
        }
        o.state.aiChat = st.aiChat; o.state.ai = st.ai;
        busy = false; status = '';
        render();
        o.onChange?.(); // the chat and analysis are saved with the quote
    }

    render();
    // First message prepared by the caller (e.g. a quote started from a demo): sent once, on an empty conversation
    if (o.autoMessage && !st.aiChat.length) send(o.autoMessage);
}
