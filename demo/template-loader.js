// Demo website template — renders a `demos` record (ERP › Démos Web)
// URLs: /d/<slug>  or  /demo/?id=<id>   (+ ?lang=fr|en)
import { db } from '../erp/js/firebase-config.js';
import { mountAgent } from '/demo/agent-chat.js?v=5';
import { mountVoice } from '/demo/voice-call.js?v=8';
import { loadOfferPrice } from '/demo/offer-price.js?v=1';
import { mountQuasarCta } from '/demo/quasar-cta.js?v=5';
import { doc, getDoc, collection, addDoc, serverTimestamp, query, where, limit, getDocs, onSnapshot, writeBatch, documentId } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const params = new URLSearchParams(location.search);
// Exported site (ERP › Exporter): the client's own website. Data from /site.json, one design, no demo tools
// (no design switcher, no Quasar invitation, no demo AI agent, no visit tracking); the form opens an email.
const EXPORT = window.QUASAR_SITE || null;
// Preview inside the ERP editor (iframe): the draft demo comes from the editor (same origin), no tracking or widgets
const PREVIEW = !EXPORT && params.get('preview') === '1' && window.parent !== window;
// full=1: every part the prospect sees (design switcher, price, chat), but nothing leaves the page
const PREVIEW_FULL = PREVIEW && params.get('full') === '1';
let PREVIEW_DESIGN = 0;
let PREVIEW_LANG = null;
// Language: ?lang=…, else the business's language (English unless clearly francophone)
// LANG is the side shown: 'en', or 'fr' = the second language (the *_fr fields): French, or
// Spanish / Korean when demo.lang2 is 'es' / 'ko'. ES = the second language is not French
// (US-style demo: the Quasar side stays in English).
let L2 = 'fr';
let ES = false;
const URL_LANG = { fr: 'fr', es: 'fr', ko: 'fr', en: 'en' }[params.get('lang')] || null;
const ui = () => (LANG === 'fr' ? L2 : LANG);
const langParam = (l = URL_LANG) => (l === 'fr' ? L2 : l);
let LANG = URL_LANG || 'en';
const demoLang = (d) => (d.lang === 'fr' || d.lang === 'en' ? d.lang : (d.erp?.lang === 'fr' || /(QC|Québec|Quebec)/i.test(d.address || '') ? 'fr' : 'en'));

const TT = {
    ko: {
        home: '홈', services: '서비스', about: '소개', gallery: '갤러리', reviews: '후기', contact: '문의',
        call: '전화하기', write: '문의하기', seeServices: '서비스 보기', request: '상담 신청', menu: '메뉴',
        svcEyebrow: '서비스', svcTitle: '저희가 도와드리는 일', svcSub: '첫 통화부터 마지막 결과까지 세심하게 함께합니다.', more: '자세히 보기',
        aboutEyebrow: '소개', aboutTitle: (n) => `${n}을(를) 선택해야 하는 이유`,
        galEyebrow: '갤러리', galTitle: '사진으로 보기',
        team: '팀', teamEyebrow: '우리 팀', teamTitle: '함께하는 사람들',
        revEyebrow: '고객 후기', revTitle: '고객님들의 이야기', reviewsN: (n) => `후기 ${n}개`, simReview: '예시 후기',
        ctaTitle: '시작할 준비가 되셨나요?', ctaText: '메시지나 전화로 문의해 주세요. 빠르게 답변드리겠습니다.',
        ctEyebrow: '문의', ctTitle: '프로젝트에 대해 이야기해요', ctSub: '질문, 견적, 예약 등 무엇이든 도와드리겠습니다.',
        phone: '전화', email: '이메일', address: '주소', directions: '길찾기',
        formTitle: '문의 보내기', formSub: '빠른 답변, 부담 없이 문의하세요.',
        fname: '이름', lname: '성', fphone: '전화번호', femail: '이메일', fservice: '서비스', fchoose: '서비스를 선택하세요…', fother: '기타 / 잘 모르겠음', fmsg: '메시지', fmsgPh: '필요하신 내용을 간단히 적어 주세요',
        send: '문의 보내기', sending: '보내는 중…', note: '고객님의 정보는 안전하게 보호됩니다.',
        okTitle: '문의가 접수되었습니다!', okText: '감사합니다. 곧 연락드리겠습니다.', erpPrompt: '이 문의가 어디로 전달되는지 보시겠어요?', erpBtn: '업체 관리 화면에서 보기',
        error: '오류가 발생했습니다. 다시 시도해 주세요.',
        spIncluded: '포함 내용', spSteps: '진행 방식', spFaq: '자주 묻는 질문', spOthers: '다른 서비스',
        rights: 'All rights reserved.', ftMap: '사이트맵', ftServices: '서비스', ftContact: '문의', ftHours: '영업시간', ftFollow: '팔로우', ftTop: '맨 위로', ftQuestion: '궁금한 점이 있으신가요? 편하게 문의하세요.', ftWrite: '문의하기', credit: 'Solutions Quasar가 디자인한 데모 사이트',
        pickDesign: '디자인 선택', yourSoftware: '내 소프트웨어', recommended: '추천', notFound: '데모를 찾을 수 없습니다', notFoundText: '링크가 만료되었거나 존재하지 않습니다.',
        emailSubject: (n) => `문의 접수 – ${n}`, hello: '안녕하세요', emailBody: (s, n) => `${n}에서 고객님의 문의${s ? `(<strong>${s}</strong>)` : ''}를 접수했습니다.`, emailNext: '담당자가 곧 연락드리겠습니다.', details: '상세 내용', back: '사이트로 돌아가기'
    },
    es: {
        home: 'Inicio', services: 'Servicios', about: 'Nosotros', gallery: 'Galería', reviews: 'Reseñas', contact: 'Contacto',
        call: 'Llamar', write: 'Escribir', seeServices: 'Ver nuestros servicios', request: 'Solicitar información', menu: 'Menú',
        svcEyebrow: 'Nuestros servicios', svcTitle: 'Lo que hacemos por usted', svcSub: 'Un servicio atento, desde la primera llamada hasta el resultado final.', more: 'Más información',
        aboutEyebrow: 'Nosotros', aboutTitle: (n) => `Por qué elegir ${n}`,
        galEyebrow: 'Galería', galTitle: 'En imágenes',
        team: 'Equipo', teamEyebrow: 'Nuestro equipo', teamTitle: 'Las personas detrás de su servicio',
        revEyebrow: 'Testimonios', revTitle: 'Lo que dicen nuestros clientes', reviewsN: (n) => `${n} reseña${n > 1 ? 's' : ''}`, simReview: 'Reseña simulada',
        ctaTitle: '¿Listo para empezar?', ctaText: 'Escríbanos o llámenos: le respondemos rápidamente.',
        ctEyebrow: 'Contacto', ctTitle: 'Hablemos de su proyecto', ctSub: '¿Una pregunta, un presupuesto, una cita? Estamos aquí.',
        phone: 'Teléfono', email: 'Correo electrónico', address: 'Dirección', directions: 'Cómo llegar',
        formTitle: 'Envíenos su solicitud', formSub: 'Respuesta rápida, sin compromiso.',
        fname: 'Nombre', lname: 'Apellido', fphone: 'Teléfono', femail: 'Correo electrónico', fservice: 'Servicio', fchoose: 'Elija un servicio…', fother: 'Otro / no estoy seguro', fmsg: 'Mensaje', fmsgPh: 'Describa brevemente lo que necesita',
        send: 'Enviar solicitud', sending: 'Enviando…', note: 'Su información es confidencial.',
        okTitle: '¡Solicitud enviada!', okText: 'Gracias, le responderemos muy pronto.', erpPrompt: '¿Quiere ver a dónde llega esta solicitud?', erpBtn: 'Verla en el panel del negocio',
        error: 'Ocurrió un error. Inténtelo de nuevo.',
        spIncluded: 'Lo que incluye', spSteps: 'Cómo funciona', spFaq: 'Preguntas frecuentes', spOthers: 'Otros servicios',
        rights: 'Todos los derechos reservados.', ftMap: 'Mapa del sitio', ftServices: 'Servicios', ftContact: 'Contacto', ftHours: 'Horario', ftFollow: 'Síganos', ftTop: 'Volver arriba', ftQuestion: '¿Una pregunta? Hablemos.', ftWrite: 'Escríbanos', credit: 'Sitio de demostración diseñado por Solutions Quasar',
        pickDesign: 'Elija su diseño', yourSoftware: 'Su software', recommended: 'Recomendado', notFound: 'Demo no encontrada', notFoundText: 'Este enlace ha caducado o no existe.',
        emailSubject: (n) => `Su solicitud – ${n}`, hello: 'Hola', emailBody: (s, n) => `Hemos recibido su solicitud${s ? ` para <strong>${s}</strong>` : ''} en ${n}.`, emailNext: 'Nuestro equipo se comunicará con usted en breve.', details: 'Detalles', back: 'Volver al sitio'
    },
    fr: {
        home: 'Accueil', spIncluded: 'Ce qui est compris', spSteps: 'Comment ça se passe', spFaq: 'Questions fréquentes', spOthers: 'Autres services',
        services: 'Services', about: 'À propos', gallery: 'Galerie', reviews: 'Avis', contact: 'Contact',
        call: 'Appeler', write: 'Écrire', seeServices: 'Voir nos services', request: 'Faire une demande', menu: 'Menu',
        svcEyebrow: 'Nos services', svcTitle: 'Ce que nous faisons pour vous', svcSub: 'Un service attentionné, du premier appel jusqu\'au résultat.', more: 'En savoir plus',
        aboutEyebrow: 'À propos', aboutTitle: (n) => `Pourquoi choisir ${n}`,
        galEyebrow: 'Galerie', galTitle: 'En images',
        team: 'Équipe', teamEyebrow: 'Notre équipe', teamTitle: 'Les personnes derrière votre service',
        revEyebrow: 'Témoignages', revTitle: 'Ce que disent nos clients', reviewsN: (n) => `${n} avis`, simReview: 'Avis simulé',
        ctaTitle: 'Prêt à passer à l\'action ?', ctaText: 'Écrivez-nous ou appelez-nous : nous vous répondons rapidement.',
        ctEyebrow: 'Contact', ctTitle: 'Parlons de votre projet', ctSub: 'Une question, une soumission, un rendez-vous ? Nous sommes là.',
        phone: 'Téléphone', email: 'Courriel', address: 'Adresse', directions: 'Itinéraire',
        formTitle: 'Envoyez-nous une demande', formSub: 'Réponse rapide, sans engagement.',
        fname: 'Prénom', lname: 'Nom', fphone: 'Téléphone', femail: 'Courriel', fservice: 'Service', fchoose: 'Choisir un service…', fother: 'Autre / je ne sais pas', fmsg: 'Message', fmsgPh: 'Décrivez brièvement votre besoin',
        send: 'Envoyer la demande', sending: 'Envoi…', note: 'Vos informations restent confidentielles.',
        okTitle: 'Demande envoyée !', okText: 'Merci, nous vous répondons très bientôt.', erpPrompt: 'Curieux de voir où arrive cette demande ?', erpBtn: 'La voir dans le tableau de bord',
        error: 'Une erreur est survenue. Veuillez réessayer.',
        rights: 'Tous droits réservés.', ftMap: 'Plan du site', ftServices: 'Services', ftContact: 'Nous joindre', ftHours: 'Heures d’ouverture', ftFollow: 'Suivez-nous', ftTop: 'Haut de page', ftQuestion: 'Une question ? Parlons-en.', ftWrite: 'Écrivez-nous', credit: 'Site de démonstration conçu par Solutions Quasar',
        pickDesign: 'Choisissez votre design', yourSoftware: 'Votre logiciel', recommended: 'Recommandé', notFound: 'Démo introuvable', notFoundText: 'Ce lien de démo a expiré ou n\'existe pas.',
        emailSubject: (n) => `Confirmation de votre demande – ${n}`, hello: 'Bonjour', emailBody: (s, n) => `Nous avons bien reçu votre demande${s ? ` pour <strong>${s}</strong>` : ''} chez ${n}.`, emailNext: 'Notre équipe vous contactera sous peu.', details: 'Détails', back: 'Retour au site'
    },
    en: {
        home: 'Home', spIncluded: 'What\'s included', spSteps: 'How it works', spFaq: 'Frequently asked questions', spOthers: 'Other services',
        services: 'Services', about: 'About', gallery: 'Gallery', reviews: 'Reviews', contact: 'Contact',
        call: 'Call', write: 'Message', seeServices: 'See our services', request: 'Make a request', menu: 'Menu',
        svcEyebrow: 'Our services', svcTitle: 'What we do for you', svcSub: 'Attentive service, from the first call to the final result.', more: 'Learn more',
        aboutEyebrow: 'About us', aboutTitle: (n) => `Why choose ${n}`,
        galEyebrow: 'Gallery', galTitle: 'In pictures',
        team: 'Team', teamEyebrow: 'Our team', teamTitle: 'The people behind your service',
        revEyebrow: 'Testimonials', revTitle: 'What our clients say', reviewsN: (n) => `${n} review${n > 1 ? 's' : ''}`, simReview: 'Simulated review',
        ctaTitle: 'Ready to get started?', ctaText: 'Message or call us — we get back to you quickly.',
        ctEyebrow: 'Contact', ctTitle: 'Let\'s talk about your project', ctSub: 'A question, a quote, an appointment? We\'re here.',
        phone: 'Phone', email: 'Email', address: 'Address', directions: 'Get directions',
        formTitle: 'Send us a request', formSub: 'Quick answer, no commitment.',
        fname: 'First name', lname: 'Last name', fphone: 'Phone', femail: 'Email', fservice: 'Service', fchoose: 'Choose a service…', fother: 'Other / not sure', fmsg: 'Message', fmsgPh: 'Briefly describe what you need',
        send: 'Send request', sending: 'Sending…', note: 'Your information stays confidential.',
        okTitle: 'Request sent!', okText: 'Thank you, we\'ll get back to you shortly.', erpPrompt: 'Curious where this request went?', erpBtn: 'See it in the business dashboard',
        error: 'Something went wrong. Please try again.',
        rights: 'All rights reserved.', ftMap: 'Site map', ftServices: 'Services', ftContact: 'Contact us', ftHours: 'Opening hours', ftFollow: 'Follow us', ftTop: 'Back to top', ftQuestion: 'Have a question? Let’s talk.', ftWrite: 'Write to us', credit: 'Demo website designed by Solutions Quasar',
        pickDesign: 'Pick your design', yourSoftware: 'Your software', recommended: 'Recommended', notFound: 'Demo not found', notFoundText: 'This demo link has expired or never existed.',
        emailSubject: (n) => `Your request – ${n}`, hello: 'Hello', emailBody: (s, n) => `We have received your request${s ? ` for <strong>${s}</strong>` : ''} at ${n}.`, emailNext: 'Our team will contact you shortly.', details: 'Details', back: 'Back to the website'
    }
};
let T = TT[LANG];

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = (d, key) => (LANG === 'fr' ? (d[`${key}_fr`] || d[key]) : (d[key] || d[`${key}_fr`])) || '';
const icon = (n) => `<span class="material-icons-round" aria-hidden="true">${n}</span>`;
// Web images, or the exported site's own images (/assets/...)
const PHONE = '(max-width: 680px)'; // the demo's phone breakpoint (site.css)
const safeUrl = (u) => (/^https?:\/\/|^\/assets\/[\w./-]+$/i.test(u || '') ? u : '');
const img = (u, alt = '', attrs = '') => (safeUrl(u) ? `<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy" ${attrs} onerror="this.remove()">` : '');
const vid = (u, poster = '', attrs = '') => (safeUrl(u) ? `<video src="${esc(u)}"${safeUrl(poster) ? ` poster="${esc(poster)}"` : ''} autoplay muted loop playsinline preload="metadata" ${attrs} onerror="this.remove()"></video>` : '');
const telOf = (p) => String(p || '').replace(/[^0-9+]/g, '');
const paragraphs = (t) => String(t || '').split(/\n+/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');

function hexToRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function lum(rgb) { const c = rgb.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); }
function mix(rgb, target, t) { return rgb.map((v, i) => Math.round(v + (target[i] - v) * t)); }
const sat = (rgb) => (Math.max(...rgb) - Math.min(...rgb)) / 255;
const toHex = (rgb) => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');

// Section copy written by the AI for this business (FR/EN), else the generic text
let COPY = {};
const C = (key, ...a) => pick(COPY, key) || (typeof T[key] === 'function' ? T[key](...a) : T[key]);

// Curated, modern type pairings (the AI picks a key; old demos had "serif"/"sans")
const FONTS = {
    geist: { head: "'Geist'", body: "'Geist'", w: 600, ls: '-0.045em', q: 'family=Geist:wght@400;500;600;700' },
    intertight: { head: "'Inter Tight'", body: "'Inter'", w: 600, ls: '-0.04em', q: 'family=Inter+Tight:wght@500;600;700&family=Inter:wght@400;500;600' },
    manrope: { head: "'Manrope'", body: "'Manrope'", w: 700, ls: '-0.04em', q: 'family=Manrope:wght@400;500;600;700;800' },
    instrument: { head: "'Instrument Serif'", body: "'Inter'", w: 400, ls: '-0.01em', scale: 1.14, q: 'family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600' },
    newsreader: { head: "'Newsreader'", body: "'Inter'", w: 500, ls: '-0.025em', scale: 1.05, q: 'family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&family=Inter:wght@400;500;600' },
    bricolage: { head: "'Bricolage Grotesque'", body: "'Inter'", w: 700, ls: '-0.045em', q: 'family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&family=Inter:wght@400;500;600' },
    outfit: { head: "'Outfit'", body: "'Outfit'", w: 600, ls: '-0.035em', q: 'family=Outfit:wght@400;500;600;700' },
    spacegrotesk: { head: "'Space Grotesk'", body: "'Inter'", w: 600, ls: '-0.045em', q: 'family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600' },
    // 2026 display faces (free for commercial use: Google Fonts = OFL, Fontshare = ITF Free Font License); fs = Fontshare families
    fraunces: { head: "'Fraunces'", body: "'Inter'", w: 500, ls: '-0.03em', scale: 1.04, q: 'family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700&family=Inter:wght@400;500;600' },
    gloock: { head: "'Gloock'", body: "'Inter'", w: 400, ls: '-0.02em', scale: 1.02, q: 'family=Gloock&family=Inter:wght@400;500;600' },
    youngserif: { head: "'Young Serif'", body: "'Hanken Grotesk'", w: 400, ls: '-0.03em', scale: .98, q: 'family=Young+Serif&family=Hanken+Grotesk:wght@400;500;600' },
    gambetta: { head: "'Gambetta'", body: "'Satoshi'", w: 500, ls: '-0.03em', scale: 1.06, fs: ['gambetta@400,500,600', 'satoshi@400,500,700'] },
    zodiak: { head: "'Zodiak'", body: "'General Sans'", w: 400, ls: '-0.025em', scale: 1.04, fs: ['zodiak@400,500,700', 'general-sans@400,500,600'] },
    clash: { head: "'Clash Display'", body: "'Satoshi'", w: 600, ls: '-0.03em', scale: .96, fs: ['clash-display@500,600,700', 'satoshi@400,500,700'] },
    cabinet: { head: "'Cabinet Grotesk'", body: "'Satoshi'", w: 800, ls: '-0.035em', fs: ['cabinet-grotesk@500,700,800', 'satoshi@400,500,700'] },
    unbounded: { head: "'Unbounded'", body: "'Inter'", w: 600, ls: '-0.035em', scale: .84, q: 'family=Unbounded:wght@500;600;700&family=Inter:wght@400;500;600' },
    funnel: { head: "'Funnel Display'", body: "'Funnel Sans'", w: 600, ls: '-0.035em', q: 'family=Funnel+Display:wght@500;600;700&family=Funnel+Sans:wght@400;500;600' },
    bodoni: { head: "'Bodoni Moda'", body: "'Inter'", w: 500, ls: '-0.025em', scale: 1.02, q: 'family=Bodoni+Moda:ital,opsz,wght@0,6..96,500;0,6..96,600;1,6..96,500&family=Inter:wght@400;500;600' },
    cormorant: { head: "'Cormorant'", body: "'Inter'", w: 600, ls: '-0.015em', scale: 1.16, q: 'family=Cormorant:ital,wght@0,500;0,600;1,500&family=Inter:wght@400;500;600' },
    dmserif: { head: "'DM Serif Display'", body: "'Plus Jakarta Sans'", w: 400, ls: '-0.02em', scale: 1.02, q: 'family=DM+Serif+Display:ital@0;1&family=Plus+Jakarta+Sans:wght@400;500;600' },
    bigshoulders: { head: "'Big Shoulders Display'", body: "'Inter'", w: 800, ls: '-0.01em', scale: 1.2, q: 'family=Big+Shoulders+Display:wght@700;800&family=Inter:wght@400;500;600' },
    parkinsans: { head: "'Parkinsans'", body: "'Inter'", w: 600, ls: '-0.035em', q: 'family=Parkinsans:wght@500;600;700&family=Inter:wght@400;500;600' },
    syne: { head: "'Syne'", body: "'Instrument Sans'", w: 700, ls: '-0.035em', scale: .94, q: 'family=Syne:wght@600;700&family=Instrument+Sans:wght@400;500;600' },
    boska: { head: "'Boska'", body: "'Switzer'", w: 500, ls: '-0.025em', scale: 1.06, fs: ['boska@400,500,700', 'switzer@400,500,600'] },
    melodrama: { head: "'Melodrama'", body: "'Switzer'", w: 600, ls: '-0.01em', scale: 1.22, fs: ['melodrama@500,600', 'switzer@400,500,600'] },
    tanker: { head: "'Tanker'", body: "'Satoshi'", w: 400, ls: '0em', scale: 1.04, fs: ['tanker@400', 'satoshi@400,500,700'] },
    chillax: { head: "'Chillax'", body: "'Satoshi'", w: 600, ls: '-0.03em', fs: ['chillax@500,600', 'satoshi@400,500,700'] },
    panchang: { head: "'Panchang'", body: "'Satoshi'", w: 700, ls: '-0.02em', scale: .8, fs: ['panchang@600,700', 'satoshi@400,500,700'] },
    sentient: { head: "'Sentient'", body: "'Switzer'", w: 500, ls: '-0.025em', scale: 1.04, fs: ['sentient@400,500', 'switzer@400,500,600'] }
};
const fontKey = (k, style) => (FONTS[k] ? k : k === 'serif' ? 'newsreader' : k === 'sans' ? 'intertight' : style === 'immersive' ? 'geist' : 'intertight');
const loadedFonts = new Set();
function loadFont(key) {
    if (loadedFonts.has(key)) return;
    loadedFonts.add(key);
    const F = FONTS[key];
    // Fontshare mixes families up when several are asked in one request: one stylesheet per family
    const hrefs = F.fs ? F.fs.map(f => `https://api.fontshare.com/v2/css?f[]=${f}&display=swap`) : [`https://fonts.googleapis.com/css2?${F.q}&display=swap`];
    document.head.insertAdjacentHTML('beforeend', hrefs.map(h => `<link rel="stylesheet" href="${h}">`).join(''));
}

// Designs of a demo. Chosen by the team (raw.designs: hero sections of /demo/heroes/catalog.js with their settings,
// in the order shown, #1 recommended) or, by default, two classic ones: #1 = top-level fields, #2 = d.altDesign
let D = {};
let SECTIONS = null;                 // /demo/sections.js (loaded when the demo has custom sections)
const custom = (d) => (SECTIONS && Array.isArray(d.customSections) ? d.customSections.filter(s => SECTIONS.validSection(s) && !s.hidden) : []);
async function loadSections(raw) { if (!SECTIONS && Array.isArray(raw.customSections) && raw.customSections.length) SECTIONS = await import('/demo/sections.js?v=1').catch(() => null); }
const customLinks = (d) => custom(d).map(s => [`#cs-${s.id}`, SECTIONS.navLabel(s, LANG)]).filter(x => x[1]).slice(0, 3);
const slot = (k) => (SECTIONS ? `<div data-cs-slot="${k}" hidden></div>` : "");
let CATALOG = null, HERO = null;     // hero catalogue (loaded when the demo has designs) · the hero module shown
// Industry vertical (demo.vertical, e.g. 'funeral' → /demo/verticals/funeral.js): extra sections pages can show (keys f_…)
let VERT = null;
// Automated booking (ERP › Démos Web › Réservation): /demo/booking.js, loaded only when demo.booking.enabled
let BOOKING = null, BOOK = null, BOOKER = null;
async function loadBooking(raw) {
    if (EXPORT || raw?.booking?.enabled !== true) { BOOK = null; return; }
    if (!BOOKING) BOOKING = await import('/demo/booking.js?v=2').catch(() => null);
    BOOK = BOOKING ? BOOKING.bookingConfig(raw) : null;
}
// Slots already held, from today on
async function takenSlots(id) {
    const from = BOOKING.slotKey(new Date(new Date().setHours(0, 0, 0, 0)));
    const s = await getDocs(query(collection(db, 'demos', id, 'booked_slots'), where(documentId(), '>=', from), limit(300)));
    return new Set(s.docs.map(x => x.id));
}
async function loadVertical(raw) {
    if (raw?.vertical !== 'funeral') { VERT = null; return; }
    if (!VERT) VERT = await import('/demo/verticals/funeral.js?v=2').catch((e) => { console.error('Vertical failed:', e); return null; });
}
// One design only since 2026-11-28: "Classique immersif" (full-width photo, text over its lower part), whatever the
// demo had chosen before (the other heroes were dropped). Its settings (darkening, height, focus) are kept when set.
function designsOf(raw) {
    const c = classicDesigns(raw)[0];
    const one = { ...c, style: 'immersive', headingFont: fontKey(raw.headingFont, 'immersive') };
    const ci = CATALOG && Array.isArray(raw.designs) ? raw.designs.find(x => x && x.hero === 'classic-immersive') : null;
    if (ci) { const H = CATALOG.heroOf('classic-immersive'); Object.assign(one, { hero: 'classic-immersive', params: CATALOG.settings ? CATALOG.settings('classic-immersive', ci.params || {}) : (ci.params || {}), name: LANG === 'fr' ? H.fr : H.en }); }
    return [one];
}
function classicDesigns(raw) {
    const style1 = raw.style || (raw.theme === 'full' ? 'immersive' : 'editorial');
    const d1 = { style: style1, primaryColor: raw.primaryColor, secondaryColor: raw.secondaryColor, bgColor: raw.bgColor, btnRadius: raw.btnRadius, cardRadius: raw.cardRadius, imgRadius: raw.imgRadius, headingFont: raw.headingFont, why: raw.designWhy, why_fr: raw.designWhy_fr };
    const alt = raw.altDesign || {};
    const other = style1 === 'immersive' ? 'editorial' : 'immersive';
    const d2 = { ...d1, why: '', why_fr: '', ...alt, style: alt.style && alt.style !== style1 ? alt.style : other };
    if (!alt.headingFont) d2.headingFont = d1.headingFont === 'instrument' || d1.headingFont === 'newsreader' || d1.headingFont === 'serif' ? 'geist' : 'instrument';
    return [d1, d2].map(x => ({ ...x, headingFont: fontKey(x.headingFont, x.style) }));
}

// Color system: white page, near-black text, ONE action color (the brand color that reads well with white text),
// the other brand color only as decoration, and a very dark brand tint for the closing section.
function applyBrand(d) {
    const r = document.documentElement.style;
    const W = [255, 255, 255];
    const P = hexToRgb(d.primaryColor) || [31, 79, 92];
    const S = hexToRgb(d.secondaryColor) || [20, 24, 28];
    let accent = [P, S].find(c => contrast(c, W) >= 3.2 && sat(c) > .12);
    if (!accent) { accent = P; let i = 0; while (contrast(accent, W) < 4.5 && i++ < 14) accent = mix(accent, [0, 0, 0], .12); }
    const deco = accent === P ? S : P;
    let ink = mix(accent, [0, 0, 0], .2), j = 0;
    while (contrast(ink, W) < 4.6 && j++ < 10) ink = mix(ink, [0, 0, 0], .2);
    let dark = sat(S) > .08 && lum(S) < .2 ? S : accent, k = 0;
    while (lum(dark) > .018 && k++ < 14) dark = mix(dark, [6, 8, 10], .22);
    const text = mix(dark, [0, 0, 0], .35);
    r.setProperty('--accent', toHex(accent));
    r.setProperty('--primary', toHex(accent));   // chat + call widgets
    r.setProperty('--on-primary', contrast(accent, W) >= 3 ? '#ffffff' : '#111111');
    r.setProperty('--on-accent', contrast(accent, W) >= 3 ? '#ffffff' : '#111111');
    r.setProperty('--accent-ink', toHex(ink));
    r.setProperty('--accent-soft', `rgba(${accent.join(',')}, .1)`);
    r.setProperty('--deco', toHex(sat(deco) > .1 ? deco : accent));
    r.setProperty('--dark', toHex(dark));
    r.setProperty('--ink', toHex(text));
    r.setProperty('--muted', toHex(mix(text, W, .4)));
    r.setProperty('--line', `rgba(${text.join(',')}, .09)`);
    r.setProperty('--bg', '#ffffff');
    r.setProperty('--tint', toHex(mix(mix(W, accent, .035), [246, 246, 245], .5)));
    const rad = (v, fb) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Math.max(0, Math.min(40, Number(v))) : fb);
    const btn = rad(d.btnRadius, 999), card = rad(d.cardRadius, 20), image = rad(d.imgRadius, 18);
    // Buttons are always pills (house style since 2026-11-30); btnRadius stays stored but no longer squares them
    void btn;
    r.setProperty('--r-btn', '999px');
    r.setProperty('--r-card', `${Math.max(card, 10)}px`);
    r.setProperty('--r-img', `${Math.max(image, 8)}px`);
    const F = FONTS[d.headingFont] || FONTS.intertight;
    loadFont(d.headingFont);
    // Korean: Latin letters keep the design font, Hangul falls back to Noto Sans KR
    const KO = ui() === 'ko' ? `'Noto Sans KR', ` : '';
    r.setProperty('--font-head', `${F.head}, ${KO}system-ui, sans-serif`);
    r.setProperty('--font-body', `${F.body}, ${KO}system-ui, -apple-system, Segoe UI, sans-serif`);
    r.setProperty('--head-weight', String(F.w));
    r.setProperty('--head-spacing', F.ls);
    r.setProperty('--head-scale', String(F.scale || 1));
    document.querySelector('meta[name=theme-color]')?.remove();
    document.head.insertAdjacentHTML('beforeend', `<meta name="theme-color" content="#ffffff">`);
}

// Each photo appears once on the page (the same portrait in the hero and in 3 services looks cheap)
function dedupeImages(d) {
    const used = new Set();
    const take = (u) => { if (!safeUrl(u) || used.has(u)) return ''; used.add(u); return u; };
    d.heroVideo = safeUrl(d.heroVideo);
    d.heroImage = take(d.heroImage);
    d.heroImageMobile = safeUrl(d.heroImageMobile) && d.heroImageMobile !== d.heroImage ? d.heroImageMobile : '';
    d.services = d.services.map(s => ({ ...s, image: take(s.image) }));
    d.aboutImage = take(d.aboutImage);
    d.gallery = d.gallery.map(take).filter(Boolean);
}

// ---------- sections ----------
const cta = (d) => pick(d, 'heroCta') || T.request;

// Logo settings (ERP › Marque › Logo): background chip, colour, size (computer / phone), version for dark backgrounds,
// name beside it. Applied with classes on <html> and CSS variables (site.css › "Logo").
const LOGO_DEFAULTS = { bg: 'none', shape: 'rounded', pad: 6, color: 'original', h: 64, hm: 48, darkUrl: '', show: 'logo' };
let LOGO = { ...LOGO_DEFAULTS };
function applyLogo(raw) {
    LOGO = { ...LOGO_DEFAULTS, ...(raw.logo || {}) };
    const html = document.documentElement;
    [...html.classList].filter(c => /^lg-/.test(c)).forEach(c => html.classList.remove(c));
    html.classList.add(`lg-bg-${LOGO.bg}`, `lg-col-${LOGO.color}`, `lg-sh-${LOGO.shape}`);
    // White / pale logo (measured by the server or the ERP, see erp/backend/demos/logo-tone.js): dark on light places
    if (['light', 'mixed'].includes(raw.logoTone?.tone) && raw.logoTone.url === raw.logoUrl) html.classList.add(`lg-tone-${raw.logoTone.tone}`);
    const n = (v, a, b, d) => Math.max(a, Math.min(b, Number(v) || d));
    html.style.setProperty('--logo-h', `${n(LOGO.h, 20, 160, 64)}px`);
    html.style.setProperty('--logo-hm', `${n(LOGO.hm, 18, 110, 48)}px`);
    html.style.setProperty('--logo-pad', `${n(LOGO.pad, 0, 24, 6)}px`);
}
function logoHtml(d, name, extra = '') {
    const ok = safeUrl(d.logoUrl) && LOGO.show !== 'name';
    const fallback = esc(JSON.stringify(name));
    if (!ok) return `<span>${esc(name)}</span>`;
    const alt = safeUrl(LOGO.darkUrl);
    const opaque = /\.jpe?g(\?|$)/i.test(d.logoUrl) ? 'lg-opaque' : '';
    // Mobile logo (ERP › Marque › Logo mobile): the browser swaps it in below the phone breakpoint (site.css › "Logo mobile")
    const mob = safeUrl(d.logoMobileUrl) && d.logoMobileUrl !== d.logoUrl ? d.logoMobileUrl : '';
    const main = `<img class="lg-main" src="${esc(d.logoUrl)}" alt="${esc(name)}" onerror="this.closest('.lg').replaceWith(Object.assign(document.createElement('span'),{textContent:${fallback}}))">`;
    return `<span class="lg ${alt ? 'lg-has-alt' : ''} ${mob ? 'lg-has-m' : ''} ${opaque} ${extra}">${mob ? `<picture class="lg-pic"><source media="(max-width: 680px)" srcset="${esc(mob)}">${main}</picture>` : main}${alt ? `<img class="lg-alt" src="${esc(alt)}" alt="">` : ''}</span>${LOGO.show === 'logo-name' && !extra ? `<span class="lg-name">${esc(name)}</span>` : ''}`;
}

const NAV_DEFAULTS = {
    align: 'center', fullWidth: false, height: 88, offsetY: 0,
    fontSize: 15, weight: 500, font: 'body', uppercase: false, gap: 30,
    bg: 'transparent', bgColor: '#0F1416', bgOpacity: 75,
    colorMode: 'auto', textColor: '#FFFFFF', showLang: true, showCta: true, showPhone: true
};
let NAV = { ...NAV_DEFAULTS };
function applyNav(raw) {
    NAV = { ...NAV_DEFAULTS, ...(raw.nav || {}) };
    const html = document.documentElement;
    [...html.classList].filter(c => /^nv-/.test(c)).forEach(c => html.classList.remove(c));
    const align = ['right', 'center', 'left'].includes(NAV.align) ? NAV.align : 'center';
    const bg = ['transparent', 'pill-glass', 'pill-dark', 'pill-white', 'bar-glass', 'bar-dark', 'bar-white', 'bar-custom'].includes(NAV.bg) ? NAV.bg : 'transparent';
    const col = ['auto', 'white', 'dark', 'brand', 'custom'].includes(NAV.colorMode) ? NAV.colorMode : 'auto';
    html.classList.add(`nv-align-${align}`, `nv-bg-${bg}`, `nv-col-${col}`);
    if (NAV.fullWidth) html.classList.add('nv-full');
    const n = (v, a, b, d) => Math.max(a, Math.min(b, Number(v) || d));
    html.style.setProperty('--header-h', `${n(NAV.height, 52, 108, 88)}px`);
    html.style.setProperty('--nav-offset-y', `${Math.max(0, Math.min(24, Number(NAV.offsetY) || 0))}px`);
    html.style.setProperty('--nav-fs', `${n(NAV.fontSize, 12, 22, 15)}px`);
    html.style.setProperty('--nav-fw', String([400, 500, 600, 700].includes(Number(NAV.weight)) ? Number(NAV.weight) : 500));
    html.style.setProperty('--nav-gap', `${n(NAV.gap, 12, 56, 30)}px`);
    html.style.setProperty('--nav-font', NAV.font === 'head' ? 'var(--font-head)' : 'var(--font-body)');
    html.style.setProperty('--nav-tt', NAV.uppercase ? 'uppercase' : 'none');
    html.style.setProperty('--nav-ls', NAV.uppercase ? '0.06em' : 'normal');
    const rgb = hexToRgb(NAV.bgColor) || [15, 20, 22];
    const op = Math.max(0.1, Math.min(1, (Number(NAV.bgOpacity) || 75) / 100));
    html.style.setProperty('--nav-custom-bg', `rgba(${rgb.join(',')}, ${op})`);
    const customTxt = /^#[0-9a-f]{6}$/i.test(NAV.textColor || '') ? NAV.textColor : '#ffffff';
    html.style.setProperty('--nav-custom-color', customTxt);
}

/**
 * Mobile bottom bar (Appeler / Écrire / ☰), ERP › Marque › "Barre du bas (mobile)". Stored on the demo: mbar = { … }.
 * style: light (page colour, frosted) | white | dark | brand | glass-light | glass-dark | custom
 * shape: edge (stuck to the bottom) | float (floating with a margin); radius 0-40 (40 = pill); opacity / blur;
 * border; shadow: none | soft | strong.
 */
// style none = no bar at all, only the buttons (each carries its own dark glass). Default since 2026-12-18
const MBAR_DEFAULTS = { style: 'none', color: '#0F1416', opacity: 55, blur: 24, shape: 'float', radius: 40, border: true, shadow: 'soft', layout: 'smart' };   // smart: default since 2026-12-04
// layout: classic (Appeler · Écrire · ☰) | cta-icons (the hero's button, wide, + round call / write / menu icons) |
// cta-menu (the hero's button + ☰, call and write in the menu) | smart (classic over the hero, cta-icons past it)
const MBAR_LAYOUTS = ['classic', 'cta-icons', 'cta-menu', 'smart'];
let MBAR_LAYOUT = 'smart';
function applyMbar(raw) {
    const m = { ...MBAR_DEFAULTS, ...(raw.mbar || {}) };
    const html = document.documentElement, st = html.style;
    [...html.classList].filter(c => /^mb-/.test(c)).forEach(c => html.classList.remove(c));
    const n = (v, a, b, d) => { const x = Number(v); return Number.isFinite(x) ? Math.max(a, Math.min(b, x)) : d; };
    const primary = /^#[0-9a-f]{6}$/i.test(raw.primaryColor || '') ? raw.primaryColor : '#C9A84C';
    const custom = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#0F1416';
    const base = { light: 'var(--bg)', white: '#ffffff', 'glass-light': '#ffffff', dark: '#0F1216', 'glass-dark': '#0F1216', none: '#0F1216', brand: primary, custom }[m.style] || 'var(--bg)';
    // Dark background → white text and see-through light buttons
    const darkOf = (h) => { const c = hexToRgb(h); return c ? lum(c) < 0.4 : false; };
    const onDark = ['dark', 'glass-dark', 'none'].includes(m.style) || (m.style === 'brand' && darkOf(primary)) || (m.style === 'custom' && darkOf(custom));
    // No bar: the buttons stand alone over any content, their glass must stay dark enough for white text
    const op = n(m.opacity, 20, 100, MBAR_DEFAULTS.opacity);
    st.setProperty('--mb-bg', `color-mix(in srgb, ${base} ${m.style === 'none' ? Math.max(op, 72) : op}%, transparent)`);
    st.setProperty('--mb-blur', `${n(m.blur, 0, 40, MBAR_DEFAULTS.blur)}px`);
    st.setProperty('--mb-r', `${n(m.radius, 0, 40, 0) >= 40 ? 999 : n(m.radius, 0, 40, 0)}px`);
    html.classList.add(`mb-st-${Object.keys({ light: 1, white: 1, dark: 1, brand: 1, 'glass-light': 1, 'glass-dark': 1, none: 1, custom: 1 }).includes(m.style) ? m.style : 'light'}`);
    html.classList.add(`mb-${m.shape === 'float' ? 'float' : 'edge'}`, `mb-sh-${['soft', 'strong'].includes(m.shadow) ? m.shadow : 'none'}`);
    if (m.border !== false) html.classList.add('mb-border');
    MBAR_LAYOUT = MBAR_LAYOUTS.includes(m.layout) ? m.layout : 'smart';
    if (onDark) html.classList.add('mb-on-dark');
}

/**
 * Home hero look (Classique immersif), ERP › Marque › "Hero". Stored on the demo: heroLook = { … }.
 * frame: bleed (edge to edge) | framed (inset, rounded corners); align: left | center; proof: below (strip under
 * the hero) | inside (glass chips at the bottom of the hero); second: link | glass (2nd action as a glass pill);
 * shade: light | normal | strong (dark veil on the photo); height: full | tall; cue: scroll hint;
 * cta: soft animation of the main button (hero + menu bar): none | glow | shine | arrow | breathe | ring | tilt (3D, /demo/cta3d.js).
 */
// Default since 2026-11-30: "Moderne verre"
// chips: look of the selling points inside the hero: glass (pills) | inline (check + text) | dots (one line, · between) | rule (thin line above, columns) | caps (small capitals)
const HERO_DEFAULTS = { frame: 'bleed', align: 'left', proof: 'inside', second: 'glass', shade: 'normal', height: 'full', cue: true, cta: 'ring', chips: 'rule', btn: 'auto' };   // chips 'rule' default since 2026-12-01
// btn: look of the main button. classic (solid) | wave (fluid gradient with soft curves and a thin arrow) |
// auto (default, 2026-12-18): wave for spas, med spas, esthetics, beauty and wellness, classic otherwise
const BEAUTY_RX = /\bspas?\b|med ?spa|a?esth[ée]ti|beaut|belleza|\blash|\bcils\b|\bbrows?\b|sourcil|\bnails?\b|ongles|massage|massoth|wellness|bien-[êe]tre|skin ?care|facial|inject|botox|cosm[ée]ti|salon/i;
const NOT_BEAUTY_RX = /hot ?tub|pool|piscine|\b(auto|car|pet|dog)s?\b|dental|dentaire/i;
const isBeauty = (d) => { const t = `${d.industry || ''} ${d.clinicName || ''}`; return BEAUTY_RX.test(t) && !NOT_BEAUTY_RX.test(t); };
let HL = { ...HERO_DEFAULTS };
function applyHeroLook(raw) {
    const h = { ...HERO_DEFAULTS, ...(raw.heroLook || {}) };
    const ok = (v, list, d) => (list.includes(v) ? v : d);
    HL = {
        frame: ok(h.frame, ['bleed', 'framed'], HERO_DEFAULTS.frame), align: ok(h.align, ['left', 'center'], HERO_DEFAULTS.align), proof: ok(h.proof, ['below', 'inside'], HERO_DEFAULTS.proof),
        second: ok(h.second, ['link', 'glass'], HERO_DEFAULTS.second), shade: ok(h.shade, ['light', 'normal', 'strong'], HERO_DEFAULTS.shade), height: ok(h.height, ['full', 'tall'], HERO_DEFAULTS.height), cue: !!h.cue,
        cta: ok(h.cta, ['none', 'glow', 'shine', 'arrow', 'breathe', 'ring', 'tilt'], HERO_DEFAULTS.cta),
        chips: ok(h.chips, ['glass', 'inline', 'dots', 'rule', 'caps'], HERO_DEFAULTS.chips),
        btn: ok(h.btn, ['auto', 'classic', 'wave'], HERO_DEFAULTS.btn)
    };
    const html = document.documentElement;
    [...html.classList].filter(c => /^(hl|cta|btn)-/.test(c)).forEach(c => html.classList.remove(c));
    html.classList.add(`btn-${HL.btn === 'auto' ? (isBeauty(raw) ? 'wave' : 'classic') : HL.btn}`);
    html.classList.add(`hl-${HL.frame}`, `hl-${HL.align}`, `hl-proof-${HL.proof}`, `hl-2nd-${HL.second}`, `hl-shade-${HL.shade}`, `hl-h-${HL.height}`, `cta-${HL.cta}`, `hl-chips-${HL.chips}`);
    // Less motion asked by the device (unless ?motion=1, used to preview the animations)
    html.classList.toggle('rm', !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && params.get('motion') !== '1');
}

/** Services section layout, ERP › Marque › "Services". Stored on the demo: svcLook = { layout }:
 * cards (grid of cards) | list (editorial rows) | bento (first service large) | carousel (horizontal, swipe). */
const SVC_DEFAULTS = { layout: 'cards' };
let SL = { ...SVC_DEFAULTS };
function applySvcLook(raw) {
    const v = raw.svcLook?.layout;
    SL = { layout: ['cards', 'list', 'bento', 'carousel'].includes(v) ? v : SVC_DEFAULTS.layout };
}

/** About section layout, ERP › Marque › "À propos". Stored on the demo: aboutLook = { layout }:
 * classic (photo + text, glass badge on the photo, offset frame) | overlap (wide photo, text card over it) |
 * bleed (photo fills the left half of the screen) | quote (first sentence as a large quote, arch-shaped photo). */
// Default since 2026-11-30: "Superposé"
const ABOUT_DEFAULTS = { layout: 'overlap' };
let AL = { ...ABOUT_DEFAULTS };
function applyAboutLook(raw) {
    const v = raw.aboutLook?.layout;
    AL = { layout: ['classic', 'overlap', 'bleed', 'quote'].includes(v) ? v : ABOUT_DEFAULTS.layout };
}

/** Reviews layout, ERP › Marque › "Avis". Stored on the demo: revLook = { layout }:
 * grid (cards) | space (cards floating in 3D, one after another in front of the camera — /demo/reviews3d.js). */
// Default since 2026-11-30: reviews floating in 3D (3 reviews or more; fewer → the grid)
const REV_DEFAULTS = { layout: 'space' };
let RL = { ...REV_DEFAULTS };
function applyRevLook(raw) {
    const v = raw.revLook?.layout;
    RL = { layout: ['grid', 'space'].includes(v) ? v : REV_DEFAULTS.layout };
}

let ACTIVE_PAGE_ID = null;

function getPages(d) {
    if (!Array.isArray(d?.pages) || !d.pages.length) return [];
    return d.pages;
}

function resolveActivePage(d, targetPageId = null) {
    const pages = getPages(d);
    if (!pages.length) return null;
    if (targetPageId) {
        const found = pages.find(p => p.id === targetPageId || p.slug === targetPageId);
        if (found) return found;
    }
    if (ACTIVE_PAGE_ID) {
        const found = pages.find(p => p.id === ACTIVE_PAGE_ID);
        if (found) return found;
    }
    const pathMatch = (location.pathname.match(/^\/d\/[a-z0-9-]+\/([a-z0-9-]+)/i) || [])[1];
    const pageParam = new URLSearchParams(location.search).get('page') || pathMatch || '';
    if (pageParam && pageParam !== 'erp' && pageParam !== 'video') {
        const found = pages.find(p => p.slug === pageParam || p.id === pageParam);
        if (found) return found;
    }
    return pages.find(p => p.isHome || p.slug === '') || pages[0];
}

/** Page of a service (not the home page), when the demo has one. */
const pageOfService = (d, s) => getPages(d).find(p => p.type === 'service' && p.service && (p.service === s.title || p.service === s.title_fr));
const pageHref = (d, p) => {
    let href = d.slug ? `/d/${d.slug}/${p.slug}` : (EXPORT ? `/${p.slug}.html` : `/demo/?id=${d.id || ''}&page=${p.slug}`);
    if (URL_LANG) href += `${href.includes('?') ? '&' : '?'}lang=${langParam()}`;
    return href;
};
const list = (a) => (Array.isArray(a) ? a : []).filter(x => x && (x.title || x.title_fr));

function renderServicePage(page, d) {
    const s = d.services.find(x => page.service === x.title || page.service === x.title_fr) || {};
    const image = safeUrl((RAW?.services || []).find(x => x && (page.service === x.title || page.service === x.title_fr))?.image);
    const points = list(page.points), steps = list(page.steps), faq = list(page.faq);
    const others = d.services.filter(x => x !== s && pageOfService(d, x));
    const body = pick(page, 'content');
    return `
    <section class="section sp-intro"><div class="wrap${image ? ' has-img' : ''}">
        <div class="reveal"><div class="about-text">${paragraphs(body || pick(s, 'description'))}</div>
            <div class="sp-acts"><a href="#contact" class="btn btn-primary">${esc(cta(d))} ${icon('arrow_forward')}</a>${s.price ? `<span class="svc-price">${esc(s.price)}</span>` : ''}</div></div>
        ${image ? `<div class="sp-photo reveal">${img(image, pick(page, 'title'))}</div>` : ''}
    </div></section>
    ${points.length ? `<section class="section tinted"><div class="wrap"><div class="sec-head reveal"><div><h2>${esc(T.spIncluded)}</h2></div></div>
        <div class="sp-points">${points.map((x, i) => `<div class="sp-point reveal" style="transition-delay:${(i % 4) * 60}ms">${icon('check_circle')}<h3>${esc(pick(x, 'title'))}</h3><p>${esc(pick(x, 'text'))}</p></div>`).join('')}</div></div></section>` : ''}
    ${steps.length ? `<section class="section"><div class="wrap"><div class="sec-head reveal"><div><h2>${esc(T.spSteps)}</h2></div></div>
        <ol class="sp-steps">${steps.map((x, i) => `<li class="reveal" style="transition-delay:${i * 70}ms"><span>${i + 1}</span><h3>${esc(pick(x, 'title'))}</h3><p>${esc(pick(x, 'text'))}</p></li>`).join('')}</ol></div></section>` : ''}
    ${faq.length ? `<section class="section tinted"><div class="wrap sp-faq"><div class="sec-head reveal"><div><h2>${esc(T.spFaq)}</h2></div></div>
        <div>${faq.map(x => `<details class="reveal"><summary>${esc(pick(x, 'title'))}${icon('expand_more')}</summary><p>${esc(pick(x, 'text'))}</p></details>`).join('')}</div></div></section>` : ''}
    ${others.length ? `<section class="section sp-others"><div class="wrap"><h2>${esc(T.spOthers)}</h2><div>${others.map(x => { const p = pageOfService(d, x); return `<a href="${esc(pageHref(d, p))}" data-page-id="${esc(p.id)}">${esc(pick(x, 'title'))} ${icon('arrow_forward')}</a>`; }).join('')}</div></div></section>` : ''}`;
}

function renderInnerPage(page, d, name) {
    const fr = LANG === 'fr';
    const pageTitle = (fr ? page.title_fr : page.title) || (fr ? page.title : page.title_fr) || page.slug || 'Page';
    const headline = (fr ? page.heroHeadline_fr : page.heroHeadline) || (fr ? page.heroHeadline : page.heroHeadline_fr) || pageTitle;
    const subhead = (fr ? page.heroSubhead_fr : page.heroSubhead) || (fr ? page.heroSubhead : page.heroSubhead_fr) || '';
    const bodyContent = (fr ? page.content_fr : page.content) || (fr ? page.content : page.content_fr) || '';
    const bannerImg = safeUrl(page.heroImage);
    const bannerOpacity = Math.max(5, Math.min(100, Number(page.heroImageOpacity ?? 40))) / 100;
    const secs = Array.isArray(page.sections) ? page.sections : [];

    let out = `
    <section class="page-banner ${bannerImg ? 'has-bg' : ''}">
        ${bannerImg ? `<div class="page-banner-bg" style="background-image:url('${esc(bannerImg)}'); opacity: ${bannerOpacity};"></div><div class="page-banner-overlay"></div>` : ''}
        <div class="wrap page-banner-inner">
            <nav class="page-breadcrumbs" aria-label="Breadcrumb">
                <a href="${d.slug ? `/d/${d.slug}` : (EXPORT ? '/' : `/demo/?id=${d.id || ''}`)}" data-page-id="${d.pages?.find(p => p.isHome)?.id || ''}">
                    ${esc(T.home)}
                </a>
                <span class="sep">/</span>
                <span class="curr">${esc(pageTitle)}</span>
            </nav>
            <h1 class="page-title">${esc(headline)}</h1>
            ${subhead ? `<p class="page-subhead">${esc(subhead)}</p>` : ''}
        </div>
    </section>`;

    if (page.type === 'service') out += renderServicePage(page, d);
    else if (bodyContent) {
        out += `
        <section class="sec page-body-sec">
            <div class="wrap">
                <div class="page-prose">${paragraphs(bodyContent)}</div>
            </div>
        </section>`;
    }

    // A vertical's page: its sections in the order chosen (the vertical's own f_… sections among the usual ones)
    if (VERT) return out + orderedSections(secs.length ? secs : ['contact'], d, name, false);

    if (secs.includes('services')) out += services(d);
    if (secs.includes('about')) out += about(d, name, false);
    if (teamAuto(secs)) out += team(d);
    if (secs.includes('gallery')) out += gallery(d);
    if (secs.includes('reviews')) out += reviews(d);

    if (Array.isArray(d.customSections)) {
        d.customSections.forEach(cs => {
            if (secs.includes(`cs_${cs.id}`)) {
                out += `<div data-cs-slot="page_${cs.id}"></div>`;
            }
        });
    }

    if (secs.includes('contact') || !secs.length) {
        out += contact(d);
    }

    return out;
}

/** Sections of a page in the order listed (vertical demos): the usual ones, custom ones (cs_…) and the vertical's (f_…). */
function orderedSections(keys, d, name, home) {
    let out = '';
    const proofShown = home && !!proof(d);
    for (const k of keys) {
        if (k === 'hero') { if (home) out += hero(d, name) + proof(d) + slot('hero'); }
        else if (k === 'services') out += services(d) + (home ? slot('services') : '');
        else if (k === 'about') out += about(d, name, proofShown) + (home ? slot('about') : '') + (keys.includes('team') ? '' : team(d));
        else if (k === 'team') out += team(d);
        else if (k === 'gallery') out += gallery(d) + (home ? slot('gallery') : '');
        else if (k === 'reviews') out += reviews(d) + (home ? slot('reviews') : '');
        else if (k === 'contact') out += contact(d);
        else if (k.startsWith('cs_')) out += home ? '' : `<div data-cs-slot="page_${esc(k.slice(3))}"></div>`;
        else if (k.startsWith('f_')) out += VERT.section(k);
    }
    // Home: the hero always comes first, and the anchors of custom sections stay in place
    if (home && !keys.includes('hero')) out = hero(d, name) + proof(d) + slot('hero') + out;
    if (home) ['services', 'about', 'gallery', 'reviews'].filter(k => !keys.includes(k)).forEach(k => { out += slot(k); });
    return out;
}

/** Sends a request of the demo (vertical forms: plan ahead, grief support), like the contact form does. */
async function sendLead(d, f) {
    if (PREVIEW) return;
    if (EXPORT) {
        const to = EXPORT.email || d.email || '';
        const body = [`${f.firstName} ${f.lastName}`, f.email, f.phone, f.service, '', f.message || ''].join(String.fromCharCode(10));
        if (to) location.href = `mailto:${to}?subject=${encodeURIComponent(`${f.service || T.contact} — ${f.firstName} ${f.lastName}`)}&body=${encodeURIComponent(body)}`;
        return;
    }
    const lead = { firstName: f.firstName || '', lastName: f.lastName || '', email: f.email || '', phone: f.phone || '', service: f.service || '', message: f.message || '', lang: ES ? 'en' : LANG, status: 'NEW', createdAt: serverTimestamp() };
    const added = await addDoc(collection(db, 'demos', d.id, 'mockup_appointments'), lead);
    fetch(`/api/demos/${encodeURIComponent(d.id)}/mockup-email`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appointmentId: added.id }) }).catch(e => console.warn('Mockup email failed:', e));
}

/** Phone menu: the business's details (call, write, directions). */
function drawerContact(d) {
    const row = (href, ic, label, text, ext) => `<a href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}><span class="dc-ic">${icon(ic)}</span><span class="dc-tx"><small>${esc(label)}</small><b>${esc(text)}</b></span></a>`;
    const rows = [
        d.phone && row(`tel:${esc(telOf(d.phone))}`, 'call', T.phone, prettyPhone(d.phone)),
        d.email && row(`mailto:${esc(d.email)}`, 'mail', T.email, d.email),
        d.address && row(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}`, 'place', T.address, d.address, true)
    ].filter(Boolean).join('');
    return rows ? `<div class="drawer-contact">${rows}</div>` : '';
}

function header(d, name, activePage = null) {
    const logo = logoHtml(d, name);
    const pages = getPages(d);
    let links = [];
    if (pages.length > 1) {
        const curPage = activePage || resolveActivePage(d);
        links = pages.filter(p => p.showInNav !== false).map(p => {
            const isHome = !!p.isHome || p.slug === '';
            const label = (LANG === 'fr' ? (p.navLabel_fr || p.title_fr || p.title) : (p.navLabel || p.title || p.title_fr)) || (isHome ? T.home : p.slug);
            let href;
            if (isHome) {
                href = d.slug ? `/d/${d.slug}` : (EXPORT ? '/' : `/demo/?id=${d.id || ''}`);
            } else {
                href = d.slug ? `/d/${d.slug}/${p.slug}` : (EXPORT ? `/${p.slug}.html` : `/demo/?id=${d.id || ''}&page=${p.slug}`);
            }
            if (URL_LANG) href += `${href.includes('?') ? '&' : '?'}lang=${langParam()}`;
            const isCurrent = curPage && curPage.id === p.id;
            return [href, label, isCurrent, p.id, isHome];
        });
        // Only the home page in the menu (the other pages are service pages, hidden from it): the home page's sections
        // fill the menu, as on a one-page site — from another page they lead back to that section of the home page
        if (!links.some(l => !l[4])) {
            const homeHref = links.find(l => l[4])?.[0] || '';
            const onHome = !curPage || !!curPage.isHome || curPage.slug === '';
            const to = (hash) => (onHome ? hash : homeHref + hash);   // the #section always goes at the end of the address
            links.push(...[d.services.length && ['#services', T.services], d._about && ['#about', T.about], d._team && ['#team', T.team], d._reviews && ['#reviews', T.reviews], ...customLinks(d), ['#contact', T.contact]]
                .filter(Boolean).map(([h, l]) => [to(h), l]));
        }
    } else {
        links = [d.services.length && ['#services', T.services], d._about && ['#about', T.about], d._team && ['#team', T.team], d._reviews && ['#reviews', T.reviews], ...customLinks(d), ['#contact', T.contact]].filter(Boolean);
    }
    const lang = `<div class="lang" role="group" aria-label="Langue"><button data-lang="fr" class="${LANG === 'fr' ? 'on' : ''}" lang="${L2}">${L2 === 'ko' ? '한국어' : L2.toUpperCase()}</button><button data-lang="en" class="${LANG === 'en' ? 'on' : ''}">EN</button></div>`;
    // Top bar: no "Accueil" (the logo goes home) and 5 links at most; every page stays in the ☰ menu and the footer
    const barLinks = links.filter(l => !l[4]).slice(0, 5);
    return `
    <header class="site-header" id="hdr">
        <div class="wrap">
            <a href="${d.slug ? `/d/${d.slug}` : (EXPORT ? '/' : '#top')}" data-page-id="${pages.find(p => p.isHome)?.id || ''}" class="brand" aria-label="${esc(name)}">${logo}</a>
            <nav class="nav" aria-label="Menu">
                <div class="nav-links">${barLinks.map(([h, l, isCur, pid]) => `<a href="${h}" ${pid ? `data-page-id="${pid}"` : ''} class="${isCur ? 'active on' : ''}">${esc(l)}</a>`).join('')}</div>
                <div class="nav-acts">
                    ${NAV.showPhone !== false && d.phone ? `<a class="nav-tel" href="tel:${esc(telOf(d.phone))}" data-call>${icon('call')}<span>${esc(prettyPhone(d.phone))}</span></a>` : ''}
                    ${NAV.showLang !== false ? lang : ''}
                    ${NAV.showCta !== false ? `<a ${VERT ? VERT.targets().help : 'href="#contact"'} class="btn btn-primary btn-sm">${esc(cta(d))}</a>` : ''}
                </div>
            </nav>
            ${NAV.showLang !== false ? `<div class="m-lang">${lang}</div>` : ''}
            <button class="burger" id="burger" aria-label="${T.menu}">${icon('menu')}</button>
        </div>
    </header>
    <div class="drawer-veil" id="drawer-veil"></div>
    <div class="drawer" id="drawer" aria-hidden="true">
        <div class="drawer-top"><span class="brand">${logo}</span><button id="drawer-x" aria-label="Fermer">${icon('close')}</button></div>
        <nav>${links.map(([h, l, isCur, pid]) => `<a href="${h}" ${pid ? `data-page-id="${pid}"` : ''} class="${isCur ? 'active on' : ''}">${esc(l)}</a>`).join('')}</nav>
        ${drawerContact(d)}
        <div class="drawer-foot">${lang}<a ${VERT ? VERT.targets().help : 'href="#contact"'} class="btn btn-primary">${esc(cta(d))}</a></div>
    </div>`;
}

/**
 * Where the business is, as people say it: "Cerritos, CA", "Port St. Lucie, FL", "Laval, QC".
 * From a full address ("13800 Main St Suite 600 Cerritos, CA 90703, USA"): the state or province is the key part,
 * then the city; the postal code when no city can be found ("FL 34986").
 */
const REGIONS = /^(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|PR|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]|AB|BC|MB|N[BLST]|NU|ON|PE|QC|SK|YT)$/;
function placeOf(address) {
    const parts = String(address || '').split(',').map(x => x.trim()).filter(Boolean)
        .filter(x => !/^(usa|us|u\.s\.a?\.?|united states( of america)?|canada|ca)$/i.test(x));
    if (!parts.length) return '';
    // The part holding the state / province (often with the postal code): "CA 90703", "QC H2X 1Y4", "Florida 34986"
    let ri = -1, region = '', postal = '';
    for (let i = parts.length - 1; i >= 0; i--) {
        const m = /^([A-Za-z]{2}|[A-Za-zÀ-ÿ .'-]{4,})\s*(\d{5}(?:-\d{4})?|[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d)?$/.exec(parts[i]);
        if (m && (REGIONS.test(m[1].toUpperCase()) || (m[2] && m[1].length > 3))) { ri = i; region = m[1].trim().length === 2 ? m[1].trim().toUpperCase() : m[1].trim(); postal = (m[2] || '').toUpperCase(); break; }
        // "Cerritos CA 90703" in a single part
        const m2 = /^(.*?)[\s]+([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?|[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d)$/.exec(parts[i]);
        if (m2 && REGIONS.test(m2[2].toUpperCase())) { parts.splice(i, 1, m2[1], `${m2[2]} ${m2[3]}`); ri = i + 1; region = m2[2].toUpperCase(); postal = m2[3].toUpperCase(); break; }
    }
    if (ri < 0) return parts.length > 1 ? parts[parts.length - 1] : '';
    // The city is the part just before; drop a street number or "Suite 600" stuck in front of it
    let city = ri > 0 ? parts[ri - 1] : '';
    city = city.replace(/^.*\b(suite|ste\.?|unit|bureau|apt\.?|app\.?|#)\s*[\w-]+\s+/i, '').replace(/^\d[\w-]*\s+.*\s+(?=[A-ZÀ-Ý][a-zà-ÿ]+(\s[A-ZÀ-Ý.][\w.'-]*)*$)/, '').trim();
    if (/^\d/.test(city) || /\b(st|street|ave|avenue|rd|road|blvd|dr|drive|rue|chemin|boul|pl|way|hwy|highway)\b\.?$/i.test(city)) city = '';
    return city ? `${city}, ${region}` : `${region}${postal ? ` ${postal}` : ''}`;
}

function badge(d) {
    // Always where the business is (city, state / province), then its real Google rating when it is a strength
    const place = placeOf(d.address);
    const out = [];
    if (place) out.push(`<span class="badge badge-place">${icon('place')} ${esc(place)}</span>`);
    const g = d.google;
    if (g && Number(g.rating) >= 4 && Number(g.count) >= 5) {
        const txt = `<span class="stars">★★★★★</span> ${Number(g.rating).toFixed(1)} · ${esc(T.reviewsN(Number(g.count)))} Google`;
        out.push(/^https:\/\//.test(g.url || '') ? `<a class="badge badge-rating" href="${esc(g.url)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">${txt}</a>` : `<span class="badge badge-rating">${txt}</span>`);
    } else if (d._reviews && !d.reviews.some(r => r.sample)) { // no average rating made of simulated reviews
        const avg = d.reviews.reduce((n, r) => n + (Number(r.rating) || 5), 0) / d.reviews.length;
        out.push(`<span class="badge badge-rating"><span class="stars">★★★★★</span> ${avg.toFixed(1)} · ${esc(T.reviewsN(d.reviews.length))}</span>`);
    }
    return out.length > 1 ? `<div class="badges" style="display:flex;flex-wrap:wrap;gap:8px;">${out.join('')}</div>` : out.join('');
}

function hero(d, name) {
    const headline = pick(d, 'heroHeadline') || name;
    const sub = pick(d, 'heroSubhead');
    // One primary action + the business's phone (a real second action; on phones the bottom bar already calls)
    const actions = `<div class="hero-actions">
        <a href="#contact" class="btn btn-primary">${esc(cta(d))}</a>
        ${d.phone ? `<a href="tel:${esc(telOf(d.phone))}" class="link-arrow hero-call" data-call>${icon('call')} ${esc(prettyPhone(d.phone))}</a>` : ''}
    </div>`;
    const text = `${badge(d)}<h1>${esc(headline)}</h1>${sub ? `<p class="hero-sub">${esc(sub)}</p>` : ''}${VERT ? VERT.heroActions() : actions}`;
    const hasVid = !!safeUrl(d.heroVideo);
    // Phones show the portrait photo (ERP › Contenu › Image mobile) instead of the hero image; none → the hero image
    const mob = d.heroImageMobile && matchMedia(PHONE).matches ? d.heroImageMobile : '';
    const media = hasVid ? vid(d.heroVideo, mob || d.heroImage, mob ? 'data-mob' : '')
        : d.heroImageMobile ? `<picture class="hero-pic"><source media="${PHONE}" srcset="${esc(d.heroImageMobile)}">${img(d.heroImage || d.heroImageMobile, name, 'fetchpriority="high" loading="eager"')}</picture>`
        : img(d.heroImage, name, 'fetchpriority="high" loading="eager"');
    if (D.style === 'immersive') { // always full width; no photo → the dark background of the section
        const inside = HL.proof === 'inside' ? proofItems(d) : [];
        const chips = inside.length ? `<ul class="hero-proof">${inside.map(h => `<li>${icon('check_circle')}<span>${esc(h)}</span></li>`).join('')}</ul>` : '';
        const cue = HL.cue ? `<a href="#${d.services.length ? 'services' : 'contact'}" class="hero-cue" aria-label="${esc(T.seeServices)}">${icon('expand_more')}</a>` : '';
        return `<section class="hero hero-full-wrap" id="top"><div class="bg">${media}</div><div class="wrap reveal hero-in">${text}${chips}</div>${cue}</section>`;
    }
    return `<section class="hero hero-split" id="top"><div class="wrap">
        <div class="reveal">${text}</div>
        <div class="hero-photo reveal ${d.heroImage || d.heroImageMobile || hasVid ? '' : 'empty'}">${media}</div>
    </div></section>`;
}

// Selling points under the hero on phones (when the hero shows them as chips on computers): none (default since
// 2026-11-30: they repeat the hero badges and the services right below) | list | marquee | cards | chips
const PROOF_PHONE = 'none';
function proofItems(d) {
    const hl = pick(COPY, 'highlights');
    const items = (Array.isArray(hl) ? hl : []).filter(Boolean).slice(0, 4);
    return items.length < 2 ? [] : items;
}
function proof(d) {
    const items = proofItems(d);
    if (!items.length) return '';
    // Shown inside the hero on computers (heroLook.proof = 'inside'); the strip stays for phones only
    const phoneOnly = HL.proof === 'inside' && D.style === 'immersive';
    const lis = items.map(h => `<li>${icon('check_circle')}<span>${esc(h)}</span></li>`).join('');
    if (!phoneOnly) return `<div class="proof"><div class="wrap"><ul style="--n:${items.length}">${lis}</ul></div></div>`;
    // Phones: the selling points under the hero — marquee (a ribbon of pills sliding by), cards (2 × 2 mini cards)
    // or chips (glass pills over the bottom of the photo, swiped sideways); ?pstyle= previews another one
    const ps = ['list', 'marquee', 'cards', 'chips'].includes(params.get('pstyle')) ? params.get('pstyle') : PROOF_PHONE;
    if (ps === 'none') return '';
    return `<div class="proof proof-phone ps-${ps}"><div class="wrap"><ul class="ps-track" style="--n:${items.length}">${lis}</ul>${ps === 'marquee' ? `<ul class="ps-track" aria-hidden="true">${lis}</ul>` : ''}</div></div>`;
}

function services(d) {
    const n = d.services.length;
    if (!n) return '';
    const grid = n === 2 ? 'n2' : n === 4 ? 'n4' : '';
    const lay = SL.layout === 'bento' && n < 4 ? 'cards' : SL.layout;   // a mosaic needs 4 services or more
    const arrows = lay === 'carousel' ? `<div class="svc-arrows"><button type="button" data-svc-go="-1" aria-label="${esc(T.services)} ←">${icon('arrow_back')}</button><button type="button" data-svc-go="1" aria-label="${esc(T.services)} →">${icon('arrow_forward')}</button></div>` : '';
    return `<section class="section svc-lay-${lay}" id="services"><div class="wrap">
        <div class="sec-head reveal"><div><span class="eyebrow">${esc(C('svcEyebrow'))}</span><h2>${esc(C('svcTitle'))}</h2></div><p>${esc(C('svcSub'))}</p>${arrows}</div>
        <div class="services-grid ${grid} n${n}">
        ${d.services.map((s, i) => {
        const feature = i === 0 && n === 5 && s.image;
        const onImg = lay !== 'list';   // the title sits on the photo (bottom, over a shade); in the list the photo is a thumbnail
        const page = pageOfService(d, s);
        const tag = page ? 'a' : 'article';
        return `<${tag} class="svc reveal ${feature ? 'feature' : ''}" ${page ? `href="${esc(pageHref(d, page))}" data-page-id="${esc(page.id)}"` : ''} style="transition-delay:${(i % 3) * 70}ms">
                ${s.image ? `<div class="svc-img">${img(s.image, pick(s, 'title'))}${onImg ? `<h3 class="svc-ttl">${esc(pick(s, 'title'))}</h3>` : ''}</div>` : ''}
                <div class="svc-body">
                    ${s.image ? '' : `<div class="svc-num">${String(i + 1).padStart(2, '0')}</div>`}
                    ${onImg && s.image ? '' : `<h3>${esc(pick(s, 'title'))}</h3>`}
                    ${pick(s, 'description') ? `<p>${esc(pick(s, 'description'))}</p>` : ''}
                    <div class="svc-foot">${s.price ? `<span class="svc-price">${esc(s.price)}</span>` : ''}${page ? `<span class="svc-go">${esc(C('more'))} ${icon('arrow_forward')}</span>` : ''}</div>
                </div>
            </${tag}>`;
    }).join('')}
        </div>
    </div></section>`;
}

function about(d, name, proofShown) {
    const text = pick(d, 'aboutText');
    if (!text) return '';
    const hl = pick(COPY, 'highlights');
    // No second list of the selling points: already in the strip, or as chips in the hero
    const checks = proofShown || (HL.proof === 'inside' && D.style === 'immersive') ? [] : (Array.isArray(hl) ? hl : []).filter(Boolean).slice(0, 4);
    const lay = d.aboutImage ? AL.layout : 'classic';
    // Badge on the photo: the real Google rating when it is a strength, else where the business is
    const g = d.google, place = placeOf(d.address);
    const badge = g && Number(g.rating) >= 4 && Number(g.count) >= 5
        ? `<div class="about-badge"><b>${Number(g.rating).toFixed(1)} <span class="stars">★</span></b><small>${esc(T.reviewsN(Number(g.count)))} Google</small></div>`
        : place ? `<div class="about-badge">${icon('place')}<small>${esc(place)}</small></div>` : '';
    // Quote layout: the first sentence becomes the quote, the rest stays as text
    let body = paragraphs(text);
    if (lay === 'quote') {
        const m = String(text).trim().match(/^(.{20,220}?[.!?…])\s+([\s\S]+)$/);
        body = m ? `<p class="about-quote">${esc(m[1])}</p>${paragraphs(m[2])}` : `<p class="about-quote">${esc(text)}</p>`;
    }
    return `<section class="section about tinted about-${lay}" id="about"><div class="wrap">
        ${d.aboutImage ? `<div class="about-photo reveal">${img(d.aboutImage, name)}${lay === 'classic' || lay === 'bleed' ? badge : ''}</div>` : ''}
        <div class="reveal about-copy" ${d.aboutImage ? '' : 'style="grid-column:1/-1; max-width:780px;"'}>
            <span class="eyebrow">${esc(C('aboutEyebrow'))}</span>
            <h2>${esc(C('aboutTitle', name))}</h2>
            <div class="about-text">${body}</div>
            ${checks.length > 1 ? `<ul class="checks">${checks.map(c => `<li>${icon('check_circle')}<span>${esc(c)}</span></li>`).join('')}</ul>` : ''}
        </div>
    </div></section>`;
}

/** "Our team": the real people of the business (photo, name, role, short bio), entered in the ERP; hidden when empty. */
function team(d) {
    if (!d._team) return '';
    const n = d.team.length;
    return `<section class="section team ${d._about ? '' : 'tinted'}" id="team"><div class="wrap">
        <div class="sec-head center reveal"><span class="eyebrow">${esc(C('teamEyebrow'))}</span><h2>${esc(C('teamTitle'))}</h2></div>
        <div class="team-grid${n < 3 ? ' team-few' : ''}">${d.team.map((m, i) => {
        const role = pick(m, 'role'), bio = pick(m, 'bio');
        const initials = String(m.name).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('');
        return `<figure class="team-card reveal" style="transition-delay:${(i % 4) * 70}ms">
                <div class="team-photo"><span class="team-initials" aria-hidden="true">${esc(initials)}</span>${img(m.photo, m.name)}</div>
                <figcaption><b>${esc(m.name)}</b>${role ? `<small>${esc(role)}</small>` : ''}${bio ? `<p>${esc(bio)}</p>` : ''}</figcaption>
            </figure>`;
    }).join('')}</div>
    </div></section>`;
}
/** Where the team section goes when a page does not place it: right after "About" (or on its own when listed). */
const teamAuto = (secs) => !secs || secs.includes('team') || secs.includes('about');

function gallery(d) {
    if (d.gallery.length < 3) return '';
    const items = d.gallery.slice(0, 7);
    return `<section class="section" id="gallery"><div class="wrap">
        <div class="sec-head reveal"><div><span class="eyebrow">${esc(C('galEyebrow'))}</span><h2>${esc(C('galTitle'))}</h2></div></div>
        <div class="gallery-grid">${items.map((u, i) => `<button type="button" class="g-item reveal" data-full="${esc(u)}" style="transition-delay:${(i % 4) * 60}ms" aria-label="Image ${i + 1}">${img(u, `${d.clinicName} ${i + 1}`)}</button>`).join('')}</div>
    </div></section>`;
}

function reviews(d) {
    if (!d._reviews) return '';
    if (RL.layout === 'space' && d.reviews.length >= 3) return reviewsSpace(d);
    return `<section class="section ${d._about ? '' : 'tinted'}" id="reviews"><div class="wrap">
        <div class="sec-head center reveal"><span class="eyebrow">${esc(C('revEyebrow'))}</span><h2>${esc(C('revTitle'))}</h2></div>
        <div class="reviews-grid">${d.reviews.map((r, i) => {
        const n = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5)));
        const role = pick(r, 'role');
        return `<figure class="review reveal" style="transition-delay:${(i % 3) * 70}ms">
                <div class="stars" aria-label="${n}/5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</div>
                <blockquote>${esc(pick(r, 'quote'))}</blockquote>
                <figcaption class="who"><div class="av">${esc((r.author || '?').charAt(0).toUpperCase())}</div><div><b>${esc(r.author)}</b>${role ? `<small>${esc(role)}</small>` : ''}${r.sample ? `<small class="rev-sample" style="display:block;font-size:.68rem;letter-spacing:.06em;text-transform:uppercase;opacity:.6;margin-top:2px">${esc(T.simReview)}</small>` : ''}</div></figcaption>
            </figure>`;
    }).join('')}</div>
    </div></section>`;
}

/** Reviews floating in 3D (revLook.layout = 'space'); the motion is in /demo/reviews3d.js, wired in wire(). */
function reviewsSpace(d) {
    const g = d.google, real = g && Number(g.rating) >= 4 && Number(g.count) >= 5;
    const cards = d.reviews.map((r, i) => {
        const n = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5)));
        const role = pick(r, 'role');
        return `<figure class="rv-card" data-i="${i}" role="button" aria-label="${esc(r.author || '')}"><div class="rv-in">
            <div class="rv-top"><span class="stars" aria-label="${n}/5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>${r.sample ? `<span class="rv-sample">${esc(T.simReview)}</span>` : ''}</div>
            <blockquote>${esc(pick(r, 'quote'))}</blockquote>
            <figcaption class="who"><div class="av">${esc((r.author || '?').charAt(0).toUpperCase())}</div><div><b>${esc(r.author)}</b>${role ? `<small>${esc(role)}</small>` : ''}</div></figcaption>
        </div></figure>`;
    }).join('');
    // The real Google rating above the scene (never an average of simulated reviews)
    const score = real ? `<a class="rv-score" ${/^https:\/\//.test(g.url || '') ? `href="${esc(g.url)}" target="_blank" rel="noopener"` : ''}><b>${Number(g.rating).toFixed(1)}</b><span class="stars">★★★★★</span><small>${esc(T.reviewsN(Number(g.count)))} Google</small></a>` : '';
    return `<section class="section rv-space" id="reviews"><div class="wrap">
        <div class="sec-head center reveal"><span class="eyebrow">${esc(C('revEyebrow'))}</span><h2>${esc(C('revTitle'))}</h2>${score}</div>
    </div>
    <div class="rv-stage">
        <div class="rv-scene">${cards}</div>
        <div class="rv-nav"><button type="button" data-rv="-1" aria-label="←">${icon('arrow_back')}</button><button type="button" data-rv="1" aria-label="→">${icon('arrow_forward')}</button></div>
    </div></section>`;
}

const prettyPhone = (p) => {
    const n = String(p || '').replace(/\D/g, '');
    const m = /^1?(\d{3})(\d{3})(\d{4})$/.exec(n);
    return m ? `${m[1]} ${m[2]}-${m[3]}` : String(p || '');
};

function contact(d) {
    const items = [
        d.phone && `<li><a href="tel:${esc(telOf(d.phone))}"><span class="ic">${icon('call')}</span><span><small>${esc(T.phone)}</small><b>${esc(prettyPhone(d.phone))}</b></span></a></li>`,
        d.email && `<li><a href="mailto:${esc(d.email)}"><span class="ic">${icon('mail')}</span><span><small>${esc(T.email)}</small><b>${esc(d.email)}</b></span></a></li>`,
        d.address && `<li><a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}" target="_blank" rel="noopener"><span class="ic">${icon('place')}</span><span><small>${esc(T.address)} · ${esc(T.directions)}</small><b>${esc(d.address)}</b></span></a></li>`
    ].filter(Boolean).join('');
    const map = d.address ? `<div class="map"><iframe loading="lazy" title="Map" src="https://maps.google.com/maps?hl=${ui()}&q=${encodeURIComponent(d.address)}&z=14&output=embed"></iframe></div>` : '';
    const options = d.services.map(s => `<option value="${esc(s.title || pick(s, 'title'))}">${esc(pick(s, 'title'))}</option>`).join('');
    return `<section class="section contact" id="contact"><div class="wrap">
        <div class="reveal">
            <span class="eyebrow">${esc(C('ctEyebrow'))}</span>
            <h2>${esc(C('ctTitle'))}</h2>
            <p class="lead">${esc(C('ctSub'))}</p>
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
                ${BOOK ? BOOKING.bookingFieldHtml(ui()) : ''}
                <div class="field full"><label for="f-msg">${esc(T.fmsg)}</label><textarea id="f-msg" name="message" rows="3" placeholder="${esc(T.fmsgPh)}"></textarea></div>
                <div class="field full"><button class="btn btn-primary" type="submit">${esc(T.send)} ${icon('arrow_forward')}</button><p class="form-note">${icon('lock')} ${esc(T.note)}</p></div>
            </form>
        </div>
    </div></section>`;
}

// Social networks shown in the footer (demo.social: { facebook, instagram, … } → https URLs only)
const SOCIAL = [
    ['facebook', 'Facebook', 'M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.6V11H7v4h2.5v9h4v-9h3l.5-4h-3.5V8.8c0-.5.3-.8.9-.8z'],
    ['instagram', 'Instagram', 'M12 7.2A4.8 4.8 0 1 0 12 16.8 4.8 4.8 0 0 0 12 7.2zm0 7.9a3.1 3.1 0 1 1 0-6.2 3.1 3.1 0 0 1 0 6.2zM17 5.8a1.1 1.1 0 1 0 0 2.3 1.1 1.1 0 0 0 0-2.3zM12 3.6c2.7 0 3 0 4.1.1 2.7.1 4 1.4 4.1 4.1.1 1.1.1 1.4.1 4.2s0 3-.1 4.1c-.1 2.7-1.4 4-4.1 4.1-1.1.1-1.4.1-4.1.1s-3 0-4.1-.1c-2.7-.1-4-1.4-4.1-4.1C3.7 15 3.6 14.7 3.6 12s0-3 .1-4.1C3.8 5.1 5.1 3.8 7.9 3.7 9 3.6 9.3 3.6 12 3.6z'],
    ['linkedin', 'LinkedIn', 'M6.5 8.5h-3V20h3V8.5zM5 3.7a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM20.5 13.4c0-3-1.6-5.1-4.4-5.1-1.5 0-2.6.8-3 1.6V8.5h-3V20h3v-6c0-1.6.6-2.9 2.2-2.9s2.1 1.3 2.1 2.9v6h3.1v-6.6z'],
    ['youtube', 'YouTube', 'M21.6 7.2c-.2-.9-.9-1.6-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4c-.9.2-1.6.9-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8c.2.9.9 1.6 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4c.9-.2 1.6-.9 1.8-1.8.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3L10 15z'],
    ['tiktok', 'TikTok', 'M16.6 3h-3.2v12.2a2.7 2.7 0 1 1-2.7-2.7c.3 0 .5 0 .8.1V9.3a6 6 0 1 0 5.1 5.9V9.1a7.6 7.6 0 0 0 4.4 1.4V7.3a4.4 4.4 0 0 1-4.4-4.3z']
];
const socialLinks = (d) => SOCIAL.filter(([k]) => /^https:\/\//.test(d.social?.[k] || '')).map(([k, label, path]) => `<a href="${esc(d.social[k])}" target="_blank" rel="noopener" aria-label="${label}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg></a>`).join('');

/** Premium footer: question band, brand (logo, one sentence, social), site map, services, contact (with hours), legal line. */
function footer(d, name) {
    const year = new Date().getFullYear();
    const pages = getPages(d);
    const href = (p) => {
        const isHome = !!p.isHome || p.slug === '';
        let h = isHome ? (d.slug ? `/d/${d.slug}` : (EXPORT ? '/' : `/demo/?id=${d.id || ''}`)) : (d.slug ? `/d/${d.slug}/${p.slug}` : (EXPORT ? `/${p.slug}.html` : `/demo/?id=${d.id || ''}&page=${p.slug}`));
        if (URL_LANG) h += `${h.includes('?') ? '&' : '?'}lang=${langParam()}`;
        return h;
    };
    const label = (p) => (LANG === 'fr' ? (p.navLabel_fr || p.title_fr || p.title) : (p.navLabel || p.title || p.title_fr)) || (p.isHome || p.slug === '' ? T.home : p.slug);
    const map = pages.length > 1
        ? pages.filter(p => p.showInNav !== false).map(p => `<a href="${href(p)}" data-page-id="${p.id}">${esc(label(p))}</a>`).join('')
        : [d.services.length && ['#services', T.services], d._about && ['#about', T.about], d._team && ['#team', T.team], d._reviews && ['#reviews', T.reviews], ...customLinks(d), ['#contact', T.contact]].filter(Boolean).map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('');
    const services = d.services.slice(0, 6).map(s => { const p = pageOfService(d, s); return p ? `<a href="${esc(href(p))}" data-page-id="${esc(p.id)}">${esc(pick(s, 'title'))}</a>` : `<a href="#services">${esc(pick(s, 'title'))}</a>`; }).join('');
    const about = String(pick(d, 'heroSubhead') || pick(d, 'aboutText') || '').split('\n')[0];
    const blurb = about.length > 170 ? `${about.slice(0, 167).replace(/\s+\S*$/, '')}…` : about;
    const hours = pick(d, 'hours');
    const social = socialLinks(d);
    const contactRows = [
        d.address && `<a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}" target="_blank" rel="noopener">${icon('place')}<span>${esc(d.address)}</span></a>`,
        d.phone && `<a href="tel:${esc(telOf(d.phone))}">${icon('call')}<span>${esc(prettyPhone(d.phone))}</span></a>`,
        d.email && `<a href="mailto:${esc(d.email)}">${icon('mail')}<span>${esc(d.email)}</span></a>`,
        hours && `<div class="ft-hours">${icon('schedule')}<span><small>${esc(T.ftHours)}</small>${esc(hours).replace(/\n/g, '<br>')}</span></div>`
    ].filter(Boolean).join('');
    return `<footer class="footer ft"><div class="wrap">
        <div class="ft-band">
            <p>${esc(T.ftQuestion)}</p>
            <div class="ft-band-acts">
                ${d.phone ? `<a href="tel:${esc(telOf(d.phone))}" class="btn btn-primary btn-sm">${icon('call')} ${esc(prettyPhone(d.phone))}</a>` : ''}
                <a ${VERT ? VERT.targets().help : 'href="#contact"'} class="btn btn-sm ft-ghost">${esc(VERT ? cta(d) : T.ftWrite)} ${icon('arrow_forward')}</a>
            </div>
        </div>
        <div class="ft-grid">
            <div class="ft-brand">
                <div class="ft-logo">${safeUrl(d.logoUrl) && LOGO.show !== 'name' ? logoHtml(d, name, 'lg-foot') : `<div class="fname">${esc(name)}</div>`}</div>
                ${blurb ? `<p>${esc(blurb)}</p>` : ''}
                ${social ? `<div class="ft-social" aria-label="${esc(T.ftFollow)}">${social}</div>` : ''}
            </div>
            <nav class="ft-col" aria-label="${esc(T.ftMap)}"><h4>${esc(T.ftMap)}</h4>${map}</nav>
            ${services ? `<nav class="ft-col" aria-label="${esc(T.ftServices)}"><h4>${esc(T.ftServices)}</h4>${services}</nav>` : ''}
            ${contactRows ? `<div class="ft-col ft-contact"><h4>${esc(T.ftContact)}</h4>${contactRows}</div>` : ''}
        </div>
        <div class="bottom"><span>© ${year} ${esc(name)}. ${esc(T.rights)}</span><a href="#top" class="ft-top">${esc(T.ftTop)} ${icon('arrow_upward')}</a><a href="https://solutionsquasar.ca" target="_blank" rel="noopener">${esc(T.credit)}</a></div>
    </div></footer>
    <!-- Bottom bar: Call / Write stay neutral, only the main button (hero CTA) has the brand colour -->
    <div class="mbar" data-mode="${mbarMode(MBAR_LAYOUT === 'smart' ? 'classic' : MBAR_LAYOUT)}">
        <a ${VERT ? VERT.targets().help : 'href="#contact"'} class="btn btn-primary mb-cta"><span class="mb-tx">${esc(cta(d))}</span></a>
        <a href="${d.phone ? `tel:${esc(telOf(d.phone))}` : '#contact'}" class="btn btn-light" data-call aria-label="${esc(T.call)}">${icon('call')} <span class="mb-tx">${esc(T.call)}</span></a>
        <a href="#contact" class="btn btn-light" data-chat aria-label="${esc(T.write)}">${icon('chat')} <span class="mb-tx">${esc(T.write)}</span></a>
        </div>
    <div class="mbar mbar-side"><button type="button" class="btn btn-light mbar-menu" id="mbar-menu" aria-label="${T.menu}" aria-controls="drawer" aria-expanded="false">${icon('menu')}</button></div>`;
}

// ---------- behaviour ----------
// Live AI agent (chat bubble), mounted once per page
let AGENT = null, VOICE = null, CTA = null;
let MBAR_IN = 0;

// The logo is never squeezed: when the links do not fit on one line beside the logo and the buttons (long labels,
// mid-size screens), the last links are hidden one by one and the menu button appears beside the bar for them
// (html.nav-more). Only when no link fits does the bar fall back to the menu button alone (html.nav-tight).
let fitBound = false;
function fitNav() {
    const html = document.documentElement, wrap = document.querySelector('.site-header .wrap');
    if (!wrap) return;
    html.classList.remove('nav-tight', 'nav-more', 'nav-notel', 'nav-telicon');
    const nav = wrap.querySelector('.nav');
    const items = nav ? [...nav.querySelectorAll('.nav-links > a')] : [];
    items.forEach(a => a.classList.remove('nav-x'));
    if (!nav || getComputedStyle(nav).display === 'none') return;
    const over = () => nav.scrollWidth > nav.clientWidth + 1 || wrap.scrollWidth > wrap.clientWidth + 1;
    if (!over()) return;
    // The phone number in the bar goes first (it stays in the bottom bar, the menu and the contact section)
    if (wrap.querySelector('.nav-tel')) {
        html.classList.add('nav-telicon'); if (!over()) return;   // the round phone icon alone
        html.classList.add('nav-notel'); if (!over()) return;
    }
    html.classList.add('nav-more');
    for (let i = items.length - 1; i >= 0 && over(); i--) items[i].classList.add('nav-x');
    if (over() || !items.some(a => !a.classList.contains('nav-x'))) html.classList.replace('nav-more', 'nav-tight');
}
let hashDone = false;
let unspace = null;
let untilt = null;
function wire(d) {
    // Reviews in 3D: loaded only when that layout is on the page
    unspace?.(); unspace = null;
    const stage = document.querySelector('.rv-stage');
    if (stage) import('./reviews3d.js?v=2').then(m => { unspace?.(); unspace = m.attachReviewSpace(stage, { force: !document.documentElement.classList.contains('rm') }); }).catch(() => { });
    // 3D main button: tilts with the scroll (cta3d.js, loaded only when chosen)
    untilt?.(); untilt = null;
    if (HL.cta === 'tilt' && !document.documentElement.classList.contains('rm')) {
        import('./cta3d.js?v=1').then(m => { untilt?.(); untilt = m.attachTilt(document.querySelectorAll('.hero .btn-primary, .site-header .nav-acts .btn-primary'), { force: true }); }).catch(() => { });
    }
    // Services carousel: the arrows scroll by one card
    document.querySelectorAll('[data-svc-go]').forEach(b => b.addEventListener('click', () => {
        const g = b.closest('section')?.querySelector('.services-grid'), c = g?.querySelector('.svc');
        if (g && c) g.scrollBy({ left: Number(b.dataset.svcGo) * (c.offsetWidth + 18), behavior: 'smooth' });
    }));
    // …and no arrows when every card already fits
    const svcFit = () => document.querySelectorAll('.svc-lay-carousel').forEach(sec => { const g = sec.querySelector('.services-grid'); if (g) sec.classList.toggle('svc-fit', g.scrollWidth <= g.clientWidth + 2); });
    svcFit(); addEventListener('resize', svcFit);
    fitNav();
    document.querySelectorAll('.site-header .brand img').forEach(i => { if (!i.complete) i.addEventListener('load', fitNav, { once: true }); });
    document.fonts?.ready?.then(fitNav);
    if (!fitBound) { fitBound = true; let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fitNav, 120); }); }
    document.querySelectorAll('[data-chat]').forEach(b => b.addEventListener('click', (e) => { if (AGENT) { e.preventDefault(); AGENT.open(); } }));
    // "Call" buttons reach the AI receptionist (the real number stays in the contact section and footer)
    document.querySelectorAll('[data-call]').forEach(b => b.addEventListener('click', (e) => { if (VOICE) { e.preventDefault(); VOICE.open(); } }));
    onScroll();

    const drawer = document.getElementById('drawer');
    const mmenu = document.getElementById('mbar-menu');
    const toggle = (open) => { drawer.classList.toggle('open', open); drawer.setAttribute('aria-hidden', String(!open)); mmenu?.setAttribute('aria-expanded', String(open)); document.body.style.overflow = open ? 'hidden' : ''; };
    document.getElementById('burger').onclick = () => toggle(true);
    if (mmenu) mmenu.onclick = () => toggle(true);
    // Phone: the menu is a panel rising from the bottom bar, a tap on the dark part closes it
    document.getElementById('drawer-veil').onclick = () => toggle(false);
    document.getElementById('drawer-x').onclick = () => toggle(false);
    drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', () => toggle(false)));

    document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
        if (PREVIEW) return window.parent.postMessage({ type: 'quasar-demo-preview-lang', lang: b.dataset.lang }, location.origin);
        const u = new URL(location.href); u.searchParams.set('lang', langParam(b.dataset.lang)); location.href = u.toString();
    }));

    // Multi-page navigation links (seamless client-side SPA routing)
    wirePageLinks(document, d);

    if (!window._quasarPopstateWired) {
        window._quasarPopstateWired = true;
        window.addEventListener('popstate', () => {
            if (!RAW) return;
            const targetPage = resolveActivePage(RAW);
            ACTIVE_PAGE_ID = targetPage ? targetPage.id : null;
            render(RAW, undefined, ACTIVE_PAGE_ID);
        });
    }

    const lb = document.getElementById('lightbox');
    document.querySelectorAll('.g-item').forEach(g => g.addEventListener('click', () => { lb.querySelector('img').src = g.dataset.full; lb.hidden = false; }));
    lb.onclick = () => { lb.hidden = true; };
    closeDrawer = () => toggle(false);

    document.querySelectorAll('[data-design]').forEach(b => b.addEventListener('click', () => switchDesign(Number(b.dataset.design))));

    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12, rootMargin: '0px 0px -40px 0px' }) : null;
    document.querySelectorAll('.reveal').forEach(el => (io ? io.observe(el) : el.classList.add('in')));

    setupForm(d);
}

/** Opens a page of the site without reloading; obit: an obituary to show there (funeral vertical, ?obit=…). */
function goPage(d, pid, obit = '') {
    const target = getPages(d).find(p => p.id === pid);
    if (!target) return false;
    const isHome = !!target.isHome || target.slug === '';
    let newUrl = isHome ? (d.slug ? `/d/${d.slug}` : (EXPORT ? '/' : `/demo/?id=${d.id || ''}`)) : (d.slug ? `/d/${d.slug}/${target.slug}` : (EXPORT ? `/${target.slug}.html` : `/demo/?id=${d.id || ''}&page=${target.slug}`));
    if (URL_LANG) newUrl += `${newUrl.includes('?') ? '&' : '?'}lang=${langParam()}`;
    if (obit) newUrl += `${newUrl.includes('?') ? '&' : '?'}obit=${encodeURIComponent(obit)}`;
    if (!PREVIEW) history.pushState({ pageId: target.id }, '', newUrl);
    ACTIVE_PAGE_ID = target.id;
    render(RAW, PREVIEW ? PREVIEW_DESIGN : undefined, target.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
}
function wirePageLinks(root, d) {
    root.querySelectorAll('a[data-page-id]').forEach(link => {
        if (link._qpl) return;
        link._qpl = true;
        link.addEventListener('click', (e) => {
            const pid = link.dataset.pageId;
            if (pid && goPage(d, pid)) e.preventDefault();
        });
    });
}

let lastY = 0;
// Bottom bar layout shown: 'contact' (call · write · ☰), 'cta' (hero button + icons) or 'cta-min' (hero button + ☰)
function mbarMode(layout) { return { 'cta-icons': 'cta', 'cta-menu': 'cta-min' }[layout] || 'contact'; }
function setMbarMode() {
    const bar = document.querySelector('.mbar');
    if (!bar) return;
    let mode = mbarMode(MBAR_LAYOUT);
    // Smart: never two copies of the main button on screen. The bar shows it as soon as the hero's own button is
    // out of view — hidden under the top bar, scrolled past, or behind the bottom bar (no hero: right away)
    if (MBAR_LAYOUT === 'smart') {
        const h = document.querySelector('.hero'), b = h?.querySelector('.btn-primary') || h;
        if (!b) mode = 'cta';
        else {
            // The hero's text moves on scroll and the hero clips it: only the part inside the hero counts
            const r = b.getBoundingClientRect(), hr = h.getBoundingClientRect(), hdr = document.getElementById('hdr');
            const top = Math.max(0, hr.top, hdr ? hdr.getBoundingClientRect().bottom : 0), bottom = Math.min(innerHeight - bar.offsetHeight, hr.bottom);
            mode = r.bottom > top && r.top < bottom ? 'contact' : 'cta';
        }
    }
    if (bar.dataset.mode === mode) return;
    const from = bar.dataset.mode;
    // On the way up the bar's button is hidden by the switch: where it was is read first
    const was = bar.querySelector('.mb-cta')?.getBoundingClientRect();
    bar.dataset.mode = mode;
    if (MBAR_LAYOUT === 'smart') flyCta(bar, from === 'contact' && mode === 'cta' ? 'down' : from === 'cta' && mode === 'contact' ? 'up' : '', was);
}

// Smart bar: the hero's button does not just vanish, it travels down into the bottom bar when it leaves the
// screen (and back up into the hero on the way back). A copy of the button flies from one place to the other.
let CTA_FLIGHT = null;
function flyCta(bar, dir, was) {
    CTA_FLIGHT?.cancel();
    const html = document.documentElement;
    const heroBtn = document.querySelector('.hero .btn-primary'), barBtn = bar.querySelector('.mb-cta');
    if (!heroBtn || !barBtn) return;
    // Landed once: the bar's own entrance animation (mbCtaIn) must not replay over the landing (it made a jolt)
    barBtn.classList.toggle('mb-flown', dir === 'down');
    if (!dir || html.classList.contains('rm') || !html.classList.contains('mbar-in') || innerWidth > 680 || !barBtn.animate) return;
    const hdr = document.getElementById('hdr');
    const topEdge = Math.max(0, hdr && !hdr.classList.contains('away') ? hdr.getBoundingClientRect().bottom : 0);
    const h = heroBtn.getBoundingClientRect(), b = dir === 'up' ? was : barBtn.getBoundingClientRect();
    if (!h.width || !b?.width) return;
    // The hero button is (or will be) partly off screen: the copy leaves from / lands on the screen's edge
    const hy = Math.min(Math.max(h.top, topEdge - h.height * .4), innerHeight - h.height);
    const cs = getComputedStyle(heroBtn), bs = getComputedStyle(barBtn);
    // Both ends look exactly like the real button there (size, text, padding, corners, shadow): the swap is invisible
    const look = (r, y, c) => ({ x: r.left, y: y ?? r.top, w: r.width, h: r.height, fontSize: c.fontSize, padding: c.padding, borderRadius: c.borderRadius, boxShadow: c.boxShadow === 'none' ? '0 0 0 0 transparent' : c.boxShadow });
    const hero = look(h, hy, cs), barL = look(b, null, bs);
    const [A, B] = dir === 'down' ? [hero, barL] : [barL, hero];
    const ghost = heroBtn.cloneNode(true);
    ghost.removeAttribute('id'); ghost.setAttribute('aria-hidden', 'true'); ghost.tabIndex = -1;
    ghost.className = 'btn btn-primary mb-ghost';
    // Placed at the landing spot; the trip is a transform (smooth, no layout per frame), only the size is animated
    Object.assign(ghost.style, {
        position: 'fixed', left: `${B.x}px`, top: `${B.y}px`, zIndex: 2147483000, margin: 0, pointerEvents: 'none', boxSizing: 'border-box',
        whiteSpace: 'nowrap', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: cs.backgroundColor, backgroundImage: cs.backgroundImage, filter: cs.filter, textShadow: cs.textShadow, color: cs.color, fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, letterSpacing: cs.letterSpacing,
        transition: 'none', animation: 'none', willChange: 'transform, width, height'
    });
    const frame = (L, lift) => ({ transform: `translate(${L.x - B.x}px, ${L.y - B.y}px)`, width: `${L.w}px`, height: `${L.h}px`, fontSize: L.fontSize, padding: L.padding, borderRadius: L.borderRadius, boxShadow: lift || L.boxShadow });
    // Halfway the button is lifted (bigger shadow), it settles flat into its place
    const mid = { transform: `translate(${(A.x - B.x) * .35}px, ${(A.y - B.y) * .35}px)`, boxShadow: '0 18px 36px -14px rgba(0,0,0,.45)', offset: .55 };
    const keys = [frame(A), mid, frame(B)];
    const landing = dir === 'down' ? barBtn : heroBtn;
    landing.style.visibility = 'hidden';
    document.body.appendChild(ghost);
    const anim = ghost.animate(keys, { duration: dir === 'down' ? 620 : 480, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' });
    const done = () => {
        // Shown again first, removed on the next frame: no blank frame between the copy and the real button
        landing.style.visibility = '';
        requestAnimationFrame(() => ghost.remove());
        if (CTA_FLIGHT === anim) CTA_FLIGHT = null;
    };
    anim.onfinish = done; anim.oncancel = done;
    CTA_FLIGHT = anim;
}
let mbarRecheck = 0;
const onScroll = () => {
    setMbarMode();
    // …and once the hero's scroll effect has settled
    clearTimeout(mbarRecheck); mbarRecheck = setTimeout(setMbarMode, 450);
    document.getElementById('hdr')?.classList.toggle('solid', scrollY > 30 || !document.body.classList.contains('hero-full'));
    // Phone: the top bar goes away too while scrolling down (the bottom bar has the actions), back when scrolling up
    const hdr = document.getElementById('hdr');
    if (hdr && Math.abs(scrollY - lastY) > 2) hdr.classList.toggle('away', innerWidth <= 680 && scrollY > 200 && scrollY > lastY && !document.getElementById('drawer')?.classList.contains('open'));
    // Mobile: the design switcher hides while scrolling down, comes back when scrolling up
    const sw = document.querySelector('.dswitch');
    if (sw) {
        // Phone: the Quasar bar sits at the top and only shows once the prospect has scrolled past the hero
        // (never between the hero's buttons and the site's bottom bar); it slides under the header when the header is shown
        const phone = innerWidth <= 680;
        const pastHero = scrollY > innerHeight * 0.75;
        sw.classList.toggle('ds-hidden', phone && !pastHero);
        if (phone) {
            const hdrEl = document.getElementById('hdr');
            const hdrShown = hdrEl && !hdrEl.classList.contains('away');
            sw.style.setProperty('--ds-top', hdrShown ? `${hdrEl.offsetHeight}px` : '0px');
            sw.classList.remove('away');
        } else {
            sw.style.removeProperty('--ds-top');
            sw.classList.toggle('away', scrollY > 200 && scrollY > lastY + 2);
        }
    }
    if (Math.abs(scrollY - lastY) > 2) lastY = scrollY;
};
let closeDrawer = () => { };
addEventListener('scroll', onScroll, { passive: true });
// A refresh always starts at the top of the page: the browser does not put back the old scroll position, and links
// to a section of the page (#contact, #services…) scroll there without leaving the #… in the address
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || a.dataset.pageId || a.target === '_blank') return;
    const id = a.getAttribute('href').slice(1);
    // Buttons toward the contact section (Prendre rendez-vous…) open straight on the form, not on the section's
    // heading, details and map above it; plain menu links still go to the section
    const form = id === 'contact' && a.classList.contains('btn') && document.getElementById('form-card');
    const el = form || (id === 'top' ? document.body : id && document.getElementById(id));
    if (!el) return;
    e.preventDefault();
    const smooth = !document.documentElement.classList.contains('rm');
    if (id === 'top') scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    else el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') { document.getElementById('lightbox').hidden = true; closeDrawer(); } });

let ERP_LANG = null;   // demo.erpLang (ERP editor › Langue de la démo ERP): the ERP demo's language, else the site's
const erpUrl = (d, design = 0) => { const u = new URL(d.slug ? `/d/${d.slug}/erp` : '/demo/erp.html', location.origin); if (!d.slug) u.searchParams.set('id', d.id); u.searchParams.set('lang', ERP_LANG || (ES ? 'en' : LANG)); if (design) u.searchParams.set('design', String(design + 1)); return u.pathname + u.search; };

function switcher(designs, current, d) {
    const priceBadge = CTA?.formatPrice ? CTA.formatPrice() : null;
    return `<div class="dswitch" role="group" aria-label="${esc(T.pickDesign)}">
        ${designs.length > 1 ? `<span class="lbl">${esc(T.pickDesign)}</span>` : ''}
        ${designs.length < 2 ? '' : designs.map((x, i) => `<button type="button" data-design="${i}" class="${i === current ? 'on' : ''}" aria-pressed="${i === current}" ${x.name ? `title="${esc(x.name)}"` : ''}>${designs.length > 3 ? `${i + 1}` : `<span class="ds-word">Design </span>${i + 1}`}${i === 0 ? ` <em>★${designs.length > 3 ? '' : ` ${esc(T.recommended)}`}</em>` : ''}</button>`).join('')}
        <a class="erp-link" href="${erpUrl(d, current)}">${icon('dashboard')}<span class="erp-lbl">${esc(T.yourSoftware || 'Your software')}</span></a>
        ${priceBadge ? `<button type="button" class="ds-price-btn" data-qcta-offer title="${esc(ui() === 'fr' ? 'Voir l’offre et les bénéfices' : 'See offer and outcomes')}"><span class="ds-price-tag">${esc(priceBadge)}</span><span class="ds-price-short">${esc(priceBadge.replace(/^À partir de /, 'Dès ').replace(/^Starting from /, 'From '))}</span><span class="ds-price-hint">${esc(LANG === 'fr' ? 'Sur mesure' : 'Custom')}</span><span class="material-icons-round">arrow_forward</span></button>` : ''}
        ${CTA ? CTA.buttonHtml('ds-cta') : ''}
    </div>`;
}

function setupForm(d) {
    const form = document.getElementById('lead-form');
    if (!form) return;
    // Booking on: free slots of the next days, held when the request is sent (preview: no slot is held)
    BOOKER = BOOK ? BOOKING.mountBooking({ cfg: BOOK, lang: ui(), loadTaken: () => (PREVIEW || !d.id ? Promise.resolve(new Set()) : takenSlots(d.id)) }) : null;
    const booked = (slot) => (slot ? `<p class="bk-ok">${icon('event_available')} ${esc(BOOKING.bookingText(ui()).ok)} — ${esc(BOOKING.formatSlot(slot, ui()))}</p>` : '');
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const bad = [...form.querySelectorAll('[required]')].find(i => !i.value.trim() || (i.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.value)));
        if (bad) { bad.focus(); bad.style.borderColor = '#ef4444'; return; }
        if (BOOKER && !BOOKER.require()) return;
        const slot = BOOKER?.value() || '';
        const btn = form.querySelector('[type=submit]');
        // ERP preview: the real answer, but no request is created
        if (PREVIEW) {
            document.getElementById('form-card').innerHTML = `<div class="success"><div class="ok">${icon('check')}</div><h3>${esc(T.okTitle)}</h3>${booked(slot)}<p>${esc(T.okText)}</p></div>`;
            return;
        }
        btn.disabled = true; btn.textContent = T.sending;
        const f = Object.fromEntries(new FormData(form));
        // The client's own site: the request goes to the business by email (their mail app opens, filled in)
        if (EXPORT) {
            const to = EXPORT.email || d.email || '';
            const subject = `${T.contact} — ${f.firstName} ${f.lastName}`.trim();
            const body = [`${f.firstName} ${f.lastName}`, f.email, f.phone, f.service, '', f.message || ''].filter(x => x !== undefined).join(String.fromCharCode(10));
            if (to) location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
            document.getElementById('form-card').innerHTML = `<div class="success"><div class="ok">${icon('check')}</div><h3>${esc(T.okTitle)}</h3><p>${esc(T.okText)}</p></div>`;
            return;
        }
        const lead = { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), phone: f.phone.trim(), service: f.service || '', message: (f.message || '').trim(), lang: ES ? 'en' : LANG, status: 'NEW', createdAt: serverTimestamp() };
        if (slot) lead.slot = slot;
        try {
            let added;
            if (slot) {
                // The request and the slot's hold in one write: refused if someone took the slot meanwhile
                added = doc(collection(db, 'demos', d.id, 'mockup_appointments'));
                const batch = writeBatch(db);
                batch.set(added, lead);
                batch.set(doc(db, 'demos', d.id, 'booked_slots', slot), { createdAt: serverTimestamp() });
                try { await batch.commit(); } catch (err) {
                    if (err?.code !== 'permission-denied') throw err;
                    btn.disabled = false; btn.innerHTML = `${esc(T.send)} ${icon('arrow_forward')}`;
                    return BOOKER.taken();
                }
            } else added = await addDoc(collection(db, 'demos', d.id, 'mockup_appointments'), lead);
            fetch(`/api/demos/${encodeURIComponent(d.id)}/mockup-email`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appointmentId: added.id }) }).catch(e => console.warn('Mockup email failed:', e));
            const erp = erpUrl(d, (Number(new URLSearchParams(location.search).get('design')) || 1) - 1);
            document.getElementById('form-card').innerHTML = `<div class="success">
                <div class="ok">${icon('check')}</div>
                <h3>${esc(T.okTitle)}</h3>${booked(slot)}<p>${esc(T.okText)}</p>
                <div class="erp-box"><p>${esc(T.erpPrompt)}</p><a class="btn btn-dark" href="${erp}" target="_blank">${icon('dashboard')} ${esc(T.erpBtn)}</a></div>
            </div>`;
        } catch (err) {
            console.error('Demo request failed:', err);
            btn.disabled = false; btn.innerHTML = `${esc(T.send)} ${icon('send')}`;
            // Shown in the form, never a browser dialog
            let note = document.getElementById('form-err');
            if (!note) { note = document.createElement('p'); note.id = 'form-err'; note.setAttribute('role', 'alert'); note.style.cssText = 'color:#b42318;font-weight:600;margin:10px 0 0;'; btn.insertAdjacentElement('afterend', note); }
            note.textContent = T.error;
        }
    });
}

// ---------- load ----------
function notFound() {
    document.getElementById('app').innerHTML = `<div class="notfound"><div><h1>${esc(T.notFound)}</h1><p>${esc(T.notFoundText)}</p></div></div>`;
    hideLoader();
}
// As soon as the demo is known: the loader takes its colours, logo and name (and remembers them for the next visit)
function brandLoader(raw, slug) {
    const l = document.getElementById('demo-loader');
    if (!l || !raw) return;
    try { applyBrand(classicDesigns(raw)[0]); } catch (_) { return; }
    const name = String(raw.clinicName || '').trim();
    // Dark background: the logo's light version, a pale logo as is, any other logo on a white chip
    const darkUrl = safeUrl(raw.logo?.darkUrl);
    const pale = ['light', 'mixed'].includes(raw.logoTone?.tone) && raw.logoTone.url === raw.logoUrl;
    const mobUrl = safeUrl(raw.logoUrl) && matchMedia('(max-width: 680px)').matches ? safeUrl(raw.logoMobileUrl) : '';
    const logo = raw.logo?.show === 'name' ? '' : mobUrl || darkUrl || safeUrl(raw.logoUrl);
    const chip = !!logo && logo !== darkUrl && !pale;
    l.querySelector('.ld-name').textContent = name;
    const img = l.querySelector('.ld-logo img');
    if (logo && img.getAttribute('src') !== logo) { img.onerror = () => l.classList.remove('has-logo'); img.src = logo; }
    l.classList.toggle('has-logo', !!logo);
    l.classList.toggle('ld-chip', chip);
    l.classList.add('branded');
    // Tab: the business's name and icon while the rest loads (render() then adds the headline)
    const fav = safeUrl(raw.faviconUrl) || safeUrl(raw.logoUrl) || '';
    if (name) document.title = name;
    if (fav) document.getElementById('demo-favicon').href = fav;
    if (slug) {
        const cs = document.documentElement.style;
        try { localStorage.setItem(`qd-brand:${slug.toLowerCase()}`, JSON.stringify({ dark: cs.getPropertyValue('--dark'), accent: cs.getPropertyValue('--accent'), name, logo, chip, fav })); } catch (_) { }
    }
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
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/demo/site.css?v=37"><link href="https://fonts.googleapis.com/icon?family=Material+Icons+Round" rel="stylesheet">');
    if (!document.querySelector('meta[name=description]')) document.head.insertAdjacentHTML('beforeend', '<meta name="description" content="">');
    if (!document.getElementById('demo-favicon')) document.head.insertAdjacentHTML('beforeend', '<link rel="icon" id="demo-favicon" href="/demo/assets/images/logo.png">');
    document.body.innerHTML = '<div id="app"></div><div id="demo-loader"><div class="ld-brand"><span class="ld-logo"><img alt=""></span><div class="ld-name"></div></div><div class="ld-bar"><i></i></div></div><div id="lightbox" hidden><button class="lb-close" aria-label="Fermer"><span class="material-icons-round">close</span></button><img alt=""></div>';
}

/** Draft sent by the ERP editor: { type: 'quasar-demo-preview', demo, focus: section id, lang, page: page id }. */
function previewMode() {
    let last = '';
    if (PREVIEW_FULL) {
        // Nothing is sent from the preview (chat, call, discovery request, emails)
        const realFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
            const method = String(init?.method || input?.method || 'GET').toUpperCase();
            const url = new URL(input?.url || input, location.href);
            if (method !== 'GET' && url.pathname.startsWith('/api/')) return Promise.resolve(new Response(JSON.stringify({ error: LANG === 'fr' ? 'Désactivé dans l’aperçu.' : 'Disabled in the preview.' }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
            return realFetch(input, init);
        };
        // Links to other pages open beside the editor, never inside the frame
        document.addEventListener('click', (e) => {
            const a = e.target.closest?.('a[href]');
            if (!a || e.defaultPrevented || a.dataset.pageId) return;
            const u = new URL(a.href, location.href);
            if (/^https?:$/.test(u.protocol) && !(u.hash && u.pathname === location.pathname && u.origin === location.origin)) { a.target = '_blank'; a.rel = 'noopener'; }
        }, true);
        // Phone: no scroll bar, as on a real phone
        document.head.insertAdjacentHTML('beforeend', '<style>.dswitch{animation:none!important}.dswitch:not(.away){opacity:1}@media(max-width:600px){html{scrollbar-width:none}html::-webkit-scrollbar{display:none}}</style>');
    }
    addEventListener('message', async (e) => {
        if (e.origin !== location.origin || e.source !== window.parent || e.data?.type !== 'quasar-demo-preview' || !e.data.demo) return;
        const { demo, focus, lang, page, restore } = e.data;
        if (restore) PREVIEW_DESIGN = Number(restore.design) || 0;
        if (Array.isArray(demo.designs) && demo.designs.length && !CATALOG) CATALOG = await import('/demo/heroes/catalog.js').catch(() => null);
        if (PREVIEW_FULL && demo.pricing?.enabled) await loadOfferPrice();
        await loadSections(demo);
        await loadVertical(demo);
        await loadBooking(demo);
        PREVIEW_LANG = lang === 'fr' || lang === 'en' ? lang : null;
        const y = restore ? Number(restore.y) || 0 : scrollY;
        render(demo, PREVIEW_DESIGN, page || restore?.page);
        window.__quasarPreview = { get design() { return PREVIEW_DESIGN; }, get page() { return ACTIVE_PAGE_ID; } };
        document.querySelectorAll('.reveal').forEach(x => x.classList.add('in'));
        const go = () => { const el = focus && document.getElementById(`cs-${focus}`); if (el) el.scrollIntoView({ block: 'start', behavior: 'instant' }); };
        scrollTo({ top: y, behavior: 'instant' });
        if (last !== focus) { setTimeout(go, 60); setTimeout(go, 700); }
        last = focus;
    });
    window.parent.postMessage({ type: 'quasar-demo-preview-ready' }, location.origin);
}

async function load() {
    ensureShell();
    if (PREVIEW) return previewMode();
    if (EXPORT) {
        try {
            const raw = await (await fetch(EXPORT.data || '/site.json', { cache: 'no-cache' })).json();
            brandLoader(raw);
            if (Array.isArray(raw.designs) && raw.designs.length) CATALOG = await import('/demo/heroes/catalog.js').catch(() => null);
            TT.fr.credit = 'Site Web conçu par Solutions Quasar'; TT.en.credit = 'Website by Solutions Quasar';
            await loadSections(raw);
            await loadVertical(raw);
            return render(raw, 0);
        } catch (e) { console.error('Site load failed:', e); return notFound(); }
    }
    let id = params.get('id');
    const slug = (location.pathname.match(/^\/d\/([a-z0-9-]+)/i) || [])[1];
    let raw = null;
    try {
        if (!id && slug) {
            const snap = await getDocs(query(collection(db, 'demos'), where('slug', '==', slug.toLowerCase()), limit(1)));
            if (!snap.empty) {
                id = snap.docs[0].id;
                raw = { ...snap.docs[0].data(), id };
            }
        } else if (id) {
            const snap = await getDoc(doc(db, 'demos', id));
            if (snap.exists()) raw = { ...snap.data(), id: snap.id };
        }
    } catch (e) {
        console.warn('Direct Firestore demo lookup failed (possible adblocker or network block):', e);
    }

    // Fallback via our backend API if client-side Firestore was blocked by an adblocker (AdGuard, 1Blocker) or network
    if (!raw && (slug || id)) {
        try {
            const res = await fetch(`/api/demos/public/${encodeURIComponent(slug || id)}`);
            if (res.ok) {
                const json = await res.json();
                if (json && json.demo) raw = json.demo;
            }
        } catch (apiErr) {
            console.warn('API demo fallback failed:', apiErr);
        }
    }

    if (!raw) return notFound();
    // Site template chosen by hand in the ERP (Design › Modèle de site): the med spa page, which puts /d/<slug> back
    if (raw.siteDesign === 'medspa' && (id || raw.id)) {
        const u = new URLSearchParams(location.search); u.set('id', id || raw.id); if (slug) u.set('slug', slug.toLowerCase());
        return location.replace(`/demo/medspa/?${u}`);
    }
    brandLoader(raw, slug);

    try {
        await prepare(raw);
        render(raw);
    } catch (e) {
        console.error('Demo load failed:', e);
        return notFound();
    }
    if (id || raw.id) liveUpdates(id || raw.id);
}

// Settings not saved yet, carried in the address, then what the demo needs before it is drawn
async function prepare(raw, fromUrl = true) {
    // Live updates (saved data, editor draft) win over the settings carried in the address
    if (fromUrl) {
        // Preview of a selection not saved yet (ERP editor › "Voir sur le site"): ?designs=<JSON in base64url>
        // Widget settings not saved yet (ERP › Marque › Widget › "Voir sur le site"): ?widget=<JSON in base64url>
        if (params.get('logo')) { try { raw.logo = JSON.parse(decodeURIComponent(escape(atob(params.get('logo').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('rev')) { try { raw.revLook = JSON.parse(decodeURIComponent(escape(atob(params.get('rev').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('about')) { try { raw.aboutLook = JSON.parse(decodeURIComponent(escape(atob(params.get('about').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('svc')) { try { raw.svcLook = JSON.parse(decodeURIComponent(escape(atob(params.get('svc').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('hero')) { try { raw.heroLook = JSON.parse(decodeURIComponent(escape(atob(params.get('hero').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('mbar')) { try { raw.mbar = JSON.parse(decodeURIComponent(escape(atob(params.get('mbar').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('nav')) { try { raw.nav = JSON.parse(decodeURIComponent(escape(atob(params.get('nav').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        if (params.get('widget')) { try { raw.widget = JSON.parse(decodeURIComponent(escape(atob(params.get('widget').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
        // Heading font not saved yet (font comparison page, ERP preview): ?font=<FONTS key>
        if (FONTS[params.get('font')]) raw.headingFont = params.get('font');
        if (params.get('designs')) { try { raw.designs = JSON.parse(decodeURIComponent(escape(atob(params.get('designs').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (_) { } }
    }
    if (Array.isArray(raw.designs) && raw.designs.length && !CATALOG) CATALOG = await import('/demo/heroes/catalog.js').catch(() => null);
    if (raw.pricing && raw.pricing.enabled !== false) await loadOfferPrice();
    await loadSections(raw);
    await loadVertical(raw);
    await loadBooking(raw);
}

// Saved in the ERP → the open demo redraws itself (same page, same design, same scroll), no reload needed.
// Fields the server writes on its own (visits, video, presence…) are ignored, so a visit never redraws the page.
const VOLATILE = new Set(['tracking', 'video', 'presence', 'discovery', 'erp', 'voice', 'lastExport', 'leadId', 'lead_id', 'demo_id', 'status', 'failed', 'leadsCreated', 'updatedAt', 'updated_at', 'lastSavedAt', 'logoTone']);
const contentKey = (data) => JSON.stringify(Object.keys(data).filter(k => !VOLATILE.has(k)).sort().map(k => [k, data[k]]));
// The ERP editor open in another tab of this browser also sends its draft (not saved yet) on 'quasar-demo-live':
// the page shows it at once, with a small "draft" tag, and goes back to the saved demo when the editor closes.
function liveUpdates(id) {
    let key = null, busy = Promise.resolve(), saved = null, draftOn = false, pending = null;
    const redraw = (data, fade) => {
        pending = data;   // only the latest one is drawn
        busy = busy.then(async () => {
            if (pending !== data) return;
            const raw = JSON.parse(JSON.stringify({ ...data, id }));
            await prepare(raw, false);
            if (pending !== data) return;
            const y = scrollY, app = document.getElementById('app');
            if (fade) { app.style.transition = 'opacity .18s ease'; app.style.opacity = '0'; await new Promise(r => setTimeout(r, 180)); }
            render(raw, (Number(new URL(location.href).searchParams.get('design')) || 1) - 1, ACTIVE_PAGE_ID);
            scrollTo({ top: y, behavior: 'instant' });
            document.querySelectorAll('.reveal').forEach(el => { const r = el.getBoundingClientRect(); if (r.top < innerHeight) el.classList.add('in'); });
            app.style.opacity = '1';
        }).catch(e => console.warn('Live demo update failed:', e));
    };
    const tag = (on) => {
        let t = document.getElementById('qd-draft-tag');
        if (!on) return t?.remove();
        if (t) return;
        t = document.createElement('div');
        t.id = 'qd-draft-tag';
        t.textContent = LANG === 'fr' ? 'Aperçu de l’éditeur · non enregistré' : 'Editor preview · not saved';
        t.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483000;background:rgba(17,17,17,.85);color:#fff;font:600 12px/1 system-ui,sans-serif;padding:7px 12px;border-radius:999px;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.3)';
        document.body.appendChild(t);
    };
    try {
        onSnapshot(doc(db, 'demos', id), (snap) => {
            if (!snap.exists() || snap.metadata.hasPendingWrites) return;
            const data = snap.data();
            const k = contentKey(data);
            saved = data;
            // The template was switched to the med spa page and saved: reloading lands there (see load())
            if (data.siteDesign === 'medspa') return location.reload();
            if (key === null) { key = k; return; }   // first answer = what is already on screen
            if (k === key) return;
            key = k;
            if (!draftOn) redraw(data, true);       // while the editor is open, its draft is what is shown
        }, (e) => console.warn('Live demo updates unavailable:', e));
    } catch (e) { console.warn('Live demo updates unavailable:', e); }
    if ('BroadcastChannel' in window) {
        new BroadcastChannel('quasar-demo-live').addEventListener('message', (e) => {
            const m = e.data;
            if (!m || m.id !== id) return;
            if (m.type === 'draft' && m.demo) { draftOn = true; tag(true); redraw(m.demo, false); }
            if (m.type === 'end' && draftOn) { draftOn = false; tag(false); if (saved) redraw(saved, true); }
        });
    }
}

let RAW = null, VISIT = null;
function switchDesign(i) {
    if (!RAW) return;
    const u = new URL(location.href);
    if (i) u.searchParams.set('design', String(i + 1)); else u.searchParams.delete('design');
    if (PREVIEW) PREVIEW_DESIGN = i; else history.replaceState(null, '', u.toString());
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
    L2 = ['es', 'ko'].includes(raw.lang2) ? raw.lang2 : 'fr';
    ES = L2 !== 'fr';
    LANG = PREVIEW_LANG || URL_LANG || demoLang(raw);
    T = TT[ui()];
    document.documentElement.lang = ui();
    if (ui() === 'ko' && !document.getElementById('ko-font')) {
        // Many heading fonts have no Hangul: Noto Sans KR fills in the missing glyphs
        const l = document.createElement('link'); l.id = 'ko-font'; l.rel = 'stylesheet';
        l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap';
        document.head.appendChild(l);
        const st = document.createElement('style'); st.id = 'ko-font-fallback';
        st.textContent = `html[lang="ko"] body { word-break: keep-all; }`;
        document.head.appendChild(st);
    }
}

function render(raw, designIndex = (Number(params.get('design')) || 1) - 1, targetPageId = null) {
    RAW = raw;
    setLanguage(raw);
    COPY = raw.copy || {};
    const designs = designsOf(raw);
    const di = Math.max(0, Math.min(designs.length - 1, designIndex));
    D = designs[di];

    const pages = getPages(raw);
    const activePage = resolveActivePage(raw, targetPageId);
    ACTIVE_PAGE_ID = activePage ? activePage.id : null;
    const isInnerPage = activePage && !activePage.isHome;

    document.body.classList.toggle('hero-full', !isInnerPage && D.style === 'immersive');
    HERO?.destroy?.(); HERO = null;
    const d = { ...raw, services: (raw.services || []).filter(s => s && (s.title || s.title_fr)), reviews: (raw.reviews || []).filter(r => r && r.quote && r.author), gallery: (raw.gallery || []).filter(safeUrl) };
    d._reviews = d.reviews.length > 0;
    d.team = (Array.isArray(raw.team) ? raw.team : []).filter(m => m && String(m.name || '').trim()).slice(0, 12);
    d._team = d.team.length > 0;
    d._gallery = d.gallery.length > 0;
    d._about = !!pick(d, 'aboutText');
    const name = d.clinicName || 'Demo';
    dedupeImages(d);
    if (raw.vertical !== 'funeral') VERT = null;
    VERT?.setup({
        lang: LANG, es: ES, preview: PREVIEW, exportMode: !!EXPORT, raw, d, activePage, esc, pick, icon, safeUrl, telOf, prettyPhone,
        pageHref: (p) => pageHref(d, p), go: (pid, obit) => goPage(d, pid, obit), sendLead: (f) => sendLead(d, f), rewire: (el) => wirePageLinks(el, d)
    });
    d._gallery = d.gallery.length >= 3;

    // Elements of the hero removed / resized (a catalogue hero applies its own when it is drawn)
    CATALOG?.applyParts?.(D.hero || '', D.params || {});
    applyBrand(D);
    applyLogo(raw);
    applyNav(raw);
    applyMbar(raw);
    applyHeroLook(raw);
    applySvcLook(raw);
    applyAboutLook(raw);
    applyRevLook(raw);
    ERP_LANG = ['fr', 'en'].includes(raw.erpLang) ? raw.erpLang : null;
    const vb = Math.max(25, Math.min(160, Number(raw.heroVideoBrightness) || 100));
    const vo = Math.max(15, Math.min(100, Number(raw.heroVideoOpacity) || 100));
    document.documentElement.style.setProperty('--hero-vid-filter', `brightness(${vb}%)`);
    document.documentElement.style.setProperty('--hero-vid-opacity', String(vo / 100));

    if (isInnerPage) {
        const pTitle = (LANG === 'fr' ? activePage.title_fr : activePage.title) || activePage.slug;
        document.title = `${name} — ${pTitle}`;
        if (activePage.heroSubhead || activePage.heroSubhead_fr) {
            document.querySelector('meta[name=description]').content = pick(activePage, 'heroSubhead');
        }
    } else {
        document.title = `${name}${pick(d, 'heroHeadline') ? ` — ${pick(d, 'heroHeadline')}` : ''}`;
        document.querySelector('meta[name=description]').content = pick(d, 'heroSubhead');
    }
    const fav = safeUrl(d.faviconUrl) ? d.faviconUrl : safeUrl(d.logoUrl) ? d.logoUrl : '';
    if (fav) document.getElementById('demo-favicon').href = fav;
    // Free CSS written by the demo assistant for what no setting covers
    let customCss = document.getElementById('demo-custom-css');
    if (!customCss) { customCss = document.createElement('style'); customCss.id = 'demo-custom-css'; document.head.appendChild(customCss); }
    customCss.textContent = typeof d.customCss === 'string' ? d.customCss.replace(/<\/?style/gi, '') : '';

    // Quasar call-to-action for the prospect (switcher button + invitation), mounted once
    if (!CTA && !EXPORT && (!PREVIEW || PREVIEW_FULL)) CTA = mountQuasarCta({ demo: raw, getLang: () => (ES ? 'en' : LANG), page: 'site' });

    let mainContent = '';
    if (isInnerPage) {
        mainContent = renderInnerPage(activePage, d, name);
    } else {
        const homeSecs = Array.isArray(activePage?.sections) && activePage.sections.length ? activePage.sections : null;
        if (VERT) mainContent = orderedSections(homeSecs || ['hero', 'services', 'about', 'gallery', 'reviews', 'contact'], d, name, true);
        let homeParts = VERT ? mainContent : hero(d, name) + proof(d) + slot('hero');
        if (VERT) { /* drawn above */ } else if (!homeSecs || homeSecs.includes('services')) homeParts += services(d) + slot('services');
        if (!VERT && (!homeSecs || homeSecs.includes('about'))) homeParts += about(d, name, !!proof(d)) + slot('about');
        if (!VERT && teamAuto(homeSecs)) homeParts += team(d);
        if (!VERT && (!homeSecs || homeSecs.includes('gallery'))) homeParts += gallery(d) + slot('gallery');
        if (!VERT && (!homeSecs || homeSecs.includes('reviews'))) homeParts += reviews(d) + slot('reviews');
        if (!VERT && (!homeSecs || homeSecs.includes('contact'))) homeParts += contact(d);
        mainContent = homeParts;
    }

    document.getElementById('app').innerHTML =
        header(d, name, activePage) + '<main>' + mainContent + '</main>' + footer(d, name, activePage) + (EXPORT || (PREVIEW && !PREVIEW_FULL) ? '' : switcher(designs, di, d));
    SECTIONS?.mountSections(raw.customSections, LANG);
    VERT?.afterRender(document.getElementById('app'));
    // Service page: its service is already chosen in the form
    const sel = activePage?.type === 'service' && document.querySelector('#lead-form select[name=service]');
    if (sel) { const s = d.services.find(x => activePage.service === x.title || activePage.service === x.title_fr); if (s) sel.value = s.title || pick(s, 'title'); }
    if (!AGENT && !EXPORT && (!PREVIEW || PREVIEW_FULL)) {
        VOICE = mountVoice({ demo: raw, lang: ui(), fab: false, audience: 'customer' });
        AGENT = mountAgent({ demo: raw, lang: ui(), launcher: true, audience: 'customer', onCall: () => VOICE.open() });
    }
    document.querySelectorAll('[data-qcta]').forEach(b => b.addEventListener('click', () => { CTA?.open(); VISIT?.beacon('cta'); }));
    document.querySelectorAll('[data-qcta-offer]').forEach(b => b.addEventListener('click', () => { CTA?.openOffer(); VISIT?.beacon('offer'); }));
    // Visit of the prospect (not the team): opening and time spent — see /demo/track.js
    // A public showcase demo (demo.showcase, linked from solutionsquasar.ca) has no prospect: its visits are not tracked
    if (!VISIT && !EXPORT && !PREVIEW && !raw.showcase) import('/demo/track.js?v=2').then(m => { VISIT = m.startVisit(raw.id, 'site'); m.trackTime(VISIT); }).catch(() => { });
    // The chat widget follows the design shown: light or dark, the site's font and corners (ERP › Marque › Widget)
    AGENT?.theme?.({ dark: D.style === 'immersive', font: 'var(--font-body)', radius: D.cardRadius });
    wire(d);
    // Mobile bottom bar: rises from the bottom a few seconds after arrival, once per visit (redraws keep it shown)
    // The top bar sliding in or out can cover or uncover the hero's button without a scroll: check again then
    document.getElementById('hdr')?.addEventListener('transitionend', setMbarMode);
    if (!MBAR_IN) MBAR_IN = setTimeout(() => document.documentElement.classList.add('mbar-in'), document.documentElement.classList.contains('rm') ? 0 : 2500);
    onScroll();
    // Arriving with #section in the address (menu link from another page): the page is built after loading, so
    // the browser could not scroll there itself — once, after the first render
    if (!hashDone && /^#[\w-]+$/.test(location.hash)) {
        hashDone = true;
        const el = document.getElementById(location.hash.slice(1));
        if (el) setTimeout(() => el.scrollIntoView({ block: 'start' }), 60);
        // Gone from the address once used: a refresh starts at the top of the page
        history.replaceState(history.state, '', location.pathname + location.search);
    }
    // Classic hero: its photo keeps the chosen focal point in view when cropped (phones)
    const f = D.params?.focus;
    // (not the portrait mobile photo: it is made for the phone, so it stays centred there)
    const mobPhoto = matchMedia(PHONE).matches;
    if (f) document.querySelectorAll('.hero .bg img, .hero .bg video, .hero-photo img, .hero-photo video').forEach(i => { if (!(mobPhoto && (i.closest('.hero-pic') || i.hasAttribute('data-mob')))) i.style.objectPosition = `${f.x}% ${f.y}%`; });
    hideLoader();
}

load();
