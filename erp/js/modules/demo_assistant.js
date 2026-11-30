/**
 * Demo assistant: a chat panel in the demo editor (ERP › Démos Web). The team asks for changes in plain words,
 * with screenshots or photos (pasted, dropped or picked), and the AI edits the form (backend demos/assistant.js).
 * Nothing is saved by the AI: changes go into the form, the team reviews, can undo, then saves.
 *
 * The editor re-renders itself after each change, so the conversation lives here (one per demo) and the panel
 * is attached again by demos.js (attachDemoAssistant).
 */
import { applySectionOps } from './demo_sections.js?v=1';
const isEn = () => localStorage.getItem('erp_lang') === 'en';
const L = (fr, en) => (isEn() ? en : fr);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.da{position:fixed;isolation:isolate;right:0;bottom:0;width:min(440px,100vw);z-index:10001;display:flex;flex-direction:column;background:var(--bg-card,#121418);border-left:1px solid var(--border,#2d3139);box-shadow:-20px 0 50px rgba(0,0,0,.35)}
.da-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--border,#2d3139)}
.da-head .material-icons{color:var(--gold,#dfa53a)}
.da-head strong{flex:1;font-size:.95rem}
.da-head small{display:block;font-weight:400;color:var(--text-muted,#94a3b8);font-size:.72rem}
.da-x{background:none;border:0;color:var(--text-muted,#94a3b8);cursor:pointer;padding:6px;border-radius:8px;display:grid;place-items:center}
.da-x:hover{background:rgba(255,255,255,.06);color:var(--text-main,#fff)}
.da-body{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
.da-msg{max-width:92%;padding:9px 12px;border-radius:14px;font-size:.86rem;line-height:1.5;word-wrap:break-word;white-space:pre-wrap}
.da-msg.user{align-self:flex-end;background:rgba(223,165,58,.14);border:1px solid rgba(223,165,58,.35);border-bottom-right-radius:4px}
.da-msg.assistant{align-self:flex-start;background:rgba(255,255,255,.04);border:1px solid var(--border,#2d3139);border-bottom-left-radius:4px}
.da-msg.error{align-self:stretch;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.4);color:#fca5a5}
.da-imgs{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;justify-content:flex-end}
.da-imgs img{width:58px;height:44px;object-fit:cover;border-radius:6px;border:1px solid rgba(255,255,255,.15)}
.da-chg{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;align-items:center;white-space:normal}
.da-chg span{font-size:.7rem;padding:2px 8px;border-radius:999px;background:rgba(223,165,58,.15);color:var(--gold,#dfa53a)}
.da-undo{font-size:.72rem;border:1px solid var(--border,#2d3139);background:none;color:var(--text-muted,#94a3b8);border-radius:999px;padding:2px 9px;cursor:pointer;display:inline-flex;align-items:center;gap:3px}
.da-undo:hover{color:var(--text-main,#fff);border-color:var(--text-muted,#94a3b8)}
.da-undo .material-icons{font-size:13px}
.da-empty{color:var(--text-muted,#94a3b8);font-size:.84rem;line-height:1.55}
.da-empty b{color:var(--text-main,#fff)}
.da-sugg{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.da-sugg button{border:1px solid var(--border,#2d3139);background:rgba(255,255,255,.03);color:var(--text-main,#fff);border-radius:999px;padding:5px 11px;font-size:.76rem;cursor:pointer;text-align:left}
.da-sugg button:hover{border-color:var(--gold,#dfa53a)}
.da-meta{align-self:flex-end;font-size:.68rem;color:var(--text-muted,#94a3b8);margin:6px 4px -6px}
.da-think{align-self:flex-start;display:flex;align-items:center;gap:8px;color:var(--text-muted,#94a3b8);font-size:.8rem}
.da-dots span{display:inline-block;width:6px;height:6px;margin:0 1px;border-radius:50%;background:var(--gold,#dfa53a);animation:da-b 1.2s infinite ease-in-out}
.da-dots span:nth-child(2){animation-delay:.15s}.da-dots span:nth-child(3){animation-delay:.3s}
@keyframes da-b{0%,80%,100%{opacity:.25;transform:scale(.8)}40%{opacity:1;transform:scale(1)}}
.da-foot{border-top:1px solid var(--border,#2d3139);padding:10px 12px 12px}
.da-foot.over{background:rgba(223,165,58,.06);outline:1.5px dashed var(--gold,#dfa53a);outline-offset:-6px}
.da-refs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px}
.da-refs:empty{display:none}
.da-ref{position:relative;width:96px;border-radius:9px;overflow:hidden;border:1px solid var(--border,#2d3139);background:rgba(255,255,255,.04)}
.da-ref img{display:block;width:100%;height:60px;object-fit:cover}
.da-ref select{width:100%;border:0;border-top:1px solid var(--border,#2d3139);background:transparent;color:inherit;font-size:.66rem;padding:3px 2px}
.da-ref select option{color:#111}
.da-ref button{position:absolute;top:3px;right:3px;width:20px;height:20px;border-radius:50%;border:0;background:rgba(0,0,0,.65);color:#fff;display:grid;place-items:center;cursor:pointer;padding:0}
.da-ref button .material-icons{font-size:13px}
.da-row{display:flex;gap:8px;align-items:flex-end}
.da-in{flex:1;resize:none;min-height:44px;max-height:180px;background:var(--bg-dark,#0d0f12);color:var(--text-main,#fff);border:1px solid var(--border,#2d3139);border-radius:12px;padding:10px 12px;font:inherit;font-size:.86rem}
.da-in:focus{outline:none;border-color:var(--gold,#dfa53a)}
.da-btn{width:44px;height:44px;border-radius:12px;border:1px solid var(--border,#2d3139);background:none;color:var(--text-muted,#94a3b8);cursor:pointer;display:grid;place-items:center;flex-shrink:0}
.da-btn:hover{color:var(--gold,#dfa53a);border-color:var(--gold,#dfa53a)}
.da-send{background:var(--gold,#dfa53a);border-color:var(--gold,#dfa53a);color:#000}
.da-send:hover{color:#000;filter:brightness(1.08)}
.da-btn:disabled{opacity:.4;cursor:default}
.da-drop{position:absolute;inset:0;z-index:5;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(13,15,18,.92);border:2px dashed var(--gold,#dfa53a);border-radius:4px;color:var(--text-main,#fff);font-weight:600;pointer-events:none}
.da-drop .material-icons{font-size:44px;color:var(--gold,#dfa53a)}
.da.dragging .da-drop{display:flex}
.da-pick{margin-top:14px;display:flex;align-items:center;gap:10px;padding:14px;border:1.5px dashed var(--border,#2d3139);border-radius:12px;color:var(--text-muted,#94a3b8);font-size:.8rem;cursor:pointer;line-height:1.4}
.da-pick:hover{border-color:var(--gold,#dfa53a);color:var(--text-main,#fff)}
.da-pick .material-icons{color:var(--gold,#dfa53a);font-size:26px}
.da-hint{font-size:.7rem;color:var(--text-muted,#94a3b8);margin-top:6px}
@media (max-width:900px){.da{width:100vw}}
`;

const KINDS = [['photo', L('Photo à utiliser', 'Photo to use')], ['brand', L('Marque du client', 'Client brand')], ['inspiration', 'Inspiration']];
const SUGGESTIONS = () => [
    L('Ajoute les vrais avis Google', 'Add the real Google reviews'),
    L('Rends le titre principal plus percutant', 'Make the headline punchier'),
    L('Reprends les couleurs du logo', 'Use the logo colors'),
    L('Ajoute les services qu\'on voit sur la capture', 'Add the services shown in the screenshot'),
    L('Crée une section « Notre équipe »', 'Create a “Meet the team” section')
];

// One conversation per demo, kept while the ERP page is open
const chats = new Map();
let ui = null; // { el, key, ctx }

/** Resize in the browser (WebP): screenshots keep more pixels so text stays readable. */
export function shrinkImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const im = new Image();
        im.onload = () => {
            const max = file.type === 'image/png' ? 2000 : 1600;
            const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
            c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
            URL.revokeObjectURL(url);
            let data = c.toDataURL('image/webp', 0.82);
            if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', 0.85);
            resolve(data);
        };
        im.onerror = () => { URL.revokeObjectURL(url); reject(new Error(L('Image illisible.', 'Unreadable image.'))); };
        im.src = url;
    });
}

const chatOf = (key) => {
    if (!chats.has(key)) chats.set(key, { open: false, messages: [], refs: [], draft: '', busy: false, undo: null, loaded: key === '_new' });
    return chats.get(key);
};

export const isDemoAssistantOpen = (key) => !!chats.get(key)?.open;

export function closeDemoAssistant() {
    if (ui) { chatOf(ui.key).open = false; ui.off?.abort(); ui.el.remove(); ui = null; }
}

/**
 * Opens (or re-attaches after the editor re-rendered) the panel.
 * ctx: { key, host, top, apiBase, getToken, getDemo: () => demo, applyDemo: (demo) => void }
 *   applyDemo re-renders the editor with the given demo (and calls attachDemoAssistant again).
 */
export function openDemoAssistant(ctx) {
    if (!document.getElementById('da-css')) document.head.insertAdjacentHTML('beforeend', `<style id="da-css">${CSS}</style>`);
    if (ui) { ui.off?.abort(); ui.el.remove(); }
    const chat = chatOf(ctx.key);
    chat.open = true;
    const el = document.createElement('aside');
    el.className = 'da';
    el.style.top = `${ctx.top || 0}px`;
    el.style.bottom = `${ctx.bottom || 0}px`;   // the editor's footer (Save) stays visible
    el.innerHTML = `
        <div class="da-head"><span class="material-icons">auto_awesome</span>
            <strong>${L('Assistant de la démo', 'Demo assistant')}<small>${ctx.key === '_new' ? L('Les changements vont dans le formulaire : relisez, puis enregistrez.', 'Changes go into the form: review, then save.') : L('Conversation partagée avec l’équipe · les changements vont dans le formulaire.', 'Conversation shared with the team · changes go into the form.')}</small></strong>
            <button type="button" class="da-x" title="${L('Fermer', 'Close')}"><span class="material-icons">close</span></button></div>
        <div class="da-body"></div>
        <div class="da-drop"><span class="material-icons">add_photo_alternate</span>${L('Déposez les images ici', 'Drop the images here')}</div>
        <div class="da-foot">
            <div class="da-refs"></div>
            <div class="da-row">
                <button type="button" class="da-btn da-attach" title="${L('Ajouter des images (ou collez une capture : Ctrl+V)', 'Add images (or paste a screenshot: Ctrl+V)')}"><span class="material-icons">add_photo_alternate</span></button>
                <input type="file" accept="image/*" multiple hidden>
                <textarea class="da-in" rows="1" placeholder="${L('Ex. : mets la photo du camion en image d\'accueil', 'E.g. use the truck photo as hero image')}"></textarea>
                <button type="button" class="da-btn da-send" title="${L('Envoyer', 'Send')}"><span class="material-icons">arrow_upward</span></button>
            </div>
            <div class="da-hint">${L('Entrée pour envoyer · Maj+Entrée : nouvelle ligne · Collez ou glissez des captures', 'Enter to send · Shift+Enter: new line · Paste or drop screenshots')}</div>
        </div>`;
    (ctx.host || document.body).appendChild(el);
    // Page-wide listeners (paste and drop work wherever the cursor is), removed when the panel goes
    const off = new AbortController();
    ui = { el, key: ctx.key, ctx, off };

    const body = el.querySelector('.da-body');
    const input = el.querySelector('.da-in');
    const send = el.querySelector('.da-send');
    const refsBox = el.querySelector('.da-refs');
    const fileIn = el.querySelector('input[type=file]');
    const foot = el.querySelector('.da-foot');

    const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.min(180, input.scrollHeight)}px`; };
    const renderRefs = () => {
        refsBox.innerHTML = chat.refs.map((r, i) => `<div class="da-ref"><img src="${r.data}" alt=""><button type="button" data-rm="${i}" title="${L('Retirer', 'Remove')}"><span class="material-icons">close</span></button>
            <select data-kind="${i}">${KINDS.map(([k, l]) => `<option value="${k}" ${r.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('');
    };
    // Who wrote it and when (conversation shared with the team, kept on the demo)
    const when = (t) => t ? new Date(t).toLocaleString(isEn() ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const meta = (m) => m.role === 'user' && (m.author || m.at) ? `<div class="da-meta">${esc(m.author?.name || m.author?.email || L('Vous', 'You'))}${m.at ? ` · ${esc(when(m.at))}` : ''}</div>` : '';
    const render = () => {
        const last = chat.messages.length - 1;
        body.innerHTML = chat.messages.length ? chat.messages.map((m, i) => {
            if (m.role === 'user') return `${meta(m)}<div class="da-msg user">${esc(m.text)}${m.images?.length ? `<div class="da-imgs">${m.images.map(s => `<img src="${s}" alt="">`).join('')}</div>` : m.imageCount ? `<div class="da-imgs"><small>${m.imageCount} image${m.imageCount > 1 ? 's' : ''}</small></div>` : ''}</div>`;
            if (m.role === 'error') return `<div class="da-msg error">${esc(m.text)}</div>`;
            const undo = i === last && chat.undo && m.changes?.length;
            return `<div class="da-msg assistant">${esc(m.text)}${m.changes?.length ? `<div class="da-chg">${m.changes.map(c => `<span>${esc(c)}</span>`).join('')}${undo ? `<button type="button" class="da-undo"><span class="material-icons">undo</span>${L('Annuler', 'Undo')}</button>` : ''}</div>` : ''}</div>`;
        }).join('') : `<div class="da-empty">${L('Dites-moi quoi changer sur cette démo, en mots simples. Vous pouvez <b>coller des captures d\'écran</b> (ancien site, Facebook, dépliant, un site qui vous inspire) ou des <b>photos de l\'entreprise</b>.', 'Tell me what to change on this demo, in plain words. You can <b>paste screenshots</b> (current site, Facebook, flyer, a site you like) or <b>photos of the business</b>.')}
            <div class="da-sugg">${SUGGESTIONS().map(s => `<button type="button">${esc(s)}</button>`).join('')}</div>
            <div class="da-pick" role="button" tabindex="0"><span class="material-icons">add_photo_alternate</span><span>${L('<b>Glissez des images ici</b>, collez une capture (Ctrl+V) ou cliquez pour choisir des fichiers', '<b>Drop images here</b>, paste a screenshot (Ctrl+V) or click to pick files')}</span></div></div>`;
        if (chat.busy) body.insertAdjacentHTML('beforeend', `<div class="da-think"><span class="da-dots"><span></span><span></span><span></span></span>${chat.section ? L('Codage de la section… (1 à 3 min)', 'Coding the section… (1–3 min)') : chat.imaging ? L('Création de l\'image… (30 à 60 s)', 'Creating the image… (30 to 60 s)') : L('L\'IA modifie la démo…', 'The AI is editing the demo…')}</div>`);
        body.scrollTop = body.scrollHeight;
        send.disabled = chat.busy;
    };

    const addFiles = async (files) => {
        const list = [...files];
        const imgs = list.filter(f => /^image\//.test(f.type) && !/svg/.test(f.type));
        if (list.length && !imgs.length) window.showToast?.(L('Seules les images sont acceptées (PNG, JPG, WebP…).', 'Only images are accepted (PNG, JPG, WebP…).'), 'error');
        for (const f of imgs) {
            if (chat.refs.length >= 6) { window.showToast?.(L('6 images au maximum par message.', 'Up to 6 images per message.'), 'error'); break; }
            try {
                const data = await shrinkImage(f);
                if (data.length > 3_900_000) { window.showToast?.(L('Image trop lourde, ignorée.', 'Image too large, skipped.'), 'error'); continue; }
                chat.refs.push({ data, kind: f.type === 'image/png' ? 'brand' : 'photo' });
            } catch (e) { window.showToast?.(`${e.message} ${L('(format non lu par le navigateur, ex. HEIC : convertissez en JPG)', '(format the browser cannot read, e.g. HEIC: convert to JPG)')}`, 'error'); }
        }
        renderRefs();
        if (imgs.length) input.focus({ preventScroll: true });
    };

    const submit = async (text) => {
        text = String(text ?? input.value).trim();
        if (chat.busy || (!text && !chat.refs.length)) return;
        const refs = chat.refs.splice(0);
        const history = chat.messages.filter(m => m.role !== 'error').slice(-12).map(m => ({ role: m.role, text: m.text }));
        chat.messages.push({ role: 'user', text: text || L('(images)', '(images)'), images: refs.map(r => r.data), author: { name: L('Vous', 'You') }, at: Date.now() });
        input.value = ''; chat.draft = ''; grow(); renderRefs();
        // Asking for a new picture: say it takes longer
        chat.imaging = /(g[ée]n[èe]re|cr[ée]e|fais|make|create|generate|new)\b.{0,40}\b(image|photo|picture|visuel)/i.test(text || '');
        chat.section = !chat.imaging && /\bsection|[ée]quipe|\bteam\b|\bfaq\b|tarif|pricing|avant.?apr[èe]s|before.?after/i.test(text || '');
        chat.busy = true; render();
        const before = ctx.getDemo();
        delete before.sectionHistory;   // old versions: not for the AI
        // The hero designs it may offer and their settings (the AI changes "designs" with them)
        const heroCatalog = await import('./demo_designs.js?v=8').then(m => m.catalog()).then(C => C.HEROES.filter(H => H.id === 'classic-immersive').map(H => ({ id: H.id, name: H.fr, desc: H.dfr, params: H.params.map(p => ({ key: p.key, type: p.type, label: p.fr, min: p.min, max: p.max, step: p.step, def: p.def, options: p.options?.map(o => o[0]) })) }))).catch(() => null);
        try {
            // Straight to the function (120 s): creating an image takes 20–60 s, past the site's 60 s proxy
            const res = await fetch(`${location.hostname.endsWith('solutionsquasar.ca') ? 'https://us-central1-quasar-erp-b26d5.cloudfunctions.net/api' : ctx.apiBase}/api/demos/assistant`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await ctx.getToken()}` },
                body: JSON.stringify({ demo: before, messages: history, message: text, heroCatalog, images: refs.map(r => ({ data: r.data, kind: r.kind })) })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || (res.status === 504 ? L('Délai dépassé, réessayez.', 'Timed out, try again.') : `HTTP ${res.status}`));
            chat.busy = false;
            chat.messages.push({ role: 'assistant', text: data.reply, changes: (data.changes || []).map(c => c.label) });
            const patch = data.patch || {};
            // Editor closed meanwhile: keep the answer, change nothing
            if (!ui || ui.el !== el || !document.body.contains(el)) { chat.undo = null; return; }
            const ops = data.sectionOps || [];
            if (Object.keys(patch).length || ops.length) {
                const now = ctx.getDemo();   // includes edits made by hand while the AI was working
                chat.undo = now;
                ctx.applyDemo({ ...now, ...patch, ...(ops.length ? applySectionOps(now, ops) : {}) });   // re-renders the editor, which attaches this panel again
            } else { chat.undo = null; render(); }
        } catch (e) {
            chat.busy = false;
            chat.messages.push({ role: 'error', text: e.message });
            chat.refs.unshift(...refs); renderRefs();
            render();
        }
    };

    el.querySelector('.da-x').onclick = () => { closeDemoAssistant(); ctx.onClose?.(); };
    send.onclick = () => submit();
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
    input.addEventListener('input', () => { chat.draft = input.value; grow(); });
    el.querySelector('.da-attach').onclick = () => fileIn.click();
    fileIn.addEventListener('change', () => { addFiles(fileIn.files); fileIn.value = ''; });
    refsBox.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { chat.refs.splice(+b.dataset.rm, 1); renderRefs(); } });
    refsBox.addEventListener('change', (e) => { const s = e.target.closest('[data-kind]'); if (s) chat.refs[+s.dataset.kind].kind = s.value; });
    // Paste an image anywhere in the editor (a screenshot, "Copy image" from a site…)
    document.addEventListener('paste', (e) => {
        if (!document.body.contains(el)) return off.abort();
        const files = [...(e.clipboardData?.items || [])].filter(i => i.kind === 'file' && /^image\//.test(i.type)).map(i => i.getAsFile()).filter(Boolean);
        if (files.length) { e.preventDefault(); addFiles(files); }
    }, { signal: off.signal });
    // Drag files from the computer or an image from another tab, drop anywhere on the editor
    const dragged = (e) => { const t = [...(e.dataTransfer?.types || [])]; return t.includes('Files') || t.includes('text/uri-list'); };
    let depth = 0;
    document.addEventListener('dragenter', (e) => { if (!dragged(e)) return; depth++; el.classList.add('dragging'); }, { signal: off.signal });
    document.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) el.classList.remove('dragging'); }, { signal: off.signal });
    document.addEventListener('dragover', (e) => { if (!dragged(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; el.classList.add('dragging'); }, { signal: off.signal });
    document.addEventListener('drop', (e) => {
        depth = 0; el.classList.remove('dragging');
        if (!document.body.contains(el)) return off.abort();
        if (!dragged(e)) return;
        e.preventDefault();   // never let the browser open the file instead of the ERP
        const files = [...(e.dataTransfer.files || [])];
        if (files.length) return addFiles(files);
        // An image dragged from another site gives only its address: the AI can use a public https image URL
        const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split('\n').find(u => /^https:\/\//.test(u.trim()));
        if (url) {
            input.value = `${input.value ? `${input.value.trim()} ` : ''}${url.trim()}`; chat.draft = input.value; grow(); input.focus();
            window.showToast?.(L('Image d’un autre site : son adresse est ajoutée au message.', 'Image from another site: its address was added to the message.'), 'info');
        }
    }, { signal: off.signal });
    body.addEventListener('click', (e) => {
        if (e.target.closest('.da-pick')) return fileIn.click();
        const s = e.target.closest('.da-sugg button');
        if (s) return submit(s.textContent);
        if (e.target.closest('.da-undo') && chat.undo) {
            const prev = chat.undo; chat.undo = null;
            chat.messages.push({ role: 'assistant', text: L('Modification annulée.', 'Change undone.') });
            ctx.applyDemo(prev);
        }
    });

    input.value = chat.draft; grow(); renderRefs(); render();
    // Saved demo: the team's past conversation with the assistant (kept on the demo by the server)
    if (!chat.loaded) {
        chat.loaded = true;
        (async () => {
            try {
                const res = await fetch(`${ctx.apiBase}/api/demos/${encodeURIComponent(ctx.key)}/assistant/log`, { headers: { Authorization: `Bearer ${await ctx.getToken()}` } });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success || !data.messages?.length) return;
                const past = data.messages.map(m => ({ role: m.role, text: m.text, changes: m.changes, author: m.author, at: m.at, imageCount: m.images || 0 }));
                // Messages sent in this session before the history arrived stay after it
                chat.messages = [...past, ...chat.messages.filter(m => !m.at || m.at > (past[past.length - 1]?.at || 0))];
                if (ui && ui.el === el && document.body.contains(el)) render();
            } catch (e) { console.warn('[Demo assistant] history:', e.message); }
        })();
    }
    if (!chat.busy) setTimeout(() => input.focus({ preventScroll: true }), 30);
}
