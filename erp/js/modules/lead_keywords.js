// High-intent searches of a lead (customers ready to buy): one click opens the Google results for its city.
import { api } from './coldcall_live.js?v=8';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const WHY = { urgent: ['bolt', 'Besoin urgent', 'Urgent need'], hire: ['person_search', 'Cherche un fournisseur', 'Looking for a provider'], price: ['sell', 'Compare les prix', 'Comparing prices'], book: ['event_available', 'Veut réserver', 'Wants to book'] };
const CA = /^(AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)$/i;
const isCA = (lead) => CA.test((lead.state || '').trim()) || /canada|qu[ée]bec|ontario/i.test(`${lead.country || ''} ${lead.state || ''} ${lead.address || ''}`) || /^ca$/i.test(lead.country || '');
const isFR = (lead) => /qu[ée]bec|\bQC\b/i.test(`${lead.state || ''} ${lead.address || ''}`) || /^fr/.test(lead.preferredLanguage || '');

/** Google results for this search in the lead's city (pws=0: not personalised; country and language of the lead). */
export function googleUrl(text, lead) {
    const place = [String(lead.city || '').split(',')[0].trim(), String(lead.state || '').trim()].filter(Boolean).join(' ');
    return `https://www.google.com/search?${new URLSearchParams({ q: `${text} ${place}`.trim(), gl: isCA(lead) ? 'ca' : 'us', hl: isFR(lead) ? 'fr' : 'en', pws: '0' })}`;
}

export function mountLeadKeywords(host, lead) {
    if (!host || !lead?.id) return;
    let list = lead.intent_keywords?.list || [], busy = false, error = '';
    const draw = () => {
        if (!host.isConnected) return;
        host.innerHTML = `<div class="lead-card-head">
                <span class="lead-card-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><circle cx="11" cy="11" r="3"/><path d="m21 21-4.3-4.3"/></svg></span>
                <span class="lead-card-title" title="${esc(L('Estimation de l’IA d’après le site et le métier, sans volume de recherche', 'AI estimate from the site and the trade, no search volume'))}">${esc(L('Recherches à forte intention', 'High-intent searches'))}</span>
                ${busy ? '' : `<div class="lead-card-actions"><button type="button" data-kw-gen class="btn btn-xs" style="font-size:.7rem;padding:2px 8px" title="${esc(L('Générer une nouvelle liste', 'Generate a new list'))}"><span class="material-icons" style="font-size:14px">refresh</span></button></div>`}
            </div>
            ${busy ? `<div class="text-xs text-muted">${esc(L('Recherche des mots-clés…', 'Finding keywords…'))}</div>` : ''}
            ${error ? `<div class="text-xs text-danger">${esc(error)}</div>` : ''}
            <div style="display:flex;flex-wrap:wrap;gap:5px">${busy ? '' : list.map(k => { const w = WHY[k.why] || WHY.hire; return `<a href="${esc(googleUrl(k.text, lead))}" target="_blank" rel="noopener noreferrer" class="pain-chip" title="${esc(L(w[1], w[2]))}" style="display:inline-flex;align-items:center;gap:4px;font-size:.75rem;padding:4px 10px;text-decoration:none"><span class="material-icons" style="font-size:13px;color:var(--gold)">${w[0]}</span>${esc(k.text)}</a>`; }).join('')}</div>`;
    };
    const load = async (force) => {
        if (busy) return;
        busy = true; error = ''; draw();
        try {
            list = (await api(`/audits/${encodeURIComponent(lead.id)}/keywords`, { method: 'POST', body: JSON.stringify({ force }) })).keywords || [];
            lead.intent_keywords = { list };
        } catch (e) { error = e.message; }
        busy = false; draw();
    };
    host.onclick = (e) => { if (e.target.closest('[data-kw-gen]')) load(true); };
    draw();
    // First opening of this lead: found once, then kept on the lead. Not for a card only passed over quickly.
    if (!list.length) setTimeout(() => { if (host.isConnected) load(false); }, 1200);
}
