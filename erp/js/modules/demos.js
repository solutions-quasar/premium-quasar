import { db, auth } from '../firebase-config.js';
import { storage } from '../firebase-config.js';
import { collection, addDoc, getDocs, deleteDoc, doc, serverTimestamp, updateDoc, orderBy, query, where, limit } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { ref, uploadBytesResumable, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import { t } from '../services/translationService.js';

let demosList = [];

const escA = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : localStorage.getItem('authToken'));
const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
// Always the public site: a local ERP (localhost) has no /d/ rewrite
const PUBLIC_SITE = 'https://solutionsquasar.ca';
const demoUrl = (d) => (d.slug ? `${PUBLIC_SITE}/d/${d.slug}` : `${PUBLIC_SITE}/demo?id=${d.id}`);
const erpUrl = (d) => (d.slug ? `${PUBLIC_SITE}/d/${d.slug}/erp` : `${PUBLIC_SITE}/demo/erp.html?id=${d.id}`);

// AI adapts the demo ERP to the business: base (vocabulary, pipeline, contacts), then activity (calendar, messages)
window.generateDemoErp = async (id, btn) => {
    const demo = demosList.find(d => d.id === id);
    if (!demo) return;
    if (demo.erp?.contacts?.length && !(await (window.erpConfirm || window.confirm)(L('Régénérer l\'ERP de démo ? Les données fictives actuelles seront remplacées.', 'Regenerate the demo ERP? The current sample data will be replaced.')))) return;
    const tab = window.open('about:blank', '_blank');     // opened now so the browser does not block it later
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="material-icons rotating" style="font-size:16px;">sync</span>`;
    const call = async (part) => {
        const res = await fetch(`${API_BASE}/api/demos/${id}/erp/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ part }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
    };
    try {
        window.showToast?.(L('ERP 1/2 : vocabulaire, pipeline et clients…', 'ERP 1/2: vocabulary, pipeline and clients…'), 'info');
        await call('core');
        window.showToast?.(L('ERP 2/2 : calendrier et conversations…', 'ERP 2/2: calendar and conversations…'), 'info');
        await call('activity');
        window.showToast?.(L('ERP de démo prêt.', 'Demo ERP ready.'), 'success');
        if (tab) tab.location = erpUrl(demo); else window.open(erpUrl(demo), '_blank');
        await loadDemos();
    } catch (e) {
        tab?.close();
        window.showToast?.(e.message, 'error');
        btn.disabled = false; btn.innerHTML = original;
    }
};

// AI: read the business website and open the form pre-filled
function openGenerateDialog() {
    const ov = document.createElement('div');
    ov.className = 'crm-modal-overlay';
    ov.style.cssText = 'z-index:9999; background:rgba(0,0,0,.75); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;';
    ov.innerHTML = `
        <form class="card" style="width:min(560px,100%); padding:28px; display:flex; flex-direction:column; gap:14px; background:var(--bg-card);">
            <div style="display:flex; align-items:center; gap:10px;">
                <span class="material-icons" style="color:var(--gold);">auto_awesome</span>
                <h3 style="margin:0; font-size:1.15rem;">${L('Générer une démo avec l\'IA', 'Generate a demo with AI')}</h3>
            </div>
            <p class="text-muted text-sm" style="margin:0;">${L('L\'IA lit le site de l\'entreprise (textes, services, logo, photos, couleurs) et remplit la démo en français et en anglais. Vous relisez avant d\'enregistrer.', 'The AI reads the business website (copy, services, logo, photos, colors) and fills the demo in French and English. You review before saving.')}</p>
            <label class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Site web de l\'entreprise', 'Business website')}</span>
                <input name="url" class="form-input" placeholder="garagetremblay.ca" autocomplete="off"></label>
            <div class="text-xs text-muted" style="text-align:center;">${L('— ou, sans site web —', '— or, without a website —')}</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <label class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Nom de l\'entreprise', 'Business name')}</span><input name="name" class="form-input"></label>
                <label class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Ville', 'City')}</span><input name="city" class="form-input"></label>
            </div>
            <label class="form-group" style="margin:0;"><span class="form-label text-xs uppercase text-muted">${L('Consignes (optionnel)', 'Instructions (optional)')}</span>
                <textarea name="notes" class="form-input" rows="2" placeholder="${L('Ex. : mettre l\'accent sur la prise de rendez-vous en ligne', 'E.g. focus on online booking')}"></textarea></label>
            <div class="gen-status text-sm" style="min-height:1.2em; color:var(--text-muted);"></div>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
                <button type="button" class="btn btn-secondary" data-x>${L('Annuler', 'Cancel')}</button>
                <button type="submit" class="btn btn-primary" style="display:flex; align-items:center; gap:6px;"><span class="material-icons" style="font-size:18px;">auto_awesome</span> ${L('Générer', 'Generate')}</button>
            </div>
        </form>`;
    document.body.appendChild(ov);
    const form = ov.querySelector('form');
    const close = () => ov.remove();
    ov.querySelector('[data-x]').onclick = close;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    form.url.focus();
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = { url: form.url.value.trim(), name: form.name.value.trim(), city: form.city.value.trim(), notes: form.notes.value.trim() };
        if (!body.url && !body.name) { form.url.focus(); return window.showToast?.(L('Indiquez le site web ou le nom de l\'entreprise.', 'Enter the website or the business name.'), 'error'); }
        const btn = form.querySelector('[type=submit]');
        const status = ov.querySelector('.gen-status');
        btn.disabled = true;
        btn.innerHTML = `<span class="material-icons rotating" style="font-size:18px;">sync</span> ${L('Génération…', 'Generating…')}`;
        const steps = body.url ? [L('Lecture du site…', 'Reading the website…'), L('Analyse des services et des photos…', 'Analyzing services and photos…'), L('Rédaction FR / EN…', 'Writing FR / EN copy…'), L('Presque fini…', 'Almost done…')]
            : [L('Recherche de l\'entreprise sur le Web…', 'Searching the web…'), L('Rédaction FR / EN…', 'Writing FR / EN copy…'), L('Presque fini…', 'Almost done…')];
        let i = 0; status.textContent = steps[0];
        const timer = setInterval(() => { i = Math.min(i + 1, steps.length - 1); status.textContent = steps[i]; }, 9000);
        try {
            const res = await fetch(`${API_BASE}/api/demos/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify(body) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || (res.status === 504 ? L('Délai dépassé, réessayez.', 'Timed out, try again.') : `HTTP ${res.status}`));
            close();
            const { notes, ...demo } = data.demo;
            window.openDemoModal({ ...demo, _notes: notes, _generated: true });
            window.showToast?.(L('Démo générée : relisez puis enregistrez.', 'Demo generated: review, then save.'), 'success');
        } catch (err) {
            status.style.color = '#ef4444';
            status.textContent = err.message;
            btn.disabled = false;
            btn.innerHTML = `<span class="material-icons" style="font-size:18px;">auto_awesome</span> ${L('Réessayer', 'Try again')}`;
        } finally { clearInterval(timer); }
    });
}

export async function initDemos() {
    const container = document.getElementById('view-demos');
    if (!container) return;

    renderDemosUI(container);
    await loadDemos();
}

function renderDemosUI(container) {
    container.innerHTML = `
        <div class="view-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 2rem;">
            <div>
                <div class="text-h text-gold" style="font-size: 1.5rem; display:flex; align-items:center; gap:10px;">
                    <span class="material-icons" style="font-size: 1.8rem;">web</span> 
                    <span data-i18n="demos_title">${t('demos_title')}</span>
                </div>
                <div class="text-sm text-muted" data-i18n="demos_subtitle">${t('demos_subtitle')}</div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:flex-end;">
                <button class="btn btn-secondary" id="btn-create-demo" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">add</span> <span data-i18n="demos_new">${t('demos_new')}</span>
                </button>
                <button class="btn btn-primary" id="btn-generate-demo" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    <span class="material-icons">auto_awesome</span> ${L('Générer avec l\'IA', 'Generate with AI')}
                </button>
            </div>
        </div>

        <div class="form-group" style="margin-bottom: 1.5rem;">
            <div style="position:relative;">
                <input type="text" id="demos-search" class="form-input" placeholder="${t('crm_search_placeholder')}" style="padding-left: 40px;">
                <span class="material-icons text-muted" style="position:absolute; left:12px; top:50%; transform:translateY(-50%); font-size:20px;">search</span>
            </div>
        </div>

        <div id="demos-grid" class="crm-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 20px;">
            <div class="text-center p-5 text-muted" style="grid-column: 1/-1;">
                <span class="material-icons rotating" style="font-size: 2rem; color: var(--gold);">refresh</span> 
                <p class="mt-2" data-i18n="demos_loading">${t('demos_loading')}</p>
            </div>
        </div>
    `;

    document.getElementById('btn-create-demo').addEventListener('click', () => openDemoModal());
    document.getElementById('btn-generate-demo').addEventListener('click', () => openGenerateDialog());
    document.getElementById('demos-search').addEventListener('input', (e) => handleDemoSearch(e));
}

function handleDemoSearch(e) {
    const term = e.target.value.toLowerCase().trim();
    const cards = document.querySelectorAll('.demo-card');
    cards.forEach(card => {
        const text = card.innerText.toLowerCase();
        card.style.display = text.includes(term) ? 'flex' : 'none';
    });
}

async function renderDemosGrid() {
    const grid = document.getElementById('demos-grid');
    if (!grid) return;

    if (demosList.length === 0) {
        grid.innerHTML = `
            <div style="grid-column: 1/-1;" class="p-5 text-center bg-darker rounded border border-dashed" style="opacity: 0.6; border-color: var(--border);">
                <span class="material-icons text-muted" style="font-size: 4rem; margin-bottom: 1rem;">web_asset</span>
                <div class="text-h text-muted" data-i18n="demos_no_items">${t('demos_no_items')}</div>
            </div>`;
        return;
    }

    grid.innerHTML = '';
    demosList.forEach(demo => {
        const card = document.createElement('div');
        card.className = 'card demo-card clickable';
        card.style.cssText = `
            display:flex; 
            flex-direction:column; 
            gap:15px; 
            padding:0; 
            position:relative;
            overflow:hidden;
            transition: transform 0.2s, background 0.2s;
        `;

        // Card content with preview-like header
        card.innerHTML = `
            <div style="height: 80px; background: ${demo.primaryColor || 'var(--gold)'}; position: relative; display:flex; align-items:flex-end; padding: 10px 15px;">
                <div style="position:absolute; top:0; left:0; width:100%; height:100%; background: linear-gradient(to bottom, transparent, rgba(0,0,0,0.4));"></div>
                <div class="text-white font-bold" style="position:relative; z-index:1; font-size:1.1rem; text-shadow: 0 2px 4px rgba(0,0,0,0.5);">
                    ${demo.clinicName}
                </div>
            </div>
            
            <div style="padding: 15px; display:flex; flex-direction:column; gap:10px; flex:1;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span class="badge ${demo.theme === 'split' ? 'badge-blue' : 'badge-gold'}" style="font-size:10px;">
                        ${demo.theme === 'split' ? '50/50 Split' : 'Full Hero'} Theme
                    </span>
                    <div style="display:flex; gap:5px;">
                        <div style="width:12px; height:12px; border-radius:50%; background:${demo.primaryColor}; border:1px solid rgba(255,255,255,0.2);" title="Primary"></div>
                        <div style="width:12px; height:12px; border-radius:50%; background:${demo.secondaryColor}; border:1px solid rgba(255,255,255,0.2);" title="Secondary"></div>
                    </div>
                </div>

                <div class="text-xs text-muted" style="display:flex; flex-direction:column; gap:5px; margin-top:5px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="material-icons" style="font-size:14px;">location_on</span>
                        <span style="display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden;">${demo.address || 'No Address'}</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="material-icons" style="font-size:14px;">email</span>
                        <span>${demo.email || 'No Email'}</span>
                    </div>
                </div>

                <div style="margin-top:10px; display:flex; gap:5px; flex-wrap:wrap;">
                    ${(demo.services || []).slice(0, 3).map(s => `<span class="badge-status status-sent" style="font-size:9px; padding:2px 6px;">${s.title}</span>`).join('')}
                    ${(demo.services || []).length > 3 ? `<span class="text-xs text-muted">+${demo.services.length - 3} more</span>` : ''}
                </div>

                <div style="margin-top:auto; padding-top:15px; border-top:1px solid var(--border); display:flex; gap:10px;">
                    <a href="${demoUrl(demo)}" target="_blank" class="btn btn-primary btn-sm" style="flex:1; display:flex; align-items:center; justify-content:center; gap:5px; text-decoration:none;" onclick="event.stopPropagation()">
                        <span class="material-icons" style="font-size:16px;">visibility</span> ${t('demos_view')}
                    </a>
                    ${demo.erp?.contacts?.length
                        ? `<a href="${erpUrl(demo)}" target="_blank" class="btn btn-secondary btn-sm" style="display:flex; align-items:center; gap:5px; text-decoration:none;" onclick="event.stopPropagation()"><span class="material-icons" style="font-size:16px;">dashboard</span> ERP</a>
                           <button class="icon-btn" onclick="event.stopPropagation(); generateDemoErp('${demo.id}', this)" title="${L('Régénérer l\'ERP avec l\'IA', 'Regenerate the ERP with AI')}"><span class="material-icons" style="font-size:18px;">auto_awesome</span></button>`
                        : `<button class="btn btn-secondary btn-sm" style="display:flex; align-items:center; gap:5px;" onclick="event.stopPropagation(); generateDemoErp('${demo.id}', this)" title="${L('L\'IA adapte un ERP de démo à cette entreprise (~50 s)', 'The AI adapts a demo ERP to this business (~50 s)')}"><span class="material-icons" style="font-size:16px;">auto_awesome</span> ERP</button>`}
                    <button class="icon-btn" onclick="event.stopPropagation(); editDemoRecord('${demo.id}')" title="${t('demos_edit')}">
                        <span class="material-icons" style="font-size:18px;">settings</span>
                    </button>
                    <button class="icon-btn text-danger" onclick="event.stopPropagation(); deleteDemoRecord('${demo.id}')" title="${t('btn_delete')}">
                        <span class="material-icons" style="font-size:18px;">delete_outline</span>
                    </button>
                </div>
            </div>
        `;

        card.onmouseover = () => { card.style.transform = 'translateY(-5px)'; card.style.background = 'var(--bg-card-hover)'; };
        card.onmouseout = () => { card.style.transform = 'translateY(0)'; card.style.background = 'var(--bg-card)'; };
        card.onclick = () => openDemoModal(demo);

        grid.appendChild(card);
    });
}

async function loadDemos() {
    const grid = document.getElementById('demos-grid');
    try {
        const q = query(collection(db, 'demos'), orderBy("createdAt", "desc"));
        const snap = await getDocs(q);
        demosList = [];
        snap.forEach(doc => {
            demosList.push({ id: doc.id, ...doc.data() });
        });
        renderDemosGrid();
    } catch (error) {
        console.error("Error loading demos:", error);
        if (grid) grid.innerHTML = `<div class="p-4 text-danger text-center w-100">Error loading demos: ${error.message}</div>`;
    }
}

// AI-made fields the form does not show (section titles, 2nd design…): kept as-is on save
let demoExtras = {};
window.openDemoModal = (existingDemo = null) => {
    demoExtras = {};
    ['copy', 'altDesign', 'headingFont', 'designWhy', 'designWhy_fr', 'lang'].forEach(k => { if (existingDemo && existingDemo[k] !== undefined) demoExtras[k] = existingDemo[k]; });
    let host = document.getElementById('modal-container');
    if (!host) {
        host = document.createElement('div');
        host.id = 'modal-container';
        document.body.appendChild(host);
    }

    host.innerHTML = `
        <div class="crm-modal-overlay" style="z-index:9999; padding: 0; background: rgba(0,0,0,0.9); backdrop-filter: blur(5px);" onclick="if(event.target === this) document.getElementById('modal-container').innerHTML=''">
            <div class="crm-modal-content" style="max-width: none; width: 100vw; height: 100vh; margin: 0; border-radius: 0; position: relative; display:flex; flex-direction:column; overflow: hidden; background: var(--bg-dark);" id="demo-modal-body">
                <div style="display:flex; justify-content:space-between; align-items:center; padding: 20px 40px; border-bottom: 1px solid var(--border); background: var(--bg-card); flex-shrink: 0;">
                    <div style="display:flex; align-items:center; gap:15px;">
                        <div style="width:40px; height:40px; border-radius:8px; background:rgba(223, 165, 58, 0.1); color:var(--gold); display:flex; align-items:center; justify-content:center;">
                            <span class="material-icons">web</span>
                        </div>
                        <div>
                            <h2 class="text-xl font-bold" style="color:var(--text-main); margin:0;">${existingDemo ? t('demos_edit') : t('demos_new')}</h2>
                            <p class="text-muted text-xs" style="margin:0;">Configure the dynamic template properties for this client.</p>
                        </div>
                    </div>
                    <button type="button" class="icon-btn" onclick="document.getElementById('modal-container').innerHTML=''"><span class="material-icons">close</span></button>
                </div>

                <form id="new-demo-form" onsubmit="handleDemoSubmit(event)" style="flex:1; display:flex; flex-direction:column; overflow:hidden;">
                    <input type="hidden" id="demo-id" value="${escA(existingDemo ? existingDemo.id : '')}">
                    
                    <div style="flex:1; overflow-y:auto; padding: 40px;">
                        ${existingDemo?._generated ? `<div style="max-width:1400px; margin:0 auto 24px; padding:14px 18px; border:1px solid rgba(223,165,58,.4); background:rgba(223,165,58,.08); border-radius:10px; display:flex; gap:12px;">
                            <span class="material-icons" style="color:var(--gold);">auto_awesome</span>
                            <div class="text-sm"><b>${L('Généré par l\'IA', 'AI generated')}${existingDemo.websiteUrl ? ` ${L('depuis', 'from')} <a href="${escA(existingDemo.websiteUrl)}" target="_blank" rel="noopener" style="color:var(--gold);">${escA(existingDemo.websiteUrl.replace(/^https?:\/\//, ''))}</a>` : ''}</b> — ${L('relisez avant d\'enregistrer.', 'review before saving.')}
                            ${existingDemo._notes ? `<div class="text-muted" style="margin-top:6px; white-space:pre-line;">${escA(existingDemo._notes)}</div>` : ''}</div>
                        </div>` : ''}
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 40px; max-width: 1400px; margin: 0 auto;">
                        
                        <!-- LEFT COLUMN -->
                        <div style="display:flex; flex-direction:column; gap:30px;">
                            
                            <div class="card" style="padding: 25px; background: rgba(255,255,255,0.02);">
                                <div class="text-gold font-bold mb-4" style="display:flex; align-items:center; gap:10px; border-bottom:1px solid var(--border); padding-bottom:10px;">
                                    <span class="material-icons" style="font-size:18px;">business</span> Core Configuration
                                </div>
                                <div class="form-group mb-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">${L('Nom de l\'entreprise', 'Business Name')} *</label>
                                    <input type="text" id="demo-name" class="form-input" placeholder="e.g. Premium Clinic" value="${escA(existingDemo?.clinicName || '')}">
                                </div>
                                <div class="form-group mb-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">${L('Adresse de la démo', 'Demo address')}</label>
                                    <div style="display:flex; align-items:center; border:1px solid var(--border); border-radius:8px; overflow:hidden;">
                                        <span class="text-muted text-sm" style="padding:0 4px 0 12px; white-space:nowrap;">solutionsquasar.ca/d/</span>
                                        <input type="text" id="demo-slug" class="form-input" style="border:0; padding-left:0;" placeholder="garage-tremblay" value="${escA(existingDemo?.slug || '')}">
                                    </div>
                                    <input type="hidden" id="demo-website" value="${escA(existingDemo?.websiteUrl || '')}">
                                    <input type="hidden" id="demo-industry" value="${escA(existingDemo?.industry || '')}">
                                </div>
                                <div class="form-group mb-0">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">${L('Design 1 (recommandé)', 'Design 1 (recommended)')} *</label>
                                    <select id="demo-theme" class="form-input" style="background: var(--bg-dark); border: 1px solid var(--border); color: var(--text-main);">
                                        <option value="full" ${existingDemo?.theme === 'full' ? 'selected' : ''}>${L('Immersif : photo plein écran', 'Immersive: full-screen photo')}</option>
                                        <option value="split" ${existingDemo?.theme === 'split' ? 'selected' : ''}>${L('Éditorial : texte et photo côte à côte', 'Editorial: text beside a photo')}</option>
                                    </select>
                                </div>
                            </div>

                            <div class="card" style="padding: 25px; background: rgba(255,255,255,0.02);">
                                <div class="text-gold font-bold mb-4" style="display:flex; align-items:center; gap:10px; border-bottom:1px solid var(--border); padding-bottom:10px;">
                                    <span class="material-icons" style="font-size:18px;">palette</span> Brand Identity
                                </div>
                                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
                                    <div class="form-group">
                                        <label class="form-label text-xs uppercase text-muted tracking-wider">Primary Color</label>
                                        <div style="display: flex; gap: 10px;">
                                            <input type="color" id="demo-color-primary-picker" value="${escA(existingDemo?.primaryColor || '#B5A18C')}" style="height: 42px; width: 42px; padding:0; background: none; border: 1px solid var(--border); border-radius: 4px; cursor: pointer;">
                                            <input type="text" id="demo-color-primary" class="form-input" value="${escA(existingDemo?.primaryColor || '#B5A18C')}" placeholder="#HEX">
                                        </div>
                                    </div>
                                    <div class="form-group">
                                        <label class="form-label text-xs uppercase text-muted tracking-wider">Secondary Color</label>
                                        <div style="display: flex; gap: 10px;">
                                            <input type="color" id="demo-color-secondary-picker" value="${escA(existingDemo?.secondaryColor || '#1A1A1A')}" style="height: 42px; width: 42px; padding:0; background: none; border: 1px solid var(--border); border-radius: 4px; cursor: pointer;">
                                            <input type="text" id="demo-color-secondary" class="form-input" value="${escA(existingDemo?.secondaryColor || '#1A1A1A')}" placeholder="#HEX">
                                        </div>
                                    </div>
                                </div>
                                <div class="form-group mt-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Background Color</label>
                                    <div style="display: flex; gap: 10px;">
                                        <input type="color" id="demo-color-bg-picker" value="${escA(existingDemo?.bgColor || '#F9F8F6')}" style="height: 42px; width: 42px; padding:0; background: none; border: 1px solid var(--border); border-radius: 4px; cursor: pointer;">
                                        <input type="text" id="demo-color-bg" class="form-input" value="${escA(existingDemo?.bgColor || '#F9F8F6')}" placeholder="#HEX">
                                    </div>
                                </div>
                                <div class="form-group mt-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Border Radius (px)</label>
                                    <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 15px;">
                                        <div>
                                            <label class="form-label" style="font-size: 11px; opacity: 0.7;">Buttons</label>
                                            <input type="number" id="demo-radius-btn" class="form-input" value="${escA(existingDemo?.btnRadius !== undefined ? existingDemo.btnRadius : 0)}" min="0" max="100">
                                        </div>
                                        <div>
                                            <label class="form-label" style="font-size: 11px; opacity: 0.7;">Cards/Widgets</label>
                                            <input type="number" id="demo-radius-card" class="form-input" value="${escA(existingDemo?.cardRadius !== undefined ? existingDemo.cardRadius : 0)}" min="0" max="100">
                                        </div>
                                        <div>
                                            <label class="form-label" style="font-size: 11px; opacity: 0.7;">Images</label>
                                            <input type="number" id="demo-radius-img" class="form-input" value="${escA(existingDemo?.imgRadius !== undefined ? existingDemo.imgRadius : 0)}" min="0" max="100">
                                        </div>
                                    </div>
                                </div>
                                <div class="form-group mt-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Logo URL</label>
                                    <div style="display:flex; gap:10px;">
                                        <input type="url" id="demo-logo" class="form-input" placeholder="https://..." value="${escA(existingDemo?.logoUrl || '')}" style="flex:1;">
                                        <button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons">upload</span></button>
                                    </div>
                                </div>
                            </div>

                            <div class="card" style="padding: 25px; background: rgba(255,255,255,0.02);">
                                <div class="text-gold font-bold mb-4" style="display:flex; align-items:center; gap:10px; border-bottom:1px solid var(--border); padding-bottom:10px;">
                                    <span class="material-icons" style="font-size:18px;">contact_page</span> Contact & Location
                                </div>
                                <div class="form-group mb-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Email</label>
                                    <input type="email" id="demo-email" class="form-input" placeholder="contact@clinic.com" value="${escA(existingDemo?.email || '')}">
                                </div>
                                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
                                    <div class="form-group">
                                        <label class="form-label text-xs uppercase text-muted tracking-wider">Phone</label>
                                        <input type="text" id="demo-phone" class="form-input" placeholder="+1..." value="${escA(existingDemo?.phone || '')}">
                                    </div>
                                    <div class="form-group">
                                        <label class="form-label text-xs uppercase text-muted tracking-wider">Address</label>
                                        <input type="text" id="demo-address" class="form-input" placeholder="Street, City" value="${escA(existingDemo?.address || '')}">
                                    </div>
                                </div>
                            </div>

                        </div>

                        <!-- RIGHT COLUMN -->
                        <div style="display:flex; flex-direction:column; gap:30px;">
                            
                            <div class="card" style="padding: 25px; background: rgba(255,255,255,0.02);">
                                <div class="text-gold font-bold mb-4" style="display:flex; align-items:center; gap:10px; border-bottom:1px solid var(--border); padding-bottom:10px;">
                                    <span class="material-icons" style="font-size:18px;">auto_awesome</span> Main Content
                                </div>
                                <div class="form-group mb-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Hero Headline (EN)</label>
                                    <input type="text" id="demo-hero-headline" class="form-input" placeholder="Elevate your beauty..." value="${escA(existingDemo?.heroHeadline || '')}">
                                </div>
                                <div class="form-group mb-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Hero Headline (FR)</label>
                                    <input type="text" id="demo-hero-headline-fr" class="form-input" placeholder="Élevez votre beauté..." value="${escA(existingDemo?.heroHeadline_fr || '')}">
                                </div>
                                <div class="form-group mb-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Hero Sub-headline (EN)</label>
                                    <textarea id="demo-hero-subhead" class="form-input" rows="2" placeholder="Description (EN)...">${escA(existingDemo?.heroSubhead || '')}</textarea>
                                </div>
                                <div class="form-group mb-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Hero Sub-headline (FR)</label>
                                    <textarea id="demo-hero-subhead-fr" class="form-input" rows="2" placeholder="Description (FR)...">${escA(existingDemo?.heroSubhead_fr || '')}</textarea>
                                </div>
                                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
                                    <div class="form-group">
                                        <label class="form-label text-xs uppercase text-muted tracking-wider">CTA Text (EN)</label>
                                        <input type="text" id="demo-hero-cta" class="form-input" placeholder="Book Now" value="${escA(existingDemo?.heroCta || '')}">
                                    </div>
                                    <div class="form-group">
                                        <label class="form-label text-xs uppercase text-muted tracking-wider">CTA Text (FR)</label>
                                        <input type="text" id="demo-hero-cta-fr" class="form-input" placeholder="Réserver" value="${escA(existingDemo?.heroCta_fr || '')}">
                                    </div>
                                </div>
                                <div class="form-group mt-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">Hero Image URL</label>
                                    <div style="display:flex; gap:10px;">
                                        <input type="url" id="demo-hero-image" class="form-input" placeholder="https://..." value="${escA(existingDemo?.heroImage || '')}" style="flex:1;">
                                        <button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons">upload</span></button>
                                    </div>
                                </div>
                                <div class="form-group mt-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">About Section Image</label>
                                    <div style="display:flex; gap:10px;">
                                        <input type="url" id="demo-about-image" class="form-input" placeholder="https://..." value="${escA(existingDemo?.aboutImage || '')}" style="flex:1;">
                                        <button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons">upload</span></button>
                                    </div>
                                </div>
                                <div class="form-group mt-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">About Section Text (EN)</label>
                                    <textarea id="demo-about-text" class="form-input" rows="4" placeholder="About us description (EN)...">${escA(existingDemo?.aboutText || '')}</textarea>
                                </div>
                                <div class="form-group mt-4">
                                    <label class="form-label text-xs uppercase text-muted tracking-wider">About Section Text (FR)</label>
                                    <textarea id="demo-about-text-fr" class="form-input" rows="4" placeholder="About us description (FR)...">${escA(existingDemo?.aboutText_fr || '')}</textarea>
                                </div>
                            </div>

                            <div class="card" style="padding: 25px; background: rgba(255,255,255,0.02);">
                                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border); padding-bottom:10px; margin-bottom:15px;">
                                    <div class="text-gold font-bold" style="display:flex; align-items:center; gap:10px;">
                                        <span class="material-icons" style="font-size:18px;">list_alt</span> Services
                                    </div>
                                    <button type="button" class="btn btn-sm btn-secondary" onclick="addServiceFieldRow()">
                                        <span class="material-icons" style="font-size:14px;">add</span> Add
                                    </button>
                                </div>
                                <div id="services-list-container" style="display:flex; flex-direction:column; gap:10px; max-height: 200px; overflow-y: auto; padding-right: 5px;">
                                    ${(existingDemo?.services || [{ title: '', title_fr: '', description: '', description_fr: '', price: '', image: '' }]).map((s, idx) => `
                                        <div class="service-row" style="background: rgba(0,0,0,0.2); padding:15px; border-radius:8px; position:relative; border: 1px solid var(--border); margin-bottom:10px;">
                                            <div style="display:flex; gap:10px;">
                                                <input type="text" class="form-input service-title-input mb-2" placeholder="Service Name (EN)" value="${escA(s.title)}" style="flex:2;">
                                                <input type="text" class="form-input service-title-fr-input mb-2" placeholder="Service Name (FR)" value="${escA(s.title_fr || '')}" style="flex:2;">
                                                <input type="text" class="form-input service-price-input mb-2" placeholder="Price (e.g. $199)" value="${escA(s.price || '')}" style="flex:1;">
                                            </div>
                                            <textarea class="form-input service-desc-input mb-2" rows="3" placeholder="Service Detailed Description (EN)">${escA(s.description || '')}</textarea>
                                            <textarea class="form-input service-desc-fr-input mb-2" rows="3" placeholder="Service Detailed Description (FR)">${escA(s.description_fr || '')}</textarea>
                                            <div style="display:flex; gap:10px;">
                                                <input type="url" class="form-input service-img-input" placeholder="Image URL" value="${escA(s.image)}" style="flex:1;">
                                                <button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons" style="font-size:18px;">upload</span></button>
                                            </div>
                                            <button type="button" class="icon-btn text-danger" onclick="this.parentElement.remove()" style="position:absolute; top:8px; right:8px;"><span class="material-icons">close</span></button>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>

                            <div class="card mt-4" style="padding: 25px; background: rgba(255,255,255,0.02);">
                                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border); padding-bottom:10px; margin-bottom:15px;">
                                    <div class="text-gold font-bold" style="display:flex; align-items:center; gap:10px;">
                                        <span class="material-icons" style="font-size:18px;">comment</span> Patient Reviews
                                    </div>
                                    <button type="button" class="btn btn-sm btn-secondary" onclick="addReviewFieldRow()">
                                        <span class="material-icons" style="font-size:14px;">add</span> Add
                                    </button>
                                </div>
                                <div id="reviews-list-container" style="display:flex; flex-direction:column; gap:15px; max-height: 350px; overflow-y: auto; padding-right: 5px;">
                                    ${(existingDemo?.reviews || []).map((r) => `
                                        <div class="review-row" style="background: rgba(0,0,0,0.2); padding:15px; border-radius:8px; position:relative; border: 1px solid var(--border);">
                                            <textarea class="form-input review-quote-input mb-2" rows="2" placeholder="Patient Quote (EN)">${escA(r.quote)}</textarea>
                                            <textarea class="form-input review-quote-fr-input mb-2" rows="2" placeholder="Patient Quote (FR)">${escA(r.quote_fr || '')}</textarea>
                                            <div style="display:grid; grid-template-columns: 1fr 1fr 1fr 80px; gap:10px;">
                                                <input type="text" class="form-input review-author-input" placeholder="Author Name" value="${escA(r.author)}">
                                                <input type="text" class="form-input review-role-input" placeholder="Role/Loc (EN)" value="${escA(r.role)}">
                                                <input type="text" class="form-input review-role-fr-input" placeholder="Role/Loc (FR)" value="${escA(r.role_fr || '')}">
                                                <input type="number" class="form-input review-rating-input" placeholder="Stars" value="${escA(r.rating || 5)}" min="1" max="5">
                                            </div>
                                            <button type="button" class="icon-btn text-danger" onclick="this.parentElement.remove()" style="position:absolute; top:8px; right:8px;"><span class="material-icons">close</span></button>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>

                            <div class="card mt-4" style="padding: 25px; background: rgba(255,255,255,0.02);">
                                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border); padding-bottom:10px; margin-bottom:15px;">
                                    <div class="text-gold font-bold" style="display:flex; align-items:center; gap:10px;">
                                        <span class="material-icons" style="font-size:18px;">photo_library</span> Gallery
                                    </div>
                                    <button type="button" class="btn btn-sm btn-secondary" onclick="addGalleryFieldRow()">
                                        <span class="material-icons" style="font-size:14px;">add</span> Add
                                    </button>
                                </div>
                                <div id="gallery-list-container" style="display:flex; flex-direction:column; gap:10px; max-height: 250px; overflow-y: auto; padding-right: 5px;">
                                    ${(existingDemo?.gallery || []).map((imgUrl) => `
                                        <div class="gallery-row" style="background: rgba(0,0,0,0.2); padding:15px; border-radius:8px; position:relative; border: 1px solid var(--border);">
                                            <div style="display:flex; gap:10px;">
                                                <input type="url" class="form-input gallery-img-input" placeholder="Image URL" value="${escA(imgUrl)}" style="flex:1;">
                                                <button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons" style="font-size:18px;">upload</span></button>
                                            </div>
                                            <button type="button" class="icon-btn text-danger" onclick="this.parentElement.remove()" style="position:absolute; top:8px; right:8px;"><span class="material-icons">close</span></button>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>

                        </div>
                        </div>
                    </div>

                    <div style="display: flex; justify-content: flex-end; gap: 15px; padding: 25px 40px; border-top: 1px solid var(--border); background: var(--bg-card); flex-shrink: 0;">
                        <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-container').innerHTML=''">Cancel</button>
                        <button type="submit" class="btn btn-primary" id="btn-save-demo" style="min-width: 180px;">
                            <span class="material-icons">auto_fix_high</span> ${existingDemo ? 'Update Template' : 'Generate Portfolio'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    `;

    // Sync color pickers
    const pPicker = document.getElementById('demo-color-primary-picker');
    const pInput = document.getElementById('demo-color-primary');
    pPicker.oninput = (e) => pInput.value = e.target.value.toUpperCase();
    pInput.oninput = (e) => { if (/^#([0-9A-F]{3}){1,2}$/i.test(e.target.value)) pPicker.value = e.target.value; };

    const sPicker = document.getElementById('demo-color-secondary-picker');
    const sInput = document.getElementById('demo-color-secondary');
    sPicker.oninput = (e) => sInput.value = e.target.value.toUpperCase();
    sInput.oninput = (e) => { if (/^#([0-9A-F]{3}){1,2}$/i.test(e.target.value)) sPicker.value = e.target.value; };

    const bgPicker = document.getElementById('demo-color-bg-picker');
    const bgInput = document.getElementById('demo-color-bg');
    bgPicker.oninput = (e) => bgInput.value = e.target.value.toUpperCase();
    bgInput.oninput = (e) => { if (/^#([0-9A-F]{3}){1,2}$/i.test(e.target.value)) bgPicker.value = e.target.value; };

    // Demo address follows the name until edited by hand
    const nameIn = document.getElementById('demo-name');
    const slugIn = document.getElementById('demo-slug');
    let slugTouched = !!slugIn.value;
    slugIn.addEventListener('input', () => { slugTouched = true; });
    slugIn.addEventListener('blur', () => { slugIn.value = slugify(slugIn.value); });
    nameIn.addEventListener('input', () => { if (!slugTouched) slugIn.value = slugify(nameIn.value); });
};

window.addServiceFieldRow = () => {
    const container = document.getElementById('services-list-container');
    const row = document.createElement('div');
    row.className = 'service-row';
    row.style.cssText = 'background: rgba(0,0,0,0.2); padding:15px; border-radius:8px; position:relative; border: 1px solid var(--border); margin-bottom:10px;';
    row.innerHTML = `
        <div style="display:flex; gap:10px;">
            <input type="text" class="form-input service-title-input mb-2" placeholder="Service Name (EN)" style="flex:2;">
            <input type="text" class="form-input service-title-fr-input mb-2" placeholder="Service Name (FR)" style="flex:2;">
            <input type="text" class="form-input service-price-input mb-2" placeholder="Price (e.g. $199)" style="flex:1;">
        </div>
        <textarea class="form-input service-desc-input mb-2" rows="3" placeholder="Service Detailed Description (EN)"></textarea>
        <textarea class="form-input service-desc-fr-input mb-2" rows="3" placeholder="Service Detailed Description (FR)"></textarea>
        <div style="display:flex; gap:10px;">
            <input type="url" class="form-input service-img-input" placeholder="Image URL" style="flex:1;">
            <button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons" style="font-size:18px;">upload</span></button>
        </div>
        <button type="button" class="icon-btn text-danger" onclick="this.parentElement.remove()" style="position:absolute; top:8px; right:8px;"><span class="material-icons">close</span></button>
    `;
    container.appendChild(row);
    container.scrollTop = container.scrollHeight;
};

window.addReviewFieldRow = () => {
    const container = document.getElementById('reviews-list-container');
    const row = document.createElement('div');
    row.className = 'review-row';
    row.style.cssText = 'background: rgba(0,0,0,0.2); padding:15px; border-radius:8px; position:relative; border: 1px solid var(--border); margin-bottom:15px;';
    row.innerHTML = `
        <textarea class="form-input review-quote-input mb-2" rows="2" placeholder="Patient Quote (EN)"></textarea>
        <textarea class="form-input review-quote-fr-input mb-2" rows="2" placeholder="Patient Quote (FR)"></textarea>
        <div style="display:grid; grid-template-columns: 1fr 1fr 1fr 80px; gap:10px;">
            <input type="text" class="form-input review-author-input" placeholder="Author Name">
            <input type="text" class="form-input review-role-input" placeholder="Role/Loc (EN)">
            <input type="text" class="form-input review-role-fr-input" placeholder="Role/Loc (FR)">
            <input type="number" class="form-input review-rating-input" placeholder="Stars" value="5" min="1" max="5">
        </div>
        <button type="button" class="icon-btn text-danger" onclick="this.parentElement.remove()" style="position:absolute; top:8px; right:8px;"><span class="material-icons">close</span></button>
    `;
    container.appendChild(row);
    container.scrollTop = container.scrollHeight;
};

window.addGalleryFieldRow = () => {
    const container = document.getElementById('gallery-list-container');
    const row = document.createElement('div');
    row.className = 'gallery-row';
    row.style.cssText = 'background: rgba(0,0,0,0.2); padding:15px; border-radius:8px; position:relative; border: 1px solid var(--border); margin-bottom:10px;';
    row.innerHTML = `
        <div style="display:flex; gap:10px;">
            <input type="url" class="form-input gallery-img-input" placeholder="Image URL" style="flex:1;">
            <button type="button" class="btn btn-secondary" onclick="triggerImageUpload(this)"><span class="material-icons" style="font-size:18px;">upload</span></button>
        </div>
        <button type="button" class="icon-btn text-danger" onclick="this.parentElement.remove()" style="position:absolute; top:8px; right:8px;"><span class="material-icons">close</span></button>
    `;
    container.appendChild(row);
    container.scrollTop = container.scrollHeight;
};

window.handleDemoSubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-save-demo');
    const originalContent = btn.innerHTML;
    btn.innerHTML = '<span class="material-icons rotating">sync</span> Processing...';
    btn.disabled = true;

    try {
        const services = Array.from(document.querySelectorAll('.service-row')).map(row => ({
            id: row.querySelector('.service-title-input').value.toLowerCase().replace(/[^a-z0-9]/g, '-'),
            title: row.querySelector('.service-title-input').value,
            title_fr: row.querySelector('.service-title-fr-input').value,
            price: row.querySelector('.service-price-input') ? row.querySelector('.service-price-input').value : '',
            description: row.querySelector('.service-desc-input').value,
            description_fr: row.querySelector('.service-desc-fr-input').value,
            image: row.querySelector('.service-img-input').value
        })).filter(s => s.title.trim() !== '');

        const reviews = Array.from(document.querySelectorAll('.review-row')).map(row => ({
            quote: row.querySelector('.review-quote-input').value,
            quote_fr: row.querySelector('.review-quote-fr-input').value,
            author: row.querySelector('.review-author-input').value,
            role: row.querySelector('.review-role-input').value || '',
            role_fr: row.querySelector('.review-role-fr-input').value || '',
            rating: parseInt(row.querySelector('.review-rating-input').value) || 5
        })).filter(r => r.quote.trim() !== '' && r.author.trim() !== '');

        const gallery = Array.from(document.querySelectorAll('.gallery-row')).map(row => {
            return row.querySelector('.gallery-img-input').value;
        }).filter(url => url.trim() !== '');

        const existingId = document.getElementById('demo-id').value;
        const clinicName = document.getElementById('demo-name').value.trim();
        if (!clinicName) throw new Error(L('Indiquez le nom de l\'entreprise.', 'Enter the business name.'));
        // Demo address (solutionsquasar.ca/d/…): unique among demos
        let slug = slugify(document.getElementById('demo-slug').value) || slugify(clinicName) || 'demo';
        const taken = async (s) => (await getDocs(query(collection(db, 'demos'), where('slug', '==', s), limit(2)))).docs.some(d => d.id !== existingId);
        if (await taken(slug)) {
            const base = slug; let n = 2;
            while (await taken(`${base}-${n}`)) n++;
            slug = `${base}-${n}`;
        }
        const theme = document.getElementById('demo-theme').value;
        const demoData = {
            ...demoExtras,
            style: theme === 'full' ? 'immersive' : 'editorial',
            slug,
            websiteUrl: document.getElementById('demo-website').value,
            industry: document.getElementById('demo-industry').value,
            clinicName,
            theme: document.getElementById('demo-theme').value,
            primaryColor: document.getElementById('demo-color-primary').value,
            secondaryColor: document.getElementById('demo-color-secondary').value,
            bgColor: document.getElementById('demo-color-bg').value,
            btnRadius: parseInt(document.getElementById('demo-radius-btn').value) || 0,
            cardRadius: parseInt(document.getElementById('demo-radius-card').value) || 0,
            imgRadius: parseInt(document.getElementById('demo-radius-img').value) || 0,
            email: document.getElementById('demo-email').value,
            phone: document.getElementById('demo-phone').value,
            address: document.getElementById('demo-address').value,
            logoUrl: document.getElementById('demo-logo').value,
            heroHeadline: document.getElementById('demo-hero-headline').value,
            heroHeadline_fr: document.getElementById('demo-hero-headline-fr').value,
            heroSubhead: document.getElementById('demo-hero-subhead').value,
            heroSubhead_fr: document.getElementById('demo-hero-subhead-fr').value,
            heroCta: document.getElementById('demo-hero-cta').value,
            heroCta_fr: document.getElementById('demo-hero-cta-fr').value,
            heroImage: document.getElementById('demo-hero-image').value,
            aboutImage: document.getElementById('demo-about-image').value,
            aboutText: document.getElementById('demo-about-text').value,
            aboutText_fr: document.getElementById('demo-about-text-fr').value,
            services: services,
            reviews: reviews,
            gallery: gallery,
            updatedAt: new Date().toISOString()
        };

        if (existingId) {
            await updateDoc(doc(db, 'demos', existingId), demoData);
            window.showToast("Demos settings updated!", "success");
        } else {
            demoData.createdAt = serverTimestamp();
            await addDoc(collection(db, 'demos'), demoData);
            window.showToast("New Portfolio Generated!", "success");
        }
        const link = `${PUBLIC_SITE}/d/${slug}`;
        try { await navigator.clipboard.writeText(link); window.showToast(L(`Lien copié : ${link}`, `Link copied: ${link}`), 'success'); } catch (_) { }

        document.getElementById('modal-container').innerHTML = '';
        await loadDemos();
    } catch (error) {
        console.error(error);
        window.showToast(error.message, "error");
        btn.innerHTML = originalContent;
        btn.disabled = false;
    }
};

// Deleting a demo also deletes its Vapi voice assistant (server side, needs the private key)
async function removeDemo(id) {
    try { await fetch(API_BASE + '/api/demos/' + id + '/voice', { method: 'DELETE', headers: { Authorization: 'Bearer ' + (await token()) } }); } catch (_) { }
    await deleteDoc(doc(db, 'demos', id));
}

window.deleteDemoRecord = async (id) => {
    if (window.showConfirmModal) {
        return window.showConfirmModal({
            title: t('demos_delete_confirm') || 'Confirmation',
            message: t('demos_delete_confirm'),
            confirmText: 'Supprimer',
            cancelText: 'Annuler',
            onConfirm: async () => {
                try {
                    await removeDemo(id);
                    window.showToast("Demo deleted successfully", "success");
                    await loadDemos();
                } catch (e) {
                    window.showToast(e.message, "error");
                }
            }
        });
    }
    try {
        await removeDemo(id);
        window.showToast("Demo deleted successfully", "success");
        await loadDemos();
    } catch (e) {
        window.showToast(e.message, "error");
    }
};

window.editDemoRecord = (id) => {
    const demo = demosList.find(d => d.id === id);
    if (demo) openDemoModal(demo);
};

window.triggerImageUpload = (btn) => {
    const input = btn.previousElementSibling;
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const path = `demos/images/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.]/g, '')}`;
        const storageRef = ref(storage, path);
        const uploadTask = uploadBytesResumable(storageRef, file);

        btn.innerHTML = '<span class="material-icons rotating">sync</span>';
        btn.disabled = true;

        uploadTask.on('state_changed', null,
            (error) => {
                window.showToast(error.message, "error");
                btn.innerHTML = '<span class="material-icons">upload</span>';
                btn.disabled = false;
            },
            async () => {
                const url = await getDownloadURL(uploadTask.snapshot.ref);
                input.value = url;
                btn.innerHTML = '<span class="material-icons">upload</span>';
                btn.disabled = false;
                window.showToast("Asset uploaded!", "success");
            }
        );
    };
    fileInput.click();
};
