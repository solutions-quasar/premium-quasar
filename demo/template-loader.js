// Demo website template — renders a `demos` record (ERP › Démos Web)
// URLs: /d/<slug>  or  /demo/?id=<id>   (+ ?lang=fr|en)
import { db } from '../erp/js/firebase-config.js';
import { mountAgent } from '/demo/agent-chat.js?v=3';
import { mountVoice } from '/demo/voice-call.js?v=6';
import { doc, getDoc, collection, addDoc, serverTimestamp, query, where, limit, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const params = new URLSearchParams(location.search);
// Language: ?lang=…, else the business's language (English unless clearly francophone)
const URL_LANG = ['fr', 'en'].includes(params.get('lang')) ? params.get('lang') : null;
let LANG = URL_LANG || 'en';
const demoLang = (d) => (d.lang === 'fr' || d.lang === 'en' ? d.lang : (d.erp?.lang === 'fr' || /(QC|Québec|Quebec)/i.test(d.address || '') ? 'fr' : 'en'));

const TT = {
    fr: {
        services: 'Services', about: 'À propos', gallery: 'Galerie', reviews: 'Avis', contact: 'Contact',
        call: 'Appeler', write: 'Nous écrire', request: 'Faire une demande', menu: 'Menu',
        svcEyebrow: 'Nos services', svcTitle: 'Ce que nous faisons pour vous', svcSub: 'Un service attentionné, du premier appel jusqu\'au résultat.', more: 'En savoir plus',
        aboutEyebrow: 'À propos', aboutTitle: (n) => `Pourquoi choisir ${n}`,
        galEyebrow: 'Galerie', galTitle: 'En images',
        revEyebrow: 'Témoignages', revTitle: 'Ce que disent nos clients', reviewsN: (n) => `${n} avis`,
        ctaTitle: 'Prêt à passer à l\'action ?', ctaText: 'Écrivez-nous ou appelez-nous : nous vous répondons rapidement.',
        ctEyebrow: 'Contact', ctTitle: 'Parlons de votre projet', ctSub: 'Une question, une soumission, un rendez-vous ? Nous sommes là.',
        phone: 'Téléphone', email: 'Courriel', address: 'Adresse', directions: 'Itinéraire',
        formTitle: 'Envoyez-nous une demande', formSub: 'Réponse rapide, sans engagement.',
        fname: 'Prénom', lname: 'Nom', fphone: 'Téléphone', femail: 'Courriel', fservice: 'Service', fchoose: 'Choisir un service…', fother: 'Autre / je ne sais pas', fmsg: 'Message', fmsgPh: 'Décrivez brièvement votre besoin',
        send: 'Envoyer la demande', sending: 'Envoi…', note: 'Vos informations restent confidentielles.',
        okTitle: 'Demande envoyée !', okText: 'Merci, nous vous répondons très bientôt.', erpPrompt: 'Curieux de voir où arrive cette demande ?', erpBtn: 'La voir dans le tableau de bord',
        error: 'Une erreur est survenue. Veuillez réessayer.',
        rights: 'Tous droits réservés.', credit: 'Site de démonstration conçu par Solutions Quasar',
        pickDesign: 'Choisissez votre design', recommended: 'Recommandé', notFound: 'Démo introuvable', notFoundText: 'Ce lien de démo a expiré ou n\'existe pas.',
        emailSubject: (n) => `Confirmation de votre demande – ${n}`, hello: 'Bonjour', emailBody: (s, n) => `Nous avons bien reçu votre demande${s ? ` pour <strong>${s}</strong>` : ''} chez ${n}.`, emailNext: 'Notre équipe vous contactera sous peu.', details: 'Détails', back: 'Retour au site'
    },
    en: {
        services: 'Services', about: 'About', gallery: 'Gallery', reviews: 'Reviews', contact: 'Contact',
        call: 'Call', write: 'Message us', request: 'Make a request', menu: 'Menu',
        svcEyebrow: 'Our services', svcTitle: 'What we do for you', svcSub: 'Attentive service, from the first call to the final result.', more: 'Learn more',
        aboutEyebrow: 'About us', aboutTitle: (n) => `Why choose ${n}`,
        galEyebrow: 'Gallery', galTitle: 'In pictures',
        revEyebrow: 'Testimonials', revTitle: 'What our clients say', reviewsN: (n) => `${n} review${n > 1 ? 's' : ''}`,
        ctaTitle: 'Ready to get started?', ctaText: 'Message or call us — we get back to you quickly.',
        ctEyebrow: 'Contact', ctTitle: 'Let\'s talk about your project', ctSub: 'A question, a quote, an appointment? We\'re here.',
        phone: 'Phone', email: 'Email', address: 'Address', directions: 'Get directions',
        formTitle: 'Send us a request', formSub: 'Quick answer, no commitment.',
        fname: 'First name', lname: 'Last name', fphone: 'Phone', femail: 'Email', fservice: 'Service', fchoose: 'Choose a service…', fother: 'Other / not sure', fmsg: 'Message', fmsgPh: 'Briefly describe what you need',
        send: 'Send request', sending: 'Sending…', note: 'Your information stays confidential.',
        okTitle: 'Request sent!', okText: 'Thank you, we\'ll get back to you shortly.', erpPrompt: 'Curious where this request went?', erpBtn: 'See it in the business dashboard',
        error: 'Something went wrong. Please try again.',
        rights: 'All rights reserved.', credit: 'Demo website designed by Solutions Quasar',
        pickDesign: 'Pick your design', recommended: 'Recommended', notFound: 'Demo not found', notFoundText: 'This demo link has expired or never existed.',
        emailSubject: (n) => `Your request – ${n}`, hello: 'Hello', emailBody: (s, n) => `We have received your request${s ? ` for <strong>${s}</strong>` : ''} at ${n}.`, emailNext: 'Our team will contact you shortly.', details: 'Details', back: 'Back to the website'
    }
};
let T = TT[LANG];

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = (d, key) => (LANG === 'fr' ? (d[`${key}_fr`] || d[key]) : (d[key] || d[`${key}_fr`])) || '';
const icon = (n) => `<span class="material-icons-round" aria-hidden="true">${n}</span>`;
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const img = (u, alt = '', attrs = '') => (safeUrl(u) ? `<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy" ${attrs} onerror="this.remove()">` : '');
const telOf = (p) => String(p || '').replace(/[^0-9+]/g, '');
const paragraphs = (t) => String(t || '').split(/\n+/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');

function hexToRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function lum(rgb) { const c = rgb.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); }
function mix(rgb, target, t) { return rgb.map((v, i) => Math.round(v + (target[i] - v) * t)); }
const toHex = (rgb) => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');

// Section copy written by the AI for this business (FR/EN), else the generic text
let COPY = {};
const C = (key, ...a) => pick(COPY, key) || (typeof T[key] === 'function' ? T[key](...a) : T[key]);

// Two designs per demo: #1 = recommended by Quasar (top-level fields), #2 = d.altDesign (or derived)
let D = {};
function designsOf(raw) {
    const style1 = raw.style || (raw.theme === 'full' ? 'immersive' : 'editorial');
    const d1 = { style: style1, primaryColor: raw.primaryColor, secondaryColor: raw.secondaryColor, bgColor: raw.bgColor, btnRadius: raw.btnRadius, cardRadius: raw.cardRadius, imgRadius: raw.imgRadius, headingFont: raw.headingFont, why: raw.designWhy, why_fr: raw.designWhy_fr };
    const alt = raw.altDesign || {};
    const d2 = { ...d1, why: '', why_fr: '', ...alt, style: alt.style || (style1 === 'immersive' ? 'editorial' : 'immersive') };
    if (!alt.headingFont) d2.headingFont = '';
    return [d1, d2].map(x => ({ ...x, headingFont: x.headingFont || (x.style === 'immersive' ? 'sans' : 'serif') }));
}

function applyBrand(d) {
    const r = document.documentElement.style;
    const primary = hexToRgb(d.primaryColor) || [181, 161, 140];
    let dark = hexToRgb(d.secondaryColor) || [26, 26, 26];
    const bg = hexToRgb(d.bgColor) || [249, 248, 246];
    if (lum(dark) > .25) dark = mix(dark, [0, 0, 0], .7);           // the "dark" color must stay dark
    // Primary as readable text on the page background
    let ink = primary, i = 0;
    while (contrast(ink, bg) < 4.5 && i++ < 12) ink = mix(ink, [0, 0, 0], .15);
    r.setProperty('--primary', toHex(primary));
    r.setProperty('--primary-ink', toHex(ink));
    r.setProperty('--primary-soft', `rgba(${primary.join(',')}, .14)`);
    r.setProperty('--on-primary', contrast(primary, [255, 255, 255]) >= 3 ? '#ffffff' : '#111111');
    r.setProperty('--dark', toHex(dark));
    r.setProperty('--bg', toHex(lum(bg) < .75 ? [249, 248, 246] : bg));
    const rad = (v, fb) => (Number.isFinite(Number(v)) && v !== '' ? Math.max(0, Math.min(40, Number(v))) : fb);
    const btn = rad(d.btnRadius, 999), card = rad(d.cardRadius, 18), image = rad(d.imgRadius, 18);
    r.setProperty('--r-btn', `${btn >= 24 ? 999 : btn}px`);
    r.setProperty('--r-card', `${card}px`);
    r.setProperty('--r-img', `${image}px`);
    // Headings: editorial serif or bold sans
    const sans = d.headingFont === 'sans';
    r.setProperty('--font-head', sans ? "'Plus Jakarta Sans', system-ui, sans-serif" : "'Fraunces', Georgia, serif");
    r.setProperty('--head-weight', sans ? '800' : '600');
    r.setProperty('--head-spacing', sans ? '-0.035em' : '-0.02em');
    document.querySelector('meta[name=theme-color]')?.remove();
    document.head.insertAdjacentHTML('beforeend', `<meta name="theme-color" content="${toHex(dark)}">`);
}

// ---------- sections ----------
function header(d, name) {
    const logo = safeUrl(d.logoUrl) ? `<img src="${esc(d.logoUrl)}" alt="${esc(name)}" class="${D.style === 'immersive' ? 'on-dark-invert' : ''}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:${esc(JSON.stringify(name))}}))">` : `<span>${esc(name)}</span>`;
    const links = [['#services', T.services], d._about && ['#about', T.about], d._gallery && ['#gallery', T.gallery], d._reviews && ['#reviews', T.reviews], ['#contact', T.contact]].filter(Boolean);
    const lang = `<div class="lang" role="group" aria-label="Langue"><button data-lang="fr" class="${LANG === 'fr' ? 'on' : ''}">FR</button><button data-lang="en" class="${LANG === 'en' ? 'on' : ''}">EN</button></div>`;
    return `
    <header class="site-header" id="hdr">
        <div class="wrap">
            <a href="#top" class="brand" aria-label="${esc(name)}">${logo}</a>
            <nav class="nav" aria-label="Menu">
                ${links.map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}
                ${d.phone ? `<a class="nav-phone" href="tel:${esc(telOf(d.phone))}">${icon('call')} ${esc(d.phone)}</a>` : ''}
                ${lang}
                <a href="#contact" class="btn btn-primary btn-sm">${esc(pick(d, 'heroCta') || T.request)}</a>
            </nav>
            <button class="burger" id="burger" aria-label="${T.menu}">${icon('menu')}</button>
        </div>
    </header>
    <div class="drawer" id="drawer" aria-hidden="true">
        <div class="drawer-top"><span class="brand">${esc(name)}</span><button id="drawer-x" aria-label="Fermer">${icon('close')}</button></div>
        <nav>${links.map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}</nav>
        <div style="margin-top:28px;">${lang}</div>
        <a href="#contact" class="btn btn-primary">${esc(pick(d, 'heroCta') || T.request)}</a>
    </div>`;
}

function heroMeta(d) {
    const city = (d.address || '').split(',').slice(-2, -1)[0]?.trim() || '';
    return [
        d._reviews ? `<span><span class="stars">★★★★★</span> ${esc(T.reviewsN(d.reviews.length))}</span>` : '',
        // editorial without reviews: the phone is already on the floating card
        d.phone && (d._reviews || D.style === 'immersive') ? `<span>${icon('call')} ${esc(d.phone)}</span>` : '',
        city ? `<span>${icon('place')} ${esc(city)}</span>` : ''
    ].filter(Boolean).join('');
}

function hero(d, name) {
    const headline = pick(d, 'heroHeadline') || name;
    const sub = pick(d, 'heroSubhead');
    const cta = pick(d, 'heroCta') || T.request;
    const actions = `<div class="hero-actions">
        <a href="#contact" class="btn btn-primary">${esc(cta)} ${icon('arrow_forward')}</a>
        <a href="${d.phone ? `tel:${esc(telOf(d.phone))}` : '#contact'}" class="btn btn-ghost" data-call>${icon('call')} ${esc(T.call)}</a>
    </div>`;
    const meta = heroMeta(d);
    const text = `<span class="hero-name">${esc(name)}</span><h1>${esc(headline)}</h1>${sub ? `<p class="hero-sub">${esc(sub)}</p>` : ''}${actions}${meta ? `<div class="hero-meta">${meta}</div>` : ''}`;

    if (D.style === 'immersive') {
        return `<section class="hero hero-full-wrap" id="top"><div class="bg">${img(d.heroImage, name, 'fetchpriority="high"')}</div><div class="wrap reveal">${text}</div></section>`;
    }
    const avg = d._reviews ? d.reviews.reduce((n, r) => n + (Number(r.rating) || 5), 0) / d.reviews.length : 0;
    const float = d._reviews
        ? `<div class="float-card"><div class="ic">${icon('star')}</div><div><b>${avg.toFixed(1)} / 5</b><small>${esc(T.reviewsN(d.reviews.length))}</small></div></div>`
        : (d.phone ? `<a class="float-card" href="tel:${esc(telOf(d.phone))}"><div class="ic">${icon('call')}</div><div><b>${esc(d.phone)}</b><small>${esc(T.call)}</small></div></a>` : '');
    const visual = safeUrl(d.heroImage) ? img(d.heroImage, name, 'fetchpriority="high"') : `<div class="monogram">${esc(name.charAt(0))}</div>`;
    return `<section class="hero hero-split" id="top"><div class="wrap">
        <div class="reveal">${text}</div>
        <div class="hero-visual reveal"><div class="frame">${visual}</div>${float}</div>
    </div></section>`;
}

function ticker(d) {
    const names = d.services.map(s => pick(s, 'title')).filter(Boolean);
    if (names.length < 2) return '';
    const run = [...names, ...names, ...names].map(n => `<span>${esc(n)}</span>`).join('');
    return `<div class="ticker" aria-hidden="true"><div class="ticker-track">${run}${run}</div></div>`;
}

function services(d) {
    if (!d.services.length) return '';
    const base = d.id ? `/demo/service-detail.html?id=${encodeURIComponent(d.id)}&lang=${LANG}` : '';
    return `<section class="section" id="services"><div class="wrap">
        <div class="sec-head reveal"><span class="eyebrow">${esc(C('svcEyebrow'))}</span><h2>${esc(C('svcTitle'))}</h2><p>${esc(C('svcSub'))}</p></div>
        <div class="services-grid">
        ${d.services.map((s, i) => `
            <article class="svc reveal" style="transition-delay:${(i % 3) * 80}ms">
                ${safeUrl(s.image) ? `<div class="svc-img">${img(s.image, pick(s, 'title'))}</div>` : ''}
                <div class="svc-body">
                    ${safeUrl(s.image) ? '' : `<div class="svc-num">${String(i + 1).padStart(2, '0')}</div>`}
                    <h3>${esc(pick(s, 'title'))}</h3>
                    ${pick(s, 'description') ? `<p>${esc(pick(s, 'description'))}</p>` : ''}
                    <div class="svc-foot">
                        ${s.price ? `<span class="svc-price">${esc(s.price)}</span>` : '<span></span>'}
                        ${base ? `<a class="svc-more" href="${base}&serviceIndex=${i}">${esc(T.more)} ${icon('arrow_forward')}</a>` : ''}
                    </div>
                </div>
            </article>`).join('')}
        </div>
    </div></section>`;
}

function about(d, name) {
    const text = pick(d, 'aboutText');
    if (!text) return '';
    const hl = pick(COPY, 'highlights');
    const checks = (Array.isArray(hl) && hl.length ? hl : d.services.map(s => pick(s, 'title'))).filter(Boolean).slice(0, 4);
    const visual = safeUrl(d.aboutImage) ? img(d.aboutImage, name) : (safeUrl(d.heroImage) && D.style !== 'immersive' ? '' : '');
    const avg = d._reviews ? (d.reviews.reduce((n, r) => n + (Number(r.rating) || 5), 0) / d.reviews.length).toFixed(1) : '';
    return `<section class="section about" id="about"><div class="wrap">
        ${visual ? `<div class="about-visual reveal"><div class="frame">${visual}</div>${avg ? `<div class="tag">★ ${avg} · ${esc(T.reviewsN(d.reviews.length))}</div>` : ''}</div>` : ''}
        <div class="reveal" ${visual ? '' : 'style="grid-column:1/-1; max-width:760px;"'}>
            <span class="eyebrow">${esc(C('aboutEyebrow'))}</span>
            <h2>${esc(C('aboutTitle', name))}</h2>
            <div class="about-text">${paragraphs(text)}</div>
            ${checks.length > 1 ? `<ul class="checks">${checks.map(c => `<li>${icon('check_circle')}<span>${esc(c)}</span></li>`).join('')}</ul>` : '<div style="height:28px"></div>'}
            <a href="#contact" class="btn btn-dark">${esc(pick(d, 'heroCta') || T.request)} ${icon('arrow_forward')}</a>
        </div>
    </div></section>`;
}

function gallery(d) {
    if (!d._gallery) return '';
    return `<section class="section" id="gallery"><div class="wrap">
        <div class="sec-head center reveal"><span class="eyebrow">${esc(C('galEyebrow'))}</span><h2>${esc(C('galTitle'))}</h2></div>
        <div class="gallery-grid">${d.gallery.map((u, i) => `<button type="button" class="g-item reveal" data-full="${esc(u)}" style="border:0;padding:0;transition-delay:${(i % 4) * 60}ms" aria-label="Image ${i + 1}">${img(u, `${d.clinicName} ${i + 1}`)}</button>`).join('')}</div>
    </div></section>`;
}

function reviews(d) {
    if (!d._reviews) return '';
    return `<section class="section reviews" id="reviews"><div class="wrap">
        <div class="sec-head center reveal"><span class="eyebrow">${esc(C('revEyebrow'))}</span><h2>${esc(C('revTitle'))}</h2></div>
        <div class="reviews-grid">${d.reviews.map((r, i) => {
            const n = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5)));
            const role = pick(r, 'role');
            return `<figure class="review reveal" style="margin:0; transition-delay:${(i % 3) * 80}ms">
                <div class="stars" aria-label="${n}/5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</div>
                <blockquote>${esc(pick(r, 'quote'))}</blockquote>
                <figcaption class="who"><div class="av">${esc((r.author || '?').charAt(0).toUpperCase())}</div><div><b>${esc(r.author)}</b>${role ? `<small>${esc(role)}</small>` : ''}</div></figcaption>
            </figure>`;
        }).join('')}</div>
    </div></section>`;
}

function ctaBand(d) {
    return `<section class="cta-band"><div class="wrap"><div class="inner reveal">
        <div><h2>${esc(C('ctaTitle'))}</h2><p>${esc(C('ctaText'))}</p></div>
        <div class="acts">
            <a href="#contact" class="btn btn-primary">${esc(pick(d, 'heroCta') || T.request)} ${icon('arrow_forward')}</a>
            ${d.phone ? `<a href="tel:${esc(telOf(d.phone))}" class="btn btn-ghost">${icon('call')} ${esc(d.phone)}</a>` : ''}
        </div>
    </div></div></section>`;
}

function contact(d) {
    const items = [
        d.phone && `<li><a href="tel:${esc(telOf(d.phone))}"><span class="ic">${icon('call')}</span><span><small>${esc(T.phone)}</small><b>${esc(d.phone)}</b></span></a></li>`,
        d.email && `<li><a href="mailto:${esc(d.email)}"><span class="ic">${icon('mail')}</span><span><small>${esc(T.email)}</small><b>${esc(d.email)}</b></span></a></li>`,
        d.address && `<li><a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}" target="_blank" rel="noopener"><span class="ic">${icon('place')}</span><span><small>${esc(T.address)} · ${esc(T.directions)}</small><b>${esc(d.address)}</b></span></a></li>`
    ].filter(Boolean).join('');
    const map = d.address ? `<div class="map"><iframe loading="lazy" title="Map" src="https://maps.google.com/maps?hl=${LANG}&q=${encodeURIComponent(d.address)}&z=14&output=embed"></iframe></div>` : '';
    const options = d.services.map(s => `<option value="${esc(s.title || pick(s, 'title'))}">${esc(pick(s, 'title'))}</option>`).join('');
    return `<section class="section contact" id="contact"><div class="wrap">
        <div class="reveal">
            <span class="eyebrow">${esc(C('ctEyebrow'))}</span>
            <div class="sec-head" style="margin-bottom:0;"><h2>${esc(C('ctTitle'))}</h2><p>${esc(C('ctSub'))}</p></div>
            ${items ? `<ul class="info-list">${items}</ul>` : ''}
            ${map}
        </div>
        <div class="form-card reveal" id="form-card">
            <h3>${esc(C('formTitle'))}</h3><p>${esc(C('formSub'))}</p>
            <form id="lead-form" class="form-grid" novalidate>
                <div class="field"><label for="f-fn">${esc(T.fname)}</label><input id="f-fn" name="firstName" required autocomplete="given-name"></div>
                <div class="field"><label for="f-ln">${esc(T.lname)}</label><input id="f-ln" name="lastName" required autocomplete="family-name"></div>
                <div class="field"><label for="f-ph">${esc(T.fphone)}</label><input id="f-ph" name="phone" type="tel" required autocomplete="tel"></div>
                <div class="field"><label for="f-em">${esc(T.femail)}</label><input id="f-em" name="email" type="email" required autocomplete="email"></div>
                ${options ? `<div class="field full"><label for="f-sv">${esc(T.fservice)}</label><select id="f-sv" name="service"><option value="">${esc(T.fchoose)}</option>${options}<option value="Other">${esc(T.fother)}</option></select></div>` : ''}
                <div class="field full"><label for="f-msg">${esc(T.fmsg)}</label><textarea id="f-msg" name="message" rows="4" placeholder="${esc(T.fmsgPh)}"></textarea></div>
                <div class="field full"><button class="btn btn-primary" type="submit">${esc(T.send)} ${icon('send')}</button><p class="form-note">${icon('lock')} ${esc(T.note)}</p></div>
            </form>
        </div>
    </div></section>`;
}

function footer(d, name) {
    const year = new Date().getFullYear();
    return `<footer class="footer"><div class="wrap">
        <div class="top">
            <div>
                ${safeUrl(d.logoUrl) ? `<span class="logo-chip"><img src="${esc(d.logoUrl)}" alt="${esc(name)}" onerror="this.parentNode.remove()"></span>` : `<div class="fname">${esc(name)}</div>`}
                ${pick(d, 'heroSubhead') ? `<p class="desc">${esc(pick(d, 'heroSubhead'))}</p>` : ''}
            </div>
            <div><h4>${esc(T.menu)}</h4><ul>
                <li><a href="#services">${esc(T.services)}</a></li>
                ${d._about ? `<li><a href="#about">${esc(T.about)}</a></li>` : ''}
                ${d._gallery ? `<li><a href="#gallery">${esc(T.gallery)}</a></li>` : ''}
                ${d._reviews ? `<li><a href="#reviews">${esc(T.reviews)}</a></li>` : ''}
                <li><a href="#contact">${esc(T.contact)}</a></li>
            </ul></div>
            <div><h4>${esc(T.contact)}</h4><ul>
                ${d.phone ? `<li><a href="tel:${esc(telOf(d.phone))}">${esc(d.phone)}</a></li>` : ''}
                ${d.email ? `<li><a href="mailto:${esc(d.email)}">${esc(d.email)}</a></li>` : ''}
                ${d.address ? `<li><span style="opacity:.85">${esc(d.address)}</span></li>` : ''}
            </ul></div>
        </div>
        <div class="bottom"><span>© ${year} ${esc(name)}. ${esc(T.rights)}</span><a href="https://solutionsquasar.ca" target="_blank" rel="noopener">${esc(T.credit)}</a></div>
    </div></footer>
    <div class="mbar">
        <a href="${d.phone ? `tel:${esc(telOf(d.phone))}` : '#contact'}" class="btn btn-dark" data-call>${icon('call')} ${esc(T.call)}</a>
        <a href="#contact" class="btn btn-primary" data-chat>${icon('chat')} ${esc(T.write)}</a>
    </div>`;
}

// ---------- behaviour ----------
// Live AI agent (chat bubble), mounted once per page
let AGENT = null, VOICE = null;

function wire(d) {
    document.querySelectorAll('[data-chat]').forEach(b => b.addEventListener('click', (e) => { if (AGENT) { e.preventDefault(); AGENT.open(); } }));
    // "Call" buttons reach the AI receptionist (the real number stays in the contact section and footer)
    document.querySelectorAll('[data-call]').forEach(b => b.addEventListener('click', (e) => { if (VOICE) { e.preventDefault(); VOICE.open(); } }));
    onScroll();

    const drawer = document.getElementById('drawer');
    const toggle = (open) => { drawer.classList.toggle('open', open); drawer.setAttribute('aria-hidden', String(!open)); document.body.style.overflow = open ? 'hidden' : ''; };
    document.getElementById('burger').onclick = () => toggle(true);
    document.getElementById('drawer-x').onclick = () => toggle(false);
    drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', () => toggle(false)));

    document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
        const u = new URL(location.href); u.searchParams.set('lang', b.dataset.lang); location.href = u.toString();
    }));

    const lb = document.getElementById('lightbox');
    document.querySelectorAll('.g-item').forEach(g => g.addEventListener('click', () => { lb.querySelector('img').src = g.dataset.full; lb.hidden = false; }));
    lb.onclick = () => { lb.hidden = true; };
    closeDrawer = () => toggle(false);

    document.querySelectorAll('[data-design]').forEach(b => b.addEventListener('click', () => switchDesign(Number(b.dataset.design))));

    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12, rootMargin: '0px 0px -40px 0px' }) : null;
    document.querySelectorAll('.reveal').forEach(el => (io ? io.observe(el) : el.classList.add('in')));

    setupForm(d);
}

let lastY = 0;
const onScroll = () => {
    document.getElementById('hdr')?.classList.toggle('solid', scrollY > 30 || !document.body.classList.contains('hero-full'));
    // Mobile: the design switcher hides while scrolling down, comes back when scrolling up
    const sw = document.querySelector('.dswitch');
    if (sw) sw.classList.toggle('away', scrollY > 200 && scrollY > lastY + 2);
    if (Math.abs(scrollY - lastY) > 2) lastY = scrollY;
};
let closeDrawer = () => { };
addEventListener('scroll', onScroll, { passive: true });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { document.getElementById('lightbox').hidden = true; closeDrawer(); } });

const erpUrl = (d, design = 0) => { const u = new URL(d.slug ? `/d/${d.slug}/erp` : '/demo/erp.html', location.origin); if (!d.slug) u.searchParams.set('id', d.id); u.searchParams.set('lang', LANG); if (design) u.searchParams.set('design', String(design + 1)); return u.pathname + u.search; };

function switcher(designs, current, d) {
    return `<div class="dswitch" role="group" aria-label="${esc(T.pickDesign)}">
        <span class="lbl">${esc(T.pickDesign)}</span>
        ${designs.map((x, i) => `<button type="button" data-design="${i}" class="${i === current ? 'on' : ''}" aria-pressed="${i === current}">Design ${i + 1}${i === 0 ? ` <em>★ ${esc(T.recommended)}</em>` : ''}</button>`).join('')}
        <a class="erp-link" href="${erpUrl(d, current)}">${icon('dashboard')} ERP</a>
    </div>`;
}

function setupForm(d) {
    const form = document.getElementById('lead-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const bad = [...form.querySelectorAll('[required]')].find(i => !i.value.trim() || (i.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.value)));
        if (bad) { bad.focus(); bad.style.borderColor = '#ef4444'; return; }
        const btn = form.querySelector('[type=submit]');
        btn.disabled = true; btn.textContent = T.sending;
        const f = Object.fromEntries(new FormData(form));
        const lead = { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), phone: f.phone.trim(), service: f.service || '', message: (f.message || '').trim(), lang: LANG, status: 'NEW', createdAt: serverTimestamp() };
        try {
            await addDoc(collection(db, 'demos', d.id, 'mockup_appointments'), lead);
            sendMockupEmail(lead, d);
            const erp = erpUrl(d, (Number(new URLSearchParams(location.search).get('design')) || 1) - 1);
            document.getElementById('form-card').innerHTML = `<div class="success">
                <div class="ok">${icon('check')}</div>
                <h3>${esc(T.okTitle)}</h3><p>${esc(T.okText)}</p>
                <div class="erp-box"><p>${esc(T.erpPrompt)}</p><a class="btn btn-dark" href="${erp}" target="_blank">${icon('dashboard')} ${esc(T.erpBtn)}</a></div>
            </div>`;
        } catch (err) {
            console.error('Demo request failed:', err);
            btn.disabled = false; btn.innerHTML = `${esc(T.send)} ${icon('send')}`;
            alert(T.error);
        }
    });
}

async function sendMockupEmail(lead, d) {
    const name = d.clinicName || '';
    const color = /^#[0-9a-f]{6}$/i.test(d.primaryColor || '') ? d.primaryColor : '#B5A18C';
    const service = lead.service && lead.service !== 'Other' ? esc(lead.service) : '';
    const back = `${location.origin}${location.pathname}${location.search}`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f6f6f6;padding:20px;">
        <div style="background:#fff;border-radius:10px;overflow:hidden;">
            <div style="background:${color};padding:28px 20px;text-align:center;">${safeUrl(d.logoUrl) ? `<img src="${esc(d.logoUrl)}" alt="${esc(name)}" style="max-height:60px;max-width:200px;background:#fff;border-radius:8px;padding:8px;">` : `<h1 style="color:#fff;margin:0;">${esc(name)}</h1>`}</div>
            <div style="padding:36px 30px;color:#555;font-size:16px;line-height:1.6;">
                <h2 style="color:#222;margin-top:0;">${esc(T.okTitle)}</h2>
                <p>${esc(T.hello)} ${esc(lead.firstName)},</p>
                <p>${T.emailBody(service, esc(name))}</p>
                <div style="background:#f5f5f5;border-left:4px solid ${color};padding:14px 16px;margin:22px 0;">
                    <strong>${esc(T.details)}</strong><br>${esc(lead.firstName)} ${esc(lead.lastName)} · ${esc(lead.phone)}${service ? ` · ${service}` : ''}
                </div>
                <p>${esc(T.emailNext)}</p>
                <p style="text-align:center;margin-top:32px;"><a href="${esc(back)}" style="background:${color};color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:bold;">${esc(T.back)}</a></p>
            </div>
            <div style="background:#eee;padding:16px;text-align:center;font-size:12px;color:#888;">© ${new Date().getFullYear()} ${esc(name)}${d.address ? ` · ${esc(d.address)}` : ''}</div>
        </div></div>`;
    try {
        await fetch('/api/emails/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: lead.email, subject: T.emailSubject(name), html }) });
    } catch (e) { console.warn('Mockup email failed:', e); }
}

// ---------- load ----------
function notFound() {
    document.getElementById('app').innerHTML = `<div class="notfound"><div><h1>${esc(T.notFound)}</h1><p>${esc(T.notFoundText)}</p></div></div>`;
    hideLoader();
}
function hideLoader() {
    const l = document.getElementById('demo-loader');
    if (!l) return;
    l.style.opacity = '0'; setTimeout(() => l.remove(), 500);
}

// A browser may still hold the previous page (old HTML + this new script): rebuild the shell
function ensureShell() {
    if (document.getElementById('app')) return;
    document.querySelectorAll('link[rel=stylesheet][href*="/demo/style.css"]').forEach(l => l.remove());
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/demo/site.css?v=1"><link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet"><link href="https://fonts.googleapis.com/icon?family=Material+Icons+Round" rel="stylesheet">');
    if (!document.querySelector('meta[name=description]')) document.head.insertAdjacentHTML('beforeend', '<meta name="description" content="">');
    if (!document.getElementById('demo-favicon')) document.head.insertAdjacentHTML('beforeend', '<link rel="icon" id="demo-favicon" href="/demo/assets/images/logo.png">');
    document.body.innerHTML = '<div id="app"></div><div id="demo-loader"><div class="loader-ring"></div></div><div id="lightbox" hidden><button class="lb-close" aria-label="Fermer"><span class="material-icons-round">close</span></button><img alt=""></div>';
}

async function load() {
    ensureShell();
    let id = params.get('id');
    const slug = (location.pathname.match(/^\/d\/([a-z0-9-]+)/i) || [])[1];
    try {
        if (!id && slug) {
            const snap = await getDocs(query(collection(db, 'demos'), where('slug', '==', slug.toLowerCase()), limit(1)));
            if (!snap.empty) id = snap.docs[0].id;
        }
        if (!id) return notFound();
        const snap = await getDoc(doc(db, 'demos', id));
        if (!snap.exists()) return notFound();
        render({ ...snap.data(), id: snap.id });
    } catch (e) {
        console.error('Demo load failed:', e);
        notFound();
    }
}

let RAW = null;
function switchDesign(i) {
    if (!RAW) return;
    const u = new URL(location.href);
    if (i) u.searchParams.set('design', String(i + 1)); else u.searchParams.delete('design');
    history.replaceState(null, '', u.toString());
    const y = scrollY;
    const app = document.getElementById('app');
    app.style.transition = 'opacity .18s ease'; app.style.opacity = '0';
    setTimeout(() => {
        render(RAW, i);
        scrollTo({ top: y, behavior: 'instant' });
        document.querySelectorAll('.reveal').forEach(el => { const r = el.getBoundingClientRect(); if (r.top < innerHeight) el.classList.add('in'); });
        app.style.opacity = '1';
    }, 180);
}

function setLanguage(raw) {
    LANG = URL_LANG || demoLang(raw);
    T = TT[LANG];
    document.documentElement.lang = LANG;
}

function render(raw, designIndex = (Number(params.get('design')) || 1) - 1) {
    RAW = raw;
    setLanguage(raw);
    COPY = raw.copy || {};
    const designs = designsOf(raw);
    const di = Math.max(0, Math.min(designs.length - 1, designIndex));
    D = designs[di];
    document.body.classList.toggle('hero-full', D.style === 'immersive');
    const d = { ...raw, services: (raw.services || []).filter(s => s && (s.title || s.title_fr)), reviews: (raw.reviews || []).filter(r => r && r.quote && r.author), gallery: (raw.gallery || []).filter(safeUrl) };
    d._reviews = d.reviews.length > 0;
    d._gallery = d.gallery.length > 0;
    d._about = !!pick(d, 'aboutText');
    const name = d.clinicName || 'Demo';

    applyBrand(D);
    document.title = `${name}${pick(d, 'heroHeadline') ? ` — ${pick(d, 'heroHeadline')}` : ''}`;
    document.querySelector('meta[name=description]').content = pick(d, 'heroSubhead');
    if (safeUrl(d.logoUrl)) document.getElementById('demo-favicon').href = d.logoUrl;

    document.getElementById('app').innerHTML =
        header(d, name) + '<main>' + hero(d, name) + ticker(d) + services(d) + about(d, name) + gallery(d) + reviews(d) + ctaBand(d) + contact(d) + '</main>' + footer(d, name) + switcher(designs, di, d);
    if (!AGENT) {
        VOICE = mountVoice({ demo: raw, lang: LANG, fab: false, audience: 'customer' });
        AGENT = mountAgent({ demo: raw, lang: LANG, launcher: true, audience: 'customer', onCall: () => VOICE.open() });
    }
    wire(d);
    hideLoader();
}

load();
