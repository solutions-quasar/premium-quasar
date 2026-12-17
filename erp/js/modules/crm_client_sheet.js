// Client sheet (ERP › Clients › click on a client): header with contact + actions, compact figures,
// client details (read, then edit), quotes and invoices. Pure rendering: no Firebase here,
// crm.js loads the data and passes the actions (save, booking link, SMS, quotes, invoices).
import { getCurrentLanguage } from '../services/translationService.js';
import { openUnifiedCallModal } from './lead_call_workspace.js?v=2';

const isEn = () => getCurrentLanguage() === 'en';
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => parseFloat(v) || 0;
const toDate = (v) => (v?.toDate ? v.toDate() : v ? new Date(v) : null);
const fmtDate = (v) => { const d = toDate(v); return d && !isNaN(d) ? d.toLocaleDateString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const money = (v, cur = 'CAD') => new Intl.NumberFormat(isEn() ? 'en-CA' : 'fr-CA', { style: 'currency', currency: cur || 'CAD', maximumFractionDigits: 2 }).format(v);
// Sum by currency ("2 499,00 $ · 500,00 $ US")
const moneyMix = (docs) => {
    const by = {};
    docs.forEach((d) => { const c = d.currency || 'CAD'; by[c] = (by[c] || 0) + num(d.total); });
    const parts = Object.entries(by).map(([c, v]) => money(v, c));
    return parts.length ? parts.join(' · ') : money(0);
};

const CLIENT_STATUS = {
    Active: { fr: 'Actif', en: 'Active', tone: 'ok' },
    Lead: { fr: 'Prospect', en: 'Prospect', tone: 'info' },
    Inactive: { fr: 'Inactif', en: 'Inactive', tone: 'mute' }
};
const DOC_STATUS = {
    Draft: { fr: 'Brouillon', en: 'Draft', tone: 'mute' },
    Sent: { fr: 'Envoyée', en: 'Sent', tone: 'info' },
    Viewed: { fr: 'Consultée', en: 'Viewed', tone: 'info' },
    Accepted: { fr: 'Acceptée', en: 'Accepted', tone: 'ok' },
    Rejected: { fr: 'Refusée', en: 'Declined', tone: 'bad' },
    Paid: { fr: 'Payée', en: 'Paid', tone: 'ok' },
    Overdue: { fr: 'En retard', en: 'Overdue', tone: 'bad' },
    Cancelled: { fr: 'Annulée', en: 'Cancelled', tone: 'mute' }
};
const pill = (map, s) => { const m = map[s] || { fr: s || '—', en: s || '—', tone: 'mute' }; return `<span class="cs-pill ${m.tone}">${esc(L(m.fr, m.en))}</span>`; };

const STYLES = `
.cs-ov{position:fixed;inset:0;z-index:10000;background:var(--bg-dark,#0B0D10);display:flex;animation:csIn .18s ease}
@keyframes csIn{from{opacity:0}to{opacity:1}}
.cs{width:100%;height:100%;background:var(--bg-dark,#0B0D10);display:flex;flex-direction:column;overflow:hidden;color:var(--text-main)}
.cs .material-icons{font-size:18px;line-height:1}
.cs-head{flex:0 0 auto;padding:22px 32px 18px;background:linear-gradient(180deg,rgba(223,165,58,.07),rgba(223,165,58,0) 85%),var(--bg-card);border-bottom:1px solid var(--border);display:flex;gap:20px;align-items:flex-start}
.cs-av{flex:0 0 auto;width:56px;height:56px;border-radius:16px;background:linear-gradient(135deg,#f0c060,var(--gold) 55%,#b9832a);color:#141008;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:1.45rem;box-shadow:0 6px 18px rgba(223,165,58,.25)}
.cs-id{flex:1;min-width:0}
.cs-name{margin:0;font-size:1.5rem;font-weight:600;letter-spacing:-.01em;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-sub{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:6px;color:var(--text-muted);font-size:.88rem}
.cs-sub .dot{opacity:.4}
.cs-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.cs-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;border:1px solid var(--border);background:rgba(255,255,255,.03);color:var(--text-main);font-size:.82rem;text-decoration:none;max-width:100%;transition:border-color .15s,background .15s}
.cs-chip span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-chip .material-icons{font-size:15px;color:var(--gold)}
a.cs-chip:hover{border-color:rgba(223,165,58,.45);background:rgba(223,165,58,.08)}
.cs-chip.add{color:var(--text-muted);border-style:dashed;cursor:pointer;background:none;font-family:inherit}
.cs-chip.add .material-icons{color:var(--text-muted)}
.cs-chip.add:hover{color:var(--text-main);border-color:rgba(223,165,58,.45)}
.cs-act{display:flex;align-items:center;gap:8px;flex:0 0 auto}
.cs-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;padding:0 15px;border-radius:10px;border:1px solid var(--border);background:rgba(255,255,255,.03);color:var(--text-main);font:600 .85rem/1 Inter,sans-serif;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,opacity .15s}
.cs-btn:hover{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.16)}
.cs-btn.gold{background:var(--gold);border-color:var(--gold);color:#141008}
.cs-btn.gold:hover{background:#ebb34a}
.cs-btn.line{border-color:rgba(223,165,58,.4);color:var(--gold)}
.cs-btn.line:hover{background:rgba(223,165,58,.1)}
.cs-btn:disabled{opacity:.45;cursor:not-allowed}
.cs-btn.icon{width:38px;padding:0}
.cs-x{margin-left:4px}
.cs-body{flex:1;min-height:0;overflow-y:auto;padding:24px 32px 32px;display:flex;flex-direction:column;gap:20px}
.cs-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.cs-kpi{padding:14px 16px;border-radius:14px;border:1px solid var(--border);background:var(--bg-card)}
.cs-kpi .k{font-size:.72rem;text-transform:uppercase;letter-spacing:.08em;color:var(--text-muted);display:flex;align-items:center;gap:6px}
.cs-kpi .k .material-icons{font-size:15px;color:var(--gold)}
.cs-kpi .v{font-size:1.3rem;font-weight:600;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cs-kpi .s{font-size:.78rem;color:var(--text-muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cs-kpi.main{background:linear-gradient(135deg,rgba(223,165,58,.12),rgba(223,165,58,.02));border-color:rgba(223,165,58,.25)}
.cs-kpi.main .v{color:var(--gold)}
.cs-grid{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:20px;align-items:start}
.cs-card{border:1px solid var(--border);border-radius:14px;background:var(--bg-card);overflow:hidden}
.cs-ch{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 18px;border-bottom:1px solid var(--border)}
.cs-ch h3{margin:0;font-size:.98rem;font-weight:600;display:flex;align-items:center;gap:8px}
.cs-ch h3 .material-icons{color:var(--gold)}
.cs-ch .n{font-size:.75rem;color:var(--text-muted);font-weight:500;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.05)}
.cs-link{background:none;border:0;color:var(--gold);font:600 .82rem Inter,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:5px;padding:4px 2px}
.cs-link:hover{text-decoration:underline}
.cs-dl{margin:0;padding:6px 18px 12px}
.cs-dl .r{display:grid;grid-template-columns:150px minmax(0,1fr);gap:12px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.05);font-size:.88rem}
.cs-dl .r:last-child{border-bottom:0}
.cs-dl dt{color:var(--text-muted)}
.cs-dl dd{margin:0;word-break:break-word}
.cs-dl dd.empty{color:var(--text-muted);opacity:.6;font-style:italic}
.cs-dl dd a{color:var(--text-main);text-decoration:none;border-bottom:1px dotted rgba(255,255,255,.3)}
.cs-dl dd a:hover{color:var(--gold);border-color:var(--gold)}
.cs-sec{font-size:.7rem;text-transform:uppercase;letter-spacing:.1em;color:var(--gold);opacity:.85;margin:14px 0 2px}
.cs-sec:first-child{margin-top:6px}
.cs-form{display:none;padding:16px 18px 18px;grid-template-columns:1fr 1fr;gap:12px 14px}
.cs-edit .cs-form{display:grid}
.cs-edit .cs-dl{display:none}
.cs-f{display:flex;flex-direction:column;gap:6px;min-width:0}
.cs-f.w{grid-column:1/-1}
.cs-f label{font-size:.74rem;color:var(--text-muted);font-weight:500}
.cs-f input,.cs-f select{height:40px;padding:0 12px;border-radius:9px;border:1px solid var(--border);background:var(--bg-dark);color:var(--text-main);font:400 .9rem Inter,sans-serif;width:100%;outline:none;transition:border-color .15s,box-shadow .15s}
.cs-f input:focus,.cs-f select:focus{border-color:rgba(223,165,58,.6);box-shadow:0 0 0 3px rgba(223,165,58,.12)}
.cs-f .h{font-size:.74rem;color:var(--text-muted);opacity:.8;line-height:1.35}
.cs-docs{display:flex;flex-direction:column;gap:20px}
.cs-row{display:flex;align-items:center;gap:14px;padding:13px 18px;border-bottom:1px solid rgba(255,255,255,.05);cursor:pointer;transition:background .15s;width:100%;background:none;border-left:0;border-right:0;border-top:0;color:inherit;text-align:left;font:inherit}
.cs-row:last-child{border-bottom:0}
.cs-row:hover{background:rgba(255,255,255,.03)}
.cs-row .ic{flex:0 0 auto;width:34px;height:34px;border-radius:10px;background:rgba(255,255,255,.04);display:flex;align-items:center;justify-content:center;color:var(--text-muted)}
.cs-row .t{flex:1;min-width:0}
.cs-row .t b{display:block;font-weight:600;font-size:.9rem}
.cs-row .t small{color:var(--text-muted);font-size:.78rem}
.cs-row .a{text-align:right;flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-end;gap:5px}
.cs-row .a b{font-weight:600;font-size:.95rem;font-variant-numeric:tabular-nums}
.cs-row .chev{color:var(--text-muted);opacity:.5}
.cs-pill{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;font-size:.72rem;font-weight:600;border:1px solid transparent;white-space:nowrap}
.cs-pill.ok{color:#5fd68a;background:rgba(33,186,69,.12);border-color:rgba(33,186,69,.25)}
.cs-pill.info{color:#7fd3f0;background:rgba(49,204,236,.1);border-color:rgba(49,204,236,.22)}
.cs-pill.bad{color:#ff7b86;background:rgba(193,0,21,.14);border-color:rgba(193,0,21,.3)}
.cs-pill.mute{color:var(--text-muted);background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.08)}
.cs-pill.gold{color:var(--gold);background:rgba(223,165,58,.1);border-color:rgba(223,165,58,.28)}
.cs-empty{padding:28px 22px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px}
.cs-empty .material-icons{font-size:30px;color:var(--gold);opacity:.55}
.cs-empty b{font-weight:600;font-size:.92rem}
.cs-empty p{margin:0 0 6px;color:var(--text-muted);font-size:.83rem;max-width:340px;line-height:1.45}
.cs-foot{flex:0 0 auto;display:flex;align-items:center;justify-content:flex-end;gap:10px;padding:14px 32px;border-top:1px solid var(--border);background:var(--bg-card)}
.cs-foot .hint{margin-right:auto;font-size:.8rem;color:var(--text-muted);display:flex;align-items:center;gap:6px}
.cs-foot .hint.dirty{color:var(--gold)}
@media (min-width:1500px){.cs-grid{grid-template-columns:minmax(0,4fr) minmax(0,8fr)}.cs-docs{display:grid;grid-template-columns:1fr 1fr;align-items:start}}
@media (max-width:980px){.cs-grid{grid-template-columns:1fr}.cs-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:760px){
 .cs{overflow-y:auto;overflow-x:hidden;display:block}
 .cs-body{overflow:visible}
 .cs-sub .dot{display:none}
 .cs-chips{gap:6px}
 .cs-head{padding:16px 16px 14px;flex-wrap:wrap;gap:12px 14px;position:relative}
 .cs-av{width:46px;height:46px;border-radius:13px;font-size:1.2rem}
 .cs-id{flex:1 1 calc(100% - 110px)}
 .cs-name{font-size:1.2rem;padding-right:40px;white-space:normal}
 .cs-x{position:absolute;top:12px;right:12px}
 .cs-act{order:3;width:100%;display:grid;grid-template-columns:1fr 1fr;gap:8px}
 .cs-act .cs-btn{width:100%;height:42px}
 .cs-act .cs-btn.gold{grid-column:1/-1}
 .cs-act .cs-x{width:38px}
 .cs-body{padding:16px;gap:16px}
 .cs-kpis{gap:10px}
 .cs-kpi{padding:12px 13px}
 .cs-kpi .v{font-size:1.1rem}
 .cs-kpi .s{white-space:normal}
 .cs-dl{padding:4px 14px 10px}
 .cs-dl .r{grid-template-columns:1fr;gap:2px;padding:9px 0}
 .cs-dl dt{font-size:.76rem}
 .cs-form{grid-template-columns:1fr;padding:14px}
 .cs-f input,.cs-f select{font-size:16px;height:44px}
 .cs-ch{padding:12px 14px}
 .cs-row{padding:12px 14px;gap:12px}
 .cs-row .chev{display:none}
 .cs-foot{position:sticky;bottom:0;z-index:2;padding:12px 16px calc(12px + env(safe-area-inset-bottom))}
 .cs-foot .hint{display:none}
 .cs-foot .cs-btn{flex:1;height:44px}
}
`;

function ensureStyles() {
    let s = document.getElementById('crm-sheet-css');
    if (s) return;
    s = document.createElement('style'); s.id = 'crm-sheet-css'; s.textContent = STYLES; document.head.appendChild(s);
}

/**
 * Draws the client sheet in `host`.
 * ctx: { quotes, invoices, taxRules, onSave(values) -> Promise, onClose(), onBook(), onSms()|null,
 *        onNewQuote()|null, onOpenQuote(q), onOpenInvoice(inv) }
 */
export function openClientSheet(host, client, ctx = {}) {
    ensureStyles();
    const quotes = ctx.quotes || [], invoices = ctx.invoices || [];
    const rules = ctx.taxRules || [];
    const c = { ...client };

    const paid = invoices.filter((i) => i.status === 'Paid');
    const due = invoices.filter((i) => i.status !== 'Paid' && i.status !== 'Draft' && i.status !== 'Cancelled');
    const accepted = quotes.filter((q) => q.status === 'Accepted');
    const pending = quotes.filter((q) => q.status === 'Sent' || q.status === 'Viewed');
    const since = fmtDate(c.createdAt);
    const location = [c.city, c.state].filter(Boolean).join(', ');
    const fullAddress = [c.address, location, c.zip].filter(Boolean).join(', ');
    const langLabel = c.preferredLanguage === 'en' ? 'English' : 'Français';
    const showCompany = c.company && c.company.trim().toLowerCase() !== String(c.name || '').trim().toLowerCase();

    const row = (dt, dd, href) => `<div class="r"><dt>${dt}</dt>${dd ? `<dd>${href ? `<a href="${esc(href)}" ${href.startsWith('http') ? 'target="_blank" rel="noopener"' : ''}>${esc(dd)}</a>` : esc(dd)}</dd>` : `<dd class="empty">${L('Non renseigné', 'Not provided')}</dd>`}</div>`;
    const field = (id, label, value, { type = 'text', ph = '', wide = false } = {}) =>
        `<div class="cs-f${wide ? ' w' : ''}"><label for="${id}">${label}</label><input type="${type}" id="${id}" value="${esc(value)}" placeholder="${esc(ph)}" autocomplete="off"></div>`;
    const docRow = (d, kind) => `
        <button type="button" class="cs-row" data-open="${kind}" data-id="${esc(d.id)}">
            <span class="ic"><span class="material-icons">${kind === 'quote' ? 'request_quote' : 'receipt_long'}</span></span>
            <span class="t"><b>${kind === 'quote' ? L('Soumission', 'Quote') : L('Facture', 'Invoice')} ${esc(d.number ? '#' + d.number : '')}</b><small>${esc(fmtDate(d.createdAt || d.date))}</small></span>
            <span class="a"><b>${esc(money(num(d.total), d.currency))}</b>${pill(DOC_STATUS, d.status)}</span>
            <span class="material-icons chev">chevron_right</span>
        </button>`;

    host.innerHTML = `
    <div class="cs-ov" data-ov>
      <div class="cs" role="dialog" aria-modal="true" aria-label="${esc(c.name || '')}">
        <header class="cs-head">
          <div class="cs-av">${esc((c.name || c.company || '?').trim().charAt(0).toUpperCase())}</div>
          <div class="cs-id">
            <h2 class="cs-name">${esc(c.name || c.company || L('Client sans nom', 'Unnamed client'))}</h2>
            <div class="cs-sub">
              ${showCompany ? `<span>${esc(c.company)}</span><span class="dot">•</span>` : ''}
              ${pill(CLIENT_STATUS, c.status)}
              <span class="cs-pill gold">${c.preferredLanguage === 'en' ? 'EN' : 'FR'}</span>
              ${since ? `<span class="dot">•</span><span>${L('Client depuis le', 'Client since')} ${esc(since)}</span>` : ''}
            </div>
            <div class="cs-chips">
              ${c.email ? `<a class="cs-chip" href="mailto:${esc(c.email)}" title="${L('Écrire un courriel', 'Send an email')}"><span class="material-icons">mail</span><span>${esc(c.email)}</span></a>` : `<button type="button" class="cs-chip add" data-edit="cs-email"><span class="material-icons">add</span><span>${L('Ajouter un courriel', 'Add an email')}</span></button>`}
              ${c.phone ? `<button type="button" class="cs-chip" data-act="call" title="${L('Appeler depuis l\'ERP (Twilio WebRTC)', 'Call from ERP (Twilio WebRTC)')}"><span class="material-icons">call</span><span>${esc(c.phone)}</span></button>` : `<button type="button" class="cs-chip add" data-edit="cs-phone"><span class="material-icons">add</span><span>${L('Ajouter un téléphone', 'Add a phone')}</span></button>`}
              ${fullAddress ? `<a class="cs-chip" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}" target="_blank" rel="noopener" title="${L('Voir sur la carte', 'View on map')}"><span class="material-icons">place</span><span>${esc(location || c.address)}</span></a>` : ''}
            </div>
          </div>
          <div class="cs-act">
            ${ctx.onNewQuote ? `<button type="button" class="cs-btn gold" data-act="quote"><span class="material-icons">add</span>${L('Créer une soumission', 'Create a quote')}</button>` : ''}
            <button type="button" class="cs-btn line" data-act="book" title="${L('Lien de réservation personnel (page /rdv préremplie)', 'Personal booking link (prefilled /rdv page)')}"><span class="material-icons">event_available</span>${L('Lien de réservation', 'Booking link')}</button>
            ${ctx.onSms && c.phone ? `<button type="button" class="cs-btn" data-act="sms"><span class="material-icons">textsms</span>${L('SMS IA', 'AI SMS')}</button>` : ''}
            <button type="button" class="cs-btn icon cs-x" data-act="close" aria-label="${L('Fermer', 'Close')}"><span class="material-icons">close</span></button>
          </div>
        </header>

        <div class="cs-body">
          <section class="cs-kpis">
            <div class="cs-kpi main"><div class="k"><span class="material-icons">payments</span>${L('Encaissé', 'Collected')}</div><div class="v">${esc(moneyMix(paid))}</div><div class="s">${due.length ? `${L('À recevoir', 'Outstanding')} : ${esc(moneyMix(due))}` : L('Rien à recevoir', 'Nothing outstanding')}</div></div>
            <div class="cs-kpi"><div class="k"><span class="material-icons">request_quote</span>${L('Soumissions', 'Quotes')}</div><div class="v">${quotes.length}</div><div class="s">${quotes.length ? `${accepted.length} ${L(accepted.length > 1 ? 'acceptées' : 'acceptée', 'accepted')} · ${pending.length} ${L('en attente', 'pending')}` : L('Aucune pour l’instant', 'None yet')}</div></div>
            <div class="cs-kpi"><div class="k"><span class="material-icons">receipt_long</span>${L('Factures', 'Invoices')}</div><div class="v">${invoices.length}</div><div class="s">${invoices.length ? `${paid.length} ${L(paid.length > 1 ? 'payées' : 'payée', 'paid')} · ${due.length} ${L('impayée' + (due.length > 1 ? 's' : ''), 'unpaid')}` : L('Aucune pour l’instant', 'None yet')}</div></div>
            <div class="cs-kpi"><div class="k"><span class="material-icons">translate</span>${L('Langue de communication', 'Communication language')}</div><div class="v">${langLabel}</div><div class="s">${L('Courriels, factures et invitations', 'Emails, invoices and invitations')}</div></div>
          </section>

          <div class="cs-grid">
            <section class="cs-card" id="cs-info">
              <div class="cs-ch">
                <h3><span class="material-icons">badge</span>${L('Fiche client', 'Client details')}</h3>
                <button type="button" class="cs-link" data-act="edit"><span class="material-icons">edit</span>${L('Modifier', 'Edit')}</button>
              </div>
              <dl class="cs-dl">
                <div class="cs-sec">${L('Contact', 'Contact')}</div>
                ${row(L('Nom du contact', 'Contact name'), c.name)}
                ${row(L('Entreprise', 'Company'), c.company)}
                ${row(L('Courriel', 'Email'), c.email, c.email ? `mailto:${c.email}` : '')}
                ${row(L('Téléphone', 'Phone'), c.phone, c.phone ? `tel:${String(c.phone).replace(/[^\d+]/g, '')}` : '')}
                <div class="cs-sec">${L('Adresse', 'Address')}</div>
                ${row(L('Adresse', 'Street'), c.address)}
                ${row(L('Ville', 'City'), c.city)}
                ${row(L('Province / État', 'Province / State'), c.state)}
                <div class="cs-sec">${L('Facturation', 'Billing')}</div>
                ${row(L('Statut', 'Status'), c.status ? L((CLIENT_STATUS[c.status] || { fr: c.status }).fr, (CLIENT_STATUS[c.status] || { en: c.status }).en) : '')}
                ${row(L('Taxes par défaut', 'Default taxes'), c.defaultTaxProvince || L('Selon l’adresse', 'Based on address'))}
                ${row(L('Langue', 'Language'), langLabel)}
              </dl>
              <div class="cs-form">
                ${field('cs-name', L('Nom du contact', 'Contact name'), c.name, { ph: L('Prénom Nom', 'First Last') })}
                ${field('cs-company', L('Entreprise', 'Company'), c.company, { ph: L('Nom de l’entreprise', 'Company name') })}
                ${field('cs-email', L('Courriel', 'Email'), c.email, { type: 'email', ph: 'nom@entreprise.com' })}
                ${field('cs-phone', L('Téléphone', 'Phone'), c.phone, { type: 'tel', ph: '+1 506 555-0123' })}
                ${field('cs-address', L('Adresse', 'Street address'), c.address, { wide: true, ph: L('123, rue Principale', '123 Main Street') })}
                ${field('cs-city', L('Ville', 'City'), c.city)}
                ${field('cs-state', L('Province / État', 'Province / State'), c.state)}
                <div class="cs-f"><label for="cs-status">${L('Statut', 'Status')}</label><select id="cs-status">
                  ${Object.entries(CLIENT_STATUS).map(([k, v]) => `<option value="${k}" ${c.status === k ? 'selected' : ''}>${L(v.fr, v.en)}</option>`).join('')}
                  ${c.status && !CLIENT_STATUS[c.status] ? `<option value="${esc(c.status)}" selected>${esc(c.status)}</option>` : ''}
                </select></div>
                <div class="cs-f"><label for="cs-lang">${L('Langue de communication', 'Communication language')}</label><select id="cs-lang">
                  <option value="fr" ${c.preferredLanguage !== 'en' ? 'selected' : ''}>Français</option>
                  <option value="en" ${c.preferredLanguage === 'en' ? 'selected' : ''}>English</option>
                </select></div>
                <div class="cs-f w"><label for="cs-tax">${L('Taxes par défaut', 'Default taxes')}</label><select id="cs-tax">
                  <option value="">${L('Selon l’adresse du client', 'Based on the client’s address')}</option>
                  ${rules.map((r) => `<option value="${esc(r.province)}" ${c.defaultTaxProvince === r.province ? 'selected' : ''}>${esc(r.province)}</option>`).join('')}
                  ${c.defaultTaxProvince && !rules.some((r) => r.province === c.defaultTaxProvince) ? `<option value="${esc(c.defaultTaxProvince)}" selected>${esc(c.defaultTaxProvince)}</option>` : ''}
                </select><span class="h">${L('Appliquées automatiquement aux soumissions et factures de ce client.', 'Applied automatically to this client’s quotes and invoices.')}</span></div>
              </div>
            </section>

            <div class="cs-docs">
              <section class="cs-card">
                <div class="cs-ch"><h3><span class="material-icons">request_quote</span>${L('Soumissions', 'Quotes')}</h3>${quotes.length ? `<span class="n">${quotes.length}</span>` : ''}</div>
                ${quotes.length ? quotes.map((q) => docRow(q, 'quote')).join('') : `
                  <div class="cs-empty"><span class="material-icons">request_quote</span><b>${L('Aucune soumission', 'No quotes yet')}</b>
                    <p>${L('Préparez une soumission pour ce client : ses coordonnées et ses taxes sont déjà remplies.', 'Prepare a quote for this client: contact details and taxes are already filled in.')}</p>
                    ${ctx.onNewQuote ? `<button type="button" class="cs-btn line" data-act="quote"><span class="material-icons">add</span>${L('Créer une soumission', 'Create a quote')}</button>` : ''}
                  </div>`}
              </section>
              <section class="cs-card">
                <div class="cs-ch"><h3><span class="material-icons">receipt_long</span>${L('Factures', 'Invoices')}</h3>${invoices.length ? `<span class="n">${invoices.length}</span>` : ''}</div>
                ${invoices.length ? invoices.map((i) => docRow(i, 'invoice')).join('') : `
                  <div class="cs-empty"><span class="material-icons">receipt_long</span><b>${L('Aucune facture', 'No invoices yet')}</b>
                    <p>${L('Une facture est créée quand une soumission acceptée est convertie.', 'An invoice is created when an accepted quote is converted.')}</p>
                  </div>`}
              </section>
            </div>
          </div>
        </div>

        <footer class="cs-foot">
          <span class="hint" id="cs-hint"></span>
          <button type="button" class="cs-btn" data-act="cancel">${L('Fermer', 'Close')}</button>
          <button type="button" class="cs-btn gold" data-act="primary"><span class="material-icons">edit</span>${L('Modifier la fiche', 'Edit details')}</button>
        </footer>
      </div>
    </div>`;

    const root = host.querySelector('.cs-ov');
    // Full screen, beside the ERP sidebar (desktop); whole screen on tablets and phones
    const main = document.getElementById('main-content');
    const place = () => { root.style.left = (main && innerWidth >= 1024 ? Math.max(0, Math.round(main.getBoundingClientRect().left)) : 0) + 'px'; };
    place();
    const ro = typeof ResizeObserver === 'function' && main ? new ResizeObserver(place) : null;
    ro?.observe(main);
    window.addEventListener('resize', place);
    document.addEventListener('transitionend', place); // sidebar collapsed / expanded
    const unplace = () => { ro?.disconnect(); window.removeEventListener('resize', place); document.removeEventListener('transitionend', place); };
    host._csCleanup?.(); host._csCleanup = unplace;
    const info = root.querySelector('#cs-info');
    const btnCancel = root.querySelector('[data-act="cancel"]');
    const btnPrimary = root.querySelector('[data-act="primary"]');
    const hint = root.querySelector('#cs-hint');
    const ids = { name: 'cs-name', company: 'cs-company', email: 'cs-email', phone: 'cs-phone', address: 'cs-address', city: 'cs-city', state: 'cs-state', status: 'cs-status', preferredLanguage: 'cs-lang', defaultTaxProvince: 'cs-tax' };
    const values = () => Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, root.querySelector('#' + id).value.trim()]));
    const initial = values();
    const isDirty = () => { const v = values(); return Object.keys(v).some((k) => v[k] !== initial[k]); };
    let editing = false, saving = false;

    const paintFoot = () => {
        if (!editing) {
            btnCancel.textContent = L('Fermer', 'Close');
            btnPrimary.innerHTML = `<span class="material-icons">edit</span>${L('Modifier la fiche', 'Edit details')}`;
            btnPrimary.disabled = false;
            hint.className = 'hint'; hint.innerHTML = '';
            return;
        }
        const dirty = isDirty();
        btnCancel.textContent = L('Annuler', 'Cancel');
        btnPrimary.innerHTML = saving ? `<span class="material-icons rotating">refresh</span>${L('Enregistrement…', 'Saving…')}` : `<span class="material-icons">check</span>${L('Enregistrer', 'Save')}`;
        btnPrimary.disabled = saving || !dirty;
        hint.className = 'hint' + (dirty ? ' dirty' : '');
        hint.innerHTML = dirty ? `<span class="material-icons">fiber_manual_record</span>${L('Modifications non enregistrées', 'Unsaved changes')}` : L('Modifiez les champs puis enregistrez.', 'Edit the fields, then save.');
    };
    const setEditing = (on, focusId) => {
        editing = on;
        info.classList.toggle('cs-edit', on);
        root.querySelector('[data-act="edit"]').style.visibility = on ? 'hidden' : '';
        if (!on) Object.entries(ids).forEach(([k, id]) => { root.querySelector('#' + id).value = initial[k]; });
        paintFoot();
        if (on) {
            info.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            const el = root.querySelector('#' + (focusId || 'cs-name'));
            setTimeout(() => el?.focus(), 60);
        }
    };
    const close = async () => {
        if (editing && isDirty()) {
            const ok = window.erpConfirm ? await window.erpConfirm(L('Fermer sans enregistrer les modifications ?', 'Close without saving your changes?'), L('Modifications non enregistrées', 'Unsaved changes')) : true;
            if (!ok) return;
        }
        document.removeEventListener('keydown', onKey); unplace();
        host.innerHTML = '';
        ctx.onClose?.();
    };
    const save = async () => {
        if (saving || !isDirty()) return;
        saving = true; paintFoot();
        try {
            await ctx.onSave?.(values());
            saving = false;
            document.removeEventListener('keydown', onKey); unplace();
        } catch (e) {
            saving = false; paintFoot();
        }
    };
    const onKey = (e) => {
        if (!host.isConnected || !root.isConnected) { document.removeEventListener('keydown', onKey); unplace(); return; }
        if (!root.getClientRects().length) return; // page changed: sheet hidden
        if (e.key === 'Escape' && !document.querySelector('.erp-modal-backdrop')) { e.preventDefault(); editing ? setEditing(false) : close(); }
        if ((e.ctrlKey || e.metaKey) && e.key === 's' && editing) { e.preventDefault(); save(); }
    };
    document.addEventListener('keydown', onKey);

    root.addEventListener('input', () => editing && paintFoot());
    root.addEventListener('change', () => editing && paintFoot());
    root.addEventListener('click', (e) => {
        if (e.target === root) return close();
        const edit = e.target.closest('[data-edit]');
        if (edit) return setEditing(true, edit.dataset.edit);
        const open = e.target.closest('[data-open]');
        if (open) {
            const list = open.dataset.open === 'quote' ? quotes : invoices;
            const d = list.find((x) => String(x.id) === open.dataset.id);
            if (d) (open.dataset.open === 'quote' ? ctx.onOpenQuote : ctx.onOpenInvoice)?.(d);
            return;
        }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'close') close();
        else if (act === 'edit') setEditing(true);
        else if (act === 'cancel') editing ? setEditing(false) : close();
        else if (act === 'primary') editing ? save() : setEditing(true);
        else if (act === 'book') ctx.onBook?.();
        else if (act === 'sms') ctx.onSms?.();
        else if (act === 'call' && c.phone) openUnifiedCallModal({
            id: c.leadId || null,
            phone: c.phone,
            business_name: c.company || c.name || '',
            dm_name: c.name || '',
            email: c.email || '',
            city: c.city || '',
            state: c.state || '',
            lang: c.preferredLanguage || 'fr'
        });
        else if (act === 'quote') ctx.onNewQuote?.();
    });
    paintFoot();
    return { close };
}
