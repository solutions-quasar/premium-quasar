/**
 * Demo editor › Pages: multi-page website support for web demos (ERP › Démos Web).
 * Allows creating, editing, reordering, and customizing multiple pages (Home, Services, About, Team, Contact, Custom).
 * State is stored on the demo as demo.pages = [ ... ].
 */

import { KEYS as FUNERAL_KEYS, LABELS as FUNERAL_LABELS } from '/demo/verticals/funeral.js?v=1';

const L = (fr, en) => (localStorage.getItem('erp_lang') === 'en' ? en : fr);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));

const slugify = (str) => String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const PAGE_CSS = `
.dp-root{display:flex;flex-direction:column;gap:16px}
.dp-toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 14px;background:rgba(255,255,255,.02);border:1px solid var(--border);border-radius:12px}
.dp-toolbar b{font-size:.85rem;color:var(--text-main);margin-right:auto}
.dp-quick-btns{display:flex;gap:6px;flex-wrap:wrap}
.dp-quick-btns button{font-size:.76rem;padding:4px 10px;border-radius:99px;border:1px solid var(--border);background:rgba(255,255,255,.03);color:var(--text-muted);cursor:pointer;display:inline-flex;align-items:center;gap:4px;transition:all .15s}
.dp-quick-btns button:hover{color:var(--gold);border-color:var(--gold);background:rgba(223,165,58,.08)}
.dp-list{display:flex;flex-direction:column;gap:12px}
.dp-card{border:1px solid var(--border);border-radius:12px;background:rgba(0,0,0,.18);overflow:hidden;transition:border-color .2s}
.dp-card.on{border-color:var(--gold)}
.dp-card-head{display:flex;align-items:center;gap:10px;padding:12px 16px;background:rgba(255,255,255,.02);cursor:pointer;user-select:none}
.dp-card-head:hover{background:rgba(255,255,255,.04)}
.dp-badge-home{font-size:.68rem;font-weight:700;padding:2px 8px;border-radius:6px;background:rgba(223,165,58,.18);color:var(--gold);text-transform:uppercase;letter-spacing:.05em}
.dp-card-title{font-weight:600;font-size:.92rem;color:var(--text-main);flex:1;display:flex;align-items:center;gap:8px}
.dp-card-slug{font-size:.76rem;color:var(--text-muted);font-family:monospace;background:rgba(0,0,0,.3);padding:2px 6px;border-radius:4px}
.dp-card-acts{display:flex;align-items:center;gap:6px}
.dp-btn-icon{width:30px;height:30px;border-radius:6px;border:1px solid var(--border);background:transparent;color:var(--text-muted);cursor:pointer;display:grid;place-items:center;transition:all .15s}
.dp-btn-icon:hover:not(:disabled){color:var(--text-main);border-color:var(--text-muted);background:rgba(255,255,255,.05)}
.dp-btn-icon:disabled{opacity:.25;cursor:default}
.dp-btn-icon.del:hover{color:#ef4444;border-color:#ef4444;background:rgba(239,68,68,.1)}
.dp-btn-icon .material-icons{font-size:16px}
.dp-card-body{padding:16px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:14px;background:rgba(0,0,0,.1)}
.dp-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px}
.dp-grid-3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px}
.dp-f{display:flex;flex-direction:column;gap:4px}
.dp-f label{font-size:.72rem;letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted);display:flex;align-items:center;gap:6px}
.dp-f .form-input{width:100%;margin:0;font-size:.85rem}
.dp-f textarea.form-input{resize:vertical;line-height:1.45}
.dp-chk-group{display:flex;gap:12px;flex-wrap:wrap;margin-top:4px}
.dp-chk-label{display:inline-flex;align-items:center;gap:6px;font-size:.82rem;color:var(--text-main);cursor:pointer}
.dp-chk-label input[type=checkbox]{accent-color:var(--gold);cursor:pointer}
.dp-empty{text-align:center;padding:28px 20px;border:1px dashed var(--border);border-radius:12px;color:var(--text-muted);font-size:.86rem;line-height:1.6}
.dp-empty b{color:var(--text-main);display:block;margin-bottom:6px;font-size:.95rem}
.dp-del-confirm{display:inline-flex;align-items:center;gap:8px;background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.3);padding:4px 10px;border-radius:8px;font-size:.78rem;color:#fca5a5}
.dp-del-confirm button{background:none;border:0;color:#fff;cursor:pointer;font-weight:700;text-decoration:underline;font-size:.78rem}
@media (max-width:700px){.dp-grid,.dp-grid-3{grid-template-columns:1fr}}
`;

export function pagesBlock() {
    return `<div id="dp-root" class="dp-root"></div>`;
}

/**
 * Mounts the Pages editor.
 * state: { get: () => Array<Page>, set: (pages: Array<Page>) => void }
 * demo: () => demo object
 * upload: (file) => Promise<url>
 * onCount: (count) => void
 */
export function mountPagesEditor(root, { state, demo, upload, onCount, generate }) {
    if (!root) return;
    if (!document.getElementById('dp-style')) {
        document.head.insertAdjacentHTML('beforeend', `<style id="dp-style">${PAGE_CSS}</style>`);
    }

    let openCardId = null;
    let pendingDeleteId = null;

    const getPages = () => {
        let pages = state.get();
        if (!Array.isArray(pages)) pages = [];
        return pages;
    };

    const updatePages = (newPages) => {
        state.set(newPages);
        onCount?.(newPages.length);
        render();
    };

    // Prepares default home page if not present
    const ensureHome = () => {
        const pages = getPages();
        if (!pages.length) return;
        if (!pages.some(p => p.isHome || p.slug === '')) {
            pages[0].isHome = true;
            pages[0].slug = '';
            state.set(pages);
        }
    };

    const createPage = (preset = {}) => {
        const pages = clone(getPages());
        const id = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        const isFirst = pages.length === 0;

        let titleEn = preset.title || (isFirst ? 'Home' : 'New Page');
        let titleFr = preset.title_fr || (isFirst ? 'Accueil' : 'Nouvelle page');
        let slug = isFirst ? '' : slugify(preset.slug || titleFr || titleEn);

        // Ensure unique slug
        let uniqueSlug = slug;
        let counter = 2;
        while (!isFirst && pages.some(p => p.slug === uniqueSlug)) {
            uniqueSlug = `${slug}-${counter++}`;
        }

        const newPage = {
            id,
            isHome: isFirst,
            slug: isFirst ? '' : uniqueSlug,
            title: titleEn,
            title_fr: titleFr,
            navLabel: preset.navLabel || '',
            navLabel_fr: preset.navLabel_fr || '',
            showInNav: true,
            heroHeadline: preset.heroHeadline || titleEn,
            heroHeadline_fr: preset.heroHeadline_fr || titleFr,
            heroSubhead: preset.heroSubhead || '',
            heroSubhead_fr: preset.heroSubhead_fr || '',
            heroImage: preset.heroImage || '',
            heroImageOpacity: Number.isFinite(Number(preset.heroImageOpacity)) ? Number(preset.heroImageOpacity) : 40,
            content: preset.content || '',
            content_fr: preset.content_fr || '',
            sections: preset.sections || (isFirst ? ['hero', 'services', 'about', 'reviews', 'gallery', 'contact'] : ['contact'])
        };

        pages.push(newPage);
        openCardId = id;
        updatePages(pages);
    };

    const PRESETS = [
        {
            key: 'services',
            icon: 'list_alt',
            labelFr: '+ Page Services',
            labelEn: '+ Services Page',
            title: 'Our Services',
            title_fr: 'Nos Services',
            slug: 'services',
            heroHeadline: 'High-Standard Services Crafted for You',
            heroHeadline_fr: 'Des services de haute qualité pensés pour vous',
            heroSubhead: 'Explore our full range of professional solutions and tailored packages.',
            heroSubhead_fr: 'Découvrez l\'ensemble de nos prestations et solutions sur mesure.',
            sections: ['services', 'contact']
        },
        {
            key: 'about',
            icon: 'info',
            labelFr: '+ Page À propos',
            labelEn: '+ About Page',
            title: 'About Us',
            title_fr: 'À propos',
            slug: 'a-propos',
            heroHeadline: 'Our Story & Commitment',
            heroHeadline_fr: 'Notre histoire et notre engagement',
            heroSubhead: 'Dedicated professionals delivering clarity, trust, and lasting performance.',
            heroSubhead_fr: 'Une équipe dévouée au service de votre satisfaction et de votre tranquillité d\'esprit.',
            sections: ['about', 'reviews', 'contact']
        },
        {
            key: 'team',
            icon: 'groups',
            labelFr: '+ Page Équipe',
            labelEn: '+ Team Page',
            title: 'Our Team',
            title_fr: 'Notre Équipe',
            slug: 'notre-equipe',
            heroHeadline: 'Meet the Passionate Team Behind Our Success',
            heroHeadline_fr: 'Rencontrez l\'équipe passionnée derrière notre succès',
            heroSubhead: 'Experienced specialists listening closely to your goals.',
            heroSubhead_fr: 'Des spécialistes chevronnés toujours à votre écoute.',
            sections: ['about', 'contact']
        },
        {
            key: 'gallery',
            icon: 'photo_library',
            labelFr: '+ Page Galerie / Réalisations',
            labelEn: '+ Gallery / Portfolio',
            title: 'Portfolio & Gallery',
            title_fr: 'Nos Réalisations',
            slug: 'realisations',
            heroHeadline: 'Our Work in Pictures',
            heroHeadline_fr: 'Nos réalisations en images',
            heroSubhead: 'A glimpse into our recent projects and meticulous attention to detail.',
            heroSubhead_fr: 'Un aperçu de nos projets récents et de notre souci du détail.',
            sections: ['gallery', 'contact']
        },
        {
            key: 'contact',
            icon: 'contact_page',
            labelFr: '+ Page Contact',
            labelEn: '+ Contact Page',
            title: 'Contact Us',
            title_fr: 'Nous Joindre',
            slug: 'contact',
            heroHeadline: 'Get in Touch with Our Team',
            heroHeadline_fr: 'Prenez contact avec notre équipe',
            heroSubhead: 'We answer quickly. Request a quote or ask any question.',
            heroSubhead_fr: 'Nous vous répondons rapidement. Demandez une soumission ou posez vos questions.',
            sections: ['contact']
        },
        {
            key: 'custom',
            icon: 'add_circle_outline',
            labelFr: '+ Page Vierge',
            labelEn: '+ Blank Page',
            title: 'New Page',
            title_fr: 'Nouvelle Page',
            slug: 'page',
            sections: ['contact']
        }
    ];

    const AVAILABLE_SECTIONS = [
        ['hero', L('Accueil / Bannière principale', 'Main Hero')],
        ['services', L('Grille des services', 'Services Grid')],
        ['about', L('Section À propos / Histoire', 'About Section')],
        ['team', L('Équipe (après À propos si non cochée)', 'Team (after About when unticked)')],
        ['gallery', L('Galerie photos', 'Photo Gallery')],
        ['reviews', L('Avis clients / Témoignages', 'Client Reviews')],
        ['contact', L('Formulaire & Coordonnées (Contact)', 'Contact Form & Details')]
    ];
    // Funeral home demos: the vertical's sections can be placed on any page, in the order checked
    const sectionChoices = () => (demo().vertical === 'funeral' ? [...AVAILABLE_SECTIONS, ...FUNERAL_KEYS.map(k => [k, `⚘ ${L(...FUNERAL_LABELS[k])}`])] : AVAILABLE_SECTIONS);

    const render = () => {
        ensureHome();
        const pages = getPages();
        const d = demo();
        const customSecs = Array.isArray(d.customSections) ? d.customSections : [];

        let html = `
        <div class="dp-toolbar">
            <b><span class="material-icons" style="font-size:18px;vertical-align:middle;margin-right:4px;color:var(--gold);">layers</span>${L('Pages du site web', 'Website Pages')} (${pages.length})</b>
            ${generate ? `<div class="dp-quick-btns" style="width:100%;">
                <button type="button" data-gen="offer" style="border-color:var(--gold);color:var(--gold);" title="${L('Accueil, service principal, À propos, Contact : ce qui est compris dans le site proposé', 'Home, main service, About, Contact: what the website offer includes')}"><span class="material-icons" style="font-size:14px;">auto_awesome</span>${L('Pages de l’offre (IA)', 'Offer pages (AI)')}</button>
                <button type="button" data-gen="all" title="${L('Une page par service : les pages en plus sont vendues à part', 'One page per service: the extra pages are sold separately')}"><span class="material-icons" style="font-size:14px;">auto_awesome</span>${L('Une page par service (IA)', 'One page per service (AI)')}</button>
            </div>` : ''}
            <div class="dp-quick-btns">
                ${PRESETS.map(p => `
                    <button type="button" data-preset="${p.key}">
                        <span class="material-icons" style="font-size:14px;">${p.icon}</span>
                        ${L(p.labelFr, p.labelEn)}
                    </button>
                `).join('')}
            </div>
        </div>`;

        if (!pages.length) {
            html += `
            <div class="dp-empty">
                <b>${L('Votre site est actuellement sur une seule page (Landing page)', 'Your site is currently a single-page landing page')}</b>
                <p>${L('Pour ajouter des sous-pages (ex: Services, À propos, Contact, etc.) avec leur propre menu et URL, cliquez sur un des modèles ci-dessus.', 'To add sub-pages (e.g. Services, About, Contact, etc.) with their own menu links and URLs, click one of the templates above.')}</p>
                <button type="button" class="btn btn-secondary btn-sm" id="dp-init-home" style="margin-top:10px;">
                    <span class="material-icons" style="font-size:16px;">add</span> ${L('Activer le mode multi-pages avec Accueil', 'Enable multi-page mode with Home')}
                </button>
            </div>`;
        } else {
            html += `<div class="dp-list">`;
            pages.forEach((p, idx) => {
                const isOpen = openCardId === p.id;
                const isHome = !!p.isHome || p.slug === '';
                const isFirst = idx === 0;
                const isLast = idx === pages.length - 1;
                const titleDisp = (L(p.title_fr, p.title) || p.slug || L('Sans titre', 'Untitled'));
                const pageSlugDisp = isHome ? '/' : `/${esc(p.slug)}`;

                html += `
                <div class="dp-card ${isOpen ? 'on' : ''}" data-id="${p.id}">
                    <div class="dp-card-head" data-toggle="${p.id}">
                        ${isHome ? `<span class="dp-badge-home">${L('Accueil', 'Home')}</span>` : `<span class="material-icons" style="font-size:18px;color:var(--text-muted);">description</span>`}
                        <div class="dp-card-title">
                            <span>${esc(titleDisp)}</span>
                            <span class="dp-card-slug">${pageSlugDisp}</span>
                            ${p.showInNav === false ? `<span style="font-size:.7rem;color:var(--text-muted);opacity:.7;">(${L('masquée du menu', 'hidden from nav')})</span>` : ''}
                        </div>
                        <div class="dp-card-acts" onclick="event.stopPropagation()">
                            <button type="button" class="dp-btn-icon" data-act="up" data-id="${p.id}" ${isFirst ? 'disabled' : ''} title="${L('Monter', 'Move up')}">
                                <span class="material-icons">arrow_upward</span>
                            </button>
                            <button type="button" class="dp-btn-icon" data-act="down" data-id="${p.id}" ${isLast ? 'disabled' : ''} title="${L('Descendre', 'Move down')}">
                                <span class="material-icons">arrow_downward</span>
                            </button>
                            ${!isHome ? `
                                ${pendingDeleteId === p.id ? `
                                    <span class="dp-del-confirm">
                                        <span>${L('Supprimer ?', 'Delete?')}</span>
                                        <button type="button" data-act="confirm-del" data-id="${p.id}">${L('Oui', 'Yes')}</button>
                                        <button type="button" data-act="cancel-del">${L('Non', 'No')}</button>
                                    </span>
                                ` : `
                                    <button type="button" class="dp-btn-icon del" data-act="del" data-id="${p.id}" title="${L('Supprimer la page', 'Delete page')}">
                                        <span class="material-icons">delete_outline</span>
                                    </button>
                                `}
                            ` : ''}
                            <button type="button" class="dp-btn-icon" data-toggle="${p.id}" title="${isOpen ? L('Réduire', 'Collapse') : L('Ouvrir', 'Expand')}">
                                <span class="material-icons">${isOpen ? 'expand_less' : 'expand_more'}</span>
                            </button>
                        </div>
                    </div>

                    ${isOpen ? `
                    <div class="dp-card-body">
                        <div class="dp-grid">
                            <div class="dp-f">
                                <label>${L('Titre de la page (FR) *', 'Page Title (FR) *')}</label>
                                <input type="text" class="form-input dp-input" data-field="title_fr" value="${esc(p.title_fr || '')}" placeholder="Nos Services">
                            </div>
                            <div class="dp-f">
                                <label>${L('Titre de la page (EN) *', 'Page Title (EN) *')}</label>
                                <input type="text" class="form-input dp-input" data-field="title" value="${esc(p.title || '')}" placeholder="Our Services">
                            </div>
                        </div>

                        <div class="dp-grid">
                            <div class="dp-f">
                                <label>${L('Adresse URL (Slug)', 'URL Slug')}${isHome ? ` <small style="color:var(--gold);font-weight:normal;">(${L('Racine / Accueil', 'Root / Home')})</small>` : ''}</label>
                                <div style="display:flex;align-items:center;background:var(--bg-dark);border:1px solid var(--border);border-radius:8px;padding-left:10px;">
                                    <span style="font-size:.8rem;color:var(--text-muted);font-family:monospace;">/d/${esc(d.slug || 'demo')}/</span>
                                    <input type="text" class="form-input dp-input" data-field="slug" value="${esc(p.slug || '')}" ${isHome ? 'readonly' : ''} placeholder="${isHome ? '' : 'services'}" style="border:0!important;background:transparent;padding-left:4px;font-family:monospace;">
                                </div>
                            </div>
                            <div class="dp-f" style="justify-content:center;">
                                <label style="margin-bottom:6px;">${L('Affichage dans la barre de navigation', 'Display in Navigation Menu')}</label>
                                <label class="dp-chk-label">
                                    <input type="checkbox" class="dp-chk" data-field="showInNav" ${p.showInNav !== false ? 'checked' : ''}>
                                    <span>${L('Afficher un lien vers cette page dans le menu principal', 'Show link to this page in header menu')}</span>
                                </label>
                            </div>
                        </div>

                        <div class="dp-grid">
                            <div class="dp-f">
                                <label>${L('Libellé court du menu (FR - optionnel)', 'Short Menu Label (FR - optional)')}</label>
                                <input type="text" class="form-input dp-input" data-field="navLabel_fr" value="${esc(p.navLabel_fr || '')}" placeholder="Services">
                            </div>
                            <div class="dp-f">
                                <label>${L('Libellé court du menu (EN - optionnel)', 'Short Menu Label (EN - optional)')}</label>
                                <input type="text" class="form-input dp-input" data-field="navLabel" value="${esc(p.navLabel || '')}" placeholder="Services">
                            </div>
                        </div>

                        ${!isHome ? `
                        <div style="border-top:1px dashed var(--border);padding-top:12px;margin-top:4px;">
                            <span style="font-size:.74rem;letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted);font-weight:700;display:block;margin-bottom:10px;">
                                ${L('Bannière de la page (En-tête)', 'Page Banner (Header)')}
                            </span>
                            <div class="dp-grid">
                                <div class="dp-f">
                                    <label>${L('Grand titre de la bannière (FR)', 'Banner Headline (FR)')}</label>
                                    <input type="text" class="form-input dp-input" data-field="heroHeadline_fr" value="${esc(p.heroHeadline_fr || '')}" placeholder="${esc(p.title_fr || '')}">
                                </div>
                                <div class="dp-f">
                                    <label>${L('Grand titre de la bannière (EN)', 'Banner Headline (EN)')}</label>
                                    <input type="text" class="form-input dp-input" data-field="heroHeadline" value="${esc(p.heroHeadline || '')}" placeholder="${esc(p.title || '')}">
                                </div>
                            </div>
                            <div class="dp-grid" style="margin-top:10px;">
                                <div class="dp-f">
                                    <label>${L('Sous-titre / Description d\'en-tête (FR)', 'Banner Subhead (FR)')}</label>
                                    <textarea class="form-input dp-input" data-field="heroSubhead_fr" rows="2" placeholder="${L('Description courte...', 'Short description...')}">${esc(p.heroSubhead_fr || '')}</textarea>
                                </div>
                                <div class="dp-f">
                                    <label>${L('Sous-titre / Description d\'en-tête (EN)', 'Banner Subhead (EN)')}</label>
                                    <textarea class="form-input dp-input" data-field="heroSubhead" rows="2" placeholder="${L('Description courte...', 'Short description...')}">${esc(p.heroSubhead || '')}</textarea>
                                </div>
                            </div>
                            <div class="dp-f" style="margin-top:10px;">
                                <label>${L('Image de la bannière (Optionnel)', 'Banner Image (Optional)')}</label>
                                <div style="display:flex;gap:8px;align-items:center;">
                                    <input type="url" class="form-input dp-input" data-field="heroImage" value="${esc(p.heroImage || '')}" placeholder="https://…">
                                    <button type="button" class="btn btn-secondary btn-sm dp-upload-btn" data-id="${p.id}" style="height:36px;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;">
                                        <span class="material-icons" style="font-size:16px;">upload</span> ${L('Téléverser', 'Upload')}
                                    </button>
                                </div>
                            </div>
                            <div class="dp-f" style="margin-top:10px;">
                                <label style="display:flex;justify-content:space-between;align-items:center;">
                                    <span>${L('Opacité de l\'image de bannière', 'Banner Image Opacity')}</span>
                                    <b class="dp-op-val" style="color:var(--gold);font-size:.82rem;">${p.heroImageOpacity ?? 40} %</b>
                                </label>
                                <div style="display:flex;gap:12px;align-items:center;">
                                    <input type="range" class="dp-range" data-field="heroImageOpacity" min="10" max="100" step="5" value="${p.heroImageOpacity ?? 40}" style="flex:1;accent-color:var(--gold);cursor:pointer;">
                                    <button type="button" class="btn btn-secondary btn-sm dp-reset-op" data-id="${p.id}" style="height:28px;padding:0 10px;font-size:.72rem;white-space:nowrap;">
                                        ${L('40% (défaut)', '40% (default)')}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div style="border-top:1px dashed var(--border);padding-top:12px;margin-top:4px;">
                            <span style="font-size:.74rem;letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted);font-weight:700;display:block;margin-bottom:10px;">
                                ${L('Contenu textuel / Paragraphes de la page', 'Page Body Content / Paragraphs')}
                            </span>
                            <div class="dp-grid">
                                <div class="dp-f">
                                    <label>${L('Texte détaillé (FR)', 'Body Content (FR)')}</label>
                                    <textarea class="form-input dp-input" data-field="content_fr" rows="4" placeholder="${L('Écrivez ici le texte principal de la page...', 'Write the page main copy here...')}">${esc(p.content_fr || '')}</textarea>
                                </div>
                                <div class="dp-f">
                                    <label>${L('Texte détaillé (EN)', 'Body Content (EN)')}</label>
                                    <textarea class="form-input dp-input" data-field="content" rows="4" placeholder="${L('Écrivez ici le texte principal de la page...', 'Write the page main copy here...')}">${esc(p.content || '')}</textarea>
                                </div>
                            </div>
                        </div>
                        ` : ''}

                        ${p.type === 'service' ? `<div style="border-top:1px dashed var(--border);padding-top:12px;margin-top:4px;">
                            <small style="color:var(--text-muted);display:block;margin-bottom:8px;">${L('Page du service', 'Page of the service')} « ${esc(p.service)} ». ${L('Une ligne par élément : Titre :: texte', 'One line per item: Title :: text')}</small>
                            ${[['points', L('Ce qui est compris', 'What is included')], ['steps', L('Étapes', 'Steps')], ['faq', L('Questions fréquentes', 'FAQ')]].map(([k, lb]) => `<div class="dp-grid" style="margin-top:8px;">${[['_fr', 'FR'], ['', 'EN']].map(([sfx, lg]) => `<div class="dp-f"><label>${lb} (${lg})</label><textarea class="form-input dp-lines" data-key="${k}" data-sfx="${sfx}" rows="5">${esc((p[k] || []).map(x => `${x[`title${sfx}`] || ''} :: ${x[`text${sfx}`] || ''}`).join('\n'))}</textarea></div>`).join('')}</div>`).join('')}
                        </div>` : ''}

                        <div style="border-top:1px dashed var(--border);padding-top:12px;margin-top:4px;">
                            <span style="font-size:.74rem;letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted);font-weight:700;display:block;margin-bottom:8px;">
                                ${L('Sections affichées sur cette page', 'Sections displayed on this page')}
                            </span>
                            <div class="dp-chk-group">
                                ${sectionChoices().map(([secKey, secLabel]) => {
                                    const checked = Array.isArray(p.sections) ? p.sections.includes(secKey) : (isHome || secKey === 'contact');
                                    return `
                                    <label class="dp-chk-label">
                                        <input type="checkbox" class="dp-sec-chk" data-page-id="${p.id}" data-section="${secKey}" ${checked ? 'checked' : ''}>
                                        <span>${esc(secLabel)}</span>
                                    </label>`;
                                }).join('')}
                                ${customSecs.map(cs => {
                                    const csKey = `cs_${cs.id}`;
                                    const csTitle = cs.name || cs.id;
                                    const checked = Array.isArray(p.sections) && p.sections.includes(csKey);
                                    return `
                                    <label class="dp-chk-label" style="color:var(--gold);">
                                        <input type="checkbox" class="dp-sec-chk" data-page-id="${p.id}" data-section="${csKey}" ${checked ? 'checked' : ''}>
                                        <span>✦ ${esc(csTitle)}</span>
                                    </label>`;
                                }).join('')}
                            </div>
                        </div>
                    </div>` : ''}
                </div>`;
            });
            html += `</div>`;
        }

        root.innerHTML = ['es', 'ko'].includes(demo().lang2) ? html.replace(/\(FR\)/g, `(${demo().lang2.toUpperCase()})`) : html;
        attachEvents();
    };

    const attachEvents = () => {
        // Init multi-page mode with Home + Services + About + Contact
        root.querySelector('#dp-init-home')?.addEventListener('click', () => {
            const pages = [
                {
                    id: 'p_home',
                    isHome: true,
                    slug: '',
                    title: 'Home',
                    title_fr: 'Accueil',
                    showInNav: true,
                    sections: ['hero', 'services', 'about', 'reviews', 'gallery', 'contact']
                },
                {
                    id: 'p_services',
                    isHome: false,
                    slug: 'services',
                    title: 'Services',
                    title_fr: 'Services',
                    showInNav: true,
                    heroHeadline: 'Our Services & Solutions',
                    heroHeadline_fr: 'Nos Services & Solutions',
                    heroSubhead: 'Comprehensive, high-standard services tailored to your exact needs.',
                    heroSubhead_fr: 'Des prestations complètes et un standard d\'excellence adapté à vos besoins.',
                    sections: ['services', 'contact']
                },
                {
                    id: 'p_contact',
                    isHome: false,
                    slug: 'contact',
                    title: 'Contact',
                    title_fr: 'Contact',
                    showInNav: true,
                    heroHeadline: 'Contact Us',
                    heroHeadline_fr: 'Contactez-nous',
                    heroSubhead: 'Get in touch for questions, quotes, or bookings.',
                    heroSubhead_fr: 'Écrivez-nous ou appelez-nous pour toute question ou demande de soumission.',
                    sections: ['contact']
                }
            ];
            openCardId = 'p_services';
            updatePages(pages);
        });

        // Pages written by the AI: existing pages are kept, only the missing ones are added
        root.querySelectorAll('[data-gen]').forEach(btn => btn.addEventListener('click', async () => {
            const before = JSON.stringify(getPages()), label = btn.innerHTML;
            root.querySelectorAll('[data-gen]').forEach(b => { b.disabled = true; });
            btn.textContent = L('Rédaction des pages… (environ une minute)', 'Writing the pages… (about a minute)');
            try {
                const r = await generate(btn.dataset.gen);
                if (!root.isConnected) return;
                if (JSON.stringify(getPages()) !== before) throw new Error(L('Les pages ont changé pendant la rédaction. Réessayez.', 'The pages changed while writing. Try again.'));
                const added = r.pages.length - JSON.parse(before).length;
                updatePages(r.pages);
                window.showToast?.(r.failed ? L(`${r.failed} page(s) non rédigée(s), réessayez.`, `${r.failed} page(s) not written, try again.`) : added > 0 ? L('Pages créées : vérifiez puis enregistrez.', 'Pages created: review, then save.') : L('Toutes ces pages existent déjà.', 'All these pages already exist.'), r.failed ? 'error' : 'success');
            } catch (err) {
                window.showToast?.(err.message, 'error');
                root.querySelectorAll('[data-gen]').forEach(b => { b.disabled = false; });
                btn.innerHTML = label;
            }
        }));

        // Points, steps and questions of a service page: one per line, "Title :: text"
        root.querySelectorAll('.dp-lines').forEach(ta => ta.addEventListener('change', () => {
            const pages = clone(getPages());
            const p = pages.find(x => x.id === ta.closest('.dp-card').dataset.id);
            if (!p) return;
            const key = ta.dataset.key, sfx = ta.dataset.sfx, old = Array.isArray(p[key]) ? p[key] : [];
            const lines = ta.value.split('\n').map(x => x.trim()).filter(Boolean).map(x => { const i = x.indexOf('::'); return i < 0 ? [x, ''] : [x.slice(0, i).trim(), x.slice(i + 2).trim()]; });
            p[key] = Array.from({ length: lines.length < old.length ? lines.length : Math.max(lines.length, old.length) }, (_, i) => ({ title: '', title_fr: '', text: '', text_fr: '', ...(old[i] || {}), [`title${sfx}`]: lines[i]?.[0] || '', [`text${sfx}`]: lines[i]?.[1] || '' }));
            state.set(pages);
            render();
        }));

        // Quick preset buttons
        root.querySelectorAll('[data-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                const preset = PRESETS.find(p => p.key === btn.dataset.preset);
                if (preset) createPage(preset);
            });
        });

        // Toggle card collapse
        root.querySelectorAll('[data-toggle]').forEach(el => {
            el.addEventListener('click', () => {
                const id = el.dataset.toggle;
                openCardId = openCardId === id ? null : id;
                render();
            });
        });

        // Reorder up / down
        root.querySelectorAll('[data-act="up"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.dataset.id;
                const pages = clone(getPages());
                const idx = pages.findIndex(p => p.id === id);
                if (idx > 0) {
                    const temp = pages[idx];
                    pages[idx] = pages[idx - 1];
                    pages[idx - 1] = temp;
                    updatePages(pages);
                }
            });
        });

        root.querySelectorAll('[data-act="down"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.dataset.id;
                const pages = clone(getPages());
                const idx = pages.findIndex(p => p.id === id);
                if (idx >= 0 && idx < pages.length - 1) {
                    const temp = pages[idx];
                    pages[idx] = pages[idx + 1];
                    pages[idx + 1] = temp;
                    updatePages(pages);
                }
            });
        });

        // Delete page
        root.querySelectorAll('[data-act="del"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                pendingDeleteId = btn.dataset.id;
                render();
            });
        });

        root.querySelectorAll('[data-act="confirm-del"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.dataset.id;
                let pages = clone(getPages()).filter(p => p.id !== id);
                pendingDeleteId = null;
                if (openCardId === id) openCardId = null;
                updatePages(pages);
            });
        });

        root.querySelectorAll('[data-act="cancel-del"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                pendingDeleteId = null;
                render();
            });
        });

        // Field inputs
        root.querySelectorAll('.dp-input').forEach(input => {
            input.addEventListener('change', () => {
                const card = input.closest('.dp-card');
                if (!card) return;
                const pageId = card.dataset.id;
                const field = input.dataset.field;
                let val = input.value;
                if (field === 'slug') val = slugify(val);
                const pages = clone(getPages());
                const p = pages.find(x => x.id === pageId);
                if (p) {
                    p[field] = val;
                    state.set(pages);
                }
            });
        });

        // Range slider inputs (Banner Opacity)
        root.querySelectorAll('.dp-range').forEach(range => {
            range.addEventListener('input', () => {
                const card = range.closest('.dp-card');
                if (!card) return;
                const pageId = card.dataset.id;
                const field = range.dataset.field;
                const val = Number(range.value);
                const valLabel = card.querySelector('.dp-op-val');
                if (valLabel) valLabel.textContent = `${val} %`;
                const pages = clone(getPages());
                const p = pages.find(x => x.id === pageId);
                if (p) {
                    p[field] = val;
                    state.set(pages);
                }
            });
        });

        // Reset opacity button
        root.querySelectorAll('.dp-reset-op').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const pageId = btn.dataset.id;
                const pages = clone(getPages());
                const p = pages.find(x => x.id === pageId);
                if (p) {
                    p.heroImageOpacity = 40;
                    state.set(pages);
                    render();
                }
            });
        });

        // Checkbox inputs
        root.querySelectorAll('.dp-chk').forEach(chk => {
            chk.addEventListener('change', () => {
                const card = chk.closest('.dp-card');
                if (!card) return;
                const pageId = card.dataset.id;
                const field = chk.dataset.field;
                const pages = clone(getPages());
                const p = pages.find(x => x.id === pageId);
                if (p) {
                    p[field] = chk.checked;
                    state.set(pages);
                }
            });
        });

        // Section checkboxes
        root.querySelectorAll('.dp-sec-chk').forEach(chk => {
            chk.addEventListener('change', () => {
                const pageId = chk.dataset.pageId;
                const secKey = chk.dataset.section;
                const pages = clone(getPages());
                const p = pages.find(x => x.id === pageId);
                if (p) {
                    let secs = Array.isArray(p.sections) ? [...p.sections] : [];
                    if (chk.checked && !secs.includes(secKey)) secs.push(secKey);
                    else if (!chk.checked) secs = secs.filter(s => s !== secKey);
                    p.sections = secs;
                    state.set(pages);
                }
            });
        });

        // Upload banner image
        root.querySelectorAll('.dp-upload-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const pageId = btn.dataset.id;
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = 'image/*';
                input.onchange = async () => {
                    const file = input.files?.[0];
                    if (!file || !upload) return;
                    btn.disabled = true;
                    btn.innerHTML = `<span class="material-icons" style="font-size:16px;">sync</span> ...`;
                    try {
                        const url = await upload(file);
                        const pages = clone(getPages());
                        const p = pages.find(x => x.id === pageId);
                        if (p) {
                            p.heroImage = url;
                            state.set(pages);
                            render();
                        }
                    } catch (err) {
                        window.showToast?.(err.message || 'Upload failed', 'error');
                        render();
                    }
                };
                input.click();
            });
        });
    };

    render();
}
