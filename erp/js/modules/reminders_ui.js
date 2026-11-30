/**
 * "Appointment reminders" card (ERP › project › Phone, and the client portal › Connect).
 * Reminders go out automatically before each appointment booked by the assistant,
 * on the first channel that works: SMS → email → WhatsApp (approved template).
 */
const isEn = () => { if (window.MP_LANG) return window.MP_LANG !== 'fr'; try { return (localStorage.getItem('erp_lang') || 'en') !== 'fr'; } catch (_) { return true; } };
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (iso) => iso ? new Date(iso).toLocaleString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';

const STYLES = `
.rm-card { background:var(--bg-card, #121418); border:1px solid var(--border, #2d3139); border-radius:16px; padding:18px; }
.rm-card h3 { margin:0; font-size:1.05rem; display:flex; align-items:center; gap:8px; }
.rm-card h3 .material-icons { color:var(--gold, #dfa53a); }
.rm-dim { color:var(--text-dim, #94a3b8); font-size:.82rem; line-height:1.45; }
.rm-row { display:flex; flex-wrap:wrap; gap:14px; margin-top:14px; }
.rm-field { display:flex; flex-direction:column; gap:6px; flex:1 1 220px; min-width:0; }
.rm-field > span { font-size:.78rem; font-weight:600; }
.rm-input { background:var(--bg-dark, #0d0f12); border:1px solid var(--border, #2d3139); color:inherit; border-radius:8px; padding:9px 11px; font:inherit; font-size:.88rem; width:100%; box-sizing:border-box; }
.rm-chk { display:flex; align-items:center; gap:8px; padding:9px 11px; border:1px solid var(--border, #2d3139); border-radius:10px; cursor:pointer; font-size:.86rem; }
.rm-chk input { accent-color:var(--gold, #dfa53a); }
.rm-hours { display:flex; gap:8px; flex-wrap:wrap; }
.rm-hours label { display:flex; align-items:center; gap:6px; padding:7px 11px; border:1px solid var(--border, #2d3139); border-radius:20px; cursor:pointer; font-size:.84rem; }
.rm-btn { border:0; border-radius:8px; padding:9px 16px; font-weight:700; cursor:pointer; background:var(--gold, #dfa53a); color:#000; }
.rm-btn.ghost { background:transparent; color:inherit; border:1px solid var(--border, #2d3139); }
.rm-btn:disabled { opacity:.6; cursor:default; }
.rm-switch { display:flex; align-items:center; gap:10px; cursor:pointer; font-weight:600; font-size:.9rem; }
.rm-switch input { width:18px; height:18px; accent-color:var(--gold, #dfa53a); }
.rm-list { margin-top:8px; display:flex; flex-direction:column; gap:6px; }
.rm-item { display:flex; gap:8px; align-items:flex-start; font-size:.82rem; padding:8px 10px; border-radius:8px; background:rgba(255,255,255,.03); }
.rm-item .material-icons { font-size:1.05rem; }
.rm-note { margin-top:10px; padding:10px 12px; border-radius:10px; font-size:.82rem; }
.rm-note.ok { background:#3ecf8e14; border:1px solid #3ecf8e55; }
.rm-note.err { background:#ef444414; border:1px solid #ef444455; }
details.rm-more summary { cursor:pointer; font-size:.84rem; font-weight:600; margin-top:14px; }
`;

const CH = () => ({
    sms: ['sms', L('Texto (SMS)', 'Text (SMS)'), L('Le plus efficace. Demande le numéro texto du projet.', 'Most effective. Needs the project\'s text number.')],
    email: ['mail', L('Courriel', 'Email'), L('Envoyé depuis le Gmail connecté, si on a l\'adresse du client.', 'Sent from the connected Gmail, when we have the customer\'s address.')],
    whatsapp: ['forum', 'WhatsApp', L('Avec un modèle approuvé (obligatoire chez WhatsApp).', 'With an approved template (required by WhatsApp).')]
});

/** @param {HTMLElement} el  @param {{ projectId, apiBase, getToken, isStaff }} opts */
export function renderReminders(el, opts) {
    if (!document.getElementById('rm-styles')) {
        const st = document.createElement('style'); st.id = 'rm-styles'; st.textContent = STYLES; document.head.appendChild(st);
    }
    const api = async (path, method = 'GET', body) => {
        const res = await fetch(`${opts.apiBase}/api/mp/projects/${encodeURIComponent(opts.projectId)}/reminders${path}`, {
            method, headers: { Authorization: `Bearer ${await opts.getToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || d.success === false) throw new Error(d.error || `HTTP ${res.status}`);
        return d;
    };
    let data = null;

    // Server reasons ("sms: no text number | email: no address") in plain words
    const WHY = () => ({
        'sms: no phone': L('SMS : pas de numéro', 'SMS: no number'),
        'sms: no text number': L('SMS : aucun numéro texto dans ce projet', 'SMS: no text number in this project'),
        'email: no address': L('courriel : pas d\'adresse', 'email: no address'),
        'email: no Gmail connected': L('courriel : aucun Gmail connecté', 'email: no Gmail connected'),
        'whatsapp: no phone': L('WhatsApp : pas de numéro', 'WhatsApp: no number'),
        'whatsapp: no template chosen': L('WhatsApp : aucun modèle choisi', 'WhatsApp: no template chosen'),
        'whatsapp: not connected': L('WhatsApp : non connecté', 'WhatsApp: not connected')
    });
    const human = (txt) => String(txt || '').split(' | ').map(p => WHY()[p] || p).join(' · ');
    const reasonText = (r) => ({
        disabled: L('rappels désactivés', 'reminders off'), appointment_passed: L('rendez-vous déjà passé', 'appointment already passed'),
        subscription_inactive: L('abonnement arrêté', 'subscription stopped')
    }[r] || human(r));

    function render(note = '') {
        const s = data.settings;
        const ch = CH();
        el.innerHTML = `<div class="rm-card">
            <h3><span class="material-icons">alarm</span>${L('Rappels de rendez-vous', 'Appointment reminders')}</h3>
            <div class="rm-dim" style="margin-top:6px;">${L('Avant chaque rendez-vous pris par votre assistant, un rappel part tout seul. Il réduit les absences. Il passe par le premier canal disponible dans l\'ordre ci-dessous.', 'Before each appointment booked by your assistant, a reminder goes out on its own. It reduces no-shows. It uses the first available channel in the order below.')}</div>

            <div class="rm-row"><label class="rm-switch"><input type="checkbox" id="rm-on" ${s.enabled ? 'checked' : ''}>${L('Envoyer les rappels automatiquement', 'Send reminders automatically')}</label></div>

            <div class="rm-row">
                <div class="rm-field"><span>${L('Quand', 'When')}</span>
                    <div class="rm-hours">${[48, 24, 4, 2, 1].map(h => `<label><input type="checkbox" data-h="${h}" ${s.hoursBefore.includes(h) ? 'checked' : ''}>${h} h ${L('avant', 'before')}</label>`).join('')}</div>
                    <small class="rm-dim">${L('3 rappels au maximum.', 'Up to 3 reminders.')}</small></div>
                <div class="rm-field" style="flex:0 1 220px;"><span>${L('Langue des rappels', 'Reminder language')}</span>
                    <select class="rm-input" id="rm-lang">
                        <option value="both" ${s.lang === 'both' ? 'selected' : ''}>${L('Français et anglais', 'French and English')}</option>
                        <option value="fr" ${s.lang === 'fr' ? 'selected' : ''}>${L('Français', 'French')}</option>
                        <option value="en" ${s.lang === 'en' ? 'selected' : ''}>${L('Anglais', 'English')}</option>
                    </select></div>
            </div>

            <div class="rm-field" style="margin-top:14px;"><span>${L('Canaux, dans l\'ordre d\'essai', 'Channels, in the order tried')}</span>
                ${['sms', 'email', 'whatsapp'].map((k, i) => `<label class="rm-chk"><input type="checkbox" data-ch="${k}" ${s.channels.includes(k) ? 'checked' : ''}>
                    <span class="material-icons" style="font-size:1.1rem; color:var(--gold, #dfa53a);">${ch[k][0]}</span>
                    <span style="flex:1;"><b>${i + 1}. ${ch[k][1]}</b><br><span class="rm-dim">${ch[k][2]}</span></span></label>`).join('')}
            </div>

            <div class="rm-row" id="rm-wa" style="${s.channels.includes('whatsapp') ? '' : 'display:none;'}">
                <div class="rm-field"><span>${L('Modèle WhatsApp approuvé', 'Approved WhatsApp template')}</span>
                    <input class="rm-input" id="rm-tpl" value="${esc(s.waTemplate)}" placeholder="appointment_reminder">
                    <small class="rm-dim">${L('Nom exact du modèle. Variables : {{1}} = prénom, {{2}} = date et heure. Ex. « Hi {{1}}, reminder of your appointment on {{2}}. See you soon! »', 'Exact template name. Variables: {{1}} = first name, {{2}} = date and time. E.g. "Hi {{1}}, reminder of your appointment on {{2}}. See you soon!"')}</small></div>
                <div class="rm-field" style="flex:0 1 160px;"><span>${L('Langue du modèle', 'Template language')}</span>
                    <select class="rm-input" id="rm-tpl-lang">${[['en_US', 'English (US)'], ['en', 'English'], ['fr', 'Français'], ['fr_CA', 'Français (CA)']].map(([v, t]) => `<option value="${v}" ${s.waTemplateLang === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
            </div>

            <div style="display:flex; gap:10px; margin-top:16px; flex-wrap:wrap;"><button class="rm-btn" id="rm-save">${L('Enregistrer', 'Save')}</button></div>
            ${note}

            <details class="rm-more"><summary>${L('Envoyer un rappel de test', 'Send a test reminder')}</summary>
                <div class="rm-row">
                    <div class="rm-field"><span>${L('Votre cellulaire', 'Your cell phone')}</span><input class="rm-input" id="rm-t-phone" placeholder="+1 506 555 0123"></div>
                    <div class="rm-field"><span>${L('Votre courriel', 'Your email')}</span><input class="rm-input" id="rm-t-email" placeholder="vous@exemple.com"></div>
                </div>
                <div style="margin-top:10px;"><button class="rm-btn ghost" id="rm-test">${L('Envoyer le test', 'Send the test')}</button></div>
                <div id="rm-test-note"></div>
            </details>

            <details class="rm-more" ${data.pending.length || data.log.length ? 'open' : ''}><summary>${L('Rappels prévus et envoyés', 'Scheduled and sent reminders')}</summary>
                <div class="rm-list">
                    ${data.pending.map(p => `<div class="rm-item"><span class="material-icons" style="color:#5b8def;">schedule</span><span>${L('Prévu', 'Scheduled')} ${when(p.sendAt)} · ${esc(p.name || '')} · ${L('rendez-vous', 'appointment')} ${when(p.start)}</span></div>`).join('')}
                    ${data.log.map(l => `<div class="rm-item"><span class="material-icons" style="color:${l.status === 'sent' ? '#3ecf8e' : l.status === 'failed' ? '#ef4444' : '#f5a524'};">${l.status === 'sent' ? 'check_circle' : l.status === 'failed' ? 'error' : 'remove_circle'}</span>
                        <span>${when(l.at)} · ${esc(l.name || '')} · ${l.status === 'sent' ? `${L('envoyé par', 'sent by')} ${esc(l.channel)}` : l.status === 'failed' ? `${L('échec', 'failed')} : ${esc(human(l.reason))}` : `${L('non envoyé', 'not sent')} : ${esc(reasonText(l.reason))}`}</span></div>`).join('')}
                    ${!data.pending.length && !data.log.length ? `<div class="rm-dim">${L('Aucun rappel pour l\'instant. Ils apparaîtront ici dès qu\'un rendez-vous sera pris.', 'No reminders yet. They will show here as soon as an appointment is booked.')}</div>` : ''}
                </div>
            </details>
        </div>`;

        const waRow = el.querySelector('#rm-wa');
        el.querySelector('[data-ch="whatsapp"]').addEventListener('change', (e) => { waRow.style.display = e.target.checked ? '' : 'none'; });
        el.querySelectorAll('[data-h]').forEach(cb => cb.addEventListener('change', () => {
            const on = [...el.querySelectorAll('[data-h]:checked')];
            if (on.length > 3) cb.checked = false;
        }));
        el.querySelector('#rm-save').addEventListener('click', async (e) => {
            const btn = e.currentTarget; btn.disabled = true;
            try {
                const body = {
                    enabled: el.querySelector('#rm-on').checked,
                    hoursBefore: [...el.querySelectorAll('[data-h]:checked')].map(c => Number(c.dataset.h)),
                    channels: ['sms', 'email', 'whatsapp'].filter(k => el.querySelector(`[data-ch="${k}"]`).checked),
                    lang: el.querySelector('#rm-lang').value,
                    waTemplate: el.querySelector('#rm-tpl').value,
                    waTemplateLang: el.querySelector('#rm-tpl-lang').value
                };
                if (body.enabled && !body.channels.length) throw new Error(L('Choisissez au moins un canal.', 'Pick at least one channel.'));
                if (body.enabled && !body.hoursBefore.length) throw new Error(L('Choisissez au moins un moment.', 'Pick at least one time.'));
                if (body.channels.includes('whatsapp') && !body.waTemplate.trim()) throw new Error(L('Indiquez le nom du modèle WhatsApp approuvé, ou décochez WhatsApp.', 'Enter the approved WhatsApp template name, or uncheck WhatsApp.'));
                data.settings = (await api('', 'PUT', body)).settings;
                render(`<div class="rm-note ok">${L('Réglages enregistrés. Ils s\'appliquent aux prochains rendez-vous.', 'Settings saved. They apply to upcoming appointments.')}</div>`);
            } catch (err) {
                btn.disabled = false;
                el.querySelector('.rm-note')?.remove();
                btn.parentElement.insertAdjacentHTML('afterend', `<div class="rm-note err">${esc(err.message)}</div>`);
            }
        });
        el.querySelector('#rm-test').addEventListener('click', async (e) => {
            const btn = e.currentTarget; btn.disabled = true;
            const out = el.querySelector('#rm-test-note');
            try {
                const r = await api('/test', 'POST', { phone: el.querySelector('#rm-t-phone').value.trim(), email: el.querySelector('#rm-t-email').value.trim() });
                out.innerHTML = `<div class="rm-note ok">${L('Rappel de test envoyé par', 'Test reminder sent by')} <b>${esc(r.channel)}</b> ${L('à', 'to')} ${esc(r.to)}.</div>`;
            } catch (err) {
                out.innerHTML = `<div class="rm-note err">${L('Aucun canal n\'a pu envoyer le test', 'No channel could send the test')} : ${esc(human(err.message))}</div>`;
            } finally { btn.disabled = false; }
        });
    }

    el.innerHTML = `<div class="rm-card rm-dim">${L('Chargement des rappels…', 'Loading reminders…')}</div>`;
    api('').then(d => { data = d; render(); }).catch(e => { el.innerHTML = `<div class="rm-card"><div class="rm-note err">${esc(e.message)}</div></div>`; });
}
