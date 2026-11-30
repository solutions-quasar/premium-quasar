/**
 * Retractable Right-Side AI Assistant for ERP › Investissement Digital.
 * Benjamin pastes raw info in bulk; the AI creates/updates the partner company,
 * populates the 5-phase Quasar checklist, highlights missing data, and generates contract proposals.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLES = `
.ia-panel { position:fixed; top:0; right:0; bottom:0; width:min(430px, 100vw); z-index:2050; display:flex; flex-direction:column; background:var(--bg-card, #121418); border-left:1px solid var(--border, #2d3139); box-shadow:-12px 0 32px rgba(0,0,0,.45); transition:transform .22s ease; }
body.ia-open #view-investments { padding-right:430px; box-sizing:border-box; transition:padding-right .22s ease; }
@media (max-width: 1120px) { body.ia-open #view-investments { padding-right:0; } }
.ia-head { padding:14px 16px; border-bottom:1px solid var(--border, #2d3139); display:flex; align-items:center; gap:10px; background:rgba(223,165,58,.04); }
.ia-head .material-icons { color:var(--gold, #dfa53a); }
.ia-head strong { flex:1; font-size:.98rem; color:#fff; }
.ia-head small { display:block; font-weight:400; color:var(--text-muted, #94a3b8); font-size:.74rem; margin-top:2px; }
.ia-x { background:none; border:0; color:var(--text-muted, #94a3b8); cursor:pointer; padding:5px; border-radius:8px; display:inline-flex; align-items:center; justify-content:center; }
.ia-x:hover { background:rgba(255,255,255,.07); color:var(--text-main, #fff); }
.ia-body { flex:1; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:12px; }
.ia-msg { max-width:93%; padding:10px 13px; border-radius:14px; font-size:.86rem; line-height:1.5; word-wrap:break-word; }
.ia-msg.user { align-self:flex-end; background:rgba(223,165,58,.15); border:1px solid rgba(223,165,58,.38); border-bottom-right-radius:4px; white-space:pre-wrap; max-height:280px; overflow:auto; color:#fff; }
.ia-msg.assistant { align-self:flex-start; background:rgba(255,255,255,.04); border:1px solid var(--border, #2d3139); border-bottom-left-radius:4px; color:#e2e8f0; }
.ia-msg.error { align-self:stretch; background:rgba(239,68,68,.1); border:1px solid rgba(239,68,68,.4); color:#fca5a5; }
.ia-msg a { color:var(--gold, #dfa53a); }
.ia-act { display:inline-flex; align-items:center; gap:4px; margin-top:8px; font-size:.71rem; font-weight:600; padding:3px 9px; border-radius:999px; background:rgba(223,165,58,.16); color:var(--gold, #dfa53a); }
.ia-empty { color:var(--text-muted, #94a3b8); font-size:.85rem; line-height:1.55; }
.ia-empty b { color:var(--text-main, #fff); }
.ia-chips { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
.ia-chip { border:1px solid var(--border, #2d3139); background:rgba(255,255,255,.03); color:var(--text-main, #fff); border-radius:999px; padding:7px 12px; font-size:.78rem; cursor:pointer; text-align:left; transition:border-color .15s, background .15s; }
.ia-chip:hover { border-color:var(--gold, #dfa53a); background:rgba(223,165,58,.08); }
.ia-think { align-self:flex-start; display:flex; align-items:center; gap:8px; color:var(--text-muted, #94a3b8); font-size:.8rem; }
.ia-dots span { display:inline-block; width:6px; height:6px; margin:0 1px; border-radius:50%; background:var(--gold, #dfa53a); animation:ia-b 1.2s infinite ease-in-out; }
.ia-dots span:nth-child(2) { animation-delay:.15s }
.ia-dots span:nth-child(3) { animation-delay:.3s }
@keyframes ia-b { 0%,80%,100% { opacity:.25; transform:scale(.8) } 40% { opacity:1; transform:scale(1) } }
.ia-foot { border-top:1px solid var(--border, #2d3139); padding:12px; display:flex; gap:8px; align-items:flex-end; background:#0e1014; }
.ia-in { flex:1; resize:none; min-height:46px; max-height:220px; background:var(--bg-dark, #0b0d10); color:var(--text-main, #fff); border:1px solid var(--border, #2d3139); border-radius:12px; padding:10px 12px; font:inherit; font-size:.86rem; line-height:1.45; }
.ia-in:focus { outline:none; border-color:var(--gold, #dfa53a); }
.ia-send { width:44px; height:44px; border-radius:12px; border:0; background:var(--gold, #dfa53a); color:#000; cursor:pointer; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.ia-send:disabled { opacity:.4; cursor:default; }
`;

function richText(text) {
    let h = esc(text);
    h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, p, u) => `${p}<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42)}</a>`);
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return h.replace(/\n/g, '<br>');
}

let current = null;
const memo = {}; // partnerId -> { chat, responseId }

export function closeInvestmentAssistant() {
    if (current) {
        current.el.remove();
        current = null;
    }
    document.body.classList.remove('ia-open');
}

export const isInvestmentAssistantOpen = () => !!current;
export const investmentAssistantFor = () => (current ? current.partnerId : undefined);

/**
 * Focuses the assistant input and pre-fills text (or sends immediately if autoSend=true).
 */
export function prefillInvestmentAssistant(text, { autoSend = false } = {}) {
    if (!current) return;
    const input = current.el.querySelector('.ia-in');
    if (!input) return;
    input.value = text;
    input.style.height = 'auto';
    input.style.height = Math.min(220, input.scrollHeight) + 'px';
    input.focus();
    if (autoSend && current.send) current.send(text);
}

/**
 * Opens the right-hand retractable AI Assistant panel.
 * @param {{ api: (path, opts) => Promise<object>, partner: object|null, onChanged: (partnerId) => void, initialDraft?: string }} o
 */
export function openInvestmentAssistant(o) {
    if (current && current.partnerId === (o.partner?.id || null)) {
        if (o.initialDraft) prefillInvestmentAssistant(o.initialDraft);
        else current.el.querySelector('.ia-in')?.focus();
        return;
    }
    closeInvestmentAssistant();
    if (!document.getElementById('ia-styles')) {
        const s = document.createElement('style');
        s.id = 'ia-styles';
        s.textContent = STYLES;
        document.head.appendChild(s);
    }
    const saved = (o.partner?.id && memo[o.partner.id]) || o.partner?.assistant || {};
    const me = {
        partnerId: o.partner?.id || null,
        name: o.partner?.name || '',
        chat: [...(saved.chat || [])],
        responseId: saved.responseId || null
    };
    let busy = false, status = '';
    const el = document.createElement('div');
    el.className = 'ia-panel';
    el.setAttribute('role', 'complementary');
    document.body.appendChild(el);
    document.body.classList.add('ia-open');
    me.el = el;
    current = me;

    function chatHtml() {
        if (!me.chat.length && !busy) {
            const chips = me.partnerId
                ? [
                    'Quelles sont les données manquantes prioritaires ?',
                    'Propose le plan marketing Google Search, Email & SEO',
                    'Mets à jour la checklist avec ce qui est déjà fait',
                    'Génère une proposition de contrat depuis le modèle maître'
                ]
                : [
                    'Je colle toutes les infos en vrac pour créer une entreprise',
                    'Créer une entreprise de rénovation à Québec (paiement dans 6 mois + 15% parts)'
                ];
            return `<div class="ia-empty">${me.partnerId
                ? `<b>Complétez ou pilotez « ${esc(me.name)} »</b> en donnant vos infos en vrac : positionnement, domaine, structure légale, stratégie Google Search / Email / SEO, conditions financières ou avancement de la checklist.`
                : `<b>Collez toutes vos infos en vrac</b> (notes d'appel, nom de l'entreprise, secteur, dirigeant, offres, structure légale, montant différé, % de parts Quasar).`}
                <br><br>L'assistant crée la fiche, pré-remplit le plan de lancement (Checklist 5 phases), identifie ce qui manque et prépare le contrat.
                <div class="ia-chips">${chips.map(c => `<button class="ia-chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>`;
        }
        return me.chat.map(m => {
            if (m.role === 'user') return `<div class="ia-msg user">${esc(m.text)}</div>`;
            if (m.role === 'error') return `<div class="ia-msg error">${esc(m.text)}</div>`;
            return `<div class="ia-msg assistant">${richText(m.text || '(Fiche entreprise mise à jour.)')}${m.changed ? '<div><span class="ia-act">✨ Fiche & Checklist mises à jour</span></div>' : ''}</div>`;
        }).join('') + (busy ? `<div class="ia-think"><span class="ia-dots"><span></span><span></span><span></span></span>${esc(status || 'Analyse & structuration…')}</div>` : '');
    }

    function persist() {
        if (!me.partnerId) return;
        memo[me.partnerId] = { chat: [...me.chat], responseId: me.responseId };
        o.api(`/${me.partnerId}/assistant-chat`, { method: 'PUT', body: { chat: me.chat, responseId: me.responseId } }).catch(() => { });
    }

    async function send(raw) {
        const text = String(raw || '').trim();
        if (!text || busy) return;
        busy = true;
        status = 'Analyse des informations…';
        me.chat.push({ role: 'user', text, at: new Date().toISOString() });
        render();
        let changed = false, searches = 0;
        try {
            let payload = { partnerId: me.partnerId, message: text, previousResponseId: me.responseId };
            for (let hop = 0; hop < 8; hop++) {
                const res = await o.api('/assistant', { method: 'POST', body: payload });
                me.responseId = res.responseId || me.responseId;
                if (res.partnerId && res.partnerId !== me.partnerId) {
                    me.partnerId = res.partnerId;
                }
                if (res.changed) changed = true;
                searches += res.searches || 0;
                if (!res.toolOutputs?.length) {
                    me.chat.push({ role: 'assistant', text: res.reply || '', changed, at: new Date().toISOString() });
                    break;
                }
                status = res.changed
                    ? 'Mise à jour de la fiche et de la checklist…'
                    : searches
                        ? 'Recherche web en cours…'
                        : 'Structuration du dossier…';
                render();
                if (res.changed && me.partnerId) o.onChanged?.(me.partnerId);
                payload = { partnerId: me.partnerId, previousResponseId: me.responseId, toolOutputs: res.toolOutputs };
            }
            persist();
            if (changed && me.partnerId) o.onChanged?.(me.partnerId);
        } catch (e) {
            me.chat.push({ role: 'error', text: e.message || 'Erreur lors de la communication avec l’assistant IA.' });
            persist();
        }
        busy = false;
        status = '';
        render();
    }

    me.send = send;

    function render() {
        const draft = el.querySelector('.ia-in')?.value || '';
        el.innerHTML = `
            <div class="ia-head"><span class="material-icons">auto_awesome</span>
                <strong>Assistant Investissement Digital<small>${me.partnerId ? esc(me.name || 'Entreprise partenaire') : 'Création rapide en vrac'}</small></strong>
                ${me.chat.length ? '<button class="ia-x" data-new title="Nouvelle conversation"><span class="material-icons" style="font-size:19px;">refresh</span></button>' : ''}
                <button class="ia-x" data-close title="Réduire l\'assistant"><span class="material-icons">chevron_right</span></button>
            </div>
            <div class="ia-body">${chatHtml()}</div>
            <div class="ia-foot">
                <textarea class="ia-in" rows="2" placeholder="${me.partnerId ? 'Collez des infos en vrac ou demandez une action…' : 'Collez toutes les infos de l\'entreprise en vrac…'}" ${busy ? 'disabled' : ''}></textarea>
                <button class="ia-send" ${busy ? 'disabled' : ''} title="Envoyer"><span class="material-icons">arrow_upward</span></button>
            </div>`;
        const body = el.querySelector('.ia-body');
        body.scrollTop = body.scrollHeight;
        const input = el.querySelector('.ia-in');
        input.value = busy ? '' : draft;
        const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(220, input.scrollHeight) + 'px'; };
        input.addEventListener('input', grow);
        grow();
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(input.value);
            }
        });
        el.querySelector('.ia-send').addEventListener('click', () => send(input.value));
        el.querySelector('[data-close]').addEventListener('click', closeInvestmentAssistant);
        el.querySelector('[data-new]')?.addEventListener('click', () => {
            if (busy) return;
            me.chat = [];
            me.responseId = null;
            persist();
            render();
        });
        el.querySelectorAll('[data-chip]').forEach(b => b.addEventListener('click', () => {
            if (/en vrac pour créer/.test(b.dataset.chip)) {
                input.focus();
                return;
            }
            send(b.dataset.chip);
        }));
    }

    render();
    if (o.initialDraft) {
        prefillInvestmentAssistant(o.initialDraft);
    } else {
        el.querySelector('.ia-in')?.focus();
    }
}
