/**
 * Campaign assistant: side panel of ERP › Campagnes (same idea as the quote assistant).
 * Benjamin talks or pastes raw notes; the AI asks questions, creates the campaign and edits it (backend campaigns/assistant.js).
 * Each server call is one AI step (Hosting cuts requests at 60 s); this panel chains the steps.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLES = `
.ca { position:fixed; top:0; right:0; bottom:0; width:min(420px, 100vw); z-index:2050; display:flex; flex-direction:column; background:var(--bg-card, #121418); border-left:1px solid var(--border, #2d3139); box-shadow:-12px 0 30px rgba(0,0,0,.35); }
body.ca-open #view-campaigns { padding-right:420px; box-sizing:border-box; }
@media (max-width: 1100px) { body.ca-open #view-campaigns { padding-right:0; } }
.ca-head { padding:14px 16px; border-bottom:1px solid var(--border, #2d3139); display:flex; align-items:center; gap:10px; }
.ca-head .material-icons { color:var(--gold, #dfa53a); }
.ca-head strong { flex:1; font-size:1rem; }
.ca-head small { display:block; font-weight:400; color:var(--text-muted, #94a3b8); font-size:.74rem; margin-top:2px; }
.ca-x { background:none; border:0; color:var(--text-muted, #94a3b8); cursor:pointer; padding:4px; border-radius:8px; }
.ca-x:hover { background:rgba(255,255,255,.06); color:var(--text-main, #fff); }
.ca-body { flex:1; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:12px; }
.ca-msg { max-width:92%; padding:10px 12px; border-radius:14px; font-size:.86rem; line-height:1.5; word-wrap:break-word; }
.ca-msg.user { align-self:flex-end; background:rgba(223,165,58,.14); border:1px solid rgba(223,165,58,.35); border-bottom-right-radius:4px; white-space:pre-wrap; max-height:260px; overflow:auto; }
.ca-msg.assistant { align-self:flex-start; background:rgba(255,255,255,.04); border:1px solid var(--border, #2d3139); border-bottom-left-radius:4px; }
.ca-msg.error { align-self:stretch; background:rgba(239,68,68,.1); border:1px solid rgba(239,68,68,.4); color:#fca5a5; }
.ca-msg a { color:var(--gold, #dfa53a); }
.ca-act { display:inline-block; margin-top:8px; font-size:.7rem; padding:2px 8px; border-radius:999px; background:rgba(223,165,58,.15); color:var(--gold, #dfa53a); }
.ca-empty { color:var(--text-muted, #94a3b8); font-size:.85rem; line-height:1.55; }
.ca-empty b { color:var(--text-main, #fff); }
.ca-chips { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
.ca-chip { border:1px solid var(--border, #2d3139); background:rgba(255,255,255,.03); color:var(--text-main, #fff); border-radius:999px; padding:6px 12px; font-size:.78rem; cursor:pointer; text-align:left; }
.ca-chip:hover { border-color:var(--gold, #dfa53a); }
.ca-think { align-self:flex-start; display:flex; align-items:center; gap:8px; color:var(--text-muted, #94a3b8); font-size:.8rem; }
.ca-dots span { display:inline-block; width:6px; height:6px; margin:0 1px; border-radius:50%; background:var(--gold, #dfa53a); animation:ca-b 1.2s infinite ease-in-out; }
.ca-dots span:nth-child(2) { animation-delay:.15s } .ca-dots span:nth-child(3) { animation-delay:.3s }
@keyframes ca-b { 0%,80%,100% { opacity:.25; transform:scale(.8) } 40% { opacity:1; transform:scale(1) } }
.ca-foot { border-top:1px solid var(--border, #2d3139); padding:12px; display:flex; gap:8px; align-items:flex-end; }
.ca-in { flex:1; resize:none; min-height:44px; max-height:220px; background:var(--bg-dark, #0d0f12); color:var(--text-main, #fff); border:1px solid var(--border, #2d3139); border-radius:12px; padding:10px 12px; font:inherit; font-size:.86rem; }
.ca-in:focus { outline:none; border-color:var(--gold, #dfa53a); }
.ca-send { width:44px; height:44px; border-radius:12px; border:0; background:var(--gold, #dfa53a); color:#000; cursor:pointer; display:flex; align-items:center; justify-content:center; }
.ca-send:disabled { opacity:.4; cursor:default; }
`;

function richText(text) {
    let h = esc(text);
    h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, p, u) => `${p}<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}</a>`);
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return h.replace(/\n/g, '<br>');
}

let current = null;
const memo = {}; // campaignId → { chat, responseId }: newer than a campaign object loaded before the last save

export function closeCampaignAssistant() {
    if (current) { current.el.remove(); current = null; }
    document.body.classList.remove('ca-open');
}
export const campaignAssistantFor = () => (current ? current.campaignId : undefined);

/**
 * @param {{ api: (path, opts) => Promise<object>, campaign: object|null, onChanged: (campaignId) => void }} o
 *   campaign = the open campaign (null = create a new one). onChanged runs after each change (and when the campaign is created).
 */
export function openCampaignAssistant(o) {
    if (current && current.campaignId === (o.campaign?.id || null)) { current.el.querySelector('.ca-in')?.focus(); return; }
    closeCampaignAssistant();
    if (!document.getElementById('ca-styles')) {
        const s = document.createElement('style'); s.id = 'ca-styles'; s.textContent = STYLES; document.head.appendChild(s);
    }
    const saved = (o.campaign?.id && memo[o.campaign.id]) || o.campaign?.assistant || {};
    const me = { campaignId: o.campaign?.id || null, name: o.campaign?.name || '', chat: [...(saved.chat || [])], responseId: saved.responseId || null };
    let busy = false, status = '';
    const el = document.createElement('div');
    el.className = 'ca';
    el.setAttribute('role', 'complementary');
    document.body.appendChild(el);
    document.body.classList.add('ca-open');
    me.el = el;
    current = me;

    function chatHtml() {
        if (!me.chat.length && !busy) {
            const chips = me.campaignId
                ? ['Qu\'est-ce qui manque pour activer ?', 'Ajoute des villes autour de la ville principale', 'Réécris le premier courriel, plus court et plus direct', 'Complète la documentation de l\'agent']
                : ['Une consultante RH à Pittsburgh qui cible les PME', 'Je vais coller mes notes d\'appel'];
            return `<div class="ca-empty">${me.campaignId
                ? `<b>Demandez un changement</b> à la campagne « ${esc(me.name)} » : villes, secteurs, courriels, horaires, documentation de l'agent… Collez aussi de nouvelles infos sur la cliente.`
                : `<b>Parlez-moi de la cliente</b>, ou collez vos notes en vrac : ce qu'elle vend, à qui, où, ses prix, ses heures d'appel, sa signature, son adresse postale.`}
                <br><br>L'assistant pose les questions utiles et remplit la campagne à gauche. Elle reste en brouillon : c'est vous qui connectez la boîte courriel et l'agenda, et qui activez.
                <div class="ca-chips">${chips.map(c => `<button class="ca-chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>`;
        }
        return me.chat.map(m => {
            if (m.role === 'user') return `<div class="ca-msg user">${esc(m.text)}</div>`;
            if (m.role === 'error') return `<div class="ca-msg error">${esc(m.text)}</div>`;
            return `<div class="ca-msg assistant">${richText(m.text || '(Campagne mise à jour.)')}${m.changed ? '<div><span class="ca-act">✏️ Campagne mise à jour</span></div>' : ''}</div>`;
        }).join('') + (busy ? `<div class="ca-think"><span class="ca-dots"><span></span><span></span><span></span></span>${esc(status || 'Réflexion…')}</div>` : '');
    }

    function render() {
        const draft = el.querySelector('.ca-in')?.value || '';
        el.innerHTML = `
            <div class="ca-head"><span class="material-icons">auto_awesome</span>
                <strong>Assistant de campagne<small>${me.campaignId ? esc(me.name || 'Campagne ouverte') : 'Nouvelle campagne'}</small></strong>
                ${me.chat.length ? '<button class="ca-x" data-new title="Nouvelle conversation"><span class="material-icons" style="font-size:20px;">refresh</span></button>' : ''}
                <button class="ca-x" data-close title="Fermer"><span class="material-icons">close</span></button></div>
            <div class="ca-body">${chatHtml()}</div>
            <div class="ca-foot">
                <textarea class="ca-in" rows="1" placeholder="${me.campaignId ? 'Demandez un changement…' : 'Décrivez la cliente ou collez vos notes…'}" ${busy ? 'disabled' : ''}></textarea>
                <button class="ca-send" ${busy ? 'disabled' : ''} title="Envoyer"><span class="material-icons">arrow_upward</span></button>
            </div>`;
        const body = el.querySelector('.ca-body');
        body.scrollTop = body.scrollHeight;
        const input = el.querySelector('.ca-in');
        input.value = busy ? '' : draft;
        const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(220, input.scrollHeight) + 'px'; };
        input.addEventListener('input', grow); grow();
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); } });
        el.querySelector('.ca-send').addEventListener('click', () => send(input.value));
        el.querySelector('[data-close]').addEventListener('click', closeCampaignAssistant);
        el.querySelector('[data-new]')?.addEventListener('click', () => { if (busy) return; me.chat = []; me.responseId = null; persist(); render(); });
        el.querySelectorAll('[data-chip]').forEach(b => b.addEventListener('click', () => {
            if (/coller mes notes/.test(b.dataset.chip)) { input.focus(); return; }
            send(b.dataset.chip);
        }));
        if (!busy) input.focus();
    }

    const persist = () => { if (me.campaignId) memo[me.campaignId] = { chat: [...me.chat], responseId: me.responseId }; if (me.campaignId) o.api(`/c/${me.campaignId}/assistant/chat`, { method: 'POST', body: { chat: me.chat, responseId: me.responseId } }).catch(() => { }); };

    async function send(text) {
        text = String(text || '').trim();
        if (!text || busy) return;
        busy = true; status = 'Réflexion…';
        me.chat.push({ role: 'user', text, at: new Date().toISOString() });
        el.querySelector('.ca-in').value = '';
        render();
        let changed = false;
        try {
            let r = await o.api('/assistant', { method: 'POST', body: { message: text, campaignId: me.campaignId, previousResponseId: me.responseId } });
            for (let step = 0; ; step++) {
                const created = r.campaignId && r.campaignId !== me.campaignId;
                me.campaignId = r.campaignId || me.campaignId; me.responseId = r.responseId;
                if (r.changed) { changed = true; o.onChanged?.(me.campaignId, { created }); }
                if (!r.toolOutputs?.length || step >= 7) break;
                status = r.changed ? 'Campagne mise à jour, je termine…' : r.searches ? 'Je consulte le site…' : 'Je travaille…';
                render();
                r = await o.api('/assistant', { method: 'POST', body: { campaignId: me.campaignId, previousResponseId: r.responseId, toolOutputs: r.toolOutputs } });
            }
            me.chat.push({ role: 'assistant', text: r.reply || '', changed, at: new Date().toISOString() });
        } catch (e) {
            me.chat.push({ role: 'error', text: `Erreur : ${e.message}`, at: new Date().toISOString() });
            me.responseId = null; // a broken tool chain cannot be continued: next message starts a fresh AI thread
        }
        busy = false; status = '';
        if (current === me) render();
        persist();
    }

    // Leaving the Campagnes page closes the panel
    const onHash = () => { if (!location.hash.startsWith('#campaigns')) { window.removeEventListener('hashchange', onHash); if (current === me) closeCampaignAssistant(); } };
    window.addEventListener('hashchange', onHash);
    me.setName = (n) => { me.name = n || me.name; if (!busy) render(); else { const s = el.querySelector('.ca-head small'); if (s) s.textContent = me.name; } };
    render();
    return me;
}
